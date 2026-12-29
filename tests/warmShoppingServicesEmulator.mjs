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
const admin=initializeApp({projectId:'demo-budget'},'warm-stage9-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin),origin='http://127.0.0.1:4277';
const id=randomUUID(),fid='warm-stage9-'+id,password='emulator-only-password';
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
const shopping=family.collection('shopping'),wallet=family.collection('loyalty'),stock=family.collection('pantry');
const item=(id,title,amount,unit='л',completed=false)=>({id,title,amount,unit,category:'drinks',priority:'medium',memberId:'a',userId:users[0].uid,completed,completedAt:completed?Date.now()-10000:null});
await shopping.doc('purchase').set(item('purchase','QA чай', '0.125'));
await shopping.doc('pantry').set(item('pantry','QA перенести','2.5','л',true));
await shopping.doc('keep').set(item('keep','QA оставить','1','шт',true));
await shopping.doc('clear').set(item('clear','QA убрать','1','шт',true));
await wallet.doc('card').set({id:'card',name:'QA loyalty long card name',number:'1234567890',color:'#4a7c59',icon:'ShoppingBag',category:'groceries',barcodeFormat:'code128',balance:'9876 бонусов',discount:'19%'});
await personal[0].set({telegramBotToken:'123456:emulator-only-shopping',telegramChatId:'123456789',telegramApiUrl:''},{merge:true});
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
await mkdir('artifacts/warm-stage9-emulator',{recursive:true});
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

 await page.screenshot({path:'artifacts/warm-stage9-emulator/'+name+'.png',animations:'allow'});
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





const shop=p=>p.locator('[data-warm-shopping="true"]');const row=p=>shop(p).locator('[data-shopping-id="purchase"]');const mark=p=>row(p).locator('[data-warm-shopping-toggle]');const btn=(p,name)=>p.getByRole('button',{name,exact:true});
async function nav(p,id){const el=p.locator('[data-warm-route="'+id+'"]');if(await el.isVisible())await el.click();else{await p.getByRole('button',{name:/Ещё/}).click();await p.getByRole('button',{name:id==='services'?'Сервисы':'Покупки',exact:true}).click();}await p.waitForTimeout(260);}
async function currentDoc(ref,predicate,label){for(let i=0;i<80;i++){const snap=await ref.get();if(predicate(snap))return snap;await pause(150);}throw Error('Timed out: '+label);}
const ledgerBefore=await docs();
try{
 const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage9-emulator'],{stdio:'inherit',timeout:240000});assert.equal(build.status,0);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--config','tests/fixtures/viteCrud.config.ts','--outDir','dist-warm-stage9-emulator','--host','127.0.0.1','--port','4277','--strictPort'],{stdio:'inherit'});await waitServer();
 browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
 const a=await openUser(users[0],{width:390,height:844}),b=await openUser(users[1],{width:1366,height:768});
 const calls=[];await a.route('https://api.telegram.org/**',async route=>{const req=route.request(),method=new URL(req.url()).pathname.split('/').at(-1),headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});assert.ok(['sendMessage','editMessageText'].includes(method));const payload=req.postDataJSON();calls.push({method,payload});return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify({ok:true,result:{message_id:method==='sendMessage'?721:payload.message_id}})});});
 await nav(a,'shopping');await nav(b,'shopping');await row(a).waitFor();await row(b).waitFor();await shot(a,'shopping-mobile');await shot(b,'shopping-desktop');
 await btn(a,'Отправить список в Telegram').click();let state=(await currentDoc(personal[0],s=>s.data()?.telegramState?.lastShoppingMessageId===721&&!s.data()?.telegramState?.lease,'first Telegram message')).data().telegramState;assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);assert.match(calls[0].payload.text,/QA чай/);record('explicit first send intercepted once/binding actual persisted',{});
 // Both real relative quantity increments survive the concurrent server transaction.
 await Promise.all([btn(a,'Увеличить количество: QA чай').click(),btn(b,'Увеличить количество: QA чай').click()]);await currentDoc(shopping.doc('purchase'),s=>s.data()?.amount==='1.125','two concurrent fractional increments');await a.waitForFunction(()=>document.querySelector('[data-shopping-id=purchase] [data-shopping-quantity]')?.textContent==='1.125');await b.waitForFunction(()=>document.querySelector('[data-shopping-id=purchase] [data-shopping-quantity]')?.textContent==='1.125');state=(await currentDoc(personal[0],s=>s.data()?.telegramState?.digest!==state.digest&&!s.data()?.telegramState?.lease&&/1\.125 л/.test(calls.at(-1)?.payload?.text||''),'Telegram confirmed final qty')).data().telegramState;assert.equal(calls.at(-1).payload.message_id,721);assert.match(calls.at(-1).payload.text,/1\.125 л/);record('actual quantity transactions concurrent increment 0.125→1.125, both users, same Telegram ID',{});
 const rule="allow read, write: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders'];";const denied=originalRules.replace(rule,"allow read: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders']; allow write: if member(fid) && kind in ['shopping','pantry','events','projects','loyalty','wishlist','categories','chat','messages','shoppingLists','reminders'] && !(kind == 'shopping' && request.resource.data.get('completed',false) == true);");assert.notEqual(denied,originalRules);await setRules(denied);modifiedRules=true;
 const preDeny=(await shopping.doc('purchase').get()).data(),callsBefore=calls.length;await mark(a).click();await a.getByText('Не удалось подтвердить статус покупки. Повторите попытку.',{exact:true}).waitFor();assert.deepEqual((await shopping.doc('purchase').get()).data(),preDeny);assert.equal(await mark(a).getAttribute('aria-pressed'),'false');await pause(1600);assert.equal(calls.length,callsBefore);await shot(a,'shopping-denied');record('actual rules denial leaves active row, no Telegram edit or fake animation',{});await setRules(originalRules);modifiedRules=false;
 // Hold actual commit and verify no visual completion, double click blocked, then ACK+measured move.
 const hold=await holdWrite(a,'purchase');await mark(a).focus();await a.keyboard.press('Space');await hold.wait();assert.equal(await row(a).getAttribute('data-warm-shopping-checked'),'false');assert.equal(await mark(a).isDisabled(),true);assert.equal((await shopping.doc('purchase').get()).data().completed,false);await a.keyboard.press('Space');await shot(a,'shopping-pending');const frames=a.evaluate(()=>new Promise(resolve=>{const start=performance.now(),points=[];const frame=()=>{const el=document.querySelector('[data-shopping-id=purchase]'),m=el?.querySelector('.warm-shopping-check');points.push({t:performance.now()-start,moving:el?.dataset.warmShoppingMoving,checked:el?.dataset.warmShoppingChecked,section:el?.closest('#mobile-completed-shopping-items')?'done':'active',transform:m?getComputedStyle(m).transform:null});if(performance.now()-start<1800)requestAnimationFrame(frame);else resolve(points);};requestAnimationFrame(frame);}));await hold.release();await currentDoc(shopping.doc('purchase'),s=>s.data()?.completed===true,'actual completion');await shop(a).locator('#mobile-completed-shopping-items [data-shopping-id="purchase"]').waitFor();await btn(b,'Вернуть в список: QA чай').waitFor();const fs=await frames;results.frames.push(fs);assert.ok(fs.some(x=>x.moving==='true'&&x.checked==='true'&&x.section==='active'));assert.ok(fs.some(x=>x.section==='done'));await a.waitForFunction(()=>document.activeElement?.matches('[data-warm-shopping-toggle]')&&document.activeElement?.closest('[data-shopping-id]')?.getAttribute('data-shopping-id')==='purchase');const stats=await a.evaluate(()=>JSON.parse(localStorage.getItem('family_frequent_purchases_stats_v1')||'{}')['qa чай']);assert.equal(stats.completedCount,1);await shot(a,'shopping-confirmed');state=(await currentDoc(personal[0],s=>s.data()?.telegramState?.digest!==state.digest&&!s.data()?.telegramState?.lease&&/✓ <s>QA чай · 1\.125 л<\/s>/.test(calls.at(-1)?.payload?.text||''),'Telegram confirmed completion')).data().telegramState;assert.match(calls.at(-1).payload.text,/✓ <s>QA чай · 1\.125 л<\/s>/);record('actual held Commit, no pre-ACK check/double event, measured check+move, focus and same Telegram edit',{});
 await b.emulateMedia({reducedMotion:'reduce'});await btn(b,'Вернуть в список: QA чай').click();await currentDoc(shopping.doc('purchase'),s=>s.data()?.completed===false,'restore');await row(b).locator('input[type=checkbox]').waitFor();await row(a).locator('[data-warm-shopping-toggle]').waitFor();assert.equal(await row(b).getAttribute('data-warm-shopping-moving'),'false');state=(await currentDoc(personal[0],s=>s.data()?.telegramState?.digest!==state.digest&&!s.data()?.telegramState?.lease&&/☐ QA чай · 1\.125 л/.test(calls.at(-1)?.payload?.text||''),'Telegram restore')).data().telegramState;assert.match(calls.at(-1).payload.text,/☐ QA чай · 1\.125 л/);record('actual reduced return retains quantity and no duplicate, same message ID',{});
 // Both clients target the same status from the old active row, while A's real Commit is held. B commits first: A retry is idempotent, no second purchase event.
 const hold2=await holdWrite(a,'purchase');await mark(a).click();await hold2.wait();await row(b).locator('input[type=checkbox]').click();const committedB=(await currentDoc(shopping.doc('purchase'),doc=>doc.data()?.completed===true,'B confirmed first')).data();await hold2.release();await a.waitForFunction(()=>document.querySelector('[data-shopping-id=purchase]')?.dataset.warmShoppingMoving==='true');const reduceStart=Date.now();await a.emulateMedia({reducedMotion:'reduce'});await btn(a,'Вернуть в список: QA чай').waitFor();const reduceElapsed=Date.now()-reduceStart;assert.ok(reduceElapsed<260,'live reduced-motion releases confirmed move: '+reduceElapsed);await a.emulateMedia({reducedMotion:'no-preference'});await btn(b,'Вернуть в список: QA чай').waitFor();await a.waitForFunction(()=>!document.querySelector('[data-shopping-id=purchase] [data-warm-shopping-toggle]')?.disabled);assert.equal((await shopping.doc('purchase').get()).data().completedAt,committedB.completedAt);const duplicateStats=await Promise.all([a,b].map(p=>p.evaluate(()=>JSON.parse(localStorage.getItem('family_frequent_purchases_stats_v1')||'{}')['qa чай']?.completedCount||0)));assert.deepEqual(duplicateStats,[1,1]);await btn(b,'Вернуть в список: QA чай').click();await currentDoc(shopping.doc('purchase'),doc=>doc.data()?.completed===false,'restore after simultaneous same-target');await btn(a,'Редактировать товар: QA чай').waitFor();record('two clients targeting same status concurrently preserve one server stamp and one new purchase event; live reduced move released',{reduceElapsed});
 // Stale rename must not overwrite independently acknowledged quantity or completion; explicit stale quantity edit rejects.
 await btn(a,'Редактировать товар: QA чай').click();const edit=a.getByTestId('terra-shopping-editor');await edit.waitFor();await edit.getByPlaceholder('Например: Сыр Российский').fill('QA чай новый');await btn(b,'Увеличить количество: QA чай').click();await currentDoc(shopping.doc('purchase'),s=>s.data()?.amount==='1.625','B new amount');await row(b).locator('input[type=checkbox]').click();await currentDoc(shopping.doc('purchase'),s=>s.data()?.completed===true,'B completed');await btn(edit,'Сохранить изменения').click();await currentDoc(shopping.doc('purchase'),s=>s.data()?.title==='QA чай новый'&&s.data()?.amount==='1.625'&&s.data()?.completed===true,'rename preserves B delta');await btn(b,'Вернуть в список: QA чай новый').click();await currentDoc(shopping.doc('purchase'),s=>s.data()?.completed===false,'restore renamed');await btn(a,'Редактировать товар: QA чай новый').waitFor();
 await btn(a,'Редактировать товар: QA чай новый').click();await edit.waitFor();await edit.getByRole('textbox',{name:'Количество товара'}).fill('0,25');await btn(b,'Увеличить количество: QA чай новый').click();await currentDoc(shopping.doc('purchase'),s=>s.data()?.amount==='2.125','B changed edited field');await btn(edit,'Сохранить изменения').click();await edit.getByRole('alert').filter({hasText:'Товар изменился на другом устройстве. Откройте редактор заново.'}).waitFor();assert.equal((await shopping.doc('purchase').get()).data().amount,'2.125');await a.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Сохранить изменения');for(const [width,height] of [[390,844],[320,700]]){await a.setViewportSize({width,height});await a.waitForTimeout(300);const g=await edit.evaluate(e=>{const err=e.querySelector('[role=alert]'),b=err.getBoundingClientRect(),footer=e.querySelector('[data-terra-dialog-footer]').getBoundingClientRect();return {bounds:[b.left,b.top,b.right,b.bottom],footer:[footer.top,footer.bottom],visible:document.elementFromPoint((b.left+b.right)/2,b.bottom-4)?.closest('[role=alert]')===err,overflow:err.scrollHeight-err.clientHeight};});assert.ok(g.bounds[0]>=0&&g.bounds[2]<=width&&g.bounds[1]>=g.footer[0]&&g.bounds[3]<=g.footer[1]&&g.footer[1]<=height+1&&g.visible&&g.overflow<=1,JSON.stringify(g));await shot(a,'stale-shopping-edit-'+width);}await a.setViewportSize({width:390,height:844});await edit.getByLabel('Закрыть редактор товара').click();await edit.waitFor({state:'hidden'});
 await btn(a,'Редактировать товар: QA чай новый').click();await edit.waitFor();await edit.getByRole('textbox',{name:'Количество товара'}).fill('0,125');await btn(edit,'Сохранить изменения').click();await currentDoc(shopping.doc('purchase'),s=>s.data()?.title==='QA чай новый'&&s.data()?.amount==='0.125','edit exact');await btn(b,'Редактировать товар: QA чай новый').waitFor();record('real stale rename preserves remote completion+quantity, edited-field conflict rejected with full inline alert 320/390, fresh 0.125 save',{});
 await btn(b,'Редактировать товар: QA чай новый').click();const editDesktop=b.getByTestId('terra-shopping-editor');await editDesktop.waitFor();await editDesktop.getByRole('textbox',{name:'Количество товара'}).fill('0,325');await btn(a,'Увеличить количество: QA чай новый').click();await currentDoc(shopping.doc('purchase'),doc=>doc.data()?.amount==='0.625','A changed desktop edited amount');await btn(editDesktop,'Сохранить изменения').click();await editDesktop.getByRole('alert').filter({hasText:'Товар изменился на другом устройстве. Откройте редактор заново.'}).waitFor();await b.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Сохранить изменения');await b.waitForTimeout(300);const desktopAlert=await editDesktop.evaluate(e=>{const err=e.querySelector('[role=alert]'),b=err.getBoundingClientRect(),footer=e.querySelector('[data-terra-dialog-footer]').getBoundingClientRect();return {bounds:[b.left,b.top,b.right,b.bottom],footer:[footer.top,footer.bottom],visible:document.elementFromPoint((b.left+b.right)/2,b.bottom-4)?.closest('[role=alert]')===err,overflow:err.scrollHeight-err.clientHeight};});assert.ok(desktopAlert.bounds[1]>=desktopAlert.footer[0]&&desktopAlert.bounds[3]<=desktopAlert.footer[1]&&desktopAlert.visible&&desktopAlert.overflow<=1,JSON.stringify(desktopAlert));assert.equal((await shopping.doc('purchase').get()).data().amount,'0.625');await shot(b,'stale-shopping-edit-desktop');await btn(editDesktop,'Отмена').click();await editDesktop.waitFor({state:'hidden'});record('desktop edited quantity conflict keeps actual B value and full alert in sticky footer',{desktopAlert});
 const search=shop(b).getByRole('textbox',{name:'Поиск по товарам в семейном списке'});await search.fill('QA убрать');await btn(b,'Очистить купленные товары').click();await btn(b,'Подтвердить удаление 1 купленных товаров').click();await currentDoc(shopping.doc('clear'),s=>!s.exists,'filtered clear');assert.equal((await shopping.doc('keep').get()).exists,true);await search.fill('QA перенести');await btn(b,'В кладовку: QA перенести').click();await currentDoc(shopping.doc('pantry'),s=>!s.exists,'pantry source removed');assert.ok((await stock.get()).docs.some(doc=>doc.data().title==='QA перенести'||doc.data().name==='QA перенести'));await search.fill('');record('actual filtered clear protects hidden bought item, pantry atomic transfer',{});
 await currentDoc(personal[0],s=>!s.data()?.telegramState?.lease&&/QA чай новый · 0\.625 л/.test(calls.at(-1)?.payload?.text||'')&&!/QA убрать|QA перенести/.test(calls.at(-1)?.payload?.text||''),'Telegram latest final list');await pause(1700);const beforeReload=calls.length;await a.reload({waitUntil:'domcontentloaded'});await root(a).waitFor({state:'visible',timeout:60000});await exact(a).waitFor({state:'attached'});await nav(a,'shopping');await shop(a).waitFor({state:'visible'});await pause(2000);assert.equal(calls.length,beforeReload);assert.equal(calls.filter(x=>x.method==='sendMessage').length,1);assert.ok(calls.slice(1).every(x=>x.method==='editMessageText'&&x.payload.message_id===721));record('reload unchanged never resends, one intercepted Telegram message',{});
 // Actual loyalty add/edit+readback, code reveal and privacy scope, no real external scan.
 await nav(a,'services');await nav(b,'services');const service=p=>p.locator('[data-warm-services="true"]');await service(a).locator('[data-service-id=wallet]').click();await service(b).locator('[data-service-id=wallet]').click();const w=p=>p.locator('[data-wallet-root]');await w(a).waitFor();await w(b).waitFor();const card=a.locator('[data-wallet-card=card]');await card.waitFor();assert.match(await card.innerText(),/9876 бонусов/);ensureRatio: {const geom=await card.locator('[data-wallet-code-trigger]').boundingBox();assert.ok(Math.abs(geom.width/geom.height-1.58)<.08,JSON.stringify(geom));}await shot(a,'wallet-grid');await card.locator('[data-wallet-code-trigger]').click();const barcode=a.getByRole('dialog',{name:'Карта лояльности'});await barcode.locator('[data-loyalty-code="code128"]').waitFor();await btn(barcode,'Контрастный режим').click();await shot(a,'wallet-barcode');await a.keyboard.press('Escape');await barcode.waitFor({state:'hidden'});
 await personal[0].set({privacyMode:true},{merge:true});await a.waitForFunction(()=>!document.querySelector('[data-wallet-root]')?.textContent.includes('9876 бонусов'));assert.doesNotMatch(await w(a).innerText(),/9876 бонусов|19%/);await card.locator('[data-wallet-code-trigger]').click();await barcode.waitFor();assert.doesNotMatch(await barcode.innerText(),/9876 бонусов|19%/);await btn(barcode,'Закрыть модальное окно').click();await personal[0].set({privacyMode:false},{merge:true});
 await btn(w(b),'Добавить карту').click();const we=b.getByRole('dialog',{name:'Новая карта'});await we.locator('#wallet-name').fill('QA new loyalty');await we.locator('#wallet-number').fill('99887766');await btn(we,'Добавить в кошелёк').click();const created=(await wallet.where('name','==','QA new loyalty').get()).docs;await w(a).getByRole('button',{name:'Показать код: QA new loyalty',exact:true}).waitFor();const newCard=w(b).locator('[data-wallet-card]').filter({hasText:'QA new loyalty'});await btn(newCard,'Редактировать карту').click();const re=b.getByRole('dialog',{name:'Редактировать карту'});await re.locator('#wallet-name').fill('QA rename loyalty');await btn(re,'Сохранить карту').click();await w(a).getByRole('button',{name:'Показать код: QA rename loyalty',exact:true}).waitFor();await btn(w(b).locator('[data-wallet-card]').filter({hasText:'QA rename loyalty'}),'Удалить карту').click();const del=b.getByRole('alertdialog');await del.waitFor();await btn(del,'Удалить').click();await w(a).getByRole('button',{name:'Показать код: QA rename loyalty',exact:true}).waitFor({state:'hidden'});record('actual wallet save/rename/delete two users, real encoder contrast, private balances absent',{});
 assert.deepEqual(await docs(),ledgerBefore);record('all isolated shopping/wallet/Telegram actions leave authoritative ledger unchanged',{});results.status='PASS';
}catch(error){results.status='FAIL';results.error=String(error);console.error(error);for(const [i,p] of (browser?.contexts().flatMap(c=>c.pages())||[]).entries())await p.screenshot({path:'artifacts/warm-stage9-emulator/failure-'+i+'.png'}).catch(()=>{});throw error;}
finally{if(modifiedRules)await setRules(originalRules).catch(error=>console.error('Temporary emulator rule restoration error',error));await browser?.close();server?.kill('SIGTERM');await deleteApp(admin);await writeFile('artifacts/warm-stage9-emulator/result.json',JSON.stringify(results,null,2));}
