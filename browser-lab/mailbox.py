"""DEV-05 authenticated GitHub mailbox, trusted loopback synthetic app ONLY."""
import hashlib
import json
import os
import re
import time
import urllib.request
import uuid
from engine import Rejected, digest
from recovery import Journal, retry_read, publish_confirmed
from app_engine import AppEngine, TestSite
from launcher import Api, open_channel, close_channel, positive_id
from visual_wire import wire_parts

PROTOCOL = "browser-lab-v1"
OWNER = 248172791
REPO = "Galogen4eg/Budget"
MAX_BODY = 8192
MAX_RESP = 60000
COMMENTS_PER_PAGE = 20
MAX_COMMENT_PAGES = 25
NORMAL_REQUEST_LIMIT = 100
HARD_REQUEST_LIMIT = 110

def unique_pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError("DUPLICATE_KEY")
        result[key] = value
    return result

def decode(body):
    if type(body) is not str or len(body.encode("utf-8")) > MAX_BODY:
        raise ValueError("BODY_LIMIT")
    return json.loads(body, object_pairs_hook=unique_pairs,
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError("CONSTANT")))

class Mailbox:
    def __init__(self, engine, run, boot, journal=None, chunk_png=False, *, public_inputs=frozenset({"synthetic","test-alpha","test-beta",""})):
        self.chunk_png=chunk_png
        self.public_inputs=frozenset(public_inputs)
        self.engine, self.run, self.boot = engine, str(run), boot
        self.journal = journal if journal is not None else Journal(":memory:",self.run,boot)
        self.stopped = False
        self.fatal = False
        self.tasks = {}

    def handle(self, comment):
        # Trust immutable numeric GitHub author identity, not body-supplied identity.
        if comment.get("user", {}).get("id") != OWNER:
            return None
        # Edited comments are not accepted as commands.
        if not comment.get("created_at") or comment.get("updated_at") != comment.get("created_at"):
            return None
        try:
            envelope = decode(comment.get("body"))
        except (ValueError, TypeError, RecursionError, UnicodeError):
            return None
        if type(envelope) is not dict or set(envelope) != {"protocol","run","boot","id","command"}:
            return None
        if envelope["protocol"] != PROTOCOL or envelope["run"] != self.run or envelope["boot"] != self.boot:
            return None
        request_id = envelope["id"]
        if type(request_id) is not str or not re.fullmatch(r"[a-zA-Z0-9_-]{1,48}",request_id):
            return None
        base = dict(protocol=PROTOCOL,run=self.run,boot=self.boot,id=request_id)
        try:
            fingerprint = digest(envelope)
        except (ValueError, TypeError, RecursionError):
            return {**base,"result":{"status":"REJECTED","error":"INVALID_COMMAND"}}
        cached=self.journal.get(request_id)
        if cached is not None:
            old_key, old_result = cached
            if old_key != fingerprint:
                return {**base,"result":{"status":"REJECTED","error":"REQUEST_CONFLICT"}}
            return {**old_result,"transport_replayed":True}
        if self.journal.recovery_only:
            return {**base,"result":{"status":"REJECTED","error":"RECOVERY_ONLY"}}
        command = envelope["command"]
        op = command.get("op") if type(command) is dict else None
        cleanup = (op=="browser_shutdown" and set(command)=={"op"}) or (op in {"browser_close","browser_cancel"} and set(command)=={"task","session","seq","op","args"} and command["args"]=={})
        count=self.journal.count()
        if count>=NORMAL_REQUEST_LIMIT and cleanup and op!="browser_shutdown":
            cleanup = type(command["task"]) is str and type(command["session"]) is str and self.tasks.get(command["task"])==command["session"] and type(command["seq"]) is int and 1<=command["seq"]<=102
        if count>=NORMAL_REQUEST_LIMIT and cleanup and op=="browser_shutdown" and self.engine.active_count():
            return {**base,"result":{"status":"REJECTED","error":"SESSIONS_ACTIVE"}}
        if self.stopped or count>=HARD_REQUEST_LIMIT or (count>=NORMAL_REQUEST_LIMIT and not cleanup):
            return {**base,"result":{"status":"REJECTED","error":"MAILBOX_LIMIT"}}
        self.journal.begin(request_id,fingerprint,{**base,"result":{"status":"UNCERTAIN","error":"IN_FLIGHT"}})
        try:
            if type(command) is not dict:
                raise Rejected("INVALID_COMMAND")
            op=command.get("op")
            if op=="browser_health" and set(command)=={"op"}:
                result={"status":"OK","data":self.engine.health()}
            elif op=="browser_start" and set(command)=={"op","task","mode"}:
                task=command["task"]
                if type(task) is not str:
                    raise Rejected("INVALID_TASK")
                if task in self.tasks:
                    raise Rejected("TASK_ALREADY_STARTED")
                result=self.engine.start(task,command["mode"])
                self.tasks[task]=result["session"]
            elif op=="browser_sessions" and set(command)=={"op"}:
                result={"status":"OK","data":{"sessions":[{"task":task,"session":sid,
                    "status":self.engine.sessions[sid].status,
                    "next_seq":self.engine.sessions[sid].next_seq}
                    for task,sid in self.tasks.items()]}}
            elif op=="browser_shutdown" and set(command)=={"op"}:
                if self.engine.active_count():
                    raise Rejected("SESSIONS_ACTIVE")
                self.stopped=True
                result={"status":"OK"}
            else:
                # The public transport only permits known artificial text, not passwords or arbitrary input.
                if op=="browser_input":
                    args=command.get("args")
                    if type(args) is not dict or type(args.get("text")) is not str or args["text"] not in self.public_inputs:
                        raise Rejected("PUBLIC_INPUT_DENIED")
                result=self.engine.execute(command)
            # Do not publish arbitrary exceptions or command bodies; images limited to synthetic fixtures.
            if len(json.dumps(result,ensure_ascii=True)) > MAX_RESP-1000:
                permitted=False
                if self.chunk_png and op=="browser_screenshot":
                    try:
                        wire_parts({**base,"result":result})
                        permitted=True
                    except ValueError:
                        pass
                if not permitted:
                    result={"status":"RESULT_TOO_LARGE","error":"EVIDENCE_LIMIT","next_seq":result.get("next_seq")}
        except Rejected as exc:
            result={"status":"REJECTED","error":str(exc)}
        except Exception:
            self.stopped=True
            self.fatal=True
            result={"status":"UNCERTAIN","error":"TRANSPORT_EXECUTION_UNKNOWN"}
        response={**base,"result":result}
        self.journal.finish(request_id,response)
        return response

