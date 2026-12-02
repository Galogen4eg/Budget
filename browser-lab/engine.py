"""Browser Lab DEV-01. Synthetic-only engine, no remote mailbox or credentials."""
import base64
import hashlib
import json
import os
import time
import uuid
from dataclasses import dataclass, field

VERSION = "0.1.0-dev01"
ORIGIN = "https://browser-lab.invalid"
VIEWS = {(320, 640), (375, 812), (390, 844), (768, 1024),
         (1024, 768), (1440, 900), (844, 390)}
FIXTURES = {
    "home": """<!doctype html><meta charset="utf-8"><title>Browser Lab Home</title>
<style>body{font:18px Arial;margin:20px}button,input,select{font:inherit;margin:5px}
@media(prefers-color-scheme:dark){body{background:#181818;color:white}}</style>
<h1>Browser Lab synthetic fixture</h1>
<button id="increment" onclick="document.querySelector('#count').textContent=String(+document.querySelector('#count').textContent+1)">Increment</button>
<output id="count">0</output><input id="name" placeholder="Test name">
<select id="category"><option value="a">A</option><option value="b">B</option></select>
<a id="details" href="/detail">Details</a><div style="height:1000px"></div>""",
    "detail": """<!doctype html><meta charset="utf-8"><title>Browser Lab Detail</title>
<h1>Detail</h1><a id="home" href="/home">Home</a>""",
}
SCHEMAS = {
    "browser_state": set(), "browser_navigate": {"fixture"},
    "browser_click": {"element", "revision"}, "browser_input": {"element", "revision", "text"},
    "browser_select": {"element", "revision", "value"},
    "browser_scroll": {"dy"}, "browser_viewport": {"width", "height"},
    "browser_theme": {"theme"}, "browser_reload": set(), "browser_screenshot": set(),
    "browser_close": set(), "browser_cancel": set(),
}
MUTATIONS = {"browser_navigate", "browser_click", "browser_input", "browser_select",
             "browser_scroll", "browser_viewport", "browser_theme", "browser_reload"}
ELEMENTS = {"increment":"button", "name":"input", "category":"select",
            "details":"link", "home":"link"}
def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()).hexdigest()

class Rejected(Exception):
    pass

@dataclass
class Session:
    task: str
    sid: str
    context: object
    page: object
    created: float
    touched: float
    next_seq: int = 1
    revision: int = 0
    snapshot: str | None = None
    elements: dict = field(default_factory=dict)
    ledger: dict = field(default_factory=dict)
    status: str = "READY"
    blocked_requests: int = 0

