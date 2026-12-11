const crypto=require('node:crypto');
const QUEUE_MS=5*60*1000,RUN_MS=20*60*1000,ONLINE_MS=150000;
const TASK_STATES=['ready','running','disabled','missing','unsafe','unavailable'];
const OUTCOMES=['verified','failed','unverified'];
const CODES=['OK','TASK_EXIT','LOG_UNVERIFIED','TASK_MISSING','TASK_UNSAFE','TASK_DISABLED','START_FAILED','START_UNVERIFIED','RUN_TIMEOUT','REVIEW_WRITE_UNVERIFIED','WRITE_UNVERIFIED','ERR_CONNECTION_TIMED_OUT','REVIEW_TIMEOUT','PARSE_ROWS','DIRECTION','READ_ERROR','EMPTY_STATEMENT','ALREADY_RUNNING','EXPIRED'];
class SyncError extends Error{constructor(code,status=400){super(code);this.code=code;this.status=status;}}
const fail=(code,status)=>{throw new SyncError(code,status);};
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const matches=(a,b)=>typeof a==='string'&&/^[a-f0-9]{64}$/.test(a)&&crypto.timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
function parseAgentToken(token){
 if(typeof token!=='string'||token.length>300)return null;
 const m=/^([A-Za-z0-9_-]{1,180})\.([a-f0-9]{64})$/.exec(token);if(!m)return null;
 const uid=Buffer.from(m[1],'base64url').toString('utf8');
 if(!uid||uid.length>128||uid.includes('/')||Buffer.from(uid).toString('base64url')!==m[1])return null;
 return {uid,digest:hash(m[2])};
}
function finish(s,job,now,outcome,code,extra={}){
 return {...s,job:null,journal:[{...job,...extra,outcome,code,finishedAt:now},...(s.journal??[])].slice(0,20)};
}
function expire(s,now){
 if(s.job?.state==='queued'&&now>=s.job.expiresAt)return finish(s,s.job,now,'unverified','EXPIRED');
 if(s.job?.state==='claimed'&&now>=s.job.expiresAt)return finish(s,s.job,now,'unverified','RUN_TIMEOUT');
 return s;
}
function observation(raw,now){
 if(!raw||!TASK_STATES.includes(raw.state))fail('bad-request');
 const obs={state:raw.state,at:now};
 if(raw.lastRun!==undefined&&raw.lastRun!==null){
  if(!Number.isSafeInteger(raw.lastRun)||raw.lastRun<0||raw.lastRun>now+86400000)fail('bad-request');
  obs.lastRun=raw.lastRun;
 }
 if(raw.result!==undefined&&raw.result!==null){
  if(!Number.isSafeInteger(raw.result)||raw.result<0||raw.result>4294967295)fail('bad-request');
  obs.result=raw.result;
 }
 if(raw.outcome!==undefined&&raw.outcome!==null){
  if(raw.state!=='ready'||!OUTCOMES.includes(raw.outcome)||!CODES.includes(raw.code)||!obs.lastRun||obs.result===undefined||raw.outcome==='verified'&&(obs.result!==0||raw.code!=='OK'))fail('bad-request');
  obs.outcome=raw.outcome;obs.code=raw.code;
 }
 return obs;
}
function observe(s,obs,now,record=true){
 let next={...s,heartbeatAt:now,task:obs};
 if(record&&obs.outcome&&obs.lastRun>(s.lastRecordedRun??0)){
  next={...next,lastRecordedRun:obs.lastRun,journal:[{id:'daily-'+obs.lastRun,source:'scheduled',requestedAt:obs.lastRun,finishedAt:now,outcome:obs.outcome,code:obs.code,result:obs.result},...(s.journal??[])].slice(0,20)};
 }
 return next;
}
function view(s,now){
 s=expire(s,now);
 return {paired:Boolean(s.tokenHash),online:Boolean(s.tokenHash&&s.heartbeatAt&&now-s.heartbeatAt<=ONLINE_MS),heartbeatAt:s.heartbeatAt??null,task:s.task??null,job:s.job??null,journal:s.journal??[]};
}
function createAlfaSyncControl({store,now=Date.now,random=()=>crypto.randomBytes(32).toString('hex'),uuid=()=>crypto.randomUUID()}){
 async function user(uid,body){
  if(!body||!['status','pair','request','revoke','cancel'].includes(body.action))fail('bad-request');
  const t=now();
  if(body.action==='status')return view(await store.read(uid)??{},t);
  let secret;
  const s=await store.change(uid,raw=>{
   let x=expire(raw??{},t);
   if(body.action==='pair'||body.action==='revoke'){
    if(x.job||x.task?.state==='running'&&t-(x.heartbeatAt??0)<=ONLINE_MS)fail('busy',409);
    if(body.action==='revoke')return {journal:x.journal??[],lastRecordedRun:x.lastRecordedRun??0};
    secret=random();
    return {tokenHash:hash(secret),journal:x.journal??[],lastRecordedRun:x.lastRecordedRun??0};
   }
   if(!x.tokenHash)fail('not-paired',409);
   if(body.action==='cancel'){
    if(x.job?.state!=='queued')fail('busy',409);
    return finish(x,x.job,t,'unverified','EXPIRED');
   }
   if(x.job)fail('busy',409);
   if(t-(x.heartbeatAt??0)<=ONLINE_MS&&x.task?.state==='running')fail('busy',409);
   if(t-(x.heartbeatAt??0)<=ONLINE_MS&&x.task&&x.task.state!=='ready')fail('task-unavailable',409);
   return {...x,job:{id:uuid(),state:'queued',source:'manual',requestedAt:t,expiresAt:t+QUEUE_MS,stage:'waiting'}};
  });
  return {...view(s,t),...(secret?{pairingToken:Buffer.from(uid).toString('base64url')+'.'+secret}:{})};
 }
 async function agent(token,body){
  const identity=parseAgentToken(token);
  if(!identity||!body||!['poll','progress','finish'].includes(body.action))fail('unauthenticated',401);
  const t=now();let claim=null;
  const s=await store.change(identity.uid,raw=>{
   claim=null;
   let x=expire(raw??{},t);
   if(!matches(x.tokenHash,identity.digest))fail('unauthenticated',401);
   const obs=observation(body.task,t);
   if(body.action==='poll'){
    x=observe(x,obs,t,!x.job||x.job.state==='queued');
    if(x.job?.state==='queued'){
     if(obs.state==='running')return finish(x,x.job,t,'unverified','ALREADY_RUNNING');
     if(obs.state==='ready'){
      claim=x.job.id;
      return {...x,job:{...x.job,state:'claimed',claimedAt:t,expiresAt:t+RUN_MS,stage:'starting'}};
     }
    }
    return x;
   }
   if(x.job?.state!=='claimed'||x.job.id!==body.id)fail('stale-job',409);
   x=observe(x,obs,t,false);
   if(body.action==='progress'){
    if(!['starting','running','importing'].includes(body.stage))fail('bad-request');
    return {...x,job:{...x.job,stage:body.stage}};
   }
   if(!OUTCOMES.includes(body.outcome)||!CODES.includes(body.code)||body.outcome==='verified'&&(obs.state!=='ready'||obs.result!==0||obs.outcome!=='verified'||body.code!=='OK'||obs.lastRun===undefined))fail('bad-request');
   const extra={...(obs.lastRun?{lastRun:obs.lastRun}:{}),...(obs.result!==undefined?{result:obs.result}:{})};
   const next=finish(x,x.job,t,body.outcome,body.code,extra);
   return {...next,lastRecordedRun:Math.max(next.lastRecordedRun??0,obs.lastRun??0)};
  });
  // Only the transaction that changes queued -> claimed returns a launch permit.
  // On a Firestore retry the callback resets claim before evaluating the new snapshot.
  return {claim:s.job?.state==='claimed'&&s.job.id===claim&&s.job.claimedAt===t?claim:null};
 }
 return {user,agent};
}
module.exports={createAlfaSyncControl,SyncError,parseAgentToken,QUEUE_MS,RUN_MS,ONLINE_MS};