class GitHub:
    def __init__(self, api, issue):
        self.api=api
        self.issue=positive_id(issue)
        self.test_lost_ack=os.environ.pop("BROWSER_LAB_TEST_LOST_ACK","")
    def request(self, method="GET",suffix="",payload=None):
        return self.api.request(method,f"/issues/{self.issue}"+suffix,payload)
    def publish(self, response):
        body=json.dumps(response,separators=(",",":"),ensure_ascii=True)
        if len(body)>MAX_RESP:
            raise RuntimeError("RESPONSE_LIMIT")
        self.request("POST","/comments",{"body":body})
        if self.test_lost_ack and response.get("id")==self.test_lost_ack:
            self.test_lost_ack=""
            raise TimeoutError("INJECTED_LOST_ACK")
    def comments(self):
        # Fetch a complete, bounded snapshot, including earlier response chunks
        # needed for lost-ack reconciliation. Never execute a partial snapshot.
        items=[]
        last_id=0
        for page in range(1,MAX_COMMENT_PAGES+1):
            batch=self.request(suffix=f"/comments?per_page={COMMENTS_PER_PAGE}&page={page}")
            if type(batch) is not list or len(batch)>COMMENTS_PER_PAGE:
                raise RuntimeError("COMMENT_PAGE_INVALID")
            for comment in batch:
                cid=comment.get("id") if type(comment) is dict else None
                if type(cid) is not int or cid<=last_id:
                    raise RuntimeError("COMMENT_PAGE_UNSTABLE")
                last_id=cid
                items.append(comment)
            if len(batch)<COMMENTS_PER_PAGE:
                return items
        raise RuntimeError("COMMENT_LIMIT")

