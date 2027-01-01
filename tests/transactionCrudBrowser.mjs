import {localCrudBundle} from './localCrudBundle.mjs';
import {clickIslandRoute,openIslandManual} from './islandNavigation.mjs';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';

// Never connect to real accounts or to production data.
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw new Error('Requires isolated auth and Firestore emulators');
const admin=initializeApp({projectId:'demo-budget'},'crud-browser-'+randomUUID());
const db=getFirestore(admin);
const auth=getAuth(admin);
const origin='http://127.0.0.1:4174';
const id=randomUUID();
const fid='crud-'+id;
const password='emulator-only-password';
const users=await Promise.all(['a','b'].map(label=>auth.createUser({email:label+'-'+id+'@example.test',password,emailVerified:true,displayName:'QA '+label})));
const family=db.collection('families').doc(fid);
const rows=family.collection('transactions');
const date=new Date().toISOString();
const original={id:'imported',amount:123.45,type:'expense',category:'food',memberId:'a',userId:users[0].uid,date,note:'QA исходная операция',payee:'QA исходная операция',rawNote:'BANK ORIGINAL QA'};
await family.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'CRUD QA',budgetPolicy:'family'});
for(const [i,u] of users.entries()){
 await db.collection('users').doc(u.uid).set({familyId:fid,email:u.email});
 await family.collection('members').doc(i?'b':'a').set({id:i?'b':'a',userId:u.uid,name:i?'QA B':'QA A',color:'#4A7C59',isAdmin:!i});
 await family.collection('members').doc(u.uid).collection('config').doc('settings').set({defaultBudgetMode:'family',startTab:'overview',theme:'light'});
}
await family.collection('config').doc('settings').set({currency:'₽',familyName:'CRUD QA',initialBalance:5000});
await family.collection('categories').doc('food').set({id:'food',label:'Продукты',color:'#4A7C59',icon:'tag',transactionType:'expense'});
await rows.doc(original.id).set(original);
let server,browser;
const visible=(locator)=>locator.filter({visible:true}).first();
const heading=(page,name)=>page.getByRole('heading',{name,exact:true});
const edit=(page,title)=>visible(page.getByRole('button',{name:'Редактировать операцию: '+title,exact:true}));
const nameField=(page)=>page.getByRole('textbox',{name:'Название в истории',exact:true});
async function waitServer(){
 for(let i=0;i<80;i++){
  try{if((await fetch(origin,{signal:AbortSignal.timeout(1500)})).ok)return;}catch{}
  await new Promise(r=>setTimeout(r,500));
 }
 throw new Error('CRUD Vite server did not start');
}
async function openUser(user,viewport){
 const page=await browser.newPage({viewport,serviceWorkers:'block',hasTouch:viewport.width<768,timezoneId:'America/Los_Angeles'});
 // These are disposable emulator users only; report errors, never tokens or request bodies.
 page.on('pageerror',error=>console.error('CRUD page error:',error.message));
 page.on('console',message=>{
  if(message.type()==='error'||message.type()==='warning')console.error('CRUD browser:',message.text().slice(0,1000));
 });
 page.on('response',response=>{
  const url=new URL(response.url());
  if(['127.0.0.1','localhost'].includes(url.hostname)&&response.status()>=400)
   console.error('CRUD HTTP:',url.origin,url.pathname,response.status());
 });
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  // API routes require real integrations, not the isolated client test.
  const allowed=(url.origin===origin&&!url.pathname.startsWith('/api/'))||['http://127.0.0.1:8080','http://127.0.0.1:9099'].includes(url.origin)||
   (req.method()==='GET'&&['https://fonts.googleapis.com','https://fonts.gstatic.com'].includes(url.origin));
  return allowed?route.continue():route.abort();
 });
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 await page.getByPlaceholder('например: alexander или family1').fill(user.email);
 await page.locator('input[type=password]').fill(password);
 const signed=page.waitForResponse(r=>r.url().startsWith('http://127.0.0.1:9099/')&&r.url().includes('accounts:signInWithPassword')&&r.request().method()==='POST',{timeout:30000});
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 const result=await signed;
 const identity=await result.json();
 assert.equal(result.ok(),true,'Emulator sign-in failed');
 assert.equal(identity.localId,user.uid,'Browser did not authenticate the expected disposable user');
 console.log('PASS isolated emulator sign-in at '+viewport.width+'px');
 // The bank-import readiness flag depends on unrelated category restoration.
 // Gate this CRUD scenario on the actual authenticated UI and stored record.
 await clickIslandRoute(page,'Бюджет');
 await edit(page,original.note).waitFor({state:'visible',timeout:20000});
 return page;
}
async function save(page,editing){
 const button=page.getByRole('button',{name:editing?'Сохранить изменения':'Добавить операцию',exact:true}).filter({visible:true}).last();
 await button.click();
 // An actual failure must fail CI; never close the form on behalf of the app.
 try{
  await heading(page,editing?'Редактирование операции':'Новая операция').waitFor({state:'hidden',timeout:20000});
 }catch(error){
  const alerts=await page.getByRole('alert').allTextContents();
  console.error('CRUD save failed:',alerts.join(' | '));
  throw error;
 }
}
try{
 // Build once and serve immutable assets: the previous Vite dev server logged
 // optimized dependency changes and reloaded during the second user's sign-in.
 const bundle=localCrudBundle();
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir',bundle,'--host','127.0.0.1','--port','4174','--strictPort'],{stdio:'inherit'});
 await waitServer();
 browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844});
 const b=await openUser(users[1],{width:1440,height:900});
 let notificationFailure=false;
 try{
  const open=visible(b.getByRole('button',{name:'Уведомления',exact:true}));
  await open.click();
  const modal=b.getByRole('dialog',{name:'Уведомления',exact:true});
  await modal.getByText('Нет уведомлений',{exact:true}).waitFor({state:'visible'});
  assert.equal(await modal.getByRole('button',{name:'Прочитать все',exact:true}).isDisabled(),true);
  await modal.getByRole('button',{name:'Закрыть',exact:true}).focus();
  await b.keyboard.press('Shift+Tab');
  assert.equal(await modal.getByRole('button',{name:'Новые 0',exact:true}).evaluate(el=>document.activeElement===el),true,'Focus must wrap to last control');
  await b.keyboard.press('Tab');
  assert.equal(await modal.getByRole('button',{name:'Закрыть',exact:true}).evaluate(el=>document.activeElement===el),true,'Focus must wrap to first control');
  const unread=modal.getByRole('button',{name:'Новые 0',exact:true});
  await unread.click();
  assert.equal(await unread.getAttribute('aria-pressed'),'true');
  await modal.getByText('Нет новых уведомлений',{exact:true}).waitFor({state:'visible'});
  await modal.getByRole('button',{name:'Закрыть',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  // The dialog is logically closed immediately; wait for its real retained
  // .30s exit owner to detach before asserting a genuinely fresh all filter.
  await b.locator('[data-solis-portal].solis-notification-overlay').waitFor({state:'detached',timeout:2000});
  await open.click();
  await modal.getByText('Нет уведомлений',{exact:true}).waitFor({state:'visible'});
  assert.equal(await modal.getByRole('button',{name:'Все 0',exact:true}).getAttribute('aria-pressed'),'true','Fresh open must reset the actual all filter');
  await modal.getByRole('button',{name:'Закрыть',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  console.log('PASS RC-01 authenticated empty notifications, filter and reopen');
  const nav=b.getByRole('navigation',{name:'Основная навигация',exact:true});
  const tabButton=name=>nav.locator('[data-solis-hub-button="'+(name==='Бюджет'?'finance':'overview')+'"]');
  const tabPanel=id=>b.locator('[data-tab-panel="'+id+'"]');
  async function requireTab(id,name){
   await tabPanel(id).waitFor({state:'visible',timeout:15000});
   await b.locator('[data-solis-shell][data-solis-hub="'+(id==='budget'?'finance':'overview')+'"][data-solis-section="'+(id==='budget'?'dashboard':'overview')+'"][data-solis-active-tab="'+id+'"]').waitFor({state:'visible',timeout:15000});
   await nav.locator('button[aria-current="page"]').filter({visible:true}).and(tabButton(name)).waitFor({state:'visible',timeout:15000});
   assert.equal(await tabButton(name).getAttribute('aria-current'),'page','Expected selected tab '+name);
  }
  async function ensureBudget(){
   await clickIslandRoute(b,'Бюджет');
   await requireTab('budget','Бюджет');
   await tabPanel('overview').waitFor({state:'hidden',timeout:15000});
  }
  // Long-lived test feedback uses the actual Sonner instance from the isolated app bundle.
  // Check both a real modal entry and an actual tab change, without waiting for natural expiry.
  for(const kind of ['error','warning','action']){
   const important='QA feedback '+kind;
   const passive='QA passive '+kind;
   const passiveTab='QA tab passive '+kind;
   const ids=[important,passive,passiveTab];
   const importantToast=b.locator('[data-sonner-toast]').filter({hasText:important});
   const passiveToast=b.locator('[data-sonner-toast]').filter({hasText:passive});
   const passiveTabToast=b.locator('[data-sonner-toast]').filter({hasText:passiveTab});
   let phase='prepare-budget';
   const snapshot=()=>b.evaluate(ids=>window.__budgetCrudTest.feedbackState(ids),ids);
   try{
    await ensureBudget();
    phase='modal';
    await b.evaluate(({kind,important,passive})=>{window.__budgetCrudTest.feedback(kind,important);window.__budgetCrudTest.feedback('success',passive);},{kind,important,passive});
    await importantToast.waitFor({state:'visible'});
    await passiveToast.waitFor({state:'visible'});
    const beforeModal=await snapshot();
    assert.ok(beforeModal.active.includes(important),'Important feedback missing from Sonner store');
    assert.deepEqual(beforeModal.passive,[passive],'Unexpected passive feedback classification before modal entry');
    await open.click();await modal.waitFor({state:'visible'});
    await passiveToast.waitFor({state:'hidden',timeout:1500});
    assert.equal(await importantToast.isVisible(),true,'Important feedback lost on modal entry: '+kind);
    await modal.getByRole('button',{name:'Закрыть',exact:true}).click();await modal.waitFor({state:'hidden'});
    phase='tab-prepare';
    await requireTab('budget','Бюджет');
    await tabPanel('overview').waitFor({state:'hidden',timeout:15000});
    await b.evaluate(id=>window.__budgetCrudTest.feedback('success',id),passiveTab);
    await passiveTabToast.waitFor({state:'visible'});
    const beforeTab=await snapshot();
    assert.ok(beforeTab.active.includes(important),'Important feedback missing before tab change');
    assert.deepEqual(beforeTab.passive,[passiveTab],'Unexpected passive feedback classification before tab change');
    phase='tab-transition';
    assert.equal(await tabButton('Бюджет').getAttribute('aria-current'),'page','Navigation source must be Budget');
    assert.notEqual(await tabButton('Фокус').getAttribute('aria-current'),'page','Navigation target must not already be selected');
    await clickIslandRoute(b,'Фокус');
    await requireTab('overview','Фокус');
    await tabPanel('budget').waitFor({state:'hidden',timeout:15000});
    console.log('PASS F-04 actual Budget to Overview transition '+kind);
    phase='tab-feedback';
    await passiveTabToast.waitFor({state:'hidden',timeout:1500});
    assert.equal(await importantToast.isVisible(),true,'Important feedback lost on tab change: '+kind);
    if(kind==='action')assert.equal(await importantToast.getByRole('button',{name:'Проверить'}).isVisible(),true);
    phase='return-budget';
    await ensureBudget();
   }catch(error){
    const state=await snapshot().catch(()=>null);
    const dom=await b.locator('[data-sonner-toast]').evaluateAll((nodes,ids)=>nodes.flatMap(node=>{
     const title=node.querySelector('[data-title]')?.textContent;
     return ids.includes(title)?[{title,type:node.getAttribute('data-type'),removed:node.getAttribute('data-removed')}]:[];
    }),ids).catch(()=>null);
    const navigation=await b.evaluate(()=>{
     const visible=node=>Boolean(node.getClientRects().length)&&getComputedStyle(node).visibility!=='hidden';
     return {
      selected:[...document.querySelectorAll('nav button[aria-current="page"]')].filter(visible).map(node=>node.getAttribute('aria-label')),
      panels:[...document.querySelectorAll('[data-tab-panel]')].filter(visible).map(node=>node.getAttribute('data-tab-panel'))
     };
    }).catch(()=>null);
    console.error('F-04 feedback diagnostic',JSON.stringify({kind,phase,state,dom,navigation}));
    throw error;
   }finally{
    await b.evaluate(ids=>ids.forEach(id=>window.__budgetCrudTest.clearFeedback(id)),ids);
   }
  }
  console.log('PASS F-04 important error, warning and action feedback survives modal and tab changes');
 }catch(error){
  notificationFailure=true;
  console.error('FAIL RC-01 notifications:',String(error?.message??error).slice(0,500));
  await b.reload({waitUntil:'domcontentloaded'});
  await clickIslandRoute(b,'Бюджет');
  await edit(b,original.note).waitFor({state:'visible',timeout:20000});
 }

 // U + R: rename a bank-imported expense from the second account. Verify
 // the actual Firestore document and the first user's subscribed UI.
 await edit(b,original.note).click();
 await nameField(b).fill('QA переименовано');
 await save(b,true);
 let stored=(await rows.doc(original.id).get()).data();
 assert.equal(stored.note,'QA переименовано');
 for(const key of ['amount','type','category','memberId','userId','date','rawNote'])assert.equal(stored[key],original[key],key);
 await edit(a,'QA переименовано').waitFor({state:'visible',timeout:20000});
 await edit(a,'QA переименовано').click();
 assert.equal(await nameField(a).inputValue(),'QA переименовано');
 await a.getByRole('button',{name:'Закрыть модальное окно'}).click();
 // SDK-level permission rejection: a real authenticated client attempts a write
 // to an unrelated, nonexistent family. No production network or data is involved.
 const deniedFamily='denied-'+randomUUID();
 assert.equal(await a.evaluate(id=>window.__budgetCrudTest.deniedWrite(id),deniedFamily),'permission-denied');
 assert.equal((await db.collection('families').doc(deniedFamily).collection('transactions').doc('qa-denied').get()).exists,false);
 console.log('PASS RC-13 actual denied Firestore write leaves no server document (SDK-level)');
 // Read recovery: a real second-account UI mutation while the first SDK is offline.
 // Restore the original note via the same UI to keep subsequent assertions unchanged.
 await a.evaluate(()=>window.__budgetCrudTest.network(false));
 try{
  await a.context().setOffline(true);
  await a.waitForFunction(()=>navigator.onLine===false);
  await edit(b,'QA переименовано').click();
  await nameField(b).fill('QA восстановление сети');await save(b,true);
  assert.equal((await rows.doc(original.id).get()).data().note,'QA восстановление сети');
 }finally{
  await a.context().setOffline(false);
  await a.evaluate(()=>window.__budgetCrudTest.network(true));
 }
 await edit(a,'QA восстановление сети').waitFor({state:'visible',timeout:30000});
 await edit(b,'QA восстановление сети').click();await nameField(b).fill('QA переименовано');await save(b,true);
 await edit(a,'QA переименовано').waitFor({state:'visible',timeout:30000});
 console.log('PASS RC-02/03 reconnect resubscribes to another account changes without reload');
 // C + R: create a new expense on mobile and confirm it in the other session.
 await openIslandManual(a);
 await heading(a,'Новая операция').waitFor({state:'visible'});
 const form=a.getByRole('dialog',{name:'Новая операция'});
 const amount=form.getByRole('textbox',{name:'Сумма операции'});
 // Regression: YYYY-MM-DD must not be interpreted as UTC by the editor.
 // Both authenticated browsers use the same negative UTC offset.
 assert.equal(await a.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone),'America/Los_Angeles');
 const localDay=(page,value)=>page.evaluate(value=>{
  const d=value?new Date(value):new Date();
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 },value);
 const selectedDay=await localDay(a,null);
 const dateField=form.getByLabel('Дата операции',{exact:true});
 await dateField.fill(selectedDay);
 assert.equal(await dateField.inputValue(),selectedDay);
 const displayDate=await a.evaluate(day=>new Date(day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}),selectedDay);
 await dateField.locator('..').getByText(displayDate,{exact:true}).waitFor({state:'visible'});
 await nameField(a).fill('QA новая операция');
 // Malformed pasted text must never silently become a different valid amount.
 const countBefore=(await rows.get()).size;
 for(const invalid of ['12abc','0x10','1e3','1.234','0']){
  await amount.fill(invalid);
  assert.equal(await amount.inputValue(),invalid,'Invalid input must remain visible for correction');
  await form.getByRole('button',{name:'Добавить операцию',exact:true}).click();
  await form.getByRole('alert').waitFor({state:'visible'});
  assert.equal(await nameField(a).inputValue(),'QA новая операция');
  assert.equal((await rows.get()).size,countBefore,'Invalid amount created a record');
 }
 await amount.fill('45,67');
 // Offline before submit: no request, no persisted mutation, preserve open form.
 await a.context().setOffline(true);
 try{
  await a.waitForFunction(()=>navigator.onLine===false);
  await form.getByRole('button',{name:'Добавить операцию',exact:true}).click();
  await form.getByRole('alert').filter({hasText:'Операция не отправлена'}).waitFor({state:'visible'});
  assert.equal(await amount.inputValue(),'45,67');
  assert.equal(await nameField(a).inputValue(),'QA новая операция');
  assert.equal((await rows.get()).size,countBefore,'Offline preflight must not write');
 }finally{
  await a.context().setOffline(false);
 }
 await a.waitForFunction(()=>navigator.onLine===true);
 // Connectivity alone does not establish a confirmed family/financial read.
 // D03 intentionally exposes no cached member identity while the snapshot is stale.
 // Keep the SAME open draft until both authoritative UI gates recover.
 await a.locator('[data-financial-state]').filter({visible:true}).waitFor({state:'hidden',timeout:30000});
 const confirmedAssignee=form.getByRole('button',{name:'Исполнитель',exact:true}).getByText('QA A',{exact:true});
 await confirmedAssignee.waitFor({state:'visible',timeout:30000});
 await form.getByRole('button',{name:'Выбрать категорию',exact:true}).getByText('Продукты',{exact:true}).waitFor({state:'visible',timeout:30000});
 // The existing draft and selected local date survive recovery; no implicit save.
 assert.equal(await amount.inputValue(),'45,67');
 assert.equal(await nameField(a).inputValue(),'QA новая операция');
 assert.equal(await dateField.inputValue(),selectedDay);
 assert.equal((await rows.get()).size,countBefore,'Reconnect must not submit the retained draft');
 assert.equal((await rows.where('note','==','QA новая операция').get()).size,0,'Reconnect must not create the draft operation');
 console.log('PASS TERRA offline draft retained and no attempted write; confirmed financial data, assignee and category restored');
 // Two programmatic clicks in the same event loop exercise the synchronous guard.
 await form.getByRole('button',{name:'Добавить операцию',exact:true}).evaluate(button=>{button.click();button.click();});
 await form.waitFor({state:'hidden',timeout:20000});
 console.log('PASS transaction form rejects malformed paste without losing draft, comma amount and duplicate click');
 const created=await rows.where('note','==','QA новая операция').get();
 assert.equal(created.size,1,'exactly one expense must be stored');
 const createdRef=created.docs[0].ref;
 const createdData=created.docs[0].data();
 assert.equal(createdData.amount,45.67);
 assert.equal(await localDay(a,createdData.date),selectedDay,'Saved Firestore date must match the selected local day');
 console.log('PASS BUD-17 editor displays and persists selected local date in America/Los_Angeles');
 await edit(b,'QA новая операция').waitFor({state:'visible',timeout:20000});
 // Update the amount then read from Firestore; reopen via the mobile UI.
 await edit(b,'QA новая операция').click();
 assert.equal(await b.getByLabel('Дата операции',{exact:true}).inputValue(),selectedDay);
 await b.getByRole('textbox',{name:'Сумма операции'}).fill('56.78');
 await save(b,true);
 const updatedData=(await createdRef.get()).data();
 assert.equal(updatedData.amount,56.78);
 assert.equal(updatedData.date,createdData.date,'Amount-only edit must preserve the exact persisted timestamp');
 console.log('PASS BUD-17 other family member sees the selected day and preserves timestamp during edit');
 await a.waitForFunction(()=>Array.from(document.querySelectorAll('button[aria-label="Редактировать операцию: QA новая операция"]')).some(el=>el.getClientRects().length&&/56[,.]78/.test(el.textContent)),null,{timeout:20000});
 await edit(a,'QA новая операция').click();
 assert.equal(await a.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'56.78');
 // D + R: delete with explicit confirmation and confirm both subscriptions.
 await a.getByRole('button',{name:'Удалить операцию',exact:true}).click();
 await a.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await heading(a,'Редактирование операции').waitFor({state:'hidden'});
 assert.equal((await createdRef.get()).exists,false);
 await edit(b,'QA новая операция').waitFor({state:'hidden'});
 // Real bank-like duplicates are distinct document IDs, never merged by fuzzy matching.
 const originalBefore=(await rows.doc(original.id).get()).data();
 const duplicateRef=rows.doc('alfa_'+'a'.repeat(40));
 await duplicateRef.set({...originalBefore,id:duplicateRef.id,note:'QA дублированный расход',payee:'QA дублированный расход'});
 await edit(a,'QA дублированный расход').waitFor({state:'visible',timeout:20000});
 await edit(b,'QA дублированный расход').waitFor({state:'visible',timeout:20000});
 // Leave a stale editor on the second account while the first deletes the selected copy.
 await edit(b,'QA дублированный расход').click();
 await heading(b,'Редактирование операции').waitFor({state:'visible'});
 await edit(a,'QA дублированный расход').click();
 await a.getByRole('button',{name:'Удалить операцию',exact:true}).click();
 await a.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await heading(a,'Редактирование операции').waitFor({state:'hidden',timeout:20000});
 assert.equal((await duplicateRef.get()).exists,false);
 assert.deepEqual((await rows.doc(original.id).get()).data(),originalBefore,'Deleting a duplicate must preserve the original document');
 await b.getByRole('button',{name:'Удалить операцию',exact:true}).click();
 await b.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await heading(b,'Редактирование операции').waitFor({state:'hidden',timeout:20000});
 assert.equal((await duplicateRef.get()).exists,false);
 assert.deepEqual((await rows.doc(original.id).get()).data(),originalBefore);
 await edit(b,'QA дублированный расход').waitFor({state:'hidden'});
 console.log('PASS delete selected bank-like duplicate, preserve original, stale second-account editor reconciles server absence');
 // Persistence across reload is mandatory, not just optimistic React state.
 await b.reload({waitUntil:'domcontentloaded'});
 await clickIslandRoute(b,'Бюджет');
 await edit(b,'QA переименовано').waitFor({state:'visible'});
 assert.equal((await rows.get()).size,1);
 console.log('PASS authenticated transaction CRUD, imported rename, real rules, two independent sessions, server reread and reload');
 if(notificationFailure)process.exitCode=1;
}catch(error){
 for(const context of browser?.contexts()??[])for(const page of context.pages()){
  console.error('CRUD failure visible UI:',(await page.locator('body').innerText().catch(()=>'' )).slice(0,2500));
 }
 throw error;
}finally{
 await browser?.close();
 server?.kill();
 await deleteApp(admin);
}
