// DEV-09: synthetic-only client contract. Transport is injected; no credentials or network here.
// Pure JS core works without Node/browser globals. An adapter must supply full snapshots,
// authenticated GitHub author metadata, and a single POST operation.
const PROTOCOL = "browser-lab-v1";
const BOT = 41898282;
const MAX_ENCODED = 320000;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const CLEANUP = new Set(["browser_close","browser_cancel","browser_shutdown"]);
const OPS = new Set(["browser_health","browser_start","browser_sessions","browser_shutdown","browser_state","browser_click","browser_scroll","browser_viewport","browser_theme","browser_screenshot","browser_close","browser_cancel"]);
const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
const exact = (x, keys) => object(x) && Object.keys(x).sort().join(",") === keys.slice().sort().join(",");
const fail = code => { throw new Error(code); };
const botAuthor = row => row?.user?.id === BOT && row?.user?.login === "github-actions[bot]";
const bot = row => botAuthor(row) && typeof row.created_at === "string" && row.created_at === row.updated_at;
const parse = body => { try { return typeof body === "string" && body.length <= 60000 ? JSON.parse(body) : null; } catch { return null; } };
const canonical = x => Array.isArray(x) ? "["+x.map(canonical).join(",")+"]" : object(x) ? "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}" : JSON.stringify(x);
export function discover(issue, comments, expectedRun) {
  if (!/^[1-9]\d{0,11}$/.test(expectedRun) || !Number.isSafeInteger(issue?.number ?? issue?.issue_number) || issue.state !== "open" || !botAuthor(issue)) fail("CHANNEL_UNVERIFIED");
  const lines=issue.body?.split("\n") ?? [];
  if (lines[0] !== "Temporary public synthetic-only channel. Never send real user data.") fail("CHANNEL_UNVERIFIED");
  const meta=parse(lines.at(-1));
  if (!(exact(meta,["protocol","run","boot","mode"]) || (exact(meta,["protocol","run","boot","mode","attempt"]) && Number.isSafeInteger(meta.attempt) && meta.attempt>0)) || meta.protocol!==PROTOCOL || meta.run!==expectedRun || !/^[a-f0-9]{32}$/.test(meta.boot) || meta.mode!=="BUDGET_EMULATOR") fail("CHANNEL_UNVERIFIED");
  const channel={issue:issue.number??issue.issue_number,run:meta.run,boot:meta.boot};
  const lifecycle=trusted(comments,channel).filter(x=>!Object.hasOwn(x,"id"));
  if (lifecycle.length!==1 || lifecycle[0].status!=="READY" || lifecycle[0].mode!==meta.mode) fail("CHANNEL_NOT_READY");
  return channel;
}
function trusted(comments, channel) {
  if (!Array.isArray(comments) || comments.length>=500) fail("SNAPSHOT_INCOMPLETE");
  let previous=0;
  const out=[];
  for(const row of comments) {
    if (!Number.isSafeInteger(row?.id) || row.id<=previous) fail("SNAPSHOT_UNSTABLE");
    previous=row.id;
    if(!bot(row)) continue;
    const value=parse(row.body);
    if(object(value) && value.protocol===PROTOCOL && value.run===channel.run && value.boot===channel.boot) out.push(value);
  }
  return out;
}
export function makeRequest(channel, id, command) {
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id) || !object(command) || !OPS.has(command.op)) fail("COMMAND_DENIED");
  if (["browser_health","browser_sessions","browser_shutdown"].includes(command.op)) {
    if (!exact(command,["op"])) fail("COMMAND_DENIED");
  } else if(command.op==="browser_start") {
    if(!exact(command,["op","task","mode"]) || command.task!=="budget-pilot" || command.mode!=="TEST") fail("COMMAND_DENIED");
  } else {
    if(!exact(command,["task","session","seq","op","args"]) || command.task!=="budget-pilot" || !/^[a-f0-9]{32}$/.test(command.session) || !Number.isInteger(command.seq) || command.seq<1 || command.seq>102 || !object(command.args)) fail("COMMAND_DENIED");
    const a=command.args;
    const ok=command.op==="browser_click" ? exact(a,["element","revision"])&&/^e[1-9]\d{0,2}$/.test(a.element)&&Number.isSafeInteger(a.revision)&&a.revision>0 :
      command.op==="browser_scroll" ? exact(a,["dy"])&&Number.isInteger(a.dy)&&Math.abs(a.dy)<=1000 :
      command.op==="browser_theme" ? exact(a,["theme"])&&["light","dark"].includes(a.theme) :
      command.op==="browser_viewport" ? exact(a,["width","height"])&&["320,640","375,812","390,844","768,1024","1024,768","1440,900","844,390"].includes(a.width+","+a.height) :
      exact(a,[]);
    if(!ok) fail("COMMAND_DENIED");
  }
  return {protocol:PROTOCOL,run:channel.run,boot:channel.boot,id,command};
}
function decode64(s) {
  if(typeof s!=="string" || s.length>MAX_ENCODED || s.length%4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) fail("PNG_INVALID");
  const out=[];
  for(let i=0;i<s.length;i+=4) {
    const n=(ALPHABET.indexOf(s[i])<<18)|(ALPHABET.indexOf(s[i+1])<<12)|((ALPHABET.indexOf(s[i+2])&63)<<6)|(ALPHABET.indexOf(s[i+3])&63);
    out.push(n>>>16&255);
    if(s[i+2]!=="=")out.push(n>>>8&255);
    if(s[i+3]!=="=")out.push(n&255);
  }
  return new Uint8Array(out);
}
export function sha256(bytes) {
  const k=[],h=[];
  for(let n=2;k.length<64;n++){
    let prime=true;for(let j=2;j*j<=n;j++)if(n%j===0){prime=false;break}
    if(prime){if(h.length<8)h.push((Math.sqrt(n)%1*4294967296)|0);k.push((Math.cbrt(n)%1*4294967296)|0)}
  }
  const m=Array.from(bytes),len=m.length*8;m.push(128);while(m.length%64!==56)m.push(0);
  for(let i=7;i>=0;i--)m.push(i>=4?Math.floor(len/4294967296)>>>(i*8-32)&255:len>>>(i*8)&255);
  const R=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let i=0;i<m.length;i+=64){
    const w=[];for(let j=0;j<16;j++)w[j]=(m[i+4*j]<<24)|(m[i+4*j+1]<<16)|(m[i+4*j+2]<<8)|m[i+4*j+3];
    for(let j=16;j<64;j++){const x=w[j-15],y=w[j-2];w[j]=(w[j-16]+(R(x,7)^R(x,18)^(x>>>3))+w[j-7]+(R(y,17)^R(y,19)^(y>>>10)))|0}
    let [a,b,c,d,e,f,g,z]=h;
    for(let j=0;j<64;j++){const t1=(z+(R(e,6)^R(e,11)^R(e,25))+((e&f)^(~e&g))+k[j]+w[j])|0,t2=((R(a,2)^R(a,13)^R(a,22))+((a&b)^(a&c)^(b&c)))|0;z=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0}
    for(let j=0;j<8;j++)h[j]=(h[j]+[a,b,c,d,e,f,g,z][j])|0;
  }
  return h.map(x=>(x>>>0).toString(16).padStart(8,"0")).join("");
}
function png(result, chunks) {
  const d=result.data;
  if(!object(d)||!/^[a-f0-9]{64}$/.test(d.sha256)) fail("PNG_INVALID");
  let encoded=d.png_base64;
  if(encoded!==undefined) { if(chunks.length || Object.hasOwn(d,"image_parts")) fail("PNG_CONFLICT"); }
  else {
    const n=d.image_parts;
    if(!Number.isInteger(n)||n<1||n>8) fail("PNG_INVALID");
    const parts=new Map();
    for(const c of chunks) {
      if(!Number.isInteger(c.index)||c.index<0||c.index>=n||c.count!==n||c.sha256!==d.sha256||typeof c.base64!=="string"||c.base64.length>40000) fail("PNG_CONFLICT");
      if(parts.has(c.index)&&parts.get(c.index)!==c.base64) fail("PNG_CONFLICT");
      parts.set(c.index,c.base64);
    }
    if(parts.size!==n) return null;
    encoded=Array.from({length:n},(_,i)=>parts.get(i)).join("");
  }
  const bytes=decode64(encoded);
  const magic=[137,80,78,71,13,10,26,10];
  if(bytes.length<33||magic.some((x,i)=>bytes[i]!==x)||sha256(bytes)!==d.sha256) fail("PNG_HASH_MISMATCH");
  const v=new DataView(bytes.buffer);
  if(v.getUint32(8)!==13||String.fromCharCode(...bytes.slice(12,16))!=="IHDR") fail("PNG_INVALID");
  const width=v.getUint32(16),height=v.getUint32(20);
  if(width!==d.viewport?.width||height!==d.viewport?.height) fail("PNG_DIMENSIONS_MISMATCH");
  return {base64:encoded,sha256:d.sha256,width,height,bytes:bytes.length};
}
export function readResult(channel, request, comments) {
  const rows=trusted(comments,channel).filter(x=>x.id===request.id);
  const replies=rows.filter(x=>object(x.result));
  if(!replies.length) return {status:"PENDING"};
  const result=replies[0].result;
  if(replies.some(x=>canonical(x.result)!==canonical(result))) fail("RESPONSE_CONFLICT");
  if(!["READY","OK","REJECTED","RETRYABLE","UNCERTAIN","RESULT_TOO_LARGE"].includes(result.status)) fail("RESPONSE_INVALID");
  const c=request.command;
  if(c.op==="browser_start"&&result.status==="READY"&&(result.task!==c.task||!/^[a-f0-9]{32}$/.test(result.session)||result.next_seq!==1)) fail("RESPONSE_MISMATCH");
  if(Object.hasOwn(c,"seq")&&(["OK","RETRYABLE"].includes(result.status)||Object.hasOwn(result,"seq"))&&(result.task!==c.task||result.session!==c.session||result.seq!==c.seq||result.op!==c.op)) fail("RESPONSE_MISMATCH");
  if(Object.hasOwn(c,"seq")&&["OK","RETRYABLE"].includes(result.status)&&result.next_seq!==c.seq+1) fail("RESPONSE_MISMATCH");
  if(c.op==="browser_screenshot"&&result.status==="OK"){
    const image=png(result,rows.filter(x=>x.kind==="PNG_CHUNK"));
    if(!image)return {status:"PENDING_IMAGE"};
    return {status:"FINAL",result:{...result,data:{...result.data,png_base64:undefined}},image};
  }
  return {status:"FINAL",result};
}
export class BrowserLabClient {
  constructor(channel,adapter) { this.channel=channel;this.adapter=adapter;this.pending=null;this.sending=false;this.used=new Set();this.session=null;this.nextSeq=1;this.uncertain=false;this.terminal=false;this.snapshotIds=null; }
  async send(id,command) {
    if(this.pending||this.sending)fail("PENDING_REQUEST");
    if(this.used.has(id))fail("REQUEST_ID_REUSED");
    if(this.terminal&&command.op!=="browser_shutdown")fail("SESSION_TERMINAL");
    if(this.uncertain&&!["browser_close","browser_cancel","browser_sessions","browser_shutdown"].includes(command.op))fail("RECONCILIATION_REQUIRED");
    if(Object.hasOwn(command,"seq")&&(command.session!==this.session||command.seq!==this.nextSeq))fail("SESSION_SEQUENCE_MISMATCH");
    const request=makeRequest(this.channel,id,command);
    this.sending=true;
    try {
      const before=await this.adapter.readComments(this.channel.issue);
      const existing=trusted(before,this.channel);
      if(this.snapshotIds&&before.map(x=>x.id).join(",")!==this.snapshotIds)fail("STALE_SNAPSHOT");
      if(before.length>=480&&!CLEANUP.has(command.op))fail("CLEANUP_RESERVE");
      if(existing.some(x=>x.status==="CLOSED"||x.status==="NO_CLIENT"||x.status==="EXPIRED_OR_CANCELLED"||x.status==="FAILED_UNCERTAIN"))fail("CHANNEL_CLOSED");
      if(before.some(x=>{const b=parse(x.body);return b?.id===id&&b.run===this.channel.run&&b.boot===this.channel.boot}))fail("REQUEST_ID_REUSED");
      this.pending=request;this.used.add(id);
      try { await this.adapter.postComment(this.channel.issue,JSON.stringify(request)); }
      catch { return {status:"POST_UNCERTAIN"}; } // never repeat the POST automatically
      return {status:"SUBMITTED"};
    } finally { this.sending=false; }
  }
  async poll() {
    if(this.sending)fail("POST_IN_PROGRESS");
    if(!this.pending)fail("NO_PENDING_REQUEST");
    const response=readResult(this.channel,this.pending,await this.adapter.readComments(this.channel.issue));
    if(response.status!=="FINAL")return response;
    const c=this.pending.command,r=response.result;
    if(c.op==="browser_start"&&r.status==="READY"){this.session=r.session;this.nextSeq=r.next_seq;}
    if(Object.hasOwn(c,"seq")&&Number.isInteger(r.next_seq)&&r.next_seq===c.seq+1)this.nextSeq=r.next_seq;
    if(r.status==="UNCERTAIN"||["SEQ_CONFLICT","SEQ_OUT_OF_ORDER","RECONCILIATION_REQUIRED"].includes(r.error))this.uncertain=true;
    if(r.error==="SESSION_TERMINAL"||r.error==="SESSION_MISMATCH"){this.session=null;this.terminal=true;}
    if(["browser_close","browser_cancel"].includes(c.op)&&r.status==="OK"){this.session=null;this.uncertain=false;}
    this.pending=null;this.snapshotIds=null;
    return response;
  }
}
