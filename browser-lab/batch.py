"""DEV-14: owner-registered, fixed synthetic-only batch. No executable input."""
import json
import re
import time
from launcher import positive_id
from recovery import retry_read
from visual_wire import png_payload

OWNER=248172791
RECIPE="BUDGET_OVERVIEW_SMOKE"
PROTOCOL="browser-lab-batch-v1"

def registration(run,attempt,sha):
    run=str(positive_id(run))
    attempt=positive_id(attempt)
    if type(sha) is not str or not re.fullmatch(r"[a-f0-9]{40}",sha):
        raise ValueError("BATCH_SHA_INVALID")
    return dict(protocol=PROTOCOL,run=run,attempt=attempt,sha=sha,recipe=RECIPE)

def title(meta):
    return "Browser Lab batch "+meta["run"]+" attempt "+str(meta["attempt"])

def validate_task(row,meta):
    if (type(row) is not dict or row.get("state")!="open" or "pull_request" in row
        or row.get("user",{}).get("id")!=OWNER or row.get("title")!=title(meta)
        or not row.get("created_at") or row.get("created_at")!=row.get("updated_at")
        or row.get("comments")!=0):
        raise RuntimeError("BATCH_REGISTRATION_UNVERIFIED")
    body=row.get("body")
    if type(body) is not str or len(body)>1024:
        raise RuntimeError("BATCH_REGISTRATION_INVALID")
    # Require exactly the canonical registration data, not a command list.
    if body!=json.dumps(meta,separators=(",",":")):
        raise RuntimeError("BATCH_REGISTRATION_INVALID")
    return positive_id(row.get("number"))

def find_task(api,meta):
    matches=[]
    for page in range(1,6):
        rows=retry_read(lambda:api.request("GET",f"/issues?state=open&creator=Galogen4eg&per_page=20&page={page}"))
        if type(rows) is not list or len(rows)>20:
            raise RuntimeError("BATCH_LIST_INVALID")
        matches.extend(r for r in rows if type(r) is dict and r.get("title")==title(meta) and "pull_request" not in r and r.get("user",{}).get("id")==OWNER)
        if len(rows)<20:
            break
    else:
        raise RuntimeError("BATCH_LIST_INCOMPLETE")
    if len(matches)>1:
        raise RuntimeError("BATCH_AMBIGUOUS")
    if not matches:
        return None
    issue=validate_task(matches[0],meta)
    return validate_task(retry_read(lambda:api.request("GET",f"/issues/{issue}")),meta)

def run_recipe(engine,meta,boot,publish,sleep=time.sleep):
    # All actions and assertions are fixed in the reviewed source.
    base=dict(protocol="browser-lab-v1",run=meta["run"],boot=boot)
    identity={k:meta[k] for k in ("attempt","sha","recipe")}
    publish({**base,**identity,"status":"BATCH_STARTED"})
    sid=None
    phase="START"
    checks=[]
    failure=None
    shot_seq=None
    try:
        start=engine.start("budget-pilot","TEST")
        if start.get("status")!="READY" or not re.fullmatch(r"[a-f0-9]{32}",start.get("session","")):
            raise RuntimeError("START_FAILED")
        sid=start["session"]
        session=engine.sessions[sid]
        def cmd(op):
            seq=session.next_seq
            r=engine.execute(dict(task="budget-pilot",session=sid,seq=seq,op=op,args={}))
            return seq,r
        phase="OBSERVE"
        for attempt in range(3):
            _,r=cmd("browser_state")
            if r.get("status")=="OK":
                break
            if (r.get("status"),r.get("error")) not in {("RETRYABLE","OBSERVATION_FAILED"),("REJECTED","AUTHENTICATED_TEST_PAGE_REQUIRED")} or attempt==2:
                raise RuntimeError("OBSERVE_FAILED")
            sleep(.5*(attempt+1))
        state=r["data"]
        if state.get("url")!="http://127.0.0.1:4174/" or state.get("viewport")!={"width":390,"height":844}:
            raise RuntimeError("WRONG_PAGE")
        if not any(e.get("name")=="Бюджет" and e.get("enabled") and e.get("kind")=="button" for e in state["elements"].values()):
            raise RuntimeError("NAVIGATION_MISSING")
        if "QA исходная операция" not in state.get("text",""):
            raise RuntimeError("FIXTURE_MISSING")
        checks.extend(["authenticated_overview","mobile_viewport","synthetic_operation"])
        phase="SCREENSHOT"
        shot_seq,shot=cmd("browser_screenshot")
        if png_payload(shot) is None:
            raise RuntimeError("PNG_INVALID")
        publish({**base,"id":"batch-shot","result":shot})
        checks.append("png_captured")
    except Exception:
        failure=phase
    finally:
        if sid is not None:
            try:
                _,closed=cmd("browser_close")
                if closed.get("status")!="OK" or closed.get("session_status")!="CLOSED":
                    raise RuntimeError("CLOSE_FAILED")
                checks.append("browser_closed")
            except Exception:
                failure="CLOSE"
    final={**base,**identity,"status":"BATCH_COMPLETED","outcome":"FAIL" if failure else "PASS","checks":checks,"session":sid,"shot_seq":shot_seq,"failure":failure}
    publish(final)
    return final
