"""Synthetic wire contract: byte-identical image, bounded responses and no silent truncation."""
import base64
import hashlib
import unittest
from visual_wire import wire_parts, MAX_ENCODED
from mailbox import Mailbox
from test_mailbox import Spy
from test_recovery import message

class VisualWireTests(unittest.TestCase):
    def make(self,size):
        raw=b"\x89PNG\r\n\x1a\n"+bytes(i%251 for i in range(size))
        return raw,{"protocol":"browser-lab-v1","run":"123","boot":"boot","id":"shot",
            "result":{"status":"OK","data":{"png_base64":base64.b64encode(raw).decode(),
                      "sha256":hashlib.sha256(raw).hexdigest(),"viewport":{"width":390,"height":844}}}}
    def test_small_response_unchanged(self):
        _,r=self.make(20)
        self.assertEqual(wire_parts(r),[r])
    def test_large_response_round_trip(self):
        raw,r=self.make(150000)
        parts=wire_parts(r)
        self.assertGreater(len(parts),2)
        self.assertEqual(base64.b64decode("".join(p["base64"] for p in parts[:-1])),raw)
        self.assertEqual(parts[-1]["result"]["data"]["image_parts"],len(parts)-1)
        self.assertNotIn("png_base64",parts[-1]["result"]["data"])
        self.assertEqual([p["index"] for p in parts[:-1]],list(range(len(parts)-1)))
    def test_invalid_hash(self):
        _,r=self.make(150000)
        r["result"]["data"]["sha256"]="wrong"
        with self.assertRaises(ValueError):wire_parts(r)
    def test_over_limit(self):
        _,r=self.make(MAX_ENCODED)
        with self.assertRaises(ValueError):wire_parts(r)
    def test_large_non_image_rejected(self):
        with self.assertRaises(ValueError):wire_parts({"result":{"status":"OK","data":"x"*70000}})
    def test_default_mailbox_keeps_evidence_limit(self):
        _,r=self.make(150000)
        class ImageSpy(Spy):
            def execute(self,command):return r["result"]
        b=Mailbox(ImageSpy(),"123","boot")
        try:
            self.assertEqual(b.handle(message(command={"op":"browser_screenshot"}))["result"]["error"],"EVIDENCE_LIMIT")
        finally:b.journal.close()
    def test_opt_in_retains_image_for_framing(self):
        _,r=self.make(150000)
        class ImageSpy(Spy):
            def execute(self,command):return r["result"]
        b=Mailbox(ImageSpy(),"123","boot",chunk_png=True)
        try:
            result=b.handle(message(command={"op":"browser_screenshot"}))
            self.assertEqual(result["result"],r["result"])
            self.assertGreater(len(wire_parts(result)),2)
        finally:b.journal.close()

class BudgetPilotPolicyTests(unittest.TestCase):
    def test_allowed_operation_boundary(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        from budget_engine import BudgetEngine
        from budget_live import BudgetPilotEngine
        from engine import Rejected
        pilot=object.__new__(BudgetPilotEngine)
        with patch.object(BudgetEngine,"_validate_args"):
            for op in ("browser_input","browser_select","browser_reload","browser_navigate"):
                with self.assertRaisesRegex(Rejected,"PILOT_OP_DENIED"):
                    pilot._validate_args(None,op,{})
            for op,args in (("browser_scroll",{"dy":500}),("browser_theme",{"theme":"dark"})):
                pilot._validate_args(None,op,args)
            s=SimpleNamespace(elements={"e1":{"kind":"button","name":"Удалить операцию"}},handles={})
            with self.assertRaisesRegex(Rejected,"PILOT_ACTION_DENIED"):
                pilot._validate_args(s,"browser_click",{"element":"e1"})
            s.elements["e1"]["name"]="Добавить операцию"
            s.handles["e1"]=SimpleNamespace(evaluate=lambda _:True)
            with self.assertRaisesRegex(Rejected,"PILOT_ACTION_DENIED"):
                pilot._validate_args(s,"browser_click",{"element":"e1"})
            s.handles["e1"]=SimpleNamespace(evaluate=lambda _:False)
            pilot._validate_args(s,"browser_click",{"element":"e1"})
        with self.assertRaisesRegex(Rejected,"PILOT_TASK_DENIED"):
            pilot.start("arbitrary-task")

    def test_visual_controls_preserve_engine_validation(self):
        from unittest.mock import patch
        from budget_engine import BudgetEngine
        from budget_live import BudgetPilotEngine
        from engine import Engine, Rejected
        pilot=object.__new__(BudgetPilotEngine)
        # Isolate the authenticated-page prerequisite while retaining the actual
        # base engine argument constraints for these non-element operations.
        with patch.object(BudgetEngine,"_validate_args",lambda self,s,op,args:Engine._validate_args(self,s,op,args)):
            for op,args in (("browser_scroll",{"dy":1001}),("browser_scroll",{"dy":True}),
                            ("browser_theme",{"theme":"invalid"}),("browser_theme",{"theme":"dark","extra":1})):
                with self.assertRaises(Rejected):
                    pilot._validate_args(None,op,args)
            for op,args in (("browser_scroll",{"dy":-500}),("browser_theme",{"theme":"light"})):
                pilot._validate_args(None,op,args)


class PilotLifetimeTests(unittest.TestCase):
    def test_idle_limit_is_scoped_and_hard_lifetime_is_bounded(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        from engine import Engine
        from budget_live import BudgetPilotEngine, PILOT_IDLE_SECONDS, PILOT_LIFETIME_SECONDS
        self.assertEqual(Engine.session_idle_seconds,180)
        self.assertEqual(PILOT_IDLE_SECONDS,600)
        self.assertEqual(PILOT_LIFETIME_SECONDS,900)
        pilot=object.__new__(BudgetPilotEngine)
        pilot._close=Mock()
        session=SimpleNamespace(status="READY",created=0,touched=0)
        pilot.sessions={"s":session}
        pilot.clock=lambda:599
        pilot.reap()
        pilot._close.assert_not_called()
        pilot.clock=lambda:600
        pilot.reap()
        pilot._close.assert_called_once_with(session,"EXPIRED")

    def test_invalid_channel_lifetimes_fail_before_startup(self):
        from mailbox import main
        for idle,lifetime in ((0,360),(600,360),(600,901),(True,360)):
            with self.assertRaisesRegex(ValueError,"INVALID_CHANNEL_TIMEOUT"):
                main(idle_seconds=idle,lifetime_seconds=lifetime)