class Engine:
    """One trusted process owns a bounded pool of independent synthetic contexts."""
    session_idle_seconds = 180
    def __init__(self, playwright, clock=time.monotonic):
        self.clock = clock
        # The browser does not inherit GitHub credentials or arbitrary env values.
        env = {k: os.environ[k] for k in ("PATH","HOME","TMPDIR","LANG","LC_ALL",
               "USERPROFILE","SYSTEMROOT","WINDIR","TEMP","TMP") if k in os.environ}
        self.browser = playwright.chromium.launch(channel="chrome", headless=True, env=env)
        self.sessions = {}
    def health(self):
        return {"version": VERSION, "mode":"SYNTHETIC_ONLY",
                "connected": self.browser.is_connected(), "active": self.active_count()}
    def active_count(self):
        return sum(s.status in {"READY","UNCERTAIN"} for s in self.sessions.values())
    def reap(self):
        now = self.clock()
        for s in self.sessions.values():
            if s.status in {"READY","UNCERTAIN"} and (now-s.created >= 1200 or now-s.touched >= self.session_idle_seconds):
                self._close(s, "EXPIRED")
    def _initial_url(self):
        return ORIGIN+"/home"
    def _route_request(self,s,r):
        req = r.request
        if req.method == "GET" and req.url in {ORIGIN+"/"+x for x in FIXTURES}:
            r.fulfill(status=200, content_type="text/html; charset=utf-8",
                      body=FIXTURES[req.url.rsplit("/",1)[1]],
                      headers={"Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-src 'none'"})
        else:
            s.blocked_requests += 1
            r.abort()
    def _navigate(self,s,args):
        s.page.goto(ORIGIN+"/"+args["fixture"],wait_until="domcontentloaded")
    def _element(self,s,name):
        return s.page.locator("#"+name)
    def start(self, task, mode="TEST"):
        self.reap()
        if mode != "TEST" or type(task) is not str or not (1 <= len(task) <= 64) or not task.isascii():
            raise Rejected("SYNTHETIC_TEST_ONLY")
        if any(c not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_" for c in task):
            raise Rejected("INVALID_TASK")
        if self.active_count() >= 3 or len(self.sessions) >= 100:
            raise Rejected("SESSION_LIMIT")
        ctx = self.browser.new_context(viewport={"width":390,"height":844},
              service_workers="block", accept_downloads=False, color_scheme="light")
        try:
            page = ctx.new_page()
            page.set_default_timeout(5000)
            page.set_default_navigation_timeout(10000)
            now = self.clock()
            s = Session(task, uuid.uuid4().hex, ctx, page, now, now)
            ctx.route("**/*", lambda r: self._route_request(s,r))
            ctx.route_web_socket("**/*", lambda ws: ws.close())
            ctx.on("page", lambda p: p.close() if p != page else None)
            page.goto(self._initial_url(), wait_until="domcontentloaded")
            self.sessions[s.sid] = s
            return {"task":task,"session":s.sid,"status":"READY","next_seq":1,"url":page.url}
        except Exception:
            ctx.close()
            raise
    def _close(self,s,status):
        s.status = status
        s.snapshot = None
        s.elements.clear()
        s.context.close()
    def close(self):
        for s in self.sessions.values():
            if s.status in {"READY","UNCERTAIN"}:
                self._close(s,"CLOSED")
        self.browser.close()
    def _observation(self,s):
        if s.page.url not in {ORIGIN+"/"+x for x in FIXTURES}:
            raise Rejected("UNEXPECTED_PAGE")
        elements = {}
        for name, kind in ELEMENTS.items():
            loc = s.page.locator("#"+name)
            if loc.count()==1 and loc.is_visible():
                elements[name] = {"kind":kind,"enabled":loc.is_enabled(),
                    "text":loc.input_value() if kind in {"input","select"} else loc.inner_text()[:100]}
        count = s.page.locator("#count")
        return {"url":s.page.url,"title":s.page.title(),"elements":elements,
                "counter":int(count.inner_text()) if count.count()==1 else None,
                "viewport":s.page.viewport_size, "blocked_requests":s.blocked_requests}
    def _state(self,s):
        observed = self._observation(s)
        s.revision += 1
        s.snapshot = digest(observed)
        s.elements = observed["elements"]
        return {**observed,"revision":s.revision}
    def _validate_args(self,s,op,args):
        if type(args) is not dict or set(args) != SCHEMAS[op]:
            raise Rejected("INVALID_ARGS")
        if op == "browser_navigate" and (type(args["fixture"]) is not str or args["fixture"] not in FIXTURES):
            raise Rejected("TARGET_DENIED")
        if op in {"browser_click","browser_input","browser_select"}:
            if type(args["element"]) is not str or args["element"] not in ELEMENTS:
                raise Rejected("ELEMENT_DENIED")
            if type(args["revision"]) is not int or args["revision"]!=s.revision or s.snapshot is None:
                raise Rejected("STALE_STATE")
            if digest(self._observation(s)) != s.snapshot:
                s.snapshot = None
                raise Rejected("STALE_STATE")
            if args["element"] not in s.elements or not s.elements[args["element"]]["enabled"]:
                raise Rejected("ELEMENT_UNAVAILABLE")
            kind = s.elements[args["element"]]["kind"]
            if op=="browser_click" and kind not in {"button","link"}:
                raise Rejected("OP_ELEMENT_MISMATCH")
            if op=="browser_input" and (kind!="input" or type(args["text"]) is not str or len(args["text"])>128):
                raise Rejected("INVALID_INPUT")
            if op=="browser_select" and (kind!="select" or type(args["value"]) is not str or args["value"] not in {"a","b"}):
                raise Rejected("INVALID_OPTION")
        if op=="browser_scroll" and (type(args["dy"]) is not int or abs(args["dy"])>1000):
            raise Rejected("INVALID_SCROLL")
        if op=="browser_viewport" and (type(args["width"]) is not int or type(args["height"]) is not int or (args["width"],args["height"]) not in VIEWS):
            raise Rejected("INVALID_VIEWPORT")
        if op=="browser_theme" and (type(args["theme"]) is not str or args["theme"] not in {"light","dark"}):
            raise Rejected("INVALID_THEME")
    def execute(self,command):
        now=self.clock()
        self.reap()
        if type(command) is not dict or set(command)!={"task","session","seq","op","args"}:
            return {"status":"REJECTED","error":"INVALID_COMMAND"}
        task,sid,seq,op,args = (command[k] for k in ("task","session","seq","op","args"))
        if any(type(x) is not str for x in (task,sid,op)) or type(seq) is not int or not 1<=seq<=102:
            return {"status":"REJECTED","error":"INVALID_COMMAND"}
        s=self.sessions.get(sid)
        base={"task":task,"session":sid,"seq":seq,"op":op}
        def result(status,**extra):
            return {**base,"status":status,"duration_ms":round((self.clock()-now)*1000),**extra}
        if s is None or s.task!=task:
            return result("REJECTED",error="SESSION_MISMATCH")
        if op not in SCHEMAS:
            return result("REJECTED",error="OP_DENIED")
        try:
            key=digest(command)
        except (ValueError,TypeError,RecursionError):
            return result("REJECTED",error="INVALID_COMMAND")
        if seq in s.ledger:
            old=s.ledger[seq]
            if old["key"]!=key:
                return result("REJECTED",error="SEQ_CONFLICT")
            return {**old["result"],"replayed":True}
        if s.status not in {"READY","UNCERTAIN"}:
            return result("REJECTED",error="SESSION_TERMINAL")
        if s.status=="UNCERTAIN" and op not in {"browser_close","browser_cancel"}:
            return result("REJECTED",error="RECONCILIATION_REQUIRED")
        if seq!=s.next_seq:
            return result("REJECTED",error="SEQ_OUT_OF_ORDER",next_seq=s.next_seq)
        if seq>100 and op not in {"browser_close","browser_cancel"}:
            return result("REJECTED",error="ACTION_LIMIT")
        try:
            self._validate_args(s,op,args)
        except Rejected as e:
            return result("REJECTED",error=str(e))
        except Exception:
            return result("REJECTED",error="OBSERVATION_FAILED")
        # Record intent before effects. Same sequence never executes twice in this process.
        s.ledger[seq]={"key":key,"result":result("UNCERTAIN",error="IN_FLIGHT")}
        s.next_seq += 1
        s.touched=now
        if op in MUTATIONS:
            s.snapshot=None
        try:
            page=s.page
            data={}
            if op=="browser_state":
                data=self._state(s)
            elif op=="browser_navigate":
                self._navigate(s,args)
            elif op=="browser_click":
                self._element(s,args["element"]).click()
            elif op=="browser_input":
                self._element(s,args["element"]).fill(args["text"])
            elif op=="browser_select":
                self._element(s,args["element"]).select_option(args["value"])
            elif op=="browser_scroll":
                page.mouse.wheel(0,args["dy"])
            elif op=="browser_viewport":
                page.set_viewport_size(args)
            elif op=="browser_theme":
                page.emulate_media(color_scheme=args["theme"])
            elif op=="browser_reload":
                page.reload(wait_until="domcontentloaded")
            elif op=="browser_screenshot":
                png=page.screenshot(type="png",animations="disabled",timeout=5000)
                if len(png)>1_000_000:
                    raise Rejected("SCREEN_TOO_LARGE")
                data={"png_base64":base64.b64encode(png).decode("ascii"),
                      "sha256":hashlib.sha256(png).hexdigest(),"viewport":page.viewport_size}
            elif op in {"browser_close","browser_cancel"}:
                self._close(s,"CANCELLED" if op=="browser_cancel" else "CLOSED")
            if op in MUTATIONS:
                data={"state":self._state(s)}
            outcome=result("OK",data=data,next_seq=s.next_seq,session_status=s.status)
        except Exception as exc:
            s.snapshot=None
            # A failed read cannot repeat a mutation. Preserve the session only
            # when the original browser and page are still connected.
            if op=="browser_state" and self.browser.is_connected() and not s.page.is_closed():
                outcome=result("RETRYABLE",error="OBSERVATION_FAILED",next_seq=s.next_seq,
                               session_status=s.status)
            else:
                s.status="UNCERTAIN"
                outcome=result("UNCERTAIN",error="ACTION_RESULT_UNVERIFIED",next_seq=s.next_seq)
        s.ledger[seq]["result"]=outcome
        return outcome
