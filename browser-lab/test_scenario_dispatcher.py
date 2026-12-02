"""DEV-08 integration: real Chromium + isolated Budget/Firebase emulators only."""
import unittest
import time
from playwright.sync_api import sync_playwright
from budget_engine import BudgetSite, BudgetEngine
from scenario_dispatcher import ScenarioDispatcher
from engine import Rejected, digest


def wait_for_stable_state(observe, timeout=20.0, interval=0.5,
                          clock=time.monotonic, sleep=time.sleep):
    """Read-only readiness. Never replay a command or reuse an earlier revision."""
    deadline = clock() + timeout
    previous = None
    consecutive = 0
    while True:
        state = observe()
        buttons = [(key, row) for key, row in state["elements"].items()
                   if row["name"] == "Бюджет" and row["kind"] == "button"
                   and row["enabled"]]
        signature = digest({key: value for key, value in state.items()
                            if key not in {"revision", "modal_open"}})
        if not state["modal_open"] and len(buttons) == 1 and signature == previous:
            consecutive += 1
            if consecutive >= 2:
                return state, buttons[0][0]
        else:
            consecutive = 0
        previous = signature
        if clock() >= deadline:
            raise Rejected("SCENARIO_READY_TIMEOUT")
        sleep(min(interval, max(0, deadline - clock())))


class ScenarioDispatcherIntegration(unittest.TestCase):
    def test_synthetic_navigation_and_denied_save(self):
        with BudgetSite() as site, sync_playwright() as pw:
            engine = BudgetEngine(pw, site)
            try:
                started = engine.start("dev08-policy")
                dispatcher = ScenarioDispatcher(engine, started["session"])
                state, target = wait_for_stable_state(dispatcher.observe)
                result = dispatcher.dispatch("browser_click", {
                    "element": target, "revision": state["revision"],
                }, expected={"modal_open": False})
                self.assertEqual(result["status"], "OK")
                state = dispatcher.observe()
                # Saving/deleting is forbidden even in a synthetic emulator via this new dispatcher.
                forbidden = [(key, row) for key, row in state["elements"].items()
                             if row["kind"] == "button" and
                             ("Сохранить" in row["name"] or "Удалить" in row["name"])]
                for key, row in forbidden:
                    with self.assertRaises(Rejected):
                        dispatcher.dispatch("browser_click", {
                            "element": key, "revision": state["revision"],
                        })
                    state = dispatcher.observe()
                # Open a real synthetic form; the same-name submit button
                # must remain denied while the modal is visible.
                state = dispatcher.observe()
                openers = [(key, row) for key, row in state["elements"].items()
                           if row["name"] == "Добавить операцию"
                           and row["kind"] == "button" and row["enabled"]]
                self.assertTrue(openers, "Synthetic form opener must exist")
                opened = dispatcher.dispatch("browser_click", {
                    "element": openers[0][0], "revision": state["revision"],
                }, expected={"modal_open": False})
                self.assertEqual(opened["status"], "OK")
                state = dispatcher.observe()
                self.assertTrue(state["modal_open"], "Modal must actually be open")
                submit = [(key, row) for key, row in state["elements"].items()
                          if row["kind"] == "button" and
                          row["name"] in {"Добавить операцию", "Сохранить изменения"}]
                # Read-only diagnostic: distinguish a disabled/absent element
                # from an active submit denied by scenario policy.
                print("SUBMIT_PROBE revision=%s modal_open=%s candidates=%s" % (
                    state["revision"], state["modal_open"],
                    [(key, row.get("name"), row.get("kind"), row.get("enabled"),
                      key in state["elements"]) for key, row in submit]), flush=True)
                active_submit = [(key, row) for key, row in submit if row["enabled"]]
                self.assertTrue(active_submit, "An enabled submit must exist for policy verification")
                for key, row in active_submit:
                    with self.assertRaisesRegex(Rejected, "SCENARIO_MODAL_UNVERIFIED|SCENARIO_CLICK_DENIED"):
                        dispatcher.dispatch("browser_click", {
                            "element": key, "revision": state["revision"],
                        })
                    state = dispatcher.observe()
                    self.assertTrue(state["modal_open"], "Denied submit must leave modal open")
                self.assertTrue(state["modal_open"], "Rejected submit must not close modal")
                with self.assertRaises(Rejected):
                    dispatcher.dispatch("browser_navigate", {"url": "https://example.com"})
            finally:
                engine.close()

    def test_readiness_timeout_does_not_dispatch(self):
        calls = []
        ticks = iter([0.0, 0.0, 0.5, 1.0, 1.0, 1.0])
        def observe():
            calls.append("observe")
            return {"elements": {"e1": {"name": "Бюджет", "kind": "button",
                                        "enabled": True}}, "modal_open": False,
                    "text": str(len(calls)), "revision": len(calls)}
        with self.assertRaisesRegex(Rejected, "SCENARIO_READY_TIMEOUT"):
            wait_for_stable_state(observe, timeout=1.0, interval=0.5,
                                  clock=lambda: next(ticks), sleep=lambda _: None)
        self.assertTrue(calls)

    def test_readiness_returns_latest_revision(self):
        calls = []
        def observe():
            calls.append(len(calls) + 1)
            return {"elements": {"e2": {"name": "Бюджет", "kind": "button",
                                        "enabled": True}}, "modal_open": False,
                    "text": "stable", "revision": calls[-1]}
        state, target = wait_for_stable_state(observe, sleep=lambda _: None)
        self.assertEqual((state["revision"], target), (3, "e2"))

    def test_requires_observation_before_action(self):
        with BudgetSite() as site, sync_playwright() as pw:
            engine = BudgetEngine(pw, site)
            try:
                started = engine.start("dev08-observe")
                dispatcher = ScenarioDispatcher(engine, started["session"])
                with self.assertRaisesRegex(Rejected, "SCENARIO_OBSERVATION_REQUIRED"):
                    dispatcher.dispatch("browser_viewport", {"width": 390, "height": 844})
            finally:
                engine.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
