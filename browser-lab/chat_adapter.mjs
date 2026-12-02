// DEV-10: adapter for an existing authorized GitHub connector, not an MCP server.
// No tokens, arbitrary URLs or network access inside this module.
const REPO="Galogen4eg/Budget";
const WORKFLOW=".github/workflows/browser-lab-engine-dev01.yml";
const OWNER=248172791;
const BOT=41898282;
const positive = n => Number.isSafeInteger(n)&&n>0;
const fail = code => {throw Error(code);};
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const parse = x => {try{return JSON.parse(x)}catch{return null}};
const matches = (x,ch) => x?.protocol==="browser-lab-v1"&&x.run===ch.run&&x.boot===ch.boot;
const owner = row => row?.user?.id===OWNER&&typeof row.created_at==="string"&&row.created_at===row.updated_at;
export function createAdapter({fetchJson,postIssueComment}) {
  if(typeof fetchJson!=="function"||typeof postIssueComment!=="function") fail("CONNECTOR_UNAVAILABLE");
  async function readComments(issue) {
    if(!positive(issue)) fail("ISSUE_INVALID");
    const rows=[];
    let prev=0;
    for(let page=1;page<=25;page++) {
      const batch=await fetchJson("https://api.github.com/repos/"+REPO+"/issues/"+issue+"/comments?per_page=20&page="+page);
      if(!Array.isArray(batch)||batch.length>20)fail("SNAPSHOT_INCOMPLETE");
      for(const row of batch) {
        if(!positive(row?.id)||row.id<=prev)fail("SNAPSHOT_UNSTABLE");
        prev=row.id;rows.push(row);
      }
      if(batch.length<20)return rows;
    }
    fail("SNAPSHOT_INCOMPLETE");
  }
  async function readIssue(issue) {
    if(!positive(issue))fail("ISSUE_INVALID");
    const row=await fetchJson("https://api.github.com/repos/"+REPO+"/issues/"+issue);
    if(row?.number!==issue||row?.pull_request||row?.user?.id!==BOT)fail("ISSUE_UNVERIFIED");
    return row;
  }
  return {
    readComments,readIssue,
    async readRun(run,sha) {
      if(!/^[1-9]\d{0,11}$/.test(run)||!/^[a-f0-9]{40}$/.test(sha))fail("RUN_INVALID");
      const row=await fetchJson("https://api.github.com/repos/"+REPO+"/actions/runs/"+run);
      if(String(row?.id)!==run||row.head_sha!==sha||row.path!==WORKFLOW||row.head_branch!=="dev/browser-lab-engine-01"||row.repository?.full_name!==REPO||row.head_repository?.full_name!==REPO)fail("RUN_UNVERIFIED");
      return row;
    },
    async postComment(issue,body) {
      const row=await readIssue(issue);
      if(row.state!=="open")fail("CHANNEL_CLOSED");
      const msg=parse(body);
      const meta=parse(row.body?.split("\n").at(-1));
      if(!matches(msg,meta)||meta?.mode!=="BUDGET_EMULATOR"||typeof msg.id!=="string"||!msg.command)fail("CHANNEL_MISMATCH");
      if(Object.hasOwn(meta,"attempt")) {
        const live=await fetchJson("https://api.github.com/repos/"+REPO+"/actions/runs/"+meta.run);
        if(String(live?.id)!==meta.run||live.run_attempt!==meta.attempt||live.status!=="in_progress")fail("ATTEMPT_CHANGED");
      }
      return postIssueComment(REPO,issue,body);
    }
  };
}
// Build from authoritative GitHub history, not saved in-memory objects.
// An unresolved intent is read-only: caller must retain it across turns.
export async function inspect({core,adapter,issue,run,sha,attempt=null,unresolved=null}) {
  const execution=await adapter.readRun(run,sha);
  const channelIssue=await adapter.readIssue(issue);
  const rows=await adapter.readComments(issue);
  const meta=parse(channelIssue.body?.split("\n").at(-1));
  if(!meta||meta.run!==run||meta.mode!=="BUDGET_EMULATOR"||meta.protocol!=="browser-lab-v1"||!/^[a-f0-9]{32}$/.test(meta.boot))fail("CHANNEL_UNVERIFIED");
  if((attempt!==null && (meta.attempt!==attempt || execution.run_attempt!==attempt)) || (Object.hasOwn(meta,"attempt") && meta.attempt!==execution.run_attempt))fail("ATTEMPT_CHANGED");
  const ch={issue,run,boot:meta.boot};
  const terminal=rows.filter(r=>r?.user?.id===BOT&&r.user.login==="github-actions[bot]"&&typeof r.created_at==="string"&&r.created_at===r.updated_at).map(r=>parse(r.body)).filter(x=>matches(x,ch)&&["CLOSED","NO_CLIENT","EXPIRED_OR_CANCELLED","FAILED_UNCERTAIN"].includes(x.status));
  if(channelIssue.state!=="open"||execution.status==="completed"||terminal.length) {
    // No action possible; read-only evidence remains available.
    return {status:"TERMINAL",channel:ch,execution,terminal,rows};
  }
  core.discover(channelIssue,rows,run);
  const seen=new Map(), client=new core.BrowserLabClient(ch,adapter);
  let pending=null,uncertain=false,terminalSession=false;
  for(const row of rows) {
    if(!owner(row))continue;
    const msg=parse(row.body);
    if(!matches(msg,ch)||!msg.command||typeof msg.id!=="string")continue;
    const request=core.makeRequest(ch,msg.id,msg.command);
    if(!same(request,msg))fail("COMMAND_HISTORY_INVALID");
    if(seen.has(msg.id)){if(!same(seen.get(msg.id),request))fail("COMMAND_HISTORY_CONFLICT");continue;}
    if(pending)fail("COMMAND_HISTORY_CONFLICT");
    seen.set(msg.id,request);client.used.add(msg.id);
    const c=request.command;
    const r=core.readResult(ch,request,rows);
    if(Object.hasOwn(c,"seq")&&(c.session!==client.session||c.seq!==client.nextSeq)) {
      // A competing controller submitted against an older snapshot. Never infer a new action.
      if(r.status!=="FINAL"||!(r.result.replayed===true||["SEQ_CONFLICT","SEQ_OUT_OF_ORDER"].includes(r.result.error)))fail("SESSION_SEQUENCE_MISMATCH");
      uncertain=true;continue;
    }
    if(r.status!=="FINAL"){pending=request;continue;}
    const v=r.result;
    if(c.op==="browser_start"&&v.status==="READY"){client.session=v.session;client.nextSeq=1;}
    if(Object.hasOwn(c,"seq")&&v.next_seq===c.seq+1)client.nextSeq=v.next_seq;
    if(v.status==="UNCERTAIN"||["SEQ_CONFLICT","SEQ_OUT_OF_ORDER","RECONCILIATION_REQUIRED"].includes(v.error))uncertain=true;
    if(["SESSION_TERMINAL","SESSION_MISMATCH"].includes(v.error)){client.session=null;terminalSession=true;}
    if(["browser_close","browser_cancel"].includes(c.op)&&v.status==="OK"){client.session=null;uncertain=false;}
  }
  if(unresolved) {
    const req=core.makeRequest(ch,unresolved.id,unresolved.command);
    if(!same(req,unresolved))fail("INTENT_MISMATCH");
    const known=rows.filter(owner).map(r=>parse(r.body)).find(x=>matches(x,ch)&&x.id===req.id);
    if(known&&!same(known,req))fail("INTENT_MISMATCH");
    if(!known)return {status:"POST_UNCERTAIN",channel:ch,pending:req};
  }
  client.pending=pending;client.uncertain=uncertain;client.terminal=terminalSession;client.snapshotIds=rows.map(x=>x.id).join(",");
  return {status:pending?"PENDING":terminalSession?"SESSION_TERMINAL":uncertain?"UNCERTAIN":"READY",channel:ch,client,pending,rows};
}

