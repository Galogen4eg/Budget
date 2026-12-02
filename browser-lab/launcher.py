"""DEV-05: reusable synthetic-only launch and independent task routing."""
import json
import re
import urllib.request

REPO="Galogen4eg/Budget"
PROTOCOL="browser-lab-v1"

def positive_id(value):
    if type(value) is int and 0<value<10**12:
        return value
    if type(value) is str and re.fullmatch(r"[1-9][0-9]{0,11}",value):
        return int(value)
    raise ValueError("INVALID_ID")

class Api:
    def __init__(self, token):
        self.token=token
    def request(self, method, path, payload=None):
        # Paths are constructed exclusively by trusted code, never by mailbox commands.
        batch_list=method=="GET" and re.fullmatch(r"/issues\?state=open&creator=Galogen4eg&per_page=20&page=[1-5]",path)
        if not batch_list and not re.fullmatch(r"/issues(?:/[1-9][0-9]{0,11}(?:/comments(?:\?per_page=100|\?per_page=20&page=(?:[1-9]|1[0-9]|2[0-5]))?)?)?",path):
            raise ValueError("INVALID_API_PATH")
        req=urllib.request.Request("https://api.github.com/repos/"+REPO+path,
            data=json.dumps(payload).encode() if payload is not None else None,
            headers={"Authorization":"Bearer "+self.token,"Accept":"application/vnd.github+json",
                     "Content-Type":"application/json","User-Agent":"browser-lab-dev05"},method=method)
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs):
                return None
        with urllib.request.build_opener(NoRedirect()).open(req,timeout=10) as response:
            data=response.read(4_000_001)
            if len(data)>4_000_000:
                raise RuntimeError("API_RESPONSE_LIMIT")
            return json.loads(data)

def open_channel(api,run,boot,mode="LOCAL_SYNTHETIC_APP",*,attempt=None):
    if mode not in {"LOCAL_SYNTHETIC_APP","BUDGET_EMULATOR"}:
        raise ValueError("INVALID_MODE")
    # Creation is not retried on uncertain transport failure.
    run=str(positive_id(run))
    if type(boot) is not str or not re.fullmatch(r"[a-f0-9]{32}",boot):
        raise ValueError("INVALID_BOOT")
    meta=dict(protocol=PROTOCOL,run=run,boot=boot,mode=mode)
    if attempt is not None:
        meta["attempt"]=positive_id(attempt)
    body=json.dumps(meta)
    issue=api.request("POST","/issues",{"title":"Browser Lab synthetic session "+run,
        "body":"Temporary public synthetic-only channel. Never send real user data.\n"+body})
    if issue.get("state")!="open" or "pull_request" in issue:
        raise RuntimeError("CHANNEL_CREATION_UNVERIFIED")
    return positive_id(issue.get("number"))

def close_channel(api,issue):
    response=api.request("PATCH",f"/issues/{positive_id(issue)}",{"state":"closed","state_reason":"completed"})
    if response.get("state")!="closed" or response.get("number")!=issue:
        raise RuntimeError("CHANNEL_CLOSE_UNVERIFIED")
