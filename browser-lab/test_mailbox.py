"""Mailbox contract checks; engine is deliberately a spy in these unit tests."""
import json
import unittest
from mailbox import Mailbox, OWNER, PROTOCOL

class Spy:
    def __init__(self):
        self.calls=0
    def health(self):
        return {"connected":True}
    def start(self, task, mode):
        self.calls+=1
        return {"status":"READY","session":"synthetic"}
    def execute(self, command):
        self.calls+=1
        return {"status":"OK"}
    def active_count(self):
        return 0

class MailboxTest(unittest.TestCase):
    def setUp(self):
        self.engine=Spy()
        self.box=Mailbox(self.engine,"123","boot")
    def message(self, command=None, id="a", author=OWNER, run="123", boot="boot", edited=False):
        return {"user":{"id":author},"created_at":"t","updated_at":"u" if edited else "t",
                "body":json.dumps({"protocol":PROTOCOL,"run":run,"boot":boot,"id":id,
                "command":command or {"op":"browser_start","task":"test","mode":"TEST"}})}
    def test_owner(self):
        self.assertIsNone(self.box.handle(self.message(author=123)))
        self.assertEqual(self.engine.calls,0)
    def test_edited(self):
        self.assertIsNone(self.box.handle(self.message(edited=True)))
    def test_wrong_boot(self):
        self.assertIsNone(self.box.handle(self.message(boot="old")))
        self.assertIsNone(self.box.handle(self.message(run="old")))
    def test_replay(self):
        c=self.message()
        self.assertEqual(self.box.handle(c)["result"]["status"],"READY")
        self.assertTrue(self.box.handle(c)["transport_replayed"])
        self.assertEqual(self.engine.calls,1)
    def test_conflict(self):
        self.box.handle(self.message())
        r=self.box.handle(self.message({"op":"browser_health"}))
        self.assertEqual(r["result"]["error"],"REQUEST_CONFLICT")
    def test_private_input(self):
        r=self.box.handle(self.message({"op":"browser_input","args":{"text":"not-allowed"}}))
        self.assertEqual(r["result"]["error"],"PUBLIC_INPUT_DENIED")
        self.assertEqual(self.engine.calls,0)
    def test_duplicate_keys(self):
        c=self.message()
        c["body"]='{"protocol":"browser-lab-v1","protocol":"browser-lab-v1"}'
        self.assertIsNone(self.box.handle(c))
    def test_shutdown(self):
        self.assertEqual(self.box.handle(self.message({"op":"browser_shutdown"}))["result"]["status"],"OK")
        self.assertTrue(self.box.stopped)
        self.assertEqual(self.box.handle(self.message(id="b"))["result"]["error"],"MAILBOX_LIMIT")
