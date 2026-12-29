import {openIslandManual} from './islandNavigation.mjs';
import {localCrudBundle} from './localCrudBundle.mjs';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';

// Never run without both specifically configured local emulators.
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw new Error('Requires isolated localhost auth and Firestore emulators');
const admin=initializeApp({projectId:'demo-budget'},'warm-stage10-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4288';
const id=randomUUID(),fid='warm-stage10-'+id,password='emulator-only-password';
const users=await Promise.all(['a','b'].map(label=>auth.createUser({email:label+'-'+id+'@example.test',password,emailVerified:true,displayName:'QA '+label})));
const family=db.collection('families').doc(fid),rows=family.collection('transactions'),shared=family.collection('config').doc('settings');
const personal=users.map(u=>family.collection('members').doc(u.uid).collection('config').doc('settings'));
const date=new Date().toISOString(),now=new Date(),dateAt=(offset,day)=>new Date(now.getFullYear(),now.getMonth()+offset,day,12).toISOString();
await family.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'Warm isolated QA',budgetPolicy:'family'});
for(const [i,u] of users.entries()){
 await db.collection('users').doc(u.uid).set({familyId:fid,email:u.email});
 await family.collection('members').doc(i?'b':'a').set({id:i?'b':'a',userId:u.uid,name:i?'QA B':'QA A',color:'#4A7C59',isAdmin:!i});
 await personal[i].set({defaultBudgetMode:'family',startTab:'overview',theme:'light',personalMonthlyBudget:100+i});
}
await shared.set({currency:'₽',familyName:'Warm isolated QA',initialBalance:1000.10,targetMonthlyBudget:20,mandatoryExpenses:[{id:'p-rent',name:'QA rent',amount:20,day:31,keywords:['QA rent']}],enableSmartReserve:false,manualReservedAmount:100.17,savingsRate:0});
for(const [category,label,type] of [['food','Продукты','expense'],['salary','Зарплата','income']])await family.collection('categories').doc(category).set({id:category,label,color:'#4A7C59',icon:'tag',transactionType:type});
await family.collection('categories').doc('coffee').set({id:'coffee',label:'Кофе',parentId:'food',color:'#4A7C59',icon:'tag',transactionType:'expense'});
 await family.collection('categories').doc('rent').set({id:'rent',label:'Жильё',color:'#4A7C59',icon:'home',transactionType:'expense'});
 for(const [rowId,amount,type,category,transfer] of [['income',100.20,'income','salary',false],['expense',10.11,'expense','food',false],['small',.20,'expense','food',false],['transfer-out',5.01,'expense','food',true],['transfer-in',1.01,'income','salary',true]]){
 await rows.doc(rowId).set({id:rowId,amount,type,category,memberId:'a',userId:users[0].uid,date,note:'QA исходная '+rowId,...(transfer?{savingsAccountScope:'shared'}:{})});
}
await rows.doc('partial').set({id:'partial',amount:4.50,type:'expense',category:'rent',memberId:'a',userId:users[0].uid,date:dateAt(0,1),note:'QA rent',linkedExpenseId:'p-rent'});
await rows.doc('child').set({id:'child',amount:.01,type:'expense',category:'coffee',memberId:'b',userId:users[1].uid,date:dateAt(0,1),note:'QA coffee'});
await rows.doc('prior').set({id:'prior',amount:2.01,type:'expense',category:'food',memberId:'a',userId:users[0].uid,date:dateAt(-1,1),note:'QA prior'});
const visible=l=>l.filter({visible:true}).first();
const root=page=>page.getByTestId('overview-scroll-container');
const exact=page=>visible(root(page).locator('.terra-overview-main-amount')).locator('[data-warm-money-value]');
const toggle=page=>visible(root(page).getByTestId('warm-limit-toggle'));
const panel=page=>visible(root(page).getByTestId('warm-limit-panel'));
const amount=page=>page.getByRole('textbox',{name:'Сумма операции',exact:true});
const edit=(page,title)=>visible(page.getByRole('button',{name:'Редактировать операцию: '+title,exact:true}));
const results={checks:[],frames:[]};
let server,browser,modifiedRules=false;
const originalRules=await readFile('firestore.rules','utf8');
await mkdir('artifacts/warm-stage10-emulator',{recursive:true});
async function settleDisclosure(page){
 await page.waitForFunction(()=>[...document.querySelectorAll('.warm-limit-editor')].filter(e=>e.getBoundingClientRect().width>0).every(editor=>{
  const shell=editor.querySelector('.warm-limit-shell');if(!shell)return true;
  const r=shell.getBoundingClientRect();
  if(shell.dataset.open==='false')return r.height<=1;
  const content=shell.querySelector('.warm-limit-panel'),actions=shell.querySelector('.warm-limit-actions');
  return content&&actions&&r.height>=content.getBoundingClientRect().height-1&&actions.getBoundingClientRect().bottom<=r.bottom+1;
 }),null,{timeout:5000});
}
const shot=async(page,name)=>{

 await page.screenshot({path:'artifacts/warm-stage10-emulator/'+name+'.png',animations:'allow'});
};
const record=(name,value)=>{results.checks.push({name,value,status:'PASS'});console.log('PASS '+name+' '+JSON.stringify(value));};
const docs=async()=>Object.fromEntries((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
async function waitServer(){
 for(let i=0;i<80;i++){try{if((await fetch(origin,{signal:AbortSignal.timeout(1500)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}
 throw Error('Vite emulator bundle unavailable');
}
async function openUser(user,viewport){
 const context=await browser.newContext({viewport,serviceWorkers:'block',hasTouch:viewport.width<768,timezoneId:'Europe/Moscow',reducedMotion:'no-preference'});
 const page=await context.newPage();
 await page.addInitScript(()=>{window.__feedback={vibrations:[],oscillators:0,contexts:0};Object.defineProperty(navigator,'vibrate',{configurable:true,value:p=>{window.__feedback.vibrations.push(p);return true;}});const Real=window.AudioContext;window.AudioContext=class extends Real{constructor(...a){super(...a);window.__feedback.contexts++;}createOscillator(){window.__feedback.oscillators++;return super.createOscillator();}};});
 page.on('pageerror',error=>console.error('QA browser error',error.message));
 await page.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   const allowed=(u.origin===origin&&!u.pathname.startsWith('/api/'))||['http://127.0.0.1:8080','http://127.0.0.1:9099'].includes(u.origin);
   return allowed?route.continue():route.abort();
 });
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 await page.getByPlaceholder('например: alexander или family1').fill(user.email);
 await page.locator('input[type=password]').fill(password);
 const signed=page.waitForResponse(r=>r.url().startsWith('http://127.0.0.1:9099/')&&r.url().includes('accounts:signInWithPassword')&&r.request().method()==='POST',{timeout:30000});
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 const response=await signed;assert.ok(response.ok());assert.equal((await response.json()).localId,user.uid);
 await root(page).waitFor({state:'visible',timeout:60000});
 await exact(page).waitFor({state:'attached'});
 return page;
}
const waitExact=async(page,value)=>{await page.waitForFunction(value=>[...document.querySelectorAll('.terra-overview-main-amount [data-warm-money-value]')].some(e=>e.textContent===value),value,{timeout:20000});assert.equal(await exact(page).textContent(),value);};
async function setRules(content){
 const r=await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-budget:securityRules',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({ignore_errors:false,rules:{files:[{name:'security.rules',content}]}})});
 assert.ok(r.ok,'emulator test rule load failed');const body=await r.json();assert.ok(!body.issues?.some(issue=>issue.severity==='ERROR'),JSON.stringify(body.issues));
}

const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function holdWrite(page,marker){
 let release,observed;
 const signal=new Promise(resolve=>{observed=resolve;});
 const gate=new Promise(resolve=>{release=resolve;});
 const predicate=url=>url.origin==='http://127.0.0.1:8080'&&(url.pathname.includes('/Write/channel')||url.pathname.includes(':commit')||url.pathname.endsWith('/Commit'));
 let seen=false;
 const handler=async route=>{
  const req=route.request(),raw=req.postData()||'';
  let text=raw;try{text=decodeURIComponent(raw);}catch{}
  if(!seen&&req.method()==='POST'&&text.includes(marker)){
    seen=true;observed();await gate;await route.fallback();
  }else await route.fallback();
 };
 await page.route(predicate,handler);
 return {wait:()=>Promise.race([signal,new Promise((_,reject)=>setTimeout(()=>reject(Error('Matching isolated Firestore Write not observed: '+marker)),10000))]),release:async()=>{release();}};
}






const ledgerBefore=await docs(),sharedBefore=(await shared.get()).data(),bBefore=(await personal[1].get()).data();
const waitDoc=async(ref,predicate)=>{for(let i=0;i<80;i++){const value=(await ref.get()).data();if(predicate(value))return value;await pause(125);}throw Error('Settings doc did not converge');};
const open=async(page)=>{await visible(page.getByRole('button',{name:page.viewportSize().width<768?'Настройки и профиль':'Настройки',exact:true})).click();const modal=page.getByRole('dialog',{name:'Настройки',exact:true});await modal.waitFor();await pause(400);return modal;};
const select=async(modal,id)=>{const mobile=modal.locator('[aria-label="Назад"]').filter({visible:true});if(await mobile.count())await mobile.click();await visible(modal.locator('[data-settings-nav='+id+']')).click();await modal.locator('[data-settings-section='+id+']').waitFor({state:'visible'});};
try{
 const fixtureDir=localCrudBundle();
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir',fixtureDir,'--host','127.0.0.1','--port','4288','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});
 if(process.argv.includes('--category-move-only')){
  const coffee=family.collection('categories').doc('coffee'),original=(await coffee.get()).data();
  const openMove=async(page,parent)=>{
   await openIslandManual(page);const f=page.getByRole('dialog',{name:'Новая операция'});await f.waitFor();await f.getByRole('button',{name:'Выбрать категорию'}).click();const picker=page.getByRole('dialog',{name:'Выбор категории'});await picker.waitFor();const accordion=picker.getByRole('button',{name:parent,exact:true});if(await accordion.getAttribute('aria-expanded')==='false'){await accordion.focus();await page.keyboard.press('Space');}const move=picker.getByRole('button',{name:'Перенести подкатегорию: Кофе'});await move.focus();await page.keyboard.press('Enter');const dialog=page.getByRole('dialog',{name:'Перенос подкатегории'});await dialog.waitFor();return {dialog,picker,f};
  };
  const m=await openMove(a,'Продукты');const hold=await holdWrite(a,'"coffee"');const target=m.dialog.getByRole('button',{name:'Жильё',exact:true});await target.click();await hold.wait();assert.equal(await m.dialog.getAttribute('aria-busy'),'true');assert.equal(await target.isDisabled(),true);assert.equal((await coffee.get()).data().parentId,'food');assert.equal(await a.getByText('Подкатегория "Кофе" перенесена в "Жильё"',{exact:true}).count(),0);await a.keyboard.press('Escape');assert.equal(await m.dialog.isVisible(),true);await hold.release();await m.dialog.waitFor({state:'hidden'});await waitDoc(coffee,d=>d.parentId==='rent');assert.deepEqual(await docs(),ledgerBefore);await shot(a,'category-move-confirmed-390');record('actual subcategory held ACK, no close/success/duplicate before ack, same id and ledger unchanged',{});
  const d=await openMove(b,'Жильё');const deny=originalRules.replace("allow read, write: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders'];","allow read: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders']; allow write: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','chat','messages','shoppingLists','reminders'];");assert.notEqual(deny,originalRules);await setRules(deny);modifiedRules=true;
  const returnTarget=d.dialog.getByRole('button',{name:'Продукты',exact:true});await returnTarget.click();await d.dialog.getByRole('alert').waitFor({state:'visible'});assert.equal(await d.dialog.isVisible(),true);assert.equal((await coffee.get()).data().parentId,'rent');await shot(b,'category-move-denied-1366');await setRules(originalRules);modifiedRules=false;await returnTarget.click();await d.dialog.waitFor({state:'hidden'});await waitDoc(coffee,v=>v.parentId==='food');assert.deepEqual((await coffee.get()).data(),original);assert.deepEqual(await docs(),ledgerBefore);record('desktop actual permission-denied move keeps dialog and canonical original parent, retry confirmed same id and exact unchanged ledger',{});results.status='PASS';
 }else{const ma=await open(a),mb=await open(b);await select(ma,'appearance');await select(mb,'appearance');
 await ma.getByRole('switch',{name:'Звуки интерфейса'}).click();await ma.getByRole('switch',{name:'Виброотклик'}).click();assert.equal(await mb.getByRole('switch',{name:'Звуки интерфейса'}).getAttribute('aria-checked'),'false');const warmkey='budget:warm-feedback:'+JSON.stringify([users[0].uid,fid]);assert.equal(await a.evaluate(key=>JSON.parse(localStorage.getItem(key)).soundEnabled,warmkey),true);assert.equal(await b.evaluate(key=>localStorage.getItem(key),warmkey),null);
 await ma.getByRole('button',{name:'Светлая',exact:true}).click();await pause(150);assert.equal((await personal[0].get()).data().theme,'light');assert.equal(await a.evaluate(()=>window.__feedback.oscillators),0);const hold=await holdWrite(a,'"theme"');await ma.getByRole('button',{name:'Тёмная',exact:true}).click();await hold.wait();assert.equal((await personal[0].get()).data().theme,'light');const pre=await a.evaluate(()=>window.__feedback);assert.equal(pre.oscillators,0);await visible(ma.getByRole('button',{name:'Закрыть настройки'})).click();await ma.getByRole('alert').filter({hasText:'Сначала сохраните'}).waitFor();await hold.release();await waitDoc(personal[0],d=>d.theme==='dark');await a.waitForFunction(()=>window.__feedback.oscillators>=2);const post=await a.evaluate(()=>window.__feedback);assert.equal(post.oscillators,2);assert.equal(post.vibrations.length,1);assert.equal((await personal[1].get()).data().theme,'light');record('actual settings held ACK, no pre-ACK feedback, same-account device preferences, other user unchanged',{pre,post});await shot(a,'theme-confirmed');
 const denied=originalRules.replace("request.resource.data.diff(resource.data).affectedKeys().hasOnly(personalKeys())","request.resource.data.diff(resource.data).affectedKeys().hasOnly(personalKeys()) && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['theme'])");assert.notEqual(denied,originalRules);await setRules(denied);modifiedRules=true;
 await ma.getByRole('button',{name:'Светлая',exact:true}).click();await a.getByText('Не удалось сохранить настройку. Повторите попытку.',{exact:true}).waitFor();await a.waitForFunction(()=>document.querySelector('[aria-label="Тема приложения"] button[aria-pressed=true]')?.textContent.includes('Тёмная'));assert.equal((await personal[0].get()).data().theme,'dark');assert.deepEqual(await a.evaluate(()=>window.__feedback),post);record('actual permission denial rolls back theme and emits no success tone',{});await setRules(originalRules);modifiedRules=false;
 await select(ma,'accounts');const edit=ma.getByRole('button',{name:'Изменить: Начальный баланс',exact:true});await edit.waitFor();await edit.click();const form=ma.locator('form.terra-v62-inline-editor');await form.getByRole('textbox',{name:'Начальный баланс'}).fill('9999.99');await ma.getByRole('button',{name:'Назад',exact:true}).click();await ma.getByRole('alert').filter({hasText:'Сначала сохраните'}).waitFor();assert.equal(await form.getByRole('textbox',{name:'Начальный баланс'}).inputValue(),'9999.99');await form.getByRole('button',{name:'Отмена',exact:true}).click();assert.deepEqual((await shared.get()).data(),sharedBefore);record('dirty financial draft cannot navigate away, explicit cancellation leaves canonical settings unchanged',{});await shot(a,'dirty-cancelled');
 // Actual savings draft is distinct from generic SettingsValue; both mobile and desktop guard dirty Back/close.
 for(const [page,m] of [[a,ma],[b,mb]]){await select(m,'accounts');const savings=m.locator('[data-testid=savings-account-settings][data-account-scope=shared]');await savings.getByTestId('savings-account-edit').click();const field=savings.getByRole('textbox',{name:'Начальный остаток накопительного счёта'});await field.fill('8765.43');await visible(m.getByRole('button',{name:'Закрыть настройки'})).click();await m.getByRole('alert').filter({hasText:'Сначала сохраните'}).waitFor();assert.equal(await field.inputValue(),'8765.43');if(page===a){await page.goBack();await pause(180);assert.equal(await field.inputValue(),'8765.43');}else{await visible(m.locator('[data-settings-nav=appearance]')).click();assert.equal(await field.inputValue(),'8765.43');}await shot(page,'guard-savings-before-cancel-'+page.viewportSize().width);await savings.getByRole('button',{name:'Отмена',exact:true}).click();await m.getByRole('alert').filter({hasText:'Сначала сохраните'}).waitFor({state:'hidden'});assert.deepEqual((await shared.get()).data(),sharedBefore);await shot(page,'guard-savings-'+page.viewportSize().width);}
 record('real savings draft guarded on mobile browser Back and desktop section switch, cancel has no write',{});
 await select(ma,'account');await ma.getByRole('button',{name:/Выйти из профиля/}).click();const logout=a.getByRole('alertdialog',{name:'Выйти из профиля?'});await logout.waitFor();await a.goBack();await logout.waitFor({state:'hidden'});assert.equal(await ma.isVisible(),true);record('browser Back closes nested logout confirmation only, no logout or data change',{});


 await select(ma,'appearance');await ma.getByRole('switch',{name:'Уменьшить движение'}).click();await a.waitForFunction(()=>document.documentElement.dataset.warmReducedMotion==='true');await a.reload({waitUntil:'domcontentloaded'});await root(a).waitFor();const again=await open(a);await select(again,'appearance');assert.equal(await again.getByRole('switch',{name:'Звуки интерфейса'}).getAttribute('aria-checked'),'true');assert.equal(await again.getByRole('switch',{name:'Уменьшить движение'}).getAttribute('aria-checked'),'true');assert.deepEqual((await personal[1].get()).data(),bBefore);assert.deepEqual((await shared.get()).data(),sharedBefore);assert.deepEqual(await docs(),ledgerBefore);record('actual reload restores device choices; other user, shared settings and exact ledger unchanged',{});
 await again.getByRole('switch',{name:'Уменьшить движение'}).click();await a.waitForFunction(()=>document.documentElement.dataset.warmReducedMotion==='false');await visible(again.getByRole('button',{name:'Закрыть настройки'})).click();await again.waitFor({state:'hidden'});
 const openNew=async(title)=>{await openIslandManual(a);const f=a.getByRole('dialog',{name:'Новая операция'});await f.waitFor();await f.getByRole('textbox',{name:'Сумма операции',exact:true}).fill('0.01');await f.getByRole('textbox',{name:'Название в истории'}).fill(title);return f;};
 const f=await openNew('QA-feedback-transaction'),holdTx=await holdWrite(a,'QA-feedback-transaction');await pause(150);const preTx=await a.evaluate(()=>window.__feedback);
 await f.getByRole('button',{name:'Добавить операцию',exact:true}).click();await holdTx.wait();assert.deepEqual(await a.evaluate(()=>window.__feedback),preTx);assert.deepEqual(await docs(),ledgerBefore);await holdTx.release();await f.waitFor({state:'hidden',timeout:25000});await a.waitForFunction(count=>window.__feedback.oscillators===count+2,preTx.oscillators);const saved=await a.evaluate(()=>window.__feedback);assert.equal((await rows.where('note','==','QA-feedback-transaction').get()).size,1);assert.equal(saved.vibrations.length,preTx.vibrations.length+1);await pause(200);await a.getByTestId('warm-island-undo').click();await a.waitForFunction(count=>window.__feedback.oscillators===count+1,saved.oscillators);const removed=await a.evaluate(()=>window.__feedback);assert.equal(removed.vibrations.length,saved.vibrations.length+1);assert.deepEqual(await docs(),ledgerBefore);record('held manual operation silent until genuine ACK, one success pair, confirmed Undo one removal tone and exact restored ledger',{preTx,saved,removed});
 const denyTx=originalRules.replace("allow create: if member(fid) && kind in ['transactions','goals','debts','subscriptions']","allow create: if member(fid) && kind != 'transactions' && kind in ['transactions','goals','debts','subscriptions']");assert.notEqual(denyTx,originalRules);await setRules(denyTx);modifiedRules=true;
 const failed=await openNew('QA-feedback-denial');await pause(100);const preDeny=await a.evaluate(()=>window.__feedback);await failed.getByRole('button',{name:'Добавить операцию',exact:true}).click();await a.getByTestId('warm-island-status').waitFor({state:'attached'});await a.waitForFunction(()=>document.querySelector('[data-testid=warm-island-status]')?.getAttribute('data-kind')==='error');assert.deepEqual(await a.evaluate(()=>window.__feedback),preDeny);assert.deepEqual(await docs(),ledgerBefore);record('actual denied transaction produces no success tone/vibration and no ledger write',{});
 await setRules(originalRules);modifiedRules=false;results.status='PASS';}
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);for(const [i,p] of (browser?.contexts().flatMap(c=>c.pages())||[]).entries())await p.screenshot({path:'artifacts/warm-stage10-emulator/failure-'+i+'.png'}).catch(()=>{});process.exitCode=1;}
finally{if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);await writeFile('artifacts/warm-stage10-emulator/result.json',JSON.stringify(results,null,2));}