def main(site_factory=TestSite,engine_factory=AppEngine,mode="LOCAL_SYNTHETIC_APP",chunk_png=False,*,idle_seconds=180,lifetime_seconds=360,public_inputs=frozenset({"synthetic","test-alpha","test-beta",""})):
    if type(idle_seconds) is not int or type(lifetime_seconds) is not int or not 1<=idle_seconds<=lifetime_seconds<=900:
        raise ValueError("INVALID_CHANNEL_TIMEOUT")
    from playwright.sync_api import sync_playwright
    api=Api(os.environ.pop("GH_TOKEN"))
    run=str(positive_id(os.environ["GITHUB_RUN_ID"]))
    boot=uuid.uuid4().hex
    batch_meta=None
    batch_issue=None
    if mode=="BUDGET_EMULATOR" and os.environ.get("BROWSER_LAB_HEAD_SHA"):
        from batch import registration, find_task
        batch_meta=registration(run,os.environ["GITHUB_RUN_ATTEMPT"],os.environ["BROWSER_LAB_HEAD_SHA"])
        batch_issue=find_task(api,batch_meta)
    issue=batch_issue if batch_issue is not None else open_channel(api,run,boot,mode,attempt=os.environ["GITHUB_RUN_ATTEMPT"])
    journal=None
    try:
        gh=GitHub(api,issue)
        journal=Journal(os.path.join(os.environ["RUNNER_TEMP"],"browser-lab-journal.sqlite"),run,boot)
        with site_factory() as site, sync_playwright() as pw:
            engine=engine_factory(pw,site)
            def publish(response):
                parts=wire_parts(response) if chunk_png and "result" in response else [response]
                for part in parts:
                    if publish_confirmed(gh.publish,gh.comments,part):
                        print("PUBLICATION_RECOVERED",part.get("id","lifecycle"),flush=True)
            try:
                if batch_issue is not None:
                    from batch import run_recipe
                    result=run_recipe(engine,batch_meta,boot,publish)
                    print("BATCH_RESULT",issue,result["outcome"],flush=True)
                    if result["outcome"]!="PASS":
                        raise RuntimeError("BATCH_FAILED")
                    return
                box=Mailbox(engine,run,boot,journal,chunk_png=chunk_png,public_inputs=public_inputs)
                seen={c["id"] for c in retry_read(gh.comments)}
                if retry_read(gh.request).get("state")!="open":
                    raise RuntimeError("MAILBOX_CLOSED")
                publish(dict(protocol=PROTOCOL,run=run,boot=boot,status="READY",mode=mode))
                print("CHANNEL_READY",issue,flush=True)
                deadline=time.monotonic()+lifetime_seconds
                idle=time.monotonic()+idle_seconds
                while not box.stopped and time.monotonic()<min(deadline,idle):
                    engine.reap()
                    if retry_read(gh.request).get("state")!="open":
                        break
                    for c in sorted(retry_read(gh.comments),key=lambda x:x["id"]):
                        if time.monotonic()>=min(deadline,idle):
                            break
                        if c["id"] in seen:
                            continue
                        seen.add(c["id"])
                        out=box.handle(c)
                        if out is not None:
                            publish(out)
                            idle=time.monotonic()+idle_seconds
                        if box.stopped:
                            break
                    if not box.stopped:
                        time.sleep(2)
                status="FAILED_UNCERTAIN" if box.fatal else ("CLOSED" if box.stopped else ("NO_CLIENT" if journal.count()==0 and retry_read(gh.request).get("state")=="open" else "EXPIRED_OR_CANCELLED"))
            finally:
                engine.close()
            publish(dict(protocol=PROTOCOL,run=run,boot=boot,status=status,journal=journal.summary()))
            if status not in {"CLOSED","NO_CLIENT"}:
                raise RuntimeError(status)
    finally:
        try:
            if journal is not None:
                journal.close()
        finally:
            close_channel(api,issue)
if __name__=="__main__":
    main()
