"""Persistent, replayable gameplay transactions. No Anki/Qt dependencies.

Review identities are card + predecessor identities, rather than card IDs alone.
Undo removes an event's effects; its identity and random seed survive. UI purchases
are retained as explicit deltas, so spending then undoing cannot create resources
(a temporary negative balance is repaid by subsequent earnings).
"""
from copy import deepcopy
from datetime import date
import hashlib
import random
import secrets

from . import engine

DIFFICULTIES = {"easy": 10, "normal": 25, "hard": 50}
PROGRESS_UNITS = 50  # Exact common denominator: 5, 2, or 1 units per review.
GAME_KEYS = (
    "resources", "current_counter", "cards_per_resource", "next_resource",
    "street_lineup", "unlocked_cosmetics", "unlocked_skins", "artisan_levels",
    "active_artisan", "artisan_reviews_remaining", "artisan_reviews_clicked",
    "artisan_options", "last_artisan_draw_cutoff", "last_chosen_artisan",
    "artisan_choice_cutoff", "artisan_claims", "haggler_discount",
    "last_new_day_reset_cutoff", "claimed_streak_milestones_today", "study_claims",
    "last_milestone_claimed", "pending_milestones", "pending_streak_reward",
    "difficulty", "advent",
)


def snapshot(config):
    return {k: deepcopy(config[k]) for k in GAME_KEYS if k in config}


def migrate(config):
    # Absence of difficulty deliberately survives until the first confirmation.
    if config.get("difficulty") not in DIFFICULTIES:
        config.pop("difficulty", None)
    config.setdefault("advent", {})
    config.setdefault("artisan_claims", [])
    config.setdefault("study_claims", [])
    cutoff = config.get("last_artisan_draw_cutoff", 0)
    if "artisan_choice_cutoff" not in config and cutoff and not config.get("artisan_options"):
        config["artisan_choice_cutoff"] = cutoff
        art = config.get("active_artisan") or config.get("last_chosen_artisan")
        for threshold in (100, 200) if art == "merchant" else (100,):
            if config.get("artisan_reviews_clicked", 0) >= threshold:
                config["artisan_claims"].append(f"{cutoff}:{art}:{threshold}")
    for threshold in config.get("claimed_streak_milestones_today", []):
        claim = f'{config.get("last_new_day_reset_cutoff", cutoff)}:{threshold}'
        if claim not in config["study_claims"]:
            config["study_claims"].append(claim)
    return config


def ensure_journal(config, cutoff=0, reviews_before=0):
    migrate(config)
    if "review_journal" not in config:
        config["review_journal"] = {
            "version": 1, "seed": secrets.token_hex(16), "baseline": snapshot(config),
            "events": [], "day_counts": {}, "aliases": {}, "advent_rewards": {},
        }
    journal = config["review_journal"]
    day = str(cutoff)
    if day not in journal["day_counts"]:
        journal["day_counts"][day] = max(0, reviews_before)
    return journal


def rng_for(journal, key):
    digest = hashlib.sha256((journal["seed"] + ':' + key).encode()).digest()
    return random.Random(int.from_bytes(digest, 'big'))


def begin_day(config, cutoff):
    if cutoff > config.get("last_artisan_draw_cutoff", 0):
        config.update(active_artisan=None, artisan_reviews_remaining=0,
                      artisan_reviews_clicked=0,
                      artisan_options=["builder", "merchant", "haggler", "alchemist"],
                      last_artisan_draw_cutoff=cutoff)
    if cutoff > config.get("last_new_day_reset_cutoff", 0):
        config["claimed_streak_milestones_today"] = []
        config["last_new_day_reset_cutoff"] = cutoff


