import test from 'node:test';
import assert from 'node:assert/strict';
import {requestTelegramPairing} from '../utils/telegramInboundClient.ts';
const code='a'.repeat(32), expiresAt=Date.now()+600000;
const ok=data=>new Response(JSON.stringify(data),{status:200});
const request=(method,reply,options={})=>requestTelegramPairing({method,familyId:'f1',getToken:async()=> 'id-token',isCurrent:()=>true,fetcher:async()=>reply,...options});
test('authenticated status, issuance and revocation send only necessary fields',async()=>{
 const calls=[];const fetcher=async(url,init)=>{calls.push([url,init]);return ok(init.method==='GET'?{state:'unlinked',commandsEnabled:false}:init.method==='POST'?{code,expiresAt,botUsername:'Budget_test_bot'}:{ok:true});};
 assert.deepEqual(await request('GET',null,{fetcher}),{state:'unlinked',commandsEnabled:false});
 assert.deepEqual(await request('POST',null,{fetcher}),{code,expiresAt,botUsername:'Budget_test_bot'});
 assert.deepEqual(await request('DELETE',null,{fetcher}),{ok:true});
 for(const [url,init] of calls){assert.equal(url,'/api/telegram-inbound');assert.equal(init.headers.Authorization,'Bearer id-token');assert.equal(init.cache,'no-store');}
 assert.equal(calls[0][1].body,undefined);assert.deepEqual(JSON.parse(calls[1][1].body),{familyId:'f1'});assert.equal(calls[2][1].body,undefined);
});
test('scope switch or abort prevents stale requests and results',async()=>{
 let current=true,called=false;await assert.rejects(request('GET',null,{getToken:async()=>{current=false;return 'id-token';},isCurrent:()=>current,fetcher:async()=>{called=true;return ok({state:'linked'});}}),{name:'AbortError'});assert.equal(called,false);
 current=true;await assert.rejects(request('GET',null,{isCurrent:()=>current,fetcher:async()=>{current=false;return ok({state:'linked'});}}),{name:'AbortError'});
 const controller=new AbortController();controller.abort();await assert.rejects(request('GET',null,{signal:controller.signal}),{name:'AbortError'});
});
test('reject malformed codes, bot names, stale expiration and fake success',async()=>{
 for(const reply of [{code,expiresAt},{code,expiresAt,botUsername:'evil.com'},{code:'bad',expiresAt,botUsername:'Budget_test_bot'},{code,expiresAt:0,botUsername:'Budget_test_bot'}])await assert.rejects(request('POST',ok(reply)),/ответ сервера/);
 await assert.rejects(request('GET',ok({state:'unknown'})),/ответ сервера/);await assert.rejects(request('DELETE',ok({ok:false})),/ответ сервера/);
});
test('HTTP failures do not expose server text or imply successful pairing',async()=>{
 await assert.rejects(request('GET',new Response('private secret',{status:503})),/недоступна/);
 await assert.rejects(request('POST',new Response('private secret',{status:403})),/Не удалось/);
 await assert.rejects(request('GET',new Response('private secret',{status:401})),/Войдите/);
});

test('status distinguishes enabled, disabled and unknown command availability',async()=>{for(const commandsEnabled of [true,false])assert.deepEqual(await request('GET',ok({state:'linked',commandsEnabled})),{state:'linked',commandsEnabled});for(const data of [{state:'linked'},{state:'linked',commandsEnabled:'true'}])await assert.rejects(request('GET',ok(data)),/ответ сервера/);});
