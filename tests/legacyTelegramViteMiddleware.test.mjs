import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { legacyTelegramMiddleware } from '../lib/legacyTelegramViteMiddleware.js';

test('local middleware closes all legacy aliases and does not intercept active routes', async () => {
 const server=createServer((req,res)=>legacyTelegramMiddleware(req,res,()=>{
  res.statusCode=404;res.end('next');
 }));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try {
  const base='http://127.0.0.1:'+server.address().port;
  for(const path of ['/api/telegram','/api/telegram-sync','/api/tg-sync','/api/webhook']){
   for(const method of ['GET','POST','OPTIONS','PUT','DELETE']){
    const response=await fetch(base+path+'?chatId=fixture',{method});
    assert.equal(response.status,410);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.deepEqual(await response.json(),{ok:false,code:'LEGACY_TELEGRAM_DISABLED'});
   }
  }
  for(const path of ['/api/telegram/botfixture/sendMessage','/api/telegram-inbound','/api/telegram-webhook','/api/calendar-telegram-sync','/api/curator-webhook','/api/tg-sync-other','/']){
   const response=await fetch(base+path);
   assert.equal(response.status,404);assert.equal(await response.text(),'next');
  }
 } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
