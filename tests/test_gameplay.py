import importlib.util
import json
from pathlib import Path
import sys
import types
import unittest
from copy import deepcopy
from datetime import date
from fractions import Fraction
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
if not (ROOT / 'engine.py').exists():
    ROOT = Path(__file__).resolve().parent
pkg = types.ModuleType('ankicity_test'); pkg.__path__ = [str(ROOT)]
sys.modules['ankicity_test'] = pkg
for name in ('engine', 'gameplay'):
    spec = importlib.util.spec_from_file_location('ankicity_test.' + name, ROOT / (name + '.py'))
    module = importlib.util.module_from_spec(spec); sys.modules[spec.name] = module; spec.loader.exec_module(module)
engine = sys.modules['ankicity_test.engine']; game = sys.modules['ankicity_test.gameplay']


def config():
    return {'resources': dict(straw=100, wood=100, stone=100, gold=100), 'current_counter': 1,
            'next_resource': 'wood', 'street_lineup': [{'id': 'HOUSE', 'tier': 1}, {'id': 'SAWMILL', 'tier': 1}],
            'difficulty': 'normal'}


class GameplayTests(unittest.TestCase):
    def setUp(self):
        self.c = config(); self.ids = set(); self.n = 0

    def review(self, card=None, predecessor=0, day=24, cutoff=1000, year=2026):
        self.n += 1; self.ids.add(self.n)
        game.process_review(self.c, self.n, card or self.n, predecessor, cutoff, 1 + (game.counts_for(self.c["review_journal"]).get(str(cutoff),0) if "review_journal" in self.c else 0),
                            date(year, 12, day), streaks={50: 2, 100: 2, 200: 2, 500: 2})
        return self.n

    def undo(self, *ids):
        self.ids.difference_update(ids); game.reconcile_reviews(self.c, self.ids)

    def test_normal_costs_exact(self):
        for key, cost in engine.BUILDING_COSTS.items():
            self.assertEqual(engine.scale_building_cost(cost, int(key.rsplit('lvl', 1)[1])), cost)

    def test_all_multipliers(self):
        for mode, multipliers in engine.DIFFICULTY_MULTIPLIERS.items():
            for level in range(1, 7):
                self.assertEqual(sum(engine.scale_building_cost({'wood': 60, 'stone': 40}, level, mode).values()),
                                 100 * multipliers[min(level, 4)-1])

    def test_rounding(self):
        for mode in game.DIFFICULTIES:
            for level in range(1, 6):
                for cost in engine.BUILDING_COSTS.values():
                    result = engine.scale_building_cost(cost, level, mode)
                    mult = engine.DIFFICULTY_MULTIPLIERS[mode][min(level, 4)-1]
                    self.assertLessEqual(abs(sum(result.values())-sum(cost.values())*mult), Fraction(1, 2))
                    self.assertEqual(result, engine.scale_building_cost(dict(reversed(list(cost.items()))), level, mode))
                    self.assertEqual(set(result), set(cost))
                    self.assertTrue(all(v >= 0 and abs(v-cost[k]*mult) < 1 for k,v in result.items()))

    def test_haggler_after_scaling(self):
        d = {'building_id':'HOUSE', 'building_index':0,'target_level':4,'discount_percent':15}
        base = engine.get_building_upgrade_cost('HOUSE',4,difficulty='easy')
        final = engine.get_building_upgrade_cost('HOUSE',4,d,0,'easy')
        self.assertEqual(final,{r:max(0,a-max(1,round(a*.15))) if a else 0 for r,a in base.items()})

    def test_haggler_max_and_no_targets(self):
        self.c['street_lineup'] = [{'id':'HOUSE','tier':4},{'id':'CRAFTING_HUT','tier':5}]
        engine.apply_artisan_effect(self.c,'haggler',1,100)
        self.assertIsNone(self.c['haggler_discount'])
        self.assertFalse(engine.can_upgrade_building(self.c['street_lineup'],0,5)[0])

    def test_haggler_eligible_target(self):
        self.c['street_lineup'] = [{'id':'HOUSE','tier':4},{'id':'CRAFTING_HUT','tier':4}]
        engine.apply_artisan_effect(self.c,'haggler',1,100)
        self.assertEqual(self.c['haggler_discount']['building_index'],1)

    def test_multiple_undo_and_repeated_random_drop(self):
        before=deepcopy(self.c['resources']); a=self.review(card=20); outcome=deepcopy(self.c['resources'])
        for i in range(20):
            self.undo(a); self.assertEqual(self.c['resources'],before)
            a=self.review(card=20); self.assertEqual(self.c['resources'],outcome)
        b=self.review(card=21); self.undo(b,a)
        self.assertEqual(self.c['resources'],before); self.assertEqual(self.c['current_counter'],1)

    def test_duplicate_hook_noop(self):
        self.review(card=7); before=deepcopy(self.c)
        game.process_review(self.c,1,7,0,1000,1,date(2026,12,24))
        self.assertEqual(self.c,before)

    def test_same_card_legitimate_later_review(self):
        a=self.review(card=7); self.review(card=7,predecessor=a)
        self.assertEqual(self.c['current_counter'],19)

    def test_nonreview_undo_noop(self):
        self.review(); before=deepcopy(self.c)
        self.assertFalse(game.reconcile_reviews(self.c,self.ids)); self.assertEqual(before,self.c)

    def test_purchases_preserved_and_no_spend_undo_farming(self):
        self.c['resources']['wood']=0
        a=self.review(card=7); before=deepcopy(self.c)
        gain=self.c['resources']['wood']; self.c['resources']['wood']-=gain
        self.c['street_lineup'][0]['tier']=2; game.record_action(self.c,before)
        self.undo(a)
        self.assertEqual(self.c['street_lineup'][0]['tier'],2)
        self.assertEqual(self.c['resources']['wood'],-gain)
        self.review(card=7)
        self.assertEqual(self.c['resources']['wood'],0)

    def test_artisan_threshold_and_completion(self):
        game.choose_artisan(self.c,'builder',1000,99)
        game.process_review(self.c,1,1,0,1000,100,date(2026,12,24)); self.ids.add(1)
        outcome=deepcopy(self.c['street_lineup'])
        self.assertIsNone(self.c['active_artisan'])
        self.undo(1)
        self.assertEqual(self.c['artisan_reviews_clicked'],99)
        self.assertEqual(self.c['street_lineup'],config()['street_lineup'])
        for i in range(2,12):
            game.process_review(self.c,i,1,0,1000,100,date(2026,12,24)); self.ids.add(i)
            self.assertEqual(self.c['street_lineup'],outcome)
            self.undo(i)

    def test_late_artisan_choice_undo(self):
        for _ in range(100): self.review()
        game.choose_artisan(self.c,'builder',1000,100)
        outcome=deepcopy(self.c['street_lineup']); self.undo(100)
        self.assertEqual(self.c['artisan_reviews_clicked'],99)
        self.assertEqual(self.c['street_lineup'],config()['street_lineup'])
        self.review(card=100)
        self.assertEqual(self.c['street_lineup'],outcome)

    def test_merchant_both_thresholds(self):
        game.choose_artisan(self.c,'merchant',1000,99)
        self.review(); first=deepcopy(self.c['resources'])
        for _ in range(100): self.review()
        final=deepcopy(self.c['resources']); self.undo(101)
        self.review(card=101); self.assertEqual(self.c['resources'],final)
        self.assertEqual(len(self.c['artisan_claims']),2)

    def test_advent_requirements_catchup_and_date_lock(self):
        for difficulty, required in game.DIFFICULTIES.items():
            self.setUp(); self.c['difficulty']=difficulty
            for _ in range(required*6):self.review(day=5)
            status=game.advent_status(self.c,date(2026,12,5))
            self.assertEqual(len(status['completed']),5); self.assertEqual(status['units'],0)
            for _ in range(required-1):self.review(day=6)
            self.assertEqual(len(game.advent_status(self.c,date(2026,12,6))['completed']),5)
            self.review(day=6);self.assertEqual(len(game.advent_status(self.c,date(2026,12,6))['completed']),6)

    def test_advent_undo_reward_never_rerolled(self):
        for _ in range(25):self.review()
        reward=deepcopy(self.c['advent']['2026']['completed']); balance=deepcopy(self.c['resources'])
        for _ in range(10):
            self.undo(self.n); self.assertEqual(len(self.c['advent']['2026']['completed']),0)
            self.c=json.loads(json.dumps(self.c))
            self.review(card=25)
            self.assertEqual(self.c['advent']['2026']['completed'],reward)
            self.assertEqual(self.c['resources'],balance)

    def test_difficulty_switch_exact_progress_no_rewards(self):
        for _ in range(10):self.review()
        resources=deepcopy(self.c['resources']); buildings=deepcopy(self.c['street_lineup'])
        for _ in range(100):
            for mode in game.DIFFICULTIES:
                before=deepcopy(self.c);self.c['difficulty']=mode;game.record_action(self.c,before)
                status=game.advent_status(self.c,date(2026,12,24))
                self.assertEqual(status['progress']/status['required'],.4)
        self.assertEqual(self.c['resources'],resources);self.assertEqual(self.c['street_lineup'],buildings)

    def test_canonical_probability_function(self):
        j=game.ensure_journal(self.c);event={'date':'2026-12-01','advent_units':50}
        with patch.object(engine,'roll_resource',return_value='gold') as roll:
            game.advance_advent(self.c,j,event); self.assertEqual(roll.call_count,1)
            self.assertEqual(self.c['advent']['2026']['completed'][0]['resource'],'gold')
            game.advance_advent(self.c,j,event); self.assertEqual(roll.call_count,1)

    def test_probability_distribution(self):
        class Rng:
            def randint(self,a,b):return self.n
        r=Rng()
        for lineup,expected in [([],dict(straw=45,wood=35,stone=15,gold=5)),([{'id':'GOLD_MINE','tier':4}],dict(straw=43,wood=33,stone=14,gold=10))]:
            counts=dict.fromkeys(expected,0)
            for n in range(1,101):r.n=n;counts[engine.roll_resource(lineup,rng=r)]+=1
            self.assertEqual(counts,expected)

    def test_day24_and_year_boundary(self):
        self.c['difficulty']='easy'
        for _ in range(240):self.review()
        self.assertEqual(len(self.c['advent']['2026']['completed']),24)
        game.process_review(self.c,10000,10000,0,2000,1,date(2027,1,1))
        self.assertEqual(len(self.c['advent']['2026']['completed']),24)
        self.assertNotIn('2027',self.c['advent'])
        self.assertEqual(game.advent_status(self.c,date(2027,1,1))['year'],2026)
        for i in range(10):game.process_review(self.c,20000+i,20000+i,0,3000,i+1,date(2027,12,1))
        self.assertEqual(len(self.c['advent']['2027']['completed']),1)
        self.assertEqual(len(self.c['advent']['2026']['completed']),24)

    def test_daily_boundaries(self):
        game.choose_artisan(self.c,'builder',1000,99);self.review(card=1)
        self.review(card=2,cutoff=2000)
        game.choose_artisan(self.c,'merchant',2000,1)
        self.undo(1)
        self.assertEqual(self.c['artisan_reviews_clicked'],1)
        self.assertEqual(self.c['last_chosen_artisan'],'merchant')

    def test_save_migration_preserves_progress(self):
        self.c.pop('difficulty'); self.c['unlocked_skins']=['default','BirthdaySkin'];before=deepcopy(self.c)
        game.ensure_journal(self.c)
        for key,value in before.items():self.assertEqual(self.c[key],value)
        self.assertNotIn('difficulty',self.c)

    def test_population_reward_undo(self):
        self.c['street_lineup']=[{'id':'HOUSE','tier':3,'extra_pop':49}]
        game.choose_artisan(self.c,'builder',1000,99);self.review(card=5)
        outcome=deepcopy(self.c['resources']);self.assertEqual(self.c['last_milestone_claimed'],100)
        self.undo(1);self.assertEqual(self.c.get('last_milestone_claimed',0),0)
        self.review(card=5);self.assertEqual(self.c['resources'],outcome)

    def test_profile_checkpoint_keeps_retry_and_prevents_duplicates(self):
        a=self.review(card=20);outcome=deepcopy(self.c['resources']);self.undo(a)
        game.checkpoint(self.c)
        self.assertEqual(len(self.c['review_journal']['events']),1)
        self.review(card=20);self.assertEqual(self.c['resources'],outcome)
        game.checkpoint(self.c)
        self.assertEqual(self.c['review_journal']['events'],[])
        game.process_review(self.c,self.n,20,0,1000,1,date(2026,12,24))
        self.assertEqual(self.c['resources'],outcome)
        self.review(card=20,predecessor=self.n)
        self.assertEqual(self.c['current_counter'],19)

    def test_checkpoint_advent_pending_reward_survives_restart(self):
        for _ in range(25):self.review()
        reward=deepcopy(self.c['advent']['2026']['completed']);self.undo(25)
        game.checkpoint(self.c);self.c=json.loads(json.dumps(self.c));self.review(card=25)
        self.assertEqual(self.c['advent']['2026']['completed'],reward)

    def test_consumed_haggler_not_regenerated_by_another_review_or_restart(self):
        game.choose_artisan(self.c,'haggler',1000,99)
        self.review(card=20)
        coupon=self.c['haggler_discount'];self.assertIsNotNone(coupon)
        self.c['review_journal'].setdefault('consumed_haggler',[]).append(coupon['claim_key'])
        before=deepcopy(self.c);self.c['haggler_discount']=None
        self.c['street_lineup'][coupon['building_index']]['tier']+=1
        game.record_action(self.c,before)
        self.undo(1);game.checkpoint(self.c)
        self.review(card=21)
        self.assertIsNone(self.c.get('haggler_discount'))

    def test_double_and_single_drop_outcomes_are_fixed(self):
        import hashlib
        key=hashlib.sha256(b'7:0').hexdigest()
        for doubled in (False,True):
            self.setUp();j=game.ensure_journal(self.c,1000,0)
            for seed in range(1000):
                j['seed']=str(seed)
                if (game.rng_for(j,key).random()<.05)==doubled:break
            baseline=self.c['resources']['wood'];rid=self.review(card=7)
            self.assertEqual(self.c['resources']['wood']-baseline,2 if doubled else 1)
            for _ in range(5):
                self.undo(rid);rid=self.review(card=7)
                self.assertEqual(self.c['resources']['wood']-baseline,2 if doubled else 1)

    def test_study_milestone_is_reversed_and_not_duplicated(self):
        game.ensure_journal(self.c,1000,49)
        before=deepcopy(self.c['resources']);rid=self.review(card=7)
        outcome=deepcopy(self.c['resources']);self.assertIn('1000:50',self.c['study_claims'])
        self.undo(rid);self.assertEqual(self.c['resources'],before)
        self.review(card=7);self.assertEqual(self.c['resources'],outcome)
        self.assertEqual(self.c['study_claims'].count('1000:50'),1)

    def test_reanswer_at_midnight_counts_on_current_day(self):
        self.review(card=20,day=1,cutoff=1000)
        self.undo(1)
        self.review(card=20,day=2,cutoff=2000)
        counts=game.counts_for(self.c['review_journal'])
        self.assertEqual(counts['1000'],0);self.assertEqual(counts['2000'],1)
        self.assertEqual(self.c['advent']['2026']['units'],2)

    def test_external_daily_reviews_are_credited_once(self):
        self.review()
        game.choose_artisan(self.c,'builder',1000,99)
        self.assertEqual(self.c['artisan_reviews_clicked'],99)
        game.process_review(self.c,2,2,0,1000,100,date(2026,12,24))
        self.assertIsNone(self.c['active_artisan'])
        self.assertEqual(self.c['artisan_reviews_clicked'],100)

    def test_townhall_purchase_after_reward_keeps_reversible_counter(self):
        self.c['street_lineup'].append({'id':'TOWNHALL','tier':1})
        self.review(card=7);before=deepcopy(self.c)
        self.c['street_lineup'][-1]['tier']=2;self.c['cards_per_resource']=19;self.c['current_counter']=19
        game.record_action(self.c,before);self.undo(1)
        self.assertEqual(self.c['current_counter'],1)
        self.review(card=7)
        self.assertEqual(self.c['current_counter'],19)

if __name__ == '__main__':unittest.main()
