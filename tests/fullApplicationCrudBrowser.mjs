import {runStage5CategoryPersistence} from './stage5CategoryPersistenceBrowser.mjs';
import {localCrudBundle} from './localCrudBundle.mjs';
import {clickIslandRoute,openIslandManual,waitForSolisEntry} from './islandNavigation.mjs';
import {createQaCollector} from './qaCaseCollector.mjs';
import {meetsTouchTarget} from './touchTargetGeometry.mjs';
import {runTerraV2Pilot,runTerraGeometryPilot} from './terraV2PilotBrowser.mjs';
import {runOverviewPersonalization} from './overviewPersonalizationBrowser.mjs';
import {runBudgetPersonalization} from './budgetPersonalizationBrowser.mjs';
import {runVisualDataProfiles} from './visualDataProfilesBrowser.mjs';
import {makeFamilyFixtures,fixtureSettings,fixtureCategories} from './fixtures/realisticFamily.mjs';
import {runNavigationAudit} from './navigationAudit.mjs';
import {parseNavigationSections} from '../scripts/navigationImpact.mjs';
import {navigationDevelopmentOptions,geometrySections} from '../scripts/ciDevelopmentScope.mjs';
import {runUxSystemAudit} from './uxSystemAuditBrowser.mjs';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,writeFile,appendFile} from 'node:fs/promises';
import * as XLSX from 'xlsx';
import {chromium} from 'playwright';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';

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
// The dense visual pilot needs a populated, nearly complete month, including multiple
// local days and weekly buckets. Keep fixture and browser clocks identical; ordinary
// CRUD and calendar-boundary unit tests still use their own dates.
const populated=process.argv.includes('--populated');
const geometryOnly=process.argv.includes('--geometry-only');
const navigationSelection=process.env.BUDGET_NAVIGATION_SECTIONS??'all';
const navigationSections=parseNavigationSections(navigationSelection);
const navigationOptions=navigationDevelopmentOptions(process.env.BUDGET_CI_PROFILE,navigationSelection);
const financialNavigation=navigationOptions.financialPrerequisites&&navigationSections.some(s=>s==='overview'||s==='budget');
if(geometryOnly&&!populated)throw new Error('Geometry matrix requires the populated emulator fixture');
const date=populated?'2026-11-26T12:00:00.000Z':new Date().toISOString();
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
// Keep empty-state CRUD isolated. A separate populated run tests realistic history and layout.
if(populated){
 const fixtureMembers=users.map((u,i)=>({id:i?'b':'a',userId:u.uid}));
 const fixtures=makeFamilyFixtures({now:new Date(date),members:fixtureMembers,currentMonthTarget:500});
 // Seed once in the emulator, never in the production database.
 // Firestore batches stay below 500 writes; local emulator only.
 let batch=db.batch(),writes=0;
 const flush=async()=>{if(writes){await batch.commit();batch=db.batch();writes=0;}};
 batch.set(family.collection('config').doc('settings'),fixtureSettings(fixtureMembers),{merge:true});
 writes++;
 for(const category of fixtureCategories)if(category.id!=='food'){
  batch.create(family.collection('categories').doc(category.id),category);writes++;
  if(writes>=400)await flush();
 }
 for(const [kind,records] of Object.entries(fixtures)){
  for(const record of records){
   batch.create(family.collection(kind).doc(record.id),record);writes++;
   if(writes>=400)await flush();
  }
 }
 await flush();
 const currentRows=fixtures.transactions.filter(r=>r.date.startsWith(date.slice(0,7)));
 assert.equal(currentRows.length,500,'dense current month');
 assert.ok(new Set(currentRows.map(r=>r.date.slice(0,10))).size>=26,'populated fixture needs multiple calendar days');
 for(const member of fixtureMembers)for(const type of ['income','expense'])assert.ok(currentRows.some(r=>r.memberId===member.id&&r.type===type),'populated fixture missing '+type+' for '+member.id);
 for(const [kind,records] of Object.entries(fixtures)){
  const snapshot=await family.collection(kind).get();
  assert.equal(snapshot.size,records.length+(kind==='transactions'?1:0),'fixture count '+kind);
 }
 console.log('PASS populated family fixture '+JSON.stringify(Object.fromEntries(Object.entries(fixtures).map(([k,v])=>[k,v.length]))));
}

let server,browser,calendarOffset;
async function installCalendar(page){
 // Shift Date only. Playwright Clock also replaces performance/RAF, whose
 // cumulative time can diverge from the native document timeline on reload.
 await page.addInitScript(offset=>{
  const NativeDate=globalThis.Date;
  const shiftedNow=()=>NativeDate.now()+offset;
  globalThis.Date=new Proxy(NativeDate,{
   apply(){return new NativeDate(shiftedNow()).toString();},
   construct(target,args,newTarget){return Reflect.construct(target,args.length?args:[shiftedNow()],newTarget);},
   get(target,key,receiver){return key==='now'?shiftedNow:Reflect.get(target,key,receiver);}
  });
 },calendarOffset);
}
async function verifyCalendarAnimation(){
 const probe=await browser.newPage({timezoneId:'UTC'});
 try{
  await installCalendar(probe);
  await probe.goto('about:blank');
  const before=await probe.evaluate(()=>Date.now());
  await probe.waitForTimeout(600);
  await probe.reload();
  const result=await probe.evaluate(async()=>{
   const element=document.createElement('div');document.body.append(element);
   const animation=element.animate([{opacity:0},{opacity:1}],{duration:180,fill:'both'});
   animation.startTime=performance.now();
   await new Promise(resolve=>setTimeout(resolve,350));
   const result={now:Date.now(),opacity:getComputedStyle(element).opacity,state:animation.playState,perf:performance.now(),timeline:document.timeline.currentTime,
    dateAPI:new Date('2020-01-01').toISOString()==='2020-01-01T00:00:00.000Z'&&new Date() instanceof Date&&Date.parse('2020-01-01')===1577836800000&&typeof Date()==='string'};
   animation.cancel();element.remove();return result;
  });
  assert.ok(result.now>before&&result.dateAPI&&result.opacity==='1'&&result.state==='finished','Native animation clock after reload '+JSON.stringify(result));
  console.log('PASS calendar shift preserves native animation after reload '+JSON.stringify(result));
 }finally{await probe.close();}
}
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
 const page=await browser.newPage({viewport,serviceWorkers:'block',hasTouch:viewport.width<768,...(populated?{timezoneId:'UTC'}:{})});
 if(populated)await installCalendar(page);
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
 if(populated){
  const elapsed=await page.evaluate(async()=>{
   const before=Date.now();
   await new Promise(resolve=>setTimeout(resolve,100));
   return {before,after:Date.now()};
  });
  assert.ok(elapsed.before>=Date.parse(date)&&elapsed.before<Date.parse(date)+120000,'Populated fixture/browser clock mismatch');
  assert.ok(elapsed.after>elapsed.before,'Populated browser clock must advance');
  console.log('PASS populated advancing browser clock '+date+' UTC');
 }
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
 if(populated){calendarOffset=Date.parse(date)-Date.now();await verifyCalendarAnimation();}
 const a=await openUser(users[0],{width:390,height:844});
 const b=await openUser(users[1],{width:1440,height:900});

// Run in the existing authenticated modules job, not every geometry/navigation run.
if(!geometryOnly&&!process.argv.includes('--navigation')&&!process.argv.includes('--ux-system-audit')){
 await runStage5CategoryPersistence({a,b,db,family,users,openOwner:()=>openUser(users[0],{width:390,height:844})});
}

