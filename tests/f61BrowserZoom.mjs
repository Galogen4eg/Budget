import {meetsTouchTarget} from './touchTargetGeometry.mjs';
import {runTerraV2Pilot} from './terraV2PilotBrowser.mjs';
import {runOverviewPersonalization} from './overviewPersonalizationBrowser.mjs';
import {runBudgetPersonalization} from './budgetPersonalizationBrowser.mjs';
import {runVisualDataProfiles} from './visualDataProfilesBrowser.mjs';
import {makeFamilyFixtures,fixtureSettings,fixtureCategories} from './fixtures/realisticFamily.mjs';
import {runNavigationAudit} from './navigationAudit.mjs';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as XLSX from 'xlsx';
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
// Keep empty-state CRUD isolated. A separate populated run tests realistic history and layout.
const populated=process.argv.includes('--populated');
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
 assert.equal(fixtures.transactions.filter(r=>r.date.startsWith(date.slice(0,7))).length,500,'dense current month');
 for(const [kind,records] of Object.entries(fixtures)){
  const snapshot=await family.collection(kind).get();
  assert.equal(snapshot.size,records.length+(kind==='transactions'?1:0),'fixture count '+kind);
 }
 console.log('PASS populated family fixture '+JSON.stringify(Object.fromEntries(Object.entries(fixtures).map(([k,v])=>[k,v.length]))));
}

