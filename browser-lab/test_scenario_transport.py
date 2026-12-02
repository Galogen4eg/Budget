"""End-to-end mailbox -> shared policy -> real isolated browser, no GitHub writes."""
import json
import time
import unittest
from playwright.sync_api import sync_playwright
from budget_engine import BudgetSite
from engine import digest
from mailbox import Mailbox, OWNER
from scenario_live import ScenarioTransportEngine, PUBLIC_INPUTS


class ScenarioTransportTests(unittest.TestCase):
    def test_mailbox_synthetic_form(self):
        with BudgetSite() as site, sync_playwright() as pw:
            engine = ScenarioTransportEngine(pw, site)
            try:
                box = Mailbox(engine, "test-run", "test-boot", public_inputs=PUBLIC_INPUTS)
                counter = 0
                session = None

                def send(op, args=None):
                    nonlocal counter
                    counter += 1
                    if op == "browser_start":
                        command = {"op": op, "task": "budget-pilot", "mode": "TEST"}
                    else:
                        command = {"op": op, "task": "budget-pilot", "session": session,
                                   "seq": engine.sessions[session].next_seq, "args": args or {}}
                    body = json.dumps({"protocol": "browser-lab-v1", "run": "test-run",
                                       "boot": "test-boot", "id": str(counter), "command": command})
                    response = box.handle({"user": {"id": OWNER}, "created_at": "t",
                                           "updated_at": "t", "body": body})
                    self.assertIsNotNone(response)
                    return response["result"]

                def stable(modal, label, kind):
                    previous = None
                    deadline = time.monotonic() + 20
                    while time.monotonic() < deadline:
                        result = send("browser_state")
                        self.assertEqual(result["status"], "OK", result)
                        state = result["data"]
                        targets = [k for k, row in state["elements"].items()
                                   if row["name"] == label and row["kind"] == kind and row["enabled"]]
                        signature = digest({k: v for k, v in state.items() if k != "revision"})
                        if state["modal_open"] is modal and len(targets) == 1 and signature == previous:
                            return state, targets[0]
                        previous = signature
                        time.sleep(.5)
                    self.fail("SCENARIO_READY_TIMEOUT: " + label)

                started = send("browser_start")
                self.assertEqual(started["status"], "READY")
                session = started["session"]
                state, key = stable(False, "Бюджет", "button")
                result = send("browser_click", {"element": key, "revision": state["revision"]})
                self.assertEqual(result["status"], "OK", result)
                state, key = stable(False, "Добавить операцию", "button")
                result = send("browser_click", {"element": key, "revision": state["revision"]})
                self.assertEqual(result["status"], "OK", result)
                state, key = stable(True, "Сумма операции", "input")
                seq = engine.sessions[session].next_seq
                denied = send("browser_input", {"element": key, "revision": state["revision"],
                                                "text": "NOT_ALLOWED"})
                self.assertEqual(denied.get("error"), "PUBLIC_INPUT_DENIED")
                self.assertEqual(engine.sessions[session].next_seq, seq)
                filled = send("browser_input", {"element": key, "revision": state["revision"],
                                                "text": "45,67"})
                self.assertEqual(filled["status"], "OK", filled)
                state, key = stable(True, "Сумма операции", "input")
                self.assertEqual(state["elements"][key]["value"], "45,67")
                state, submit = stable(True, "Добавить операцию", "button")
                seq = engine.sessions[session].next_seq
                denied = send("browser_click", {"element": submit, "revision": state["revision"]})
                self.assertEqual(denied.get("error"), "SCENARIO_MODAL_UNVERIFIED")
                self.assertEqual(engine.sessions[session].next_seq, seq)
                self.assertEqual(send("browser_state")["data"]["modal_open"], True)
                self.assertEqual(send("browser_navigate", {"url": "https://example.com"}).get("error"),
                                 "SCENARIO_OP_DENIED")
                self.assertEqual(send("browser_close")["session_status"], "CLOSED")
            finally:
                engine.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
