import {openIslandManual} from './islandNavigation.mjs';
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
const admin=initializeApp({projectId:'demo-budget'},'warm-stage4-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4236';
const id=randomUUID(),fid='warm-stage4-'+id,password='emulator-only-password';
const users=await Promise.all(['a','b'].map(label=>auth.createUser({email:label+'-'+id+'@example.test',password,emailVerified:true,displayName:'QA '+label})));
const family=db.collection('families').doc(fid),rows=family.collection('transactions'),shared=family.collection('config').doc('settings');
const personal=users.map(u=>family.collection('members').doc(u.uid).collection('config').doc('settings'));
const date=new Date().toISOString();
await family.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'Warm isolated QA',budgetPolicy:'family'});
for(const [i,u] of users.entries()){
 await db.collection('users').doc(u.uid).set({familyId:fid,email:u.email});
 await family.collection('members').doc(i?'b':'a').set({id:i?'b':'a',userId:u.uid,name:i?'QA B':'QA A',color:'#4A7C59',isAdmin:!i});
 await personal[i].set({defaultBudgetMode:'family',startTab:'overview',theme:'light',personalMonthlyBudget:100+i});
}
await shared.set({currency:'₽',familyName:'Warm isolated QA',initialBalance:1000.10,targetMonthlyBudget:20,enableSmartReserve:false,manualReservedAmount:100.17,savingsRate:0});
for(const [category,label,type] of [['food','Продукты','expense'],['salary','Зарплата','income']])await family.collection('categories').doc(category).set({id:category,label,color:'#4A7C59',icon:'tag',transactionType:type});
for(const [rowId,amount,type,category,transfer] of [['income',100.20,'income','salary',false],['expense',10.11,'expense','food',false],['small',.20,'expense','food',false],['transfer-out',5.01,'expense','food',true],['transfer-in',1.01,'income','salary',true]]){
 await rows.doc(rowId).set({id:rowId,amount,type,category,memberId:'a',userId:users[0].uid,date,note:'QA исходная '+rowId,...(transfer?{savingsAccountScope:'shared'}:{})});
}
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
await mkdir('artifacts/warm-stage4-emulator',{recursive:true});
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
 
 await page.screenshot({path:'artifacts/warm-stage4-emulator/'+name+'.png',animations:'allow'});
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
 page.on('pageerror',error=>console.error('QA browser error',error.message));
 await page.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   const allowed=(u.origin===origin&&!u.pathname.startsWith('/api/'))||['http://127.0.0.1:8080','http://127.0.0.1:9099'].includes(u.origin)||(req.method()==='GET'&&['https://fonts.googleapis.com','https://fonts.gstatic.com'].includes(u.origin));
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

async function openNew(page,title,amountValue){
 await openIslandManual(page);
 const form=page.getByRole('dialog',{name:'Новая операция'});await form.waitFor({state:'visible'});await form.locator('[aria-label="Сумма операции"]').fill(amountValue);await form.getByRole('textbox',{name:'Название в истории'}).fill(title);return form;
}
try{
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage4-emulator'],{stdio:'inherit',timeout:240000});assert.equal(build.status,0);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage4-emulator','--host','127.0.0.1','--port','4236','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});
 await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');const before=await docs(),baseShared=(await shared.get()).data(),basePersonal=await Promise.all(personal.map(ref=>ref.get().then(d=>d.data())));record('verified actual initial confirmed balances',{balance:'985,82 ₽',rows:Object.keys(before).length});
 let form=await openNew(a,'QA-island-cancel','12.34');await form.getByRole('button',{name:'Закрыть модальное окно'}).click();await form.getByRole('button',{name:'Отменить ввод'}).click();await form.waitFor({state:'hidden'});assert.deepEqual(await docs(),before);record('dirty island cancel zero writes',{rows:5});
 // Actual Firestore rules rejection; restored in finally.
 const deny=originalRules.replace("&& (kind != 'transactions' || validInternalTransfer(fid,request.resource.data));","&& (kind != 'transactions' || (request.resource.data.get('note','') != 'QA-island-denied' && validInternalTransfer(fid,request.resource.data)));");assert.notEqual(deny,originalRules);await setRules(deny);modifiedRules=true;
 form=await openNew(a,'QA-island-denied','0.01');await form.getByRole('button',{name:'Добавить операцию',exact:true}).click();await form.getByRole('alert').waitFor({state:'visible',timeout:25000});assert.equal(await form.getAttribute('aria-busy'),'false');assert.equal(await form.locator('[aria-label="Сумма операции"]').inputValue(),'0.01');assert.deepEqual(await docs(),before);await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');await shot(a,'denied');record('actual denied operation stays editor and writes nothing',{rows:5,amountPreserved:true});
 await setRules(originalRules);modifiedRules=false;await form.getByRole('textbox',{name:'Название в истории'}).fill('QA-island-confirmed');await form.getByRole('button',{name:'Добавить операцию',exact:true}).evaluate(button=>{button.click();button.click();});await form.waitFor({state:'hidden',timeout:25000});await waitExact(a,'985,81 ₽');await waitExact(b,'985,81 ₽');const query=await rows.where('note','==','QA-island-confirmed').get();assert.equal(query.size,1);const saved=query.docs[0].data();assert.equal(saved.amount,.01);assert.equal(saved.memberId,'a');assert.equal(saved.type,'expense');assert.equal(saved.category,'food');assert.equal(Object.keys(await docs()).length,6);assert.deepEqual((await shared.get()).data(),baseShared);assert.deepEqual(await Promise.all(personal.map(ref=>ref.get().then(d=>d.data()))),basePersonal);await a.reload({waitUntil:'domcontentloaded'});await root(a).waitFor({state:'visible'});await waitExact(a,'985,81 ₽');await shot(a,'confirmed');await shot(b,'second-user');record('actual confirmed retry and double click idempotence; second user and reload exact',{balance:'985,81 ₽',saved:saved.amount,rows:6});
 // Actual owner-specific preference hydration, direct admin only on synthetic emulator fixture.
 await personal[1].set({startTab:'plans',enabledTabs:['plans','services']},{merge:true});await b.reload({waitUntil:'domcontentloaded'});await b.locator('[data-tab-panel="plans"]').waitFor({state:'visible',timeout:60000});assert.equal(await b.locator('[data-warm-island]').getAttribute('data-current-route'),'plans');assert.equal(await b.locator('[data-warm-island]').getAttribute('data-enabled-routes'),'overview,plans,services');
 await personal[1].set({startTab:'chat',enabledTabs:['plans']},{merge:true});await b.reload({waitUntil:'domcontentloaded'});await root(b).waitFor({state:'visible',timeout:60000});assert.equal(await b.locator('[data-warm-island]').getAttribute('data-current-route'),'overview');assert.equal(await b.locator('[data-warm-island]').getAttribute('data-enabled-routes'),'overview,plans');await waitExact(b,'985,81 ₽');assert.equal((await rows.get()).size,6);record('actual authenticated start preference and hidden-start fallback',{start:'plans',fallback:'overview',rows:6});results.status='PASS';
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);throw error;}
finally{if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);await writeFile('artifacts/warm-stage4-emulator/result.json',JSON.stringify(results,null,2));}
