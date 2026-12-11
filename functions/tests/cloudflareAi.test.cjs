const test=require('node:test');
const assert=require('node:assert/strict');
const {MODEL,DAILY_LIMIT,createCloudflareAiService,requestCloudflare}=require('../cloudflareAiService.cjs');
const account='a'.repeat(32),token='x'.repeat(40);
function fixture(request=async(_a,_t,messages,probe)=>probe?'OK':'Ответ'){
 const data=new Map(),secret=Buffer.alloc(32,7);
 const store={read:async uid=>data.get(uid),change:async(uid,fn)=>{const s=fn(data.get(uid));data.set(uid,s);return s;}};
 let now=Date.parse('2026-12-11T00:00:00Z');
 return {data,service:createCloudflareAiService({store,secret,request,now:()=>now}),nextDay:()=>now+=86400000};
}
test('connection proves inference, stores encrypted token, isolates users, never exposes credentials',async()=>{
 const {data,service}=fixture();const s=await service('a',{action:'connect',account,token});
 assert.equal(s.enabled,true);assert.equal(s.remaining,29);assert.equal(s.model,MODEL);
 assert.equal(JSON.stringify(s).includes(token),false);assert.equal(JSON.stringify(data.get('a')).includes(token),false);
 assert.equal((await service('b',{action:'status'})).enabled,false);
 await assert.rejects(service('b',{action:'query',prompt:'hi',summary:''}),{code:'disabled'});
 assert.equal((await service('a',{action:'query',prompt:'hi',summary:''})).text,'Ответ');
 assert.equal((await service('a',{action:'disconnect'})).configured,false);
 assert.equal(data.get('a').encrypted,undefined);
});
test('failed probe does not enable provider; attempt limit persists through disconnect',async()=>{
 const {service}=fixture(async()=>{throw Object.assign(Error('upstream'),{code:'quota'});});
 for(let i=0;i<DAILY_LIMIT;i++)await assert.rejects(service('a',{action:'connect',account,token}),{code:'quota'});
 await service('a',{action:'disconnect'});
 await assert.rejects(service('a',{action:'connect',account,token}),{code:'daily-limit'});
});
test('quota resets on UTC day; invalid and long input rejected before network',async()=>{
 const {service,nextDay}=fixture();await assert.rejects(service('a',{action:'connect',account:'../',token}),{code:'bad-request'});
 await service('a',{action:'connect',account,token});
 await assert.rejects(service('a',{action:'query',prompt:'x'.repeat(6001),summary:''}),{code:'bad-request'});
 nextDay();assert.equal((await service('a',{action:'status'})).remaining,DAILY_LIMIT);
});
test('transport uses fixed Cloudflare origin, bounded tokens and verifies text completion',async()=>{
 const result=await requestCloudflare(account,token,[{role:'user',content:'hello'}],false,async(url,o)=>{
  assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/v1/chat/completions');
  assert.equal(o.headers.Authorization,'Bearer '+token);assert.equal(o.redirect,'error');
  const b=JSON.parse(o.body);assert.equal(b.model,MODEL);assert.equal(b.max_tokens,1200);assert.equal(b.stream,false);
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:'Ответ'}}]})};
 });assert.equal(result,'Ответ');
 await assert.rejects(requestCloudflare(account,token,[],false,async()=>({ok:true,json:async()=>({choices:[{finish_reason:'length',message:{content:'Partial'}}]})})),{code:'model-error'});
 await assert.rejects(requestCloudflare(account,token,[],false,async()=>({ok:false,status:429})),{code:'quota'});
});
test('HTTP handler requires verified identity and does not trust body uid',async()=>{
 const {createCloudflareAiHandler}=await import('../../api/cloudflare-ai.js');let call;
 const handler=createCloudflareAiHandler(()=>({verifyToken:async token=>{if(token!=='valid')throw Error();return {uid:'owner'};},service:async(uid,body)=>{call={uid,body};return {enabled:false};}}));
 async function invoke(headers,body){const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(c){this.code=c;return this;},json(v){this.body=v;return this;},end(){return this;}};await handler({method:'POST',headers,body},res);return res;}
 assert.equal((await invoke({},{})).code,401);assert.equal(call,undefined);
 const result=await invoke({authorization:'Bearer valid'},{action:'status',uid:'victim'});assert.equal(result.code,200);assert.equal(call.uid,'owner');
 assert.equal(result.headers['Cache-Control'],'no-store');
});