let server,browser,profileDir,worker;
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
 const page=await browser.newPage();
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
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-crud-test'],{stdio:'inherit',timeout:240000});
 if(build.error||build.status!==0)throw new Error('Isolated CRUD production bundle build failed');
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-crud-test','--host','127.0.0.1','--port','4174','--strictPort'],{stdio:'inherit'});
 await waitServer();
 // Use a disposable extension to set genuine browser tab zoom, not CSS zoom or pinch.
 profileDir=await mkdtemp(join(tmpdir(),'budget-f61-'));
 const extension=join(profileDir,'extension');
 await mkdir(extension);
 await writeFile(join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'Budget QA zoom',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
 await writeFile(join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 browser=await chromium.launchPersistentContext(join(profileDir,'profile'),{channel:'chromium',headless:false,viewport:null,ignoreDefaultArgs:['--disable-extensions'],args:['--no-sandbox','--disable-extensions-except='+extension,'--load-extension='+extension,'--window-size=1440,900']});
 worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker',{timeout:15000});


 const page=await openUser(users[1],{width:1440,height:900});
 const out='artifacts/f61-browser-zoom';
 await mkdir(out,{recursive:true});
 const profiles=[[1280,800],[1920,1080]];
 const cdp=await browser.newCDPSession(page);
 const {windowId}=await cdp.send('Browser.getWindowForTarget');
 // A Playwright screenshot at real tab zoom can crop the device-pixel viewport
 // to its CSS dimensions. Capture the complete native viewport instead.
 const nativeCapture=async(label)=>{
  const v=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));
  const attempts=[];
  for(const fromSurface of [true,false]){
   try{
    const shot=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface,captureBeyondViewport:false});
    const bytes=Buffer.from(shot.data,'base64');
    const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
    attempts.push({fromSurface,width,height});
    if(Math.abs(width-v.width*v.dpr)<=2&&Math.abs(height-v.height*v.dpr)<=2){
     await writeFile(out+'/'+label+'.png',bytes);
     console.log('F61 NATIVE SCREENSHOT '+label+' '+JSON.stringify({viewport:v,width,height,fromSurface}));
     return;
    }
   }catch(error){attempts.push({fromSurface,error:String(error)});}
  }
  throw Error('Native screenshot does not cover the full device viewport '+JSON.stringify({v,attempts}));
 };

 const setZoom=async(value)=>{
  await page.bringToFront();
  const actual=await worker.evaluate(async({origin,value})=>{
   const tabs=await chrome.tabs.query({});
   const tab=tabs.find(t=>t.active&&t.url?.startsWith(origin));
   if(!tab)throw Error('Missing active isolated QA tab');
   await chrome.tabs.setZoom(tab.id,value);
   return chrome.tabs.getZoom(tab.id);
  },{origin,value});
  assert.equal(actual,value,'actual Chrome tab zoom');
 };
 const zoomProfile=async(width,height)=>{
  await setZoom(1);
  await cdp.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});
  await cdp.send('Browser.setWindowBounds',{windowId,bounds:{width,height,left:0,top:0}});
  await page.waitForFunction(width=>Math.abs(outerWidth-width)<=20,width,{timeout:5000});
  const base=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));
  await setZoom(2);
  await page.waitForFunction(base=>Math.abs(innerWidth*2-base.width)<=4&&Math.abs(devicePixelRatio/base.dpr-2)<.01,base,{timeout:5000});
  const zoomed=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));
  console.log('F61 ZOOM',JSON.stringify({window:[width,height],base,zoomed,zoom:2}));
  assert.ok(zoomed.height>250,'insufficient actual browser content height');
 };

 const failures=[];
 let passed=0;
 const settings=page.locator('[data-terra-settings]');
 const btn=(p,name,exact=true)=>visible(p.getByRole('button',{name,exact}));
 const themeRef=family.collection('members').doc(users[1].uid).collection('config').doc('settings');
 const goalTitle='QA длинное название цели для проверки переноса и сохранения полной суммы';
 await family.collection('goals').doc('f49-goal').set({id:'f49-goal',title:goalTitle,targetAmount:1234567.89,currentAmount:12345.67,memberId:'b',color:'#A2845E',icon:'Home'});
 const ledger=async()=>JSON.stringify((await rows.get()).docs.map(d=>[d.id,d.data()]));
 const navSettings=async section=>{
  await btn(page.locator('nav'),'Обзор').click();
  await btn(page,await page.evaluate(()=>innerWidth<768)?'Настройки и профиль':'Настройки').click();
  await btn(settings.getByRole('navigation',{name:'Разделы настроек'}),section,false).click();
 };
 const closeSettings=async()=>{await btn(settings,'Закрыть настройки').click();await settings.waitFor({state:'hidden'});};
 const capture=async(dialog,label)=>{
  await dialog.waitFor({state:'visible'});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role=dialog]')).filter(e=>e.getClientRects().length).every(e=>Number(getComputedStyle(e).opacity)===1));
  const box=await dialog.boundingBox();
  const geometry=await dialog.evaluate(e=>({width:e.clientWidth,scrollWidth:e.scrollWidth,height:e.clientHeight,scrollHeight:e.scrollHeight}));
  console.log('F61 GEOMETRY',label,JSON.stringify({box,geometry}));
  await nativeCapture(label);
  assert.ok(geometry.scrollWidth<=geometry.width+2,'Dialog horizontal overflow '+label);
  const viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
  assert.ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=viewport.width+1&&box.y+box.height<=viewport.height+1,'Dialog outside viewport '+label);
  if(label.includes('-goal-')){
   const footer=await dialog.evaluate(el=>{
    const d=el.getBoundingClientRect();
    const inside=r=>r.left>=Math.max(0,d.left)-1&&r.top>=Math.max(0,d.top)-1&&r.right<=Math.min(innerWidth,d.right)+1&&r.bottom<=Math.min(innerHeight,d.bottom)+1;
    const footer=el.querySelector('footer');
    return {visible:inside(footer.getBoundingClientRect()),buttons:[...footer.querySelectorAll('button')].map(button=>{
     const r=button.getBoundingClientRect();
     return {text:button.textContent,visible:inside(r),width:r.width,height:r.height,hit:button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
    })};
   });
   assert.ok(footer.visible&&footer.buttons.length>=2&&footer.buttons.every(b=>b.visible&&b.hit&&meetsTouchTarget(b)),'Goal footer not visible before scrolling '+label+' '+JSON.stringify(footer));
  }
 };
 const target=async(control,label)=>{
  await control.scrollIntoViewIfNeeded();
  const box=await control.boundingBox();
  assert.ok(meetsTouchTarget(box),'Target below 44px '+label+' '+JSON.stringify(box));
  await control.click({trial:true,timeout:3000});
 };
 const run=async(label,fn)=>{
  try{await fn();passed++;console.log('PASS F61',label);}
  catch(e){failures.push({label,error:String(e)});console.error('FAIL F61',label,String(e));await page.screenshot({path:out+'/'+label+'-failure.png'}).catch(()=>{});await page.reload({waitUntil:'domcontentloaded'});await btn(page.locator('nav'),'Обзор').waitFor({state:'visible',timeout:60000});}
 };
 const eachProfile=async(fn)=>{
  for(const theme of ['light','dark']){
   await themeRef.set({theme},{merge:true});
   await page.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme);
   for(const [width,height] of profiles){
    await zoomProfile(width,height);
    await fn(theme+'-'+width+'x'+height+'-zoom200');
   }
  }
 };
 await eachProfile(label=>run(label+'-goals',async()=>{
  await navSettings(/^Параметры бюджета/);
  const section=settings.getByRole('region',{name:'Накопительные цели'});
  const add=btn(section,'Добавить цель');await add.click();
  const create=page.getByRole('dialog',{name:'Новая цель',exact:true});
  await capture(create,label+'-goal-create');
  await target(btn(create,'Создать цель'),label+'-create');
  await btn(create,'Создать цель').click();
  await create.getByRole('alert').getByText('Заполните название и целевую сумму').waitFor();
  await capture(create,label+'-goal-invalid');
  await btn(create,'Отмена').click();await create.waitFor({state:'hidden'});
  const edit=btn(section,'Редактировать цель: '+goalTitle);await edit.click();
  const dialog=page.getByRole('dialog',{name:'Редактировать цель',exact:true});
  assert.equal(await dialog.getByRole('textbox',{name:'Название цели'}).inputValue(),goalTitle);
  assert.equal(await dialog.getByLabel('Целевая сумма').inputValue(),'1234567.89');
  await capture(dialog,label+'-goal-edit');
  for(const name of ['Удалить цель','Отмена','Обновить цель'])await target(btn(dialog,name),label+'-'+name);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  assert.equal(await edit.evaluate(el=>document.activeElement===el),true);
  await closeSettings();
 }));
 await eachProfile(label=>run(label+'-duplicates-empty',async()=>{
  await navSettings(/^История операций/);
  await btn(settings,'Найти дубли').click();
  const dialog=page.getByRole('dialog',{name:'Проверка возможных дублей',exact:true});
  await dialog.getByText('Похожих операций не найдено',{exact:true}).waitFor();
  await capture(dialog,label+'-duplicates-empty');
  await target(btn(dialog,'Закрыть проверку дублей'),label+'-close');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await closeSettings();
 }));
 const note='QA длинное описание похожей банковской операции для сверки';
 for(const key of ['f49-pair-1','f49-pair-2'])await rows.doc(key).set({...original,id:key,memberId:'b',userId:users[1].uid,amount:1234567.89,note,rawNote:note,payee:note});
 const before=await ledger();
 await eachProfile(label=>run(label+'-duplicates-populated',async()=>{
  await navSettings(/^История операций/);
  const trigger=btn(settings,'Найти дубли');await trigger.click();
  const dialog=page.getByRole('dialog',{name:'Проверка возможных дублей',exact:true});
  await dialog.getByText('Найдено групп: 1',{exact:true}).waitFor();
  const candidate=dialog.getByRole('button',{name:/^Выбрать для удаления:/});
  assert.equal(await candidate.count(),1);
  assert.equal(await candidate.getAttribute('aria-pressed'),'false');
  assert.equal(await btn(dialog,'Удалить выбранные (0)').isDisabled(),true);
  await capture(dialog,label+'-duplicates-populated');
  await target(candidate,label+'-candidate');await candidate.click();
  await capture(dialog,label+'-duplicates-selected');
  await target(btn(dialog,'Удалить выбранные (1)'),label+'-delete');
  await btn(dialog,'Удалить выбранные (1)').click();
  await dialog.getByRole('button',{name:'Подтвердить удаление (1)',exact:true}).waitFor();
  await capture(dialog,label+'-duplicates-confirm');
  await target(btn(dialog,'Отмена удаления'),label+'-cancel-delete');await btn(dialog,'Отмена удаления').click();
  await btn(dialog,'Снять выбор (1)').click();assert.equal(await candidate.getAttribute('aria-pressed'),'false');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  assert.equal(await trigger.evaluate(el=>document.activeElement===el),true);
  await closeSettings();
  assert.equal(await ledger(),before,'Visual review must not delete or change transactions');
 }));
 console.log('F61 SUMMARY',JSON.stringify({passed,expected:profiles.length*2*3,failures}));
 if(failures.length)process.exitCode=1;
}catch(error){console.error('FAIL F61 setup',error);process.exitCode=1;}
finally{await browser?.close();server?.kill();await deleteApp(admin);if(profileDir)await rm(profileDir,{recursive:true,force:true});}
