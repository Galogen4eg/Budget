import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const routes=['telegram-sync','tg-sync','webhook','telegram'];
for(const route of routes){
 test('legacy '+route+' is closed without access to external services',async()=>{
  // Refuse to execute a legacy handler with live Redis/Telegram dependencies.
  const source=read('api/'+route+'.js');
  assert.match(source,/^\s*export\s+\{\s*default\s*\}\s+from\s+['"]\.\.\/lib\/legacyTelegramDisabled\.js['"];?\s*$/m);
  const guard=read('lib/legacyTelegramDisabled.js');
  assert.doesNotMatch(guard,/\b(import|fetch|redis|require)\b/i);
  const {default:handler}=await import('../api/'+route+'.js');
  for(const method of ['GET','POST','OPTIONS','PUT','DELETE']){
   const headers={};let status,body;
   const res={setHeader:(k,v)=>{headers[k]=v;},status:n=>{status=n;return res;},json:value=>{body=value;return res;}};
   await handler({method,query:{chatId:'test-only'},body:{action:'test-only',ackIds:['test-only']}},res);
   assert.equal(status,410);
   assert.equal(headers['Cache-Control'],'no-store');
   assert.deepEqual(body,{ok:false,code:'LEGACY_TELEGRAM_DISABLED'});
  }
 });
}
test('application does not mount legacy incoming Telegram paths and explains the pause',()=>{
 const app=read('App.tsx'),settings=read('components/SettingsModal.tsx');
 assert.doesNotMatch(app,/useTelegramSync|telegramBotListener/);
 assert.doesNotMatch(settings,/startTelegramBotListener|handleToggleBot|Запустить слушатель/);
 const inbound=read('components/TelegramInboundSettings.tsx');
 assert.match(inbound,/Входящие команды временно отключены/);
 assert.match(inbound,/Доступность команд не проверена/);
 assert.match(settings,/Исходящие уведомления и фоновые напоминания не отключаются/);
});
