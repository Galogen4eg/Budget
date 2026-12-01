"""DEV-02 authenticated GitHub mailbox, synthetic fixtures ONLY."""
import hashlib
import json
import os
import re
import time
import urllib.request
import uuid
from engine import Engine, Rejected, digest

PROTOCOL = "browser-lab-v1"
OWNER = 248172791
REPO = "Galogen4eg/Budget"
ISSUE = 184
MAX_BODY = 8192
MAX_RESP = 60000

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
    def __init__(self, engine, run, boot):
        self.engine, self.run, self.boot = engine, str(run), boot
        self.requests = {}
        self.stopped = False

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
        if request_id in self.requests:
            old_key, old_result = self.requests[request_id]
            if old_key != fingerprint:
                return {**base,"result":{"status":"REJECTED","error":"REQUEST_CONFLICT"}}
            return {**old_result,"transport_replayed":True}
        if self.stopped or len(self.requests)>=110:
            return {**base,"result":{"status":"REJECTED","error":"MAILBOX_LIMIT"}}
        command = envelope["command"]
        self.requests[request_id]=(fingerprint,{**base,"result":{"status":"UNCERTAIN","error":"IN_FLIGHT"}})
        try:
            if type(command) is not dict:
                raise Rejected("INVALID_COMMAND")
            op=command.get("op")
            if op=="browser_health" and set(command)=={"op"}:
                result={"status":"OK","data":self.engine.health()}
            elif op=="browser_start" and set(command)=={"op","task","mode"}:
                result=self.engine.start(command["task"],command["mode"])
            elif op=="browser_shutdown" and set(command)=={"op"}:
                if self.engine.active_count():
                    raise Rejected("SESSIONS_ACTIVE")
                self.stopped=True
                result={"status":"OK"}
            else:
                # The public transport only permits known artificial text, not passwords or arbitrary input.
                if op=="browser_input":
                    args=command.get("args")
                    if type(args) is not dict or type(args.get("text")) is not str or args["text"] not in {"synthetic","test-alpha","test-beta"}:
                        raise Rejected("PUBLIC_INPUT_DENIED")
                result=self.engine.execute(command)
            # Do not publish arbitrary exceptions or command bodies; images limited to synthetic fixtures.
            if len(json.dumps(result,ensure_ascii=True)) > MAX_RESP-1000:
                result={"status":"RESULT_TOO_LARGE","error":"EVIDENCE_LIMIT","next_seq":result.get("next_seq")}
        except Rejected as exc:
            result={"status":"REJECTED","error":str(exc)}
        except Exception:
            self.stopped=True
            result={"status":"UNCERTAIN","error":"TRANSPORT_EXECUTION_UNKNOWN"}
        response={**base,"result":result}
        self.requests[request_id]=(fingerprint,response)
        return response

class GitHub:
    def __init__(self, token):
        self.token=token
        self.url=f"https://api.github.com/repos/{REPO}/issues/{ISSUE}"
    def request(self, method="GET",suffix="",payload=None):
        req=urllib.request.Request(self.url+suffix,
            data=json.dumps(payload).encode() if payload is not None else None,
            headers={"Authorization":"Bearer "+self.token,"Accept":"application/vnd.github+json",
                     "Content-Type":"application/json","User-Agent":"browser-lab-dev02"},method=method)
        # Disallow redirect forwarding of credentials.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs):
                return None
        with urllib.request.build_opener(NoRedirect()).open(req,timeout=10) as response:
            return json.loads(response.read(4_000_001))
    def publish(self, response):
        body=json.dumps(response,separators=(",",":"),ensure_ascii=True)
        if len(body)>MAX_RESP:
            raise RuntimeError("RESPONSE_LIMIT")
        self.request("POST","/comments",{"body":body})
    def comments(self):
        # Fixed-size pilot mailbox; fail closed if the limit is reached.
        items=self.request(suffix="/comments?per_page=100")
        if type(items) is not list or len(items)>=100:
            raise RuntimeError("COMMENT_LIMIT")
        return items

def main():
    # Pop token before starting Playwright driver; no browser action accepts external URLs.
    from playwright.sync_api import sync_playwright
    gh=GitHub(os.environ.pop("GH_TOKEN"))
    run=os.environ["GITHUB_RUN_ID"]
    boot=uuid.uuid4().hex
    with sync_playwright() as pw:
        engine=Engine(pw)
        try:
            box=Mailbox(engine,run,boot)
            seen={c["id"] for c in gh.comments()}
            if gh.request().get("state")!="open":
                raise RuntimeError("MAILBOX_CLOSED")
            gh.publish(dict(protocol=PROTOCOL,run=run,boot=boot,status="READY",mode="SYNTHETIC_ONLY"))
            deadline=time.monotonic()+360
            idle=time.monotonic()+180
            while not box.stopped and time.monotonic()<min(deadline,idle):
                engine.reap()
                if gh.request().get("state")!="open":
                    break
                for c in sorted(gh.comments(),key=lambda x:x["id"]):
                    if c["id"] in seen:
                        continue
                    seen.add(c["id"])
                    out=box.handle(c)
                    if out is not None:
                        # If publication is uncertain, abort; do not replay a browser operation.
                        gh.publish(out)
                        idle=time.monotonic()+180
                    if box.stopped:
                        break
                if not box.stopped:
                    time.sleep(2)
            gh.publish(dict(protocol=PROTOCOL,run=run,boot=boot,status="CLOSED" if box.stopped else "EXPIRED_OR_CANCELLED"))
        finally:
            engine.close()
if __name__=="__main__":
    main()
