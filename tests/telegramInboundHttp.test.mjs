import test from 'node:test';
import assert from 'node:assert/strict';
import {createTelegramInboundHandler} from '../lib/telegramInboundHttp.js';
const secret='test_only_secret_12345678901234567890';
const code='a'.repeat(32);
function fixture(overrides={}){
 const calls=[];
 const runtime=()=>({enabled:true,botId:'99',botUsername:'Budget_test_bot',secret,verifyToken:async token=>{if(token!=='valid')throw Error('auth');return {uid:'u1'};},...overrides});
 const actions={issue:async data=>{calls.push(['issue',data.uid,data.familyId,data.botId]);return {code,expiresAt:600000};},revoke:async data=>{calls.push(['revoke',data.uid]);},complete:async data=>{calls.push(['complete',data.code,data.context.botId]);},status:async data=>{calls.push(['status',data.uid]);return 'linked';}};
 const handler=createTelegramInboundHandler(runtime,actions);
 const run=async(req={})=>{let status,body;const headers={};const res={setHeader:(k,v)=>headers[k]=v,status:n=>{status=n;return res;},json:v=>{body=v;return res;}};await handler({method:'POST',headers:{authorization:'Bearer valid'},query:{},body:{familyId:'f1'},...req},res);assert.equal(headers['Cache-Control'],'no-store');return {status,body};};
 return {calls,run,actions};
}
const webhook=(text='/link '+code,header=secret,id=101)=>({query:{mode:'webhook'},headers:{'x-telegram-bot-api-secret-token':header},body:{message:{text,from:{id,is_bot:false},chat:{id,type:'private'}}}});
test('account identity comes from verified token, not request',async()=>{const {run,calls}=fixture();assert.equal((await run({body:{familyId:'f1',uid:'victim'}})).status,400);assert.deepEqual(await run(),{status:200,body:{code,expiresAt:600000,botUsername:'Budget_test_bot'}});assert.deepEqual(calls,[['issue','u1','f1','99']]);});
test('missing or invalid account token cannot issue, read or revoke',async()=>{const {run,calls}=fixture();for(const method of ['GET','POST','DELETE'])for(const headers of [{},{authorization:'Bearer invalid'}])assert.equal((await run({method,headers})).status,401);assert.deepEqual(calls,[]);});
test('feature disabled prevents pairing and webhook, but permits authenticated revocation',async()=>{const {run,calls}=fixture({enabled:false});assert.equal((await run()).status,503);assert.equal((await run(webhook())).status,503);assert.equal((await run({method:'DELETE'})).status,200);assert.deepEqual(calls,[['revoke','u1']]);});
test('wrong webhook secret, nonprivate chat and forged sender cannot invoke completion',async()=>{const {run,calls}=fixture();assert.equal((await run(webhook(undefined,'bad'))).status,403);const req=webhook();req.body.message.chat.id=102;assert.equal((await run(req)).status,200);assert.deepEqual(calls,[]);});
test('only link commands reach completion; success has no financial mutation or secret echo',async()=>{const {run,calls}=fixture();assert.equal((await run(webhook('/add 1000'))).status,200);const r=await run(webhook());assert.equal(r.status,200);assert.equal(r.body.method,'sendMessage');assert.equal(r.body.chat_id,101);assert.equal(JSON.stringify(r).includes(code),false);assert.deepEqual(calls,[['complete',code,'99']]);});
test('unknown mode, malformed input, unsupported methods and body limit fail closed',async()=>{const {run,calls}=fixture();for(const req of [{query:{mode:['webhook']}},{query:{mode:'bad'}},{body:'{'},{body:{familyId:'x'.repeat(66000)}}])assert.equal((await run(req)).status,400);assert.equal((await run({method:'PUT'})).status,405);assert.deepEqual(calls,[]);});
test('denied link gives no success, transient failure is retryable without internal details',async()=>{const {run,actions}=fixture();actions.complete=async()=>{throw Error('Telegram link denied');};assert.deepEqual(await run(webhook()),{status:200,body:{ok:true}});actions.complete=async()=>{throw Error('secret database error');};assert.deepEqual(await run(webhook()),{status:503,body:{ok:false,code:'TEMPORARY_FAILURE'}});});
test('account status and revoke are scoped to authenticated UID',async()=>{const {run,calls}=fixture();assert.deepEqual(await run({method:'GET'}),{status:200,body:{state:'linked'}});assert.equal((await run({method:'DELETE'})).status,200);assert.deepEqual(calls,[['status','u1'],['revoke','u1']]);});
