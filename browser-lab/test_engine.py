"""DEV-01 tests. Real Chrome, controlled synthetic fixtures, no Budget data."""
import base64
import hashlib
import unittest
from unittest.mock import patch
from playwright.sync_api import sync_playwright
from engine import Engine, Rejected, ORIGIN, VIEWS

class BrowserEngineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p=sync_playwright().start()
        cls.now=0
        cls.e=Engine(cls.p,clock=lambda:cls.now)
    @classmethod
    def tearDownClass(cls):
        cls.e.close()
        cls.p.stop()
    def setUp(self):
        type(self).now=0
        self.s=self.e.start("task-a")["session"]
    def tearDown(self):
        for s in self.e.sessions.values():
            if s.status in {"READY","UNCERTAIN"}:
                self.e._close(s,"CLOSED")
    def send(self,op,args=None,seq=None,sid=None,task="task-a"):
        sid=sid or self.s
        seq=self.e.sessions[sid].next_seq if seq is None else seq
        return self.e.execute(dict(task=task,session=sid,seq=seq,op=op,args=args or {}))
    def ok(self,op,args=None,**kw):
        r=self.send(op,args,**kw)
        self.assertEqual(r["status"],"OK",r)
        return r["data"]
    def reject(self,op,error,args=None,**kw):
        r=self.send(op,args,**kw)
        self.assertEqual((r["status"],r["error"]),("REJECTED",error),r)
    def state(self):
        return self.ok("browser_state")
    def test_01_health(self):
        self.assertTrue(self.e.health()["connected"])
        self.assertEqual(self.e.health()["mode"],"SYNTHETIC_ONLY")
    def test_02_click_and_replay(self):
        s=self.state()
        args={"element":"increment","revision":s["revision"]}
        one=self.ok("browser_click",args,seq=2)["state"]
        self.assertEqual(one["counter"],1)
        replay=self.send("browser_click",args,seq=2)
        self.assertTrue(replay["replayed"])
        self.assertEqual(replay["data"]["state"]["counter"],1)
        self.assertEqual(self.state()["counter"],1)
        self.reject("browser_click","SEQ_CONFLICT",{"element":"details","revision":s["revision"]},seq=2)
    def test_03_stale_revision(self):
        s=self.state()
        self.state()
        self.reject("browser_click","STALE_STATE",{"element":"increment","revision":s["revision"]})
        self.assertEqual(self.state()["counter"],0)
    def test_04_observation_changed(self):
        s=self.state()
        self.e.sessions[self.s].page.locator("#increment").click()
        self.reject("browser_click","STALE_STATE",{"element":"increment","revision":s["revision"]})
        self.assertEqual(self.state()["counter"],1)
    def test_05_form_and_select(self):
        s=self.state()
        s=self.ok("browser_input",{"element":"name","revision":s["revision"],"text":"synthetic"})["state"]
        self.assertEqual(s["elements"]["name"]["text"],"synthetic")
        s=self.ok("browser_select",{"element":"category","revision":s["revision"],"value":"b"})["state"]
        self.assertEqual(s["elements"]["category"]["text"],"b")
    def test_06_navigation(self):
        s=self.state()
        s=self.ok("browser_click",{"element":"details","revision":s["revision"]})["state"]
        self.assertEqual(s["url"],ORIGIN+"/detail")
        self.reject("browser_click","ELEMENT_UNAVAILABLE",{"element":"increment","revision":s["revision"]})
        s=self.ok("browser_navigate",{"fixture":"home"})["state"]
        self.assertEqual(s["counter"],0)
    def test_07_denied_input(self):
        self.reject("browser_navigate","TARGET_DENIED",{"fixture":"https://example.com"})
        self.reject("browser_eval","OP_DENIED",{"code":"1+1"})
        self.reject("browser_state","INVALID_ARGS",{"extra":True})
        self.reject("browser_viewport","INVALID_VIEWPORT",{"width":True,"height":844})
        self.reject("browser_click","ELEMENT_DENIED",{"element":"#anything","revision":0})
        self.reject("browser_state","SEQ_OUT_OF_ORDER",seq=3)
    def test_08_isolation(self):
        other=self.e.start("task-b")["session"]
        self.reject("browser_state","SESSION_MISMATCH",sid=other)
        s=self.state()
        self.ok("browser_click",{"element":"increment","revision":s["revision"]})
        b=self.ok("browser_state",sid=other,task="task-b")
        self.assertEqual(b["counter"],0)
        self.assertEqual(self.state()["counter"],1)
        self.e.sessions[self.s].context.add_cookies([{"name":"synthetic","value":"1","url":ORIGIN}])
        self.assertEqual(self.e.sessions[other].context.cookies(),[])
    def test_09_limits(self):
        self.e.start("task-b")
        self.e.start("task-c")
        with self.assertRaisesRegex(Rejected,"SESSION_LIMIT"):
            self.e.start("task-d")
        with self.assertRaisesRegex(Rejected,"SYNTHETIC_TEST_ONLY"):
            self.e.start("production",mode="PRODUCTION")
    def test_10_screenshot_and_viewports(self):
        for w,h in sorted(VIEWS):
            self.ok("browser_viewport",{"width":w,"height":h})
            data=self.ok("browser_screenshot")
            png=base64.b64decode(data["png_base64"],validate=True)
            self.assertEqual(png[:8],b"\x89PNG\r\n\x1a\n")
            self.assertEqual(int.from_bytes(png[16:20],"big"),w)
            self.assertEqual(int.from_bytes(png[20:24],"big"),h)
            self.assertEqual(hashlib.sha256(png).hexdigest(),data["sha256"])
    def test_11_theme_reload_scroll(self):
        self.ok("browser_theme",{"theme":"dark"})
        self.assertTrue(self.e.sessions[self.s].page.evaluate("matchMedia('(prefers-color-scheme: dark)').matches"))
        self.ok("browser_scroll",{"dy":500})
        self.ok("browser_reload")
        self.assertEqual(self.state()["counter"],0)
    def test_12_uncertain_is_not_replayed(self):
        self.e.sessions[self.s].page.close()
        r=self.send("browser_reload")
        self.assertEqual(r["status"],"UNCERTAIN")
        retry=self.send("browser_reload",seq=1)
        self.assertTrue(retry["replayed"])
        self.reject("browser_state","RECONCILIATION_REQUIRED")
        self.ok("browser_cancel")
    def test_13_expiry_cancel(self):
        type(self).now=181
        self.reject("browser_state","SESSION_TERMINAL")
        self.assertEqual(self.e.sessions[self.s].status,"EXPIRED")
        self.assertEqual(len(self.e.sessions[self.s].context.pages),0)
    def test_14_close(self):
        self.ok("browser_close")
        self.assertTrue(self.send("browser_close",seq=1)["replayed"])
        self.reject("browser_state","SESSION_TERMINAL")
    def test_15_outbound_block(self):
        s=self.e.sessions[self.s]
        with self.assertRaises(Exception):
            s.page.goto("https://example.com",timeout=5000)
        self.assertGreaterEqual(s.blocked_requests,1)
    def test_16_action_limit(self):
        for _ in range(100):
            self.ok("browser_state")
        self.reject("browser_state","ACTION_LIMIT")
        self.ok("browser_close")
    def test_17_failed_read_recoverable_without_mutation(self):
        previous=self.state()
        s=self.e.sessions[self.s]
        seq=s.next_seq
        with patch.object(self.e,"_state",side_effect=RuntimeError("simulated transient observation failure")):
            r=self.send("browser_state")
            self.assertEqual((r["status"],r["error"]),("RETRYABLE","OBSERVATION_FAILED"))
        self.assertEqual(s.status,"READY")
        self.assertEqual(s.next_seq,seq+1)
        self.assertIsNone(s.snapshot)
        self.assertTrue(self.send("browser_state",seq=seq)["replayed"])
        self.reject("browser_click","STALE_STATE",{"element":"increment","revision":previous["revision"]})
        fresh=self.state()
        self.assertEqual(fresh["counter"],0)
        self.ok("browser_click",{"element":"increment","revision":fresh["revision"]})
        self.assertEqual(self.state()["counter"],1)
    def test_18_post_click_observation_failure_remains_uncertain(self):
        state=self.state()
        s=self.e.sessions[self.s]
        args={"element":"increment","revision":state["revision"]}
        seq=s.next_seq
        with patch.object(self.e,"_state",side_effect=RuntimeError("simulated post-click observation failure")):
            r=self.send("browser_click",args)
        self.assertEqual(r["status"],"UNCERTAIN")
        self.assertEqual(s.page.locator("#count").inner_text(),"1")
        self.assertTrue(self.send("browser_click",args,seq=seq)["replayed"])
        self.assertEqual(s.page.locator("#count").inner_text(),"1")
        self.reject("browser_state","RECONCILIATION_REQUIRED")
        self.ok("browser_cancel")
    def test_19_closed_page_read_is_not_retryable(self):
        self.e.sessions[self.s].page.close()
        r=self.send("browser_state")
        self.assertEqual(r["status"],"UNCERTAIN")
        self.reject("browser_state","RECONCILIATION_REQUIRED")
        self.ok("browser_cancel")
if __name__=="__main__":
    unittest.main(verbosity=2)
