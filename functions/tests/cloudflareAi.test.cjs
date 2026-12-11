const test=require('node:test');
const assert=require('node:assert/strict');
const {MODEL,MIN_INTERVAL_MS,REQUEST_LEASE_MS,createCloudflareAiService,requestCloudflare}=require('../cloudflareAiService.cjs');
const account='a'.repeat(32),token='x'.repeat(40);
function fixture(request=async(_a,_t,messages,probe)=>probe?'OK':'Ответ'){
 const data=new Map(),secret=Buffer.alloc(32,7);
 const store={read:async uid=>data.get(uid),change:async(uid,fn)=>{const s=fn(data.get(uid));data.set(uid,s);return s;}};
 let now=Date.parse('2026-12-11T00:00:00Z');
 return {data,service:createCloudflareAiService({store,secret,request,now:()=>now}),advance:(ms=MIN_INTERVAL_MS)=>now+=ms};
}
test('connection proves inference, stores encrypted token, isolates users, never exposes credentials',async()=>{
 const {data,service,advance}=fixture();const s=await service('a',{action:'connect',account,token});
 assert.equal(s.enabled,true);assert.equal('remaining' in s,false);assert.equal(s.model,MODEL);
 assert.equal(JSON.stringify(s).includes(token),false);assert.equal(JSON.stringify(data.get('a')).includes(token),false);
 assert.equal((await service('b',{action:'status'})).enabled,false);
 await assert.rejects(service('b',{action:'query',prompt:'hi',summary:''}),{code:'disabled'});
 advance();assert.equal((await service('a',{action:'query',prompt:'hi',summary:''})).text,'Ответ');
 assert.equal((await service('a',{action:'disconnect'})).configured,false);
 assert.equal(data.get('a').encrypted,undefined);
});
test('over 30 requests succeed on the same UTC day; no synthetic daily quota',async()=>{
 const {service,advance,data}=fixture();
 await service('a',{action:'connect',account,token});
 for(let i=0;i<100;i++){advance();assert.equal((await service('a',{action:'query',prompt:'hi',summary:''})).text,'Ответ');}
 assert.equal('count' in data.get('a'),false);
});
test('failed probe releases lease but preserves cooldown and never enables provider',async()=>{
 const {service,advance}=fixture(async()=>{throw Object.assign(Error('upstream'),{code:'quota'});});
 await assert.rejects(service('a',{action:'connect',account,token}),{code:'quota'});
 assert.equal((await service('a',{action:'status'})).enabled,false);
 await service('a',{action:'disconnect'});
 await assert.rejects(service('a',{action:'connect',account,token}),{code:'rate-limit'});
 advance();await assert.rejects(service('a',{action:'connect',account,token}),{code:'quota'});
});
test('invalid input rejected; concurrent calls blocked across cooldown and expired leases recover',async()=>{
 let release;
 const {service,advance,data}=fixture(async(_a,_t,_m,probe)=>probe?'OK':new Promise(r=>{release=r;}));
 await assert.rejects(service('a',{action:'connect',account:'../',token}),{code:'bad-request'});
 await service('a',{action:'connect',account,token});
 await assert.rejects(service('a',{action:'query',prompt:'x'.repeat(6001),summary:''}),{code:'bad-request'});
 await assert.rejects(service('a',{action:'query',prompt:'hi',summary:''}),{code:'rate-limit'});
 advance();
 const first=service('a',{action:'query',prompt:'hi',summary:''});
 while(!release)await new Promise(r=>setImmediate(r));
 advance();
 await assert.rejects(service('a',{action:'query',prompt:'again',summary:''}),{code:'request-in-progress'});
 await assert.rejects(service('a',{action:'disconnect'}),{code:'rate-limit'});
 release('Ответ');assert.equal((await first).text,'Ответ');
 data.set('a',{...data.get('a'),leaseId:'crashed',leaseUntil:data.get('a').lastRequestAt+REQUEST_LEASE_MS});
 advance(REQUEST_LEASE_MS);
 assert.equal((await service('a',{action:'test'})).enabled,true);
});
test('transport uses fixed Cloudflare origin, bounded tokens and verifies text completion',async()=>{
 const result=await requestCloudflare(account,token,[{role:'user',content:'hello'}],false,async(url,o)=>{
  assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/v1/chat/completions');
  assert.equal(o.headers.Authorization,'Bearer '+token);assert.equal(o.redirect,'error');
  const b=JSON.parse(o.body);assert.equal(b.model,MODEL);assert.equal(b.max_tokens,4096);assert.equal(b.stream,false);
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:'Ответ'}}]})};
 });assert.equal(result,'Ответ');
 await assert.rejects(requestCloudflare(account,token,[],false,async()=>({ok:true,json:async()=>({choices:[{finish_reason:'length',message:{content:'Partial'}}]})})),{code:'truncated'});
 await assert.rejects(requestCloudflare(account,token,[],false,async()=>({ok:false,status:429,json:async()=>({errors:[{code:3036}]})})),{code:'quota'});
 await assert.rejects(requestCloudflare(account,token,[],false,async()=>({ok:false,status:429,json:async()=>({errors:[{code:3040}]})})),{code:'upstream-rate-limit'});
});
test('HTTP handler requires verified identity and does not trust body uid',async()=>{
 const {createCloudflareAiHandler}=await import('../../api/cloudflare-ai.js');let call;
 const handler=createCloudflareAiHandler(()=>({verifyToken:async token=>{if(token!=='valid')throw Error();return {uid:'owner'};},service:async(uid,body)=>{call={uid,body};return {enabled:false};}}));
 async function invoke(headers,body){const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(c){this.code=c;return this;},json(v){this.body=v;return this;},end(){return this;}};await handler({method:'POST',headers,body},res);return res;}
 assert.equal((await invoke({},{})).code,401);assert.equal(call,undefined);
 const result=await invoke({authorization:'Bearer valid'},{action:'status',uid:'victim'});assert.equal(result.code,200);assert.equal(call.uid,'owner');
 assert.equal(result.headers['Cache-Control'],'no-store');
});

test('failed generation releases the active lease and next request works after cooldown',async()=>{
 let calls=0;
 const {service,advance,data}=fixture(async(_a,_t,_m,probe)=>{if(probe)return 'OK';if(++calls===1)throw Object.assign(Error('truncated'),{code:'truncated'});return 'Ответ';});
 await service('a',{action:'connect',account,token});advance();
 await assert.rejects(service('a',{action:'query',prompt:'hello',summary:''}),{code:'truncated'});
 assert.equal(data.get('a').leaseId,undefined);advance();
 assert.equal((await service('a',{action:'query',prompt:'next',summary:''})).text,'Ответ');
});
