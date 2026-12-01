"""DEV-03 behavior tests on a real HTTP server and Chrome."""
import base64
import unittest
from playwright.sync_api import sync_playwright
from app_engine import AppEngine, TestSite

class AppEngineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.site=TestSite().__enter__()
        cls.p=sync_playwright().start()
        cls.e=AppEngine(cls.p,cls.site)
    @classmethod
    def tearDownClass(cls):
        cls.e.close()
        cls.p.stop()
        cls.site.__exit__(None,None,None)
    def setUp(self):
        self.sid=self.e.start("synthetic-app")["session"]
        self.s=self.e.sessions[self.sid]
    def tearDown(self):
        if self.s.status in {"READY","UNCERTAIN"}:
            self.e._close(self.s,"CLOSED")
    def send(self,op,args=None):
        return self.e.execute(dict(task=self.s.task,session=self.sid,seq=self.s.next_seq,op=op,args=args or {}))
    def ok(self,op,args=None):
        r=self.send(op,args)
        self.assertEqual(r["status"],"OK",r)
        return r["data"]
    def reject(self,op,error,args=None):
        r=self.send(op,args)
        self.assertEqual((r["status"],r["error"]),("REJECTED",error),r)
    def state(self):
        return self.ok("browser_state")
    def element(self,state,name,kind=None):
        matches=[k for k,v in state["elements"].items() if v["name"]==name and (kind is None or v["kind"]==kind)]
        self.assertEqual(len(matches),1,(name,state["elements"]))
        return matches[0]
    def act(self,state,op,name,kind=None,**extra):
        return self.ok(op,dict(element=self.element(state,name,kind),revision=state["revision"],**extra))["state"]
    def modal(self):
        return self.act(self.state(),"browser_click","New operation","button")
    def test_01_discovery(self):
        s=self.state()
        self.assertEqual(s["url"],self.site.origin+"/")
        self.assertEqual(self.e.health()["mode"],"LOCAL_SYNTHETIC_APP")
        self.assertIn("Sample operations",s["text"])
        self.assertFalse(any(v["name"]=="Hidden action" for v in s["elements"].values()))
        self.assertFalse(s["elements"][self.element(s,"Unavailable")]["enabled"])
        self.assertTrue(all(k.startswith("e") for k in s["elements"]))
    def test_02_modal_form(self):
        s=self.modal()
        self.assertFalse(s["elements"][self.element(s,"New operation")]["enabled"])
        s=self.act(s,"browser_input","Description","input",text="test-alpha")
        s=self.act(s,"browser_select","Category","select",value="food")
        s=self.act(s,"browser_input","Notes","input",text="synthetic")
        s=self.act(s,"browser_click","Flag","toggle")
        self.assertTrue(s["elements"][self.element(s,"Flag")]["checked"])
        s=self.act(s,"browser_click","Save","button")
        self.assertIn("test-alpha / food",s["text"])
        self.assertIn("Saved",s["text"])
        s=self.act(s,"browser_click","Delete","button")
        self.assertNotIn("test-alpha / food",s["text"])
        self.assertIn("Deleted",s["text"])
    def test_03_required_validation(self):
        s=self.modal()
        s=self.act(s,"browser_click","Save","button")
        row=s["elements"][self.element(s,"Description")]
        self.assertTrue(row["required"])
        self.assertFalse(row["valid"])
        self.assertIn("No records",s["text"])
        self.assertNotIn("Saved",s["text"])
    def test_04_options(self):
        s=self.modal()
        key=self.element(s,"Category")
        self.assertTrue(any(o["value"]=="food" and o["enabled"] for o in s["elements"][key]["options"]))
        self.reject("browser_select","INVALID_OPTION",dict(element=key,revision=s["revision"],value="off"))
    def test_05_navigation(self):
        s=self.act(self.state(),"browser_click","Help","link")
        self.assertEqual(s["url"],self.site.origin+"/help")
        s=self.ok("browser_navigate",{"url":self.site.origin+"/"})["state"]
        self.assertIn("Sample operations",s["text"])
    def test_06_forbidden_target(self):
        for url in ["https://example.com",self.site.origin+"/unknown",self.site.origin+"/?x=1","file:///etc/passwd"]:
            self.reject("browser_navigate","TARGET_DENIED",{"url":url})
        self.assertEqual(self.state()["url"],self.site.origin+"/")
    def test_07_stale_identical_replacement(self):
        s=self.state()
        key=self.element(s,"New operation")
        self.s.page.locator("#new").evaluate("el=>el.replaceWith(el.cloneNode(true))")
        self.reject("browser_click","STALE_STATE",{"element":key,"revision":s["revision"]})
        self.assertFalse(self.s.page.locator("dialog").is_visible())
    def test_08_stale_revision(self):
        old=self.state()
        self.state()
        self.reject("browser_click","STALE_STATE",{"element":self.element(old,"New operation"),"revision":old["revision"]})
    def test_09_secret_fields_and_arbitrary_selector(self):
        self.s.page.evaluate("""()=>{const p=document.createElement('input');p.type='password';p.value='synthetic-secret';document.body.append(p);
        const f=document.createElement('input');f.type='file';document.body.append(f)}""")
        s=self.state()
        self.assertFalse(any(v["type"] in {"password","file"} for v in s["elements"].values()))
        self.assertNotIn("synthetic-secret",str(s))
        self.reject("browser_click","ELEMENT_DENIED",{"element":"#new","revision":s["revision"]})
    def test_10_screenshot(self):
        self.modal()
        r=self.ok("browser_screenshot")
        self.assertEqual(base64.b64decode(r["png_base64"])[:8],b"\x89PNG\r\n\x1a\n")
        self.assertEqual(r["viewport"],{"width":390,"height":844})
    def test_11_route_block(self):
        with self.assertRaises(Exception):
            self.s.page.goto("https://example.com",timeout=5000)
        self.assertGreaterEqual(self.s.blocked_requests,1)
    def test_12_unapproved_input(self):
        s=self.modal()
        self.reject("browser_input","INVALID_INPUT",{"element":self.element(s,"Description"),"revision":s["revision"],"text":"private"})
    def test_13_disabled_element(self):
        s=self.state()
        self.reject("browser_click","ELEMENT_UNAVAILABLE",{"element":self.element(s,"Unavailable"),"revision":s["revision"]})
    def test_14_same_url_new_document(self):
        s=self.state()
        self.s.page.reload()
        r=self.send("browser_click",{"element":self.element(s,"New operation"),"revision":s["revision"]})
        self.assertEqual(r["status"],"REJECTED")
        self.assertIn(r["error"],{"STALE_STATE","OBSERVATION_FAILED"})
        self.assertFalse(self.s.page.locator("dialog").is_visible())
if __name__=="__main__":
    unittest.main(verbosity=2)
