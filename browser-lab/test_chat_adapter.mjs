import test from "node:test";
import assert from "node:assert/strict";
import {createAdapter,inspect} from "./chat_adapter.mjs";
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
