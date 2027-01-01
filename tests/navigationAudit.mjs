import {clickIslandRoute,openIslandManual,waitForSolisEntry} from './islandNavigation.mjs';
import {meetsTouchTarget,TOUCH_TARGET_MEASURED_MIN_PX} from './touchTargetGeometry.mjs';
import {NAVIGATION_SECTIONS,navigationAuditSection} from '../scripts/navigationImpact.mjs';
/** Shared UI scenarios. Caller owns browser, data and network isolation. */
import {mkdir} from 'node:fs/promises';
export async function runNavigationAudit(page,{includeInventoryDetails=false,inventoryOnly=false,captureScreens=false,sections:requestedSections=NAVIGATION_SECTIONS,extraViewports=[[320,568],[768,1024],[1280,800],[1920,1080]]}={}){
page.setDefaultTimeout(10000);
const failures=[],counts=[],executed=[];
const selected=new Set(requestedSections);
if(!selected.size||requestedSections.some(s=>!NAVIGATION_SECTIONS.includes(s)))throw Error('Invalid navigation audit selection');
const first=loc=>loc.filter({visible:true}).first();
const button=(scope,name,exact=true)=>first(scope.getByRole('button',{name,exact}));
const panel=id=>page.locator('[data-tab-panel="'+id+'"]');
async function clearSharedSearch(input,label){
 const field=input.locator('..'),clear=field.getByRole('button',{name:label,exact:true});
 await clear.waitFor({state:'visible'});
 let bounds=await input.boundingBox(),action=await clear.boundingBox();
 const fits=()=>meetsTouchTarget(bounds)&&meetsTouchTarget(action)&&Math.abs(bounds.y+bounds.height/2-action.y-action.height/2)<=1&&action.x+action.width<=bounds.x+bounds.width+1;
 for(let frame=0;frame<40&&!fits();frame++){await new Promise(r=>setTimeout(r,25));bounds=await input.boundingBox();action=await clear.boundingBox();}
 if(!fits())throw Error('Shared search geometry: '+label+' '+JSON.stringify({bounds,action}));
 await clear.click();
 if(await input.inputValue()!=='')throw Error('Shared search was not cleared: '+label);
 if(!await input.evaluate(el=>document.activeElement===el))throw Error('Shared search did not restore focus: '+label);
}

let label='desktop-1440';
let action='';
const mobile=()=>label.startsWith('mobile');
const settingsButton=()=>button(page.locator('[data-solis-header]'),'Настройки');
const readyControl={overview:()=>first(panel('overview').getByRole('group',{name:/Период динамики расходов/})),budget:()=>page.getByTestId('warm-island-add'),plans:()=>first(panel('plans').getByTestId('plans-scroll-container')),shopping:()=>button(panel('shopping'),/Быстрые списки/,false),chat:()=>mobile()?button(panel('chat'),'К спискам чатов'):panel('chat').getByRole('heading',{name:'Семейные беседы',exact:true}),services:()=>panel('services').locator('[data-testid="services-scroll-container"]')};
async function openSettings(){action='open settings';await (mobile()?settingsButton():button(page,'Настройки')).click();const d=page.getByRole('dialog',{name:'Настройки',exact:true});await d.waitFor({state:'visible'});return d;}
const nav=async(id,name)=>{
 await clickIslandRoute(page,name);
 await panel(id).waitFor({state:'visible'});
 await readyControl[id]().waitFor({state:'visible',timeout:30000});
 if(await page.locator('[data-warm-island]').getAttribute('data-current-route')!==id)throw new Error('Navigation selected state missing');
};
const run=async(id,fn)=>{
 const section=navigationAuditSection(id);
 if(section!=='global'&&!selected.has(section))return;
 executed.push({viewport:label,id,section});
 action='enter scenario';
 try{await fn();console.log('PASS '+label+' '+id);}
 catch(error){failures.push(label+' '+id);console.error('FAIL '+label+' '+id+' at '+action+' ('+(error?.name==='TimeoutError'?'timeout':'assertion/action')+')');if(includeInventoryDetails)console.error('EMULATOR UI DETAILS '+String(error?.message??error).slice(0,1200));}
};
async function ready(){
 await page.waitForFunction(()=>window.__budgetAlfaSyncProtocol===2,null,{timeout:45000});
 await page.locator('[data-terra-tabbar] [data-solis-hub-button=overview]').waitFor({state:'visible'});
}
async function reload(){
 await page.reload({waitUntil:'domcontentloaded'});
 await ready();
}
async function inventory(id){
 await waitForSolisEntry(page);
 const result=await panel(id).evaluate(el=>{
  const visible=e=>!!(e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
  const all=[...el.querySelectorAll('button,a[href],input,select,textarea,[role=button],[role=switch]')].filter(visible);
  return {controls:all.length,disabled:all.filter(e=>e.disabled||e.getAttribute('aria-disabled')==='true').length,unnamed:all.filter(e=>!(e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.getAttribute('title')||e.getAttribute('placeholder')||e.textContent?.trim()||e.labels?.length)).length};
 });
 if(!result.controls)throw new Error('Mounted panel contains no visible controls');
 counts.push({viewport:label,section:id,...result});
 const geometry=await page.evaluate(section=>{const shell=document.querySelector('[data-terra-shell]'),tab=document.querySelector('[data-terra-tabbar]'),p=document.querySelector('[data-tab-panel="'+section+'"]');if(!shell||!p)return null;const shown=el=>!!el?.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';return {overflow:shell.scrollWidth>shell.clientWidth+1,globalHeaderCount:[...document.querySelectorAll('[data-solis-header]')].filter(shown).length,headerCount:[...p.querySelectorAll('[data-terra-mobile-header]')].filter(shown).length,mobile:innerWidth<768,overlap:shown(tab)&&p.getBoundingClientRect().bottom>tab.getBoundingClientRect().top+2};},id);
 if(geometry){if(geometry.overflow)throw new Error('Shell horizontal overflow');if(geometry.overlap)throw new Error('Tabbar overlaps content');if(geometry.globalHeaderCount!==1)throw new Error('Expected one global SOLIS header');if(geometry.mobile&&geometry.headerCount!==({overview:0,budget:1,plans:1,shopping:1,chat:1,services:0}[id]))throw new Error('Unexpected local mobile header count '+geometry.headerCount);}
 if(['shopping','budget','plans','chat','services'].includes(id)){
  const ux=await panel(id).evaluate((el,{section,min})=>{
   const mobile=innerWidth<768,rect=x=>x?.getBoundingClientRect();
   const find=key=>[...el.querySelectorAll('[data-testid="'+key+'"]')].find(x=>x.getClientRects().length);
   if(section==='budget'){const suffix=mobile?'mobile':'desktop';const h=find('budget-history-'+suffix),c=find('budget-calendar-'+suffix);return {ok:!!h&&!!c&&Boolean(h.compareDocumentPosition(c)&Node.DOCUMENT_POSITION_FOLLOWING),detail:'history before calendar'};}
   if(section==='shopping'){const library=find('shopping-library'),tools=library?.querySelector('.terra-shopping-tools');const buttons=[...(tools?.children??[])];const input=[...el.querySelectorAll('[aria-label="Быстрое добавление товаров"]')].find(x=>x.getClientRects().length);const search=[...el.querySelectorAll('[aria-label="Поиск по товарам в семейном списке"]')].find(x=>x.getClientRects().length);const sameRow=buttons.length===3&&buttons.every(x=>Math.abs(rect(x).top-rect(buttons[0]).top)<2&&rect(x).height>=min&&rect(x).width>=min);return {ok:sameRow&&(!mobile||!!input&&!!search&&rect(input).top<rect(search).top),detail:'compact tools and quick input before search'};}
   if(section==='services'){const grid=el.querySelector('[data-purpose=service-cards-grid]'),rows=[...el.querySelectorAll('button[data-service-id]')],boxes=rows.map(rect),outer=rect(grid),stacked=innerWidth<760,gap=stacked?10:16;return {ok:!!grid&&rows.length===3&&['debts','wallet','receipts'].every(id=>rows.filter(r=>r.dataset.serviceId===id).length===1)&&boxes.every((r,i)=>r.width>=min&&r.height>=min&&r.left>=outer.left-1&&r.right<=outer.right+1&&Math.abs(r.width-boxes[0].width)<=2&&(stacked?Math.abs(r.left-boxes[0].left)<=2:Math.abs(r.top-boxes[0].top)<=2))&&boxes.slice(1).every((r,i)=>Math.abs((stacked?r.top-boxes[i].bottom:r.left-boxes[i].right)-gap)<=2),detail:'three actual service cards in aligned responsive reference rails'};}
   if(section==='chat'){const input=el.querySelector('[aria-label="Сообщение семье"]'),send=el.querySelector('[aria-label="Отправить сообщение"]');return {ok:!!input&&!!send&&rect(send).width>=min&&rect(send).height>=min&&rect(input).width>0,detail:'chat composer geometry'};}
   const toolbar=find('plans-period-toolbar');
   const mode=toolbar?.querySelector('select[aria-label="Вид календаря"]');
   const member=toolbar?.querySelector('select[aria-label="Участник планов"]');
   const controls=[mode,member];
   const options=mode?Array.from(mode.options,o=>o.value):[];
   const sizes=controls.every(x=>x&&x.getClientRects().length&&rect(x).height>=min&&rect(x).width>=min);
   const fit=toolbar&&toolbar.scrollWidth<=toolbar.clientWidth+1&&controls.every(x=>x&&rect(x).left>=rect(toolbar).left-1&&rect(x).right<=rect(toolbar).right+1);
   const row=mode&&member&&Math.abs(rect(mode).top-rect(member).top)<2&&rect(mode).right<=rect(member).left+1;
   return {ok:!!(sizes&&fit&&row&&['month','week','day','list'].every(v=>options.includes(v))),detail:'compact calendar selectors on one row within toolbar'};
  },{section:id,min:TOUCH_TARGET_MEASURED_MIN_PX});
  if(!ux.ok)throw new Error('UX composition: '+ux.detail);
 }
 if(id==='overview'&&includeInventoryDetails){
  const result=await panel(id).evaluate(el=>{
   const mobile=innerWidth<768;
   const chart=el.querySelector('[data-testid="overview-chart-'+(mobile?'mobile':'desktop')+'"]');
   const metrics=el.querySelector('[data-testid="overview-metrics-desktop"]');
   const balance=mobile?el.querySelector('[data-testid="overview-balance-mobile"]'):metrics;
   if(!chart||!balance)return null;
   const hero=balance.querySelector('.solis-hero'),period=el.querySelector(mobile?'.solis-mobile-trend':'.solis-period');
   const glass=(e,shadow=true)=>{if(!e||!e.getClientRects().length)return false;const s=getComputedStyle(e);return (s.backgroundImage!=='none'||s.backgroundColor!=='rgba(0, 0, 0, 0)')&&parseFloat(s.borderRadius)>=14&&parseFloat(s.borderTopWidth)>=1&&s.borderTopColor!=='rgba(0, 0, 0, 0)'&&(shadow?s.boxShadow!=='none':s.boxShadow==='none')&&s.backdropFilter.includes('blur(')&&e.scrollWidth<=e.clientWidth+2;};
   // The formerly flat Warm anchor is now actual reference glass. Keep the
   // money/real chart contract and explicitly verify all three actual surfaces.
   const amount=balance.querySelector('[data-warm-money-value]');
   const financialSurface=balance.hasAttribute('data-overview-financial-summary')&&Boolean(amount?.getClientRects().length&&amount.textContent?.trim())&&glass(hero)&&glass(period)&&glass(chart,false);
   return {financialSurface,chartFits:chart.scrollWidth<=chart.clientWidth+1,chartWidth:chart.clientWidth,metricsFit:mobile||Array.from(metrics.children).every(e=>e.scrollWidth<=e.clientWidth+1)};
  });
  if(!result||!result.financialSurface||!result.chartFits||result.chartWidth<220||!result.metricsFit)throw new Error('Overview visual contract: '+JSON.stringify(result));
 }
 if(includeInventoryDetails){
  const controls=await panel(id).evaluate(el=>[...el.querySelectorAll('button,a[href],input,select,textarea,[role=button],[role=switch],[role=tab],[role=checkbox]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>({tag:e.tagName.toLowerCase(),role:e.getAttribute('role'),name:(e.getAttribute('aria-label')||e.getAttribute('title')||e.getAttribute('placeholder')||e.textContent?.trim()||'').replace(/\s+/g,' ').slice(0,120),disabled:!!(e.disabled||e.getAttribute('aria-disabled')==='true'),pressed:e.getAttribute('aria-pressed'),expanded:e.getAttribute('aria-expanded')})));
  console.log('CONTROL INVENTORY '+label+' '+id+' '+JSON.stringify(controls));
 }
 if(captureScreens){
  await page.evaluate(async()=>{await document.fonts.ready;});
  const theme=await page.evaluate(()=>document.documentElement.classList.contains('dark')?'dark':'light');
  await mkdir('artifacts/terra-v2-pilot/workspaces',{recursive:true});
  await page.screenshot({path:'artifacts/terra-v2-pilot/workspaces/'+theme+'-'+label+'-'+id+'.png',animations:'disabled'});
 }
 console.log('INVENTORY '+label+' '+id+' '+JSON.stringify(result));
}
const sections=[['overview','Фокус'],['budget','Бюджет'],['plans','Планы'],['shopping','Покупки'],['chat','Чат'],['services','Сервисы']];
const settings=['Счета и остатки','Параметры бюджета','Накопительные цели','Категории и правила','Мой профиль','Семья','Внешний вид','Персонализация','Интеграции','Управление данными','Диагностика и установка'];
const expectVisible=loc=>loc.waitFor({state:'visible'});
async function verifyTelegramSettings(content){
 // UI-only deterministic API fixture. All other API calls remain blocked by the caller.
 const box=content.getByTestId('telegram-inbound-settings');
 await expectVisible(box);
 let state='unlinked',commandsEnabled=false,unavailable=true,calls=0;
 const code='a'.repeat(32);
 // Use the browser's fixture date. Host time can overflow Chromium's 32-bit timer.
 const expiresAt=await page.evaluate(()=>Date.now()+600000);
 const endpoint='**/api/telegram-inbound';
 const fixture=async route=>{
  const req=route.request();calls++;
  if(!/^Bearer \S+$/.test(req.headers().authorization??''))return route.fulfill({status:401,contentType:'application/json',body:'{}'});
  if(unavailable)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,code:'UNAVAILABLE'})});
  let body;
  if(req.method()==='GET')body={state,commandsEnabled};
  else if(req.method()==='POST'){state='pending';body={code,expiresAt,botUsername:'Budget_test_bot'};}
  else if(req.method()==='DELETE'){state='unlinked';body={ok:true};}
  else return route.fulfill({status:405,body:'{}'});
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
 };
 await page.route(endpoint,fixture);
 try{
  action='Telegram status and pairing UI';
  await expectVisible(box.getByText('Доступность команд не проверена.',{exact:true}));
  await button(box,'Проверить привязку').click();
  await expectVisible(box.getByText('Привязка Telegram сейчас недоступна.',{exact:true}));
  if(await button(box,'Получить код').count())throw new Error('Unavailable service offered pairing');
  await expectVisible(box.getByText('Доступность команд не проверена.',{exact:true}));
  unavailable=false;
  await button(box,'Проверить привязку').click();
  await expectVisible(box.getByText('Не привязан',{exact:true}));
  await expectVisible(box.getByText('Входящие команды временно отключены.',{exact:true}));
  await button(box,'Получить код').click();
  await expectVisible(box.getByText('/link '+code,{exact:true}));
  await expectVisible(box.getByRole('link',{name:'@Budget_test_bot'}));
  if(await box.getByRole('link',{name:'@Budget_test_bot'}).getAttribute('href')!=='https://t.me/Budget_test_bot')throw new Error('Wrong pairing bot');
  if(!await box.evaluate((el,min)=>el.scrollWidth<=el.clientWidth+2&&[...el.querySelectorAll('button')].filter(e=>e.getClientRects().length).every(e=>{const r=e.getBoundingClientRect();return r.width>=min&&r.height>=min;}),TOUCH_TARGET_MEASURED_MIN_PX))throw new Error('Telegram pairing layout or target size');
  const capture=async state=>{if(captureScreens){await box.scrollIntoViewIfNeeded();await mkdir('artifacts/terra-v2-pilot/settings',{recursive:true});const theme=await page.evaluate(()=>document.documentElement.classList.contains('dark')?'dark':'light');await page.screenshot({path:'artifacts/terra-v2-pilot/settings/'+theme+'-'+label+'-telegram-'+state+'.png',animations:'disabled'});}};
  await capture('pending');
  state='linked';commandsEnabled=true;
  await button(box,'Проверить привязку').click();await expectVisible(box.getByText('Привязка сохранена',{exact:true}));
  await expectVisible(box.getByText('Приём команд включён на сервере.',{exact:true}));
  if(await box.getByText('/link '+code,{exact:true}).count())throw new Error('Confirmed pairing still exposes code');
  await capture('linked');
  await button(box,'Отозвать привязку').click();await expectVisible(box.getByText('Не привязан',{exact:true}));
  if(calls!==5)throw new Error('Unexpected pairing requests: '+calls);
 }finally{await page.unroute(endpoint,fixture);}
}
async function checkSections(){
 for(const [id,name] of sections)await run('NAV-'+id,async()=>{await nav(id,name);await inventory(id);});
 await run('OVR-UI14-month-step',async()=>{
  await nav('overview','Фокус');
  const header=page.locator('[data-solis-header]'),picker=button(header,/^Выбрать месяц/,false);
  if(mobile())await picker.click();
  const before=await picker.getAttribute('aria-label');
  await button(header,'Предыдущий месяц').click();
  check(await picker.getAttribute('aria-label')!==before,'Overview month did not change');
  await button(header,'Следующий месяц').click();
  check(await picker.getAttribute('aria-label')===before,'Overview month did not return');
  if(mobile()){
   await page.keyboard.press('Escape');
   check(await picker.getAttribute('aria-expanded')==='false','Overview month menu did not close on Escape');
   check(await picker.evaluate(el=>document.activeElement===el),'Overview month picker focus not restored');
  }
 });
 await run('OVR-periods',async()=>{
  await nav('overview','Фокус');
  const periods=first(panel('overview').getByRole('group',{name:/Период динамики расходов/}));
  for(const name of ['День','Неделя','Месяц']){
   const tab=button(periods,name);await tab.click();
   if(await tab.getAttribute('aria-pressed')!=='true')throw new Error('Chart selection missing');
  }
 });
 await run('BUD-months-and-editor-cancel',async()=>{
  await nav('budget','Бюджет');
  const p=panel('budget'),header=page.locator('[data-solis-header]');
  if(mobile()){
   action='open mobile month picker';
   const picker=button(header,/^Выбрать месяц:/,false);
   await picker.click();
   if(await picker.getAttribute('aria-expanded')!=='true')throw new Error('Month picker did not open');
   const before=await picker.getAttribute('aria-label');
   action='previous month in picker';await button(header,'Предыдущий месяц').click();
   if(await picker.getAttribute('aria-label')===before)throw new Error('Month did not change');
   if(await p.getByTestId('family-daily-limit-mobile').filter({visible:true}).count())throw new Error('Archive shows daily guidance');
   action='next month in picker';await button(header,'Следующий месяц').click();
   if(await picker.getAttribute('aria-label')!==before)throw new Error('Month did not return');
   await button(header,'Текущий месяц').click();
   check(await picker.getAttribute('aria-expanded')==='false','Budget month picker did not close');
   check(await picker.evaluate(el=>document.activeElement===el),'Budget month picker focus not restored');
   await picker.click();
   await page.keyboard.press('Escape');
   check(await picker.getAttribute('aria-expanded')==='false','Budget month menu did not close on Escape');
   action='calendar month arrows';
   for(const name of ['Предыдущий месяц в календаре','Следующий месяц в календаре'])await button(p,name).click();
  }else{
   action='desktop month arrows';
   for(const name of ['Предыдущий месяц','Следующий месяц'])await button(header,name).click();
  }
  action='open transaction editor';
  await openIslandManual(page);
  const heading=page.getByRole('heading',{name:'Новая операция',exact:true});
  action='wait for new transaction heading';await expectVisible(heading);
  action='fill amount without saving';await page.getByRole('textbox',{name:'Сумма операции'}).fill('12.34');
  const editor=page.getByRole('dialog',{name:'Новая операция',exact:true,includeHidden:true});
  // BUD-18: real editor controls must fit, including the conditional reset.
  const quick=editor.getByRole('group',{name:'Быстрое изменение суммы',exact:true});
  const amount=editor.getByRole('textbox',{name:'Сумма операции'});
  action='exercise quick amount controls';
  await quick.getByRole('button',{name:'+100',exact:true}).click();
  check(await amount.inputValue()==='112.34','Quick addition changed expected amount');
  const fitQuick=async()=>{
   const geometry=await quick.evaluate((el,min)=>{
    const box=el.getBoundingClientRect();
    const actions=[...el.querySelectorAll('button')].map(btn=>{
     const r=btn.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(btn);
     const t=range.getBoundingClientRect();
     return {name:btn.textContent.trim(),width:r.width,height:r.height,fit:r.left>=box.left-1&&r.right<=box.right+1&&t.left>=r.left-1&&t.right<=r.right+1};
    });
    return {overflow:el.scrollWidth>el.clientWidth+1,actions,ok:actions.length===5&&actions.every(x=>x.width>=min&&x.height>=min&&x.fit)};
   },TOUCH_TARGET_MEASURED_MIN_PX);
   check(!geometry.overflow&&geometry.ok,'BUD-18 quick actions geometry '+JSON.stringify(geometry));
  };
  action='quick amount full labels and targets';
  await fitQuick();
  if(captureScreens){
   await mkdir('artifacts/terra-v2-pilot/transaction-editor',{recursive:true});
   const theme=await page.evaluate(()=>document.documentElement.classList.contains('dark')?'dark':'light');
   await page.screenshot({path:'artifacts/terra-v2-pilot/transaction-editor/'+theme+'-'+label+'-quick-amount.png',animations:'disabled'});
  }
  action='reset quick amount';
  await quick.getByRole('button',{name:'Сброс',exact:true}).click();
  check(await amount.inputValue()==='','Quick reset must clear the amount');
  await amount.fill('12.34');
  if(mobile()){
   const size=page.viewportSize();
   try{
    action='quick actions at 320px';
    await page.setViewportSize({width:320,height:740});
    await quick.getByRole('button',{name:'+500',exact:true}).click();
    check(await amount.inputValue()==='512.34','Quick addition failed on compact phone');
    await fitQuick();
    if(captureScreens){
     const theme=await page.evaluate(()=>document.documentElement.classList.contains('dark')?'dark':'light');
     await page.screenshot({path:'artifacts/terra-v2-pilot/transaction-editor/'+theme+'-320-quick-amount.png',animations:'disabled'});
    }
    await quick.getByRole('button',{name:'Сброс',exact:true}).click();
    check(await amount.inputValue()==='','Compact phone reset must clear the amount');
   }finally{if(size)await page.setViewportSize(size);}
   await amount.fill('12.34');
  }
  const category=button(editor,'Выбрать категорию');
  action='open nested category picker';await category.click();
  const picker=page.getByRole('dialog',{name:'Выбор категории',exact:true});
  await expectVisible(picker);
  if(await editor.evaluate(el=>!el.closest('[inert]')))throw new Error('Parent dialog is not inert');
  action='escape only nested category picker';await page.keyboard.press('Escape');
  await picker.waitFor({state:'hidden'});await expectVisible(editor);
  if(await editor.getByRole('textbox',{name:'Сумма операции'}).inputValue()!=='12.34')throw new Error('Draft lost when returning from category picker');
  if(!await category.evaluate(el=>document.activeElement===el))throw new Error('Focus not restored to category button');
  action='Back dismisses only the registered nested picker';await category.click();await expectVisible(picker);
  await page.evaluate(()=>window.history.back());
  await picker.waitFor({state:'hidden'});await expectVisible(editor);
  if(await editor.getByRole('textbox',{name:'Сумма операции'}).inputValue()!=='12.34')throw new Error('Draft lost after Back');
  action='cancel editor';await button(editor,'Закрыть модальное окно').click();
  const discard=page.getByRole('button',{name:'Отменить ввод',exact:true});await discard.waitFor({state:'visible'});await discard.click();
  await heading.waitFor({state:'hidden'});
  // Logical close scrubs the dialog immediately; the actual FAB owner restores
  // focus after the retained exit shell physically detaches.
  await page.locator('[data-solis-drawer-present]').waitFor({state:'detached',timeout:2500});
  await page.waitForFunction(()=>document.activeElement===document.querySelector('[data-testid=warm-island-add]'),{},{timeout:2000});
  if(!await page.getByTestId('warm-island-add').evaluate(el=>document.activeElement===el))throw new Error('Focus not restored to editor trigger');
 });
 await reload();
 await run('PLN-views-calendar-and-editor',async()=>{
  await nav('plans','Планы');const p=panel('plans');
  const view=first(p.getByRole('combobox',{name:'Вид календаря',exact:true}));
  for(const value of ['month','week','day','list']){
   await view.selectOption(value);
   if(await view.inputValue()!==value)throw new Error('Calendar selection missing: '+value);
  }
  await view.selectOption('day');
  for(const name of ['Следующий день','Предыдущий день'])await button(p,name).click();
  await button(p,'Добавить событие').click();
  const dialog=page.getByRole('dialog').filter({has:page.locator('#event-title-input')});
  await expectVisible(dialog);
  await button(dialog,'Закрыть редактор события').click();
  await dialog.waitFor({state:'hidden'});
 });
 await reload();
 await run('SHP-quick-lists-and-repeat',async()=>{
  await nav('shopping','Покупки');
  for(const name of [/Быстрые списки/,/Повторить покупки/]){
   const b=button(panel('shopping'),name,false);await b.click();
   if(await b.getAttribute('aria-expanded')!=='true')throw new Error('Shopping panel did not expand');
   await b.click();
   if(await b.getAttribute('aria-expanded')!=='false')throw new Error('Shopping panel did not collapse');
  }
 });
 await run('CHAT-topic-list',async()=>{
  await nav('chat','Чат');
  const p=panel('chat');
  const back=button(p,'К спискам чатов');
  if(mobile()){action='return to chat list';await back.waitFor({state:'visible'});await back.click();}
  action='wait for topic list';await expectVisible(p.getByRole('heading',{name:'Семейные беседы'}));
  if(await p.getByRole('button',{name:'Создать тему',exact:true}).count())throw new Error('Unimplemented topic creation exposed');
  // Only existing topics are offered.
  const topics=p.getByTestId('chat-topics-scroll-container').getByRole('button');
  if(await topics.count()){
   action='open existing topic';await first(topics).click();
   action='open message search';await expectVisible(button(p,'Поиск'));
   await button(p,'Поиск').click();
   await expectVisible(p.getByPlaceholder('Поиск по сообщениям...'));
   await p.getByPlaceholder('Поиск по сообщениям...').fill('QA navigation search');
   await clearSharedSearch(p.getByPlaceholder('Поиск по сообщениям...'),'Очистить поиск сообщений');
   await p.getByPlaceholder('Поиск по сообщениям...').fill('QA navigation search');
   await button(p,'Закрыть').click();
   await p.getByPlaceholder('Поиск по сообщениям...').waitFor({state:'hidden'});
  }else throw new Error('No topic fixture: topic navigation not verified');
 });
 for(const [name,target] of [
  ['Долги','debt'],['Карты лояльности','wallet'],['Чеки ФНС и выписки','receipts']
 ])await run('SVC-'+target,async()=>{
  await nav('services','Сервисы');
  const p=panel('services'),grid=p.locator('[data-purpose="service-cards-grid"]');
  await button(grid,new RegExp('^'+name),false).click();
  await grid.waitFor({state:'hidden'});
  if(target==='debt')await expectVisible(p.getByRole('region',{name:'Сводка по долгам'}));
  else{
   if(target==='receipts'){
    await expectVisible(page.locator('[data-solis-shell][data-solis-hub=operations][data-solis-section=receipts][data-solis-active-tab=services]'));
    await expectVisible(p.locator('[data-solis-receipt-shell=true]').getByRole('heading',{name:'Чек / QR',exact:true}));
   }else await expectVisible(p.getByRole('heading',{name,exact:true}));
   await button(p,'Все сервисы').click();
   await expectVisible(grid);
  }
  if(target==='debt'){await nav('overview','Фокус');await nav('services','Сервисы');await expectVisible(grid);}
 });
 await reload();
 await run('SET-open-search',async()=>{
  await nav('overview','Фокус');const dialog=await openSettings();
  action='settings search';
  const search=first(dialog.getByRole('searchbox',{name:'Поиск настроек'}));
  await search.fill('профиль');
  await expectVisible(button(dialog,/Мой профиль/,false));
  await search.fill('qa-no-match-2026');
  await expectVisible(first(dialog.getByText('Настройки не найдены',{exact:true})));
  await clearSharedSearch(search,'Очистить поиск настроек');
  await button(dialog,'Закрыть настройки').click();
  await dialog.waitFor({state:'hidden'});
 });
 for(const name of settings)await run('SET-'+name,async()=>{
  await reload();await nav('overview','Фокус');const dialog=await openSettings();
  action='select settings subsection';
  const tab=button(dialog.getByRole('navigation',{name:'Разделы настроек'}),new RegExp('^'+name),false);
  await tab.click();
  action='wait for settings content';await expectVisible(first(dialog.getByTestId('settings-section-scroll-container')));
  const content=first(dialog.locator('[data-settings-section]'));await expectVisible(content);
  const geometry=await content.evaluate(el=>({section:el.getAttribute('data-settings-section'),fits:el.scrollWidth<=el.clientWidth+2,controls:[...el.querySelectorAll('button,input:not([type=hidden]),select,textarea,a[href],summary')].filter(e=>e.getClientRects().length).length}));
  if(!geometry.fits)throw new Error('Settings horizontal overflow: '+geometry.section);
  if(!geometry.controls&&geometry.section!=='diagnostics')throw new Error('Settings section has no actions: '+geometry.section);
  if(geometry.section==='navigation'){
   const startup=content.getByRole('combobox',{name:'Стартовый раздел'});await expectVisible(startup);
   for(const name of ['Фокус','Бюджет','Планы','Покупки','Чат','Сервисы'])await expectVisible(content.getByRole('checkbox',{name,exact:true}));
   if(!(await content.getByRole('checkbox',{name:'Фокус',exact:true}).isDisabled()))throw new Error('Overview may be disabled');
   await button(content.getByRole('group',{name:'Персонализация',exact:true}),'Фокус').click();
   for(const name of ['Список покупок','События недели'])await expectVisible(content.getByRole('checkbox',{name,exact:true}));
  }
  if(geometry.section==='account'){
   await button(content,/^Изменить пароль/,false).click();const form=page.getByRole('dialog',{name:'Изменить пароль',exact:true});await expectVisible(form.getByLabel('Новый пароль',{exact:true}));await button(form,'Закрыть форму').click();await form.waitFor({state:'hidden'});
  }
  if(geometry.section==='family'){
   const invite=first(content.getByRole('button',{name:'Пригласить участника',exact:true}));await expectVisible(invite);
   if(await invite.isEnabled()){
    await invite.click();const nested=page.getByRole('dialog',{name:'Приглашение участника',exact:true});await expectVisible(nested);
    await nested.getByLabel('Имя участника').fill('QA unsaved invitation');await page.keyboard.press('Escape');await nested.waitFor({state:'hidden'});
    if(!await invite.evaluate(el=>document.activeElement===el))throw new Error('Invite focus not restored');
   }
  }
  if(geometry.section==='budget'){
   await button(content,'Изменить дни зарплаты').click();
   const days=content.getByRole('group',{name:'Дни выплаты зарплаты'}).getByRole('button');if(await days.count()!==31)throw new Error('Salary day controls missing');
   if(!(await days.evaluateAll((nodes,min)=>nodes.every(e=>{const r=e.getBoundingClientRect();return r.width>=min&&r.height>=min&&e.hasAttribute('aria-pressed');}),TOUCH_TARGET_MEASURED_MIN_PX)))throw new Error('Salary grid geometry or selection semantics');
   await button(content,'Отмена').click();
  }
  if(geometry.section==='data'){await button(content,/^Экспорт операций/,false).click();const form=page.getByRole('dialog',{name:'Период экспорта',exact:true});await expectVisible(form.getByLabel('Начало периода'));await expectVisible(form.getByLabel('Конец периода'));await button(form,'Закрыть форму').click();await form.waitFor({state:'hidden'});}
  if(geometry.section==='integrations'&&includeInventoryDetails){await button(content,/^Входящие команды/,false).click();const form=page.getByRole('dialog',{name:'Входящие команды',exact:true});await verifyTelegramSettings(form);await button(form,'Закрыть форму').click();await form.waitFor({state:'hidden'});}
  if(includeInventoryDetails){await mkdir('artifacts/terra-v2-pilot/settings',{recursive:true});await page.screenshot({path:'artifacts/terra-v2-pilot/settings/'+label+'-'+geometry.section+'.png',animations:'disabled'});}
  if(label.startsWith('mobile')){
   action='check mobile subsection heading';await expectVisible(first(dialog.getByRole('heading',{name,exact:true})));
   action='return to settings menu';await button(dialog,'Назад').click();
   await expectVisible(tab);
  }else if(await tab.getAttribute('aria-current')!=='page')throw new Error('Settings selection missing');
  action='close settings';await button(dialog,'Закрыть настройки').click();
  await dialog.waitFor({state:'hidden'});
 });
 {
  await run('GLOBAL-notifications',async()=>{
   await nav('overview','Фокус');await button(page,'Уведомления').click();
   const h=page.getByRole('heading',{name:'Уведомления',exact:true});await expectVisible(h);
   await button(page.getByRole('dialog',{name:'Уведомления'}),'Закрыть').click();await h.waitFor({state:'hidden'});
  });
 }
 await run('GLOBAL-AI-open-close',async()=>{
   await nav('overview','Фокус');action='open assistant';await button(page,'AI Ассистент').click();const close=button(page,'Закрыть чат');
   action='close assistant';await expectVisible(close);await close.click();await close.waitFor({state:'hidden'});
 });
}

const controlResults=[];
const unavailable=[];
async function buttonScenario(id,fn){
 await run('BUTTON-'+id,async()=>{
  action='reset to authenticated app';await reload();
  try{await fn();controlResults.push({viewport:label,id,result:'pass'});}
  catch(error){controlResults.push({viewport:label,id,result:'fail',action});throw error;}
 });
}
const check=(condition,msg)=>{if(!condition)throw new Error(msg);};
const clickPressed=async(el)=>{
 await el.click();check(await el.getAttribute('aria-pressed')==='true','Selected control not pressed');
};
const closeEvent=async()=>{
 const d=page.getByRole('dialog').filter({has:page.locator('#event-title-input')});
 await expectVisible(d);await button(d,'Закрыть редактор события').click();await d.waitFor({state:'hidden'});
};
async function checkButtons(){
 if(!mobile())await buttonScenario('NAV-01-sidebar-toggle',async()=>{
  await nav('overview','Фокус');
  action='expand island';const more=page.getByTestId('warm-island-add');await more.click();const panel=page.getByRole('dialog',{name:'Добавить',exact:true});await expectVisible(panel);
  check(await page.locator('[data-warm-island]').getAttribute('data-expanded')==='true','Island not expanded');
  action='collapse island';await button(panel,'Закрыть добавление').click();await panel.waitFor({state:'hidden'});await page.waitForFunction(()=>{const e=document.querySelector('[data-warm-island]');return e?.dataset.expanded==='false'&&e.getBoundingClientRect().height<=58;});check(await page.locator('[data-warm-island]').getAttribute('data-expanded')==='false','Island not collapsed');
  check(await page.locator('[data-terra-sidebar]').count()===0,'Duplicate old sidebar');
 });
 await buttonScenario('OVR-06-category-analytics',async()=>{
  await nav('overview','Фокус');action='open category analytics';
  await button(panel('overview'),'Аналитика всех категорий').click();
  const dialog=page.getByTestId('transaction-drilldown');
  await expectVisible(dialog);
  await expectVisible(page.locator('[data-testid="transaction-drilldown"][data-view="inspector"]'));
  action='switch to analytics';
  await button(dialog,mobile()?'Аналитика и график трат':'Аналитика и графики трат').click();
  await expectVisible(page.locator('[data-testid="transaction-drilldown"][data-view="analytics"]'));
  action='switch back to registry';
  await button(dialog,mobile()?'Назад к операциям':'Реестр операций').click();
  await expectVisible(page.locator('[data-testid="transaction-drilldown"][data-view="inspector"]'));
  action='close drilldown';
  await button(dialog,mobile()?'Закрыть или вернуться назад':'Закрыть').click();
  await dialog.waitFor({state:'hidden'});
 });
 await buttonScenario('OVR-report-to-budget',async()=>{
  await nav('overview','Фокус');action='open report via overview';
  await button(panel('overview'),/^К бюджету/,false).click();
  await expectVisible(panel('budget'));check(await page.locator('[data-terra-tabbar] [data-solis-hub-button=finance]').getAttribute('aria-current')==='page','Finance hub not selected');await expectVisible(page.locator('[data-solis-shell][data-solis-hub=finance][data-solis-section=dashboard][data-solis-active-tab=budget]'));
 });
 if(!mobile())await buttonScenario('OVR-05-reserve-details',async()=>{
  await nav('overview','Фокус');action='open reserve';await button(panel('overview'),/^Открыть подробности (семейного|личного) резерва$/,false).click();
  const h=page.getByRole('heading',{name:'Структура резерва',exact:true});await expectVisible(h);
  action='close reserve';await button(page.getByRole('dialog',{name:'Структура резерва'}),'Закрыть').click();await h.waitFor({state:'hidden'});
 });
 await buttonScenario('OVR-11-shopping-shortcut',async()=>{
  await nav('overview','Фокус');const p=panel('overview');
  action='locate shopping widget';const h=first(p.getByRole('heading',{name:'Список покупок',exact:true}));
  // The mobile widget can be conditionally absent. Never invent its presence.
  if(!await h.count()){unavailable.push({viewport:label,id:'OVR-11-shopping-shortcut',reason:'widget not present'});throw new Error('Shopping widget fixture absent');}
  action='open shopping via widget';await button(p,'Открыть все покупки').click();await expectVisible(panel('shopping'));check(await page.locator('[data-terra-tabbar] [data-solis-hub-button=home]').getAttribute('aria-current')==='page','Home hub not selected');await expectVisible(page.locator('[data-solis-shell][data-solis-hub=home][data-solis-section=shopping][data-solis-active-tab=shopping]'));
 });
 await buttonScenario('BUD-02-member-filter',async()=>{
  await nav('budget','Бюджет');
  const select=first(panel('budget').getByRole('combobox',{name:'Участник бюджета'}));
  action='locate member select';await expectVisible(select);
  const options=await select.locator('option').evaluateAll(nodes=>nodes.map(el=>({value:el.value,label:el.textContent})));
  check(options.length>=2&&options.some(o=>o.value==='all'),'No QA member option');
  check(meetsTouchTarget(await select.boundingBox()),'Member filter too small');
  const member=options.find(o=>o.value!=='all');
  action='select member';await select.selectOption(member.value);check(await select.inputValue()===member.value,'All filter remained selected');
  const scope=first(panel('budget').getByTestId('budget-month-scope'));
  await expectVisible(scope);check(await scope.innerText()===member.label,'Budget scope did not update');
  action='restore all members';await select.selectOption('all');check(await select.inputValue()==='all','Member filter remained selected');
  check(await scope.innerText()==='Все участники','Family scope not restored');
 });
 await buttonScenario('BUD-04-select-calendar-day',async()=>{
  await nav('budget','Бюджет');const p=panel('budget');const calendar=first(p.getByTestId(mobile()?'budget-calendar-mobile':'budget-calendar-desktop'));
  await expectVisible(calendar);action='choose a different date';const choice=first(calendar.getByRole('button',{name:/^Выбрать /}).and(calendar.locator('button[data-budget-date-button][aria-pressed="false"]:enabled')));
  const selected=await choice.getAttribute('aria-label');check(Boolean(selected),'No alternate calendar date');
  await clickPressed(button(calendar,selected));
  check(await button(calendar,selected).getAttribute('aria-pressed')==='true','Selected date lost');
 });
 await buttonScenario('BUD-05-day-details',async()=>{
  await nav('budget','Бюджет');action='select actual day for detailed geometry';const budget=panel('budget');
  const calendar=first(budget.getByTestId(mobile()?'budget-calendar-mobile':'budget-calendar-desktop'));
  const actual=first(calendar.locator('button[data-budget-date-button][aria-current="date"]'));await expectVisible(actual);await clickPressed(actual);
  action='open day details';await button(budget,mobile()?'Операции за выбранный день':'Операции за день').click();
  const body=page.getByTestId('terra-day-detail');await expectVisible(body);
  check(await body.getAttribute('aria-modal')==='true','Day details modal semantics');
  check(await body.getByTestId('day-detail-future').count()===0,'Actual-day geometry fixture selected a future date');
  for(const metric of ['day-detail-net','day-detail-income','day-detail-expense'])await expectVisible(body.getByTestId(metric));
  // Measure the real final panel pose, not its finite R9 entrance frame.
  await body.evaluate(el=>new Promise((resolve,reject)=>{
    let frame=0,last=null,stable=0;
    const timer=setTimeout(()=>{cancelAnimationFrame(frame);reject(Error('Day detail motion did not settle: '+JSON.stringify({rect:last,transform:getComputedStyle(el).transform,opacity:getComputedStyle(el).opacity})));},3000);
    const sample=()=>{
      const r=el.getBoundingClientRect(),css=getComputedStyle(el),t=css.transform;
      const m=t==='none'?new DOMMatrixReadOnly():new DOMMatrixReadOnly(t);
      const v=[r.left,r.top,r.right,r.bottom];
      const identity=m.is2D&&[m.a-1,m.b,m.c,m.d-1,m.e,m.f].every(n=>Math.abs(n)<.00001);
      stable=identity&&Number(css.opacity)===1?(last&&v.every((n,i)=>Math.abs(n-last[i])<.001)?stable+1:1):0;
      last=v;
      if(stable<3){frame=requestAnimationFrame(sample);return;}
      clearTimeout(timer);resolve();
    };frame=requestAnimationFrame(sample);
  }));
  const close=button(body,'Закрыть детали дня');check(meetsTouchTarget(await close.boundingBox()),'Day details close target too small');
  action='close day details';await close.click();await body.waitFor({state:'hidden'});
 });
 await buttonScenario('BUD-history-shared-filters',async()=>{
  await nav('budget','Бюджет');const p=panel('budget');
  const history=p.getByTestId(mobile()?'budget-history-mobile':'budget-history-desktop');
  await expectVisible(history);
  const controls=history.getByTestId('budget-history-controls');
  const period=controls.getByRole('group',{name:'Период истории операций'});
  action='select full month';await clickPressed(button(period,'Весь месяц'));
  const search=controls.getByRole('searchbox',{name:'Поиск по истории операций'});
  const type=controls.getByRole('combobox',{name:'Тип операций в истории'});
  const category=controls.getByRole('combobox',{name:'Категория операций в истории'});
  const reset=button(controls,'Сбросить фильтры истории');
  const rows=history.locator('[data-history-row]');
  const total=await rows.count();
  const more=history.getByRole('button',{name:/^Показать ещё /});
  if(await more.count()){
   check(total===20,'Dense history must initially show 20 rows');
   const firstIds=await rows.evaluateAll(nodes=>nodes.map(row=>row.dataset.historyRow));
   action='reveal next 20 local rows';await more.click();
   check(await rows.count()===40,'More history did not reveal next page');
   check(JSON.stringify((await rows.evaluateAll(nodes=>nodes.map(row=>row.dataset.historyRow))).slice(0,20))===JSON.stringify(firstIds),'History order changed');
  }
  action='expand history filters';
  const toggle=button(controls,/^Фильтры/,false);
  check(await toggle.getAttribute('aria-expanded')==='false','History filters must start collapsed');
  await toggle.click();
  check(await toggle.getAttribute('aria-expanded')==='true','History filters did not expand');
  await expectVisible(type);await expectVisible(category);
  for(const control of [search,type,category,button(period,'Весь месяц')]){
   const rect=await control.boundingBox();check(meetsTouchTarget(rect),'History filter too small');
  }
  action='search empty result';await search.fill('QA_NO_MATCH_98473201');
  await expectVisible(history.getByText('По заданным фильтрам операций нет.',{exact:true}));
  check(await rows.count()===0,'Search did not filter');
  action='reset search';await reset.click();check(await search.inputValue()==='','Search retained');
  check(await rows.count()===total,'Reset did not restore month rows');
  action='filter expense type';await type.selectOption('expense');
  check(await rows.evaluateAll(nodes=>nodes.every(row=>row.dataset.historyType==='expense')),'Wrong transaction type in filtered result');
  await search.fill('QA_NO_MATCH_98473201');
  await expectVisible(history.getByText('По заданным фильтрам операций нет.',{exact:true}));
  await clearSharedSearch(search,'Очистить поиск по истории');
  check(await type.inputValue()==='expense','Clearing search reset the selected type');
  check(await rows.count()>0&&await rows.evaluateAll(nodes=>nodes.every(row=>row.dataset.historyType==='expense')),'Search clear did not preserve filtered results');
  await reset.click();
  const options=await category.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value).filter(Boolean));
  if(options.length){
   action='filter actual category';await category.selectOption(options[0]);
   check(await rows.count()>0,'Category present in month but no rows returned');
   check(await rows.evaluateAll((nodes,value)=>nodes.every(row=>row.dataset.historyCategory===value),options[0].slice('category:'.length)),'Wrong category in filtered result');
   await reset.click();check(await rows.count()===total,'Category reset did not restore rows');
  }
  check(await reset.count()===0,'Reset visible when no filters active');
  action='collapse history filters';await toggle.click();
  check(await toggle.getAttribute('aria-expanded')==='false','History filters did not collapse');
  await type.waitFor({state:'hidden'});await category.waitFor({state:'hidden'});
  action='preserve history context';await search.fill('QA_NO_MATCH_98473201');
  await nav('overview','Фокус');await nav('budget','Бюджет');
  check(await search.inputValue()==='QA_NO_MATCH_98473201','Search lost on tab return');
  check(await button(period,'Весь месяц').getAttribute('aria-pressed')==='true','Period lost on tab return');
  await reset.click();
  await clickPressed(button(period,/^День ·/,false));
  const all=button(p,'Все категории расходов');
  if(await all.count()){
   action='open full budget category breakdown';await all.click();
   const dialog=page.getByTestId('budget-all-categories');
   await expectVisible(dialog);
   const categories=dialog.locator('[data-category-id]');
   check(await categories.count()>6,'Full category breakdown lost hidden categories');
   await categories.last().scrollIntoViewIfNeeded();
   action='close full budget category breakdown';await page.keyboard.press('Escape');
   await dialog.waitFor({state:'hidden'});
  }
 });
 await buttonScenario('BUD-16-new-payment-cancel',async()=>{
  await nav('budget','Бюджет');action='open mandatory payment editor';await button(panel('budget'),'Добавить обязательный платёж').click();
  const h=page.getByRole('heading',{name:'Новый обязательный платёж',exact:true});await expectVisible(h);
  action='edit draft without saving';await page.locator('#paymentName').fill('QA unsaved draft');await page.locator('#paymentAmount').fill('123.45');
  action='cancel payment editor';await button(h.locator('xpath=..'),'Закрыть').click();await h.waitFor({state:'hidden'});
 });
 await buttonScenario('PLN-01-agenda-filters',async()=>{
  await nav('plans','Планы');const p=panel('plans');const toggle=first(p.locator('button[aria-controls="family-agenda-content"]'));
  action='expand agenda';if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  check(await toggle.getAttribute('aria-expanded')==='true','Agenda did not expand');
  const group=first(p.getByRole('group',{name:'Период календаря'}));await expectVisible(group);
  for(const name of ['Сегодня','7 дней','30 дней','Задачи']){action='agenda filter '+name;await clickPressed(button(group,name));}
  action='collapse agenda';await toggle.click();check(await toggle.getAttribute('aria-expanded')==='false','Agenda did not collapse');await group.waitFor({state:'hidden'});
 });
 await buttonScenario('PLN-02-member-filter-and-month-date',async()=>{
  await nav('plans','Планы');const p=panel('plans');
  action='calendar member filter';const group=first(p.getByRole('combobox',{name:'Участник планов',exact:true}));await expectVisible(group);
  const choices=await group.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value));check(choices.length>=2,'No member filter');
  const initial=await group.inputValue(),other=choices.find(v=>v!==initial);check(Boolean(other),'Missing alternate filter');
  await group.selectOption(other);check(await group.inputValue()===other,'Member filter did not change');await group.selectOption(initial);
  action='month view';await first(p.getByRole('combobox',{name:'Вид календаря',exact:true})).selectOption('month');
  action='choose another date';const cell=first(p.locator('[aria-label^="Выбрать"][aria-pressed="false"]'));const dateLabel=await cell.getAttribute('aria-label');check(Boolean(dateLabel),'Missing date label');const stable=button(p,dateLabel);await stable.locator('span').first().click();check(await stable.getAttribute('aria-pressed')==='true','Calendar selection did not change');
 });
 await buttonScenario('PLN-03-task-editor-cancel',async()=>{
  await nav('plans','Планы');const p=panel('plans');
  const agendaActions=p.getByTestId('plans-agenda-actions');
  await agendaActions.locator('summary').click();
  action='open task editor';await button(p,'Создать задачу').click();
  const d=page.getByRole('dialog').filter({has:page.locator('#event-title-input')});await expectVisible(d);
  action='verify task editor kind';const kind=d.locator('select').filter({has:page.locator('option[value="task"]')});
  check(await kind.inputValue()==='task','Task editor opened as event');
  action='cancel unsaved task';await closeEvent();
 });
 await buttonScenario('SHP-06-search-clear',async()=>{
  await nav('shopping','Покупки');const p=panel('shopping');const input=p.getByRole('textbox',{name:'Поиск по товарам в семейном списке'});
  action='search products';await input.fill('QA no match button audit');check(await input.inputValue()==='QA no match button audit','Search input did not update');
  action='clear product search';await clearSharedSearch(input,'Очистить поиск товаров');
  if(!mobile())await expectVisible(button(p,'Надиктовать список голосом'));
  check(await input.inputValue()==='','Shopping search not cleared');
 });
 await buttonScenario('SHP-02-editor-cancel',async()=>{
  await nav('shopping','Покупки');action='open product editor';await button(panel('shopping'),'Добавить товар').click();
  const close=button(page,'Закрыть редактор товара');await expectVisible(close);
  action='cancel product editor';await close.click();await close.waitFor({state:'hidden'});
 });
 await buttonScenario('CHT-01-create-topic-unavailable',async()=>{
  await nav('chat','Чат');const p=panel('chat');if(mobile())await button(p,'К спискам чатов').click();
  action='check explicit unavailable topic creation';
  check(await p.getByRole('button',{name:'Создать тему',exact:true}).count()===0,'Unimplemented topic creation must not be offered');
  unavailable.push({viewport:label,id:'CHT-01-create-topic',reason:'not offered; topic persistence not implemented'});
  if(mobile())await first(p.getByTestId('chat-topics-scroll-container').getByRole('button')).click();
 });
 await buttonScenario('SRV-04-wallet-editor-cancel',async()=>{
  await nav('services','Сервисы');const p=panel('services');action='open wallet';await button(p,/^Карты лояльности/,false).click();
  action='open card editor';await button(p,'Добавить карту').click();const h=page.getByRole('heading',{name:'Новая карта',exact:true});await expectVisible(h);
  action='close unsaved card';await first(h.locator('xpath=..').getByTitle('Закрыть',{exact:true})).click();await h.waitFor({state:'hidden'});
  action='return to service menu';await button(p,'Все сервисы').click();await expectVisible(p.locator('[data-purpose="service-cards-grid"]'));
 });
 await buttonScenario('SRV-02-debt-editor-cancel',async()=>{
  await nav('services','Сервисы');const p=panel('services');action='open debts';await button(p,/^Долги/,false).click();
  action='open new debt editor';await button(p,'Добавить долг').click();const h=page.getByRole('heading',{name:'Новый долг',exact:true});await expectVisible(h);
  action='cancel debt editor';await button(page,'Закрыть окно').click();await h.waitFor({state:'hidden'});
  action='return to service menu';await button(p,'Все сервисы').click();await expectVisible(p.locator('[data-purpose="service-cards-grid"]'));
 });
 await buttonScenario('SET-01-logout-cancel',async()=>{
  await nav('overview','Фокус');const d=await openSettings();action='select profile';await button(d.getByRole('navigation',{name:'Разделы настроек'}),/^Мой профиль/,false).click();
  action='open logout confirmation without submitting';await button(d,/^Выйти из профиля/,false).click();
  const h=page.getByRole('heading',{name:'Выйти из профиля?',exact:true});await expectVisible(h);
  const logout=page.getByRole('alertdialog',{name:'Выйти из профиля?'});
  const copy=await logout.innerText();
  check(copy.includes('Перед выходом убедитесь, что изменения сохранены.')&&!/Все записано|Синхронизировано|Локальные данные синхронизированы с облаком/.test(copy),'Logout must not assert unverified synchronization');
  action='cancel logout';await button(page,'Остаться').click();await h.waitFor({state:'hidden'});await expectVisible(d);
  action='close settings';await button(d,'Закрыть настройки').click();await d.waitFor({state:'hidden'});
 });
}
async function extraViewportInventory(){
 for(const [width,height] of extraViewports){
  label='viewport-'+width;await page.setViewportSize({width,height});await reload();
  // At tablet widths the layout may be desktop or mobile per section.
  // Only verify visible navigation and inventory here, not mobile-specific locators.
  for(const [id,name] of sections)await run('MATRIX-NAV-'+id,async()=>{
   action='activate section';await clickIslandRoute(page,name);await expectVisible(panel(id));
   check(await page.locator('[data-warm-island]').getAttribute('data-current-route')===id,'Navigation selected state missing');
   action='wait for at least one visible interactive control';await first(panel(id).getByRole('button')).waitFor({state:'visible'});await inventory(id);
  });
 }
}

 await ready();
 if(!inventoryOnly){await checkSections();await checkButtons();
 label='mobile-390';await page.setViewportSize({width:390,height:844});await reload();await checkSections();await checkButtons();}
 if(inventoryOnly&&includeInventoryDetails){
  for(const [width,height] of [[1440,900],[390,844]]){
   label=width<768?'mobile-390':'desktop-1440';await page.setViewportSize({width,height});await reload();
   await run('SET-telegram-dark',async()=>{
    await nav('overview','Фокус');const dialog=await openSettings();
    try{
     await button(dialog.getByRole('navigation',{name:'Разделы настроек'}),/^Интеграции/,false).click();
     const content=first(dialog.locator('[data-settings-section="integrations"]'));await expectVisible(content);
     await button(content,/^Входящие команды/,false).click();
     const form=page.getByRole('dialog',{name:'Входящие команды',exact:true});
     await expectVisible(form);
     try{await verifyTelegramSettings(form);}
     finally{await button(form,'Закрыть форму').click();await form.waitFor({state:'hidden'});}
    }finally{await button(dialog,'Закрыть настройки').click();await dialog.waitFor({state:'hidden'});}
   });
  }
 }
 await extraViewportInventory();
 console.log('BUTTON AUDIT SUMMARY '+JSON.stringify({controlResults,unavailable,scope:'explicit named actions; not exhaustive, no external calls or intentional financial writes'}));
 console.log('SUMMARY '+JSON.stringify({failures,counts}));
 for(const section of requestedSections){
 if(section==='settings'&&inventoryOnly)continue;
 if(!executed.some(x=>x.section===section))throw Error('No executed navigation scenario for '+section);
}
 console.log('NAVIGATION AUDIT COVERAGE '+JSON.stringify({sections:requestedSections,executed}));
 return {failures,counts,controlResults,unavailable,executed};
}