if(process.argv.includes('--ux-system-audit')){
 if(!populated)throw new Error('UX system audit requires the populated fixture');
 await a.emulateMedia({reducedMotion:'reduce'});
 await b.emulateMedia({reducedMotion:'reduce'});
 await runUxSystemAudit({mobilePage:a,desktopPage:b,mobileSettingsRef:family.collection('members').doc(users[0].uid).collection('config').doc('settings'),desktopSettingsRef:family.collection('members').doc(users[1].uid).collection('config').doc('settings'),transactionsRef:rows,selectedSections:navigationSections});
}else if(geometryOnly){
 await runTerraGeometryPilot(b,{settingsRef:family.collection('members').doc(users[1].uid).collection('config').doc('settings'),transactionsRef:rows,sections:geometrySections(process.env.BUDGET_CI_PROFILE??'full',navigationSelection)});
}else if(process.argv.includes('--navigation')){
 const navigationQa=createQaCollector('Navigation workflow');
 console.log('NAVIGATION SELECTION '+JSON.stringify({selection:navigationSelection,sections:navigationSections,financialPrerequisites:financialNavigation,reducedDevelopment:navigationOptions.reduced}));
 if(populated&&financialNavigation){
  // Edit a known imported transaction while both sessions have hundreds of records.
  const title='QA импорт в наполненной семье';
  await edit(b,original.note).click();
  await nameField(b).fill(title);
  await save(b,true);
  const stored=(await rows.doc(original.id).get()).data();
  assert.equal(stored.note,title);
  for(const k of ['amount','date','category','memberId','userId','rawNote','type'])assert.equal(stored[k],original[k],k);
  await edit(a,title).waitFor({state:'visible',timeout:20000});
  console.log('PASS edit imported operation with populated family, server reread and second user');
  const legacy=await rows.where('note','==','Старая банковская операция (QA)').get();
  assert.equal(legacy.size,1);
  const legacyRef=legacy.docs[0].ref;
  const legacyBefore=legacy.docs[0].data();
  await edit(a,legacyBefore.note).click();
  await nameField(a).fill('QA старая операция изменена');
  await a.getByRole('textbox',{name:'Сумма операции'}).fill('84.21');
  await save(a,true);
  const legacyAfter=(await legacyRef.get()).data();
  assert.equal(legacyAfter.note,'QA старая операция изменена');
  assert.equal(Math.round(legacyAfter.amount*100),8421);
  assert.equal(legacyAfter.memberId,legacyBefore.memberId);
  assert.equal(legacyAfter.userId,undefined);
  assert.equal(legacyAfter.date,legacyBefore.date);
  await edit(b,legacyAfter.note).waitFor({state:'visible',timeout:20000});
  console.log('PASS legacy transaction edit with missing optional metadata');
  // Exercise actual shared category-limit editing on both independent sessions.
  const limitSettings=family.collection('config').doc('settings');
  const beforeLimits=(await limitSettings.get()).data().categoryBudgets;
  const beforeLedger=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
  assert.ok(beforeLimits.food>0,'Expected populated food limit');
  const planning=page=>visible(page.getByTestId('budget-planning'));
  const food=page=>planning(page).locator('button[data-limit-category="food"]');
  for(const page of [a,b]){
   await clickIslandRoute(page,'Бюджет');
   await planning(page).waitFor({state:'visible'});
  }
  const amount=page=>planning(page).getByRole('textbox',{name:/Лимит в месяц/});
  const select=page=>planning(page).getByRole('combobox',{name:'Категория',exact:true});
  const close=page=>planning(page).getByRole('button',{name:'Закрыть',exact:true});
  const savedLimit=async(page,value)=>{
   await amount(page).fill(value);
   await planning(page).getByRole('button',{name:'Сохранить лимит',exact:true}).click();
   await amount(page).waitFor({state:'hidden',timeout:20000});
  };
  await food(b).waitFor({state:'visible',timeout:20000}).catch(async error=>{console.error('TERRA planning evidence',await planning(b).innerText().catch(()=>''));throw error;});
  await food(b).click();
  assert.equal(await select(b).inputValue(),'food');
  assert.equal(await amount(b).evaluate(el=>document.activeElement===el),true,'Limit edit must focus the amount field');
  assert.equal(Number(await amount(b).inputValue()),beforeLimits.food);
  const targetIds=await b.locator('[data-testid="budget-planning"] [id]').evaluateAll(nodes=>nodes.map(el=>el.id));
  assert.equal(new Set(targetIds).size,targetIds.length,'Duplicate planning form IDs');
  await amount(b).fill('12abc');
  await planning(b).getByRole('button',{name:'Сохранить лимит',exact:true}).click();
  await planning(b).getByRole('alert').waitFor({state:'visible'});
  assert.equal(await amount(b).inputValue(),'12abc');
  assert.equal(await amount(b).getAttribute('aria-invalid'),'true');
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,beforeLimits);
  await savedLimit(b,'12345,67');
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,{...beforeLimits,food:12345.67});
  await a.waitForFunction(()=>Array.from(document.querySelectorAll('[data-testid="budget-planning"]')).some(el=>el.getClientRects().length&&/12[\s\u00a0\u202f]345,67/.test(el.textContent??'')),null,{timeout:20000});
  await food(a).click();
  assert.equal(Number(await amount(a).inputValue()),12345.67);
  // Keep the editor's expected value open while the other account commits a newer one.
  await food(b).click();await savedLimit(b,'12345,68');
  const latest={...beforeLimits,food:12345.68};
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,latest,'other account CAS winner');
  await a.waitForFunction(()=>Array.from(document.querySelectorAll('[data-testid="budget-planning"]')).some(el=>el.getClientRects().length&&/12[\s\u00a0\u202f]345,68/.test(el.textContent??'')),null,{timeout:20000});
  await amount(a).fill('6789,01');
  await planning(a).getByRole('button',{name:'Сохранить лимит',exact:true}).click();
  await planning(a).getByRole('alert').filter({hasText:'Не удалось сохранить лимит'}).waitFor({state:'visible',timeout:20000});
  assert.equal(await amount(a).inputValue(),'6789,01','Stale CAS must preserve entered form');
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,latest,'Stale CAS must not overwrite winner');
  assert.equal(await a.locator('[data-sonner-toast][data-type="success"]').filter({hasText:'Лимит сохранён'}).filter({visible:true}).count(),0,'Stale CAS must not report success');
  await close(a).click();await food(a).click();assert.equal(Number(await amount(a).inputValue()),12345.68);
  await savedLimit(a,String(beforeLimits.food));
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,beforeLimits);
  // Retain every unrelated key on deletion, across full reload.
  assert.ok(Object.keys(beforeLimits).some(key=>key!=='food'),'Populated fixture must include another limit');
  await food(b).click();await amount(b).fill('');
  await planning(b).getByRole('button',{name:'Удалить лимит',exact:true}).click();
  await amount(b).waitFor({state:'hidden',timeout:20000});
  const withoutFood={...beforeLimits};delete withoutFood.food;
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,withoutFood);
  await b.reload({waitUntil:'domcontentloaded'});await b.locator('[data-solis-shell]').waitFor({state:'visible',timeout:30000});await waitForSolisEntry(b);
  await clickIslandRoute(b,'Бюджет');await planning(b).waitFor({state:'visible'});
  const retainedKey=Object.keys(withoutFood)[0];await planning(b).locator('button[data-limit-category]').filter({hasText:/.+/}).first().waitFor({state:'visible',timeout:20000});
  await planning(b).locator('button[data-limit-category='+JSON.stringify(retainedKey)+']').waitFor({state:'visible'});
  assert.equal(await food(b).count(),0,'Removed limit must stay absent after confirmed catalog and remaining limit load');
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,withoutFood,'Unrelated limits survive reload');
  // Restore fixture through the authenticated CAS operation, never replace the whole map.
  const restored=await b.evaluate(args=>window.__budgetCrudTest.categoryLimit(args),[fid,users[1].uid,'b','family','shared','food',{exists:false},beforeLimits.food]);
  assert.equal(restored.ok,true,JSON.stringify(restored));
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,beforeLimits);
  await food(b).waitFor({state:'visible'});
  console.log('PASS stale limit conflict and per-key remove/reload with exact persisted maps');
  await food(b).click();
  await close(b).click();
  assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),beforeLedger,'Limit editor changed financial ledger');
  // Refresh the real success feedback immediately before a scope transition.
  // Saving the existing value must not change the ledger or category limits.
  const limitSuccess=b.locator('[data-sonner-toast][data-type="success"]').filter({hasText:'Лимит сохранён'}).filter({visible:true});
  const refreshLimitSuccess=async()=>{
   await food(b).click();
   await savedLimit(b,String(beforeLimits.food));
   await limitSuccess.first().waitFor({state:'visible'});
  };
  await refreshLimitSuccess();
  console.log('PASS TERRA category limit invalid input, exact decimal save, other account update and restored ledger');
  // Create from the Budget entry itself, using the existing authenticated save handler.
  const categoryLabel='QA Budget category '+id.slice(0,8);
  const categoryTrigger=visible(b.locator('[data-tab-panel="budget"]').getByRole('button',{name:'Категории',exact:true}));
  await categoryTrigger.click();
  const picker=b.getByRole('dialog',{name:'Выбор категории',exact:true});
  await picker.waitFor({state:'visible'});
  await limitSuccess.first().waitFor({state:'hidden',timeout:1500}).catch(()=>{throw Error('Previous limit success remains over desktop category picker');});
  const createPanel=picker.locator('[data-terra-create-panel]');
  const search=picker.getByRole('textbox',{name:'Поиск по категориям',exact:true});
  const create=picker.getByRole('button',{name:/^(Создать|Создать категорию)$/});
  // Closing an opening panel must not let delayed focus escape into its exiting inputs.
  await create.click();
  await createPanel.getByRole('button',{name:'Скрыть форму',exact:true}).click();
  await createPanel.waitFor({state:'hidden'});
  await search.waitFor({state:'visible'});
  await b.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Поиск по категориям'&&Boolean(document.activeElement.closest('[aria-label="Выбор категории"]')));
  await create.click();
  await createPanel.getByRole('textbox',{name:'Название категории',exact:true}).fill(categoryLabel);
  const saveCategory=createPanel.getByRole('button',{name:'Сохранить категорию',exact:true});
  assert.equal(await saveCategory.isEnabled(),true,'Budget category creation has a working save handler');
  await saveCategory.evaluate(button=>{button.click();button.click();});
  const categoryStatus=picker.getByTestId('category-save-status');
  await categoryStatus.filter({hasText:'Создана категория «'+categoryLabel+'»'}).waitFor({state:'visible',timeout:20000});
  assert.equal(await categoryStatus.getAttribute('role'),'status');
  assert.equal(await categoryStatus.evaluate(el=>getComputedStyle(el).position),'static','Category success feedback must be in normal flow');
  assert.equal(await b.locator('[data-sonner-toast]').filter({hasText:'Создана категория «'+categoryLabel+'»'}).count(),0,'Category success leaked into global toast');
  const createdCategories=await family.collection('categories').where('label','==',categoryLabel).get();
  assert.equal(createdCategories.size,1,'Budget category was persisted exactly once');
  const normalized=label=>label.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU');
  const exactKey=(await family.collection('categories').get()).docs.filter(doc=>{const c=doc.data();return !c.parentId&&(c.transactionType??'expense')==='expense'&&normalized(c.label)===normalized(categoryLabel);});
  assert.equal(exactKey.length,1,'Two fast clicks create exactly one normalized label/parent/type');
  await createPanel.waitFor({state:'hidden'});
  await mkdir('artifacts/terra-v2-pilot',{recursive:true});
  await b.screenshot({path:'artifacts/terra-v2-pilot/category-save-inline-desktop.png',animations:'disabled'});
  await b.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Поиск по категориям'&&Boolean(document.activeElement.closest('[aria-label="Выбор категории"]'))).catch(async error=>{
   console.error('Category focus evidence',await b.evaluate(()=>{
    const active=document.activeElement,root=document.querySelector('[aria-label="Выбор категории"]'),search=root?.querySelector('[aria-label="Поиск по категориям"]');
    return {active:active?.tagName,activeLabel:active?.getAttribute('aria-label'),activeInPicker:root?.contains(active),searchPresent:!!search,searchInert:!!search?.closest('[inert]'),pickerInert:!!root?.closest('[inert]')};
   }));
   throw error;
  });
  await b.keyboard.press('Escape');
  await picker.waitFor({state:'hidden'});
  assert.equal(await categoryStatus.isVisible(),false,'Category success leaked beyond its dialog');
  // Actual desktop parent+subcategory creation with two rapid native clicks.
  const bundleParent=categoryLabel+' bundle',bundleChild=categoryLabel+' child';
  await categoryTrigger.click();await picker.waitFor({state:'visible'});await create.click();
  await createPanel.getByRole('textbox',{name:'Название категории',exact:true}).fill(bundleParent);
  await createPanel.getByPlaceholder('Добавить подкатегорию...').fill(bundleChild);
  await saveCategory.evaluate(button=>{button.click();button.click();});
  await categoryStatus.filter({hasText:'Создано подкатегорий: 1'}).waitFor({state:'visible',timeout:20000});
  const parentDocs=await family.collection('categories').where('label','==',bundleParent).get(),childDocs=await family.collection('categories').where('label','==',bundleChild).get();
  assert.equal(parentDocs.size,1);assert.equal(childDocs.size,1);assert.equal(childDocs.docs[0].data().parentId,parentDocs.docs[0].id);assert.equal(parentDocs.docs[0].data().parentId,undefined);assert.equal(childDocs.docs[0].data().transactionType??'expense','expense');
  await b.keyboard.press('Escape');await picker.waitFor({state:'hidden'});
  await childDocs.docs[0].ref.delete();await parentDocs.docs[0].ref.delete();
  await createdCategories.docs[0].ref.delete();
  console.log('PASS actual desktop category bundle both documents confirmed with exact parent link');
  console.log('PASS Budget category creation via actual application handler and Firestore emulator');
  const previousCategoryViewport=b.viewportSize();
  const mobileLabel=categoryLabel+' mobile';
  try{
   await b.setViewportSize({width:390,height:844});
   await refreshLimitSuccess();
   await visible(b.locator('[data-tab-panel="budget"]').getByRole('button',{name:'Категории',exact:true})).click();
   await picker.waitFor({state:'visible'});
   await picker.locator('[data-terra-picker-panel="mobile"]').waitFor({state:'visible'});
   await limitSuccess.first().waitFor({state:'hidden',timeout:1500}).catch(()=>{throw Error('Previous limit success remains over mobile category picker');});
   await create.click();
   await createPanel.getByRole('textbox',{name:'Название категории',exact:true}).fill(mobileLabel);
   await saveCategory.click();
   await categoryStatus.filter({hasText:'Создана категория «'+mobileLabel+'»'}).waitFor({state:'visible',timeout:20000});
   await createPanel.waitFor({state:'hidden'});
   assert.equal(await categoryStatus.evaluate(el=>getComputedStyle(el).position),'static','Mobile category feedback must be in normal flow');
   assert.equal(await b.locator('[data-sonner-toast]').filter({hasText:'Создана категория «'+mobileLabel+'»'}).count(),0,'Mobile category success leaked into global toast');
   const [statusBox,searchBox]=await Promise.all([categoryStatus.boundingBox(),search.boundingBox()]);
   assert.ok(statusBox&&searchBox&&statusBox.y+statusBox.height<=searchBox.y+1,'Mobile category success overlaps search');
   await b.screenshot({path:'artifacts/terra-v2-pilot/category-save-inline-mobile.png',animations:'disabled'});
   await b.keyboard.press('Escape');
   await picker.waitFor({state:'hidden'});
   const persisted=await family.collection('categories').where('label','==',mobileLabel).get();
   assert.equal(persisted.size,1,'Mobile category persisted exactly once');
   console.log('PASS mobile category confirmation remains inside picker');
  }finally{
   const createdMobile=await family.collection('categories').where('label','==',mobileLabel).get();
   for(const doc of createdMobile.docs)await doc.ref.delete();
   await b.setViewportSize(previousCategoryViewport);
  }
  await refreshLimitSuccess();
  await clickIslandRoute(b,'Фокус');
  await limitSuccess.first().waitFor({state:'hidden',timeout:1500}).catch(()=>{throw Error('Previous limit success survives tab change');});
  assert.deepEqual((await limitSettings.get()).data().categoryBudgets,beforeLimits);
  assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),beforeLedger,'Feedback scope test changed ledger');
  console.log('PASS passive success retired on desktop/mobile dialog entry and tab change');
  await runOverviewPersonalization(b,a,{family,settingsRef:family.collection('members').doc(users[1].uid).collection('config').doc('settings'),otherSettingsRef:family.collection('members').doc(users[0].uid).collection('config').doc('settings')});
  await runBudgetPersonalization(b,a,{family,settingsRef:family.collection('members').doc(users[1].uid).collection('config').doc('settings'),otherSettingsRef:family.collection('members').doc(users[0].uid).collection('config').doc('settings')});
 }
 if(populated){
  // A past, emulator-only template exercises the real editor without adding a current-week event.
  const shortEventTemplateTitle='QA шаблон короткого окна';
  const shortEventTemplate=family.collection('events').doc();
  await shortEventTemplate.set({id:shortEventTemplate.id,title:shortEventTemplateTitle,description:'',date:'2020-01-01',time:'12:00',duration:1,memberIds:['b'],userId:users[1].uid,kind:'event',completed:false,isTemplate:true,recurrence:'none',checklist:[],reminders:[]});
  await navigationQa.run('authenticated section matrix',async()=>{
   try{
    await runTerraV2Pilot(b,{settingsRef:family.collection('members').doc(users[1].uid).collection('config').doc('settings'),transactionsRef:rows,shoppingRef:family.collection('shopping'),shortEventTemplateTitle,sections:navigationSections});
   }finally{await shortEventTemplate.delete();}
  });
 }

 // Exercise the remaining-event button on a deliberately crowded day. The normal
 // fixture has at most two events per date and therefore never exposes this action.
 if(populated&&navigationSections.includes('plans'))await navigationQa.run('crowded calendar day',async()=>{
  const settingsRef=family.collection('members').doc(users[1].uid).collection('config').doc('settings');
  const eventDate=new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
  const todayDate=date.slice(0,10);
  const titles=Array.from({length:12},(_,i)=>'QA extra day — '+String(i+1).padStart(2,'0'));
  const eventRefs=titles.map((_,i)=>family.collection('events').doc('qa-more-events-'+id+'-'+i));
  const setup=db.batch();
  eventRefs.forEach((ref,i)=>setup.create(ref,{id:ref.id,title:titles[i],description:'',date:eventDate,time:String(8+i).padStart(2,'0')+':00',duration:1,memberIds:['b'],userId:users[1].uid,kind:'event',completed:false,recurrence:'none',checklist:[],reminders:[]}));
  await setup.commit();
  try{
   await b.setViewportSize({width:1440,height:900});
   for(const theme of ['light','dark']){
    await settingsRef.set({theme,privacyMode:false},{merge:true});
    await b.reload({waitUntil:'domcontentloaded'});
    await b.locator('[data-terra-tabbar] [data-solis-hub-button=overview]').waitFor({state:'visible',timeout:60000});
    await clickIslandRoute(b,'Фокус');
    await b.getByTestId('overview-chart-desktop').waitFor({state:'visible',timeout:30000});
    await b.waitForFunction(theme=>document.documentElement.classList.contains('dark')===(theme==='dark'),theme);
    await clickIslandRoute(b,'Планы');
    const plans=b.locator('[data-tab-panel="plans"]');
    const grid=plans.getByTestId('plans-month-grid');
    await grid.waitFor({state:'visible',timeout:30000});
    const dayButton=grid.getByRole('button',{name:'Выбрать дату '+eventDate,exact:true});
    const todayButton=grid.getByRole('button',{name:'Выбрать дату '+todayDate,exact:true});
    await todayButton.click();
    assert.equal(await todayButton.getAttribute('aria-pressed'),'true');
    assert.equal(await dayButton.getAttribute('aria-pressed'),'false');
    const more=grid.getByRole('button',{name:'Показать все события на '+eventDate+', ещё 11 событий',exact:true});
    await more.waitFor({state:'visible',timeout:30000});
    assert.match(await more.innerText(),/Ещё 11/);
    // The genuine route entrance can still scale the 44px target. Require
    // natural settled geometry and an actual native hit, not a smaller bound.
    await waitForSolisEntry(b);await more.scrollIntoViewIfNeeded();
    assert.ok(meetsTouchTarget(await more.boundingBox()),theme+' remaining-event button target');
    assert.ok(await more.evaluate(e=>{const r=e.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!t&&e.contains(t);}),theme+' remaining-event actual target obstructed');
    const describedBy=await dayButton.getAttribute('aria-describedby');
    assert.equal(describedBy,'plans-desktop-month-count-'+eventDate);
    assert.equal((await grid.locator('[id="'+describedBy+'"]').textContent()).trim(),'12 событий');
    await more.scrollIntoViewIfNeeded();
    await b.screenshot({path:'artifacts/terra-v2-pilot/plans-more-before-'+theme+'-1440.png',animations:'disabled'});
    if(theme==='light')await more.click();
    else{await more.focus();await more.press('Enter');}
    const inspector=plans.getByTestId('plans-selected-day');
    await b.waitForFunction(()=>document.activeElement?.id==='plans-selected-day-desktop');
    assert.equal(await dayButton.getAttribute('aria-pressed'),'true');
    assert.equal(await todayButton.getAttribute('aria-pressed'),'false');
    assert.equal((await inspector.getByText('12 событий',{exact:true}).innerText()).trim(),'12 событий');
    for(const title of titles)await inspector.getByRole('heading',{name:title,exact:true}).waitFor({state:'visible',timeout:10000});
    assert.ok(await inspector.evaluate(el=>el.scrollWidth<=el.clientWidth+1),theme+' inspector horizontal overflow');
    const list=inspector.getByTestId('plans-inspector-scroll');
    const geom=await list.evaluate(el=>({height:el.clientHeight,scrollHeight:el.scrollHeight,overflow:getComputedStyle(el).overflowY}));
    assert.ok(geom.height>100&&geom.scrollHeight>geom.height&&geom.overflow==='auto',theme+' busy day must scroll internally '+JSON.stringify(geom));
    const calendarBounds=await grid.locator('xpath=..').boundingBox(),inspectorBounds=await inspector.boundingBox();
    assert.ok(calendarBounds&&inspectorBounds&&inspectorBounds.y+inspectorBounds.height<=calendarBounds.y+calendarBounds.height+2,theme+' day list extends below calendar');
    await list.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    assert.ok(await list.evaluate(el=>el.scrollTop>0),theme+' list cannot scroll');
    await todayButton.click();
    assert.equal(await list.evaluate(el=>el.scrollTop),0,theme+' day scroll not reset');
    await more.click();
    await list.evaluate(el=>{el.scrollTop=0;});
    await b.screenshot({path:'artifacts/terra-v2-pilot/plans-more-after-'+theme+'-1440.png',animations:'disabled'});
    console.log('PASS PLANS-MORE '+theme+' count, touch target, '+(theme==='light'?'pointer':'keyboard')+', selected date, focus, all twelve events and bounded scroll');
   }
  }finally{
   const cleanup=db.batch();
   eventRefs.forEach(ref=>cleanup.delete(ref));
   await cleanup.commit();
   await settingsRef.set({theme:'light',privacyMode:false},{merge:true});
  }
 });

 const resetNavigation=async(theme)=>{
  const settingsRef=family.collection('members').doc(users[1].uid).collection('config').doc('settings');
  await settingsRef.set({theme,privacyMode:false},{merge:true});
  await b.setViewportSize({width:1440,height:900});
  await b.emulateMedia({reducedMotion:'no-preference'});
  await b.reload({waitUntil:'domcontentloaded'});
  await b.locator('[data-terra-tabbar] [data-solis-hub-button=overview]').waitFor({state:'visible',timeout:60000});
  await b.waitForFunction(theme=>document.documentElement.classList.contains('dark')===(theme==='dark'),theme);
 };
 await navigationQa.run('navigation audit light',async()=>{
  await resetNavigation('light');
  const result=await runNavigationAudit(b,{sections:navigationSections,captureScreens:true,includeInventoryDetails:true,extraViewports:navigationOptions.extraLightViewports});
  assert.equal(result.failures.length,0,JSON.stringify(result.failures));
 });
 await navigationQa.run('navigation audit dark',async()=>{
  await resetNavigation('dark');
  const dark=await runNavigationAudit(b,{sections:navigationSections,captureScreens:true,includeInventoryDetails:true,inventoryOnly:true,extraViewports:navigationOptions.extraDarkViewports});
  assert.equal(dark.failures.length,0,JSON.stringify(dark.failures));
 });
 if(populated&&navigationSections.some(s=>s==='overview'||s==='budget'))await navigationQa.run('visual data profiles',async()=>{
  await resetNavigation('dark');
  await runVisualDataProfiles(b,{db,family,settingsRef:family.collection('members').doc(users[1].uid).collection('config').doc('settings'),members:users.map((u,i)=>({id:i?'b':'a',userId:u.uid})),now:new Date(date),sections:process.env.BUDGET_CI_PROFILE==='ui-local'&&!navigationSections.includes('budget')?['overview']:['overview','budget']});
 });
 await navigationQa.write('artifacts/terra-v2-pilot/navigation-workflow');
 navigationQa.assertPassed();
}else{
const failures=[];
let scenarioCount=0;
let phase='';
const panel=(p,id)=>p.locator('[data-tab-panel="'+id+'"]');
const btn=(p,name,exact=true)=>visible(p.getByRole('button',{name,exact}));
const currentDoc=async(ref,predicate,label)=>{
 for(let i=0;i<40;i++){const snap=await ref.get();if(predicate(snap))return snap;await new Promise(r=>setTimeout(r,250));}
 throw new Error('Server assertion timed out: '+label);
};
const findOne=async(collection,key,value)=>{
 const ref=family.collection(collection);
 for(let i=0;i<40;i++){const found=await ref.where(key,'==',value).get();if(found.size===1)return found.docs[0];if(found.size>1)throw new Error('Duplicate '+collection+' record');await new Promise(r=>setTimeout(r,250));}
 throw new Error('No saved '+collection+' record');
};
async function nav(p,id,name){
 phase='navigate '+id;await clickIslandRoute(p,name);
 await panel(p,id).waitFor({state:'visible'});
}
async function reset(p){
 await p.reload({waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__budgetAlfaSyncProtocol===2,null,{timeout:60000});
 await p.locator('[data-terra-tabbar] [data-solis-hub-button=overview]').waitFor({state:'visible',timeout:45000});
}
const savingsSettingsOnly=process.argv.includes('--savings-settings-only');
const startupOnly=process.argv.includes('--startup-only');
async function scenario(name,fn){
 if(savingsSettingsOnly&&!name.startsWith('SET-savings account opening UI'))return;
 if(startupOnly&&!name.startsWith('STARTUP '))return;
 scenarioCount++;
 try{phase='reset';await a.setViewportSize({width:390,height:844});await b.setViewportSize({width:1440,height:900});await reset(a);await reset(b);await fn();console.log('PASS FULL '+name);}
 catch(error){failures.push({name,phase,error:String(error?.message??error),stack:String(error?.stack??error)});console.error('FAIL FULL '+name+' at '+phase+': '+String(error?.message??error).slice(0,800));}
}
const eventDialog=p=>p.getByRole('dialog').filter({has:p.locator('#event-title-input')});
const openEvent=async(p,title)=>{
 await nav(p,'plans','Планы');
 await panel(p,'plans').getByRole('combobox',{name:'Вид календаря',exact:true}).selectOption('day');
 const row=p.viewportSize().width<1024?btn(panel(p,'plans'),'Открыть событие: '+title):btn(panel(p,'plans'),new RegExp('^(?:Открыть событие: )?'+title+'(?:,|$|\\s)'),false);await row.click();
 await eventDialog(p).waitFor({state:'visible'});
};
await scenario('STARTUP mobile slow Firestore opens verified budget without demo substitution',async()=>{
 phase='delayed Firestore during authenticated reload';
 const routePattern='http://127.0.0.1:8080/**';
 let release,held=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const handler=async route=>{held++;await gate;await route.continue().catch(()=>{});};
 await a.route(routePattern,handler);
 try{
  await a.reload({waitUntil:'domcontentloaded'});
  const startup=a.getByTestId('terra-startup');
  await startup.locator('button',{hasText:'Повторить подключение'}).waitFor({state:'visible',timeout:15000});
  assert.equal(await startup.getAttribute('data-startup-state'),'connecting');
  assert.equal(await startup.locator('.terra-splash-motion i:visible').count(),1);
  assert.equal(await startup.getByRole('status').innerText(),'Проверяем доступ…');
  assert.equal(await startup.locator('.terra-splash-emblem:visible,.terra-splash-brand:visible,.terra-splash-caption:visible').count(),3);
  assert.equal(await startup.locator('.terra-splash-brand').innerText(),'SOLIS');
  assert.equal(await a.evaluate(()=>performance.getEntriesByType('resource').filter(entry=>entry.name.includes('terra-mobile.webp')).length),0,'Startup must not request the removed mobile illustration');
  assert.equal(await a.locator('[data-terra-shell]').count(),0);
  assert.equal(await startup.getByText(/автономном режиме/).count(),0);
  assert.ok(held>0,'Expected at least one held emulator request');
  await mkdir('artifacts/terra-v2-pilot',{recursive:true});
  await startup.screenshot({path:'artifacts/terra-v2-pilot/startup-connecting-mobile.png'});
  const start=performance.now();
  release();
  await a.locator('[data-terra-shell]').waitFor({state:'visible',timeout:60000});
  console.log('QA mobile startup after release to visible shell ms '+Math.round(performance.now()-start));
  await a.waitForFunction(()=>window.__budgetAlfaSyncProtocol===2,null,{timeout:60000});
  console.log('QA mobile startup after release to confirmed import-ready data ms '+Math.round(performance.now()-start));
  assert.equal(await startup.count(),0);
  assert.equal(await a.evaluate(()=>localStorage.getItem('cached_familyId')),fid);
 }finally{release();await a.unroute(routePattern,handler);}
});
await scenario('STARTUP failed server membership retries in place without exposing data or changing owner',async()=>{
 phase='persistent isolated Firestore outage';
 const routePattern='http://127.0.0.1:8080/**';let blocked=0;
 const handler=async route=>{blocked++;await route.abort('failed');};
 const ledgerBefore=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 await a.route(routePattern,handler);
 try{
  await a.reload({waitUntil:'domcontentloaded'});
  const startup=a.getByTestId('terra-startup');
  await a.locator('[data-testid="terra-startup"][data-startup-state="failed"]').waitFor({state:'visible',timeout:45000});
  assert.ok(blocked>0,'Expected actual Firestore requests to fail');
  assert.equal(await a.locator('[data-terra-shell]').count(),0);
  assert.equal(await startup.locator('.terra-splash-motion i:visible').count(),0);
  assert.equal(await startup.getByRole('status').innerText(),'Доступ не подтверждён');
  const retry=await startup.getByRole('button',{name:'Повторить подключение',exact:true}).boundingBox();
  const logout=await startup.getByRole('button',{name:'Выйти из аккаунта',exact:true}).boundingBox();
  assert.ok(retry&&logout&&retry.height>=44&&logout.height>=44&&retry.width>=44&&logout.width>=44&&logout.y>=retry.y+retry.height+8,'Startup retry/logout need independent 44px targets and spacing');
  assert.equal(await a.evaluate(()=>window.__budgetAlfaSyncProtocol??null),null);
  assert.equal(await a.evaluate(()=>window.__budgetAlfaReviewProtocol??null),null);
  assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBefore);
  await startup.screenshot({path:'artifacts/terra-v2-pilot/startup-failed-mobile.png'});
  const marker=await a.evaluate(()=>{window.__qaMembershipRetryMarker='same-document';return performance.timeOrigin;});
  await a.unroute(routePattern,handler);
  phase='restore Firestore and retry in place';
  await startup.getByRole('button',{name:'Повторить подключение',exact:true}).click();
  await a.locator('[data-terra-shell]').waitFor({state:'visible',timeout:60000});
  await a.waitForFunction(()=>window.__budgetAlfaSyncProtocol===2&&window.__budgetAlfaReviewProtocol===1,null,{timeout:60000});
  assert.equal(await a.evaluate(()=>window.__qaMembershipRetryMarker),'same-document');
  assert.equal(await a.evaluate(()=>performance.timeOrigin),marker);
  assert.equal(await a.evaluate(()=>localStorage.getItem('cached_familyId')),fid);
  assert.equal((await db.collection('users').doc(users[0].uid).get()).data().familyId,fid);
  assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBefore);
 }finally{await a.unroute(routePattern,handler).catch(()=>{});}
});
await scenario('AI assistant history survives close, reopen and page reload on mobile and desktop',async()=>{
 for(const [page,user] of [[a,users[0]],[b,users[1]]]){
  phase='history '+page.viewportSize().width;
  const key='terra_ai_chat_history:'+JSON.stringify([fid,user.uid,'family']);
  const seed=Array.from({length:55},(_,i)=>({id:'qa-history-'+i,role:i%2?'user':'model',text:'QA история '+i,createdAt:i+1,timeStr:'12:00'}));
  await page.evaluate(({key,seed})=>localStorage.setItem(key,JSON.stringify(seed)),{key,seed});
  // Real authenticated application UI, deterministic local model fixture; no Cloudflare traffic.
  const url=origin+'/api/cloudflare-ai';
  let retryCalls=0,modelCalls=0;
  const offer='Ингредиенты:\n- Сыр — 50 г\n- Яйца — 2 шт.\n- Бекон — 100 г\nЕсли хотите, могу добавить эти продукты в список покупок.';
  const handler=async route=>{
   const body=route.request().postDataJSON();
   if(body.action==='status')return route.fulfill({json:{enabled:true,configured:true,model:'fixture'}});
   if(body.action==='query')modelCalls++;
   if(body.action==='query'&&body.phase==='plan'&&body.prompt==='QA продукты для рецепта')return route.fulfill({json:{text:JSON.stringify({kind:'reply',reply:offer})}});
   if(body.action==='query'&&body.phase==='plan'&&body.prompt==='QA дела на неделе')return route.fulfill({json:{text:JSON.stringify({kind:'tools',requests:[{tool:'agenda',from:'2026-12-07',to:'2026-12-13'}]})}});
   if(body.action==='query'&&body.phase==='answer'&&body.prompt==='QA дела на неделе'){
    const context=JSON.parse(body.summary);assert.equal(context.results[0].tool,'agenda');assert.equal(context.results[0].from,'2026-12-07');assert.equal(context.results[0].to,'2026-12-13');return route.fulfill({json:{text:'QA календарь проверен'}});
   }
   if(body.action==='query'&&body.phase==='plan'&&body.prompt==='QA проверенные данные при сбое')return route.fulfill({json:{text:JSON.stringify({kind:'tools',requests:[{tool:'transactions',type:'expense'}]})}});
   if(body.action==='query'&&body.phase==='answer'&&body.prompt==='QA проверенные данные при сбое')return route.fulfill({status:503,json:{code:'unavailable',error:'Тестовый сбой модели'}});
   if(body.action==='query'&&body.phase==='plan'&&body.prompt==='QA предложи событие')return route.fulfill({json:{text:JSON.stringify({kind:'proposal',action:'create_event',event:{title:'QA встреча ассистента',date:'2026-12-12',time:'14:30',description:''}})}});
   if(body.action==='query'&&body.phase==='plan'&&body.prompt==='QA предложи расход')return route.fulfill({json:{text:JSON.stringify({kind:'proposal',action:'add_transaction',transaction:{amount:45.67,type:'expense',categoryId:'food',note:'QA черновик',date:'2026-12-11'}})}});
   if(body.action==='query'&&body.phase==='plan'&&body.prompt==='QA финансовая сводка')return route.fulfill({json:{text:JSON.stringify({kind:'tools',requests:[{tool:'overview'},{tool:'transactions',type:'expense'}]})}});
   if(body.action==='query'&&body.phase==='answer'&&body.prompt==='QA финансовая сводка'){
    const context=JSON.parse(body.summary);assert.equal(context.results[0].tool,'overview');assert.equal(context.results[1].tool,'transactions');assert.equal(typeof context.results[1].expense,'number');return route.fulfill({json:{text:'QA финансовые данные проверены'}});
   }
   if(body.action==='query'&&body.phase==='plan'&&body.prompt.includes('QA исходный вопрос')){
    retryCalls++;
    if(retryCalls===1)return route.fulfill({status:422,json:{code:'truncated',error:'Ответ достиг лимита'}});
    if(retryCalls===2)return route.fulfill({json:{text:'invalid JSON'}});
    assert.equal(body.prompt,'QA исходный вопрос');
    assert.ok(!body.summary.includes('ИИ не сформировал корректный запрос'));
    return route.fulfill({json:{text:JSON.stringify({kind:'reply',reply:'QA восстановленный ответ'})}});
   }
   if(body.action==='query'&&body.phase==='plan')return route.fulfill({json:{text:JSON.stringify({kind:'reply',reply:'**QA ответ ассистента**'})}});
   return route.abort();
  };
  await page.route(url,handler);
  try{
   const open=async()=>{await nav(page,'overview','Фокус');await btn(page,'AI Ассистент').click();const d=page.getByTestId('terra-ai-dialog');await d.waitFor({state:'visible'});return d;};
   const close=async d=>{await btn(d,'Закрыть чат').click();await d.waitFor({state:'hidden'});};
   let d=await open();
   const desktop=page.viewportSize().width>=1024;
   await d.getByTestId('terra-ai-composer').waitFor({state:'visible'});
   // Wait for the entering panel to settle before measuring viewport bounds.
   await page.waitForFunction(()=>{
    const panel=document.querySelector('[data-testid="terra-ai-dialog"]');
    if(!panel)return false;
    const rect=panel.getBoundingClientRect();
    return rect.top>=-1&&Math.abs(rect.bottom-innerHeight)<=1&&rect.left>=-1&&Math.abs(rect.right-innerWidth)<=1;
   });
   const box=await d.boundingBox();
   const view=page.viewportSize();
   const wide=view.width>=640,expectedWidth=wide?Math.min(view.width,448):view.width,expectedHeight=wide?view.height:view.height*.90;
   assert.ok(box&&Math.abs(box.width-expectedWidth)<=2,'Chat must use the actual reference drawer width');
   assert.ok(box&&Math.abs(box.height-expectedHeight)<=2&&Math.abs(box.x+box.width-view.width)<=1&&Math.abs(box.y+box.height-view.height)<=1,'Chat must use its bottom/right anchored reference drawer');
   assert.ok(box.x>=-1&&box.y>=-1&&box.x+box.width<=view.width+1&&box.y+box.height<=view.height+1,'Chat must fit viewport');
   const composer=await d.getByTestId('terra-ai-composer').boundingBox();
   assert.ok(composer&&composer.y+composer.height<=view.height+1,'Composer must remain inside viewport');
   const header=d.getByTestId('terra-ai-header'),stream=d.getByTestId('terra-ai-messages'),input=d.getByRole('textbox',{name:'Сообщение ассистенту'});
   for(const [width,height] of desktop?[[1280,800]]:[[320,568],[390,844]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>{const el=document.querySelector('[data-testid="terra-ai-header"]');return el&&el.getBoundingClientRect().height<=104;});
    const geo=await d.evaluate(el=>{const h=el.querySelector('[data-testid="terra-ai-header"]'),m=el.querySelector('[data-testid="terra-ai-messages"]'),f=el.querySelector('[data-testid="terra-ai-composer"]');return {header:h.getBoundingClientRect().height,stream:m.getBoundingClientRect().height,footer:f.getBoundingClientRect().height,overflow:el.scrollWidth-el.clientWidth,headerOverflow:h.scrollWidth-h.clientWidth,streamOverflow:m.scrollWidth-m.clientWidth};});
    assert.ok(geo.header<=104&&geo.stream>=220&&geo.overflow<=2&&geo.headerOverflow<=2&&geo.streamOverflow<=2,JSON.stringify(geo));
    for(const name of ['Закрыть чат','Настройки ИИ','Очистить диалог']){const r=await btn(header,name).boundingBox();assert.ok(meetsTouchTarget(r),name+' '+JSON.stringify(r));}
    const initial=await input.boundingBox();
    await input.fill('Первая строка\nВторая строка\nТретья строка\nЧетвёртая строка');
    await page.waitForFunction(()=>document.querySelector('[aria-label="Сообщение ассистенту"]').getBoundingClientRect().height>60);
    assert.ok((await input.boundingBox()).height>initial.height);
    await input.fill('');
    await stream.evaluate(el=>{el.scrollTop=0;});
    await btn(d,'К последнему сообщению').waitFor({state:'visible'});
    await btn(d,'К последнему сообщению').click();
    await btn(d,'К последнему сообщению').waitFor({state:'hidden'});
    await mkdir('artifacts/terra-v2-pilot',{recursive:true});
    await d.screenshot({path:'artifacts/terra-v2-pilot/assistant-chat-'+width+'.png'});
   }
   await page.setViewportSize(view);
   await d.getByText('QA история 0',{exact:true}).waitFor({state:'visible'});
   await d.getByText('QA история 54',{exact:true}).waitFor({state:'visible'});
   await d.getByRole('textbox',{name:'Сообщение ассистенту'}).fill('QA новый вопрос');
   await btn(d,'Отправить сообщение').click({timeout:30000});
   await d.getByText('QA ответ ассистента',{exact:true}).waitFor({state:'visible',timeout:30000});
   await close(d);
   const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
   assert.equal(saved.length,57);assert.equal(saved[0].text,'QA история 0');assert.equal(saved.at(-1).text,'**QA ответ ассистента**');
   d=await open();
   await d.getByText('QA новый вопрос',{exact:true}).waitFor({state:'visible'});
   await d.getByText('QA ответ ассистента',{exact:true}).waitFor({state:'visible'});
   await close(d);await reset(page);
   d=await open();await d.getByText('QA история 0',{exact:true}).waitFor({state:'visible'});
   await d.getByText('QA ответ ассистента',{exact:true}).waitFor({state:'visible'});
   phase='retry original question '+page.viewportSize().width;
   await d.getByRole('textbox',{name:'Сообщение ассистенту'}).fill('QA исходный вопрос');
   await btn(d,'Отправить сообщение').click();
   await btn(d,'Повторить вопрос').waitFor({state:'visible',timeout:30000});
   assert.equal(retryCalls,2);
   await btn(d,'Повторить вопрос').click();
   await d.getByText('QA восстановленный ответ',{exact:true}).waitFor({state:'visible',timeout:30000});
   assert.equal(retryCalls,3);
   assert.equal(await d.getByText('QA исходный вопрос',{exact:true}).count(),1);
   assert.equal(await btn(d,'Повторить вопрос').count(),0);
   phase='contextual shopping offer, calendar and finance '+page.viewportSize().width;
   const sendText=async text=>{await d.getByRole('textbox',{name:'Сообщение ассистенту'}).fill(text);await btn(d,'Отправить сообщение').click();};
   const snapshot=async ref=>JSON.stringify((await ref.get()).docs.map(x=>[x.id,x.data()]).sort((a,b)=>a[0].localeCompare(b[0])));
   const shoppingRef=family.collection('shopping'),eventsRef=family.collection('events');
   const [beforeShopping,beforeEvents,beforeRows]=await Promise.all([snapshot(shoppingRef),snapshot(eventsRef),snapshot(rows)]);
   await sendText('QA продукты для рецепта');await d.getByText('Если хотите, могу добавить эти продукты в список покупок.',{exact:false}).waitFor({state:'visible'});
   const previousCalls=modelCalls,start=Date.now();await sendText('Давай');
   const proposal=page.getByRole('alertdialog',{name:'Добавить покупки?'});
   await proposal.waitFor({state:'visible',timeout:15000});
   console.log('QA shopping proposal elapsed ms '+(Date.now()-start)+'; upstream calls '+(modelCalls-previousCalls));
   assert.equal(modelCalls,previousCalls);
   await proposal.getByTestId('terra-ai-proposal-details').getByText('Сыр',{exact:true}).waitFor({state:'visible'});
   await proposal.getByTestId('terra-ai-proposal-details').getByText('50 г',{exact:true}).waitFor({state:'visible'});
   await proposal.screenshot({path:'artifacts/terra-v2-pilot/assistant-shopping-'+view.width+'.png'});
   assert.equal(await snapshot(shoppingRef),beforeShopping);
   await btn(proposal,'Отмена').click();await proposal.waitFor({state:'hidden'});
   assert.equal(await snapshot(shoppingRef),beforeShopping);
   await sendText('QA дела на неделе');await d.getByText('QA календарь проверен',{exact:true}).waitFor({state:'visible',timeout:30000});
   await sendText('QA финансовая сводка');await d.getByText('QA финансовые данные проверены',{exact:true}).waitFor({state:'visible',timeout:30000});
   await sendText('QA проверенные данные при сбое');await d.getByText(/ИИ не смог сформулировать ответ/).waitFor({state:'visible',timeout:30000});
   const beforeDirect=modelCalls,directStart=Date.now();
   await sendText('Какие дела на неделе?');await d.getByText(/Планы на неделю /).waitFor({state:'visible',timeout:15000});
   await sendText('Какой баланс?');await d.getByText(/Основной баланс \(/).waitFor({state:'visible',timeout:15000});
   assert.equal(modelCalls,beforeDirect);
   console.log('QA two direct factual answers elapsed ms '+(Date.now()-directStart)+'; upstream calls 0');
   const eventProposal=page.getByRole('alertdialog',{name:'Создать событие?'});
   await sendText('QA предложи событие');await eventProposal.waitFor({state:'visible',timeout:15000});
   await eventProposal.getByText(/QA встреча ассистента/).waitFor({state:'visible'});
   assert.equal(await snapshot(eventsRef),beforeEvents);
   await btn(eventProposal,'Отмена').click();await eventProposal.waitFor({state:'hidden'});
   const txProposal=page.getByRole('alertdialog',{name:'Добавить операцию?'});
   await sendText('QA предложи расход');await txProposal.waitFor({state:'visible',timeout:15000});
   await txProposal.getByText(/QA черновик/).waitFor({state:'visible'});
   assert.equal(await snapshot(rows),beforeRows);
   await btn(txProposal,'Отмена').click();await txProposal.waitFor({state:'hidden'});
   assert.equal(await snapshot(eventsRef),beforeEvents);assert.equal(await snapshot(rows),beforeRows);
   assert.equal(await snapshot(shoppingRef),beforeShopping);
   await btn(d,'Очистить диалог').click();
   const confirm=page.getByRole('alertdialog',{name:'Очистить историю ИИ-чата?'});
   await btn(confirm,'Отмена').click();await confirm.waitFor({state:'hidden'});
   await d.getByText('QA новый вопрос',{exact:true}).waitFor({state:'visible'});
   await btn(d,'Очистить диалог').click();await btn(confirm,'Очистить историю').click();
   await confirm.waitFor({state:'hidden'});await close(d);
   d=await open();assert.equal(await d.getByText('QA новый вопрос',{exact:true}).count(),0);
   await d.getByText('Чем помочь? Можно спросить о бюджете, покупках или планах.',{exact:true}).waitFor({state:'visible'});
   await d.getByTestId('terra-ai-starters').waitFor({state:'visible'});
   await d.screenshot({path:'artifacts/terra-v2-pilot/assistant-welcome-'+view.width+'.png'});
   await close(d);
  }finally{await page.unroute(url,handler);}
 }
});
await scenario('ALFA partial import, replay, mobile review action and persistence',async()=>{
 phase='wait for review capability';
 const owner=users[0],inbox=family.collection('members').doc(owner.uid).collection('alfaReview');
 await a.waitForFunction(()=>window.__budgetAlfaReviewProtocol===1&&typeof window.__budgetAlfaReviewFinish==='function',null,{timeout:60000});
 const makeFile=(data)=>{
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Дата','Сумма','Тип','Описание','MCC код','Категория'],...data]),'QA');
  return XLSX.write(wb,{type:'buffer',bookType:'xlsx'});
 };
 const date='2026-11-25 12:34:56';
 // Exercise a populated real-layout export with a misleading preamble and formatted type column.
 const mixedBook=XLSX.utils.book_new();
 const mixedHeader=['Дата операции','Дата проводки','Название счета','Номер счета','Название карты','Номер карты','Описание операции','Сумма','Валюта','Статус','Категория','MCC код','\uFEFFТип\u00A0  операции\u200B','','Комментарий','Кэшбэк','Тип кэшбэка'];
 const mixedRow=(amount,note,mcc,category)=>[date,'','','','','',note,amount,'RUB','',category,mcc,'Расход','','','',''];
 XLSX.utils.book_append_sheet(mixedBook,XLSX.utils.aoa_to_sheet([
  ['Дата формирования выписки','Сумма операций'],[],mixedHeader,
  mixedRow('12.34','QA продукты','5411','Продукты'),
  mixedRow('23.45','ZZQXVJ7U3','9999','')
 ]),'Выписка');
 const xlsx=XLSX.write(mixedBook,{type:'buffer',bookType:'xlsx'});
 const send=async(buffer,{acceptEmpty=false,expectError=false}={})=>{
  const sha=createHash('sha256').update(buffer).digest('hex');
  await a.evaluate(({sha,acceptEmpty})=>{
   window.__budgetAlfaReviewRun=true;
   window.__qaReviewOutcome=null;
   window.addEventListener('budget:import-review-result',e=>{window.__qaReviewOutcome={kind:'result',detail:e.detail}},{once:true});
   window.addEventListener('budget:import-review-error',e=>{window.__qaReviewOutcome={kind:'error',detail:e.detail}},{once:true});
   window.__budgetAlfaReviewRequest={fileSha256:sha,scope:window.__budgetAlfaReviewScope,acceptEmpty};
  },{sha,acceptEmpty});
  await a.locator('#import-input').setInputFiles({name:'alfa_qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
  await a.waitForFunction(()=>window.__qaReviewOutcome,null,{timeout:90000});
  const result=await a.evaluate(()=>window.__qaReviewOutcome);
  assert.equal(result.kind,expectError?'error':'result',JSON.stringify(result));assert.equal(result.detail.fileSha256,sha);
  assert.equal(await a.evaluate(()=>window.__budgetAlfaReviewRequest),undefined);
  return result.detail;
 };
 phase='verified empty XLSX';
 const beforeEmpty=(await rows.get()).size;
 const empty=await send(makeFile([]),{acceptEmpty:true});
 assert.deepEqual([empty.requested,empty.created,empty.existing,empty.queued,empty.unverified,empty.emptyVerified],[0,0,0,0,0,true]);
 assert.equal((await rows.get()).size,beforeEmpty);
 assert.equal((await inbox.get()).size,0);
 phase='verified actual bank export layout';
 const realBook=XLSX.utils.book_new();
 const realHeader=['Дата операции','Дата проводки','Название счета','Номер счета','Название карты','Номер карты','Описание операции','Сумма','Валюта','Статус','Категория','MCC код','Тип','','Комментарий','Кэшбэк','Тип кэшбэка'];
 const realSheet=XLSX.utils.aoa_to_sheet([realHeader,['',...Array(12).fill(null)]]);
 realSheet['!ref']='A1:Q2';
 XLSX.utils.book_append_sheet(realBook,realSheet,'Выписка');
 const realEmpty=await send(XLSX.write(realBook,{type:'buffer',bookType:'xlsx'}),{acceptEmpty:true});
 assert.deepEqual([realEmpty.requested,realEmpty.created,realEmpty.existing,realEmpty.queued,realEmpty.unverified,realEmpty.emptyVerified],[0,0,0,0,0,true]);
 assert.equal((await rows.get()).size,beforeEmpty);
 assert.equal((await inbox.get()).size,0);
 console.log('PASS ALFA actual export layout verified empty');
 phase='old client still defers empty';
 const old=await send(makeFile([]),{expectError:true});
 assert.equal(old.code,'EMPTY_STATEMENT');
 phase='unrecognized blank XLSX retained';
 const blankBook=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(blankBook,XLSX.utils.aoa_to_sheet([['']]),'QA');
 const blank=await send(XLSX.write(blankBook,{type:'buffer',bookType:'xlsx'}),{acceptEmpty:true,expectError:true});
 assert.equal(blank.code,'EMPTY_STATEMENT');
 assert.equal((await rows.get()).size,beforeEmpty);
 assert.equal((await inbox.get()).size,0);
 phase='mixed XLSX';
 const first=await send(xlsx);
 assert.deepEqual([first.requested,first.created,first.existing,first.queued,first.unverified],[2,1,0,1,0]);
 const pending=await inbox.get();assert.equal(pending.size,1);
 const item=pending.docs[0];assert.equal(item.data().row.amount,23.45);
 assert.equal((await rows.doc(item.id).get()).exists,false,'pending row must not enter transactions');
 const saved=await rows.where('rawNote','==','QA продукты').get();assert.equal(saved.size,1);assert.equal(saved.docs[0].data().amount,12.34);assert.equal(saved.docs[0].data().type,'expense');
 console.log('PASS ALFA full export with misleading preamble and formatted type header');
 phase='replay';
 await reset(a);await a.waitForFunction(()=>window.__budgetAlfaReviewProtocol===1);
 const repeat=await send(xlsx);
 assert.deepEqual([repeat.requested,repeat.created,repeat.existing,repeat.queued,repeat.unverified],[2,0,1,1,0]);
 assert.equal((await inbox.get()).size,1);assert.equal((await rows.where('rawNote','==','QA продукты').get()).size,1);
 phase='review after reload';
 await reset(a);await a.waitForFunction(()=>window.__budgetAlfaReviewProtocol===1);
 const action=a.getByTestId('alfa-review-open');
 await action.waitFor({state:'visible',timeout:20000});assert.match(await action.textContent(),/На разбор: 1/);
 assert.equal(await b.getByTestId('alfa-review-open').count(),0);
 phase='calendar notification event navigation';
 const qaEvent=family.collection('events').doc();
 const qaTitle='QA переход из уведомления в календарь';
 await qaEvent.set({id:qaEvent.id,title:qaTitle,description:'Проверка уведомлений',date:'2026-12-02',time:'12:00',duration:1,memberIds:[],kind:'event',reminders:[]});
 const notificationStorageKey='terra:notifications:v1:'+JSON.stringify([fid,users[0].uid]);
 await a.evaluate(({key,eventId})=>{
  const state={notifications:[{id:'calendar_qa_navigation',title:'Напоминание о событии',message:'QA переход из уведомления в календарь',date:new Date().toISOString(),type:'info',isRead:false,target:{kind:'plan-event',eventId,date:'2026-12-02'}}],dismissedIds:[],reminders:[]};
  localStorage.setItem(key,JSON.stringify(state));
 },{key:notificationStorageKey,eventId:qaEvent.id});
 await reset(a);
 await a.setViewportSize({width:390,height:844});
 const qaBell=a.locator('[data-solis-header] button[aria-label="Уведомления"]:visible');
 await qaBell.waitFor({state:'visible'});
 await qaBell.click();
 const qaNotifications=a.getByTestId('terra-notifications-dialog');
 await qaNotifications.getByRole('button',{name:'Открыть событие'}).click();
 await qaNotifications.waitFor({state:'hidden'});
 await a.locator('[data-tab-panel="plans"]').waitFor({state:'visible'});
 const qaEventDialog=a.getByRole('dialog',{name:'Редактировать план'});
 await qaEventDialog.waitFor({state:'visible',timeout:20000});
 await qaEventDialog.locator('#event-title-input').waitFor({state:'visible'});
 assert.equal(await qaEventDialog.locator('#event-title-input').inputValue(),qaTitle);
 await mkdir('artifacts/terra-v2-pilot',{recursive:true});
 await a.screenshot({path:'artifacts/terra-v2-pilot/calendar-notification-open-event-390.png',animations:'disabled'});
 console.log('PASS calendar notification opens matching event on mobile');
 await a.keyboard.press('Escape');
 await qaEvent.delete();
 await qaBell.click();
 await qaNotifications.getByRole('button',{name:'Открыть событие'}).click();
 await qaNotifications.waitFor({state:'visible'});
 await a.getByText('Событие больше недоступно').waitFor({state:'visible',timeout:10000});
 await qaNotifications.getByRole('button',{name:'Закрыть'}).click();
 await a.evaluate(key=>localStorage.removeItem(key),notificationStorageKey);
 await reset(a);
 console.log('PASS deleted calendar event does not navigate');
 phase='notification review navigation';
 await a.setViewportSize({width:390,height:844});
 const mobileBell=a.locator('[data-solis-header] button[aria-label="Уведомления"]').first();
 await mobileBell.waitFor({state:'visible'});
 const bellDescriptionId=await mobileBell.getAttribute('aria-describedby');
 assert.ok(bellDescriptionId,'Mobile bell exposes pending review count');
 assert.match(await a.locator(`[id="${bellDescriptionId}"]`).innerText(),/Уведомлений: 1, операций на разбор: 1/,'One pending operation is one notification');
 phase='shared notification count in both mobile chat headers';
 await clickIslandRoute(a,'Чат');
 const chat=a.locator('[data-tab-panel="chat"]');
 const chatBell=a.locator('[data-solis-header]').getByRole('button',{name:'Уведомления',exact:true}).filter({visible:true});
 const checkChatBell=async()=>{
  await chatBell.waitFor({state:'visible'});
  assert.equal(await chatBell.count(),1);
  const description=await chatBell.getAttribute('aria-describedby');
  assert.ok(description);
  assert.match(await a.locator('[id="'+description+'"]').innerText(),/Уведомлений: 1, операций на разбор: 1/);
  assert.equal(await chatBell.locator('[data-terra-unread-indicator]').count(),1);
  assert.ok(meetsTouchTarget(await chatBell.boundingBox()));
 };
 await visible(chat.getByRole('button',{name:'К спискам чатов'})).waitFor({state:'visible'});
 await checkChatBell();
 await chatBell.click();
 await a.getByTestId('terra-notifications-dialog').waitFor({state:'visible'});
 await a.getByTestId('terra-notifications-dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
 await a.getByTestId('terra-notifications-dialog').waitFor({state:'hidden'});
 await visible(chat.getByRole('button',{name:'К спискам чатов'})).click();
 await visible(chat.getByRole('heading',{name:'Семейные беседы',exact:true})).waitFor({state:'visible'});
 await checkChatBell();
 await a.screenshot({path:'artifacts/terra-v2-pilot/chat-shared-notification-list-390.png',animations:'disabled'});
 await clickIslandRoute(a,'Фокус');
 await mobileBell.waitFor({state:'visible'});
 console.log('PASS shared chat notification action in both mobile headers');
 phase='notification review navigation';
 await mobileBell.click();
 const notificationsDialog=a.getByTestId('terra-notifications-dialog');
 await notificationsDialog.waitFor({state:'visible'});
 const reviewNotice=notificationsDialog.getByTestId('pending-review-notification');
 await reviewNotice.waitFor({state:'visible'});
 assert.match(await reviewNotice.innerText(),/На разбор: 1/);
 const unreadReviewFilter=notificationsDialog.getByRole('button',{name:/^Новые/});
 const unreadReviewText=(await unreadReviewFilter.innerText()).replace(/\s+/g,' ').trim();
 assert.equal(unreadReviewText,'Новые 1','Unread tab and bell use the same notification count; normalize rendered flex whitespace only');
 assert.equal(await notificationsDialog.getByRole('button',{name:'Новые 1',exact:true}).count(),1,'Unread count is also exposed in the accessible name');
 await a.screenshot({path:'artifacts/terra-v2-pilot/notifications-pending-review-390.png',animations:'disabled'});
 await notificationsDialog.getByTestId('notification-open-review').click();
 await notificationsDialog.waitFor({state:'hidden'});
 console.log('PASS mobile notification opens pending Alfa review');
 const dialog=a.getByRole('dialog',{name:'Операции на разбор',exact:true});await dialog.waitFor({state:'visible'});
 phase='review geometry and keyboard controls';
 const originalViewport=a.viewportSize();
 const personalThemeRef=family.collection('members').doc(owner.uid).collection('config').doc('settings');
 const originalTheme=(await personalThemeRef.get()).data()?.theme??'light';
 await mkdir('artifacts/terra-v2-pilot',{recursive:true});
 try{
 for(const theme of ['light','dark']){
  await personalThemeRef.set({theme},{merge:true});
  await a.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme);
  await dialog.waitFor({state:'visible'});
 for(const [width,height] of [[320,568],[390,844],[1440,900]]){
  const label=theme+'-'+width;
  await a.setViewportSize({width,height});
  const header=dialog.getByTestId('import-header'),list=dialog.getByTestId('import-scroll'),footer=dialog.getByTestId('import-footer');
  await list.evaluate(el=>{el.scrollTop=0;});
  // Capture before assertions, including both themes and narrow viewports.
  await dialog.screenshot({path:'artifacts/terra-v2-pilot/budget-import-review-'+label+'-geometry.png',animations:'disabled'});
  // Check actually painted colors, not opaque interpretations of CSSOM
  // color(srgb ... / alpha). Both the field and outside boundary must pass.
  const actual=await dialog.evaluate(root=>{
    const cvs=document.createElement('canvas');cvs.width=cvs.height=1;const ctx=cvs.getContext('2d',{willReadFrequently:true});
    const parse=c=>{ctx.clearRect(0,0,1,1);ctx.fillStyle='rgba(0,0,0,0)';ctx.fillStyle=c;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].map((n,i)=>i===3?n/255:n);};
    const blend=(a,b)=>a.slice(0,3).map((v,i)=>v*a[3]+b[i]*(1-a[3]));
    const painted=e=>{const raw=[];for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n),bg=parse(s.backgroundColor);raw.push({color:s.backgroundColor,rgba:bg,image:s.backgroundImage});if(bg[3]>=.9999)break;}let bg=[255,255,255];for(const v of raw.slice().reverse())bg=blend(v.rgba,bg);return{raw,bg,solid:raw.at(-1)?.rgba[3]>=.9999&&raw.every(v=>v.image==='none')};};
    const lum=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0),ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
    const badge=root.querySelector('[data-testid=import-unrecognized-status]'),search=root.querySelector('input[aria-label="Поиск по выписке"]'),bulb=painted(badge),field=painted(search),s=getComputedStyle(search),ancestor=painted(search.parentElement),bc=parse(s.borderTopColor),outer=s.backgroundClip==='padding-box'?ancestor.bg:field.bg,border=blend(bc,outer),fg=parse(getComputedStyle(search,'::placeholder').color),warning=parse(getComputedStyle(badge).color);
    return {badge:{fg:getComputedStyle(badge).color,background:bulb,ratio:ratio(blend(warning,bulb.bg),bulb.bg)},search:{fg:getComputedStyle(search,'::placeholder').color,bg:field,clip:s.backgroundClip,borderColor:s.borderTopColor,borderPainted:border,ancestor,placeholderRatio:ratio(blend(fg,field.bg),field.bg),boundaryRatio:ratio(border,field.bg),externalBoundaryRatio:ratio(border,ancestor.bg)}};
  });
  assert.ok(actual.badge.background.solid&&actual.badge.ratio>=4.5,'Import '+label+' actual unrecognized status contrast '+JSON.stringify(actual.badge));
  assert.ok(actual.search.bg.solid&&actual.search.placeholderRatio>=4.5,'Import '+label+' actual search placeholder contrast '+JSON.stringify(actual.search));
  assert.ok(actual.search.ancestor.solid&&actual.search.boundaryRatio>=3&&actual.search.externalBoundaryRatio>=3,'Import '+label+' actual composited search boundary contrast '+JSON.stringify(actual.search));
  console.log('PASS ACTUAL IMPORT CONTRAST '+label+' '+JSON.stringify(actual));
  for(const area of [header,list,footer]){
   const geometry=await area.evaluate(el=>({id:el.dataset.testid,width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,overflowing:[...el.querySelectorAll('*')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().right>el.getBoundingClientRect().right+2&&!n.closest('[aria-label="Фильтр операций выписки"]')).slice(0,8).map(n=>({tag:n.tagName,label:n.getAttribute('aria-label'),width:n.getBoundingClientRect().width,right:n.getBoundingClientRect().right}))}));
   assert.ok(geometry.scrollWidth<=geometry.width+2,'Import '+width+' horizontal overflow '+JSON.stringify(geometry));
  }
  const searchBox=await header.getByRole('searchbox',{name:'Поиск по выписке'}).boundingBox();
  assert.ok(searchBox.width>=Math.min(192,width-32)&&searchBox.height>=43.999,'Import '+width+' search collapsed '+JSON.stringify(searchBox));
  assert.ok((await list.boundingBox()).height>=(width===320?144:100),'Import '+width+' list squeezed by chrome');
  const cancel=await footer.getByRole('button',{name:'Отмена',exact:true}).boundingBox();const submit=await footer.getByRole('button',{name:'Импортировать все (1)',exact:true}).boundingBox();
  assert.ok(cancel.height>=43.999&&submit.height>=43.999,'Import footer touch target');
  if(width===320){
   assert.ok(Math.abs(cancel.y-submit.y)<=1,'Import footer primary and cancel waste a row '+JSON.stringify({cancel,submit}));
   assert.ok((await list.boundingBox()).height>=180,'Import first review list has insufficient useful height');
   const density=await header.evaluate(el=>({top:parseFloat(getComputedStyle(el).paddingTop),bottom:parseFloat(getComputedStyle(el).paddingBottom)}));
   assert.ok(density.top<=6&&density.bottom<=6,'Compact 320px import header spacing '+JSON.stringify(density));
   const firstRow=await list.locator('[data-import-row]').first().boundingBox();
   const listBox=await list.boundingBox();
   assert.ok(firstRow&&firstRow.y<listBox.y+listBox.height,'First import operation must start inside the initial list viewport');
  }
  const reviewActions=dialog.getByTestId('import-review-actions');
  assert.equal(await reviewActions.getByRole('button',{name:/^Предложить категории/}).count(),1);
  assert.equal(await reviewActions.getByRole('button',{name:'Назначить всем без категории'}).count(),1);
  for(const control of await reviewActions.getByRole('button').all())assert.ok(meetsTouchTarget(await control.boundingBox()),'Import review action target');
  const axes=await Promise.all([header,list,footer].map(area=>area.evaluate(el=>{const r=el.getBoundingClientRect();const s=getComputedStyle(el);return [r.left+parseFloat(s.paddingLeft),r.right-parseFloat(s.paddingRight)];})));
  assert.ok(axes.every(x=>Math.abs(x[0]-axes[0][0])<=1&&Math.abs(x[1]-axes[0][1])<=1),'Import '+width+' inconsistent inset');
  const close=dialog.getByRole('button',{name:'Закрыть модальное окно',exact:true});assert.ok(meetsTouchTarget(await close.boundingBox()));
  const remember=dialog.getByRole('checkbox',{name:'Запомнить правило для будущих выписок'});
  await remember.focus();await a.keyboard.press('Space');assert.equal(await remember.isChecked(),true,'keyboard remember rule');
  await a.keyboard.press('Space');assert.equal(await remember.isChecked(),false,'keyboard undo remember rule');
  await dialog.screenshot({path:'artifacts/terra-v2-pilot/budget-import-review-'+label+'.png',animations:'disabled'});
  console.log('PASS BUDGET IMPORT GEOMETRY '+label+' contrast, keyboard and scroll');
 }
 }
 }finally{
  await personalThemeRef.set({theme:originalTheme},{merge:true});
  if(originalTheme==='light'||originalTheme==='dark')await a.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),originalTheme);
  if(originalViewport)await a.setViewportSize(originalViewport);
 }
 phase='review filters and consistent counts';
 const filters=dialog.getByRole('group',{name:'Фильтр операций выписки'});
 const without=filters.getByRole('button',{name:'Без категории 1',exact:true});
 const all=filters.getByRole('button',{name:'Все 1',exact:true});
 const search=dialog.getByRole('searchbox',{name:'Поиск по выписке'});
 for(const control of [without,all,search]){
  const rect=await control.boundingBox();assert.ok(meetsTouchTarget(rect),'Import control target too small');
 }
 await without.click();
 assert.equal(await without.getAttribute('aria-pressed'),'true');
 assert.equal(await dialog.locator('[data-import-row][data-needs-category="true"]').count(),1);
 assert.equal(await btn(dialog,'Импортировать все (1)').isDisabled(),true);
 await search.fill('QA_NO_MATCH_98473201');
 assert.equal(await dialog.locator('[data-import-row]').count(),0);
 await dialog.getByText('Операций по выбранным фильтрам не найдено',{exact:true}).waitFor({state:'visible'});
 const clearSearch=dialog.getByRole('button',{name:'Очистить поиск по выписке',exact:true});
 await clearSearch.click();
 assert.equal(await search.inputValue(),'','Shared search clear resets only the query');
 assert.equal(await search.evaluate(el=>document.activeElement===el),true,'Shared search restores focus');
 assert.equal(await without.getAttribute('aria-pressed'),'true','Clearing search preserves selected category filter');
 assert.equal(await dialog.locator('[data-import-row]').count(),1);
 phase='keyboard category disclosures and focus restoration';
 const categoryButton=btn(dialog,'Выбрать категорию');
 const batchButton=btn(dialog,'Назначить всем без категории');
 const categorySearch=dialog.getByPlaceholder('Поиск категории или подкатегории...');
 for(const trigger of [categoryButton,batchButton]){
  await trigger.focus();await a.keyboard.press('Enter');
  await categorySearch.waitFor({state:'visible'});
  await categorySearch.focus();await a.keyboard.press('Escape');
  await categorySearch.waitFor({state:'hidden'});
  assert.equal(await dialog.isVisible(),true,'Escape must retain import preview');
  assert.equal(await trigger.evaluate(el=>document.activeElement===el),true,'Escape must restore category trigger');
  assert.equal(await dialog.locator('[data-import-row]').count(),1);
  assert.equal((await rows.doc(item.id).get()).exists,false,'keyboard disclosure must not import');
 }
 await categoryButton.focus();await a.keyboard.press('Enter');
 await categorySearch.fill('Продукты');
 const food=btn(dialog,'Продукты');await food.focus();await a.keyboard.press('Enter');
 await categorySearch.waitFor({state:'hidden'});
 assert.equal(await dialog.locator('[data-import-row]').count(),0,'assigned row exits without-category filter');
 assert.equal(await search.evaluate(el=>document.activeElement===el),true,'removed row restores focus to preview search');
 await all.click();
 assert.equal(await dialog.locator('[data-import-row][data-needs-category="false"]').count(),1);
 console.log('PASS ALFA keyboard category disclosures and filtered-row focus restoration');

 phase='create and immediately assign long category in import preview';
 const longCategory='QA категория '+ 'ОченьДлинноеНазвание'.repeat(5);
 const beforeCategoryViewport=a.viewportSize();
 await a.setViewportSize({width:320,height:568});
 const rowCategory=dialog.locator('[data-import-row]').getByRole('button',{name:'Продукты',exact:true});
 await rowCategory.click();
 await categorySearch.fill(longCategory);
 await dialog.getByTitle('Создать новую категорию',{exact:true}).click();
 await btn(dialog,'Создать и назначить').click();
 const newCategoryButton=dialog.locator('[data-import-row]').getByRole('button',{name:longCategory,exact:true});
 await newCategoryButton.waitFor({state:'visible'});
 const geometry=await newCategoryButton.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,parentWidth:el.parentElement.clientWidth,rect:el.getBoundingClientRect().width}));
 assert.ok(geometry.scrollWidth<=geometry.width+2&&geometry.rect<=geometry.parentWidth+2,'Long import category must wrap inside its row '+JSON.stringify(geometry));
 await dialog.screenshot({path:'artifacts/terra-v2-pilot/budget-import-long-category-320.png',animations:'disabled'});
 await newCategoryButton.click();
 await categorySearch.fill('Продукты');
 await btn(dialog,'Продукты').click();
 await rowCategory.waitFor({state:'visible'});
 const createdCategories=await family.collection('categories').where('label','==',longCategory).get();
 assert.equal(createdCategories.size,1,'category persisted exactly once before assignment');
 await createdCategories.docs[0].ref.delete();
 if(beforeCategoryViewport)await a.setViewportSize(beforeCategoryViewport);

 assert.equal(await filters.getByRole('button',{name:'Без категории 0',exact:true}).count(),1);
 assert.equal(await btn(dialog,'Импортировать все (1)').isEnabled(),true);
 await btn(dialog,'Импортировать все (1)').evaluate(button=>{button.click();button.click();});
 console.log('PASS TERRA import filter counts, search, category readiness and duplicate click');
 await dialog.waitFor({state:'hidden',timeout:30000});
 const resolved=await currentDoc(rows.doc(item.id),x=>x.exists,'resolved bank transaction');
 assert.equal(resolved.data().amount,23.45);assert.equal(resolved.data().memberId,'a');assert.equal(resolved.data().category,'food');
 await currentDoc(item.ref,x=>!x.exists,'queue removed only after save');
 await action.waitFor({state:'hidden'});
 phase='notification cleared after review';
 await a.setViewportSize({width:390,height:844});
 const resolvedBell=a.locator('[data-solis-header] button[aria-label="Уведомления"]').first();
 await resolvedBell.waitFor({state:'visible'});
 await resolvedBell.click();
 const resolvedNotifications=a.getByTestId('terra-notifications-dialog');
 await resolvedNotifications.waitFor({state:'visible'});
 assert.equal(await resolvedNotifications.getByTestId('pending-review-notification').count(),0,'Resolved transaction must disappear from notifications');
 await a.screenshot({path:'artifacts/terra-v2-pilot/notifications-after-review-390.png',animations:'disabled'});
 await resolvedNotifications.getByRole('button',{name:'Закрыть',exact:true}).first().click();
 await resolvedNotifications.waitFor({state:'hidden'});
 console.log('PASS pending review notification clears after confirmed save');
 phase='replay after resolution';
 await reset(a);await a.waitForFunction(()=>window.__budgetAlfaReviewProtocol===1);
 const final=await send(xlsx);
 assert.deepEqual([final.requested,final.created,final.existing,final.queued,final.unverified],[2,0,2,0,0]);
 assert.equal((await inbox.get()).size,0);
 phase='defer savings';
 const saving=await send(makeFile([[date,'34.56','Расход','Перевод на накопительный счет','','']]));
 assert.deepEqual([saving.requested,saving.created,saving.existing,saving.queued,saving.unverified],[1,0,0,1,0]);
 const transfers=await inbox.get();assert.equal(transfers.size,1);assert.equal(transfers.docs[0].data().reason,'savings');
 assert.equal((await rows.doc(transfers.docs[0].id).get()).exists,false);
 // Emulator-only cleanup, no real data touched. Leave finance state unchanged for other tests.
 await transfers.docs[0].ref.delete();await rows.doc(item.id).delete();await saved.docs[0].ref.delete();
 console.log('PASS ALFA review end to end; no duplicate, manual resolution, savings deferred');
});
await scenario('PLN-03/04/06 event create, cross-user edit, checklist, delete',async()=>{
 await nav(b,'plans','Планы');
 await panel(b,'plans').getByRole('combobox',{name:'Вид календаря',exact:true}).selectOption('day');
 phase='event create editor';await btn(panel(b,'plans'),'Добавить событие').click();
 const d=eventDialog(b);await d.waitFor({state:'visible'});
 await d.locator('#event-title-input').fill('QA событие');
 await d.getByPlaceholder('Добавить пункт (билеты, термос)...').fill('QA пункт');
 await btn(d,'Добавить пункт чек-листа').click();
 phase='event save';await btn(d,'Создать').click();await d.waitFor({state:'hidden'});
 const saved=await findOne('events','title','QA событие');
 assert.equal(saved.data().checklist[0].text,'QA пункт');
 const date=saved.data().date;
 phase='event edit from other user';await openEvent(a,'QA событие');
 await eventDialog(a).locator('#event-title-input').fill('QA событие изменено');
 await btn(eventDialog(a),'Сохранить').click();await eventDialog(a).waitFor({state:'hidden'});
 await currentDoc(saved.ref,x=>x.exists&&x.data().title==='QA событие изменено','event rename');
 assert.equal((await saved.ref.get()).data().date,date);
 phase='event reload and delete';await reset(b);await openEvent(b,'QA событие изменено');
 await btn(eventDialog(b),'Удалить событие').click();await btn(eventDialog(b),'Да, удалить').click();
 await eventDialog(b).waitFor({state:'hidden'});
 await currentDoc(saved.ref,x=>!x.exists,'event deletion');
});
await scenario('OVR quick shopping decimal units and two-account completion',async()=>{
 const shopping=family.collection('shopping');
 const ledgerBefore=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 await nav(b,'overview','Фокус');
 const card=panel(b,'overview').getByTestId('overview-shopping-card').filter({visible:true}).first();
 const input=card.getByRole('textbox',{name:'Название новой покупки'});
 phase='overview decimal preview';
 await card.getByRole('button',{name:'Добавить покупку',exact:true}).click();
 await input.waitFor({state:'visible'});
 await input.fill('QA молоко точность 1,5 л; QA сыр точность 25 г');
 const preview=card.getByTestId('overview-shopping-preview');
 await preview.getByText('1,5 л',{exact:true}).waitFor({state:'visible'});
 await preview.getByText('25 г',{exact:true}).waitFor({state:'visible'});
 phase='save both quantities';
 await btn(card,'Добавить в список покупок').click();
 const milk=await findOne('shopping','title','QA молоко точность');
 const cheese=await findOne('shopping','title','QA сыр точность');
 assert.equal(milk.data().amount,'1.5');assert.equal(milk.data().unit,'л');
 assert.equal(cheese.data().amount,'25');assert.equal(cheese.data().unit,'г');
 phase='other account sees and completes item';
 await nav(a,'shopping','Покупки');
 await btn(panel(a,'shopping'),'Редактировать товар: QA молоко точность').waitFor({state:'visible'});
 await btn(card,'Отметить покупку «QA молоко точность» как выполненную').click();
 await currentDoc(milk.ref,s=>s.exists&&s.data().completed===true&&typeof s.data().completedAt==='number','overview completion timestamp');
 await btn(panel(a,'shopping'),'Редактировать товар: QA молоко точность').waitFor({state:'hidden'});
 assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBefore,'Quick shopping changed ledger');
 await Promise.all([milk.ref.delete(),cheese.ref.delete()]);
});
await scenario('SHP-02/03 shopping create, mobile rename, quantity, bought/restore, delete',async()=>{
 await nav(b,'shopping','Покупки');let p=panel(b,'shopping');
 phase='shopping quick add';
 await p.getByRole('textbox',{name:'Быстрое добавление товаров'}).fill('QA молоко');
 await btn(p,'Добавить товары в общий список').click();
 const saved=await findOne('shopping','title','QA молоко');
 phase='mobile shopping edit';await nav(a,'shopping','Покупки');
 await btn(panel(a,'shopping'),'Редактировать товар: QA молоко').click();
 const shoppingViewport=a.viewportSize();
 await a.setViewportSize({width:320,height:400});
 const shoppingEditor=a.getByTestId('terra-shopping-editor');
 await shoppingEditor.waitFor({state:'visible'});
 await a.waitForFunction(()=>{const e=document.querySelector('[data-testid="terra-shopping-editor"]');if(!e)return false;const f=e.querySelector('[data-terra-dialog-footer]'),b=e.querySelector('[data-terra-dialog-body]');if(!f||!b)return false;const r=f.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&b.scrollHeight>b.clientHeight;});
 await a.getByPlaceholder('Например: Сыр Российский').fill('QA молоко изменено');
 await a.setViewportSize(shoppingViewport);
 await btn(a,'Сохранить изменения').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().title==='QA молоко изменено','shopping rename');
 phase='desktop quantity and complete';
 const prior=(await saved.ref.get()).data();
 const step=['кг','л'].includes(String(prior.unit??'шт').trim().toLowerCase())?0.5:1;
 const expectedAmount=(Math.round(Number(prior.amount)*10)+Math.round(step*10))/10;
 await btn(p,'Увеличить количество: QA молоко изменено').click();
 await currentDoc(saved.ref,x=>x.exists&&Number(x.data().amount)===expectedAmount,'shopping quantity');
 phase='desktop precision in product editor';
 await btn(p,'Редактировать товар: QA молоко изменено').click();
 await btn(b,'Единица: л').click();
 const amountInput=b.getByRole('textbox',{name:'Количество товара',exact:true});
 await amountInput.fill('0,125');
 assert.equal(await amountInput.inputValue(),'0,125','editor must not silently round decimal amount');
 await btn(b,'Сохранить изменения').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().amount==='0.125'&&x.data().unit==='л','desktop exact quantity persistence');
 phase='desktop duplicate preview follows normalized unit and real merge';
 await btn(p,'Добавить товар').click();
 await b.getByPlaceholder('Например: Сыр маасдам, Хлеб, Яблоки...').fill('QA молоко изменено');
 await btn(b,'Единица: шт').click();
 const mergePreview=b.getByTestId('shopping-merge-preview');
 await mergePreview.waitFor({state:'hidden'});
 await btn(b,'Единица: л').click();
 await b.getByRole('textbox',{name:'Количество товара',exact:true}).fill('0,025');
 await mergePreview.waitFor({state:'visible'});
 assert.match(await mergePreview.innerText(),/После добавления: 0\.15 л/);
 assert.equal(await b.getByRole('button',{name:'Отдельной позицией',exact:true}).count(),0);
 await btn(b,'Добавить в список').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().amount==='0.15','desktop duplicate quantity merged');
 assert.equal((await family.collection('shopping').where('title','==','QA молоко изменено').get()).size,1,'must not create a second card');
 await p.getByRole('checkbox',{name:'Отметить купленным: QA молоко изменено',exact:true}).locator('xpath=..').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().completed===true,'shopping purchased');
 phase='restore from completed';await btn(p,'Вернуть в список: QA молоко изменено').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().completed===false,'shopping restore');
 phase='delete exact product';await btn(p,'Удалить товар: QA молоко изменено').click();
 await currentDoc(saved.ref,x=>!x.exists,'shopping deletion');
 await btn(panel(a,'shopping'),'Редактировать товар: QA молоко изменено').waitFor({state:'hidden'});
});
await scenario('SHP-TG live shopping message edits confirmed full list without duplicates',async()=>{
 const shopping=family.collection('shopping');
 const personal=family.collection('members').doc(users[0].uid).collection('config').doc('settings');
 const prior=(await personal.get()).data()||{};
 const token='123456:emulator-only-shopping', chatId='123456789';
 const fixtureIds=['qa-telegram-milk','qa-telegram-bread'];
 const calls=[];
 let messageId=721;
 const ledgerBefore=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 const pattern='https://api.telegram.org/**';
 const fakeTelegram=async route=>{
  const req=route.request(),method=new URL(req.url()).pathname.split('/').at(-1);
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(!['sendMessage','editMessageText'].includes(method))return route.fulfill({status:400,headers,contentType:'application/json',body:JSON.stringify({ok:false,description:'unexpected fake method'})});
  const payload=req.postDataJSON();
  calls.push({method,payload});
  return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify({ok:true,result:{message_id:method==='sendMessage'?messageId++:payload.message_id}})});
 };
 await a.route(pattern,fakeTelegram);
 try{
  phase='activate personal Telegram settings and seed confirmed list';
  await personal.set({telegramBotToken:token,telegramChatId:chatId,telegramApiUrl:'',telegramState:FieldValue.delete()},{merge:true});
  const make=(id,title,amount,completed)=>({id,title,amount,unit:'шт',category:'other',priority:'medium',memberId:'a',completed});
  await Promise.all([shopping.doc(fixtureIds[0]).set(make(fixtureIds[0],'QA TG Молоко','2',false)),shopping.doc(fixtureIds[1]).set(make(fixtureIds[1],'QA TG Хлеб','1',true))]);
  await reset(a);await nav(a,'shopping','Покупки');
  await btn(panel(a,'shopping'),'Редактировать товар: QA TG Молоко').waitFor({state:'visible'});
  phase='first manual send includes completed items';
  await btn(a,'Отправить список в Telegram').click();
  let state=(await currentDoc(personal,s=>s.data()?.telegramState?.lastShoppingMessageId===721&&!s.data()?.telegramState?.lease,'first Telegram message')).data().telegramState;
  assert.ok(state.binding&&state.digest);assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
  assert.match(calls[0].payload.text,/☐ QA TG Молоко · 2 шт/);
  assert.match(calls[0].payload.text,/✓ <s>QA TG Хлеб · 1 шт<\/s>/);
  phase='quantity changed from another account';
  await nav(b,'shopping','Покупки');
  await btn(panel(b,'shopping'),'Увеличить количество: QA TG Молоко').click();
  await currentDoc(shopping.doc(fixtureIds[0]),s=>s.data()?.amount==='3','shopping amount saved');
  state=(await currentDoc(personal,s=>s.data()?.telegramState?.digest!==state.digest&&!s.data()?.telegramState?.lease,'automatic Telegram update')).data().telegramState;
  assert.equal(state.lastShoppingMessageId,721);
  assert.match(calls.at(-1).payload.text,/☐ QA TG Молоко · 3 шт/);
  assert.equal(calls.at(-1).payload.message_id,721);
  phase='bought item is struck through';
  await panel(b,'shopping').getByRole('checkbox',{name:'Отметить купленным: QA TG Молоко',exact:true}).locator('xpath=..').click();
  state=(await currentDoc(personal,s=>s.data()?.telegramState?.digest!==state.digest&&!s.data()?.telegramState?.lease,'completed Telegram update')).data().telegramState;
  assert.match(calls.at(-1).payload.text,/✓ <s>QA TG Молоко · 3 шт<\/s>/);
  phase='reload does not send or edit unchanged list';
  const beforeReload=calls.length;
  await reset(a);await nav(a,'shopping','Покупки');
  await a.waitForTimeout(1800);
  assert.equal(calls.length,beforeReload);
  phase='confirmed item deletion after reload';
  await shopping.doc(fixtureIds[1]).delete();
  state=(await currentDoc(personal,s=>s.data()?.telegramState?.digest!==state.digest&&!s.data()?.telegramState?.lease,'delete Telegram update')).data().telegramState;
  assert.doesNotMatch(calls.at(-1).payload.text,/QA TG Хлеб/);
  assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
  assert.ok(calls.slice(1).every(c=>c.method==='editMessageText'&&c.payload.message_id===721));
  assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBefore,'Telegram sync changed ledger');
  console.log('PASS shopping Telegram first send, cross-account edit, completion, reload and delete with one message ID');
 }finally{
  const restore=Object.fromEntries(['telegramBotToken','telegramChatId','telegramApiUrl','telegramState'].map(k=>[k,prior[k]===undefined?FieldValue.delete():prior[k]]));
  await personal.set(restore,{merge:true});
  await Promise.all(fixtureIds.map(id=>shopping.doc(id).delete()));
  await a.unroute(pattern,fakeTelegram);
 }
});
await scenario('SHP Terra filtered clear, template preview and pantry transfer',async()=>{
 const shopping=family.collection('shopping'),stock=family.collection('pantry');
 const ledgerBefore=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 const titles=['QA clear visible','QA keep hidden','QA pantry move'];
 const ids=['terra-clear-visible','terra-keep-hidden','terra-pantry-move'];
 await Promise.all(ids.map((id,i)=>shopping.doc(id).set({id,title:titles[i],amount:'2.5',unit:'л',category:'drinks',priority:'medium',memberId:'a',completed:true,completedAt:Date.now()})));
 await nav(b,'shopping','Покупки');await nav(a,'shopping','Покупки');
 const p=panel(b,'shopping'),q=panel(a,'shopping');
 const search=p.getByRole('textbox',{name:'Поиск по товарам в семейном списке'});
 phase='filtered clear on desktop';await search.fill(titles[0]);
 await btn(p,'Вернуть в список: '+titles[0]).waitFor({state:'visible'});
 await btn(p,'Очистить купленные товары').click();
 await btn(p,'Подтвердить удаление 1 купленных товаров').click();
 await currentDoc(shopping.doc(ids[0]),snap=>!snap.exists,'filtered row deleted');
 assert.equal((await shopping.doc(ids[1]).get()).exists,true,'Hidden completed row was deleted');
 assert.equal((await shopping.doc(ids[2]).get()).exists,true);
 phase='pantry move on desktop';await search.fill(titles[2]);
 const move=btn(p,'В кладовку: '+titles[2]);await move.waitFor({state:'visible'});
 const box=await move.boundingBox();assert.ok(meetsTouchTarget(box));
 await move.evaluate(button=>{button.click();button.click();});
 await currentDoc(shopping.doc(ids[2]),snap=>!snap.exists,'moved source removed');
 const moved=await findOne('pantry','title',titles[2]);assert.equal(moved.data().amount,'2.5');assert.equal(moved.data().unit,'л');
 phase='other account pantry view';
 await btn(q,/^Кладовая/,false).click();
 const stockRow=q.locator('[data-pantry-id="'+moved.id+'"]');await stockRow.waitFor({state:'visible',timeout:20000});assert.match(await stockRow.innerText(),/2\.5 л/);
 phase='edit inventory quantity, unit and expiry on mobile';
 await btn(stockRow,'Редактировать запас: '+titles[2]).click();
 const editor=q.getByRole('form',{name:'Редактирование запаса'});
 await editor.waitFor({state:'visible'});
 await editor.getByLabel('Количество',{exact:true}).fill('1,25');
 await editor.getByLabel('Единица',{exact:true}).fill('кг');
 await editor.getByLabel('Годен до',{exact:true}).fill('2028-02-29');
 await btn(editor,'Сохранить').click();
 await currentDoc(moved.ref,snap=>snap.data()?.amount==='1.25'&&snap.data()?.unit==='кг'&&snap.data()?.expiryDate==='2028-02-29','inventory edit persisted');
 await btn(p,/^Кладовая/,false).click();
 const peerStock=p.locator('[data-pantry-id="'+moved.id+'"]');
 await peerStock.waitFor({state:'visible',timeout:20000});
 await b.waitForFunction(id=>Array.from(document.querySelectorAll('[data-pantry-id]')).some(el=>el.getAttribute('data-pantry-id')===id&&el.textContent.includes('1.25 кг')&&el.getClientRects().length),moved.id).catch(async()=>{assert.match(await peerStock.innerText(),/1\.25 кг/);});
 await btn(p,'К покупкам').click();
 await btn(q,'К покупкам').click();
 phase='template preview does not write';
 const before=JSON.stringify((await shopping.get()).docs.map(doc=>[doc.id,doc.data()]));
 await btn(p,/Быстрые списки/,false).click();
 await btn(p,'Продукты на неделю · 4').click();
 const preview=p.getByRole('region',{name:'Состав быстрого списка'});await preview.waitFor({state:'visible'});
 assert.equal(await preview.locator('li').count(),4);assert.match(await preview.innerText(),/Молоко/);
 assert.equal(JSON.stringify((await shopping.get()).docs.map(doc=>[doc.id,doc.data()])),before);
 await btn(preview,'Отмена').click();await preview.waitFor({state:'hidden'});
 await btn(p,/Быстрые списки/,false).click();await search.fill('');
 // Remove only disposable emulator fixtures.
 await shopping.doc(ids[1]).delete();
 await btn(q,/^Кладовая/,false).click();
 await btn(stockRow,'Удалить запас: '+titles[2]).click();
 const confirmation=q.getByRole('group',{name:'Подтверждение удаления запаса'});
 await confirmation.waitFor({state:'visible'});
 assert.equal((await moved.ref.get()).exists,true,'Opening confirmation removed inventory');
 await btn(confirmation,'Удалить').click();
 await currentDoc(moved.ref,snap=>!snap.exists,'inventory deletion confirmed');
 await stockRow.waitFor({state:'hidden',timeout:20000});
 assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBefore,'Shopping changed the financial ledger');
 console.log('PASS TERRA shopping filtered clear, exact pantry transfer, other account inventory, template preview and unchanged ledger');
});
await scenario('SHP shared frequent history and note search',async()=>{
 const shopping=family.collection('shopping');
 const ids=['terra-real-frequency-1','terra-real-frequency-2','terra-note-active'];
 const name='QA повторный продукт',note='QA уникальная заметка';
 const baseline=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 try{
  await Promise.all(ids.map((id,i)=>shopping.doc(id).set({id,title:i===2?'QA активный товар':name,note,amount:'1',unit:'шт',category:'other',priority:'medium',memberId:i===1?'b':'a',completed:i!==2,...(i!==2?{completedAt:Date.now()+i}:{})})));
  for(const page of [a,b]){
   await nav(page,'shopping','Покупки');
   const p=panel(page,'shopping'),search=p.getByRole('textbox',{name:'Поиск по товарам в семейном списке'});
   phase='note filter '+page.viewportSize().width;
   await search.fill('  QA УНИКАЛЬНАЯ ЗАМЕТКА  ');
   await btn(p,'Редактировать товар: QA активный товар').waitFor({state:'visible',timeout:20000});
   await btn(p,'Вернуть в список: '+name).first().waitFor({state:'visible'});
   await btn(p,'Очистить поиск товаров').click();assert.equal(await search.inputValue(),'');
   phase='actual shared purchase frequency '+page.viewportSize().width;
   const repeat=btn(p,'Повторить покупки');
   if(await repeat.getAttribute('aria-expanded')!=='true')await repeat.click();
   const frequent=p.getByTestId('family-frequent-purchases');
   const item=btn(frequent,'Повторить частую покупку: '+name+' шт');
   await item.waitFor({state:'visible',timeout:20000});
   assert.equal(await item.getByTestId('frequency-count').innerText(),'2×');
   await repeat.click();
  }
  assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),baseline);
 }finally{await Promise.all(ids.map(id=>shopping.doc(id).delete()));}
});
await scenario('CHAT message and other-account heart reaction',async()=>{
 await nav(b,'chat','Чат');await nav(a,'chat','Чат');
 const p=panel(b,'chat'),q=panel(a,'chat');
 phase='send message';await p.getByPlaceholder('Сообщение семье...').fill('QA сообщение');
 await btn(p,'Отправить сообщение').click();
 const saved=await findOne('chat','text','QA сообщение');
 assert.equal(saved.data().userId,users[1].uid);
 phase='second account receives message';const received=q.locator('[data-chat-message-id="'+saved.id+'"]');
 await received.getByTestId('chat-message-text').waitFor({state:'visible'});
 assert.equal(await received.getByTestId('chat-message-text').textContent(),'QA сообщение');
 const search=btn(q,'Поиск');await search.click();
 const searchInput=q.getByRole('textbox',{name:'Поиск по сообщениям'});
 await searchInput.fill('QA отсутствующий запрос');
 await received.waitFor({state:'hidden'});
 await search.click();await searchInput.waitFor({state:'hidden'});await received.waitFor({state:'visible'});
 const heart=btn(received,'Реакция сердце');
 assert.ok(meetsTouchTarget(await heart.boundingBox()),'reaction target too small');
 await heart.click();await currentDoc(saved.ref,x=>x.exists&&x.data().heartUsers?.includes(users[0].uid),'heart set');
 await heart.and(q.locator('[aria-pressed="true"][aria-busy="false"]')).waitFor({state:'visible'});
 phase='heart undo';await heart.click();await currentDoc(saved.ref,x=>x.exists&&!x.data().heartUsers?.includes(users[0].uid),'heart removed');
 await heart.and(q.locator('[aria-pressed="false"][aria-busy="false"]')).waitFor({state:'visible'});
});
await scenario('CHAT topic drafts stay separate on desktop and mobile',async()=>{
 const seed=family.collection('chat').doc('qa-shopping-topic');
 await seed.set({id:seed.id,topicId:'shopping',text:'QA тема покупок',userId:users[0].uid,userName:'QA A',timestamp:Date.now(),type:'text'});
 try{
  for(const page of [b,a]){
   await nav(page,'chat','Чат');
   const p=panel(page,'chat');
   const mobile=page.viewportSize().width<768;
   const field=p.getByRole('textbox',{name:'Сообщение семье',exact:true});
   const selectTopic=async(name)=>{
    if(mobile)await btn(p,'К спискам чатов').click();
    phase='select chat topic '+name+' '+page.viewportSize().width;
    await p.getByTestId('chat-topics-scroll-container').getByRole('button').filter({has:page.getByText(name,{exact:true})}).click();
   };
   const suffix=mobile?'телефон':'ПК';
   await field.fill('QA общий черновик '+suffix);
   await selectTopic('Покупки');
   assert.equal(await field.inputValue(),'','general draft must not appear in shopping topic');
   await field.fill('QA покупки черновик '+suffix);
   await selectTopic('Общий семейный чат');
   assert.equal(await field.inputValue(),'QA общий черновик '+suffix);
   await btn(p,'Отправить сообщение').click();
   const general=await findOne('chat','text','QA общий черновик '+suffix);
   assert.equal(general.data().topicId,'general');
   await field.waitFor({state:'visible'});
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="Сообщение семье"]')?.value==='');
   await selectTopic('Покупки');
   assert.equal(await field.inputValue(),'QA покупки черновик '+suffix);
   await btn(p,'Отправить сообщение').click();
   const shopping=await findOne('chat','text','QA покупки черновик '+suffix);
   assert.equal(shopping.data().topicId,'shopping');
   await page.waitForFunction(()=>document.querySelector('textarea[aria-label="Сообщение семье"]')?.value==='');
   await selectTopic('Общий семейный чат');
   assert.equal(await field.inputValue(),'');
   await Promise.all([general.ref.delete(),shopping.ref.delete()]);
  }
 }finally{await seed.delete();}
});
await scenario('SET-02 personal theme persistence and isolation',async()=>{
 phase='open desktop settings';await btn(b,'Настройки').click();
 const d=b.getByRole('dialog',{name:'Настройки',exact:true});
 await btn(d,/^Внешний вид/,false).click();
 const theme=d.getByRole('group',{name:'Тема приложения'});
 const ref=family.collection('members').doc(users[1].uid).collection('config').doc('settings');
 const other=family.collection('members').doc(users[0].uid).collection('config').doc('settings');
 phase='dark theme';await btn(theme,'Тёмная').click();
 await currentDoc(ref,x=>x.exists&&x.data().theme==='dark','personal dark theme');
 assert.equal((await other.get()).data().theme,'light');
 await btn(d,'Закрыть настройки').click();
 phase='reload dark theme';await reset(b);await b.waitForFunction(()=>document.documentElement.classList.contains('dark'));
 phase='restore light theme';await btn(b,'Настройки').click();await btn(d,/^Внешний вид/,false).click();
 await btn(theme,'Системная').click();await currentDoc(ref,x=>x.exists&&x.data().theme==='system','personal system theme');
 await btn(d,'Закрыть настройки').click();
 try{
  await b.emulateMedia({colorScheme:'dark'});await b.waitForFunction(()=>document.documentElement.classList.contains('dark'));
  await b.emulateMedia({colorScheme:'light'});await b.waitForFunction(()=>!document.documentElement.classList.contains('dark'));
  assert.equal((await other.get()).data().theme,'light');
  await nav(b,'overview','Фокус');await btn(b.locator('[data-solis-header]'),'Скрыть суммы').click();
  await currentDoc(ref,x=>x.data()?.privacyMode===true,'personal privacy');
  assert.notEqual((await other.get()).data()?.privacyMode,true);
  await reset(b);await nav(b,'overview','Фокус');await btn(b.locator('[data-solis-header]'),'Показать суммы').waitFor({state:'visible'});
  await btn(b.locator('[data-solis-header]'),'Показать суммы').click();await currentDoc(ref,x=>x.data()?.privacyMode===false,'restore privacy');
 }finally{
  await ref.set({theme:'light',privacyMode:false},{merge:true});await b.emulateMedia({colorScheme:null});
 }
});
await scenario('MENU restored hidden navigation on desktop and mobile',async()=>{
 const ids=['overview','budget','plans','shopping','chat','services'];
 const own=family.collection('members').doc(users[1].uid).collection('config').doc('settings');
 const other=family.collection('members').doc(users[0].uid).collection('config').doc('settings');
 const prior=(await own.get()).data(),otherBefore=(await other.get()).data();
 try{
  phase='hide navigation in isolated fixture';
  await own.set({enabledTabs:['overview'],startTab:'chat'},{merge:true});
  for(const [width,height] of [[1440,900],[390,844]]){
   await b.setViewportSize({width,height});await b.reload({waitUntil:'domcontentloaded'});
   await b.waitForFunction(()=>window.__budgetAlfaSyncProtocol===2,null,{timeout:60000});
   await panel(b,'overview').waitFor({state:'visible',timeout:45000});
   const hidden=panel(b,'overview').getByTestId('overview-hidden-sections').filter({visible:true}).first();
   await hidden.waitFor({state:'visible',timeout:20000});
   for(const [id,name] of [['budget','Бюджет'],['plans','Планы'],['shopping','Покупки'],['chat','Чат'],['services','Сервисы']]){
    phase='open hidden '+name+' '+width;
    const hubs=await b.locator('[data-terra-tabbar] [data-solis-hub-button]').filter({visible:true}).evaluateAll(nodes=>nodes.map(el=>el.dataset.solisHubButton));
    assert.deepEqual(hubs,['overview'],'All non-overview destinations must be hidden in the dock');
    const link=btn(hidden,name);await link.waitFor({state:'visible'});await waitForSolisEntry(b);await link.scrollIntoViewIfNeeded();assert.ok(meetsTouchTarget(await link.boundingBox()));
    assert.ok(await link.evaluate(e=>{const r=e.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!t&&e.contains(t);}),name+' actual hidden shortcut center hit');
    await link.click();await panel(b,id).waitFor({state:'visible'});
    const [hub,section]={budget:['finance','dashboard'],plans:['home','calendar'],shopping:['home','shopping'],chat:['family','chat'],services:['home','services']}[id];
    await b.locator('[data-solis-shell][data-solis-hub="'+hub+'"][data-solis-section="'+section+'"][data-solis-active-tab="'+id+'"]').waitFor({state:'visible'});
    await nav(b,'overview','Фокус');
   }
  }
  assert.deepEqual((await other.get()).data(),otherBefore,'other user preferences changed');
 }finally{
  await own.set({enabledTabs:prior?.enabledTabs??ids,startTab:prior?.startTab??'overview'},{merge:true});
  await b.setViewportSize({width:1440,height:900});await reset(b);
 }
});
await scenario('OVR-drilldown privacy on desktop and mobile',async()=>{
 const refs=users.map(u=>family.collection('members').doc(u.uid).collection('config').doc('settings'));
 const record=rows.doc('qa-privacy-amount');
 await record.set({...original,id:'qa-privacy-amount',amount:987654.32,date:new Date().toISOString(),note:'QA приватная сумма',payee:'QA приватная сумма'});
 try{
  await Promise.all(refs.map(ref=>ref.set({privacyMode:true},{merge:true})));
  for(const page of [a,b]){
   phase='privacy overview '+page.viewportSize().width;
   await reset(page);await nav(page,'overview','Фокус');
   await btn(panel(page,'overview'),'Аналитика всех категорий').click();
   const dialog=page.getByTestId('transaction-drilldown');
   await dialog.getByText('QA приватная сумма',{exact:true}).first().waitFor({state:'visible'});
   const inspect=async()=>{
    const text=(await dialog.innerText()).replace(/[\s\u00a0\u202f]/g,'');
    assert.doesNotMatch(text,/987654(?:[,.]32)?/,'Raw amount leaked from private drilldown');
    assert.match(text,/•••/,'Expected masked financial amounts');
   };
   await inspect();
   phase='privacy analytics '+page.viewportSize().width;
   await btn(dialog,page.viewportSize().width<768?'Аналитика и график трат':'Аналитика и графики трат').click();
   await dialog.getByText('График скрыт в режиме приватности',{exact:true}).waitFor({state:'visible'});
   await inspect();
   await btn(dialog,page.viewportSize().width<768?'Назад к операциям':'Реестр операций').click();
   await btn(dialog,page.viewportSize().width<768?'Закрыть или вернуться назад':'Закрыть').click();
   await dialog.waitFor({state:'hidden'});
  }
 }finally{await Promise.all(refs.map(ref=>ref.set({privacyMode:false},{merge:true})));await record.delete();}
});
await scenario('Stage5 actual import Accordion distinct same-label income and expense',async()=>{
 phase='same-label category fixture';
 const suffix=id.slice(0,8),label='QA одинаковая категория '+suffix,expenseId='qa-exp-'+suffix,incomeId='qa-inc-'+suffix;
 const exp=family.collection('categories').doc(expenseId),inc=family.collection('categories').doc(incomeId);
 const oppositeLabel='QA opposite-only '+suffix,oppositeId='qa-opposite-'+suffix,opposite=family.collection('categories').doc(oppositeId);
 const oppositeRecord={id:oppositeId,label:oppositeLabel,color:'#4A7C59',icon:'tag',transactionType:'income'};
 const notes=['QA Accordion expense '+suffix,'QA Accordion income '+suffix,'QA Accordion create opposite '+suffix];
 const baseline=(await rows.get()).size;
 try{
  await Promise.all([exp.set({id:expenseId,label,color:'#4A7C59',icon:'tag',transactionType:'expense'}),inc.set({id:incomeId,label,color:'#4A7C59',icon:'tag',transactionType:'income'}),opposite.set(oppositeRecord)]);
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Дата','Сумма','Тип','Описание','MCC код','Категория'],['25.11.2026 10:11:12','32.17','Расход',notes[0],'9999',''],['25.11.2026 10:11:13','54.28','Доход',notes[1],'',''],['25.11.2026 10:11:14','76.39','Расход',notes[2],'9999','']]),'QA');
  await a.locator('#import-input').setInputFiles({name:'qa-accordion-'+suffix+'.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(wb,{type:'buffer',bookType:'xlsx'})});
  const dialog=a.getByRole('dialog',{name:'Проверка выписки',exact:true});await dialog.waitFor({state:'visible',timeout:60000});
  assert.equal(await dialog.locator('[data-import-row]').count(),3);
  for(const note of notes.slice(0,2)){
   const row=dialog.locator('[data-import-row]').filter({hasText:note});assert.equal(await row.count(),1);
   // The row may already have a predicted category; open the actual unique
   // category disclosure, then search within its rendered Accordion.
   const disclosure=row.locator('button[aria-expanded]:has(svg.lucide-tag)');
   assert.equal(await disclosure.count(),1,'Expected one actual category disclosure for '+note);
   await disclosure.click();
   const search=row.getByPlaceholder('Поиск категории или подкатегории...');
   if(note===notes[1]){await search.fill(oppositeLabel);await row.getByRole('button',{name:oppositeLabel,exact:true}).waitFor({state:'visible',timeout:20000});}
   await search.fill(label);
   const target=row.getByRole('button',{name:label,exact:true});await target.waitFor({state:'visible'});
   assert.equal(await target.count(),1,'Expense/income same-label category must not duplicate inside one typed picker');await target.click();
   await row.getByRole('button',{name:label,exact:true}).waitFor({state:'visible'});
  }
  // Regression: creating an expense label must not reuse the hidden matching
  // income category, even though its normalized label/parent are identical.
  const creationRow=dialog.locator('[data-import-row]').filter({hasText:notes[2]});
  await creationRow.locator('button[aria-expanded]:has(svg.lucide-tag)').click();
  await creationRow.getByPlaceholder('Поиск категории или подкатегории...').fill(oppositeLabel);
  assert.equal(await creationRow.getByRole('button',{name:oppositeLabel,exact:true}).count(),0,'Opposite-type category must not be offered as a selectable expense');
  await creationRow.getByTitle('Создать новую категорию',{exact:true}).click();
  await creationRow.getByRole('button',{name:'Создать и назначить',exact:true}).evaluate(button=>{button.click();button.click();});
  await creationRow.getByRole('button',{name:oppositeLabel,exact:true}).waitFor({state:'visible'});
  const same=(await family.collection('categories').where('label','==',oppositeLabel).get()).docs;
  assert.equal(same.length,2,'Same label must persist two different typed categories');
  assert.deepEqual((await opposite.get()).data(),oppositeRecord,'Existing income category unchanged');
  const newExpense=same.find(d=>d.id!==oppositeId);assert.ok(newExpense);assert.equal(newExpense.data().transactionType??'expense','expense');assert.equal(newExpense.data().parentId,undefined);
  await btn(dialog,'Импортировать все (3)').click();await dialog.waitFor({state:'hidden',timeout:30000});
  for(const [index,category] of [expenseId,incomeId,newExpense.id].entries()){
   const saved=await findOne('transactions','note',notes[index]);assert.equal(saved.data().category,category);assert.equal(saved.data().type,index===1?'income':'expense');assert.equal(saved.data().amount,[32.17,54.28,76.39][index]);
  }
  assert.equal((await rows.get()).size,baseline+3);
  console.log('PASS Stage5 typed Accordion same-label choices and opposite-only creation persist exact distinct category IDs');
 }finally{
  for(const note of notes){const docs=await rows.where('note','==',note).get();await Promise.all(docs.docs.map(d=>d.ref.delete()));}
  const created=(await family.collection('categories').where('label','==',oppositeLabel).get()).docs;await Promise.all([exp.delete(),inc.delete(),...created.map(d=>d.ref.delete())]);
 }
});
await scenario('ALFA large manual preview pagination, global search and cancel',async()=>{
 phase='large preview setup';const before=(await rows.get()).size;
 const wb=XLSX.utils.book_new();
 const data=Array.from({length:205},(_,i)=>['25.11.2026 10:11:12','12.34','Расход','QA paginated '+String(i+1).padStart(3,'0')+' '+(i===204?'LONG'+('X'.repeat(140)):''),'5411','Продукты']);
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Дата','Сумма','Тип','Описание','MCC код','Категория'],...data]),'QA');
 await a.locator('#import-input').setInputFiles({name:'alfa_205_qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(wb,{type:'buffer',bookType:'xlsx'})});
 const dialog=a.getByRole('dialog',{name:'Проверка выписки',exact:true});await dialog.waitFor({state:'visible',timeout:60000});
 const page=dialog.getByRole('navigation',{name:'Страницы операций'});
 const list=dialog.locator('[data-import-row]');
 const counts=[];
 for(const n of [100,100,5]){
  phase='large preview page '+counts.length;assert.equal(await list.count(),n);counts.push(await list.count());
  if(counts.length<3)await btn(page,'Далее').click();
 }
 assert.equal(counts.reduce((x,y)=>x+y,0),205);
 await btn(page,'Назад').click();assert.equal(await list.count(),100);
 phase='search last operation across all pages';
 const search=dialog.getByRole('searchbox',{name:'Поиск по выписке'});await search.fill('QA paginated 205');
 assert.equal(await list.count(),1);
 await mkdir('artifacts/terra-v2-pilot',{recursive:true});
 for(const [width,height] of [[320,568],[568,320]]){
  await a.setViewportSize({width,height});
  const geometry=await dialog.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth}));
  assert.ok(geometry.scrollWidth<=geometry.width+2,'Large preview overflow '+JSON.stringify(geometry));
  await dialog.getByRole('button',{name:'Отмена',exact:true}).scrollIntoViewIfNeeded();
  await a.screenshot({path:'artifacts/terra-v2-pilot/alfa-large-'+width+'.png',animations:'disabled'});
 }
 await btn(dialog,'Отмена').click();await dialog.waitFor({state:'hidden'});
 assert.equal((await rows.get()).size,before,'Preview cancellation must not persist rows');
});
await scenario('SVC-wallet create, rename, second-user read, delete',async()=>{
 await nav(b,'services','Сервисы');
 await btn(panel(b,'services'),/^Карты лояльности/,false).click();
 phase='new loyalty card';const addCard=btn(panel(b,'services'),'Добавить карту');await addCard.click();
 const editor=b.getByRole('dialog',{name:'Новая карта',exact:true});await editor.waitFor({state:'visible'});
 const editorClose=btn(editor,'Закрыть редактор карты');
 await editorClose.evaluate(el=>{if(document.activeElement!==el)throw Error('Wallet editor initial focus missing');});
 await b.keyboard.press('Escape');await editor.waitFor({state:'hidden'});
 assert.equal(await addCard.evaluate(el=>document.activeElement===el),true,'Wallet editor opener focus not restored');
 await addCard.click();await editor.waitFor({state:'visible'});
 for(const control of await editor.locator('button,input,select').all())assert.ok(meetsTouchTarget(await control.boundingBox()),'Wallet editor touch target below 44px');
 await mkdir('artifacts/terra-v2-pilot',{recursive:true});
 for(const [width,height] of [[320,568],[568,320]]){
  await b.setViewportSize({width,height});
  const geometry=await editor.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth}));
  assert.ok(geometry.scrollWidth<=geometry.width+2,'Wallet editor overflow '+JSON.stringify(geometry));
  await btn(editor,'Добавить в кошелёк').scrollIntoViewIfNeeded();
  await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-editor-'+width+'.png',animations:'disabled'});
 }
 // Measure the actual rendered placeholder/background pairs in both account themes.
 const walletThemeRef=family.collection('members').doc(users[1].uid).collection('config').doc('settings');
 const originalWalletTheme=(await walletThemeRef.get()).data()?.theme??'light';
 try{
  for(const theme of ['light','dark']){
   await walletThemeRef.set({theme},{merge:true});
   await b.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme);
   await b.setViewportSize({width:390,height:844});
   const pairs=await editor.locator('input[placeholder]').evaluateAll(inputs=>inputs.map(el=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const parse=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle='rgba(0,0,0,0)';ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].map((v,i)=>i===3?v/255:v);};
    const composite=(fg,bg)=>fg.slice(0,3).map((v,i)=>v*fg[3]+bg[i]*(1-fg[3]));
    const layers=[];for(let n=el;n;n=n.parentElement){const s=getComputedStyle(n),rgba=parse(s.backgroundColor);layers.push({bg:s.backgroundColor,rgba,image:s.backgroundImage});if(rgba[3]>=.9999)break;}
    const solid=layers.at(-1)?.rgba[3]>=.9999&&layers.every(x=>x.image==='none');
    let effectiveBg=[255,255,255];for(const layer of layers.slice().reverse())effectiveBg=composite(layer.rgba,effectiveBg);
    const luminance=channels=>channels.slice(0,3).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    const placeholder=getComputedStyle(el,'::placeholder'),style=getComputedStyle(el),fg=placeholder.color,bg=style.backgroundColor,ink=style.color;
    const a=luminance(composite(parse(fg),effectiveBg)),b=luminance(effectiveBg),c=luminance(composite(parse(ink),effectiveBg));
    return {id:el.id,fg,bg,ink,effectiveBg,solid,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),inkRatio:(Math.max(c,b)+.05)/(Math.min(c,b)+.05),opacity:Number(placeholder.opacity),transition:style.transitionProperty};
   }));
   assert.equal(pairs.length,5,'Expected all five wallet placeholders');
   for(const pair of pairs){
    assert.ok(pair.solid&&pair.ratio>=4.5&&pair.opacity===1,theme+' wallet actual painted placeholder contrast '+JSON.stringify(pair));
    assert.ok(pair.inkRatio>=4.5&&pair.transition==='none',theme+' wallet field theme transition '+JSON.stringify(pair));
   }
   const selectStyle=await editor.locator('#wallet-category').evaluate(el=>({bg:getComputedStyle(el).backgroundColor,ink:getComputedStyle(el).color,transition:getComputedStyle(el).transitionProperty}));
   assert.deepEqual(selectStyle,{bg:pairs[0].bg,ink:pairs[0].ink,transition:'none'},theme+' wallet select palette');
   console.log('PASS wallet field contrast '+theme+' '+JSON.stringify(pairs));
   await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-editor-contrast-'+theme+'-390.png',animations:'disabled'});
  }
 }finally{
  await walletThemeRef.set({theme:originalWalletTheme},{merge:true});
  if(originalWalletTheme==='light'||originalWalletTheme==='dark')await b.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),originalWalletTheme);
 }
 await b.setViewportSize({width:1440,height:900});
 await b.locator('#wallet-name').fill('QA карта');
 const codeInput=b.locator('#wallet-number');
 const decodePreview=async(format,expected)=>{
  const image=b.locator('[data-loyalty-code="'+format+'"]');
  await image.waitFor({state:'visible'});
  assert.equal((await image.getAttribute('src')).startsWith('data:image/svg+xml'),true);
  if(!await b.evaluate(()=>typeof window.Html5Qrcode==='function'))await b.addScriptTag({path:'node_modules/html5-qrcode/html5-qrcode.min.js'});
  const decoded=await image.evaluate(async(el,{format})=>{
   await el.decode();
   const svg=decodeURIComponent(el.src.slice(el.src.indexOf(',')+1));
   const box=svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
   if(!box)throw Error('Missing barcode viewBox');
   const canvas=document.createElement('canvas');
   const factor=Math.max(1,Math.ceil(640/Number(box[1])));
   canvas.width=Math.ceil(Number(box[1])*factor);canvas.height=Math.ceil(Number(box[2])*factor);
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(el,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   const node=document.createElement('div');node.id='qa-loyalty-decoder';node.style.cssText='position:fixed;left:-10000px;top:0;width:800px';document.body.appendChild(node);
   const formats=window.Html5QrcodeSupportedFormats;
   const scanner=new window.Html5Qrcode(node.id,{formatsToSupport:[format==='qr'?formats.QR_CODE:format==='ean13'?formats.EAN_13:formats.CODE_128],experimentalFeatures:{useBarCodeDetectorIfSupported:false}});
   try{return await scanner.scanFile(new File([blob],'qa-code.png',{type:'image/png'}),false);}
   finally{try{scanner.clear();}finally{node.remove();}}
  },{format});
  assert.equal(decoded,expected,'Independent decode '+format);
 };
 phase='decode local EAN-13 and reject bad checksum';await btn(b,'EAN-13').click();await codeInput.fill('5901234123458');
 await b.locator('[data-loyalty-code-error]').filter({hasText:'контрольная цифра'}).waitFor({state:'visible'});
 await codeInput.fill('5901234123457');await decodePreview('ean13','5901234123457');
 phase='decode local QR with exact spaces';await btn(b,'QR').click();await codeInput.fill('QA 0123 / test');await decodePreview('qr','QA 0123 / test');
 phase='decode local Code 128';await btn(b,'Code 128').click();await codeInput.fill('1234567890');await decodePreview('code128','1234567890');
 phase='wallet scan actual uploaded PNGs';
 for(const [format,label,payload] of [['ean8','EAN-8','01234565'],['ean13','EAN-13','5901234123457'],['qr','QR',' QA 0123 / test '],['code128','Code 128','1234567890']]){
  await btn(b,label).click();await codeInput.fill(payload);
  const image=editor.locator('[data-loyalty-code="'+format+'"]');
  await image.waitFor({state:'visible'});
  const png=await image.evaluate(async el=>{
   await el.decode();
   const svg=decodeURIComponent(el.src.slice(el.src.indexOf(',')+1));
   const box=svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
   if(!box)throw Error('Missing barcode viewBox');
   const canvas=document.createElement('canvas'),factor=Math.max(1,Math.ceil(640/Number(box[1])));
   canvas.width=Math.ceil(Number(box[1])*factor);canvas.height=Math.ceil(Number(box[2])*factor);
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(el,0,0,canvas.width,canvas.height);
   return canvas.toDataURL('image/png').split(',')[1];
  });
  await codeInput.fill('');await btn(b,format==='qr'?'Code 128':'QR').click();
  await btn(b,'Сканировать карту или фото').click();
  const scanner=editor.getByRole('region',{name:'Сканирование карты'});
  await scanner.locator('input[type=file]').setInputFiles({name:'qa-'+format+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await scanner.waitFor({state:'hidden',timeout:20000});
  assert.equal(await codeInput.inputValue(),payload,'Uploaded PNG payload '+format);
  assert.equal(await btn(b,label).getAttribute('aria-pressed'),'true','Uploaded PNG format '+format);
  console.log('PASS wallet uploaded PNG '+format);
 }
 phase='wallet scanner invalid image and cancellation';
 await btn(b,'Сканировать карту или фото').click();
 const scanner=editor.getByRole('region',{name:'Сканирование карты'});
 await scanner.locator('input[type=file]').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
 await scanner.getByRole('alert').waitFor({state:'visible',timeout:20000});
 await btn(scanner,'Закрыть сканер').click();
 assert.equal(await codeInput.inputValue(),'1234567890');
 assert.equal(await editor.locator('#wallet-name').inputValue(),'QA карта');
 console.log('PASS wallet invalid image and cancellation preserve draft');
 phase='wallet camera permission denied remains recoverable';
 await b.context().grantPermissions([],{origin});
 await btn(b,'Сканировать карту или фото').click();
 const cameraPanel=editor.getByRole('region',{name:'Сканирование карты'});
 await btn(cameraPanel,'Открыть камеру').click();
 const cameraError=cameraPanel.getByRole('alert');
 await cameraError.waitFor({state:'visible',timeout:15000});
 assert.match(await cameraError.innerText(),/Камера недоступна/);
 await b.setViewportSize({width:390,height:844});
 await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-scanner-camera-denied-390.png',animations:'disabled'});
 await b.setViewportSize({width:1440,height:900});
 await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-scanner-camera-denied-1440.png',animations:'disabled'});
 await btn(cameraPanel,'Закрыть сканер').click();
 await cameraPanel.waitFor({state:'hidden'});
 await b.context().clearPermissions();
 assert.equal(await codeInput.inputValue(),'1234567890','Camera denial must preserve the code draft');
 assert.equal(await editor.locator('#wallet-name').inputValue(),'QA карта','Camera denial must preserve the card name');
 console.log('PASS wallet camera permission denial, fallback and draft retention');
 await b.setViewportSize({width:390,height:844});
 await btn(b,'Добавить в кошелёк').click();
 await editor.waitFor({state:'hidden'});
 const success=panel(b,'services').getByTestId('wallet-save-status');
 await success.filter({hasText:'Карта сохранена'}).waitFor({state:'visible'});
 assert.equal(await success.getAttribute('role'),'status');
 assert.equal(await success.evaluate(el=>getComputedStyle(el).position),'static','Wallet success feedback must be in normal flow');
 assert.equal(await b.locator('[data-sonner-toast]').filter({hasText:'Карта сохранена'}).count(),0,'Wallet save leaked into global toast');
 const serviceHeader=visible(panel(b,'services').locator('[data-wallet-root] > header'));
 const globalHeader=b.locator('[data-solis-header]');
 const addButton=btn(panel(b,'services'),'Добавить карту');
 await serviceHeader.waitFor({state:'visible'});
 const [statusBox,headerBox,addBox,globalBox]=await Promise.all([success.boundingBox(),serviceHeader.boundingBox(),addButton.boundingBox(),globalHeader.boundingBox()]);
 const intersects=(x,y)=>x.x<y.x+y.width&&x.x+x.width>y.x&&x.y<y.y+y.height&&x.y+x.height>y.y;
 assert.ok(statusBox&&headerBox&&addBox&&globalBox&&!intersects(statusBox,headerBox)&&!intersects(statusBox,addBox)&&!intersects(statusBox,globalBox),'Wallet inline success overlaps controls');
 await addButton.click({trial:true});
 await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-success-header-390.png',animations:'disabled'});
 await b.setViewportSize({width:1440,height:900});
 const saved=await findOne('loyalty','name','QA карта');assert.equal(saved.data().number,'1234567890');
 phase='loyalty rename';await btn(panel(b,'services').locator('[data-wallet-card]').filter({hasText:'QA карта'}),'Редактировать карту').click();
 await b.locator('#wallet-name').fill('QA карта изменена');
 await btn(b,'Сохранить карту').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().name==='QA карта изменена','wallet rename');
 phase='mobile sees saved loyalty card';await nav(a,'services','Сервисы');await btn(panel(a,'services'),/^Карты лояльности/,false).click();
 await visible(panel(a,'services').getByText('QA карта изменена',{exact:true})).waitFor({state:'visible'});
 for(const page of [a,b]){
  const card=panel(page,'services').locator('[data-wallet-card]').filter({hasText:'QA карта изменена'});
  for(const mode of ['Сетка','Список']){
   phase='wallet '+page.viewportSize().width+' '+mode+' open, trap and restore focus';
   await visible(panel(page,'services').getByTitle(mode,{exact:true})).click();
   const trigger=card.locator('[data-wallet-code-trigger]');
   assert.equal(await card.getByRole('button',{name:'Редактировать карту',exact:true}).count(),1,'wallet edit action missing');
   assert.equal(await card.getByRole('button',{name:'Удалить карту',exact:true}).count(),1,'wallet delete action missing');
   // Opening via the card surface must restore focus to the actual keyboard-accessible control.
   await card.getByText('QA карта изменена',{exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Карта лояльности',exact:true});
   const close=dialog.getByRole('button',{name:'Закрыть модальное окно',exact:true});
   await dialog.waitFor({state:'visible'});
   const renderedCode=dialog.locator('[data-loyalty-code="code128"]');await renderedCode.waitFor({state:'visible'});
   assert.equal((await renderedCode.getAttribute('src')).startsWith('data:image/svg+xml'),true,'Wallet modal code is not local');
   await close.evaluate(el=>{if(document.activeElement!==el)throw new Error('Initial wallet dialog focus missing');});
   await page.keyboard.press('Shift+Tab');
   assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true,'wallet focus escaped');
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   assert.equal(await trigger.evaluate(el=>document.activeElement===el),true,'wallet surface opener focus not restored');
   await trigger.press('Enter');await dialog.waitFor({state:'visible'});
   await close.click();await dialog.waitFor({state:'hidden'});
   assert.equal(await trigger.evaluate(el=>document.activeElement===el),true,'wallet keyboard opener focus not restored');
  }
 }

 // Exercise presentation changes against the disposable saved card in the isolated emulator.
 const walletViewport=b.viewportSize();
 const walletCard=panel(b,'services').locator('[data-wallet-card]').filter({hasText:'QA карта изменена'});
 const walletDialog=b.getByRole('dialog',{name:'Карта лояльности',exact:true});
 const walletClose=walletDialog.getByRole('button',{name:'Закрыть модальное окно',exact:true});
 const walletPalette=['#4a7c59','#277848','#1d62cd','#dc2626','#ea580c','#0d9488','#7c3aed','#334155','#d97706','#4338ca'];
 const originalCardData=(await saved.ref.get()).data();
 try{
  for(const hex of walletPalette){
   phase='wallet color '+hex;
   await saved.ref.update({color:hex});
   const rgb='rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';
   const swatch=walletCard.locator('[style*="background-color"]').first();
   await swatch.waitFor({state:'visible'});
   await b.waitForFunction(({id,rgb})=>{
    const row=Array.from(document.querySelectorAll('[data-wallet-card]')).find(el=>el.getAttribute('data-wallet-card')===id);
    const el=row?.querySelector('[style*="background-color"]');
    return !!el&&getComputedStyle(el).backgroundColor===rgb;
   },{id:saved.id,rgb});
   await walletCard.locator('[data-wallet-code-trigger]').click();
   await walletDialog.waitFor({state:'visible'});
   assert.equal(await walletDialog.locator('[style*="background-color"]').first().evaluate(el=>getComputedStyle(el).backgroundColor),rgb,'Wallet detail color '+hex);
   await walletClose.click();await walletDialog.waitFor({state:'hidden'});
  }
  phase='wallet legacy category and whitespace search';
  await saved.ref.update({category:'qa-legacy-category'});
  await walletCard.getByText('Другое',{exact:true}).waitFor({state:'visible'});
  await btn(panel(b,'services'),/^Другое/,false).click();
  await walletCard.waitFor({state:'visible'});
  const search=panel(b,'services').getByRole('textbox',{name:'Поиск карт'});
  await search.fill('  QA   КАРТА   изменена  ');
  await walletCard.waitFor({state:'visible'});
  await search.fill('no-matching-wallet-card');
  await walletCard.waitFor({state:'hidden'});
  await search.fill('');
  await btn(walletCard,'Редактировать карту').click();
  assert.equal(await b.locator('#wallet-category').inputValue(),'__keep_legacy_category__');
  await btn(b,'Сохранить карту').click();
  await b.getByRole('dialog',{name:'Редактировать карту',exact:true}).waitFor({state:'hidden'});
  assert.equal((await saved.ref.get()).data().category,'qa-legacy-category');
  await btn(walletCard,'Редактировать карту').click();
  await b.locator('#wallet-category').selectOption('other');
  await btn(b,'Сохранить карту').click();
  await currentDoc(saved.ref,x=>x.exists&&x.data().category==='other','wallet explicit category');
  await btn(panel(b,'services'),/^Все карты/,false).click();
  for(const theme of ['light','dark']){
   await walletThemeRef.set({theme},{merge:true});
   await b.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme);
   for(const [width,height] of [[320,568],[390,844],[568,320],[1440,900]]){
    phase='wallet geometry '+theme+' '+width;
    await b.setViewportSize({width,height});
    for(const mode of ['Сетка','Список']){
     await visible(panel(b,'services').getByTitle(mode,{exact:true})).click();
     for(const control of await walletCard.getByRole('button').all())assert.ok(meetsTouchTarget(await control.boundingBox()),'Wallet card touch target '+width+' '+mode);
     assert.ok(await walletCard.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Wallet card overflow '+width+' '+mode);
    }
    await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-card-'+theme+'-'+width+'.png',animations:'disabled'});
    await walletCard.locator('[data-wallet-code-trigger]').click();
    await walletDialog.waitFor({state:'visible'});
    // Visibility is logical while the genuine .36 entrance still scales the
    // panel. Await native actionability + neutral matrix before strict targets.
    await walletDialog.getByRole('button',{name:'Редактировать',exact:true}).click({trial:true});
    await b.waitForFunction(()=>{const e=document.querySelector('[data-solis-wallet-code-overlay] [role=dialog]');if(!e)return false;const raw=getComputedStyle(e).transform,m=new DOMMatrixReadOnly(raw==='none'?undefined:raw);return Math.abs(m.a-1)<.00001&&Math.abs(m.d-1)<.00001&&Math.abs(m.b)<.00001&&Math.abs(m.c)<.00001&&Math.abs(m.e)<.5&&Math.abs(m.f)<.5;},{},{timeout:2000});
    assert.ok(await walletDialog.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Wallet code dialog overflow '+width);
    const codeControls=await walletDialog.getByRole('button').all();assert.equal(codeControls.length,6,'Six real wallet dialog controls');
    for(const control of codeControls){await control.scrollIntoViewIfNeeded();assert.ok(meetsTouchTarget(await control.boundingBox()),'Wallet dialog settled touch target '+width);assert.ok(await control.evaluate(e=>{const r=e.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e.disabled||!!t&&e.contains(t);}), 'Wallet dialog actual target obstructed '+width);}
    await walletDialog.locator('[data-wallet-code-scroll]').evaluate(e=>e.scrollTop=0);
    const scroll=walletDialog.locator('[data-wallet-code-scroll]');
    const footer=walletDialog.locator('[data-wallet-code-actions]');
    const assertFooter=async()=>{
     // Wait for Playwright's stable-element actionability check before measuring.
     // A visible Motion dialog can still be translating during its entrance.
     await footer.getByRole('button',{name:'Редактировать',exact:true}).click({trial:true});
     const geometry=await footer.evaluate(el=>{
      const r=el.getBoundingClientRect(),dialog=el.closest('[role="dialog"]').getBoundingClientRect();
      return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,dialogTop:dialog.top,dialogBottom:dialog.bottom,viewportHeight:innerHeight,viewportWidth:innerWidth};
     });
     assert.ok(geometry.top>=Math.max(0,geometry.dialogTop)-1&&geometry.bottom<=Math.min(geometry.dialogBottom,geometry.viewportHeight)+1&&geometry.left>=-1&&geometry.right<=geometry.viewportWidth+1,'Wallet footer clipped '+JSON.stringify(geometry));
     for(const control of await footer.getByRole('button').all()){
      await control.click({trial:true});
      const box=await control.boundingBox();
      assert.ok(box&&box.y>=geometry.top-1&&box.y+box.height<=geometry.bottom+1,'Wallet footer action clipped');
     }
    };
    await scroll.evaluate(el=>{el.scrollTop=0;});
    await assertFooter();
    const before=await footer.boundingBox();
    // The primary purpose of this dialog is presenting a scannable code.
    // Measure without scrolling the code into view (which would mask clipping).
    const codeImage=walletDialog.locator('img[data-loyalty-code]');
    await codeImage.waitFor({state:'visible'});
    const codeGeometry=await codeImage.evaluate(el=>{
     const r=el.getBoundingClientRect(),scroll=el.closest('[data-wallet-code-scroll]').getBoundingClientRect(),dialog=el.closest('[role="dialog"]').getBoundingClientRect();
     return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height,scrollTop:scroll.top,scrollBottom:scroll.bottom,scrollLeft:scroll.left,scrollRight:scroll.right,dialogTop:dialog.top,dialogBottom:dialog.bottom,viewportHeight:innerHeight,viewportWidth:innerWidth};
    });
    assert.ok(codeGeometry.width>0&&codeGeometry.height>0&&codeGeometry.top>=Math.max(0,codeGeometry.scrollTop,codeGeometry.dialogTop)-1&&codeGeometry.bottom<=Math.min(codeGeometry.scrollBottom,codeGeometry.dialogBottom,codeGeometry.viewportHeight)+1&&codeGeometry.left>=Math.max(0,codeGeometry.scrollLeft)-1&&codeGeometry.right<=Math.min(codeGeometry.scrollRight,codeGeometry.viewportWidth)+1,'Wallet code clipped on initial display '+JSON.stringify(codeGeometry));
    await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-code-'+theme+'-'+width+'.png',animations:'disabled'});
    for(const control of [walletDialog.getByRole('button',{name:'Скопировать номер',exact:true}),walletDialog.getByRole('button',{name:'Контрастный режим',exact:true})]){
     await control.scrollIntoViewIfNeeded();
     await control.click({trial:true});
    }
    const contrast=walletDialog.getByRole('button',{name:'Контрастный режим',exact:true});
    await contrast.click();
    assert.equal(await contrast.getAttribute('aria-pressed'),'true');
    await contrast.click();
    assert.equal(await contrast.getAttribute('aria-pressed'),'false');
    await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await assertFooter();
    const after=await footer.boundingBox();
    assert.ok(before&&after&&Math.abs(before.y-after.y)<=1,'Wallet footer moved during content scroll');
    await b.screenshot({path:'artifacts/terra-v2-pilot/wallet-code-bottom-'+theme+'-'+width+'.png',animations:'disabled'});
    console.log('PASS wallet fixed footer and reachable actions '+theme+' '+width);
    await walletClose.click();await walletDialog.waitFor({state:'hidden'});
   }
  }
  console.log('PASS wallet palette, legacy category, search, touch targets and screenshots');
 }finally{
  await saved.ref.set(originalCardData);
  await walletThemeRef.set({theme:originalWalletTheme},{merge:true});
  await b.setViewportSize(walletViewport);
 }
 phase='delete card';const deleteCard=btn(panel(b,'services').locator('[data-wallet-card]').filter({hasText:'QA карта изменена'}),'Удалить карту');await deleteCard.click();
 const confirm=b.getByRole('alertdialog',{name:'Удалить карту?',exact:true});await confirm.waitFor({state:'visible'});
 assert.equal(await btn(confirm,'Отмена').evaluate(el=>document.activeElement===el),true,'Wallet delete initial focus missing');
 await b.keyboard.press('Escape');await confirm.waitFor({state:'hidden'});
 assert.equal(await deleteCard.evaluate(el=>document.activeElement===el),true,'Wallet delete opener focus not restored');
 await deleteCard.click();await btn(confirm,'Удалить').click();await currentDoc(saved.ref,x=>!x.exists,'wallet delete');
});
await scenario('SVC-debts create, edit, payment toggle, delete',async()=>{
 await nav(b,'services','Сервисы');await btn(panel(b,'services'),/^Долги/,false).click();
 phase='debt create';await btn(b,'Добавить долг').click();
 await b.locator('input[name="title"]').fill('QA долг');
 const future=new Date();future.setUTCFullYear(future.getUTCFullYear()+1);
 const now=new Date();
 const due=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,15));
 await b.locator('input[name="finalClosingDate"]').fill(future.toISOString().slice(0,10));
 await b.locator('input[name="totalAmount"]').fill('12abc');
 await b.locator('input[name="paidAmount"]').fill('100.25');
 await b.locator('input[name="monthlyPayment"]').fill('100.00');
 await b.locator('input[name="dueDate"]').fill(due.toISOString().slice(0,10));
 await btn(b,'Сохранить').click();
 await b.getByRole('alert').filter({hasText:'Введите корректную сумму'}).first().waitFor({state:'visible'});
 assert.equal(await b.locator('input[name="totalAmount"]').inputValue(),'12abc','Invalid draft must remain editable');
 assert.equal((await family.collection('debts').where('name','==','QA долг').get()).empty,true,'Invalid debt must not be written');
 await b.locator('input[name="totalAmount"]').fill('1000,50');
 await b.locator('input[name="paidAmount"]').fill('100,25');
 await btn(b,'Сохранить').click();
 const saved=await findOne('debts','name','QA долг');assert.equal(saved.data().currentBalance,900.25);assert.equal(saved.data().memberId,'b','New debt must have creator member');
 await b.getByText('Введите корректную сумму (до двух знаков после запятой).',{exact:true}).filter({visible:true}).waitFor({state:'hidden',timeout:1500});
 phase='debt edit';await btn(b,'Редактировать параметры долга').click();
 await b.locator('input[name="title"]').fill('QA долг изменён');
 await btn(b,'Сохранить').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().name==='QA долг изменён'&&x.data().memberId==='b','debt rename preserves owner');
 phase='debt payment';await btn(b,'Внести платёж').click();await btn(b.getByRole('dialog',{name:'Внести платёж?'}),'Внести платёж').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===800.25,'debt payment');
 phase='future debt forecast cannot be paid or toggle current balance';
 await btn(b,'История').click();
 const forecastDialog=b.getByRole('dialog',{name:'QA долг изменён',exact:true});
 const forecastRows=forecastDialog.getByTestId('debt-forecast-row');
 await forecastRows.first().waitFor({state:'visible'});
 assert.equal(await forecastRows.count(),6);
 assert.equal(await forecastRows.first().getAttribute('data-current-month'),'false');
 assert.equal(await forecastDialog.locator('[data-testid="debt-forecast-row"][data-paid="true"]').count(),0);
 assert.equal(await forecastRows.getByRole('button').count(),0);
 const dueTitle=new Date(due.getUTCFullYear(),due.getUTCMonth(),due.getUTCDate()).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
 assert.ok((await forecastRows.first().textContent()).includes(dueTitle),'saved future month must be preserved');
 await forecastRows.first().click();
 assert.equal((await saved.ref.get()).data().currentBalance,800.25);
 await btn(forecastDialog,'Закрыть окно').click();
 phase='undo debt payment';await btn(b,'Отменить платёж').click();await btn(b.getByRole('dialog',{name:'Снять отметку об оплате?'}),'Снять отметку').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===900.25,'debt payment undo');
 phase='debt compact layout and final payment reversal';
 await b.setViewportSize({width:568,height:320});
 await btn(b,'Редактировать параметры долга').click();
 const editor=b.getByRole('dialog',{name:'Редактировать долг',exact:true});
 const longName='QA '+ 'ДлинноеНазваниеКредита'.repeat(4);
 await editor.locator('input[name="title"]').fill(longName);
 await editor.locator('input[name="paidAmount"]').fill('950.25');
 const saveButton=btn(editor,'Сохранить');
 await saveButton.scrollIntoViewIfNeeded();
 const saveBox=await saveButton.boundingBox();
 assert.ok(saveBox&&saveBox.y>=0&&saveBox.y+saveBox.height<=320.5&&saveBox.height>=44,'Landscape debt editor save must be reachable');
 await b.screenshot({path:'artifacts/terra-v2-pilot/debt-editor-landscape-568.png',animations:'disabled'});
 await saveButton.click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().name===longName&&x.data().currentBalance===50.25,'final instalment fixture');
 await b.setViewportSize({width:320,height:568});
 const card=b.locator('article').filter({has:b.getByRole('heading',{name:longName,exact:true})});
 await card.waitFor({state:'visible'});
 const pay=btn(card,'Внести платёж');
 await pay.scrollIntoViewIfNeeded();
 const bounds=await pay.boundingBox();
 assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=320.5&&bounds.height>=44,'320px debt payment must fit and remain touchable');
 assert.ok(await card.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Long debt title must not create horizontal overflow');
 await b.screenshot({path:'artifacts/terra-v2-pilot/debt-card-long-320.png',animations:'disabled'});
 await card.screenshot({path:'artifacts/terra-v2-pilot/debt-card-full-long-320.png',animations:'disabled'});
 await pay.click();await btn(b.getByRole('dialog',{name:'Внести платёж?'}),'Внести платёж').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===0&&x.data().manualPaymentAdjustment?.amount===50.25,'last debt payment');
 await btn(card,'Отменить платёж').click();await btn(b.getByRole('dialog',{name:'Снять отметку об оплате?'}),'Снять отметку').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===50.25&&x.data().manualPaymentAdjustment===null,'last debt payment undo');
 await b.setViewportSize({width:1440,height:900});
 phase='debt delete';await btn(b,'Удалить карточку').click();
 await b.getByRole('heading',{name:'Удалить долг?'}).waitFor({state:'visible'});
 await btn(b,'Удалить').click();await currentDoc(saved.ref,x=>!x.exists,'debt delete');
});
await scenario('BUD-16/17/18 mandatory payments persistence',async()=>{
 await nav(b,'budget','Бюджет');
 phase='mandatory payment create';await visible(b.getByRole('button',{name:'Добавить обязательный платёж'})).click();
 await b.locator('#paymentName').fill('QA обязательство');
 await b.locator('#paymentAmount').fill('1250.45');
 await b.locator('#paymentDay').fill('18');
 await btn(b,'Добавить платёж').click();
 const ref=family.collection('config').doc('settings');
 const entry=doc=>doc.data()?.mandatoryExpenses?.find(x=>x.name==='QA обязательство');
 await currentDoc(ref,x=>entry(x)?.amount===1250.45,'mandatory create');
 phase='mandatory edit';await btn(b,'Редактировать обязательный платёж: QA обязательство').click();
 await b.locator('#paymentAmount').fill('1300.55');
 await btn(b,'Сохранить изменения').click();
 await currentDoc(ref,x=>entry(x)?.amount===1300.55,'mandatory update');
 phase='mandatory delete';await btn(b,'Редактировать обязательный платёж: QA обязательство').click();
 await btn(b,'Удалить платеж').click();await btn(b,'Подтвердить удаление').click();
 await currentDoc(ref,x=>!entry(x),'mandatory delete');
});
await scenario('OVR-reserve actual empty state and confirmed mark',async()=>{
 const ref=family.collection('config').doc('settings');
 await ref.set({mandatoryExpenses:[],manualPaidExpenses:{},manualReservedAmount:0},{merge:true});
 await nav(b,'overview','Фокус');
 phase='empty reserve';await btn(panel(b,'overview'),/^Открыть подробности (семейного|личного) резерва$/,false).click();
 const dialog=b.getByRole('dialog',{name:'Структура резерва'});
 await dialog.getByText('Нет обязательных платежей',{exact:true}).waitFor({state:'visible'});
 assert.equal(await btn(dialog,'Отметить выбранные как оплаченные').isDisabled(),true);
 assert.equal(await dialog.getByRole('checkbox').count(),0);
 const reserveInput=dialog.getByRole('textbox',{name:'Сумма вручную',exact:true});
 const saveReserve=btn(dialog,'Сохранить ручной резерв');
 phase='invalid reserve remains unchanged';
 await reserveInput.fill('12.345');await saveReserve.click();
 await dialog.getByRole('alert').waitFor({state:'visible'});
 assert.equal((await ref.get()).data().manualReservedAmount,0,'invalid reserve committed');
 phase='cancel reserve draft without saving';
 await reserveInput.fill('43,21');await btn(dialog,'Закрыть').click();
 await dialog.waitFor({state:'hidden'});
 assert.equal((await ref.get()).data().manualReservedAmount,0,'cancel committed draft');
 phase='explicit reserve save';
 await btn(panel(b,'overview'),/^Открыть подробности (семейного|личного) резерва$/,false).click();
 await reserveInput.fill('43,21');await saveReserve.click();
 await currentDoc(ref,x=>x.data()?.manualReservedAmount===43.21,'reserve saved exact kopecks');
 await saveReserve.waitFor({state:'visible'});
 await dialog.getByText('Резерв сохранён.',{exact:true}).waitFor({state:'visible'});
 assert.equal(await reserveInput.inputValue(),'43.21');
 const staleReserve=await b.evaluate(args=>window.__budgetCrudTest.manualReserve(args),[fid,users[1].uid,'b','family','shared',0,99.99]);
 assert.equal(staleReserve.ok,false);assert.match(staleReserve.message,/Ручной резерв изменён/);
 assert.equal((await ref.get()).data().manualReservedAmount,43.21,'stale manual reserve CAS must not overwrite');
 await dialog.waitFor({state:'visible'});
 await btn(dialog,'Закрыть').click();
 await dialog.waitFor({state:'hidden'});
 phase='real reserve payment';await ref.set({mandatoryExpenses:[{id:'qa-reserve',name:'QA резерв',amount:100.25,day:10,remind:false},{id:'qa-reserve-auto',name:'QA операция оплаты',amount:20.01,day:10,remind:false}]},{merge:true});
 const partialRef=rows.doc('qa-reserve-partial'),paidRef=rows.doc('qa-reserve-auto-payment');
 await partialRef.set({...original,id:partialRef.id,note:'QA часть оплаты',amount:40.1,memberId:'a',userId:users[0].uid,linkedExpenseId:'qa-reserve'});
 await paidRef.set({...original,id:paidRef.id,note:'QA полная оплата',amount:20.01,memberId:'b',userId:users[1].uid,linkedExpenseId:'qa-reserve-auto'});
 const ledgerBefore=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 await btn(panel(b,'overview'),/^Открыть подробности (семейного|личного) резерва$/,false).click();
 const checkbox=dialog.getByRole('checkbox',{name:'Выбрать платёж: QA резерв',exact:true});
 await checkbox.waitFor({state:'visible'});
 const partialRow=dialog.locator('[data-reserve-bill]').filter({hasText:'QA резерв'});
 const autoRow=dialog.locator('[data-reserve-bill]').filter({hasText:'QA операция оплаты'});
 await partialRow.getByText(/60,15/).waitFor({state:'visible'});
 await autoRow.getByText('Оплачено операцией',{exact:true}).waitFor({state:'visible'});
 assert.equal(await autoRow.getByRole('button',{name:/Снять ручную отметку/}).count(),0);
 const editPayment=btn(dialog,'Редактировать обязательный платеж: QA резерв');
 phase='nested payment editor returns to reserve';
 await editPayment.click();
 const paymentEditor=b.getByRole('dialog',{name:'Редактирование платежа',exact:true});
 await paymentEditor.waitFor({state:'visible'});
 await b.waitForFunction(()=>document.activeElement?.closest('[data-testid="terra-mandatory-dialog"]')?.contains(document.activeElement)&&document.activeElement?.getAttribute('aria-label')==='Закрыть',null,{timeout:3000});
 await b.keyboard.press('Escape');
 await paymentEditor.waitFor({state:'hidden'});
 await dialog.waitFor({state:'visible'});
 await b.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Редактировать обязательный платеж: QA резерв',null,{timeout:3000});
 assert.equal(await editPayment.evaluate(el=>document.activeElement===el),true,'reserve edit focus return');
 phase='confirm reserve payment';
 await checkbox.check();
 await btn(dialog,'Отметить выбранные как оплаченные').click();
 await currentDoc(ref,snapshot=>Object.values(snapshot.data()?.manualPaidExpenses??{}).some(ids=>Array.isArray(ids)&&ids.includes('qa-reserve')),'confirmed reserve paid mark');
 await partialRow.getByText('Отмечено вручную',{exact:true}).waitFor({state:'visible'});
 phase='undo manual acknowledgment with a recorded partial payment';
 await partialRow.getByRole('button',{name:'Снять ручную отметку оплаты: QA резерв'}).click();
 await currentDoc(ref,snapshot=>!Object.values(snapshot.data()?.manualPaidExpenses??{}).some(ids=>Array.isArray(ids)&&ids.includes('qa-reserve')),'manual mark removed');
 await partialRow.getByText(/60,15/).waitFor({state:'visible'});
 await autoRow.getByText('Оплачено операцией',{exact:true}).waitFor({state:'visible'});
 assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),ledgerBefore,'reserve marking changed the ledger');
 await btn(dialog,'Закрыть').click();
 await dialog.waitFor({state:'hidden'});
 await partialRef.delete();await paidRef.delete();
});
await scenario('SVC-debt linked obligation create, edit, unlink and conflict rejection',async()=>{
 const ref=family.collection('config').doc('settings');
 await ref.set({mandatoryExpenses:[{id:'qa-link',name:'QA связанный платёж',amount:90,day:8,remind:true},{id:'qa-occupied',name:'QA занятый платёж',amount:50,day:4,remind:false,linkedDebtId:'other-debt'}]},{merge:true});
 await nav(b,'services','Сервисы');await btn(panel(b,'services'),/^Долги/,false).click();
 phase='create linked debt';await btn(b,'Добавить долг').click();
 await b.locator('input[name="title"]').fill('QA связанный долг');
 const due=new Date();due.setUTCDate(due.getUTCDate()+7);
 const future=new Date();future.setUTCFullYear(future.getUTCFullYear()+1);
 await b.locator('input[name="finalClosingDate"]').fill(future.toISOString().slice(0,10));
 await b.locator('input[name="totalAmount"]').fill('1000,50');
 await b.locator('input[name="paidAmount"]').fill('0');
 await b.locator('input[name="monthlyPayment"]').fill('100,25');
 await b.locator('input[name="dueDate"]').fill(due.toISOString().slice(0,10));
 await b.locator('#linkedExpenseId option[value="qa-link"]').waitFor({state:'attached'});
 assert.equal(await b.locator('#linkedExpenseId option[value="qa-occupied"]').isDisabled(),true);
 await b.locator('#linkedExpenseId').selectOption('qa-link');
 await btn(b,'Сохранить').click();
 const saved=await findOne('debts','name','QA связанный долг');
 assert.equal(saved.data().linkedExpenseId,'qa-link');
 const linked=x=>x.data()?.mandatoryExpenses?.find(e=>e.id==='qa-link');
 await currentDoc(ref,x=>linked(x)?.linkedDebtId===saved.id&&linked(x)?.amount===100.25,'linked obligation create');
 phase='edit linked debt';await btn(b,'Редактировать параметры долга').click();
 await b.locator('input[name="monthlyPayment"]').fill('125,50');
 await btn(b,'Сохранить').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().monthlyPayment===125.5,'linked debt edit');
 await currentDoc(ref,x=>linked(x)?.linkedDebtId===saved.id&&linked(x)?.amount===125.5,'linked obligation edit');
 phase='open stale editor on second account before payment';
 await reset(a);
 await nav(a,'services','Сервисы');await btn(panel(a,'services'),/^Долги/,false).click();
 const staleCard=a.locator('article').filter({has:a.getByRole('heading',{name:'QA связанный долг',exact:true})});
 await btn(staleCard,'Редактировать параметры долга').click();
 const staleEditor=a.getByRole('dialog',{name:'Редактировать долг',exact:true});
 await staleEditor.locator('input[name="title"]').fill('QA устаревшее изменение');
 phase='mark linked bill from budget and reject stale edit on second account';
 await nav(b,'budget','Бюджет');
 const billRow=visible(panel(b,'budget').locator('[data-budget-payment-row="qa-link"]'));
 await btn(billRow,'Отметить платёж оплаченным вручную').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===875&&x.data().manualPaymentAdjustment?.amount===125.5,'budget payment adjusts linked debt');
 await currentDoc(ref,x=>Object.values(x.data()?.manualPaidExpenses??{}).some(ids=>Array.isArray(ids)&&ids.includes('qa-link')),'linked bill marked');
 await btn(staleEditor,'Сохранить').click();
 await staleEditor.getByRole('alert').filter({hasText:'Долг изменился после открытия редактора'}).waitFor({state:'visible'});
 assert.equal((await saved.ref.get()).data().currentBalance,875,'stale form must not overwrite paid balance');
 assert.equal((await saved.ref.get()).data().name,'QA связанный долг','stale form must not mutate name');
 assert.equal((await saved.ref.get()).data().manualPaymentAdjustment?.amount,125.5,'stale form must preserve payment evidence');
 assert.equal(linked(await ref.get()).name,'QA связанный долг','stale form must not mutate linked obligation');
 await staleEditor.getByRole('alert').scrollIntoViewIfNeeded();
 await staleEditor.screenshot({path:'artifacts/terra-v2-pilot/debt-stale-editor.png',animations:'disabled'});
 await btn(staleEditor,'Отмена').click();await staleEditor.waitFor({state:'hidden'});
 await reset(a);
 await nav(a,'services','Сервисы');await btn(panel(a,'services'),/^Долги/,false).click();
 const linkedCard=a.locator('article').filter({has:a.getByRole('heading',{name:'QA связанный долг',exact:true})});
 await btn(linkedCard,'Отменить платёж').click();await btn(a.getByRole('dialog',{name:'Снять отметку об оплате?'}),'Снять отметку').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===1000.5&&x.data().manualPaymentAdjustment===null,'second account restores linked debt');
 await currentDoc(ref,x=>!Object.values(x.data()?.manualPaidExpenses??{}).some(ids=>Array.isArray(ids)&&ids.includes('qa-link')),'linked bill mark removed');
 phase='legacy reverse-only link: overview bulk mark and debt card reversal';
 const beforeLegacy=(await ref.get()).data();
 await ref.set({mandatoryExpenses:beforeLegacy.mandatoryExpenses.map(item=>item.id==='qa-link'?{...item,linkedDebtId:null}:item)},{merge:true});
 await reset(b);await nav(b,'overview','Фокус');
 await btn(panel(b,'overview'),/^Открыть подробности (семейного|личного) резерва$/,false).click();
 const reserve=b.getByRole('dialog',{name:'Структура резерва'});
 const reserveCheck=reserve.getByRole('checkbox',{name:'Выбрать платёж: QA связанный долг',exact:true});
 const invalidCheck=reserve.getByRole('checkbox',{name:'Выбрать платёж: QA занятый платёж',exact:true});
 await reserveCheck.check();await invalidCheck.check();
 const debtBeforeRejectedBulk=(await saved.ref.get()).data(),settingsBeforeRejectedBulk=(await ref.get()).data();
 phase='reject bulk selection containing a dangling debt link';
 await btn(reserve,'Отметить выбранные как оплаченные').click();
 await reserve.getByRole('alert').filter({hasText:'Отметка не изменена'}).waitFor({state:'visible'});
  const rejectedToast=b.locator('[data-sonner-toast]').filter({hasText:'Связь платежа с долгом неоднозначна.'});
  await rejectedToast.waitFor({state:'visible'});
 assert.deepEqual((await saved.ref.get()).data(),debtBeforeRejectedBulk,'rejected bulk mark changed debt');
 assert.deepEqual((await ref.get()).data(),settingsBeforeRejectedBulk,'rejected bulk mark changed payment settings');
 await reserve.screenshot({path:'artifacts/terra-v2-pilot/debt-legacy-overview-conflict.png',animations:'disabled'});
 await invalidCheck.uncheck();await reserveCheck.check();
 phase='overview bulk mark with valid reverse-only link selected';
 await btn(reserve,'Отметить выбранные как оплаченные').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===875&&x.data().manualPaymentAdjustment?.amount===125.5,'overview bulk mark reduces reverse-only debt');
 await currentDoc(ref,x=>Object.values(x.data()?.manualPaidExpenses??{}).some(ids=>Array.isArray(ids)&&ids.includes('qa-link')),'overview paid legacy bill');
 assert.equal(linked(await ref.get()).linkedDebtId,null,'legacy link must not be silently rewritten');
 const reserveRow=reserve.locator('[data-reserve-bill]').filter({hasText:'QA связанный долг'});
 await reserveRow.getByText('Отмечено вручную',{exact:true}).waitFor({state:'visible'});
  await rejectedToast.waitFor({state:'hidden',timeout:1200});
  assert.equal(await reserve.getByRole('alert').count(),0,'previous payment error must clear after successful retry');
 await reserveRow.scrollIntoViewIfNeeded();
 await reserve.screenshot({path:'artifacts/terra-v2-pilot/debt-legacy-overview-mark.png',animations:'disabled'});
 await btn(reserve,'Закрыть').click();await reserve.waitFor({state:'hidden'});
 await reset(a);await nav(a,'services','Сервисы');await btn(panel(a,'services'),/^Долги/,false).click();
 await btn(linkedCard,'Отменить платёж').click();await btn(a.getByRole('dialog',{name:'Снять отметку об оплате?'}),'Снять отметку').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().currentBalance===1000.5&&x.data().manualPaymentAdjustment===null,'reverse-only linked debt undo');
 await currentDoc(ref,x=>!Object.values(x.data()?.manualPaidExpenses??{}).some(ids=>Array.isArray(ids)&&ids.includes('qa-link')),'legacy bill mark removed');
 await reset(b);
 await nav(b,'services','Сервисы');await btn(panel(b,'services'),/^Долги/,false).click();
 phase='unlink debt';await btn(b,'Редактировать параметры долга').click();
 await b.locator('#linkedExpenseId').selectOption('');
 await btn(b,'Сохранить').click();
 await currentDoc(saved.ref,x=>x.exists&&x.data().linkedExpenseId===null,'debt unlink');
 await currentDoc(ref,x=>linked(x)?.linkedDebtId===null,'obligation unlink');
 phase='delete unlinked debt';await btn(b,'Удалить карточку').click();
 await b.getByRole('heading',{name:'Удалить долг?'}).waitFor({state:'visible'});
 await btn(b,'Удалить').click();await currentDoc(saved.ref,x=>!x.exists,'linked debt delete after unlink');
});
await scenario('SET-savings account opening UI persistence, scope isolation and stale draft',async()=>{
 const shared=family.collection('config').doc('settings');
 const own=family.collection('members').doc(users[0].uid).collection('config').doc('settings');
 const other=family.collection('members').doc(users[1].uid).collection('config').doc('settings');
 const refs=[shared,own,other],keys=['savingsAccountOpening','personalSavingsAccountOpening','personalSavingsAccountOpening'];
 const before=await Promise.all(refs.map(async(ref,i)=>(await ref.get()).data()?.[keys[i]]));
 const ledger=async()=>JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 const beforeLedger=await ledger();
 const modal=p=>p.getByRole('dialog',{name:'Настройки',exact:true});
 const selectedScope=new Map([[a,'shared'],[b,'shared']]);
 const section=p=>modal(p).locator('[data-testid="savings-account-settings"][data-account-scope="'+selectedScope.get(p)+'"]');
 const ensureEditor=async(p)=>{
  await section(p).waitFor({state:'visible'});
  if(!await section(p).locator('input[type="text"]').isVisible())await section(p).getByTestId('savings-account-edit').click({timeout:20000});
  await section(p).locator('input[type="text"]:enabled').waitFor({state:'visible',timeout:20000});
 };
 const amount=p=>section(p).getByRole('textbox',{name:'Начальный остаток накопительного счёта',exact:true});
 const day=p=>section(p).getByLabel('Дата начального остатка накопительного счёта',{exact:true});
 const saveOpening=p=>btn(section(p),'Сохранить остаток');
 const openSettings=async(p)=>{
  await nav(p,'overview','Фокус');
  const trigger=btn(p.locator('[data-solis-header]'),'Настройки');
  await trigger.click();await modal(p).waitFor({state:'visible'});
 };
 const selectSection=async(p,name)=>{
  // On mobile the section replaces the menu, so return through the actual Back control.
  const back=modal(p).getByRole('button',{name:'Назад',exact:true}).filter({visible:true});
  if(await back.count())await back.click();
  await btn(modal(p).getByRole('navigation',{name:'Разделы настроек'}),name,false).click();
 };
 const openBudget=async(p,scope)=>{
  await openSettings(p);await selectSection(p,/^Счета и остатки/);
  selectedScope.set(p,scope);
  await section(p).waitFor({state:'visible'});
  assert.equal(await modal(p).locator('[data-testid="savings-account-settings"] input:visible').count(),0,'Savings forms must be closed initially');
  await ensureEditor(p);
 };
 const close=async(p)=>{await btn(modal(p),'Закрыть настройки').click();await modal(p).waitFor({state:'hidden'});};
 const setPrivate=async(p,value)=>{
  await selectSection(p,/^Внешний вид/);
  const control=modal(p).getByRole('switch',{name:/Показывать совместный бюджет/});
  await control.waitFor({state:'visible'});
  if(await control.getAttribute('aria-checked')!==(value?'false':'true'))await control.click();
  assert.equal(await control.getAttribute('aria-checked'),value?'false':'true');
 };
 const expectAmount=async(p,value)=>{
  await ensureEditor(p);
  await p.waitForFunction(({scope,value})=>document.querySelector('[data-testid="savings-account-settings"][data-account-scope="'+scope+'"] input[type="text"]')?.value===value,{scope:selectedScope.get(p),value:String(value)});
 };
 const expectStored=async(ref,key,value)=>{
  await currentDoc(ref,x=>{const v=x.data()?.[key];return v?.amount===value.amount&&v?.date===value.date;},key);
  assert.deepEqual((await ref.get()).data()?.[key],value);
 };
 const write=async(p,raw,value)=>{
  await ensureEditor(p);await amount(p).fill(raw);await day(p).fill(value.date);
  await saveOpening(p).click();
  await section(p).getByText('Начальный остаток сохранён.',{exact:true}).waitFor({state:'visible',timeout:20000});
  assert.equal(await amount(p).count(),0,'Editor must close after confirmed save');
 };
 let privateMode=false;
 try{
  phase='V6.1 settings navigation and plain icons';
  for(const p of [a,b]){
   await openSettings(p);
   const navigation=modal(p).getByRole('navigation',{name:'Разделы настроек'}).filter({visible:true});
   const expected=['accounts','bank-accounts','budget','goals','categories','account','family','appearance','navigation','integrations','data','diagnostics'];
   assert.deepEqual(await navigation.locator('[data-settings-nav]').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('data-settings-nav'))),expected);
   if(p===b){
    for(const row of await navigation.locator('[data-settings-nav]').all()){
     await row.scrollIntoViewIfNeeded();const before=await row.boundingBox();await row.hover();
     const painted=await row.evaluate(el=>getComputedStyle(el).backgroundColor);
     assert.equal(painted,'rgba(0, 0, 0, 0)','Settings nav hover must not paint a backplate');
     assert.deepEqual(await row.boundingBox(),before,'Settings nav hover must not shift geometry');
    }
   }
   for(const name of ['Счета и остатки','Банковские счета','Параметры бюджета','Накопительные цели','Категории и правила','Мой профиль','Семья']){
    await selectSection(p,new RegExp('^'+name));
    const content=modal(p).locator('[data-settings-section]').filter({visible:true});
    await content.waitFor({state:'visible'});
    assert.ok(await content.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Settings content overflow '+name);
    const decorative=await modal(p).locator('.terra-settings-nav-icon,.terra-settings-glyph').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length).map(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderLeftWidth,s.borderBottomWidth,s.borderRadius];}));
    assert.ok(decorative.every(([bg,left,bottom,radius])=>bg==='rgba(0, 0, 0, 0)'&&left==='0px'&&bottom==='0px'&&radius==='0px'),'Settings icon decoration '+JSON.stringify(decorative));
    if(name==='Мой профиль'){
     const glyph=content.locator('.terra-settings-profile-icon');await glyph.waitFor({state:'visible'});
     assert.equal(await glyph.evaluate(el=>getComputedStyle(el).boxShadow),'none','Profile icon retains shadow');
    }
   }
   await close(p);
  }
  phase='shared opening form on mobile';
  await openBudget(a,'shared');
  const openingDate=await day(a).getAttribute('max');assert.match(openingDate??'',/^\d{4}-\d{2}-\d{2}$/);
  for(const control of await section(a).locator('input,button').all()){
   await control.scrollIntoViewIfNeeded();
   assert.ok(meetsTouchTarget(await control.boundingBox()),'savings form touch target below 44px');
  }
  await amount(a).fill('1.001');await saveOpening(a).click();
  await section(a).getByRole('alert').waitFor({state:'visible'});
  assert.deepEqual((await shared.get()).data()?.savingsAccountOpening,before[0]);
  const first={amount:25000.15,date:openingDate};
  await write(a,'25 000,15',first);await expectStored(shared,keys[0],first);
  await close(a);await reset(a);await openBudget(a,'shared');
  await expectAmount(a,first.amount);assert.equal(await day(a).inputValue(),openingDate);
  phase='shared opening visible to second user and conflict protection';
  await openBudget(b,'shared');await expectAmount(b,first.amount);
  await amount(a).fill('111.11');
  const second={amount:26000.25,date:openingDate};
  await write(b,'26000,25',second);await expectStored(shared,keys[0],second);
  await section(a).getByRole('alert').filter({hasText:'Остаток изменён в другой сессии'}).waitFor({state:'visible',timeout:20000});
  assert.equal(await saveOpening(a).isDisabled(),true);
  await btn(section(a),'Загрузить сохранённое').click();await expectAmount(a,second.amount);
  phase='personal opening zero and isolation without hiding family';
  await btn(section(a),'Отмена').click();
  assert.equal(await modal(a).getByTestId('savings-account-settings').count(),2,'Family settings expose both allowed account scopes');
  selectedScope.set(a,'personal');
  await expectAmount(a,before[1]?.amount??'');
  const personal={amount:0,date:openingDate};
  await write(a,'0',personal);await expectStored(own,keys[1],personal);
  assert.deepEqual((await other.get()).data()?.[keys[2]],before[2]);
  assert.deepEqual((await shared.get()).data()?.[keys[0]],second);
  await close(a);await reset(a);await openBudget(a,'personal');await expectAmount(a,0);
  assert.equal(await day(a).inputValue(),openingDate);
  await btn(section(a),'Отмена').click();
  await expectAmount(b,second.amount);await btn(section(b),'Отмена').click();
  phase='compact settings geometry';
  await mkdir('artifacts/settings-savings',{recursive:true});
  for(const [p,label] of [[a,'phone-390'],[b,'desktop-1440']]){
   const accounts=modal(p).getByTestId('savings-account-settings');
   assert.equal(await accounts.count(),2);
   for(const account of await accounts.all()){
    const metrics=await account.evaluate(el=>({height:el.getBoundingClientRect().height,overflow:el.scrollWidth-el.clientWidth}));
    assert.ok(metrics.overflow<=2&&metrics.height<=168,label+' compact account '+JSON.stringify(metrics));
   }
   await p.screenshot({path:'artifacts/settings-savings/'+label+'-collapsed.png',animations:'disabled'});
  }
  await setPrivate(a,true);privateMode=true;
  await selectSection(a,/^Счета и остатки/);
  selectedScope.set(a,'personal');
  await section(a).waitFor({state:'visible'});
  assert.equal(await modal(a).locator('[data-testid="savings-account-settings"][data-account-scope="shared"]').count(),0,'Hidden family account must not render');
  await expectAmount(a,0);await btn(section(a),'Отмена').click();
  await setPrivate(a,false);privateMode=false;await selectSection(a,/^Счета и остатки/);
  selectedScope.set(a,'shared');
  await expectAmount(a,second.amount);
  assert.equal(await ledger(),beforeLedger,'opening settings must not create or alter transactions');
  // The actual editor was opened to inspect the saved amount: verify the guard, then explicitly cancel.
  await btn(modal(a),'Закрыть настройки').click();
  await modal(a).getByText(/Сначала сохраните или отмените редактирование/).waitFor({state:'visible'});
  await btn(section(a),'Отмена').click();
  await modal(a).getByText(/Сначала сохраните или отмените редактирование/).waitFor({state:'hidden'});
  await close(a);await close(b);
 }finally{
  if(privateMode){if(!await modal(a).isVisible())await openSettings(a);await setPrivate(a,false);}
  await Promise.all(refs.map((ref,i)=>ref.update({[keys[i]]:before[i]===undefined?FieldValue.delete():before[i]})));
 }
});
await scenario('SAVINGS internal transfer editor, cash-flow invariants and shared reload',async()=>{
 const shared=family.collection('config').doc('settings');
 const before=(await shared.get()).data();
 const title='QA внутренний перевод '+id;
 const day=await a.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');});
 const overview=p=>panel(p,'overview');
 const savings=p=>visible(overview(p).getByTestId('overview-savings-account'));
 const readMoney=async(locator)=>Number((await locator.innerText()).replace(/[^0-9,.-]/g,'').replace(',','.'));
 const expectMoney=async(locator,amount)=>{
  for(let i=0;i<80;i++){if(await locator.count()&&await readMoney(locator)===amount)return;await new Promise(r=>setTimeout(r,250));}
  assert.equal(await readMoney(locator),amount);
 };
 const balance=()=>a.getByTestId('overview-balance-value-mobile');
 const monthly=()=>visible(overview(a).locator('[data-overview-month-money]'));
 const openEditor=async()=>{
  await nav(a,'budget','Бюджет');await openIslandManual(a);
  await heading(a,'Новая операция').waitFor({state:'visible'});
 };
 try{
  phase='seed opening and establish actual baseline';
  await shared.update({initialBalance:45000,savingsAccountOpening:{amount:25000,date:day}});
  await reset(a);await reset(b);await nav(a,'overview','Фокус');await nav(b,'overview','Фокус');
  await expectMoney(savings(a).locator('strong'),25000);await expectMoney(savings(b).locator('strong'),25000);
  const base=await readMoney(balance());const baseMonthly=await monthly().innerText();
  const goalsBefore=JSON.stringify((await family.collection('goals').get()).docs.map(d=>[d.id,d.data()]));
  phase='deposit through actual editor';
  await openEditor();await btn(a,'Перевод между счетами').click();
  await a.getByLabel('Направление перевода',{exact:true}).selectOption('expense');
  await a.getByRole('textbox',{name:'Сумма операции'}).fill('5000');
  await nameField(a).fill(title);
  await a.screenshot({path:'artifacts/terra-v2-pilot/savings-transfer-editor-390.png',animations:'disabled'});
  await save(a,false);
  const row=await findOne('transactions','note',title);
  assert.equal(row.data().amount,5000);assert.equal(row.data().savingsAccountScope,'shared');assert.equal(row.data().type,'expense');assert.equal(row.data().linkedGoalId,undefined);
  await nav(a,'overview','Фокус');await expectMoney(savings(a).locator('strong'),30000);await expectMoney(balance(),base-5000);
  assert.equal(await monthly().innerText(),baseMonthly);
  await expectMoney(savings(b).locator('strong'),30000);
  phase='withdrawal via edit on desktop';
  await nav(b,'budget','Бюджет');await edit(b,title).click();
  await b.getByLabel('Направление перевода',{exact:true}).selectOption('income');
  await b.getByRole('textbox',{name:'Сумма операции'}).fill('1000');
  await b.screenshot({path:'artifacts/terra-v2-pilot/savings-transfer-editor-1440.png',animations:'disabled'});
  await save(b,true);
  await currentDoc(row.ref,x=>x.data()?.type==='income'&&x.data()?.amount===1000,'edited transfer');
  await reset(a);await nav(a,'overview','Фокус');
  await expectMoney(savings(a).locator('strong'),24000);await expectMoney(balance(),base+1000);
  assert.equal(await monthly().innerText(),baseMonthly);
  assert.equal(JSON.stringify((await family.collection('goals').get()).docs.map(d=>[d.id,d.data()])),goalsBefore);
  phase='delete and reconcile';
  await nav(a,'budget','Бюджет');await edit(a,title).click();await btn(a,'Удалить операцию').click();await btn(a,'Подтвердить удаление').click();
  await currentDoc(row.ref,x=>!x.exists,'deleted transfer');
  await nav(a,'overview','Фокус');await expectMoney(savings(a).locator('strong'),25000);await expectMoney(balance(),base);
  assert.equal(await monthly().innerText(),baseMonthly);
 }finally{
  const cleanup=await rows.where('note','==',title).get();await Promise.all(cleanup.docs.map(d=>d.ref.delete()));
  await shared.update({initialBalance:before.initialBalance===undefined?FieldValue.delete():before.initialBalance,savingsAccountOpening:before.savingsAccountOpening===undefined?FieldValue.delete():before.savingsAccountOpening});
 }
});
await scenario('SAVINGS Alfa explicit account disposition, persisted identity and replay',async()=>{
 const shared=family.collection('config').doc('settings');
 const before=(await shared.get()).data();
 const raw='QA перевод на накопительный счёт '+id;
 const day=await a.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');});
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Дата','Сумма','Тип','Описание','MCC код','Категория'],[day+' 00:01:00','123.45','Расход',raw,'','']]),'QA');
 const buffer=XLSX.write(wb,{type:'buffer',bookType:'xlsx'});
 const digest=createHash('sha256').update(buffer).digest('hex');
 const dialog=a.getByRole('dialog',{name:'Проверка выписки',exact:true});
 const read=async()=>await rows.where('rawNote','==',raw).get();
 const money=async(p)=>Number((await visible(panel(p,'overview').getByTestId('overview-savings-account')).locator('strong').innerText()).replace(/[^0-9,.-]/g,'').replace(',','.'));
 const expectSavings=async(p,amount)=>{
  for(let i=0;i<80;i++){if(await money(p)===amount)return;await new Promise(r=>setTimeout(r,250));}
  assert.equal(await money(p),amount);
 };
 const upload=async()=>{
  await a.evaluate(()=>{window.__qaSavingsImportAck=null;window.addEventListener('budget:import-committed',e=>{window.__qaSavingsImportAck=e.detail;},{once:true});});
  await a.locator('#import-input').setInputFiles({name:'alfa_savings_qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 };
 const ack=async(count)=>{
  await a.waitForFunction(()=>window.__qaSavingsImportAck,null,{timeout:30000});
  const result=await a.evaluate(()=>window.__qaSavingsImportAck);
  assert.deepEqual([result.count,result.requested,result.fileSha256],[count,1,digest]);
 };
 try{
  phase='seed account and capture baseline';
  await shared.update({savingsAccountOpening:{amount:25000,date:day}});
  await reset(a);await reset(b);await nav(a,'overview','Фокус');await nav(b,'overview','Фокус');
  await expectSavings(a,25000);await expectSavings(b,25000);
  const monthly=()=>visible(panel(a,'overview').locator('[data-overview-month-money]'));
  const monthBefore=await monthly().innerText();
  const ledgerBefore=(await rows.get()).size;
  const goalsBefore=JSON.stringify((await family.collection('goals').get()).docs.map(d=>[d.id,d.data()]));
  phase='explicit bank review';
  await upload();await dialog.waitFor({state:'visible',timeout:60000});
  const select=dialog.getByLabel(/^Цель перевода:/);
  await select.waitFor({state:'visible'});
  assert.equal(await btn(dialog,'Импортировать все (1)').isDisabled(),true);
  assert.equal((await read()).size,0);
  await select.selectOption('internal');assert.equal(await select.inputValue(),'internal');
  const transferRow=dialog.locator('[data-import-row]');
  await transferRow.getByTestId('import-internal-transfer').waitFor({state:'visible'});
  assert.equal(await transferRow.getByRole('checkbox',{name:'Запомнить правило для будущих выписок'}).count(),0);
  assert.equal(await transferRow.getByRole('button',{name:'Выбрать категорию',exact:true}).count(),0);
  await mkdir('artifacts/terra-v2-pilot',{recursive:true});
  await a.screenshot({path:'artifacts/terra-v2-pilot/savings-bank-review-390.png',animations:'disabled'});
  await btn(dialog,'Импортировать все (1)').click();
  await dialog.waitFor({state:'hidden',timeout:30000});await ack(1);
  const saved=await read();assert.equal(saved.size,1);
  const doc=saved.docs[0];assert.match(doc.id,/^alfa_[a-f0-9]{40}$/);
  assert.equal(doc.data().savingsAccountScope,'shared');assert.equal(doc.data().amount,123.45);
  assert.equal(doc.data().type,'expense');assert.equal(doc.data().memberId,'a');
  assert.equal(doc.data().linkedGoalId,undefined);assert.notEqual(doc.data().externalSavingsConfirmed,true);
  assert.equal((await rows.get()).size,ledgerBefore+1);
  await nav(a,'overview','Фокус');await expectSavings(a,25123.45);await expectSavings(b,25123.45);
  assert.equal(await monthly().innerText(),monthBefore);
  phase='replay identical file after reload';
  await reset(a);await nav(a,'overview','Фокус');await expectSavings(a,25123.45);
  await upload();await ack(0);
  assert.equal(await dialog.isVisible(),false);
  assert.equal((await rows.get()).size,ledgerBefore+1);
  const replay=await read();assert.equal(replay.size,1);assert.equal(replay.docs[0].id,doc.id);
  assert.deepEqual(replay.docs[0].data(),doc.data());
  await expectSavings(a,25123.45);await expectSavings(b,25123.45);
  assert.equal(await monthly().innerText(),monthBefore);
  assert.equal(JSON.stringify((await family.collection('goals').get()).docs.map(d=>[d.id,d.data()])),goalsBefore);
 }finally{
  const cleanup=await read();await Promise.all(cleanup.docs.map(d=>d.ref.delete()));
  await shared.update({savingsAccountOpening:before.savingsAccountOpening===undefined?FieldValue.delete():before.savingsAccountOpening});
 }
});
await scenario('SAVINGS automatic Alfa mapping, both directions, mixed-account guard and replay',async()=>{
 const shared=family.collection('config').doc('settings'),owner=users[0];
 const userRef=db.collection('users').doc(owner.uid);
 const inbox=family.collection('members').doc(owner.uid).collection('alfaReview');
 const before=(await shared.get()).data(),oldUser=(await userRef.get()).data(),oldRule=oldUser?.alfaSavingsRule,oldRegistry=oldUser?.alfaBankAccounts;
 const account='40817810000000001234',other='40817810000000011234',savingsNumbers=['40817810000000002234','40817810000000003234','40817810000000004234'];
 const day=await a.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');});
 const raw='Между своими счетами';
 const exportFile=data=>{
  const wb=XLSX.utils.book_new();
  const header=['Дата операции','Дата проводки','Название счета','Номер счета','Название карты','Номер карты','Описание операции','Сумма','Валюта','Статус','Категория','MCC код','Тип','','Комментарий','Кэшбэк','Тип кэшбэка'];
  const records=data.map(([time,number,amount,type])=>[day+' '+time,day,'Текущий зарплатный счёт',number,'','',raw,amount,'RUR','Выполнен',raw,'',type,'','','','']);
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([header,...records]),'Выписка');
  return XLSX.write(wb,{type:'buffer',bookType:'xlsx'});
 };
 const send=async(buffer,expectError=false)=>{
  await a.waitForFunction(()=>window.__budgetAlfaReviewProtocol===1,null,{timeout:60000});
  const sha=createHash('sha256').update(buffer).digest('hex');
  await a.evaluate(sha=>{
   window.__budgetAlfaReviewRun=true;window.__qaAutoSavings=null;
   window.addEventListener('budget:import-review-result',e=>{window.__qaAutoSavings={kind:'result',detail:e.detail}},{once:true});
   window.addEventListener('budget:import-review-error',e=>{window.__qaAutoSavings={kind:'error',detail:e.detail}},{once:true});
   window.__budgetAlfaReviewRequest={fileSha256:sha,scope:window.__budgetAlfaReviewScope,acceptEmpty:true};
  },sha);
  await a.locator('#import-input').setInputFiles({name:'alfa_auto_savings_qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
  await a.waitForFunction(()=>window.__qaAutoSavings,null,{timeout:90000});
  const result=await a.evaluate(()=>window.__qaAutoSavings);
  assert.equal(result.kind,expectError?'error':'result',JSON.stringify(result));assert.equal(result.detail.fileSha256,sha);
  if(expectError)return result.detail.code;
  return [result.detail.requested,result.detail.created,result.detail.existing,result.detail.queued,result.detail.unverified];
 };
 const readMoney=async(locator)=>Number((await locator.innerText()).replace(/[^0-9,.-]/g,'').replace(',','.'));
 const expectMoney=async(locator,value)=>{for(let i=0;i<80;i++){if(await locator.count()&&await readMoney(locator)===value)return;await new Promise(r=>setTimeout(r,250));}assert.equal(await readMoney(locator),value);};
 const savings=p=>visible(panel(p,'overview').getByTestId('overview-savings-account')).locator('strong');
 const balance=()=>a.getByTestId('overview-balance-value-mobile');
 const monthly=()=>visible(panel(a,'overview').locator('[data-overview-month-money]'));
 const existingIds=new Set((await rows.get()).docs.map(d=>d.id));
 const existingPending=new Set((await inbox.get()).docs.map(d=>d.id));
 const routeUrl=origin+'/api/alfa-sync';
 const fixture=route=>route.fulfill({json:{paired:false,online:false,heartbeatAt:null,task:null,job:null,journal:[]}});
 await a.route(routeUrl,fixture);
 try{
  phase='set initial balance and mapping through real UI';
  await shared.update({initialBalance:45000,savingsAccountOpening:{amount:25000,date:day}});
  await reset(a);await reset(b);await nav(a,'overview','Фокус');await nav(b,'overview','Фокус');
  await expectMoney(savings(a),25000);await expectMoney(savings(b),25000);
  const base=await readMoney(balance()),monthBefore=await monthly().innerText();
  await nav(a,'budget','Бюджет');
  await btn(panel(a,'budget'),'Синхронизация Альфа-Банка').click();
  const dialog=a.getByRole('dialog',{name:'Синхронизация Альфа-Банка',exact:true});
  await dialog.getByRole('button',{name:'Подключить компьютер',exact:true}).waitFor({state:'visible'});
  assert.equal(await btn(dialog,'Синхронизировать сейчас').isDisabled(),true);
  assert.equal(await dialog.getByLabel('Номер основного банковского счёта (20 цифр)').count(),0);
  await btn(dialog,'Подключить компьютер').click();
  assert.equal(await dialog.getByRole('link',{name:'Скачать установщик Windows'}).getAttribute('href'),'/Budget-AlfaSync-Setup.cmd');
  await btn(dialog,'Назад').click();
  assert.equal(await btn(dialog,'Настройки внутренних переводов').count(),0);
  await btn(dialog,'Закрыть синхронизацию').click();await dialog.waitFor({state:'hidden'});
  await nav(a,'overview','Фокус');
  await btn(a.locator('[data-solis-header]'),'Настройки').click();
  const settings=a.locator('[data-terra-settings]');
  await btn(settings.getByRole('navigation',{name:'Разделы настроек'}),/^Банковские счета/,false).click();
  const accounts=settings.getByTestId('alfa-bank-accounts');
  await btn(accounts,'Настроить банковские счета').click();
  const settingsBefore=JSON.stringify((await shared.get()).data());
  const rowsBefore=JSON.stringify((await rows.get()).docs.map(d=>[d.id,d.data()]));
  const queueBefore=JSON.stringify((await inbox.get()).docs.map(d=>[d.id,d.data()]));
  await accounts.getByLabel('Номер основного банковского счёта (20 цифр)').fill(account);
  await accounts.getByLabel('Общий остаток накоплений',{exact:true}).selectOption('shared');
  assert.equal(await btn(accounts,'Сохранить банковские счета').isDisabled(),true);
  for(const number of savingsNumbers){
   await btn(accounts,'Добавить накопительный счёт').click();
   await accounts.getByLabel('Номер накопительного счёта (20 цифр)').fill(number);
   await btn(accounts,'Добавить счёт').click();
   await btn(accounts,'Добавить накопительный счёт').waitFor({state:'visible'});
  }
  // A duplicate and a primary account must never be registered as savings.
  await btn(accounts,'Добавить накопительный счёт').click();
  await accounts.getByLabel('Номер накопительного счёта (20 цифр)').fill(savingsNumbers[0]);
  await btn(accounts,'Добавить счёт').click();
  await accounts.getByRole('alert').filter({hasText:'Этот счёт уже добавлен.'}).waitFor({state:'visible'});
  await btn(accounts,'Отмена добавления').click();
  assert.equal(await btn(accounts,'Сохранить банковские счета').isDisabled(),true);
  await accounts.getByRole('checkbox',{name:/Подтверждаю, что все операции/}).check();
  await mkdir('artifacts/terra-v2-pilot',{recursive:true});
  await accounts.screenshot({path:'artifacts/terra-v2-pilot/bank-accounts-edit-mobile.png'});
  await btn(accounts,'Сохранить банковские счета').click();
  await accounts.getByText('Банковские счета сохранены. История и остатки не изменены.',{exact:true}).waitFor({state:'visible'});
  const storedUser=(await userRef.get()).data(),stored=storedUser.alfaBankAccounts;
  assert.equal(storedUser.alfaSavingsRule,undefined);
  assert.equal(stored.accountSuffix,'1234');assert.equal(stored.scope,'shared');assert.equal(stored.enabled,true);
  assert.equal(stored.accountHash,createHash('sha256').update('budget/alfa/main/v1\0'+owner.uid+'\0'+account).digest('hex'));
  assert.deepEqual(stored.savingsAccounts,savingsNumbers.map(number=>({accountHash:createHash('sha256').update('budget/alfa/main/v1\0'+owner.uid+'\0'+number).digest('hex'),accountSuffix:number.slice(-4)})));
  for(const n of [account,...savingsNumbers])assert.ok(!JSON.stringify(stored).includes(n));
  assert.equal(JSON.stringify((await shared.get()).data()),settingsBefore);
  assert.equal(JSON.stringify((await rows.get()).docs.map(d=>[d.id,d.data()])),rowsBefore);
  assert.equal(JSON.stringify((await inbox.get()).docs.map(d=>[d.id,d.data()])),queueBefore);
  await accounts.screenshot({path:'artifacts/terra-v2-pilot/bank-accounts-mobile.png'});
  await btn(settings,'Закрыть настройки').click();await settings.waitFor({state:'hidden'});
  await reset(a);await nav(a,'overview','Фокус');await btn(a.locator('[data-solis-header]'),'Настройки').click();
  await btn(settings.getByRole('navigation',{name:'Разделы настроек'}),/^Банковские счета/,false).click();
  await accounts.getByText('Накопительный счёт 3',{exact:true}).waitFor({state:'visible'});
  await btn(settings,'Закрыть настройки').click();await settings.waitFor({state:'hidden'});
  await nav(a,'budget','Бюджет');
  phase='automatic bank export of main account: deposit and withdrawal';
  const file=exportFile([['10:51:01',account,'5000.00','Списание'],['10:51:02',account,'1500.00','Пополнение']]);
  phase='read-only preview: no financial document or review queue changes';
  const snapshot=async collection=>JSON.stringify((await collection.get()).docs.map(d=>[d.id,d.data()]).sort((a,b)=>a[0].localeCompare(b[0])));
  const savedBefore=await snapshot(rows),queuedBefore=await snapshot(inbox);
  await btn(panel(a,'budget'),'Синхронизация Альфа-Банка').click();
  const sync=a.getByTestId('alfa-sync-dialog');
  // The actual unpaired status request resolves after the modal mounts.
  await btn(sync,'Подключить компьютер').waitFor({state:'visible'});
  const viewport=a.viewportSize();
  await mkdir('artifacts/terra-v2-pilot',{recursive:true});
  for(const [width,height] of [[320,568],[1280,800]]){
   await a.setViewportSize({width,height});
   const geo=await sync.evaluate(el=>{const b=el.getBoundingClientRect();const action=[...el.querySelectorAll('button')].find(x=>x.textContent.includes('Подключить компьютер'));const r=action.getBoundingClientRect();return {fits:b.left>=-1&&b.top>=-1&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1,primaryVisible:r.top>=b.top&&r.bottom<=b.bottom,horizontal:el.scrollWidth-el.clientWidth};});
   assert.ok(geo.fits&&geo.primaryVisible&&geo.horizontal<=2,JSON.stringify(geo));
   await sync.screenshot({path:'artifacts/terra-v2-pilot/alfa-sync-'+width+'.png'});
  }
  if(viewport)await a.setViewportSize(viewport);
  await btn(sync,'Предварительный просмотр импорта').click();
  await sync.getByTestId('alfa-preview-file').setInputFiles({name:'alfa_preview_qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:file});
  await sync.getByTestId('alfa-preview-result').waitFor({state:'visible',timeout:60000});
  assert.equal(await sync.getByTestId('alfa-preview-filename').innerText(),'alfa_preview_qa.xlsx');
  await sync.getByText('Операций в выписке: 2. Запись не выполнялась.',{exact:true}).waitFor({state:'visible'});
  await sync.getByText(/На накопительный счёт/).waitFor({state:'visible'});
  await sync.getByText(/С накопительного счёта/).waitFor({state:'visible'});
  assert.equal(await snapshot(rows),savedBefore);
  assert.equal(await snapshot(inbox),queuedBefore);
  await sync.screenshot({path:'artifacts/terra-v2-pilot/alfa-sync-preview.png'});
  await btn(sync,'Закрыть синхронизацию').click();await sync.waitFor({state:'hidden'});
  phase='automatic bank export of main account: deposit and withdrawal';
  assert.deepEqual(await send(file),[2,2,0,0,0]);
  const imported=(await rows.where('rawNote','==',raw).get()).docs.filter(d=>!existingIds.has(d.id));
  assert.equal(imported.length,2);
  assert.deepEqual(imported.map(d=>[d.data().type,d.data().amount]).sort(),[['expense',5000],['income',1500]]);
  for(const d of imported){assert.equal(d.data().savingsAccountScope,'shared');assert.equal(d.data().category,'transfer');assert.equal(d.data().linkedGoalId,undefined);assert.equal(d.data().memberId,'a');}
  await nav(a,'overview','Фокус');await expectMoney(savings(a),28500);await expectMoney(savings(b),28500);await expectMoney(balance(),base-3500);
  assert.equal(await monthly().innerText(),monthBefore);
  phase='replay after reload';
  await reset(a);assert.deepEqual(await send(file),[2,0,2,0,0]);
  await nav(a,'overview','Фокус');await expectMoney(savings(a),28500);await expectMoney(balance(),base-3500);
  assert.equal(await monthly().innerText(),monthBefore);
  phase='registered savings statement and mixed statement blocked before any write';
  const snapshotAfterMain=await snapshot(rows),queueAfterMain=await snapshot(inbox);
  for(const n of savingsNumbers)assert.equal(await send(exportFile([['10:52:00',n,'5000.00','Пополнение']]),true),'IMPORT_BLOCKED');
  assert.equal(await send(exportFile([['10:52:00',account,'400.00','Списание'],['10:52:00',savingsNumbers[0],'400.00','Пополнение']]),true),'IMPORT_BLOCKED');
  assert.equal(await snapshot(rows),snapshotAfterMain);assert.equal(await snapshot(inbox),queueAfterMain);
  phase='mixed account statement and suffix collision: hold both sides for review';
  assert.deepEqual(await send(exportFile([['10:52:01',account,'222.00','Списание'],['10:52:01',other,'222.00','Пополнение']])),[2,0,0,2,0]);
  const deferred=(await inbox.get()).docs.filter(d=>!existingPending.has(d.id));
  assert.equal(deferred.length,2);
  for(const d of deferred){assert.equal(d.data().reason,'savings');assert.equal(d.data().row.savingsAccountScope,undefined);assert.equal((await rows.doc(d.id).get()).exists,false);}
  await expectMoney(savings(a),28500);await expectMoney(balance(),base-3500);assert.equal(await monthly().innerText(),monthBefore);
  console.log('PASS automatic savings deposit, withdrawal, replay and mixed-account refusal');
 }finally{
  await a.unroute(routeUrl,fixture);
  const added=(await rows.where('rawNote','==',raw).get()).docs.filter(d=>!existingIds.has(d.id));
  const pending=(await inbox.get()).docs.filter(d=>!existingPending.has(d.id));
  await Promise.all([...added,...pending].map(d=>d.ref.delete()));
  await userRef.update({alfaSavingsRule:oldRule===undefined?FieldValue.delete():oldRule,alfaBankAccounts:oldRegistry===undefined?FieldValue.delete():oldRegistry});
  await shared.update({initialBalance:before.initialBalance===undefined?FieldValue.delete():before.initialBalance,savingsAccountOpening:before.savingsAccountOpening===undefined?FieldValue.delete():before.savingsAccountOpening});
 }
});
await scenario('SET-goals create, edit without overwriting concurrent balance, delete',async()=>{
 phase='open savings goals';await nav(b,'overview','Фокус');await btn(b,'Настройки').click();
 const settings=b.locator('[data-terra-settings]');
 await btn(settings.getByRole('navigation',{name:'Разделы настроек'}),/^Накопительные цели/,false).click();
 const section=settings.getByRole('region',{name:'Накопительные цели'});
 const add=btn(section,'Добавить цель');await add.click();
 const create=b.getByRole('dialog',{name:'Новая цель',exact:true});
 const closeGoal=create.getByRole('button',{name:'Закрыть редактор цели'});
 assert.equal(await closeGoal.evaluate(el=>document.activeElement===el),true,'goal editor initial focus');
 await b.keyboard.press('Escape');await create.waitFor({state:'hidden'});
 assert.equal(await add.evaluate(el=>document.activeElement===el),true,'goal opener focus not restored');await add.click();
 // The goal editor uses a finite enter animation. Preserve the 44px
 // assertion and wait for the real final pose on both initial and re-open.
 const waitForGoalRest=async(dialog)=>{
  await dialog.waitFor({state:'visible'});
  await b.waitForFunction(()=>{
   const el=document.querySelector('[data-testid="terra-goal-dialog"]');
   if(!el)return false;
   const style=getComputedStyle(el);
   return Number(style.opacity)===1&&(style.transform==='none'||new DOMMatrix(style.transform).isIdentity);
  });
 };
 await waitForGoalRest(create);
 for(const control of await create.locator('button,input').all())assert.ok(meetsTouchTarget(await control.boundingBox()),'goal control below 44px');
 await mkdir('artifacts/terra-v2-pilot',{recursive:true});
 const assertGoalFooter=async(dialog,label,expected)=>{
  await waitForGoalRest(dialog);
  const geometry=await dialog.evaluate(el=>{
   const d=el.getBoundingClientRect(),footer=el.querySelector('footer'),f=footer.getBoundingClientRect(),body=el.querySelector('form > div');
   const inside=r=>r.left>=Math.max(0,d.left)-1&&r.top>=Math.max(0,d.top)-1&&r.right<=Math.min(innerWidth,d.right)+1&&r.bottom<=Math.min(innerHeight,d.bottom)+1;
   return {horizontalOverflow:el.scrollWidth-el.clientWidth,dialogOverflow:el.scrollHeight-el.clientHeight,bodyOverflow:body.scrollHeight-body.clientHeight,footerVisible:inside(f),buttons:[...footer.querySelectorAll('button')].map(button=>{
    const r=button.getBoundingClientRect();
    return {text:button.textContent,visible:inside(r),width:r.width,height:r.height,hit:button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
   })};
  });
  assert.ok(geometry.horizontalOverflow<=2&&geometry.dialogOverflow<=2&&geometry.bodyOverflow>0&&geometry.footerVisible&&geometry.buttons.length===expected&&geometry.buttons.every(button=>button.visible&&button.hit&&button.width>=44&&button.height>=44),'Goal footer clipped before scrolling '+label+' '+JSON.stringify(geometry));
 };
 for(const [width,height] of [[320,568],[568,320]]){
  await b.setViewportSize({width,height});
  await assertGoalFooter(create,width+'x'+height,2);
  await b.screenshot({path:'artifacts/terra-v2-pilot/goal-editor-'+width+'.png',animations:'disabled'});
 }
 await btn(create,'Создать цель').click();
 await create.getByRole('alert').getByText('Заполните название и целевую сумму').waitFor();
 await assertGoalFooter(create,'568x320 invalid',2);
 await b.screenshot({path:'artifacts/terra-v2-pilot/goal-editor-568-invalid.png',animations:'disabled'});
 await b.setViewportSize({width:1440,height:900});
 await create.getByRole('textbox',{name:'Название цели'}).fill('QA цель');
 await create.getByLabel('Целевая сумма').fill('1000.25');
 await create.getByLabel('Накоплено').fill('100.50');
 phase='save new goal';await btn(create,'Создать цель').click();await create.waitFor({state:'hidden'});
 const saved=await findOne('goals','title','QA цель');
 assert.equal(saved.data().memberId,'b');assert.equal(saved.data().currentAmount,100.5);
 phase='edit goal with concurrent balance update';const edit=btn(section,'Редактировать цель: QA цель');await edit.click();
 const dialog=b.getByRole('dialog',{name:'Редактировать цель',exact:true});
 await b.setViewportSize({width:568,height:320});
 await assertGoalFooter(dialog,'568x320 edit',3);
 await b.screenshot({path:'artifacts/terra-v2-pilot/goal-editor-568-edit.png',animations:'disabled'});
 await b.setViewportSize({width:1440,height:900});
 await dialog.getByRole('textbox',{name:'Название цели'}).fill('QA цель новая');
 await saved.ref.update({currentAmount:125.75});
 await btn(dialog,'Обновить цель').click();await dialog.waitFor({state:'hidden'});
 const updated=await currentDoc(saved.ref,s=>s.data()?.title==='QA цель новая','goal rename');
 assert.equal(updated.data().currentAmount,125.75,'Concurrent balance overwritten');
 assert.equal(updated.data().memberId,'b');
 phase='delete unlinked goal';await btn(section,'Редактировать цель: QA цель новая').click();
 b.once('dialog',d=>d.accept());await btn(dialog,'Удалить цель').click();
 await currentDoc(saved.ref,s=>!s.exists,'goal deleted');
 await dialog.waitFor({state:'hidden'});await btn(settings,'Закрыть настройки').click();
});
await scenario('SET-duplicates nested review focus, cancel and return',async()=>{
 for(const page of [a,b]){
  phase='duplicate review '+page.viewportSize().width;
  await nav(page,'overview','Фокус');
  await btn(page,'Настройки').click();
  const settings=page.locator('[data-terra-settings]');
  await btn(settings.getByRole('navigation',{name:'Разделы настроек'}),/^Управление данными/,false).click();
  const trigger=btn(settings,'Найти дубли');
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:'Проверка возможных дублей',exact:true});
  await dialog.waitFor({state:'visible'});
  assert.equal(await settings.count(),1,'Parent settings must stay mounted');
  const close=dialog.getByRole('button',{name:'Закрыть проверку дублей'});
  assert.equal(await close.evaluate(el=>document.activeElement===el),true,'duplicate review initial focus missing');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  assert.equal(await trigger.evaluate(el=>document.activeElement===el),true,'duplicate review opener focus not restored');
  await btn(settings,'Закрыть настройки').click();await settings.waitFor({state:'hidden'});
 }
});
await scenario('ACCOUNT actual login and password changes preserve family identity',async()=>{
 phase='capture unchanged records';
 const beforeA=(await family.collection('members').doc('a').get()).data();
 const beforeB=(await family.collection('members').doc('b').get()).data();
 const beforeLedger=JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 await nav(b,'overview','Фокус');
 await btn(b,'Настройки').click();
 const settings=b.getByRole('dialog',{name:'Настройки',exact:true});
 await btn(settings.getByRole('navigation',{name:'Разделы настроек'}),/^Мой профиль/,false).click();
 await btn(settings,/^Логин \/ email/,false).click();
 const loginForm=b.getByRole('dialog',{name:'Логин / email',exact:true});
 const login=loginForm.locator('#settings-account-login');
 assert.equal(await login.inputValue(),users[1].email);
 await login.fill('QA B');
 assert.equal(await btn(loginForm,'Сохранить логин').isDisabled(),true);
 const newEmail='changed-'+id+'@example.test';
 await login.fill(newEmail);
 phase='change login on Auth emulator';await btn(loginForm,'Сохранить логин').click();
 await currentDoc(family.collection('members').doc('b'),snap=>snap.data()?.email===newEmail,'own member email confirmed');
 assert.equal((await auth.getUser(users[1].uid)).email,newEmail);
 assert.deepEqual((await family.collection('members').doc('b').get()).data(),{...beforeB,email:newEmail});
 assert.deepEqual((await family.collection('members').doc('a').get()).data(),beforeA);
 assert.equal((await auth.getUser(users[1].uid)).displayName,users[1].displayName);
 phase='validate password mismatch';
 const nextPassword='emulator-new-password-'+id;
 await btn(loginForm,'Закрыть форму').click();await loginForm.waitFor({state:'hidden'});
 await btn(settings,/^Изменить пароль/,false).click();const passForm=b.getByRole('dialog',{name:'Изменить пароль',exact:true});
 const current=passForm.locator('#settings-password-current'),newPass=passForm.locator('#settings-password-new'),confirm=passForm.locator('#settings-password-confirm');
 await current.fill(password);await newPass.fill(nextPassword);await confirm.fill('mismatch');
 assert.equal(await btn(passForm,'Обновить пароль').isDisabled(),true);
 await confirm.fill(nextPassword);
 phase='save password on Auth emulator';await btn(passForm,'Обновить пароль').click();
 await b.waitForFunction(()=>document.querySelector('#settings-password-new')?.value==='',null,{timeout:20000});
 const signIn=async(email,pass)=>fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:pass,returnSecureToken:true})});
 const verified=await signIn(newEmail,nextPassword);assert.equal(verified.ok,true,'new login and password rejected');
 assert.equal((await verified.json()).localId,users[1].uid);
 assert.equal((await signIn(newEmail,password)).ok,false,'old password still accepted');
 assert.equal((await signIn(users[0].email,password)).ok,true,'other account affected');
 assert.equal((await db.collection('users').doc(users[1].uid).get()).data().familyId,fid);
 assert.equal(JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()])),beforeLedger);
 await btn(passForm,'Закрыть форму').click();await passForm.waitFor({state:'hidden'});
 await btn(settings,'Закрыть настройки').click();
});
if(savingsSettingsOnly&&scenarioCount!==1)throw new Error('Expected exactly one focused savings settings scenario');
if(startupOnly&&scenarioCount!==2)throw new Error('Expected exactly two startup scenarios');
const moduleReport={failures,scenarios:scenarioCount,passed:scenarioCount-failures.length};
console.log('FULL APPLICATION SUMMARY '+JSON.stringify(moduleReport));
await mkdir('artifacts/terra-v2-pilot',{recursive:true});
await writeFile('artifacts/terra-v2-pilot/modules-results.json',JSON.stringify(moduleReport,null,2)+'\n');
if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,'## Modules: '+moduleReport.passed+' PASS / '+failures.length+' FAIL\n'+failures.map(f=>'- '+f.name+' ('+f.phase+'): '+f.error.replace(/\s+/g,' ').slice(0,1200)).join('\n')+'\n');
if(failures.length)process.exitCode=1;
}

}catch(error){
 console.error('FAIL FULL setup',error);process.exitCode=1;
}finally{
 await browser?.close();server?.kill();await deleteApp(admin);
}
