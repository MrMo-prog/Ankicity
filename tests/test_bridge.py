"""Exercise the Anki adapter against a real in-memory SQLite revlog and Qt stubs."""
import importlib.util
import sqlite3
import sys
import types
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import MagicMock
from test_gameplay import config, engine, game, ROOT

class Database:
    def __init__(self):
        self.conn=sqlite3.connect(':memory:');self.conn.execute('create table revlog(id integer primary key,cid integer,ease integer)')
    def list(self,sql,*params):return [r[0] for r in self.conn.execute(sql,params)]
    def scalar(self,sql,*params):return self.conn.execute(sql,params).fetchone()[0]

class Manager:
    def __init__(self):self.c=config();self.reads=0
    def getConfig(self,*args):self.reads+=1;return deepcopy(self.c)
    def writeConfig(self,p,c):self.c=deepcopy(c)
    def addonFromModule(self,*args):return 'ankicity'

class Web:
    def __init__(self,*args,**kwargs):self._bridge_context=None
    def set_bridge_command(self,handler,context):self._bridge_context=context
    def defaultOnBridgeCmd(self,message):pass
    def setSizePolicy(self,*args):pass
    def setHtml(self,html):self.html=html
    def height(self):return getattr(self,'h',360)
    def setFixedHeight(self,h):self.h=h
    def eval(self,js):pass

manager=Manager();db=Database()
mw=types.SimpleNamespace(addonManager=manager,col=types.SimpleNamespace(db=db,sched=types.SimpleNamespace(day_cutoff=86400)),state='review',reviewer=types.SimpleNamespace(web=Web()))
hooks=types.SimpleNamespace(**{key:[] for key in ['webview_did_receive_js_message','state_did_undo','state_did_redo','main_window_did_init','state_did_change','reviewer_did_answer_card','reviewer_did_show_question','reviewer_did_show_answer']})
aqt=types.ModuleType('aqt');aqt.mw=mw;aqt.gui_hooks=hooks
sys.modules['aqt']=aqt
w=types.ModuleType('aqt.webview');w.AnkiWebView=Web;sys.modules['aqt.webview']=w
qt=types.ModuleType('aqt.qt');qt.QUrl=MagicMock();qt.QSizePolicy=MagicMock();sys.modules['aqt.qt']=qt
sys.modules['ankicity_test.exporter']=MagicMock()
for name in ['db','webview']:
    spec=importlib.util.spec_from_file_location('ankicity_test.'+name,ROOT/(name+'.py'))
    module=importlib.util.module_from_spec(spec);sys.modules[spec.name]=module;spec.loader.exec_module(module)
web=sys.modules['ankicity_test.webview']

class BridgeTests(unittest.TestCase):
    def setUp(self):
        manager.c=config();manager.reads=0;db.conn.execute('delete from revlog')
        self.view=web.CityWebView.__new__(web.CityWebView);self.view.addon_package='ankicity'
        self.view.send_to_js=MagicMock();self.view.refresh_ui=MagicMock()
        web.show_custom_notification=MagicMock();web.show_in_study_notification=MagicMock()
    def answer(self,id,cid):
        db.conn.execute('insert into revlog values (?,?,3)',(id,cid));web.on_card_answered(None,types.SimpleNamespace(id=cid),3)
    def test_real_revlog_undo_and_duplicate_callback(self):
        before=deepcopy(manager.c['resources']);self.answer(1,7);after=deepcopy(manager.c)
        web.on_card_answered(None,types.SimpleNamespace(id=7),3)
        self.assertEqual(manager.c,after)
        self.answer(2,8);db.conn.execute('delete from revlog');web.on_state_did_undo(None)
        self.assertEqual(manager.c['resources'],before);self.assertEqual(manager.c['current_counter'],1)
        self.answer(3,7);self.assertEqual(manager.c['resources'],after['resources'])
    def test_nonreview_undo_does_not_reverse_review(self):
        self.answer(1,1);before=deepcopy(manager.c);web.on_state_did_undo(None);self.assertEqual(manager.c,before)
    def test_resize_fast_path_and_persistence(self):
        self.view.on_js_message((False,None),'ankicity:resize:{"height":500}',self.view)
        self.assertEqual(manager.reads,0);self.assertEqual(self.view.h,500)
        self.view.on_js_message((False,None),'ankicity:resize_end:{"height":501}',self.view)
        self.assertEqual(manager.c['widget_height'],501)
    def test_bridge_context(self):
        result=self.view.on_js_message((False,None),'ankicity:resize:{"height":500}',object())
        self.assertEqual(result,(False,None))
    def test_difficulty_upgrade_quote_matches_payment(self):
        self.answer(1,1)
        self.view.on_js_message((False,None),'ankicity:set_difficulty:{"difficulty":"hard"}',self.view)
        before=deepcopy(manager.c['resources']);quote=engine.building_quotes(manager.c)[0]['final']
        self.view.on_js_message((False,None),'ankicity:upgrade:{"index":0}',self.view)
        self.assertEqual(manager.c['street_lineup'][0]['tier'],2)
        self.assertEqual(manager.c['resources'],{r:a-quote.get(r,0) for r,a in before.items()})
    def test_invalid_difficulty_does_not_write(self):
        before=deepcopy(manager.c)
        self.view.on_js_message((False,None),'ankicity:set_difficulty:{"difficulty":"oops"}',self.view)
        self.assertEqual(manager.c,before)

    def test_missing_undo_callback_recovers_before_next_answer(self):
        self.answer(1,7);db.conn.execute('delete from revlog where id=1')
        self.answer(2,8)
        events=[e for e in manager.c['review_journal']['events'] if e['type']=='review']
        self.assertEqual([e['active'] for e in events],[False,True])
        self.assertEqual(game.counts_for(manager.c['review_journal'])['86400'],1)

    def test_constructor_registers_actual_bridge_context(self):
        view=web.CityWebView()
        self.assertIs(view._bridge_context,view)
        view.on_js_message((False,None),'ankicity:resize:{"height":420}',view._bridge_context)
        self.assertEqual(view.h,420)

if __name__=='__main__':unittest.main()
