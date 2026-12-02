import test from "node:test";
import assert from "node:assert/strict";
import {createAdapter,inspect,planLaunch,submitLaunch,findChannel,batchRegistration,readBatch} from "./chat_adapter.mjs";
import * as core from "./client.mjs";
const repo="Galogen4eg/Budget",run="123",sha="f".repeat(40),boot="a".repeat(32),issue=194,session="b".repeat(32);
const meta={protocol:"browser-lab-v1",run,boot,mode:"BUDGET_EMULATOR"};
const bot={id:41898282,login:"github-actions[bot]"},owner={id:248172791,login:"Galogen4eg"};
const row=(id,data,user=bot)=>({id,user,created_at:"t",updated_at:"t",body:JSON.stringify({protocol:meta.protocol,run,boot,...data})});
const ready=row(1,{status:"READY",mode:meta.mode});
const i={number:issue,state:"open",user:bot,body:"Temporary public synthetic-only channel. Never send real user data.\n"+JSON.stringify(meta)};
const w={id:123,status:"in_progress",head_sha:sha,path:".github/workflows/browser-lab-engine-dev01.yml",head_branch:"dev/browser-lab-engine-01",repository:{full_name:repo},head_repository:{full_name:repo}};
const start={op:"browser_start",task:"budget-pilot",mode:"TEST"};
function setup(rows=[ready],execution=w,issueRow=i){
 const posts=[],calls=[];
 const adapter=createAdapter({fetchJson:async url=>{
   calls.push(url);
   if(url.includes("/actions/runs/"))return execution;
   if(url.includes("/comments?")){const p=Number(url.split("page=").at(-1));return rows.slice((p-1)*20,p*20);}
   return issueRow;
 },postIssueComment:async(...a)=>posts.push(a)});
 return {adapter,posts,calls,inspect:opts=>inspect({core,adapter,issue,run,sha,...opts})};
}
test("reads beyond page one without truncation",async()=>{const x=setup(Array.from({length:121},(_,j)=>row(j+1,{status:"READY"})));assert.equal((await x.adapter.readComments(issue)).length,121);assert.equal(x.calls.length,7);});
test("rejects wrong run revision",async()=>{await assert.rejects(setup([ready],{...w,head_sha:"e".repeat(40)}).inspect(),/RUN_UNVERIFIED/);});
test("restores verified session and next sequence",async()=>{const x=setup([ready,row(2,{id:"start",command:start},owner),row(3,{id:"start",result:{status:"READY",task:"budget-pilot",session,next_seq:1}})]);const r=await x.inspect();assert.equal(r.status,"READY");assert.equal(r.client.session,session);assert.equal(r.client.nextSeq,1);await r.client.send("state",{task:"budget-pilot",session,seq:1,op:"browser_state",args:{}});assert.equal(x.posts.length,1);});
test("unobserved intent cannot trigger another POST",async()=>{const x=setup();const r=await x.inspect({unresolved:core.makeRequest({issue,run,boot},"start",start)});assert.equal(r.status,"POST_UNCERTAIN");assert.equal(r.client,undefined);assert.equal(x.posts.length,0);});
test("pending command restored without resend",async()=>{const x=setup([ready,row(2,{id:"start",command:start},owner)]);const r=await x.inspect();assert.equal(r.status,"PENDING");await assert.rejects(r.client.send("second",start),/PENDING_REQUEST/);assert.equal(x.posts.length,0);});
test("completed run is read-only",async()=>{const x=setup([ready],{...w,status:"completed"});const r=await x.inspect();assert.equal(r.status,"TERMINAL");assert.equal(r.client,undefined);});
test("reject cross-channel POST",async()=>{const x=setup();await assert.rejects(x.adapter.postComment(issue,JSON.stringify({protocol:meta.protocol,run:"456",boot,id:"x",command:start})),/CHANNEL_MISMATCH/);assert.equal(x.posts.length,0);});

const state={op:"browser_state",task:"budget-pilot",session,seq:1,args:{}};
const started=()=>[ready,row(2,{id:"start",command:start},owner),row(3,{id:"start",result:{status:"READY",task:"budget-pilot",session,next_seq:1}})];
const response=(id,status,extra={})=>({id,result:{status,task:"budget-pilot",session,seq:1,op:"browser_state",...extra}});
test("terminal session cannot continue ordinary commands",async()=>{const x=setup([...started(),row(4,{id:"state",command:state},owner),row(5,response("state","REJECTED",{error:"SESSION_TERMINAL"}))]);const r=await x.inspect();assert.equal(r.status,"SESSION_TERMINAL");assert.equal(r.client.session,null);await assert.rejects(r.client.send("new",start),/SESSION_TERMINAL/);});
test("identical duplicate history restores once",async()=>{const x=setup([...started(),row(4,{id:"start",command:start},owner)]);const r=await x.inspect();assert.equal(r.status,"READY");assert.equal(r.client.session,session);});
test("competing sequence stops normal actions without losing cleanup",async()=>{const x=setup([...started(),row(4,{id:"first",command:state},owner),row(5,response("first","OK",{next_seq:2,data:{}})),row(6,{id:"second",command:{...state,op:"browser_scroll",args:{dy:100}}},owner),row(7,{id:"second",result:{status:"REJECTED",task:"budget-pilot",session,seq:1,op:"browser_scroll",error:"SEQ_CONFLICT"}})]);const r=await x.inspect();assert.equal(r.status,"UNCERTAIN");assert.equal(r.client.nextSeq,2);await assert.rejects(r.client.send("third",{...state,seq:2}),/RECONCILIATION_REQUIRED/);await r.client.send("close",{...state,seq:2,op:"browser_close"});assert.equal(x.posts.length,1);});
test("stale controller snapshot cannot POST",async()=>{const rows=started(),x=setup(rows);const r=await x.inspect();rows.push(row(4,{id:"state",command:state},owner));await assert.rejects(r.client.send("competing",state),/STALE_SNAPSHOT/);assert.equal(x.posts.length,0);});

