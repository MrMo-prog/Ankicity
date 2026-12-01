# Ankicity winter update — implementation report

Implemented in the existing project on December 1, 2026. Existing uncommitted work, user configuration, metadata, original artwork and the previous root `.ankiaddon` archive were preserved. The new archive is a preview build: live Anki/Qt and other operating systems still need manual verification.

## 1. Implemented features

- Dashboard resizing uses pointer capture, stable screen coordinates, one bridge update per animation frame and one persistence write when dragging ends. The Python drag fast path does not read configuration, log every movement or rerender the city.
- Persistent review bookkeeping replaces the single in-memory Undo snapshot.
- Tavern descriptions describe trading only. Builder descriptions include +2/+5 House population or +1/+2 percentage points of resource-building double-drop chance.
- Haggler targets only valid upgrades, handles an empty target pool, and binds coupons to the building index and target level. Consumed coupons cannot be reissued through Undo or a restart.
- Visible Level 4 building heights are normalized using PNG alpha occupancy; the Town Hall is taller. Slot widths grow with sprite proportions, with additional horizontal spacing. Horizontal scrolling is retained.
- Easy, Normal and Hard selection, a clickable HUD indicator, confirmation before switching, and save migration are implemented.
- The Winter Forest is a separate scene with two-way snowstorm transitions, a compact expandable calendar, all 24 day definitions, permanent transformations and finite click interactions.

## 2. Architecture and implementation plan

The implementation followed the requested order: inspect the existing engine/bridge/UI and assets; fix review bookkeeping and existing defects; centralize pricing; add Advent progression; integrate the forest; inspect and repair graphics; run regression and browser checks.

`engine.py` remains the canonical source of building prices, probabilities and Artisan effects. The new `gameplay.py` is independent of Anki and Qt and owns migrations, review transactions, difficulty-related Advent progress and replay. `webview.py` adapts Anki review-log identities and bridge messages. The frontend consumes Python-generated prices instead of recalculating discounts.

`web/advent.js` defines the schedule, dependencies, object positions, variants and finite interactions. `web/advent_assets.js` describes inspected sprite rectangles. Atlases are clipped to individual objects; reference sheets are never displayed as scene objects. `web/building_metrics.js` records measurements from the existing building PNGs.

## 3. Undo investigation and fixes

The old implementation stored only one `previous_config` snapshot, cleared that snapshot after various UI actions, and reran randomness when a card was answered again. Artisan choice could also credit earlier reviews without associating its reward with those reviews. The Haggler fallback could produce impossible offers.

The journal identifies a logical review by its card and predecessor review identity. It reconciles tracked events against actual `revlog` rows, so unrelated Undo operations do nothing and multiple review reversals are supported. Re-answering uses the same deterministic random identity; legitimate later reviews of the same card receive new identities. A re-answer across midnight belongs to the current local date and scheduler day.

Replay rebuilds review effects and daily counters while retaining intervening purchases as explicit action deltas. **If a reversed reward was already spent, its resource balance may temporarily become negative.** Future earnings repay it; purchases are retained. The HUD explains this in the resource tooltip. This avoids both refund farming and silently deleting purchased progress.

Artisan thresholds, study rewards, population milestones and Advent progress participate in replay. Consumed Haggler coupons have persistent receipts outside reversible state, so neither another card nor a restart can recreate a spent coupon. Manual rescheduling rows (`ease == 0`) are excluded from daily review/streak counts.

At profile close, committed events are checkpointed because Anki's in-memory Undo history is discarded. Outstanding retries retain their identities, reward seeds and recorded Advent rewards. Compaction is never triggered by an arbitrary event-count limit.

