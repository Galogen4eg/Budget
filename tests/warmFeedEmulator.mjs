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
const admin=initializeApp({projectId:'demo-budget'},'warm-stage6-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4256';
const id=randomUUID(),fid='warm-stage6-'+id,password='emulator-only-password';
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
await mkdir('artifacts/warm-stage6-emulator',{recursive:true});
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

 await page.screenshot({path:'artifacts/warm-stage6-emulator/'+name+'.png',animations:'allow'});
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


const feed=p=>p.getByTestId('transaction-drilldown');
const row=(p,id)=>feed(p).locator('[data-warm-feed-row="'+id+'"]');
const act=(p,id,kind)=>row(p,id).locator('[data-feed-action="'+kind+'"]');
async function openFeed(p){await p.locator('[data-solis-hub-button=operations]').click();await p.getByRole('button',{name:'Расширенная лента',exact:true}).click();await feed(p).waitFor({state:'visible'});await feed(p).locator('[data-warm-feed-groups]').waitFor();}
async function swipe(p,id,dx,dy=0){
 const r=row(p,id);await r.scrollIntoViewIfNeeded();const box=await r.boundingBox();const c=await p.context().newCDPSession(p);
 const x=box.x+box.width/2,y=box.y+box.height/2;
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 for(let i=1;i<=6;i++){await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/6,y:y+dy*i/6}]});await pause(18);}
 await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach();await pause(350);
}
try{
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage6-emulator'],{stdio:'inherit',timeout:240000});assert.equal(build.status,0);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage6-emulator','--host','127.0.0.1','--port','4256','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});
 await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');const before=await docs();
 await openFeed(a);await openFeed(b);
 assert.equal(await act(a,'transfer-out','repeat').count(),0);assert.equal(await act(a,'transfer-in','delete').count(),0);
 assert.equal(await act(b,'small','repeat').count(),0);assert.equal(await act(b,'small','delete').count(),0);
 await shot(a,'mobile-feed');await shot(b,'desktop-feed');
 await swipe(a,'small',30);assert.equal(await row(a,'small').getAttribute('data-feed-side'),'closed');assert.deepEqual(await docs(),before);
 await swipe(a,'small',95);assert.equal(await row(a,'small').getAttribute('data-feed-side'),'repeat');assert.deepEqual(await docs(),before);await shot(a,'repeat-reveal');await act(a,'small','repeat').tap();
 let form=a.getByRole('dialog',{name:'Повтор операции'});await form.waitFor({state:'visible'});assert.equal(await form.locator('[aria-label="Сумма операции"]').inputValue(),'0.2');assert.equal(await form.getByRole('textbox',{name:'Название в истории'}).inputValue(),'QA исходная small');await shot(a,'repeat-draft');await form.getByRole('button',{name:'Отмена',exact:true}).click();await form.waitFor({state:'hidden'});assert.deepEqual(await docs(),before);
 await swipe(a,'small',95);await act(a,'small','repeat').tap();await form.waitFor({state:'visible'});await form.locator('[aria-label="Сумма операции"]').fill('0.01');await form.getByRole('textbox',{name:'Название в истории'}).fill('QA-repeat-one-kopeck');await form.getByRole('button',{name:'Добавить операцию',exact:true}).click();await form.waitFor({state:'hidden',timeout:25000});const created=(await rows.where('note','==','QA-repeat-one-kopeck').get()).docs[0];assert.ok(created);assert.equal(created.data().amount,.01);assert.equal(created.data().linkedExpenseId,undefined);assert.deepEqual((await rows.doc('small').get()).data(),before.small);record('repeat is new explicit one-kopeck operation; protected transfer & other member have no action; cancel zero writes',{id:created.id});
 await swipe(a,'small',-95);assert.equal(await row(a,'small').getAttribute('data-feed-side'),'delete');await shot(a,'delete-reveal');await act(a,'small','delete').tap();
 form=a.getByRole('dialog',{name:'Редактирование операции'});await form.waitFor({state:'visible'});await form.getByTestId('warm-feed-delete-confirm').waitFor();assert.equal(await form.getByRole('button',{name:'Отмена',exact:true}).count(),1);assert.equal(await form.getByRole('button',{name:'Сохранить изменения',exact:true}).count(),0);await shot(a,'delete-confirm');
 assert.equal((await rows.doc('small').get()).exists,true);
 await form.getByRole('button',{name:'Отмена',exact:true}).click();await form.waitFor({state:'hidden'});assert.equal((await rows.doc('small').get()).exists,true);await feed(a).waitFor({state:'visible'});await swipe(a,'small',-95);await act(a,'small','delete').tap();await form.waitFor({state:'visible'});record('direct delete confirmation has exactly one cancel, no save, cancel preserves source',{});

 await rows.doc('small').update({note:'QA remote changed'});
 await form.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();await pause(1200);assert.ok((await rows.doc('small').get()).exists);assert.equal((await rows.doc('small').get()).data().note,'QA remote changed');await shot(a,'delete-conflict');record('remote change protected by real server CAS',{});
 await form.getByRole('button',{name:'Отмена',exact:true}).last().click();await form.waitFor({state:'hidden'});
 await swipe(a,'small',-95);await act(a,'small','delete').tap();await form.waitFor({state:'visible'});
 const deny=originalRules.replace("&& (kind != 'transactions' || savingsScope(resource.data) != 'personal' || owns(fid,resource.data));","&& (kind != 'transactions' || (resource.data.get('note','') != 'QA remote changed' && (savingsScope(resource.data) != 'personal' || owns(fid,resource.data))));");assert.notEqual(deny,originalRules);await setRules(deny);modifiedRules=true;
 await form.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();await form.getByRole('button',{name:'Удалить операцию',exact:true}).waitFor();assert.ok((await rows.doc('small').get()).exists);await shot(a,'delete-denied');
 await setRules(originalRules);modifiedRules=false;await form.getByRole('button',{name:'Удалить операцию',exact:true}).click();const frames=a.evaluate(()=>new Promise(resolve=>{let start=performance.now(),points=[];const tick=()=>{const el=document.querySelector('[data-warm-feed-row="small"]')?.parentElement;points.push({t:performance.now()-start,h:el?.getBoundingClientRect().height||0});if(performance.now()-start<1800)requestAnimationFrame(tick);else resolve(points);};requestAnimationFrame(tick);}));await form.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();await form.waitFor({state:'hidden',timeout:25000});assert.equal((await rows.doc('small').get()).exists,false);const actualFrames=await frames;results.frames.push(actualFrames);const max=Math.max(...actualFrames.map(f=>f.h));assert.ok(actualFrames.some(f=>f.h>1&&f.h<max-1),'confirmed row has actual intermediate collapse');await feed(a).waitFor({state:'visible'});await feed(b).waitFor({state:'visible'});await row(a,'small').waitFor({state:'hidden'});await row(b,'small').waitFor({state:'hidden'});assert.equal((await rows.get()).size,5);record('actual denial retains row; retry confirmed deletes one row, both users update',{});
 await feed(a).getByRole('button',{name:'Закрыть или вернуться назад',exact:true}).click();await feed(a).waitFor({state:'hidden'});await feed(b).getByRole('button',{name:'Закрыть',exact:true}).click();await feed(b).waitFor({state:'hidden'});
 for(const p of [a,b]){await p.locator('[data-solis-hub-button="overview"]').click();await root(p).waitFor({state:'visible'});}
 await pause(1000);await shot(a,'post-delete-balance-a');await shot(b,'post-delete-balance-b');console.log('FINAL MONEY',await a.locator('[data-warm-money-value]').allTextContents(),await b.locator('[data-warm-money-value]').allTextContents(),JSON.stringify(await docs()));await waitExact(a,'986,01 ₽');await waitExact(b,'986,01 ₽');
 await a.setViewportSize({width:320,height:700});await a.emulateMedia({reducedMotion:'reduce'});await openFeed(a);await swipe(a,'expense',95);assert.equal(await row(a,'expense').getAttribute('data-feed-side'),'repeat');await shot(a,'320-reduced');await feed(a).getByRole('button',{name:'Закрыть или вернуться назад',exact:true}).click();await feed(a).waitFor({state:'hidden'});await visible(a.getByRole('button',{name:'Скрыть суммы',exact:true})).click();await openFeed(a);assert.equal(await feed(a).locator('[data-feed-action]').count(),0);assert.ok(!(await feed(a).innerText()).includes('10,11'));await shot(a,'320-private');record('320 reduced and privacy hide all swipe actions and exact money',{});
 await feed(a).getByRole('button',{name:'Закрыть или вернуться назад',exact:true}).click();await feed(a).waitFor({state:'hidden'});await visible(root(a).getByRole('button',{name:'Показать суммы',exact:true})).click();await personal[0].update({theme:'dark'});const desktop=await openUser(users[0],{width:1366,height:768});await waitExact(desktop,'986,01 ₽');await openFeed(desktop);await row(desktop,'expense').hover();const actionGeometry=await act(desktop,'expense','repeat').boundingBox();assert.ok(actionGeometry.width>=44&&actionGeometry.height>=44,JSON.stringify(actionGeometry));await shot(desktop,'desktop-owner-hover');await act(desktop,'expense','repeat').focus();await desktop.keyboard.press('Enter');const draft=desktop.getByRole('dialog',{name:'Повтор операции'});await draft.waitFor({state:'visible'});await draft.getByRole('button',{name:'Отмена',exact:true}).click();await draft.waitFor({state:'hidden'});assert.equal((await rows.get()).size,5);record('desktop actual own action hover and keyboard opens repeat; cancel unchanged',{geometry:actionGeometry});


 results.status='PASS';
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);throw error;}
finally{if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);await writeFile('artifacts/warm-stage6-emulator/result.json',JSON.stringify(results,null,2));}