// Explicit launch intent: persist before submit; never retry an uncertain submission.
// Only rerun a completed successful budget-emulator on the accepted revision.
export async function planLaunch({adapter,listJobs,run,sha}) {
  const x=await adapter.readRun(run,sha);
  if(!positive(x.run_attempt))fail("ATTEMPT_INVALID");
  if(x.status!=="completed")return {status:"RUN_ACTIVE",attempt:x.run_attempt};
  if(x.conclusion!=="success")fail("BASELINE_NOT_PASSED");
  const jobs=await listJobs(run);
  if(!Array.isArray(jobs))fail("JOBS_UNVERIFIED");
  const matching=jobs.filter(j=>j.name==="budget-emulator"&&j.status==="completed"&&j.conclusion==="success"&&positive(j.id));
  if(matching.length!==1)fail("JOB_UNVERIFIED");
  return {status:"LAUNCH_PLANNED",run,sha,baseAttempt:x.run_attempt,attempt:x.run_attempt+1,job:matching[0].id};
}
export async function submitLaunch({adapter,listJobs,rerunJob,intent}) {
  if(typeof rerunJob!=="function"||intent?.status!=="LAUNCH_PLANNED")fail("LAUNCH_INTENT_REQUIRED");
  const current=await planLaunch({adapter,listJobs,run:intent.run,sha:intent.sha});
  if(!same(current,intent))return {status:"LAUNCH_STALE",attempt:current.attempt};
  try {
    const result=await rerunJob(REPO,intent.job);
    return {status:result===true?"LAUNCH_SUBMITTED":"LAUNCH_UNCERTAIN",attempt:intent.attempt};
  } catch {return {status:"LAUNCH_UNCERTAIN",attempt:intent.attempt};}
}
// Search supplies candidate numbers only; the raw issue, trusted bot and journal
// are verified here. No fallback to a previous run attempt.
export async function findChannel({core,adapter,findIssues,run,sha,attempt}) {
  if(!positive(attempt))fail("ATTEMPT_INVALID");
  const execution=await adapter.readRun(run,sha);
  if(execution.run_attempt!==attempt)return {status:"ATTEMPT_CHANGED",attempt:execution.run_attempt};
  if(execution.status==="completed")return {status:"TERMINAL",attempt};
  if(execution.status!=="in_progress")return {status:"WAIT_CI",attempt};
  const ids=await findIssues(REPO,run);
  if(!Array.isArray(ids)||ids.length>50||ids.some(x=>!positive(x)))fail("ISSUE_SEARCH_UNVERIFIED");
  const candidates=[];
  for(const id of new Set(ids)){
    let row;
    try{row=await adapter.readIssue(id);}catch(e){if(e.message==="ISSUE_UNVERIFIED")continue;throw e;}
    const meta=parse(row.body?.split("\n").at(-1));
    if(row.title==="Browser Lab synthetic session "+run&&row.state==="open"&&meta?.run===run&&meta.attempt===attempt&&meta.mode==="BUDGET_EMULATOR"&&meta.protocol==="browser-lab-v1")candidates.push(id);
  }
  if(candidates.length>1)fail("CHANNEL_AMBIGUOUS");
  if(!candidates.length)return {status:"WAIT_CHANNEL",attempt};
  try{return await inspect({core,adapter,issue:candidates[0],run,sha,attempt});}
  catch(e){if(e.message==="CHANNEL_NOT_READY")return {status:"WAIT_CHANNEL",attempt};throw e;}
}

