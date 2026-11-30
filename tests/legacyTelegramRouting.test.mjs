import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const routes=['telegram-sync','tg-sync','webhook','telegram'];
const config=JSON.parse(read('vercel.json'));

test('legacy aliases share a single closed Vercel function before the SPA fallback',()=>{
 const fallback=config.rewrites.findIndex(r=>r.destination==='/index.html');
 assert.ok(fallback>=0);
 for(const route of routes.filter(r=>r!=='telegram')){
  assert.equal(existsSync(new URL('../api/'+route+'.js',import.meta.url)),false,route+' must not allocate a separate function');
  const matching=config.rewrites.filter(r=>r.source==='/api/'+route);
  assert.deepEqual(matching,[{source:'/api/'+route,destination:'/api/telegram'}]);
  assert.ok(config.rewrites.indexOf(matching[0])<fallback);
 }
 assert.equal(config.rewrites.some(r=>r.source==='/api/telegram'),false);
});
test('API entry points remain within the Vercel Hobby function limit',()=>{
 const entries=readdirSync(new URL('../api/',import.meta.url),{recursive:true}).filter(p=>/\.(?:[cm]?[jt]s|py|go|rb)$/.test(p));
 assert.ok(entries.length<=12,'Hobby allows 12 functions; found '+entries.length);
 for(const path of ['telegram.js','telegram-inbound.js','telegram-webhook.js','curator-webhook.js','calendar-telegram-sync.js','queue/calendar-telegram-run.js','budget-policy.js'])assert.ok(entries.includes(path),'Missing active endpoint '+path);
});
test('canonical disabled handler returns 410 without accessing external services',async()=>{
 assert.match(read('api/telegram.js'),/^\s*export\s+\{\s*default\s*\}\s+from\s+['"]\.\.\/lib\/legacyTelegramDisabled\.js['"];?\s*$/m);
 assert.doesNotMatch(read('lib/legacyTelegramDisabled.js'),/\b(import|fetch|redis|require)\b/i);
 const {default:handler}=await import('../api/telegram.js');
 for(const route of routes)for(const method of ['GET','POST','OPTIONS','PUT','DELETE']){
  const headers={};let status,body;
  const res={setHeader:(k,v)=>{headers[k]=v;},status:n=>{status=n;return res;},json:value=>{body=value;return res;}};
  await handler({method,url:'/api/'+route,query:{chatId:'test-only'},body:{action:'test-only',ackIds:['test-only']}},res);
  assert.equal(status,410);
  assert.equal(headers['Cache-Control'],'no-store');
  assert.deepEqual(body,{ok:false,code:'LEGACY_TELEGRAM_DISABLED'});
 }
});
