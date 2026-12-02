"""DEV-03: bounded DOM discovery for a trusted synthetic HTTP test application.
Never attach this mode to production or an arbitrary external origin.
"""
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from engine import Engine, Rejected, digest, SCHEMAS

PAGES = {
    "/": """<!doctype html><html lang="en"><meta charset="utf-8"><title>Sample operations</title>
<style>body{font:16px Arial;max-width:640px;margin:20px auto;padding:12px}label,button,select{margin:8px;display:inline-block}article{padding:10px;border:1px solid #888}dialog{max-width:90%}</style>
<h1>Sample operations</h1><a href="/help">Help</a>
<button id="new" onclick="document.querySelector('dialog').showModal()">New operation</button>
<button disabled>Unavailable</button><button hidden>Hidden action</button>
<dialog><h2>New operation</h2><form id="form">
<label>Description <input name="description" required maxlength="80"></label>
<label>Category <select name="category"><option value="travel">Travel</option><option value="food">Food</option><option value="off" disabled>Disabled</option></select></label>
<label>Notes <textarea name="notes"></textarea></label>
<label><input name="flag" type="checkbox"> Flag</label>
<button type="submit">Save</button><button type="button" onclick="this.closest('dialog').close()">Cancel</button>
</form></dialog><div role="status" id="status">No records</div><section id="records"></section>
<script>
document.querySelector('#form').addEventListener('submit',e=>{
e.preventDefault(); const f=e.target; const a=document.createElement('article');
const title=document.createElement('p'); title.textContent=f.elements.description.value+' / '+f.elements.category.value;
const del=document.createElement('button');del.textContent='Delete';del.onclick=()=>{a.remove();document.querySelector('#status').textContent='Deleted'};
a.append(title,del);document.querySelector('#records').append(a);
document.querySelector('#status').textContent='Saved'; f.reset();f.closest('dialog').close()
});
</script></html>""",
    "/help": """<!doctype html><meta charset="utf-8"><title>Help</title><h1>Help</h1>
<p>Use the operation form to create a synthetic record.</p><a href="/">Back to operations</a>""",
}
CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-src 'none'; connect-src 'none'; object-src 'none'"
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in PAGES:
            self.send_error(404)
            return
        body=PAGES[self.path].encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Security-Policy",CSP)
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*args):
        pass

class TestSite:
    __test__=False
    def __enter__(self):
        self.server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
        self.origin=f"http://127.0.0.1:{self.server.server_port}"
        self.worker=threading.Thread(target=self.server.serve_forever,daemon=True)
        self.worker.start()
        return self
    def __exit__(self,*exc):
        self.server.shutdown()
        self.server.server_close()
        self.worker.join(timeout=3)