Hook signatures were checked against [Anki's hook definitions](https://github.com/ankitects/anki/blob/main/qt/tools/genhooks_gui.py). The adapter is tested with SQLite and Qt stubs; it has not been exercised in a live Anki review session.

## 4. Difficulty calculations

| Target level | Easy | Normal | Hard |
|---|---:|---:|---:|
| 1 | 0.60 | 1.00 | 1.50 |
| 2 | 0.50 | 1.00 | 2.00 |
| 3 | 0.40 | 1.00 | 2.50 |
| 4 and above | 0.25 | 1.00 | 2.50 |

Scaling uses exact fractions, floors each resource amount, rounds the desired total half-up, then distributes the remaining units to the largest fractional remainders. Resource names break ties deterministically. No absent resource types are introduced. Normal preserves all original building costs.

The existing Haggler rounding is applied afterward. Python supplies both base and final quotes; the same final price controls affordability and payment. Trade ratios, skins, drops, Artisan requirements and population thresholds are not difficulty-scaled. Switching changes future prices and Advent requirements without charging, refunding or resetting existing progress.

## 5. Advent progression and persistence

There are exactly 24 days. Reviews earn 5, 2 or 1 canonical progress units on Easy, Normal or Hard, respectively; each unlock requires 50 units. This corresponds to 10, 25 or 50 reviews. Difficulty switching leaves those units unchanged, preserving the percentage exactly without cumulative rounding.

Days complete chronologically. Missed days can be completed during December, each with its own reviews. Date-locked days do not accumulate reviews. Progress stops after the currently available day is complete. If switching difficulty makes the final review exceed 50 units, the small excess is discarded so that a review never funds two days.

Each unlock grants **one resource**, selected through the existing `engine.roll_resource()` helper. The canonical distribution remains 45% Straw / 35% Wood / 15% Stone / 5% Gold, or 43% / 33% / 14% / 10% with a Level 4 Gold Mine. Advent contains no separate probability table.

The selected resource and amount are persisted by year and day. Undo reverses the earned progress and resource effect, while retaining the recorded reward selection; re-earning that day restores the same reward. Opening the forest, replaying animations or changing difficulty never awards resources.

Seasons are keyed by calendar year. They are playable during December, with catch-up through December 31. Outside December, the previous season remains viewable; January does not reset or duplicate its rewards. The next December starts a distinct season while retaining past records. One-time unlock animation acknowledgements are persisted separately from reward claims.

## 6. Graphics and animation status

The provided package contains all 24 folders, but many Day 09–24 filenames disagree with the artwork's visible labels. Several nominal sprites are opaque checkerboard crops or full reference-sheet sections; some early animation frames have clipped characters and unrelated borders.

Completed integration includes:

- A generated winter background with a small pond and an open clearing.
- Inspected sprite crops; repaired transparent character/environment atlases; dark, lit and gingerbread cabin states; plain/decorated pines; snowy/scarf tree states.
- Original dog walking frames, normalized in the renderer; finite programmatic interactions for the other characters.
- Independent snowfall and shooting-star effects, snowball travel, a coordinated snowman/sled movement, a permanent red nose, and a connected Santa group that returns to its resting position.
- A transparent climbing-house variant. The original `BirthdaySkin.png` remains intact; both the city and skin preview use the new variant.

**Animation fallback:** several interactions use movement, clipped sprite layers or simple particles rather than bespoke frame-by-frame poses. Head turns, hand warming, branch waving, bird flights and the skating fall should receive a final animation-art pass. The skating fall currently uses a playful transform sequence rather than a dedicated seated pose. Generated repairs preserve the reference designs broadly but are not pixel-identical restorations.

**Sawmill:** no separately identified replacement Sawmill package was available. Existing Sawmill artwork was kept, as requested.

## 7. Verification

- **41 Python tests passed:** gameplay, Anki bridge with an actual in-memory SQLite revlog, and asset metadata/transparency checks.
- Python source parsing and JavaScript syntax checks passed.
- Chromium checks passed for initial difficulty selection, change confirmation, scene switching and repeated navigation clicks, all 24 interaction handlers, rapid object clicks, cleanup, stationary Santa after playback, reduced motion, initial/date-locked state and asset loading. Delayed Anki bridge startup was also tested. No JavaScript errors were observed.
- Browser views were inspected at 1280×500, 800×250 and 1440×800. The tests verify character proportions survive resizing.
- Visible Level 4 heights measured about 300.23 px at the tested viewport, with the Town Hall about 329.42 px. Lower levels retain smaller targets.
- In a local synthetic benchmark, processing 1,000 reviews took about 0.16 seconds excluding Anki configuration I/O; rebuilding after one Undo took about 25 ms. These are not measurements of native Qt drag performance.
- The preview archive was checked for required runtime modules/assets, excluded user metadata/source prototypes, and ZIP integrity.

Run backend checks from the repository with:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_*.py'
```

Asset tests require Pillow. Browser checks use Playwright as a development-only dependency:

```sh
node tests/ui_smoke.cjs
```

`ANKICITY_TEST_OUTPUT` can select a screenshot directory. `tests/preview.html` uses a synthetic game state and does not touch player saves. Browser fixtures and test images are excluded from the add-on package.

## 8. Remaining work and release limits

1. Test in a live Anki profile: tactile Qt resizing, actual review/Undo/Redo hook timing, closing/reopening a profile, and interaction with other installed add-ons. This implementation was not installed into or exercised against the user's live Anki collection.
2. Verify supported Anki versions and Windows/Linux. Direct PyQt6 imports were replaced with Anki's Qt compatibility import, but cross-platform compatibility is not yet demonstrated.
3. Provide the replacement Sawmill images and complete the animation-art refinements listed above.
4. Review the generated cutouts and the all-unlocked forest before treating this preview as a finished release.

The previous `ankicity.ankiaddon` was not overwritten. The new preview is `dist/ankicity-winter-preview.ankiaddon`.
