"""DEV-08 integration: real Chromium + isolated Budget/Firebase emulators only."""
import unittest
from playwright.sync_api import sync_playwright
from budget_engine import BudgetSite, BudgetEngine
from scenario_dispatcher import ScenarioDispatcher
from engine import Rejected, digest


class ScenarioDispatcherIntegration(unittest.TestCase):
    def test_synthetic_navigation_and_denied_save(self):
        with BudgetSite() as site, sync_playwright() as pw:
            engine = BudgetEngine(pw, site)
            try:
                started = engine.start("dev08-policy")
                dispatcher = ScenarioDispatcher(engine, started["session"])
                state = dispatcher.observe()
                self.assertEqual(state["modal_open"], False)
                buttons = [(key, row) for key, row in state["elements"].items()
                           if row["name"] == "Бюджет" and row["kind"] == "button" and row["enabled"]]
                self.assertTrue(buttons)
                # Read-only discriminating probe for the first STALE_STATE.
                # Preserve the engine's fail-closed validation; no retries.
                session = engine.sessions[started["session"]]
                fresh, handles, root = engine._scan(session)
                try:
                    snapshot_ok = digest(fresh) == session.snapshot
                    root_ok = root is not None and session.root.evaluate(
                        "(a,b)=>a===b", root
                    )
                    target = buttons[0][0]
                    handle_ok = target in handles and session.handles[target].evaluate(
                        "(a,b)=>a===b && a.isConnected", handles[target]
                    )
                    # These booleans identify which engine invariant failed,
                    # without emitting user data or bypassing any safeguard.
                    self.assertTrue(
                        snapshot_ok and root_ok and handle_ok,
                        "STALE_PROBE snapshot=%s root=%s handle=%s revision=%s" %
                        (snapshot_ok, root_ok, handle_ok, state["revision"]),
                    )
                finally:
                    engine._dispose(handles, root)
                result = dispatcher.dispatch("browser_click", {
                    "element": buttons[0][0], "revision": state["revision"],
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
                self.assertTrue(submit, "Actual submit must be discovered")
                for key, row in submit:
                    with self.assertRaisesRegex(Rejected, "SCENARIO_MODAL_UNVERIFIED|SCENARIO_CLICK_DENIED"):
                        dispatcher.dispatch("browser_click", {
                            "element": key, "revision": state["revision"],
                        })
                    state = dispatcher.observe()
                self.assertTrue(state["modal_open"], "Rejected submit must not close modal")
                with self.assertRaises(Rejected):
                    dispatcher.dispatch("browser_navigate", {"url": "https://example.com"})
            finally:
                engine.close()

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
