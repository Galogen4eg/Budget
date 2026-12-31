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
const admin=initializeApp({projectId:'demo-budget'},'warm-stage2-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4226';
const id=randomUUID(),fid='warm-stage2-'+id,password='emulator-only-password';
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
await mkdir('artifacts/warm-stage2-emulator',{recursive:true});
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
 await settleDisclosure(page);
 if(name==='rejected-target')await panel(page).getByRole('button',{name:'Применить'}).scrollIntoViewIfNeeded();
 else await root(page).evaluate(el=>el.scrollTop=0);
 await page.screenshot({path:'artifacts/warm-stage2-emulator/'+name+'.png',animations:'allow'});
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
const daily=page=>visible(root(page).getByTestId('overview-daily-summary')).evaluate(e=>{const c=e.cloneNode(true);c.querySelector('[data-warm-monthly-limit]')?.remove();return c.textContent;});
const openLimit=async(page,value)=>{await toggle(page).click();await panel(page).getByTestId('warm-limit-exact').fill(String(value));};
const apply=async(page)=>{await panel(page).getByRole('button',{name:'Применить'}).click();await panel(page).waitFor({state:'hidden',timeout:20000});await settleDisclosure(page);};
const ensureTarget=async(page,target)=>page.waitForFunction(target=>[...document.querySelectorAll('[data-testid="warm-limit-toggle"]')].some(el=>el.getClientRects().length&&el.textContent.includes(target)),target,{timeout:20000});
async function setRules(content){
 const r=await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-budget:securityRules',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({ignore_errors:false,rules:{files:[{name:'security.rules',content}]}})});
 assert.ok(r.ok,'emulator test rule load failed');const body=await r.json();assert.ok(!body.issues?.some(issue=>issue.severity==='ERROR'),JSON.stringify(body.issues));
}
async function startFrames(page,place){
 await page.evaluate(place=>{
   const frames=[];window.__warmFrames=frames;const started=performance.now();
   const tick=()=>{const amount=[...document.querySelectorAll('.terra-overview-main-amount')].find(e=>e.getBoundingClientRect().width>0),track=amount?.querySelector('[data-warm-digit-place="'+place+'"] .warm-digit-track');
     if(track){frames.push({t:performance.now()-started,text:amount.querySelector('[data-warm-money-value]')?.textContent,y:new DOMMatrixReadOnly(getComputedStyle(track).transform).m42,height:track.parentElement.getBoundingClientRect().height,duration:getComputedStyle(track).transitionDuration});}
     if(performance.now()-started<3500)requestAnimationFrame(tick);
   };requestAnimationFrame(tick);
 },place);
}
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

async function openNew(page,title,amountValue){
 await openIslandManual(page);
 const form=page.getByRole('dialog',{name:'Новая операция'});await form.waitFor({state:'visible'});
 await amount(page).fill(amountValue);
 await form.getByRole('textbox',{name:'Название в истории'}).fill(title);
 return form;
}
try{
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage2-emulator'],{stdio:'inherit',timeout:240000});
 assert.equal(build.status,0,'isolated emulator Vite build failed');
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage2-emulator','--host','127.0.0.1','--port','4226','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});
 await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');
 const originalRows=await docs(),baseShared=(await shared.get()).data(),basePersonal=await Promise.all(personal.map(ref=>ref.get().then(d=>d.data()))),guide=await daily(a);
 record('independent initial ledger/after-reserve oracle',{ledger:1085.99,available:985.82,rows:Object.keys(originalRows).length});
 await openLimit(a,30.25);assert.equal((await shared.get()).data().targetMonthlyBudget,20);await panel(a).getByRole('button',{name:'Отмена',exact:true}).click();await panel(a).waitFor({state:'hidden'});await settleDisclosure(a);assert.deepEqual((await shared.get()).data(),baseShared);assert.deepEqual(await docs(),originalRows);
 record('preview/cancel zero writes',{target:20,rows:5});
 // A stale local draft must not overwrite an acknowledged second-user change.
 await openLimit(a,30.25);await openLimit(b,25);await apply(b);
 await panel(a).getByText(/Лимит изменился/).waitFor({state:'visible',timeout:20000});assert.ok(await panel(a).getByRole('button',{name:'Применить'}).isDisabled());assert.equal((await shared.get()).data().targetMonthlyBudget,25);
 await panel(a).getByRole('button',{name:'Отмена',exact:true}).click();await panel(a).waitFor({state:'hidden'});
 await openLimit(a,30.25);await apply(a);await ensureTarget(b,'30,25');
 assert.equal((await shared.get()).data().targetMonthlyBudget,30.25);
 assert.deepEqual((await shared.get()).data(),{...baseShared,targetMonthlyBudget:30.25});
 assert.deepEqual(await Promise.all(personal.map(ref=>ref.get().then(d=>d.data()))),basePersonal);assert.deepEqual(await docs(),originalRows);
 assert.equal(await daily(a),guide.replace(/Месячный лимит[^]*$/u,''));record('second user stale draft and acknowledged shared target',{target:30.25,otherSettings:'unchanged'});
 await root(a).evaluate(el=>el.scrollTop=0);await shot(a,'limit-applied');
 // A real security rules rejection from emulator, not a mocked Promise.
 const deny=originalRules.replace("allow update: if member(fid) && id == 'settings'\n          && !request.resource", "allow update: if member(fid) && id == 'settings'\n          && request.resource.data.get('targetMonthlyBudget',0) != 77\n          && !request.resource");
 assert.notEqual(deny,originalRules);await setRules(deny);modifiedRules=true;
 await openLimit(a,77);await panel(a).getByRole('button',{name:'Применить'}).click();
 await panel(a).getByRole('alert').filter({hasText:'Не удалось сохранить лимит'}).waitFor({state:'visible',timeout:20000});
 await ensureTarget(a,'30,25');assert.equal((await shared.get()).data().targetMonthlyBudget,30.25);assert.ok(await panel(a).getByRole('button',{name:'Применить'}).isEnabled());
 await a.getByText('Месячный лимит сохранён',{exact:true}).waitFor({state:'hidden',timeout:4000});
 await shot(a,'rejected-target');await setRules(originalRules);modifiedRules=false;
 await panel(a).getByTestId('warm-limit-exact').fill('31.25');await apply(a);assert.equal((await shared.get()).data().targetMonthlyBudget,31.25);assert.deepEqual(await docs(),originalRows);
 record('actual rules denial rolls back; retry acknowledged',{target:31.25,rows:5});
 const blockedTarget=await holdWrite(a,'32.25');
 try{
  await openLimit(a,32.25);await panel(a).getByRole('button',{name:'Применить'}).click();await blockedTarget.wait();
  assert.equal((await shared.get()).data().targetMonthlyBudget,31.25);
  assert.match(await toggle(a).innerText(),/31,25 ₽/u);
  assert.ok(await panel(a).getByRole('button',{name:'Сохранение…'}).isDisabled());
  assert.equal(await a.getByText('Месячный лимит сохранён',{exact:true}).count(),0);
 }finally{await blockedTarget.release();}
 await panel(a).waitFor({state:'hidden',timeout:20000});assert.equal((await shared.get()).data().targetMonthlyBudget,32.25);
 record('real delayed settings write preserves prior confirmed target until acknowledgement',{before:31.25,after:32.25});

 await visible(a.getByRole('button',{name:'Личный',exact:true})).click();assert.equal(await root(a).locator('[data-warm-monthly-limit]').count(),0);await visible(a.getByRole('button',{name:'Семейный',exact:true})).click();
 // Add exactly one kopeck via real transaction form and server acknowledgement.
 const title='QA-motion-one-kopeck',form=await openNew(a,title,'0.01');
 const blockedTransaction=await holdWrite(a,title);
 await startFrames(a,'fraction-1');
 try{
  await form.getByRole('button',{name:'Добавить операцию',exact:true}).evaluate(button=>{button.click();button.click();});
  await blockedTransaction.wait();
  assert.equal((await rows.where('note','==',title).get()).size,0);
  assert.equal(await exact(a).textContent(),'985,82 ₽');
  assert.equal(await exact(b).textContent(),'985,82 ₽');
  assert.equal(await form.getAttribute('aria-busy'),'true');
  record('actual delayed transaction write retains confirmed balance before acknowledgement',{headline:'985,82 ₽',rows:5});
 }finally{await blockedTransaction.release();}
 await form.waitFor({state:'hidden',timeout:20000});await waitExact(a,'985,81 ₽');await waitExact(b,'985,81 ₽');
 const added=await rows.where('note','==',title).get();assert.equal(added.size,1);const ref=added.docs[0].ref;assert.equal((await ref.get()).data().amount,.01);
 // Wait for an observed settled frame rather than a guessed timeout. SOLIS
 // deliberately applies the supplied 640ms odometer timing on Overview only.
 await a.waitForFunction(()=>window.__warmFrames?.some(f=>f.text==='985,81 ₽'&&Math.abs(f.y+f.height)<1.5),null,{timeout:3500});
 const frames=await a.evaluate(()=>window.__warmFrames);results.frames=frames;
 const during=frames.filter(f=>f.text==='985,81 ₽');
 const duration=await root(a).getAttribute('data-solis-overview')!==null?'0.64s':'0.52s';
 assert.ok(during.some(f=>f.duration===duration&&Math.abs(f.y+f.height)>0.5&&Math.abs(f.y+2*f.height)>0.5),'No actual intermediate digit translation');
 assert.ok(during.some(f=>Math.abs(f.y+f.height)<1.5),'Drum did not settle to exact final digit');
 record('confirmed one-kopeck addition, real intermediate drum frames',{rows:(await rows.get()).size,frameCount:frames.length,postAckFrames:during.length,amount:.01});
 await root(a).evaluate(el=>el.scrollTop=0);await shot(a,'after-add');
 // Second user edits same document; reduced motion uses immediate final transform.
 await edit(b,title).click();await amount(b).fill('0.11');await b.emulateMedia({reducedMotion:'reduce'});
 await startFrames(a,'fraction-0');
 // Arm an actual UI privacy action before the remote edit is acknowledged.
 // Compare the actual computed matrix in rAF and click within that same frame.
 // This avoids missing the transient position due to a fixed Node-side sleep.
 const privacyAtIntermediate=a.evaluate(()=>new Promise((resolve,reject)=>{
  const began=performance.now();let frame=0;
  const tick=()=>{
   const value=[...document.querySelectorAll('.terra-overview-main-amount')].find(e=>e.getBoundingClientRect().width>0);
   const track=value?.querySelector('[data-warm-digit-place="fraction-0"] .warm-digit-track');
   if(track&&value.querySelector('[data-warm-money-value]')?.textContent==='985,71 ₽'){
    const moving={y:new DOMMatrixReadOnly(getComputedStyle(track).transform).m42,height:track.parentElement.getBoundingClientRect().height};
    if(Math.abs(moving.y+moving.height*8)>.5&&Math.abs(moving.y+moving.height*7)>.5){
     const hide=[...document.querySelectorAll('button[aria-label="Скрыть суммы"]')].find(e=>e.getClientRects().length);
     if(!hide){reject(Error('Privacy control absent during actual animation'));return;}
     hide.click();resolve(moving);return;
    }
   }
   if(performance.now()-began>20000){cancelAnimationFrame(frame);reject(Error('Privacy test did not catch actual intermediate digit'));return;}
   frame=requestAnimationFrame(tick);
  };frame=requestAnimationFrame(tick);
 }));
 await b.getByRole('button',{name:'Сохранить изменения',exact:true}).click();
 const moving=await privacyAtIntermediate;
 assert.ok(Math.abs(moving.y+moving.height*8)>.5&&Math.abs(moving.y+moving.height*7)>.5);
 // The actual privacy click must remove both responsive copies immediately.
 await a.waitForFunction(()=>document.querySelector('[data-warm-private="true"]'));
 assert.equal(await root(a).locator('.warm-digit-track,[data-warm-money-value],[data-warm-monthly-limit],[data-terra-chart-visual="true"]').count(),0);
 assert.equal(await root(a).evaluate(e=>getComputedStyle(e,'::before').transitionDuration),'0s');
 assert.equal(await visible(root(a).locator('.terra-overview-main-amount')).textContent(),'••••••');
 const privateLeak=await root(a).evaluate(e=>[e.textContent,...[...e.querySelectorAll('*')].flatMap(n=>[...n.attributes].map(a=>a.value))].some(text=>/985[,.]71|985[,.]81/u.test(text)));
 assert.equal(privateLeak,false,'Mounted overview contains private sentinel');
 await b.getByRole('dialog',{name:'Редактирование операции'}).waitFor({state:'hidden',timeout:20000});
 await waitExact(b,'985,71 ₽');assert.equal((await ref.get()).data().amount,.11);
 assert.equal(await visible(root(b).locator('.warm-digit-track')).evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
 assert.equal((await personal[1].get()).data().privacyMode,undefined);await shot(a,'private');
 record('privacy click during measured intermediate roll',{moving,allMountedCopiesMasked:true});
 await visible(root(a).getByRole('button',{name:'Показать суммы',exact:true})).click();await waitExact(a,'985,71 ₽');
 record('acknowledged second-user edit, reduced motion and isolated privacy',{amount:.11,docIdPreserved:true});
 // Delete the exact fixture record with existing confirmation; baseline ledger restored.
 await edit(a,title).click();await a.getByRole('button',{name:'Удалить операцию',exact:true}).click();await a.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await a.getByRole('dialog',{name:'Редактирование операции'}).waitFor({state:'hidden',timeout:20000});assert.equal((await ref.get()).exists,false);await waitExact(a,'985,82 ₽');await waitExact(b,'985,82 ₽');
 assert.deepEqual(await docs(),originalRows);assert.equal((await shared.get()).data().targetMonthlyBudget,32.25);
 await b.reload({waitUntil:'domcontentloaded'});await waitExact(b,'985,82 ₽');await ensureTarget(b,'32,25');await shot(b,'after-delete-reload');
 record('confirmed delete, original docs preserved, persisted target after reload',{rows:5,target:32.25,headline:'985,82 ₽'});
 // Actual personal-display toggle under family policy must not write shared target.
 const openSettings=async(page)=>{await visible(page.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/})).click();const dialog=page.getByRole('dialog',{name:'Настройки',exact:true});await dialog.waitFor({state:'visible'});return dialog;};
 let dialog=await openSettings(a);
 await visible(dialog.locator('[data-settings-nav="appearance"]')).click();
 const hide=dialog.getByRole('switch',{name:'Показывать совместный бюджет',exact:true});
 assert.equal(await hide.getAttribute('aria-checked'),'true');await hide.click();assert.equal(await hide.getAttribute('aria-checked'),'false');
 await visible(dialog.getByRole('button',{name:'Закрыть настройки',exact:true})).click();await dialog.waitFor({state:'hidden'});
 await a.waitForFunction(()=>document.querySelector('[data-finance-view="personal-only"]'));
 const personalBefore=(await personal[0].get()).data(),otherBefore=(await personal[1].get()).data(),sharedBefore=(await shared.get()).data();
 await ensureTarget(a,'100');await openLimit(a,101.25);await apply(a);
 assert.deepEqual((await personal[0].get()).data(),{...personalBefore,personalMonthlyBudget:101.25});assert.deepEqual((await personal[1].get()).data(),otherBefore);assert.deepEqual((await shared.get()).data(),sharedBefore);
 await waitExact(b,'985,82 ₽');await ensureTarget(b,'32,25');await shot(a,'personal-display-only');
 record('actual personal display target writes private setting only',{personal:101.25,shared:32.25,other:'unchanged'});
 await a.context().close();await b.context().close();

 // A separate disposable household uses forced personal policy from inception.
 const isolatedUsers=await Promise.all(['c','d'].map(label=>auth.createUser({email:label+'-'+id+'@example.test',password,emailVerified:true,displayName:'QA '+label})));
 const isolatedFamily=db.collection('families').doc('warm-personal-'+id),isolatedShared=isolatedFamily.collection('config').doc('settings');
 const isolatedPersonal=isolatedUsers.map(u=>isolatedFamily.collection('members').doc(u.uid).collection('config').doc('settings'));
 await isolatedFamily.set({ownerId:isolatedUsers[0].uid,members:isolatedUsers.map(u=>u.uid),name:'Warm personal QA',budgetPolicy:'personal'});
 await isolatedShared.set({familyName:'Warm personal QA',currency:'₽'});
 for(const [i,u] of isolatedUsers.entries()){
  const member='p'+(i+1);
  await db.collection('users').doc(u.uid).set({familyId:isolatedFamily.id,email:u.email});
  await isolatedFamily.collection('members').doc(member).set({id:member,userId:u.uid,name:'QA '+member,color:'#4A7C59',isAdmin:i===0});
  await isolatedPersonal[i].set({defaultBudgetMode:'personal',startTab:'overview',theme:'light',personalInitialBalance:500,personalMonthlyBudget:60+i*10,personalSavingsRate:0,personalManualReservedAmount:0});
  await isolatedFamily.collection('transactions').doc('own-'+member).set({id:'own-'+member,amount:1,type:'expense',category:'food',memberId:member,userId:u.uid,date,note:'QA личная операция'});
 }
 await isolatedFamily.collection('categories').doc('food').set({id:'food',label:'Продукты',color:'#4A7C59',icon:'tag',transactionType:'expense'});
 const c=await openUser(isolatedUsers[0],{width:1366,height:768}),d=await openUser(isolatedUsers[1],{width:390,height:844});
 await waitExact(c,'499 ₽');await waitExact(d,'499 ₽');const personalC=(await isolatedPersonal[0].get()).data(),personalD=(await isolatedPersonal[1].get()).data(),safeShared=(await isolatedShared.get()).data();
 await ensureTarget(c,'60');await openLimit(c,61.25);await apply(c);
 assert.deepEqual((await isolatedPersonal[0].get()).data(),{...personalC,personalMonthlyBudget:61.25});assert.deepEqual((await isolatedPersonal[1].get()).data(),personalD);assert.deepEqual((await isolatedShared.get()).data(),safeShared);
 await waitExact(d,'499 ₽');await ensureTarget(d,'70');await shot(c,'household-personal');
 record('actual household-personal target maps to current user private key',{personal:61.25,other:70,shared:'safe unchanged'});

 results.status='PASS';
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);throw error;}
finally{
 if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));
 await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);
 await writeFile('artifacts/warm-stage2-emulator/result.json',JSON.stringify(results,null,2));
}
