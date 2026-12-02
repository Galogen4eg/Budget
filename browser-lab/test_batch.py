import base64
import hashlib
import unittest
from types import SimpleNamespace
from batch import registration, title, find_task, run_recipe
import json

META=registration("123",2,"f"*40)
def row(number=1,**kw):
    return dict(number=number,state="open",title=title(META),body=json.dumps(META,separators=(",",":")),
                user={"id":248172791},created_at="t",updated_at="t",comments=0,**kw)
class Api:
    def __init__(self,rows):self.rows=rows
    def request(self,method,path):
        if "?" in path:return self.rows
        return next(r for r in self.rows if r["number"]==int(path.split("/")[-1]))
class Engine:
    def __init__(self,broken=False,delay=0,wrong_view=False):
        self.sid="b"*32
        self.sessions={self.sid:SimpleNamespace(next_seq=1)}
        self.ops=[]
        self.broken=broken
        self.delay=delay
        self.wrong_view=wrong_view
    def start(self,*args):return {"status":"READY","session":self.sid}
    def execute(self,c):
        self.ops.append(c["op"]);self.sessions[self.sid].next_seq+=1
        if c["op"]=="browser_state":
            return {"status":"OK","data":{"url":"http://127.0.0.1:4174/","viewport":{"width":390,"height":800 if self.wrong_view else 844},"elements":{"e1":{"name":"Бюджет","enabled":True,"kind":"button"}},"text":"" if self.broken or self.ops.count("browser_state")<=self.delay else "QA исходная операция"}}
        if c["op"]=="browser_screenshot":
            data=b"\x89PNG\r\n\x1a\n"
            return {"status":"OK","data":{"png_base64":base64.b64encode(data).decode(),"sha256":hashlib.sha256(data).hexdigest()}}
        return {"status":"OK","session_status":"CLOSED"}
class Clock:
    def __init__(self):self.t=0
    def __call__(self):return self.t
    def sleep(self,seconds):self.t+=seconds

class BatchTests(unittest.TestCase):
    def test_registration_matches_exact_attempt(self):
        self.assertEqual(find_task(Api([row()]),META),1)
    def test_wrong_owner_ignored(self):
        self.assertIsNone(find_task(Api([{**row(),"user":{"id":1}}]),META))
    def test_modified_registration_rejected(self):
        with self.assertRaisesRegex(RuntimeError,"BATCH_REGISTRATION_UNVERIFIED"):
            find_task(Api([{**row(),"updated_at":"u"}]),META)
    def test_duplicate_rejected(self):
        with self.assertRaisesRegex(RuntimeError,"BATCH_AMBIGUOUS"):
            find_task(Api([row(),row(2)]),META)
    def test_unapproved_command_rejected(self):
        with self.assertRaisesRegex(RuntimeError,"BATCH_REGISTRATION_INVALID"):
            find_task(Api([{**row(),"body":json.dumps({**META,"commands":["browser_input"]})}]),META)
    def test_other_attempt_ignored(self):
        self.assertIsNone(find_task(Api([{**row(),"title":"Browser Lab batch 123 attempt 1"}]),META))
    def test_recipe_runs_and_closes(self):
        engine=Engine();out=[]
        r=run_recipe(engine,META,"a"*32,out.append)
        self.assertEqual(r["outcome"],"PASS")
        self.assertEqual(engine.ops,["browser_state","browser_screenshot","browser_close"])
        self.assertEqual(out[-1]["status"],"BATCH_COMPLETED")
    def test_failed_check_still_closes(self):
        engine=Engine(True);out=[]
        clock=Clock()
        r=run_recipe(engine,META,"a"*32,out.append,sleep=clock.sleep,clock=clock)
        self.assertEqual(r["outcome"],"FAIL")
        self.assertEqual(r["failure_code"],"FIXTURE_MISSING")
        self.assertEqual(clock.t,15)
        self.assertEqual(engine.ops[-1],"browser_close")
        self.assertTrue(all(op=="browser_state" for op in engine.ops[:-1]))

    def test_delayed_fixture(self):
        engine=Engine(delay=3);out=[];clock=Clock()
        r=run_recipe(engine,META,"a"*32,out.append,sleep=clock.sleep,clock=clock)
        self.assertEqual(r["outcome"],"PASS")
        self.assertEqual(engine.ops,["browser_state"]*4+["browser_screenshot","browser_close"])
        self.assertIsNone(r["failure_code"])
    def test_wrong_viewport_fails_without_retry(self):
        engine=Engine(wrong_view=True);out=[];clock=Clock()
        r=run_recipe(engine,META,"a"*32,out.append,sleep=clock.sleep,clock=clock)
        self.assertEqual(r["failure_code"],"WRONG_VIEWPORT")
        self.assertEqual(engine.ops,["browser_state","browser_close"])
    def test_close_failure_preserves_original_cause(self):
        class BrokenClose(Engine):
            def execute(self,c):
                if c["op"]=="browser_close":
                    return {"status":"REJECTED"}
                return super().execute(c)
        engine=BrokenClose(wrong_view=True);clock=Clock()
        r=run_recipe(engine,META,"a"*32,lambda _:None,sleep=clock.sleep,clock=clock)
        self.assertEqual(r["failure_code"],"WRONG_VIEWPORT")
        self.assertEqual(r["close_error"],"CLOSE_FAILED")
    def test_unknown_read_error_not_retried(self):
        class BadRead(Engine):
            def execute(self,c):
                if c["op"]=="browser_state":
                    self.ops.append(c["op"])
                    return {"status":"UNCERTAIN","error":"private text"}
                return super().execute(c)
        engine=BadRead();clock=Clock()
        r=run_recipe(engine,META,"a"*32,lambda _:None,sleep=clock.sleep,clock=clock)
        self.assertEqual(r["failure_code"],"OBSERVE_REJECTED")
        self.assertEqual(engine.ops,["browser_state","browser_close"])
