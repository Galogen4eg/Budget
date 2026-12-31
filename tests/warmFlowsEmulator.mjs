import {clickIslandRoute} from './islandNavigation.mjs';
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
const admin=initializeApp({projectId:'demo-budget'},'warm-stage7-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4266';
const id=randomUUID(),fid='warm-stage7-'+id,password='emulator-only-password';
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
await mkdir('artifacts/warm-stage7-emulator',{recursive:true});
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

 await page.screenshot({path:'artifacts/warm-stage7-emulator/'+name+'.png',animations:'allow'});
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



const budget=p=>p.locator('[data-warm-budget="true"]');
const payment=p=>visible(budget(p).locator('[data-budget-payment-row="p-rent"]'));
const flow=p=>p.getByTestId('transaction-drilldown');
async function openBudget(p){await clickIslandRoute(p,'Бюджет');await budget(p).waitFor({state:'visible'});await payment(p).waitFor({state:'visible'});}
async function openFlow(p){await p.locator('[data-solis-hub-button="overview"]').click();await p.locator('[data-solis-hub-button=finance]').click();await p.locator('[data-solis-section-button=analytics]').click();await p.getByRole('button',{name:'Расширенная аналитика',exact:true}).click();await flow(p).waitFor();}
try{
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage7-emulator'],{stdio:'inherit',timeout:240000});assert.equal(build.status,0);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage7-emulator','--host','127.0.0.1','--port','4266','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});const before=await docs();
 await openBudget(a);await openBudget(b);await payment(a).getByText('Частичная оплата',{exact:true}).waitFor();assert.match(await payment(a).innerText(),/15,50/);assert.match(await payment(b).innerText(),/15,50/);await shot(a,'partial-mobile');await shot(b,'partial-desktop');
 const key=new Date().toISOString().slice(0,7);
 const mark=payment(a).getByRole('button',{name:'Отметить платёж оплаченным вручную'});
 const deny=originalRules.replace("&& !request.resource.data.diff(resource.data).affectedKeys().hasAny(personalKeys())","&& !request.resource.data.diff(resource.data).affectedKeys().hasAny(personalKeys()) && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['manualPaidExpenses'])");assert.notEqual(deny,originalRules);await setRules(deny);modifiedRules=true;
 await mark.click();await a.waitForTimeout(1000);assert.ok(!((await shared.get()).data().manualPaidExpenses?.[key]??[]).includes('p-rent'));await payment(a).getByText('Частичная оплата',{exact:true}).waitFor();await shot(a,'partial-denied');await setRules(originalRules);modifiedRules=false;
 await mark.click();await payment(a).getByText('Отмечено вручную',{exact:true}).waitFor();await payment(b).getByText('Отмечено вручную',{exact:true}).waitFor();assert.ok((await shared.get()).data().manualPaidExpenses[key].includes('p-rent'));assert.deepEqual(await docs(),before);await shot(a,'marked-confirmed');
 await payment(a).getByRole('button',{name:'Снять ручную отметку оплаты'}).click();await payment(a).getByText('Частичная оплата',{exact:true}).waitFor();await payment(b).getByText('Частичная оплата',{exact:true}).waitFor();assert.ok(!(await shared.get()).data().manualPaidExpenses[key].includes('p-rent'));assert.deepEqual(await docs(),before);record('actual partial amount 15.50 remains, both users manual mark/unmark ack; no ledger writes',{});
 const planning=visible(budget(a).getByTestId('budget-planning'));await planning.getByRole('button',{name:'+ Лимит',exact:true}).click();await planning.getByLabel('Категория',{exact:true}).selectOption('food');await planning.getByLabel('Лимит в месяц, ₽ (пустое поле — удалить)',{exact:true}).fill('30,25');await planning.getByRole('button',{name:'Сохранить лимит',exact:true}).click();await planning.getByRole('button',{name:'+ Лимит',exact:true}).waitFor();for(let i=0;i<60&&(await shared.get()).data().categoryBudgets?.food!==30.25;i++)await pause(100);assert.equal((await shared.get()).data().categoryBudgets?.food,30.25);await visible(budget(b).getByTestId('budget-planning')).getByText(/30,25/).first().waitFor();assert.match(await visible(budget(b).getByTestId('budget-planning')).innerText(),/30,25/);assert.deepEqual(await docs(),before);record('actual exact shared category limit 30.25 acknowledged, ledger unchanged',{});
 const dailyA=visible(budget(a).getByTestId('family-daily-limit-mobile')),beforeLimit=await dailyA.innerText();
 const filter=visible(budget(a).getByRole('combobox',{name:'Участник бюджета'}));await filter.selectOption('b');await pageWait(a,()=>[...document.querySelectorAll('[data-testid="budget-month-totals"]')].some(e=>e.textContent.includes('0,01')));assert.equal(await dailyA.innerText(),beforeLimit);assert.match(await payment(a).innerText(),/15,50/);await filter.selectOption('all');record('member filter changes operations but not shared family guide or obligations',{});
 await openFlow(a);await openFlow(b);for(const p of [a,b]){await flow(p).getByTestId('drilldown-expense-total').waitFor();assert.equal((await flow(p).getByTestId('drilldown-expense-total').innerText()).trim(),'14,82 ₽');}
 const food=flow(a).getByTestId('analytics-category-toggle').filter({hasText:'Продукты'});await food.waitFor();assert.match(await food.innerText(),/10,32/);assert.match(await food.innerText(),/2,01/);await food.click();await flow(a).locator('[data-drilldown-row="child"]').waitFor();await shot(a,'actual-category-children');assert.equal(await flow(a).locator('[data-drilldown-row="transfer-out"]').count(),0);
 await flow(a).getByRole('button',{name:'Без переводов',exact:true}).click();await flow(a).locator('[data-drilldown-row="transfer-out"]').waitFor();assert.equal((await flow(a).getByTestId('drilldown-expense-total').innerText()).trim(),'14,82 ₽');assert.deepEqual(await docs(),before);await shot(a,'actual-transfer-panel');record('actual child category exact 10.32, prior 2.01, transfers separate, KPI excludes both movements',{});
 // Open actual current row editor but cancel without any write.
 await flow(a).locator('[data-drilldown-row="child"]').click();const editor=a.getByRole('dialog',{name:'Редактирование операции'});await editor.waitFor({state:'visible'});assert.equal(await editor.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'0.01');await editor.getByRole('button',{name:'Отмена',exact:true}).click();await editor.waitFor({state:'hidden'});assert.deepEqual(await docs(),before);record('real category accordion opens existing transaction editor; cancel leaves exact data',{});
 await flow(a).focus();await a.keyboard.press('Escape');await flow(a).waitFor({state:'hidden'});await visible(a.getByRole('button',{name:'Личный',exact:true})).click();await openFlow(a);await a.waitForFunction(()=>document.querySelector('[data-testid="drilldown-expense-total"]')?.textContent?.includes('14,81'));assert.equal(await flow(a).locator('[data-drilldown-row="child"]').count(),0);assert.equal((await flow(a).getByTestId('drilldown-expense-total').innerText()).trim(),'14,81 ₽');assert.deepEqual(await docs(),before);record('actual personal scope excludes other member 0.01 and preserves entire ledger',{});

 results.status='PASS';
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);throw error;}
finally{if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);await writeFile('artifacts/warm-stage7-emulator/result.json',JSON.stringify(results,null,2));}
async function pageWait(page,fn){await page.waitForFunction(fn);}
