"""Contract tests for the DEV-08 scenario-only allowlist.

These tests do not grant any additional capability to the legacy CRUD engine.
"""
import unittest
from engine import Rejected
from scenario_policy import authorize


def state(modal=False):
    return {"revision": 7, "modal_open": modal, "elements": {
        "e1": {"enabled": True, "kind": "button", "name": "Бюджет"},
        "e2": {"enabled": True, "kind": "button", "name": "Сохранить изменения"},
        "e3": {"enabled": True, "kind": "button", "name": "Добавить операцию"},
        "e4": {"enabled": True, "kind": "input", "name": "Название в истории"},
    }}


class ScenarioPolicyTests(unittest.TestCase):
    def assert_denied(self, op, args, observed):
        with self.assertRaises(Rejected):
            authorize(op, args, observed)

    def test_allowed_navigation_button(self):
        authorize("browser_click", {"element": "e1", "revision": 7}, state())

    def test_save_button_denied(self):
        self.assert_denied("browser_click", {"element": "e2", "revision": 7}, state())

    def test_same_name_submit_in_modal_denied(self):
        self.assert_denied("browser_click", {"element": "e3", "revision": 7}, state(True))

    def test_unverified_modal_denied(self):
        observed = state()
        del observed["modal_open"]
        self.assert_denied("browser_click", {"element": "e1", "revision": 7}, observed)

    def test_allowed_synthetic_input(self):
        authorize("browser_input", {"element": "e4", "revision": 7, "text": "QA Browser Lab"}, state(True))

    def test_unknown_text_denied(self):
        self.assert_denied("browser_input", {"element": "e4", "revision": 7, "text": "private financial data"}, state(True))

    def test_stale_revision_denied(self):
        self.assert_denied("browser_click", {"element": "e1", "revision": 6}, state())

    def test_external_navigation_denied(self):
        self.assert_denied("browser_navigate", {"url": "https://example.com"}, state())

    def test_unapproved_viewport_denied(self):
        self.assert_denied("browser_viewport", {"width": 500, "height": 500}, state())

    def test_allowed_viewport(self):
        authorize("browser_viewport", {"width": 390, "height": 844}, state())

    def test_unknown_element_denied(self):
        self.assert_denied("browser_click", {"element": "e999", "revision": 7}, state())

    def test_missing_modal_denies_input(self):
        self.assert_denied("browser_input", {"element": "e4", "revision": 7, "text": "QA Browser Lab"}, state())


if __name__ == "__main__":
    unittest.main()
