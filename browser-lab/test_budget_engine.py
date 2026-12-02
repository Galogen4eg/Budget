"""Real Budget UI acceptance through Browser Lab commands, emulator only."""
import base64
import time
import unittest
from playwright.sync_api import sync_playwright
from budget_engine import BudgetSite, BudgetEngine, ORIGIN
from engine import Rejected

class BudgetEngineTests(unittest.TestCase):
    def test_real_budget_navigation_and_crud(self):
        with BudgetSite() as site, sync_playwright() as pw:
            engine=BudgetEngine(pw,site)
            try:
                start=engine.start("budget-pilot")
                sid=start["session"]
                session=engine.sessions[sid]
                def command(op,args=None):
                    r=engine.execute({"task":"budget-pilot","session":sid,
                        "seq":session.next_seq,"op":op,"args":args or {}})
                    self.assertEqual(r["status"],"OK",r.get("error"))
                    return r["data"]
                def observe():
                    for attempt in range(3):
                        seq=session.next_seq
                        r=engine.execute({"task":"budget-pilot","session":sid,
                            "seq":seq,"op":"browser_state","args":{}})
                        if r["status"]=="OK":
                            return r["data"]
                        transient=(r["status"],r.get("error"))==("RETRYABLE","OBSERVATION_FAILED")
                        restoring=(r["status"],r.get("error"))==("REJECTED","AUTHENTICATED_TEST_PAGE_REQUIRED")
                        if not (transient or restoring) or attempt==2:
                            self.fail("OBSERVATION: "+str((r["status"],r.get("error"))))
                        self.assertEqual(session.next_seq,seq+int(transient))
                        print("RETRY_READ_ONLY "+r["error"],flush=True)
                        time.sleep(.5*(attempt+1))
                    self.fail("READ_RETRY_LIMIT")
                def locate(state,name,kind=None):
                    found=[k for k,e in state["elements"].items() if e["name"]==name and e["enabled"] and (kind is None or e["kind"]==kind)]
                    self.assertTrue(found,"ELEMENT_NOT_DISCOVERED: "+name)
                    return found[0]
                def act(state,name,op="browser_click",kind=None,**args):
                    # Mirror the chat coordinator: only a known pre-dispatch rejection
                    # permits a fresh observation and a newly resolved command.
                    for attempt in range(3):
                        seq=session.next_seq
                        r=engine.execute({"task":"budget-pilot","session":sid,"seq":seq,
                            "op":op,"args":{"element":locate(state,name,kind),"revision":state["revision"],**args}})
                        if r["status"]=="OK":
                            return r["data"]["state"]
                        if (r["status"],r.get("error"))!=("REJECTED","STALE_STATE") or attempt==2:
                            self.fail(name+": "+str(r.get("error")))
                        self.assertEqual(session.next_seq,seq,"Pre-dispatch rejection must not consume sequence")
                        print("REFRESH_AFTER_STALE_STATE "+name,flush=True)
                        state=observe()
                    self.fail("STALE_STATE_RETRY_LIMIT")
                def wait_name(name,kind=None,present=True):
                    deadline=time.monotonic()+15
                    while time.monotonic()<deadline:
                        state=observe()
                        seen=any(e["name"]==name and e["enabled"] and (kind is None or e["kind"]==kind) for e in state["elements"].values())
                        if seen==present:return state
                        time.sleep(.25)
                    self.fail("EXPECTED_STATE_NOT_OBSERVED: "+name)
                self.assertEqual(engine.health()["mode"],"BUDGET_EMULATOR")
                state=wait_name("Бюджет","button")
                state=act(state,"Бюджет",kind="button")
                state=wait_name("Редактировать операцию: QA исходная операция","button")
                print("PASS BUDGET_LAB_NAVIGATION",flush=True)
                state=act(state,"Добавить операцию",kind="button")
                state=wait_name("Название в истории","input")
                state=act(state,"Название в истории","browser_input","input",text="QA Browser Lab")
                state=act(state,"Сумма операции","browser_input","input",text="45,67")
                # The modal submit button is distinguished from the underlying page action.
                state=act(state,"Добавить операцию",kind="button")
                state=wait_name("Редактировать операцию: QA Browser Lab","button")
                print("PASS BUDGET_LAB_CREATE_VISIBLE",flush=True)
                state=act(state,"Редактировать операцию: QA Browser Lab",kind="button")
                state=wait_name("Название в истории","input")
                state=act(state,"Название в истории","browser_input","input",text="QA Browser Lab edited")
                state=act(state,"Сумма операции","browser_input","input",text="56.78")
                state=act(state,"Сохранить изменения",kind="button")
                state=wait_name("Редактировать операцию: QA Browser Lab edited","button")
                print("PASS BUDGET_LAB_EDIT_VISIBLE",flush=True)
                shot=command("browser_screenshot")
                self.assertTrue(base64.b64decode(shot["png_base64"]).startswith(b"\x89PNG\r\n\x1a\n"))
                state=observe()
                state=act(state,"Редактировать операцию: QA Browser Lab edited",kind="button")
                state=wait_name("Удалить операцию","button")
                state=act(state,"Удалить операцию",kind="button")
                state=wait_name("Подтвердить удаление","button")
                state=act(state,"Подтвердить удаление",kind="button")
                state=wait_name("Редактировать операцию: QA Browser Lab edited","button",False)
                state=wait_name("Редактировать операцию: QA исходная операция","button")
                command("browser_reload")
                state=wait_name("Бюджет","button")
                state=act(state,"Бюджет",kind="button")
                state=wait_name("Редактировать операцию: QA исходная операция","button")
                self.assertFalse(any("QA Browser Lab edited" in e["name"] for e in state["elements"].values()))
                print("PASS BUDGET_LAB_DELETE_RELOAD_UI",flush=True)
                denied=engine.execute({"task":"budget-pilot","session":sid,"seq":session.next_seq,
                     "op":"browser_navigate","args":{"url":"https://example.com"}})
                self.assertEqual(denied["status"],"REJECTED")
                self.assertEqual(denied["error"],"TARGET_DENIED")
                command("browser_close")
            finally:
                engine.close()

if __name__=="__main__":
    unittest.main(verbosity=2)
