"""DEV-06: actual Budget UI on the existing isolated emulator build, not production."""
import json
import os
from pathlib import Path
import subprocess
import time
import urllib.request
from urllib.parse import urlsplit
from app_engine import AppEngine
from engine import Engine, Rejected

ROOT=Path(__file__).resolve().parent.parent
ORIGIN="http://127.0.0.1:4174"
EMULATORS={"FIRESTORE_EMULATOR_HOST":"127.0.0.1:8080",
           "FIREBASE_AUTH_EMULATOR_HOST":"127.0.0.1:9099"}
TEST_INPUTS=frozenset({"","QA Browser Lab","QA Browser Lab edited","45,67","56.78","0","12abc"})
def require_emulators():
    if any(os.environ.get(k)!=v for k,v in EMULATORS.items()):
        raise Rejected("ISOLATED_EMULATORS_REQUIRED")
def child_env():
    return {**{k:os.environ[k] for k in ("PATH","HOME","TMPDIR","LANG","LC_ALL","JAVA_HOME") if k in os.environ},**EMULATORS}
class BudgetSite:
    def __enter__(self):
        require_emulators()
        self.process=subprocess.Popen(["node","node_modules/vite/bin/vite.js","preview",
             "--config","tests/fixtures/viteCrud.config.ts","--outDir","dist-crud-test",
             "--host","127.0.0.1","--port","4174","--strictPort"],cwd=ROOT,
             env=child_env(),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(80):
                if self.process.poll() is not None:
                    raise RuntimeError("PREVIEW_EXITED")
                try:
                    with urllib.request.urlopen(ORIGIN,timeout=1) as r:
                        if r.status==200:
                            return self
                except (OSError,ValueError):
                    pass
                time.sleep(.5)
            raise RuntimeError("PREVIEW_TIMEOUT")
        except BaseException:
            self.__exit__(None,None,None)
            raise
    def __exit__(self,*exc):
        if self.process.poll() is None:
            self.process.terminate()
            try:self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5)
    def seed(self):
        require_emulators()
        proc=subprocess.run(["node","browser-lab/seed_budget.mjs"],cwd=ROOT,env=child_env(),
            capture_output=True,text=True,timeout=45)
        if proc.returncode:
            raise Rejected("EMULATOR_SEED_FAILED")
        result=json.loads(proc.stdout)
        if set(result)!={"email","password","uid","familyId"} or not result["email"].endswith("@example.test") or not result["familyId"].startswith("lab-"):
            raise Rejected("SEED_IDENTITY_INVALID")
        return result

class BudgetEngine(AppEngine):
    max_candidates=600
    def __init__(self,playwright,site,**kw):
        require_emulators()
        if not isinstance(site,BudgetSite) or site.process.poll() is not None:
            raise Rejected("TRUSTED_BUDGET_SITE_REQUIRED")
        self.site=site
        self.origin=ORIGIN
        self.allowed=frozenset({ORIGIN+"/"})
        Engine.__init__(self,playwright,**kw)
    def health(self):
        return {**Engine.health(self),"mode":"BUDGET_EMULATOR"}
    def _input_allowed(self,text):
        return text in TEST_INPUTS
    def _route_request(self,s,r):
        req=r.request
        u=urlsplit(req.url)
        origin=f"{u.scheme}://{u.netloc}"
        # Trusted local Vite server and Auth/Firestore emulators only.
        # API endpoints and all external services (including fonts) are denied.
        if req.is_navigation_request():
            allowed=req.url==ORIGIN+"/" and req.method=="GET"
        elif origin==ORIGIN:
            allowed=req.method=="GET" and not (u.path=="/api" or u.path.startswith("/api/"))
        else:
            allowed=origin in {"http://127.0.0.1:8080","http://127.0.0.1:9099"} and req.method in {"GET","POST","OPTIONS"}
        if allowed:
            r.continue_()
        else:
            s.blocked_requests+=1
            r.abort()
    def start(self,task,mode="TEST"):
        require_emulators()
        if mode!="TEST":
            raise Rejected("EMULATOR_TEST_ONLY")
        if self.active_count()>=1:
            raise Rejected("BUDGET_PILOT_SESSION_LIMIT")
        identity=self.site.seed()
        result=super().start(task,mode)
        s=self.sessions[result["session"]]
        try:
            page=s.page
            page.get_by_placeholder("например: alexander или family1").fill(identity["email"],timeout=20000)
            page.locator("input[type=password]").fill(identity["password"],timeout=10000)
            with page.expect_response(lambda r:r.url.startswith("http://127.0.0.1:9099/") and "accounts:signInWithPassword" in r.url and r.request.method=="POST",timeout=30000) as pending:
                page.get_by_role("button",name="Войти",exact=True).click(timeout=15000)
            response=pending.value
            if not response.ok or response.json().get("localId")!=identity["uid"]:
                raise Rejected("EMULATOR_LOGIN_IDENTITY_MISMATCH")
            page.get_by_role("button",name="Бюджет",exact=True).filter(visible=True).first.wait_for(state="visible",timeout=60000)
            s.family_id=identity["familyId"]
            s.touched=self.clock()
            return result
        except Exception:
            self._close(s,"CLOSED")
            raise Rejected("EMULATOR_LOGIN_FAILED") from None
    def _validate_args(self,s,op,args):
        if op not in {"browser_close","browser_cancel"}:
            if s.page.url not in self.allowed or s.page.locator("input[type=password]").filter(visible=True).count():
                raise Rejected("AUTHENTICATED_TEST_PAGE_REQUIRED")
        return super()._validate_args(s,op,args)