// Register only the fixed recipe for an explicitly planned next attempt.
export function batchRegistration(intent) {
  if(intent?.status!=="LAUNCH_PLANNED"||!positive(intent.attempt)||!/^[1-9]\d{0,11}$/.test(intent.run)||!/^[a-f0-9]{40}$/.test(intent.sha))fail("LAUNCH_INTENT_REQUIRED");
  const meta={protocol:"browser-lab-batch-v1",run:intent.run,attempt:intent.attempt,sha:intent.sha,recipe:"BUDGET_OVERVIEW_SMOKE"};
  return {title:"Browser Lab batch "+meta.run+" attempt "+meta.attempt,body:JSON.stringify(meta)};
}
export async function readBatch({core,adapter,fetchIssue,issue,intent}) {
  const expected=batchRegistration(intent);
  const execution=await adapter.readRun(intent.run,intent.sha);
  if(execution.run_attempt!==intent.attempt)return {status:"ATTEMPT_CHANGED"};
  const row=await fetchIssue(issue);
  if(row?.number!==issue||row.pull_request||row.user?.id!==OWNER||row.title!==expected.title||row.body!==expected.body)fail("BATCH_REGISTRATION_UNVERIFIED");
  const rows=await adapter.readComments(issue);
  const bot=rows.filter(r=>r?.user?.id===BOT&&r.user.login==="github-actions[bot]"&&r.created_at===r.updated_at&&typeof r.created_at==="string").map(r=>parse(r.body)).filter(x=>x?.protocol==="browser-lab-v1"&&x.run===intent.run);
  const bound=x=>x.attempt===intent.attempt&&x.sha===intent.sha&&x.recipe==="BUDGET_OVERVIEW_SMOKE"&&/^[a-f0-9]{32}$/.test(x.boot);
  const starts=bot.filter(x=>x.status==="BATCH_STARTED"),ends=bot.filter(x=>x.status==="BATCH_COMPLETED");
  if(starts.length>1||ends.length>1||[...starts,...ends].some(x=>!bound(x)))fail("BATCH_EVIDENCE_CONFLICT");
  if(!starts.length||!ends.length)return {status:execution.status==="completed"?"BATCH_NOT_VERIFIED":"BATCH_PENDING"};
  const end=ends[0];
  if(end.boot!==starts[0].boot)fail("BATCH_EVIDENCE_CONFLICT");
  if(end.outcome!=="PASS")return {status:"BATCH_FAIL",summary:end};
  if(end.failure!==null||!same(end.checks,["authenticated_overview","mobile_viewport","synthetic_operation","png_captured","browser_closed"])||!/^[a-f0-9]{32}$/.test(end.session)||!positive(end.shot_seq))fail("BATCH_EVIDENCE_INVALID");
  const ch={issue,run:intent.run,boot:end.boot};
  const req=core.makeRequest(ch,"batch-shot",{task:"budget-pilot",session:end.session,seq:end.shot_seq,op:"browser_screenshot",args:{}});
  const result=core.readResult(ch,req,rows);
  if(result.status!=="FINAL"||result.result?.status!=="OK"||!result.image||result.image.width!==390||result.image.height!==844)fail("BATCH_IMAGE_UNVERIFIED");
  return {status:row.state==="closed"&&execution.status==="completed"&&execution.conclusion==="success"?"BATCH_PASS":"BATCH_EVIDENCE_READY",summary:end,image:result.image};
}