const completed={...w,status:"completed",conclusion:"success",run_attempt:1};
const active={...w,run_attempt:2};
const job={id:99,name:"budget-emulator",status:"completed",conclusion:"success"};
const listJobs=async()=>[job];
test("launch plan binds successful job and next attempt",async()=>{
 const x=setup([ready],completed),intent=await planLaunch({adapter:x.adapter,listJobs,run,sha});
 assert.equal(intent.attempt,2);assert.equal(intent.job,99);
 let count=0;const r=await submitLaunch({adapter:x.adapter,listJobs,intent,rerunJob:async(r,j)=>{assert.equal(r,repo);assert.equal(j,99);count++;return true;}});
 assert.equal(r.status,"LAUNCH_SUBMITTED");assert.equal(count,1);
});
test("active run cannot trigger a duplicate launch",async()=>{
 const intent=await planLaunch({adapter:setup([ready],completed).adapter,listJobs,run,sha});
 const r=await submitLaunch({adapter:setup([ready],active).adapter,listJobs,intent,rerunJob:async()=>{throw Error("unexpected POST")}});
 assert.equal(r.status,"LAUNCH_STALE");
});
test("uncertain rerun is never retried",async()=>{
 const x=setup([ready],completed),intent=await planLaunch({adapter:x.adapter,listJobs,run,sha});let count=0;
 const r=await submitLaunch({adapter:x.adapter,listJobs,intent,rerunJob:async()=>{count++;throw Error("timeout")}});
 assert.equal(r.status,"LAUNCH_UNCERTAIN");assert.equal(count,1);
});
test("failed baseline cannot launch",async()=>{
 await assert.rejects(planLaunch({adapter:setup([ready],{...completed,conclusion:"failure"}).adapter,listJobs,run,sha}),/BASELINE_NOT_PASSED/);
});
function searchSetup(attempts,execution=active){
 const x=createAdapter({fetchJson:async url=>{
   if(url.includes("/actions/runs/"))return execution;
   if(url.includes("/comments?"))return [ready];
   const number=Number(url.split("/").at(-1)),attempt=attempts[number];
   return {...i,number,title:"Browser Lab synthetic session "+run,body:i.body.split("\n")[0]+"\n"+JSON.stringify({...meta,attempt})};
 },postIssueComment:async()=>{throw Error("unexpected POST")}});
 return {core,adapter:x,findIssues:async()=>Object.keys(attempts).map(Number),run,sha,attempt:2};
}
test("find current channel ignores old attempt",async()=>{const r=await findChannel(searchSetup({194:1,195:2}));assert.equal(r.status,"READY");assert.equal(r.channel.issue,195);});
test("old channel alone is not ready",async()=>assert.equal((await findChannel(searchSetup({194:1}))).status,"WAIT_CHANNEL"));
test("multiple matching channels are rejected",async()=>assert.rejects(findChannel(searchSetup({194:2,195:2})),/CHANNEL_AMBIGUOUS/));
test("unexpected newer attempt never reused",async()=>assert.equal((await findChannel(searchSetup({194:2},{...active,run_attempt:3}))).status,"ATTEMPT_CHANGED"));
test("queued run does not search for channels",async()=>assert.equal((await findChannel(searchSetup({194:2},{...active,status:"queued"}))).status,"WAIT_CI"));

test("batch registration is fixed and attempt-bound",async()=>{
 const intent=await planLaunch({adapter:setup([ready],completed).adapter,listJobs,run,sha});
 const task=batchRegistration(intent);
 assert.equal(task.title,"Browser Lab batch 123 attempt 2");
 assert.equal(JSON.parse(task.body).recipe,"BUDGET_OVERVIEW_SMOKE");
 assert.equal(JSON.parse(task.body).attempt,2);
});
test("batch without evidence cannot pass",async()=>{
 const intent=await planLaunch({adapter:setup([ready],completed).adapter,listJobs,run,sha});
 const task=batchRegistration(intent),x=setup([], {...completed,run_attempt:2});
 const r=await readBatch({core,adapter:x.adapter,issue,intent,fetchIssue:async()=>({number:issue,user:owner,...task,state:"closed"})});
 assert.equal(r.status,"BATCH_NOT_VERIFIED");
});
