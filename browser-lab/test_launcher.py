"""DEV-05 launch contract checks (GitHub API simulated)."""
import json
import unittest
from types import SimpleNamespace
from launcher import positive_id, open_channel, close_channel
from mailbox import Mailbox, OWNER, PROTOCOL
from test_mailbox import Spy

class FakeApi:
    def __init__(self):
        self.calls=[]
        self.number=200
    def request(self,method,path,payload=None):
        self.calls.append((method,path,payload))
        if (method,path)==("POST","/issues"):
            self.number+=1
            return {"number":self.number,"state":"open"}
        if method=="PATCH":
            return {"number":int(path.split("/")[-1]),"state":"closed"}
        return {"id":1}

class LaunchTests(unittest.TestCase):
    def test_new_channel_for_each_launch(self):
        api=FakeApi()
        a=open_channel(api,"1","a"*32)
        b=open_channel(api,"2","b"*32)
        self.assertNotEqual(a,b)
        self.assertEqual(len(api.calls),2)
        self.assertEqual(api.calls[0][:2],("POST","/issues"))
    def test_discovery_and_close(self):
        api=FakeApi()
        a=open_channel(api,"1","a"*32)
        payload=api.calls[-1][2]
        self.assertEqual(payload["title"],"Browser Lab synthetic session 1")
        self.assertEqual(json.loads(payload["body"].splitlines()[-1]),
            {"protocol":PROTOCOL,"run":"1","boot":"a"*32,"mode":"LOCAL_SYNTHETIC_APP"})
        close_channel(api,a)
        self.assertEqual(api.calls[-1][:2],("PATCH",f"/issues/{a}"))
    def test_invalid_ids(self):
        for value in (True,0,-1,"1/../2","01","2?x=3",None,10**12):
            with self.assertRaises(ValueError):
                positive_id(value)
    def test_invalid_boot_no_call(self):
        api=FakeApi()
        with self.assertRaises(ValueError):
            open_channel(api,"1","bad")
        self.assertEqual(api.calls,[])
    def test_uncertain_create_no_retry(self):
        class Failed(FakeApi):
            def request(self,*args):
                self.calls.append(args)
                raise TimeoutError()
        api=Failed()
        with self.assertRaises(TimeoutError):
            open_channel(api,"1","a"*32)
        self.assertEqual(len(api.calls),1)
    def test_task_identity_and_list(self):
        class Engine(Spy):
            def __init__(self):
                super().__init__()
                self.sessions={}
            def start(self,task,mode):
                self.calls+=1
                sid=f"sid-{self.calls}"
                self.sessions[sid]=SimpleNamespace(status="READY",next_seq=1)
                return {"session":sid,"status":"READY"}
        engine=Engine()
        b=Mailbox(engine,"1","boot")
        def send(id,cmd):
            c={"user":{"id":OWNER},"created_at":"t","updated_at":"t",
               "body":json.dumps({"protocol":PROTOCOL,"run":"1","boot":"boot","id":id,"command":cmd})}
            return b.handle(c)["result"]
        a=send("a",{"op":"browser_start","task":"a","mode":"TEST"})
        self.assertEqual(send("a2",{"op":"browser_start","task":"a","mode":"TEST"})["error"],"TASK_ALREADY_STARTED")
        c=send("b",{"op":"browser_start","task":"b","mode":"TEST"})
        self.assertNotEqual(a["session"],c["session"])
        rows=send("list",{"op":"browser_sessions"})["data"]["sessions"]
        self.assertEqual({r["task"] for r in rows},{"a","b"})
        self.assertEqual(engine.calls,2)
        b.journal.close()


class ApiPaginationTests(unittest.TestCase):
    def test_paginated_paths_through_real_api_guard(self):
        from launcher import Api
        from unittest.mock import patch, MagicMock
        api=Api("synthetic-token")
        with patch("urllib.request.build_opener") as build:
            reply=MagicMock()
            reply.__enter__.return_value.read.return_value=b"[]"
            build.return_value.open.return_value=reply
            for page in (1,6,25):
                self.assertEqual(api.request("GET",f"/issues/190/comments?per_page=20&page={page}"),[])
            self.assertEqual(build.return_value.open.call_count,3)
            for suffix in ("?per_page=20&page=0","?per_page=20&page=26","?per_page=20&page=1&x=2","?per_page=21&page=1"):
                with self.assertRaisesRegex(ValueError,"INVALID_API_PATH"):
                    api.request("GET","/issues/190/comments"+suffix)
            self.assertEqual(build.return_value.open.call_count,3)

class AttemptTests(unittest.TestCase):
    def test_attempt_bound_to_channel(self):
        api=FakeApi()
        open_channel(api,"1","a"*32,"BUDGET_EMULATOR",attempt="2")
        body=json.loads(api.calls[-1][2]["body"].splitlines()[-1])
        self.assertEqual(body["attempt"],2)
    def test_invalid_attempt_no_creation(self):
        api=FakeApi()
        with self.assertRaises(ValueError):
            open_channel(api,"1","a"*32,attempt="0")
        self.assertEqual(api.calls,[])
