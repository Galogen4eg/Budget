import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright';

const host = '127.0.0.1', port = 4426, origin = `http://${host}:${port}`;
const artifacts = 'artifacts/budget-browser/money-notifications';
const roles = (p, name) => p.getByRole('button', { name, exact: true });
const title = 'QA запись в календаре', date = '2026-12-02', eventId = 'qa-target';
const server = await preview({ build: {outDir:'dist-money'}, preview:{host,port,strictPort:true} });
let browser;

try {
  await mkdir(artifacts, {recursive:true});
  browser = await chromium.launch();
  const cases = [[390,844,'light','event'],[390,844,'light','missing'],[1440,900,'dark','event'],[1440,900,'dark','missing'],[390,844,'dark','hidden']];
  for (const [width,height,theme,mode] of cases) {
    const label = `${width}-${theme}-${mode}`;
    const page = await browser.newPage({viewport:{width,height},hasTouch:width<768,isMobile:width<768,colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
      });
      // Keep stock authentication/persistence code. Only seed demo storage and emulate an installed PWA.
      await page.addInitScript(({theme,mode,title,date,eventId}) => {
        const original = window.matchMedia.bind(window);
        window.matchMedia = query => {
          const result = original(query);
          return query === '(display-mode: standalone)' ?
            new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}) : result;
        };
        const target = {id:eventId,title,date,time:'12:00',duration:1,kind:'event',memberIds:[],description:'Тест перехода из уведомления',reminders:[]};
        const events = [{...target,id:'qa-decoy',title:'Другой план',date:'2026-12-03'},...(mode === 'missing' ? [] : [target])];
        localStorage.setItem('local_events', JSON.stringify(events));
        localStorage.setItem('local_settings', JSON.stringify({theme,...(mode === 'hidden' ? {enabledTabs:['overview','shopping']} : {})}));
        localStorage.setItem('theme', theme);
        localStorage.setItem('terra:notifications:v1:demo', JSON.stringify({
          notifications:[{id:'calendar_qa_navigation',title:'Напоминание о событии',message:'Открыть проверочный план',date:new Date().toISOString(),type:'info',isRead:false,target:{kind:'plan-event',eventId,date}}],
          dismissedIds:[],reminders:[]
        }));
      }, {theme,mode,title,date,eventId});
      await page.goto(origin+'/?money=1', {waitUntil:'domcontentloaded'});
      await page.getByRole('button',{name:/Локальный демо-режим/}).click();
      const money = page.locator('[data-money-pilot]:visible');
      await money.waitFor();
      await roles(money,'Действия и настройки Money').click();
      await roles(money.getByLabel('Дополнительные действия',{exact:true}),'Уведомления').click();
      const notifications = page.getByTestId('terra-notifications-dialog');
      await notifications.waitFor();
      assert.equal(await notifications.getAttribute('data-money-theme'),theme);
      const edit = page.getByRole('dialog',{name:'Редактировать план',exact:true});
      const before = await page.evaluate(() => [localStorage.getItem('local_transactions'),localStorage.getItem('local_events')]);
      await roles(notifications,'Открыть событие').click();
      if(mode === 'event'){
        await notifications.waitFor({state:'hidden'});
        await page.locator('[data-money-workspace-shell="plans"]:visible').waitFor();
        await edit.waitFor();
        const field = edit.locator('#event-title-input');
        assert.equal(await field.inputValue(),title);
        assert.equal(await edit.getByLabel('Дата события',{exact:true}).inputValue(),date);
        assert.ok(await field.isEditable());
        await field.focus();
        assert.ok(await field.evaluate(e=>document.activeElement===e));
        await page.screenshot({path:`${artifacts}/${label}.png`,animations:'disabled'});
        await page.keyboard.press('Escape');
        await edit.waitFor({state:'hidden'});
      }else{
        const warning=mode==='missing'?'Событие больше недоступно':'Раздел «Планы» недоступен';
        await page.getByText(warning,{exact:true}).waitFor();
        assert.ok(await notifications.isVisible());
        assert.equal(await edit.count(),0);
        await page.screenshot({path:`${artifacts}/${label}.png`,animations:'disabled'});
      }
      assert.deepEqual(await page.evaluate(() => [localStorage.getItem('local_transactions'),localStorage.getItem('local_events')]),before);
      assert.deepEqual(errors,[]);
      console.log('PASS Money notification navigation',label);
    } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  await new Promise(resolve=>server.httpServer.close(resolve));
}
