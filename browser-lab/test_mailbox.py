"""Mailbox contract checks; engine is deliberately a spy in these unit tests."""
import json
import unittest
from mailbox import Mailbox, GitHub, OWNER, PROTOCOL, MAX_COMMENT_PAGES, COMMENTS_PER_PAGE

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


class CommentPaginationTests(unittest.TestCase):
    def make(self,pages):
        from unittest.mock import Mock
        gh=object.__new__(GitHub)
        gh.request=Mock(side_effect=pages)
        return gh
    def rows(self,start,count):
        return [{"id":i} for i in range(start,start+count)]
    def test_second_page(self):
        gh=self.make([self.rows(i*20+1,20) for i in range(5)]+[self.rows(101,12)])
        self.assertEqual(gh.comments(),self.rows(1,112))
        self.assertEqual(gh.request.call_count,6)
        gh.request.assert_any_call(suffix="/comments?per_page=20&page=6")
    def test_exact_page_boundary(self):
        gh=self.make([self.rows(1,20),[]])
        self.assertEqual(gh.comments(),self.rows(1,20))
    def test_empty_mailbox(self):
        gh=self.make([[]])
        self.assertEqual(gh.comments(),[])
        self.assertEqual(gh.request.call_count,1)
    def test_bound_fails_closed(self):
        gh=self.make([self.rows(i*COMMENTS_PER_PAGE+1,COMMENTS_PER_PAGE) for i in range(MAX_COMMENT_PAGES)])
        with self.assertRaisesRegex(RuntimeError,"COMMENT_LIMIT"):
            gh.comments()
        self.assertEqual(gh.request.call_count,MAX_COMMENT_PAGES)
    def test_duplicate_page_fails_closed(self):
        gh=self.make([self.rows(1,20),self.rows(20,2)])
        with self.assertRaisesRegex(RuntimeError,"COMMENT_PAGE_UNSTABLE"):
            gh.comments()
    def test_bad_page_fails_closed(self):
        gh=self.make([self.rows(1,20),{"error":"bad response"}])
        with self.assertRaisesRegex(RuntimeError,"COMMENT_PAGE_INVALID"):
            gh.comments()
    def test_lost_ack_found_on_second_page(self):
        from recovery import publish_confirmed
        from test_recovery import bot
        response={"id":"shot","kind":"PNG_CHUNK","index":1}
        gh=self.make([self.rows(1,20),[{"id":21,**bot(response)}]])
        def lost_ack(_):
            raise TimeoutError()
        self.assertTrue(publish_confirmed(lost_ack,gh.comments,response,sleep=lambda _:None))


class CleanupReserveTests(MailboxTest):
    def test_limit_reserves_close_and_shutdown(self):
        for i in range(100):
            self.assertEqual(self.box.handle(self.message({"op":"browser_health"},id="health-"+str(i)))["result"]["status"],"OK")
        self.assertEqual(self.box.handle(self.message({"op":"browser_health"},id="extra"))["result"]["error"],"MAILBOX_LIMIT")
        self.box.tasks["test"]="synthetic"
        close={"task":"test","session":"synthetic","seq":1,"op":"browser_close","args":{}}
        self.assertEqual(self.box.handle(self.message(close,id="close"))["result"]["status"],"OK")
        self.assertEqual(self.box.handle(self.message({"op":"browser_shutdown"},id="shutdown"))["result"]["status"],"OK")
        self.assertEqual(self.box.journal.count(),102)
    def test_unknown_session_cannot_consume_reserve(self):
        for i in range(100):
            self.box.handle(self.message({"op":"browser_health"},id="health-"+str(i)))
        close={"task":"test","session":"other","seq":1,"op":"browser_close","args":{}}
        self.assertEqual(self.box.handle(self.message(close,id="bad-close"))["result"]["error"],"MAILBOX_LIMIT")
        self.assertEqual(self.box.journal.count(),100)
