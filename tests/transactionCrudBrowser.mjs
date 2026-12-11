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
 await visible(page.getByRole('button',{name:'Бюджет',exact:true})).waitFor({state:'visible',timeout:60000});
 await visible(page.getByRole('button',{name:'Бюджет',exact:true})).click();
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
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-crud-test'],{stdio:'inherit',timeout:240000,env:{...process.env,VITE_MONEY_PILOT:'1'}});
 if(build.error||build.status!==0)throw new Error('Isolated CRUD production bundle build failed');
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-crud-test','--host','127.0.0.1','--port','4174','--strictPort'],{stdio:'inherit'});
 await waitServer();
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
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
  await open.click();
  await modal.getByText('Нет уведомлений',{exact:true}).waitFor({state:'visible'});
  await modal.getByRole('button',{name:'Закрыть',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  console.log('PASS RC-01 authenticated empty notifications, filter and reopen');
  const nav=b.getByRole('navigation',{name:'Основное меню',exact:true});
  const tabButton=name=>nav.getByRole('button',{name,exact:true});
  const tabPanel=id=>b.locator('[data-tab-panel="'+id+'"]');
  async function requireTab(id,name){
   await tabPanel(id).waitFor({state:'visible',timeout:15000});
   await nav.locator('button[aria-current="page"]').filter({visible:true}).and(tabButton(name)).waitFor({state:'visible',timeout:15000});
   assert.equal(await tabButton(name).getAttribute('aria-current'),'page','Expected selected tab '+name);
  }
  async function ensureBudget(){
   if(await tabButton('Бюджет').getAttribute('aria-current')!=='page')await tabButton('Бюджет').click();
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
    assert.notEqual(await tabButton('Обзор').getAttribute('aria-current'),'page','Navigation target must not already be selected');
    await tabButton('Обзор').click();
    await requireTab('overview','Обзор');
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
  await visible(b.getByRole('button',{name:'Бюджет',exact:true})).waitFor({state:'visible',timeout:60000});
  await visible(b.getByRole('button',{name:'Бюджет',exact:true})).click();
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
 await visible(a.getByRole('button',{name:'Добавить операцию',exact:true})).click();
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
 console.log('PASS TERRA offline draft retained and no attempted write');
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
 await visible(b.getByRole('button',{name:'Бюджет',exact:true})).waitFor({state:'visible',timeout:60000});
 await visible(b.getByRole('button',{name:'Бюджет',exact:true})).click();
 await edit(b,'QA переименовано').waitFor({state:'visible'});
 assert.equal((await rows.get()).size,1);
 console.log('PASS authenticated transaction CRUD, imported rename, real rules, two independent sessions, server reread and reload');

 // I-03: exercise the opt-in account UI with real authenticated emulator writes.
 // Preserve the original transaction CRUD fixture until its acceptance is complete.
 await family.collection('config').doc('settings').set({savingsAccountOpening:{amount:500,date:'2020-01-01'}},{merge:true});
 async function openMoneyFinance(page,name){
  const nav=page.locator('[data-money-pilot]').getByRole('navigation',{name:'Финансовая навигация'});
  const select=nav.getByRole('combobox',{name:'Финансовый раздел'});
  if(await select.isVisible())await select.selectOption({label:name});
  else await nav.getByRole('button',{name,exact:true}).click();
 }
 async function openMoneyAccounts(page){
  await page.goto(origin+'/?money=1',{waitUntil:'domcontentloaded'});
  const root=page.locator('[data-money-pilot]');
  await root.waitFor({state:'visible',timeout:60000});
  await openMoneyFinance(page,'Счета');
  const accounts=root.locator('[data-money-accounts]');
  await accounts.getByTestId('money-current-savings').waitFor({state:'visible',timeout:20000});
  return accounts;
 }
 const toCents=text=>Math.round(Number(text.replace(/[^\d,−-]/g,'').replace('−','-').replace(',','.'))*100);
 async function expectAccountAmount(page,id,cents){
  await page.waitForFunction(({id,cents})=>{
   const el=document.querySelector('[data-testid="'+id+'"]');
   if(!el||!el.textContent?.includes('₽'))return false;
   return Math.round(Number(el.textContent.replace(/[^\d,−-]/g,'').replace('−','-').replace(',','.'))*100)===cents;
  },{id,cents},{timeout:20000});
 }
 const accountA=await openMoneyAccounts(a);
 const accountB=await openMoneyAccounts(b);
 await expectAccountAmount(a,'money-current-savings',50000);
 await expectAccountAmount(b,'money-current-savings',50000);
 const baselineText=await accountA.getByTestId('money-main-balance').innerText();
 assert.match(baselineText,/₽/);
 const mainBefore=toCents(baselineText);
 assert.ok(Number.isSafeInteger(mainBefore));
 await expectAccountAmount(b,'money-main-balance',mainBefore);
 const transfers=()=>rows.where('savingsAccountScope','==','shared').get();
 assert.equal((await transfers()).size,0);
 async function createTransfer(direction,amount){
  await accountA.getByRole('button',{name:direction==='expense'?'Пополнить':'Снять',exact:true}).click();
  const dialog=a.getByRole('dialog',{name:'Новая операция',exact:true});
  await dialog.waitFor({state:'visible'});
  assert.equal(await dialog.getByLabel('Направление перевода').inputValue(),direction);
  await dialog.getByRole('textbox',{name:'Сумма операции'}).fill(amount);
  await save(a,false);
 }
 async function expectBoth(savings,main){
  for(const page of [a,b]){
   await expectAccountAmount(page,'money-current-savings',savings);
   await expectAccountAmount(page,'money-main-balance',main);
  }
 }
 await createTransfer('expense','123.45');
 const deposited=await transfers();
 assert.equal(deposited.size,1,'One deposit must create exactly one ledger document');
 const deposit=deposited.docs[0];
 const beforeEdit=deposit.data();
 assert.equal(beforeEdit.amount,123.45);
 assert.equal(beforeEdit.type,'expense');
 assert.equal(beforeEdit.memberId,'a');
 await expectBoth(62345,mainBefore-12345);
 const row=accountA.locator('[data-money-account-transfer="'+deposit.id+'"]');
 await row.getByRole('button').click();
 const editing=a.getByRole('dialog',{name:'Редактирование операции',exact:true});
 await editing.waitFor({state:'visible'});
 assert.equal(await editing.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'123.45');
 await editing.getByRole('textbox',{name:'Сумма операции'}).fill('150.25');
 await save(a,true);
 const edited=(await deposit.ref.get()).data();
 assert.equal(edited.amount,150.25);
 assert.equal(edited.type,'expense');
 assert.equal(edited.savingsAccountScope,'shared');
 assert.equal(edited.memberId,beforeEdit.memberId);
 assert.equal(edited.date,beforeEdit.date);
 assert.equal((await transfers()).size,1,'Editing must not duplicate a transfer');
 await expectBoth(65025,mainBefore-15025);
 await createTransfer('income','25.10');
 const afterWithdrawal=await transfers();
 assert.equal(afterWithdrawal.size,2);
 const withdrawal=afterWithdrawal.docs.find(doc=>doc.id!==deposit.id).data();
 assert.equal(withdrawal.type,'income');
 assert.equal(withdrawal.amount,25.10);
 assert.equal(withdrawal.memberId,'a');
 await expectBoth(62515,mainBefore-12515);
 await openMoneyAccounts(b);
 await expectAccountAmount(b,'money-current-savings',62515);
 await expectAccountAmount(b,'money-main-balance',mainBefore-12515);
 assert.equal((await rows.get()).size,3);
 console.log('PASS I-03 Money accounts deposit, edit without duplicate, withdrawal, opposite balances, second family member and server-backed reload');
 // I-04: reuse the authenticated emulator sessions and the existing goal modal.
 const ledgerBeforeGoals=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 const goalRef=family.collection('goals');
 async function openGoals(page){
  await openMoneyFinance(page,'Цели');
  const panel=page.locator('[data-money-goals]');
  await panel.waitFor({state:'visible'});
  return panel;
 }
 const goalsA=await openGoals(a),goalsB=await openGoals(b);
 async function assertGoalsRouteRetained(page,stage){
  // Wait for server-confirmed financial data after the write; never reopen the route.
  const root=page.locator('[data-money-pilot]');
  await root.waitFor({state:'visible',timeout:20000});
  const nav=root.getByRole('navigation',{name:'Финансовая навигация'});
  const select=nav.getByRole('combobox',{name:'Финансовый раздел'});
  const active=await select.isVisible()?await select.evaluate(el=>el.selectedOptions[0]?.textContent):await nav.locator('button[aria-current="page"]').innerText();
  assert.equal(active,'Цели',stage+': write reset the selected financial route');
  await root.locator('[data-money-goals]').waitFor({state:'visible',timeout:20000});
 }
 await goalsA.getByRole('button',{name:'Добавить цель',exact:true}).click();
 const createGoal=a.getByRole('dialog',{name:'Новая цель',exact:true});
 await createGoal.getByRole('textbox',{name:'Название цели'}).fill('QA Money отпуск');
 await createGoal.getByRole('spinbutton',{name:'Целевая сумма'}).fill('1000');
 await createGoal.getByRole('spinbutton',{name:'Накоплено'}).fill('125.55');
 await createGoal.getByRole('button',{name:'Создать цель',exact:true}).click();
 await createGoal.waitFor({state:'hidden',timeout:20000});
 const savedGoals=await goalRef.where('title','==','QA Money отпуск').get();
 assert.equal(savedGoals.size,1);
 const savedGoal=savedGoals.docs[0];
 assert.equal(savedGoal.data().currentAmount,125.55);
 assert.equal(savedGoal.data().targetAmount,1000);
 assert.equal(savedGoal.data().memberId,'a');
 const goalRowA=goalsA.locator('[data-money-goal="'+savedGoal.id+'"]');
 const goalRowB=goalsB.locator('[data-money-goal="'+savedGoal.id+'"]');
 await goalRowB.waitFor({state:'visible',timeout:20000});
 await assertGoalsRouteRetained(a,'create goal');
 await goalRowA.getByRole('button',{name:'Редактировать цель: QA Money отпуск',exact:true}).click();
 const editGoal=a.getByRole('dialog',{name:'Редактировать цель',exact:true});
 await editGoal.getByRole('textbox',{name:'Название цели'}).fill('QA Money отпуск новый');
 await editGoal.getByRole('button',{name:'Обновить цель',exact:true}).click();
 await editGoal.waitFor({state:'hidden',timeout:20000});
 const goalAfterEdit=(await savedGoal.ref.get()).data();
 assert.equal(goalAfterEdit.title,'QA Money отпуск новый');
 assert.equal(goalAfterEdit.currentAmount,125.55);
 assert.equal(goalAfterEdit.memberId,'a');
 await goalRowB.getByRole('heading',{name:'QA Money отпуск новый',exact:true}).waitFor({state:'visible',timeout:20000});
 await assertGoalsRouteRetained(a,'edit goal');
 await goalRowA.getByRole('button',{name:'Редактировать цель: QA Money отпуск новый',exact:true}).click();
 a.once('dialog',dialog=>dialog.accept());
 await editGoal.getByRole('button',{name:'Удалить цель',exact:true}).click();
 await editGoal.waitFor({state:'hidden',timeout:20000});
 assert.equal((await savedGoal.ref.get()).exists,false);
 await goalRowB.waitFor({state:'hidden',timeout:20000});
 await assertGoalsRouteRetained(a,'delete goal');
 assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBeforeGoals,'Goal CRUD must not rewrite the ledger');
 console.log('PASS I-04 Money goals create, edit, delete, retained route, two-member synchronization, unchanged ledger');
 // I-05: exercise existing debt manager via the Money route and real server snapshots.
 const debtRef=family.collection('debts');
 const ledgerBeforeDebt=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 async function openDebts(page){
  const root=page.locator('[data-money-pilot]');
  await openMoneyFinance(page,'Долги');
  const panel=root.locator('[data-money-debts]');
  await panel.getByRole('heading',{name:'Мои долги',exact:true}).waitFor({state:'visible'});
  return panel;
 }
 const debtA=await openDebts(a),debtB=await openDebts(b);
 await debtA.getByRole('button',{name:'Добавить долг',exact:true}).click();
 const newDebt=debtA.getByRole('dialog',{name:'Новый долг',exact:true});
 await newDebt.getByLabel('Название',{exact:true}).fill('QA Money кредит');
 await newDebt.getByLabel('Дата закрытия',{exact:true}).fill('2028-01-15');
 await newDebt.getByLabel('Общая сумма',{exact:true}).fill('1000.50');
 await newDebt.getByLabel('Выплачено',{exact:true}).fill('100.25');
 await newDebt.getByLabel('Месячный взнос',{exact:true}).fill('50.10');
 await newDebt.getByLabel('Дата взноса',{exact:true}).fill('2027-01-15');
 await newDebt.getByRole('button',{name:'Сохранить',exact:true}).click();
 await newDebt.waitFor({state:'hidden',timeout:20000});
 const createdDebts=await debtRef.where('name','==','QA Money кредит').get();
 assert.equal(createdDebts.size,1);
 const createdDebt=createdDebts.docs[0];
 assert.equal(createdDebt.data().totalAmount,1000.50);
 assert.equal(createdDebt.data().currentBalance,900.25);
 assert.equal(createdDebt.data().monthlyPayment,50.10);
 assert.equal(createdDebt.data().memberId,'a');
 for(const panel of [debtA,debtB])await panel.getByRole('heading',{name:'QA Money кредит',exact:true}).waitFor({state:'visible',timeout:20000});
 const debtCard=debtA.locator('article').filter({has:a.getByRole('heading',{name:'QA Money кредит',exact:true})});
 await debtCard.getByRole('button',{name:'Редактировать параметры долга',exact:true}).click();
 const editDebt=debtA.getByRole('dialog',{name:'Редактировать долг',exact:true});
 await editDebt.getByLabel('Название',{exact:true}).fill('QA Money кредит новый');
 await editDebt.getByRole('button',{name:'Сохранить',exact:true}).click();
 await editDebt.waitFor({state:'hidden',timeout:20000});
 const editedDebt=(await createdDebt.ref.get()).data();
 assert.equal(editedDebt.name,'QA Money кредит новый');
 assert.equal(editedDebt.currentBalance,900.25);
 for(const panel of [debtA,debtB])await panel.getByRole('heading',{name:'QA Money кредит новый',exact:true}).waitFor({state:'visible',timeout:20000});
 assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBeforeDebt,'Debt metadata edits must not rewrite transaction history');
 console.log('PASS I-05 Money debt route, create and edit through existing manager, retained route, two-member synchronization and unchanged ledger');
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
