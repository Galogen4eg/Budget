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
const admin=initializeApp({projectId:'demo-budget'},'warm-stage5-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4246';
const id=randomUUID(),fid='warm-stage5-'+id,password='emulator-only-password';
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
await shared.set({currency:'₽',familyName:'Warm isolated QA',initialBalance:1000.10,targetMonthlyBudget:20,mandatoryExpenses:[{id:'p-rent',name:'QA rent',amount:20,day:31,keywords:['QA rent']}],enableSmartReserve:false,manualReservedAmount:100.17,savingsRate:0});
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
await mkdir('artifacts/warm-stage5-emulator',{recursive:true});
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
 
 await page.screenshot({path:'artifacts/warm-stage5-emulator/'+name+'.png',animations:'allow'});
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

const status=p=>p.getByTestId('warm-island-status'),undo=p=>p.getByTestId('warm-island-undo');
async function saveNew(p,title,value){const form=await openNew(p,title,value);await form.getByRole('button',{name:'Добавить операцию',exact:true}).click();await form.waitFor({state:'hidden',timeout:25000});await status(p).waitFor({state:'visible'});assert.match(await status(p).innerText(),/Операция сохранена/);return (await rows.where('note','==',title).get()).docs[0];}
try{
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage5-emulator'],{stdio:'inherit',timeout:240000});assert.equal(build.status,0);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage5-emulator','--host','127.0.0.1','--port','4246','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');const before=await docs();
 const firstForm=await openNew(a,'QA-undo-simple','0.01'),held=await holdWrite(a,'QA-undo-simple');
 try{await firstForm.getByRole('button',{name:'Добавить операцию',exact:true}).click();await held.wait();assert.equal(await firstForm.getAttribute('aria-busy'),'true');assert.equal(await status(a).getAttribute('data-kind'),'pending');assert.equal(await undo(a).count(),0);assert.deepEqual(await docs(),before);await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');await shot(a,'pending-save');record('actual delayed Firestore commit shows pending, no Undo or premature success',{});}finally{await held.release();}
 await firstForm.waitFor({state:'hidden',timeout:25000});await status(a).getByText('Операция сохранена',{exact:true}).waitFor({state:'visible'});let saved=(await rows.where('note','==','QA-undo-simple').get()).docs[0];assert.ok(saved);await waitExact(a,'985,81 ₽');await waitExact(b,'985,81 ₽');await a.setViewportSize({width:320,height:700});await status(a).waitFor({state:'visible'});await undo(a).hover();const statusGeometry=await a.evaluate(()=>{const main=document.querySelector('[data-terra-shell]>main').getBoundingClientRect(),island=document.querySelector('[data-warm-island]').getBoundingClientRect(),s=document.querySelector('[data-testid=warm-island-status]');return {mainBottom:main.bottom,islandTop:island.top,overflow:s.scrollWidth-s.clientWidth};});assert.ok(statusGeometry.mainBottom<=statusGeometry.islandTop+1&&statusGeometry.overflow<=1,JSON.stringify(statusGeometry));await undo(a).focus();await pause(5400);assert.ok(await undo(a).isEnabled());await shot(a,'pause-undo');await undo(a).evaluate(el=>{el.click();el.click();});await status(a).getByText('Запись отменена',{exact:true}).waitFor({state:'visible'});await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');assert.deepEqual(await docs(),before);await shot(a,'undo-confirmed');record('confirmed exact one-kopeck compensation, hover/focus pause, double click, two users',{balance:'985,82 ₽',rows:5});
 await a.setViewportSize({width:390,height:844});await a.reload({waitUntil:'domcontentloaded'});await root(a).waitFor({state:'visible'});await waitExact(a,'985,82 ₽');assert.equal(await undo(a).count(),0);record('reload keeps exact confirmed balance and no persisted Undo token',{});
 saved=await saveNew(a,'QA-undo-stale','0.01');await undo(a).hover();await saved.ref.update({note:'QA-undo-remote-edit'});await undo(a).click();await status(a).getByText('Запись изменилась. Отмена недоступна',{exact:true}).waitFor({state:'visible'});assert.equal((await saved.ref.get()).data().note,'QA-undo-remote-edit');assert.equal(await undo(a).count(),0);record('concurrent remote edit preserved by atomic compare',{row:saved.id});
 saved=await saveNew(a,'QA-undo-denied','0.01');await undo(a).hover();const deny=originalRules.replace("&& (kind != 'transactions' || savingsScope(resource.data) != 'personal' || owns(fid,resource.data));","&& (kind != 'transactions' || (resource.data.get('note','') != 'QA-undo-denied' && (savingsScope(resource.data) != 'personal' || owns(fid,resource.data))));");assert.notEqual(deny,originalRules);await setRules(deny);modifiedRules=true;await undo(a).click();await status(a).getByText('Отмена отклонена',{exact:true}).waitFor({state:'visible',timeout:20000});assert.ok((await saved.ref.get()).exists);await shot(a,'undo-denied');await setRules(originalRules);modifiedRules=false;await undo(a).click();await status(a).getByText('Запись отменена',{exact:true}).waitFor({state:'visible',timeout:20000});assert.equal((await saved.ref.get()).exists,false);record('actual delete denial retains row; explicit retry within original window succeeds',{});
 saved=await saveNew(a,'QA-undo-expiry','0.01');await a.mouse.move(0,0);await a.locator('[data-warm-route="overview"]').focus();await status(a).waitFor({state:'hidden',timeout:8000});assert.ok((await saved.ref.get()).exists);assert.equal(await undo(a).count(),0);record('expiry leaves actual row intact',{});
 saved=await saveNew(a,'QA-undo-scope','0.02');await undo(a).hover();const island=a.locator('[data-warm-island]');assert.ok(!(await island.evaluate(e=>e.outerHTML)).includes(saved.id));assert.ok(!(await island.innerText()).includes('QA-undo-scope'));await visible(root(a).getByRole('button',{name:'Скрыть суммы',exact:true})).click();assert.ok(!(await island.innerText()).includes('0,02'));await visible(root(a).getByRole('button',{name:'Личный',exact:true})).click();assert.equal(await undo(a).count(),0);assert.ok((await saved.ref.get()).exists);await visible(root(a).getByRole('button',{name:'Семейный',exact:true})).click();await visible(root(a).getByRole('button',{name:'Показать суммы',exact:true})).click();assert.equal(await undo(a).count(),0);record('scope switch invalidates token and privacy pill contains no transaction data',{});
 saved=await saveNew(a,'QA rent','0.01');assert.equal(saved.data().linkedExpenseId,'p-rent');assert.equal(await undo(a).count(),0);record('actual linked mandatory operation never offers Undo',{});
 // The new Island Smart route uses existing UI and the conservative no-key local parser. No actual provider API allowed by page routing.
 const countBefore=(await rows.get()).size;await a.getByTestId('warm-island-add').click();await a.getByTestId('warm-island-smart').click();const ai=a.getByTestId('terra-ai-dialog');await ai.waitFor({state:'visible'});const legacy=ai.getByRole('button',{name:'Использовать прежний режим'});await legacy.waitFor({state:'visible',timeout:20000});await legacy.click();const input=ai.locator('textarea').first(),send=ai.getByRole('button',{name:'Отправить сообщение'});
 await input.fill('расход 0,01 на кофе');await send.click();let confirm=a.getByRole('alertdialog',{name:'Добавить операцию?'});await confirm.waitFor({state:'visible'});assert.match(await confirm.getByTestId('terra-ai-proposal-details').innerText(),/0,01/);assert.equal((await rows.get()).size,countBefore);await shot(a,'smart-proposal');await confirm.getByRole('button',{name:'Отмена',exact:true}).click();await confirm.waitFor({state:'hidden'});assert.equal((await rows.get()).size,countBefore);
 await input.fill('расход 0,01 на кофе');await send.click();await confirm.waitFor({state:'visible'});await confirm.getByRole('button',{name:'Сохранить',exact:true}).click();await confirm.waitFor({state:'hidden',timeout:20000});assert.equal((await rows.get()).size,countBefore+1);record('actual local Smart precise proposal requires separate confirmation; cancel zero writes, confirm once',{});
 results.status='PASS';
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);throw error;}
finally{if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);await writeFile('artifacts/warm-stage5-emulator/result.json',JSON.stringify(results,null,2));}