def update_artisan(config, journal, cutoff, count):
    if config.get("artisan_choice_cutoff") != cutoff:
        return
    art = config.get("last_chosen_artisan")
    if not art:
        return
    target = 200 if art == "merchant" else 100
    config["artisan_reviews_clicked"] = count
    config["artisan_reviews_remaining"] = max(0, target - count)
    config["active_artisan"] = art if count < target else None
    claims = config.setdefault("artisan_claims", [])
    for threshold in (100, 200) if art == "merchant" else (100,):
        key = f"{cutoff}:{art}:{threshold}"
        if count >= threshold and key not in claims:
            if not (art == "haggler" and key in journal.get("consumed_haggler", [])):
                engine.apply_artisan_effect(config, art, config.get("artisan_levels", {}).get(art, 1),
                                            threshold, rng=rng_for(journal, 'artisan:' + key))
                if art == "haggler" and config.get("haggler_discount"):
                    config["haggler_discount"]["claim_key"] = key
            claims.append(key)


def season_for(config, today):
    seasons = config.setdefault("advent", {})
    # A season is playable in December only. Past seasons remain inspectable.
    year = str(today.year if today.month == 12 else today.year - 1)
    return year, seasons.get(year, {"units": 0, "completed": []})


def advent_status(config, today=None):
    today = today or date.today()
    year, season = season_for(config, today)
    required = DIFFICULTIES.get(config.get("difficulty"), 25)
    completed = season.get("completed", [])
    available = min(today.day, 24) if today.month == 12 else 0
    return {"year": int(year), "completed": deepcopy(completed),
            "units": season.get("units", 0), "required": required,
            "progress": season.get("units", 0) * required / PROGRESS_UNITS,
            "available": available, "next_day": len(completed) + 1,
            "in_season": today.month == 12,
            "pending_animations": [r["day"] for r in completed if not config.get("review_journal", {}).get("advent_rewards", {}).get(f'{year}:{r["day"]}', {}).get("animation_seen")] }


def advance_advent(config, journal, event):
    today = date.fromisoformat(event["date"])
    if today.month != 12:
        return
    year = str(today.year)
    season = config.setdefault("advent", {}).setdefault(year, {"units": 0, "completed": []})
    day = len(season["completed"]) + 1
    if day > min(today.day, 24):
        return  # Never bank reviews for date-locked days.
    season["units"] += event["advent_units"]
    if season["units"] < PROGRESS_UNITS:
        return
    season["units"] = 0  # A review belongs to one unlock only, even after a switch.
    key = f"{year}:{day}"
    rewards = journal["advent_rewards"]
    if key not in rewards:
        rewards[key] = {"day": day, "resource": engine.roll_resource(
            config.get("street_lineup", []), rng=rng_for(journal, 'advent:' + key)), "amount": 1}
    reward = deepcopy(rewards[key])
    season["completed"].append(reward)
    resources = config.setdefault("resources", {})
    resources[reward["resource"]] = resources.get(reward["resource"], 0) + reward["amount"]
    config.setdefault("pending_artisan_notifications", []).append(
        f'❄️ Advent Day {day}: +{reward["amount"]} {reward["resource"].capitalize()}!')


def apply_review(config, journal, event, counts):
    cutoff = event["cutoff"]
    day = str(cutoff)
    counts[day] = counts.get(day, 0) + 1
    begin_day(config, cutoff)
    # The canonical daily count drives artisans; process_card_answer handles drops only.
    active = config.get("active_artisan")
    config["active_artisan"] = None
    _, awarded, doubled = engine.process_card_answer(config, rng=rng_for(journal, event["key"]))
    config["active_artisan"] = active
    update_artisan(config, journal, cutoff, counts[day])
    claims = config.setdefault("study_claims", [])
    for threshold in (50, 100, 200, 500):
        claim = f"{cutoff}:{threshold}"
        if counts[day] >= threshold and claim not in claims:
            claims.append(claim)
            if cutoff == config.get("last_new_day_reset_cutoff"):
                config.setdefault("claimed_streak_milestones_today", []).append(threshold)
            streak_days = event.get("streaks", {}).get(str(threshold), 0)
            message = f"🔥 {threshold} reviews today · {streak_days}-day streak"
            if streak_days >= 2:
                res = engine.roll_resource(config.get("street_lineup", []), rng=rng_for(journal, 'study:' + claim))
                config.setdefault("resources", {})[res] = config.get("resources", {}).get(res, 0) + 1
                message += f" · +1 {res.capitalize()}"
            config.setdefault("pending_artisan_notifications", []).append(message)
    engine.check_milestones(config, rng=rng_for(journal, 'population:' + str(config.get("last_milestone_claimed", 0))))
    advance_advent(config, journal, event)
    return awarded, doubled


