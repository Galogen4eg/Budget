import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('application does not mount legacy incoming Telegram paths and explains the pause',()=>{
 const app=read('App.tsx'),settings=read('components/SettingsModal.tsx');
 assert.doesNotMatch(app,/useTelegramSync|telegramBotListener/);
 assert.doesNotMatch(settings,/startTelegramBotListener|handleToggleBot|Запустить слушатель/);
 const inbound=read('components/TelegramInboundSettings.tsx');
 assert.match(inbound,/Входящие команды временно отключены/);
 assert.match(inbound,/Доступность команд не проверена/);
 assert.match(settings,/Исходящие уведомления и фоновые напоминания не отключаются/);
});