# Fixed inspection code; the caller cannot supply JavaScript or a selector.
SELECTOR="button,a[href],input,textarea,select,[role=button],[role=link],[role=checkbox]"
INSPECT=r"""el=>{
 const tag=el.tagName.toLowerCase(), type=(el.type||'').toLowerCase(), role=el.getAttribute('role')||'';
 if(el.closest('[hidden],[aria-hidden="true"]'))return null;
 const labelText=node=>{
  const copy=node.cloneNode(true);
  copy.querySelectorAll('input,textarea,select,button,[hidden],[aria-hidden="true"]').forEach(x=>x.remove());
  return copy.textContent||'';
 };
 const labelled=(el.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)?.textContent||'').join(' ');
 const label=el.getAttribute('aria-label')||labelled||Array.from(el.labels||[]).map(labelText).join(' ')||el.innerText||el.getAttribute('placeholder')||el.getAttribute('title')||'';
 let kind=null;
 if(tag==='button'||role==='button')kind='button';
 else if(tag==='a'||role==='link')kind='link';
 else if(tag==='select'&&!el.multiple)kind='select';
 else if(tag==='input'&&['checkbox','radio'].includes(type)||role==='checkbox')kind='toggle';
 else if(tag==='textarea'||tag==='input'&&['text','number','search','email','tel','url'].includes(type))kind='input';
 if(!kind)return null;
 if(tag==='input'&&['hidden','password','file'].includes(type))return null;
 const modal=Array.from(document.querySelectorAll('dialog:modal,[role=dialog][aria-modal=true]')).filter(x=>x.getClientRects().length&&!x.closest('[hidden],[aria-hidden=true]')).at(-1);
 return {kind,name:String(label).trim().replace(/\s+/g,' ').slice(0,120),tag,type,
  value:kind==='input'?String(el.value||'').slice(0,128):kind==='select'?String(el.value):null,
  checked:kind==='toggle'?Boolean(el.checked||el.getAttribute('aria-checked')==='true'):null,
  required:Boolean(el.required),valid:el.validity?el.validity.valid:null,
  options:kind==='select'?Array.from(el.options).slice(0,40).map(o=>({value:o.value.slice(0,80),name:o.text.slice(0,100),enabled:!o.disabled&&!o.parentElement?.disabled})):[],
  inert:Boolean(el.closest('[inert]'))||Boolean(modal&&!modal.contains(el))};
}"""
class AppEngine(Engine):
    """Only starts a fixed loopback test site constructed by trusted runner code."""
    def __init__(self, playwright, site, **kwargs):
        if not isinstance(site,TestSite) or not hasattr(site,"server"):
            raise Rejected("TRUSTED_TEST_SITE_REQUIRED")
        self.origin=site.origin
        self.allowed=frozenset(self.origin+p for p in PAGES)
        super().__init__(playwright,**kwargs)
    def health(self):
        return {**super().health(),"mode":"LOCAL_SYNTHETIC_APP"}
    def _initial_url(self):
        return self.origin+"/"
    def _route_request(self,s,r):
        req=r.request
        # The trusted local server never redirects or accepts write requests.
        if req.url in self.allowed and req.method=="GET":
            r.continue_()
        else:
            s.blocked_requests+=1
            r.abort()
    def _navigate(self,s,args):
        s.page.goto(args["url"],wait_until="domcontentloaded")
    def _element(self,s,name):
        return s.handles[name]
    max_candidates=100
    def _input_allowed(self,text):
        return text in {"synthetic","test-alpha","test-beta",""}
    def _scan(self,s):
        if s.page.url not in self.allowed:
            raise Rejected("UNEXPECTED_PAGE")
        handles={}
        rows={}
        candidates=s.page.query_selector_all(SELECTOR)
        if len(candidates)>self.max_candidates:
            for h in candidates:h.dispose()
            raise Rejected("DOM_LIMIT")
        root=s.page.query_selector("html")
        try:
            for h in candidates:
                if not h.is_visible():
                    continue
                meta=h.evaluate(INSPECT)
                if meta is None:
                    continue
                name=f"e{len(rows)+1}"
                inert=meta.pop("inert")
                meta["enabled"]=h.is_enabled() and not inert
                # Do not export arbitrary password/file input contents; only trusted fixture values.
                rows[name]=meta
                handles[name]=h
            obs={"url":s.page.url,"title":s.page.title()[:160],
                 "text":s.page.locator("body").inner_text()[:2500],
                 "elements":rows,"viewport":s.page.viewport_size,
                 "blocked_requests":s.blocked_requests}
            return obs,handles,root
        except BaseException:
            if root:root.dispose()
            for h in handles.values():h.dispose()
            raise
        finally:
            for h in candidates:
                if h not in handles.values():h.dispose()
    @staticmethod
    def _dispose(handles,root):
        for h in handles.values():h.dispose()
        if root:root.dispose()
    def _state(self,s):
        obs,handles,root=self._scan(s)
        self._dispose(getattr(s,"handles",{}),getattr(s,"root",None))
        s.handles,s.root=handles,root
        s.revision+=1
        s.snapshot=digest(obs)
        s.elements=obs["elements"]
        return {**obs,"revision":s.revision}
    def _observation(self,s):
        obs,handles,root=self._scan(s)
        try:
            return obs
        finally:
            self._dispose(handles,root)
    def _validate_args(self,s,op,args):
        if op=="browser_navigate":
            if type(args) is not dict or set(args)!={"url"} or type(args["url"]) is not str or args["url"] not in self.allowed:
                raise Rejected("TARGET_DENIED")
            return
        if op not in {"browser_click","browser_input","browser_select"}:
            return super()._validate_args(s,op,args)
        if type(args) is not dict or set(args)!=SCHEMAS[op]:
            raise Rejected("INVALID_ARGS")
        name=args["element"]
        if type(name) is not str or name not in s.elements:
            raise Rejected("ELEMENT_DENIED")
        if type(args["revision"]) is not int or args["revision"]!=s.revision or s.snapshot is None:
            raise Rejected("STALE_STATE")
        fresh,handles,root=self._scan(s)
        try:
            old=s.handles[name]
            same=(digest(fresh)==s.snapshot and root is not None and
                  s.root.evaluate("(a,b)=>a===b",root) and name in handles and
                  old.evaluate("(a,b)=>a===b && a.isConnected",handles[name]))
            if not same:
                s.snapshot=None
                raise Rejected("STALE_STATE")
        finally:
            self._dispose(handles,root)
        row=s.elements[name]
        if not row["enabled"]:
            raise Rejected("ELEMENT_UNAVAILABLE")
        if op=="browser_click" and row["kind"] not in {"button","link","toggle"}:
            raise Rejected("OP_ELEMENT_MISMATCH")
        if op=="browser_input" and (row["kind"]!="input" or type(args["text"]) is not str or not self._input_allowed(args["text"])):
            raise Rejected("INVALID_INPUT")
        if op=="browser_select" and (row["kind"]!="select" or type(args["value"]) is not str or not any(o["value"]==args["value"] and o["enabled"] for o in row["options"])):
            raise Rejected("INVALID_OPTION")
