"""DEV-04 recovery contract tests; network faults are simulated explicitly."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from mailbox import Mailbox, OWNER, PROTOCOL
from recovery import Journal, retry_read, publish_confirmed
from test_mailbox import Spy

def message(id="a",boot="boot",command=None):
    return {"user":{"id":OWNER},"created_at":"t","updated_at":"t",
            "body":json.dumps({"protocol":PROTOCOL,"run":"123","boot":boot,"id":id,
                "command":command or {"op":"browser_start","task":"test","mode":"TEST"}})}
def bot(response,login="github-actions[bot]",type="Bot"):
    return {"user":{"login":login,"type":type},"body":json.dumps(response)}

class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.path=str(Path(self.temp.name)/"journal.sqlite")
        self.j=Journal(self.path,"123","boot")
        self.spy=Spy()
    def tearDown(self):
        self.j.close()
        self.temp.cleanup()
    def reopen(self):
        self.j.close()
        self.j=Journal(self.path,"123","boot")
    def test_completed_reopen_no_execution(self):
        b=Mailbox(self.spy,"123","boot",self.j)
        result=b.handle(message())
        self.assertEqual(self.j.summary(),{"FINAL":1})
        self.reopen()
        next_engine=Spy()
        b=Mailbox(next_engine,"123","boot",self.j)
        self.assertTrue(b.handle(message())["transport_replayed"])
        self.assertEqual(b.handle(message())["result"],result["result"])
        self.assertEqual(b.handle(message("b"))["result"]["error"],"RECOVERY_ONLY")
        self.assertEqual(next_engine.calls,0)
    def test_pending_reopen_no_execution(self):
        b=Mailbox(self.spy,"123","boot",self.j)
        with patch.object(self.j,"finish",side_effect=RuntimeError("simulated crash after action")):
            with self.assertRaises(RuntimeError):
                b.handle(message())
        self.assertEqual(self.spy.calls,1)
        self.assertEqual(self.j.summary(),{"PENDING":1})
        self.reopen()
        next_engine=Spy()
        b=Mailbox(next_engine,"123","boot",self.j)
        result=b.handle(message())
        self.assertEqual(result["result"]["status"],"UNCERTAIN")
        self.assertTrue(result["transport_replayed"])
        self.assertEqual(next_engine.calls,0)
    def test_intent_failure_prevents_action(self):
        b=Mailbox(self.spy,"123","boot",self.j)
        with patch.object(self.j,"begin",side_effect=RuntimeError("disk unavailable")):
            with self.assertRaises(RuntimeError):
                b.handle(message())
        self.assertEqual(self.spy.calls,0)
    def test_wrong_boot(self):
        with self.assertRaisesRegex(RuntimeError,"JOURNAL_IDENTITY_MISMATCH"):
            Journal(self.path,"123","another-boot")
    def test_conflict_after_reopen(self):
        b=Mailbox(self.spy,"123","boot",self.j)
        b.handle(message())
        self.reopen()
        b=Mailbox(Spy(),"123","boot",self.j)
        self.assertEqual(b.handle(message(command={"op":"browser_health"}))["result"]["error"],"REQUEST_CONFLICT")
    def test_lost_ack(self):
        sent=[]
        response={"id":"click","result":{"status":"OK"}}
        def publish(r):
            sent.append(r)
            raise TimeoutError()
        self.assertTrue(publish_confirmed(publish,lambda:[bot(response)],response,sleep=lambda _:None))
        self.assertEqual(sent,[response])
    def test_missing_ack_no_second_post(self):
        sent=[]
        response={"id":"click"}
        def publish(r):
            sent.append(r)
            raise TimeoutError()
        with self.assertRaisesRegex(RuntimeError,"PUBLICATION_UNVERIFIED"):
            publish_confirmed(publish,lambda:[bot(response,"unknown","User")],response,sleep=lambda _:None)
        self.assertEqual(sent,[response])
    def test_read_retry(self):
        calls=[]
        def read():
            calls.append(1)
            if len(calls)<3:
                raise TimeoutError()
            return "OK"
        self.assertEqual(retry_read(read,sleep=lambda _:None),"OK")
        self.assertEqual(len(calls),3)
    def test_permission_denied_not_retried(self):
        calls=[]
        def read():
            calls.append(1)
            raise HTTPError("https://example.invalid",403,"denied",{},None)
        with self.assertRaises(HTTPError):
            retry_read(read,sleep=lambda _:None)
        self.assertEqual(len(calls),1)
    def test_successful_publish_not_replayed(self):
        self.assertFalse(publish_confirmed(lambda r:None,lambda:self.fail("unexpected read"),{"id":"ok"}))
