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
const admin=initializeApp({projectId:'demo-budget'},'warm-stage8-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4276';
const id=randomUUID(),fid='warm-stage8-'+id,password='emulator-only-password';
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
const plansRows=family.collection('events');
const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const plan=(id,title,time,duration,extra={})=>({id,title,description:'',date:today,time,duration,memberIds:['a'],userId:users[0].uid,kind:'event',recurrence:'none',...extra});
await plansRows.doc('task').set(plan('task','QA recurring task','18:00',.5,{kind:'task',recurrence:'daily',completed:false}));
await plansRows.doc('stale').set(plan('stale','QA stale original','15:00',.5,{linkedExpenseId:'p-rent'}));
await plansRows.doc('conf-a').set(plan('conf-a','QA conflicting appointment A','10:00',2));
await plansRows.doc('conf-b').set(plan('conf-b','QA conflicting appointment B','11:00',1,{memberIds:[]}));
await shared.set({autoSendEventsToTelegram:false},{merge:true});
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
await mkdir('artifacts/warm-stage8-emulator',{recursive:true});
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

 await page.screenshot({path:'artifacts/warm-stage8-emulator/'+name+'.png',animations:'allow'});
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




const plans=p=>p.locator('[data-warm-plans="true"]');
const agenda=p=>plans(p).locator('[data-plans-agenda]');
const taskKey='task::'+today;
const task=p=>agenda(p).locator('[data-task-key="'+taskKey+'"]');
const taskButton=p=>task(p).locator('[data-task-toggle]');
const eventDocs=async()=>Object.fromEntries((await plansRows.get()).docs.map(doc=>[doc.id,doc.data()]));
async function openPlans(p){await p.locator('[data-solis-hub-button="home"]').click();await p.locator('[data-solis-section-button="calendar"]').click();await plans(p).waitFor({state:'visible'});await agenda(p).waitFor();await agenda(p).getByRole('button',{name:/Ближайшие дела семьи/}).click();await task(p).waitFor();}
async function openEdit(p,title){await agenda(p).getByRole('button',{name:new RegExp(title)}).first().click();const modal=p.getByRole('dialog',{name:'Редактировать план'});await modal.waitFor();return modal;}
try{
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage8-emulator'],{stdio:'inherit',timeout:240000});assert.equal(build.status,0);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage8-emulator','--host','127.0.0.1','--port','4276','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});
 await openPlans(a);await openPlans(b);const before=await eventDocs();assert.equal(await taskButton(a).getAttribute('aria-pressed'),'false');await shot(a,'agenda-before');
 const rule="allow read, write: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders'];";
 const deny=originalRules.replace(rule,"allow read: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders']; allow write: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders'] && !(kind == 'events' && request.resource.data.get('completed',false) == true);");
 assert.notEqual(deny,originalRules);await setRules(deny);modifiedRules=true;
 await taskButton(a).click();await a.waitForFunction(key=>{const el=document.querySelector('[data-task-key="'+key+'"] [data-task-toggle]');return el&&!el.disabled;},taskKey);assert.deepEqual(await eventDocs(),before);assert.equal(await taskButton(a).getAttribute('aria-pressed'),'false');assert.equal(await agenda(a).locator('.warm-agenda-completed [data-task-key="'+taskKey+'"]').count(),0);await a.getByText('Не удалось подтвердить отметку. Повторите попытку.',{exact:true}).waitFor();await shot(a,'task-denied');record('actual denied recurrence completion leaves parent and row unchanged, no completed UI',{});
 await setRules(originalRules);modifiedRules=false;
 const frames=a.evaluate(key=>new Promise(resolve=>{const start=performance.now(),points=[];const frame=()=>{const el=document.querySelector('[data-task-key="'+key+'"]'),check=el?.querySelector('.warm-task-check');points.push({t:performance.now()-start,moving:el?.dataset.taskMoving||'',completed:el?.dataset.taskCompleted||'',transform:check?getComputedStyle(check).transform:null,section:el?.closest('.warm-agenda-completed')?'done':'open'});if(performance.now()-start<1800)requestAnimationFrame(frame);else resolve(points);};requestAnimationFrame(frame);}),taskKey);
 await taskButton(a).focus();await a.keyboard.press('Space');await agenda(a).locator('.warm-agenda-completed [data-task-key="'+taskKey+'"]').waitFor();await agenda(b).locator('.warm-agenda-completed [data-task-key="'+taskKey+'"]').waitFor();const parent=(await plansRows.doc('task').get()).data(),override=(await plansRows.doc(taskKey).get()).data();assert.ok(parent.recurrenceExceptions.includes(today));assert.equal(parent.completed,false);assert.equal(override.completed,true);assert.equal(override.recurrence,'none');assert.equal((await plansRows.get()).size,5);await a.getByText('Не удалось подтвердить отметку. Повторите попытку.',{exact:true}).waitFor({state:'hidden'});const sampled=await frames;results.frames.push(sampled);assert.ok(sampled.some(x=>x.moving==='true'&&x.completed==='true'&&x.section==='open'),'confirmed transition stays old section before moving');assert.ok(sampled.some(x=>x.section==='done'));await a.waitForFunction(key=>document.activeElement?.matches('[data-task-toggle]')&&document.activeElement?.closest('[data-task-key]')?.getAttribute('data-task-key')===key,taskKey);await shot(a,'task-confirmed');record('actual recurring occurrence completed once, parent exception and deterministic override, two users and measured move',{});
 await a.emulateMedia({reducedMotion:'reduce'});await taskButton(a).click();await agenda(a).locator('.warm-agenda-completed [data-task-key="'+taskKey+'"]').waitFor({state:'hidden'});await taskButton(a).waitFor();assert.equal(await taskButton(a).getAttribute('aria-pressed'),'false');assert.equal((await plansRows.doc(taskKey).get()).data().completed,false);assert.equal((await plansRows.get()).size,5);await agenda(b).locator('.warm-agenda-completed [data-task-key="'+taskKey+'"]').waitFor({state:'hidden'});record('actual uncheck of detached completed occurrence keeps same ID, no duplicate; reduced immediate',{});
 // Open exact same event on two devices. The first editor must not overwrite remote acknowledged edit.
 const ea=await openEdit(a,'QA stale original'),eb=await openEdit(b,'QA stale original');
 await eb.locator('#event-title-input').fill('QA remote version');await eb.getByRole('button',{name:'Сохранить',exact:true}).click();await eb.waitFor({state:'hidden'});assert.equal((await plansRows.doc('stale').get()).data().title,'QA remote version');assert.equal((await plansRows.doc('stale').get()).data().linkedExpenseId,'p-rent');assert.equal((await plansRows.doc('stale').get()).data().userId,users[0].uid);
 await ea.locator('#event-title-input').fill('QA stale attempted');await ea.getByRole('button',{name:'Сохранить',exact:true}).click();await ea.getByText(/Событие изменено на другом устройстве/).waitFor();assert.equal((await plansRows.doc('stale').get()).data().title,'QA remote version');await shot(a,'stale-editor-rejected');await ea.getByRole('button',{name:'Отмена',exact:true}).click();await ea.waitFor({state:'hidden'});record('two real editors stale update rejected; confirmed remote value preserved',{});
 // Resolve the known real conflicting pair only after explicit Apply.
 await agenda(a).getByRole('button',{name:/Ближайшие дела семьи/}).click();
 const conflict=plans(a).getByRole('button').filter({hasText:/Разрешить|Пересечения в выбранном периоде|Конфликт/}).first();await conflict.click();const modal=a.getByTestId('warm-conflict-dialog');await modal.waitFor();assert.match(await modal.innerText(),/QA conflicting appointment/);assert.doesNotMatch(await modal.innerText(),/клиник|обед|24 сентября/);await shot(a,'actual-conflict');
 const conflictABefore=(await plansRows.doc('conf-a').get()).data(),conflictLedgerBefore=(await rows.get()).docs.map(doc=>[doc.id,doc.data()]);
 await plansRows.doc('conf-b').update({title:'QA remote conflict B'});
 await a.waitForFunction(()=>document.querySelector('[data-warm-plans="true"]')?.textContent?.includes('QA remote conflict B'));
 assert.match(await modal.innerText(),/QA conflicting appointment B/);assert.doesNotMatch(await modal.innerText(),/QA remote conflict B/);
 await modal.getByRole('button',{name:'Применить',exact:true}).click();await modal.getByText(/Событие изменено на другом устройстве/).waitFor();assert.deepEqual((await plansRows.doc('conf-a').get()).data(),conflictABefore);assert.equal((await plansRows.doc('conf-b').get()).data().title,'QA remote conflict B');assert.deepEqual((await rows.get()).docs.map(doc=>[doc.id,doc.data()]),conflictLedgerBefore);const alertBounds=[];for(const [width,height] of [[390,844],[320,700]]){await a.setViewportSize({width,height});await a.waitForTimeout(150);const rect=await modal.evaluate(e=>{const err=e.querySelector('[role=alert]'),b=err.getBoundingClientRect(),footer=e.querySelector('footer').getBoundingClientRect(),cta=e.querySelector('.warm-conflict-apply').getBoundingClientRect();return {width:innerWidth,height:innerHeight,error:[b.left,b.top,b.right,b.bottom],footer:[footer.top,footer.bottom],cta:[cta.top,cta.bottom],overflow:err.scrollHeight-err.clientHeight,visible:document.elementFromPoint((b.left+b.right)/2,b.bottom-5)?.closest('[role=alert]')===err};});assert.ok(rect.error[0]>=0&&rect.error[2]<=width&&rect.error[1]>=rect.footer[0]&&rect.error[3]<=rect.cta[0]&&rect.cta[1]<=height&&rect.visible&&rect.overflow<=1,JSON.stringify(rect));alertBounds.push(rect);await shot(a,'conflict-b-remote-rejected-'+width);}await a.setViewportSize({width:390,height:844});record('remote B update observed by subscribed UI refuses old proposal, A and ledger unchanged, complete alert visible at 320 and 390',{alertBounds});await modal.getByRole('button',{name:'Закрыть конфликт'}).click();await modal.waitFor({state:'hidden'});
 await conflict.click();await modal.waitFor();assert.match(await modal.innerText(),/QA remote conflict B/);await modal.getByRole('button',{name:'Применить',exact:true}).click();await modal.waitFor({state:'hidden'});const ca=(await plansRows.doc('conf-a').get()).data(),cb=(await plansRows.doc('conf-b').get()).data();assert.ok(ca.time==='12:00'||cb.time==='12:00');record('real conflict proposal actual intervals, explicit awaited apply persists one record',{a:ca.time,b:cb.time});
 // Create a real independent recurring event through the Island, edit exactly one occurrence, delete it, then delete the untouched series.
 const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,12),tomorrowStr=[tomorrow.getFullYear(),String(tomorrow.getMonth()+1).padStart(2,'0'),String(tomorrow.getDate()).padStart(2,'0')].join('-');
 const priorLedger=(await rows.get()).docs.map(doc=>[doc.id,doc.data()]);
 await a.locator('[data-warm-island] button[aria-label="Добавить операцию"]').click();await a.getByTestId('warm-island-event').click();
 const newEvent=a.getByRole('dialog',{name:'Новый план'});await newEvent.waitFor();await newEvent.locator('#event-title-input').fill('QA standalone recurring');await newEvent.getByLabel('Дата события').fill(today);await newEvent.getByLabel('Время начала').fill('20:00');await newEvent.getByLabel('Повторять',{exact:true}).selectOption('daily');await newEvent.getByRole('button',{name:'Создать',exact:true}).click();await newEvent.waitFor({state:'hidden'});
 const created=(await plansRows.where('title','==','QA standalone recurring').get()).docs;assert.equal(created.length,1);const seriesId=created[0].id;assert.equal(created[0].data().recurrence,'daily');
 await agenda(a).getByRole('button',{name:/Ближайшие дела семьи/}).click();const occurrenceKey=seriesId+'::'+tomorrowStr;const occurrence=agenda(a).locator('[data-task-key="'+occurrenceKey+'"]');await occurrence.waitFor();await occurrence.locator('.warm-agenda-open').click();const occurrenceEditor=a.getByRole('dialog',{name:'Редактировать план'});await occurrenceEditor.waitFor();await occurrenceEditor.getByLabel('Только этот раз').check();await occurrenceEditor.locator('#event-title-input').fill('QA detached occurrence');await occurrenceEditor.getByRole('button',{name:'Сохранить',exact:true}).click();await occurrenceEditor.waitFor({state:'hidden'});
 assert.equal((await plansRows.doc(occurrenceKey).get()).data().title,'QA detached occurrence');assert.equal((await plansRows.doc(seriesId).get()).data().title,'QA standalone recurring');assert.ok((await plansRows.doc(seriesId).get()).data().recurrenceExceptions.includes(tomorrowStr));
 await agenda(b).getByRole('button',{name:/QA detached occurrence/}).waitFor();await occurrence.locator('.warm-agenda-open').click();await occurrenceEditor.waitFor();await occurrenceEditor.getByLabel('Удалить событие').click();await occurrenceEditor.getByRole('button',{name:'Да, удалить',exact:true}).click();await occurrenceEditor.waitFor({state:'hidden'});assert.equal((await plansRows.doc(occurrenceKey).get()).exists,false);assert.ok((await plansRows.doc(seriesId).get()).data().recurrenceExceptions.includes(tomorrowStr));
 const agendaControl=agenda(a).getByRole('button',{name:/Ближайшие дела семьи/});if(await agendaControl.getAttribute('aria-expanded')==='false')await agendaControl.click();const first=agenda(a).getByRole('button',{name:/QA standalone recurring/}).first();await first.click();await occurrenceEditor.waitFor();await occurrenceEditor.getByLabel('Всю серию').check();await occurrenceEditor.getByLabel('Удалить событие').click();await occurrenceEditor.getByRole('button',{name:'Да, удалить',exact:true}).click();await occurrenceEditor.waitFor({state:'hidden'});assert.equal((await plansRows.doc(seriesId).get()).exists,false);assert.deepEqual((await rows.get()).docs.map(doc=>[doc.id,doc.data()]),priorLedger);record('actual Island recurring create, isolated single edit/delete and explicit series delete, second user sees detached occurrence; ledger unchanged',{});
 results.status='PASS';
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);for(const [i,p] of (browser?.contexts().flatMap(c=>c.pages())||[]).entries())await p.screenshot({path:'artifacts/warm-stage8-emulator/failure-'+i+'.png'}).catch(()=>{});throw error;}
finally{if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);await writeFile('artifacts/warm-stage8-emulator/result.json',JSON.stringify(results,null,2));}