def counts_for(journal):
    counts = dict(journal["day_counts"])
    for event in journal["events"]:
        if event["type"] == "review" and event["active"]:
            day = str(event["cutoff"])
            counts[day] = counts.get(day, 0) + 1
    return counts


def process_review(config, revlog_id, card_id, predecessor, cutoff, today_reviews, today=None, streaks=None):
    journal = ensure_journal(config, cutoff, today_reviews - 1)
    if journal.get("card_heads", {}).get(str(card_id), [None])[0] == revlog_id:
        return None, False
    aliases = journal["aliases"]
    ancestor = aliases.get(str(predecessor), str(predecessor or 0))
    key = hashlib.sha256(f'{card_id}:{ancestor}'.encode()).hexdigest()
    # Anki redo can restore an old revlog ID; repeated callbacks must also be harmless.
    existing = next((e for e in journal["events"] if e["type"] == "review" and
                     (e["key"] == key or e["revlog"] == revlog_id)), None)
    aliases[str(revlog_id)] = existing["key"] if existing else key
    if existing:
        if existing["active"]:
            return None, False
        # A re-answer is now a real review on the current local/scheduler day.
        # Its identity/RNG is stable, while the event moves after intervening actions.
        actual_before = max(0, today_reviews - 1)
        expected = counts_for(journal).get(str(cutoff), 0)
        journal["day_counts"][str(cutoff)] += actual_before - expected
        existing.update(revlog=revlog_id, active=True, cutoff=cutoff,
                        date=(today or date.today()).isoformat(),
                        advent_units=PROGRESS_UNITS // DIFFICULTIES.get(config.get("difficulty"), 25),
                        streaks={str(k): v for k, v in (streaks or {}).items()})
        journal["events"].remove(existing)
        journal["events"].append(existing)
        replay(config)
        return None, False
    expected = counts_for(journal).get(str(cutoff), 0)
    journal["day_counts"][str(cutoff)] += max(0, today_reviews - 1) - expected
    event = {"type": "review", "key": key, "revlog": revlog_id, "card_id": card_id, "active": True,
             "cutoff": cutoff, "date": (today or date.today()).isoformat(),
             "advent_units": PROGRESS_UNITS // DIFFICULTIES.get(config.get("difficulty"), 25),
             "streaks": {str(k): v for k, v in (streaks or {}).items()}}
    counts = counts_for(journal)
    result = apply_review(config, journal, event, counts)
    journal["events"].append(event)
    return result


def make_patch(before, after, path=()):
    patches = []
    if isinstance(before, dict) and isinstance(after, dict):
        for key in sorted(set(before) | set(after)):
            if key not in after:
                patches.append([list(path + (key,)), "delete", None])
            elif key not in before:
                patches.append([list(path + (key,)), "set", deepcopy(after[key])])
            else:
                patches.extend(make_patch(before[key], after[key], path + (key,)))
    elif path == ("street_lineup",) and isinstance(before, list) and len(before) == len(after):
        for i, (left, right) in enumerate(zip(before, after)):
            patches.extend(make_patch(left, right, path + (i,)))
    elif before != after:
        additive = path and (path[0] == "resources" or path[-1] in ("extra_pop", "extra_double"))
        op = "add" if additive and isinstance(before, (int, float)) and isinstance(after, (int, float)) else "set"
        patches.append([list(path), op, after - before if op == "add" else deepcopy(after)])
    return patches


def apply_patch(config, patches):
    for path, op, value in patches:
        node = config
        for key in path[:-1]:
            if isinstance(node, dict):
                node = node.setdefault(key, {})
            else:
                node = node[key]
        key = path[-1]
        if op == "delete":
            node.pop(key, None)
        elif op == "add":
            node[key] = node.get(key, 0) + value
        else:
            node[key] = deepcopy(value)
    if any(path == ["cards_per_resource"] for path, _, _ in patches):
        config["current_counter"] = min(config.get("current_counter", 20), config["cards_per_resource"])


def record_action(config, before):
    journal = config.get("review_journal")
    if not journal:
        return
    patch = make_patch(snapshot(before), snapshot(config))
    if before.get("cards_per_resource") != config.get("cards_per_resource"):
        patch = [p for p in patch if p[0] != ["current_counter"]]
    if patch:
        journal["events"].append({"type": "action", "patch": patch})


def choose_artisan(config, artisan, cutoff, today_reviews):
    journal = ensure_journal(config, cutoff, today_reviews)
    expected = counts_for(journal).get(str(cutoff), 0)
    journal["day_counts"][str(cutoff)] += max(0, today_reviews) - expected
    begin_day(config, cutoff)
    if artisan not in (config.get("artisan_options") or []):
        raise ValueError("Artisan choice not available today.")
    event = {"type": "artisan", "artisan": artisan, "cutoff": cutoff}
    apply_choice(config, journal, event, counts_for(journal))
    journal["events"].append(event)


def apply_choice(config, journal, event, counts):
    cutoff = event["cutoff"]
    begin_day(config, cutoff)
    config.update(last_chosen_artisan=event["artisan"], artisan_choice_cutoff=cutoff,
                  artisan_options=None, haggler_discount=None)
    update_artisan(config, journal, cutoff, counts.get(str(cutoff), 0))


def replay(config):
    journal = config["review_journal"]
    for key in GAME_KEYS:
        config.pop(key, None)
    config.update(deepcopy(journal["baseline"]))
    config["pending_artisan_notifications"] = []
    counts = dict(journal["day_counts"])
    for event in journal["events"]:
        if event["type"] == "review":
            if event["active"]:
                apply_review(config, journal, event, counts)
        elif event["type"] == "artisan":
            apply_choice(config, journal, event, counts)
        else:
            apply_patch(config, event["patch"])
    config["pending_artisan_notifications"] = []  # Reversal/replay is silent.


def reconcile_reviews(config, existing_ids):
    journal = config.get("review_journal")
    if not journal:
        return False
    changed = False
    for event in journal["events"]:
        if event["type"] != "review":
            continue
        active = event["revlog"] in existing_ids
        if active != event["active"]:
            event["active"] = active
            changed = True
    if changed:
        replay(config)
    return changed


def checkpoint(config):
    """Fold committed session events when Anki discards its in-memory Undo stack.

    Call only on profile close, never just because a journal reaches a size limit.
    Inactive retries retain their original identities, date, progress and RNG seed.
    """
    journal = config.get("review_journal")
    if not journal:
        return
    counts = counts_for(journal)
    heads = journal.setdefault("card_heads", {})
    for event in journal["events"]:
        if event["type"] == "review" and event["active"] and "card_id" in event:
            heads[str(event["card_id"])] = [event["revlog"], event["key"]]
    journal["baseline"] = snapshot(config)
    journal["day_counts"] = counts
    journal["events"] = [e for e in journal["events"] if e["type"] == "review" and not e["active"]]
    journal["aliases"] = {str(rid): key for rid, key in heads.values()}
    journal["aliases"].update({str(e["revlog"]): e["key"] for e in journal["events"]})
