import {localCrudBundle} from './localCrudBundle.mjs';
import {clickIslandRoute,openIslandManual} from './islandNavigation.mjs';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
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
let server,browser;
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
 const page=await browser.newPage({viewport,serviceWorkers:'block',hasTouch:viewport.width<768,timezoneId:'America/Los_Angeles'});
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
 const a=await openUser(users[0],{width:390,height:844});
 const b=await openUser(users[1],{width:1440,height:900});
 let notificationFailure=false;
 try{
  const open=visible(b.getByRole('button',{name:'Уведомления',exact:true}));
  await open.click();
  const modal=b.getByRole('dialog',{name:'Уведомления',exact:true});
  await modal.getByText('Нет уведомлений',{exact:true}).waitFor({state:'visible'});
  assert.equal(await modal.getByRole('button',{name:'Прочитать все',exact:true}).isDisabled(),true);
  await modal.getByRole('button',{name:'Закрыть',exact:true}).focus();
  await b.keyboard.press('Shift+Tab');
  assert.equal(await modal.getByRole('button',{name:'Новые 0',exact:true}).evaluate(el=>document.activeElement===el),true,'Focus must wrap to last control');
  await b.keyboard.press('Tab');
  assert.equal(await modal.getByRole('button',{name:'Закрыть',exact:true}).evaluate(el=>document.activeElement===el),true,'Focus must wrap to first control');
  const unread=modal.getByRole('button',{name:'Новые 0',exact:true});
  await unread.click();
  assert.equal(await unread.getAttribute('aria-pressed'),'true');
  await modal.getByText('Нет новых уведомлений',{exact:true}).waitFor({state:'visible'});
  await modal.getByRole('button',{name:'Закрыть',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  // The dialog is logically closed immediately; wait for its real retained
  // .30s exit owner to detach before asserting a genuinely fresh all filter.
  await b.locator('[data-solis-portal].solis-notification-overlay').waitFor({state:'detached',timeout:2000});
  await open.click();
  await modal.getByText('Нет уведомлений',{exact:true}).waitFor({state:'visible'});
  assert.equal(await modal.getByRole('button',{name:'Все 0',exact:true}).getAttribute('aria-pressed'),'true','Fresh open must reset the actual all filter');
  await modal.getByRole('button',{name:'Закрыть',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  console.log('PASS RC-01 authenticated empty notifications, filter and reopen');
  const nav=b.getByRole('navigation',{name:'Основная навигация',exact:true});
  const tabButton=name=>nav.locator('[data-solis-hub-button="'+(name==='Бюджет'?'finance':'overview')+'"]');
  const tabPanel=id=>b.locator('[data-tab-panel="'+id+'"]');
  async function requireTab(id,name){
   await tabPanel(id).waitFor({state:'visible',timeout:15000});
   await b.locator('[data-solis-shell][data-solis-hub="'+(id==='budget'?'finance':'overview')+'"][data-solis-section="'+(id==='budget'?'dashboard':'overview')+'"][data-solis-active-tab="'+id+'"]').waitFor({state:'visible',timeout:15000});
   await nav.locator('button[aria-current="page"]').filter({visible:true}).and(tabButton(name)).waitFor({state:'visible',timeout:15000});
   assert.equal(await tabButton(name).getAttribute('aria-current'),'page','Expected selected tab '+name);
  }
  async function ensureBudget(){
   await clickIslandRoute(b,'Бюджет');
   await requireTab('budget','Бюджет');
   await tabPanel('overview').waitFor({state:'hidden',timeout:15000});
  }
  // Long-lived test feedback uses the actual Sonner instance from the isolated app bundle.
  // Check both a real modal entry and an actual tab change, without waiting for natural expiry.
  for(const kind of ['error','warning','action']){
   const important='QA feedback '+kind;
   const passive='QA passive '+kind;
   const passiveTab='QA tab passive '+kind;
   const ids=[important,passive,passiveTab];
   const importantToast=b.locator('[data-sonner-toast]').filter({hasText:important});
   const passiveToast=b.locator('[data-sonner-toast]').filter({hasText:passive});
   const passiveTabToast=b.locator('[data-sonner-toast]').filter({hasText:passiveTab});
   let phase='prepare-budget';
   const snapshot=()=>b.evaluate(ids=>window.__budgetCrudTest.feedbackState(ids),ids);
   try{
    await ensureBudget();
    phase='modal';
    await b.evaluate(({kind,important,passive})=>{window.__budgetCrudTest.feedback(kind,important);window.__budgetCrudTest.feedback('success',passive);},{kind,important,passive});
    await importantToast.waitFor({state:'visible'});
    await passiveToast.waitFor({state:'visible'});
    const beforeModal=await snapshot();
    assert.ok(beforeModal.active.includes(important),'Important feedback missing from Sonner store');
    assert.deepEqual(beforeModal.passive,[passive],'Unexpected passive feedback classification before modal entry');
    await open.click();await modal.waitFor({state:'visible'});
    await passiveToast.waitFor({state:'hidden',timeout:1500});
    assert.equal(await importantToast.isVisible(),true,'Important feedback lost on modal entry: '+kind);
    await modal.getByRole('button',{name:'Закрыть',exact:true}).click();await modal.waitFor({state:'hidden'});
    phase='tab-prepare';
    await requireTab('budget','Бюджет');
    await tabPanel('overview').waitFor({state:'hidden',timeout:15000});
    await b.evaluate(id=>window.__budgetCrudTest.feedback('success',id),passiveTab);
    await passiveTabToast.waitFor({state:'visible'});
    const beforeTab=await snapshot();
    assert.ok(beforeTab.active.includes(important),'Important feedback missing before tab change');
    assert.deepEqual(beforeTab.passive,[passiveTab],'Unexpected passive feedback classification before tab change');
    phase='tab-transition';
    assert.equal(await tabButton('Бюджет').getAttribute('aria-current'),'page','Navigation source must be Budget');
    assert.notEqual(await tabButton('Фокус').getAttribute('aria-current'),'page','Navigation target must not already be selected');
    await clickIslandRoute(b,'Фокус');
    await requireTab('overview','Фокус');
    await tabPanel('budget').waitFor({state:'hidden',timeout:15000});
    console.log('PASS F-04 actual Budget to Overview transition '+kind);
    phase='tab-feedback';
    await passiveTabToast.waitFor({state:'hidden',timeout:1500});
    assert.equal(await importantToast.isVisible(),true,'Important feedback lost on tab change: '+kind);
    if(kind==='action')assert.equal(await importantToast.getByRole('button',{name:'Проверить'}).isVisible(),true);
    phase='return-budget';
    await ensureBudget();
   }catch(error){
    const state=await snapshot().catch(()=>null);
    const dom=await b.locator('[data-sonner-toast]').evaluateAll((nodes,ids)=>nodes.flatMap(node=>{
     const title=node.querySelector('[data-title]')?.textContent;
     return ids.includes(title)?[{title,type:node.getAttribute('data-type'),removed:node.getAttribute('data-removed')}]:[];
    }),ids).catch(()=>null);
    const navigation=await b.evaluate(()=>{
     const visible=node=>Boolean(node.getClientRects().length)&&getComputedStyle(node).visibility!=='hidden';
     return {
      selected:[...document.querySelectorAll('nav button[aria-current="page"]')].filter(visible).map(node=>node.getAttribute('aria-label')),
      panels:[...document.querySelectorAll('[data-tab-panel]')].filter(visible).map(node=>node.getAttribute('data-tab-panel'))
     };
    }).catch(()=>null);
    console.error('F-04 feedback diagnostic',JSON.stringify({kind,phase,state,dom,navigation}));
    throw error;
   }finally{
    await b.evaluate(ids=>ids.forEach(id=>window.__budgetCrudTest.clearFeedback(id)),ids);
   }
  }
  console.log('PASS F-04 important error, warning and action feedback survives modal and tab changes');
 }catch(error){
  notificationFailure=true;
  console.error('FAIL RC-01 notifications:',String(error?.message??error).slice(0,500));
  await b.reload({waitUntil:'domcontentloaded'});
  await clickIslandRoute(b,'Бюджет');
  await edit(b,original.note).waitFor({state:'visible',timeout:20000});
 }

 // U + R: rename a bank-imported expense from the second account. Verify
 // the actual Firestore document and the first user's subscribed UI.
 await edit(b,original.note).click();
 await nameField(b).fill('QA переименовано');
 await save(b,true);
 let stored=(await rows.doc(original.id).get()).data();
 assert.equal(stored.note,'QA переименовано');
 for(const key of ['amount','type','category','memberId','userId','date','rawNote'])assert.equal(stored[key],original[key],key);
 await edit(a,'QA переименовано').waitFor({state:'visible',timeout:20000});
 await edit(a,'QA переименовано').click();
 assert.equal(await nameField(a).inputValue(),'QA переименовано');
 await a.getByRole('button',{name:'Закрыть модальное окно'}).click();
 // SDK-level permission rejection: a real authenticated client attempts a write
 // to an unrelated, nonexistent family. No production network or data is involved.
 const deniedFamily='denied-'+randomUUID();
 assert.equal(await a.evaluate(id=>window.__budgetCrudTest.deniedWrite(id),deniedFamily),'permission-denied');
 assert.equal((await db.collection('families').doc(deniedFamily).collection('transactions').doc('qa-denied').get()).exists,false);
 console.log('PASS RC-13 actual denied Firestore write leaves no server document (SDK-level)');
 // Read recovery: a real second-account UI mutation while the first SDK is offline.
 // Restore the original note via the same UI to keep subsequent assertions unchanged.
 await a.evaluate(()=>window.__budgetCrudTest.network(false));
 try{
  await a.context().setOffline(true);
  await a.waitForFunction(()=>navigator.onLine===false);
  await edit(b,'QA переименовано').click();
  await nameField(b).fill('QA восстановление сети');await save(b,true);
  assert.equal((await rows.doc(original.id).get()).data().note,'QA восстановление сети');
 }finally{
  await a.context().setOffline(false);
  await a.evaluate(()=>window.__budgetCrudTest.network(true));
 }
 await edit(a,'QA восстановление сети').waitFor({state:'visible',timeout:30000});
 await edit(b,'QA восстановление сети').click();await nameField(b).fill('QA переименовано');await save(b,true);
 await edit(a,'QA переименовано').waitFor({state:'visible',timeout:30000});
 console.log('PASS RC-02/03 reconnect resubscribes to another account changes without reload');
 // TX-RULE-01: an acknowledged edit followed by the same stale modal callback
 // must not revert the new amount when memorizing a merchant rule. Verify both
 // the original source row and a distinct matching row, so silently skipping
 // historical application cannot satisfy the regression.
 const ruleKey='QARULE'+id.replaceAll('-','').slice(0,12),ruleTitle='QA правило '+ruleKey;
 const sourceRule={...original,id:'rule-source',amount:100,note:'QA исходник '+ruleKey,payee:'QA merchant',rawNote:ruleKey};
 const matchingRule={...original,id:'rule-match',amount:35.27,memberId:'b',userId:users[1].uid,note:'QA другой '+ruleKey,payee:'QA other merchant',rawNote:ruleKey};
 const unmatchedRule={...original,id:'rule-nomatch',amount:99.99,note:'QA не совпадает '+ruleKey,payee:'QA unrelated',rawNote:'QA unrelated'};
 const guardedRule={...original,id:'rule-goal',amount:60,category:'savings',linkedGoalId:'rule-guard-goal',note:'QA перевод '+ruleKey,payee:'QA savings',rawNote:ruleKey};
 await family.collection('goals').doc('rule-guard-goal').set({id:'rule-guard-goal',title:'QA savings goal',currentAmount:60,targetAmount:1000,icon:'wallet',color:'#4A7C59',memberId:'a'});
 for(const row of [sourceRule,matchingRule,unmatchedRule,guardedRule])await rows.doc(row.id).set(row);
 await edit(a,sourceRule.note).waitFor({state:'visible',timeout:20000});
 await edit(a,sourceRule.note).click();
 const ruleEditor=a.getByRole('dialog',{name:'Редактирование операции',exact:true});
 await ruleEditor.getByRole('textbox',{name:'Сумма операции'}).fill('200');
 await nameField(a).fill(ruleTitle);
 const ruleSwitch=ruleEditor.getByRole('checkbox',{name:'Запомнить правило',exact:true});
 await ruleSwitch.locator('..').click();
 assert.equal(await ruleSwitch.isChecked(),true);
 await ruleEditor.getByPlaceholder('Напр: Uber; Магнит; ВкусВилл...').fill(ruleKey);
 const ruleDone=a.locator('[data-sonner-toast]').filter({hasText:'Правило сохранено'}).last().waitFor({state:'visible',timeout:30000});
 await save(a,true);
 await ruleDone; // application must have finished, not just stored the rule

 // Do not sample before the asynchronous rule application completes. A distinct
 // other-account matching fixture must actually be changed on Firestore.
 const deadline=Date.now()+20000;
 let storedRule=null,otherRuleRow=null;
 do{
  const ruleDocs=(await family.collection('rules').get()).docs.filter(doc=>String(doc.data().keyword).toLowerCase()===ruleKey.toLowerCase());
  storedRule=ruleDocs.length===1?ruleDocs[0]:null;
  otherRuleRow=(await rows.doc(matchingRule.id).get()).data();
  if(storedRule&&otherRuleRow?.note===ruleTitle)break;
  await new Promise(resolve=>setTimeout(resolve,150));
 }while(Date.now()<deadline);
 assert.ok(storedRule,'Remembered rule must persist once');
 assert.equal(otherRuleRow?.note,ruleTitle,'Ordinary matching history must really be reclassified');
 assert.equal(storedRule.data().categoryId,'food');
 const sourceAfter=(await rows.doc(sourceRule.id).get()).data();
 assert.equal(sourceAfter.amount,200,'Rule callback must never revert the just-confirmed amount');
 assert.equal(sourceAfter.note,ruleTitle);
 assert.deepEqual(otherRuleRow,{...matchingRule,note:ruleTitle},'Reclassification must not rewrite financial fields or identity');
 assert.deepEqual((await rows.doc(unmatchedRule.id).get()).data(),unmatchedRule,'Nonmatching operation must stay byte-equivalent');
 assert.deepEqual((await rows.doc(guardedRule.id).get()).data(),guardedRule,'A goal transfer stays unchanged');
 assert.equal((await family.collection('goals').doc('rule-guard-goal').get()).data().currentAmount,60);
 await a.reload({waitUntil:'domcontentloaded'});
 await clickIslandRoute(a,'Бюджет');
 await a.waitForFunction(title=>Array.from(document.querySelectorAll('button')).some(el=>el.getClientRects().length&&el.getAttribute('aria-label')==='Редактировать операцию: '+title&&/200(?:[,.]00)?/.test(el.textContent)),ruleTitle,{timeout:30000});
 console.log('PASS TX-RULE-01 remembered rule preserves acknowledged amount, other history, goal and reload');
 // Dispose emulator-only fixture rows/rule and goal to keep the pre-existing
 // remaining CRUD scenario counts deterministic.
 await Promise.all([sourceRule,matchingRule,unmatchedRule,guardedRule].map(row=>rows.doc(row.id).delete()));
 await storedRule.ref.delete();
 await family.collection('goals').doc('rule-guard-goal').delete();
 // TX-RULE-02: deterministic stale-candidate race against the actual signed-in
 // write helper. Admin emulator only sets/changes test rows, never performs the
 // operation under test; the bridge uses the production helper and SDK rules.
 const raceKey=ruleKey+'RACE',raceTitle='QA правило гонки '+raceKey;
 const raceRule={id:'rule-race',keyword:raceKey,categoryId:'food',cleanName:raceTitle};
 const raceScope={familyId:fid,uid:users[0].uid,memberId:'a',policy:'family',displayScope:'all'};
 const raceRows=['changed','deleted','mismatch','ordinary','peer','linked'].map(tag=>({...original,id:'rule-race-'+tag,amount:20.55,note:'QA race '+tag,rawNote:raceKey,...(tag==='peer'?{memberId:'b',userId:users[1].uid}:{}),...(tag==='linked'?{linkedExpenseId:'qa-bill-id'}:{})}));
 for(const row of raceRows)await rows.doc(row.id).set(row);
 const ruleAppend=await a.evaluate(args=>window.__budgetCrudTest.learnedRuleAppend(args),[raceScope,raceRule]);assert.deepEqual(ruleAppend,{ok:true});
 const [raceChanged,raceDeleted,raceMismatch,raceOrdinary,racePeer,raceLinked]=raceRows;
 await rows.doc(raceChanged.id).update({amount:200.11});
 await rows.doc(raceDeleted.id).delete();
 await rows.doc(raceMismatch.id).update({rawNote:'merchant no longer matches'});
 const candidateIds=raceRows.map(row=>row.id);
 const raceResult=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...raceScope,displayScope:'own',rule:raceRule,candidateIds});
 assert.deepEqual(raceResult,{ok:true,result:{changed:2,unchanged:1,missing:1,skipped:2,denied:0,unprocessed:0}});
 assert.deepEqual((await rows.doc(raceChanged.id).get()).data(),{...raceChanged,amount:200.11,note:raceTitle});
 assert.equal((await rows.doc(raceDeleted.id).get()).exists,false);
 assert.deepEqual((await rows.doc(raceMismatch.id).get()).data(),{...raceMismatch,rawNote:'merchant no longer matches'});
 assert.deepEqual((await rows.doc(raceOrdinary.id).get()).data(),{...raceOrdinary,note:raceTitle});
 assert.deepEqual((await rows.doc(racePeer.id).get()).data(),racePeer,'A personal display candidate cannot expand onto a peer row');
 assert.deepEqual((await rows.doc(raceLinked.id).get()).data(),raceLinked,'Explicitly linked obligation metadata must remain untouched');
 // Binding checks must be exercised while the exact remembered rule still
 // exists and the candidate would change under a legitimate shared intent.
 assert.deepEqual((await family.collection('rules').doc(raceRule.id).get()).data(),raceRule);
 const badScope=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...raceScope,memberId:'b',rule:raceRule,candidateIds:[racePeer.id]});
 assert.deepEqual(badScope,{ok:true,result:{changed:0,unchanged:0,missing:0,skipped:0,denied:1,unprocessed:0}});
 assert.deepEqual((await rows.doc(racePeer.id).get()).data(),racePeer,'A valid rule must not authorize someone else’s member binding');
 const badActor=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...raceScope,uid:users[1].uid,memberId:'b',rule:raceRule,candidateIds:[racePeer.id]});
 assert.equal(badActor.ok,false);assert.match(badActor.message,/Область бюджета изменилась/);
 assert.deepEqual((await rows.doc(racePeer.id).get()).data(),racePeer,'A valid rule must not authorize a mismatched authenticated UID');
 // The same peer is genuinely eligible in the verified shared policy. An
 // explicit positive control prevents blanket denial from passing either check.
 const legitimate=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...raceScope,rule:raceRule,candidateIds:[racePeer.id]});
 assert.deepEqual(legitimate,{ok:true,result:{changed:1,unchanged:0,missing:0,skipped:0,denied:0,unprocessed:0}});
 assert.deepEqual((await rows.doc(racePeer.id).get()).data(),{...racePeer,note:raceTitle});
 await rows.doc(racePeer.id).set(racePeer); // reset isolated fixture to independently test removal
 await family.collection('rules').doc(raceRule.id).delete();
 const outdated=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...raceScope,rule:raceRule,candidateIds:[racePeer.id]});
 assert.deepEqual(outdated,{ok:true,result:{changed:0,unchanged:0,missing:0,skipped:0,denied:1,unprocessed:0}});
 assert.deepEqual((await rows.doc(racePeer.id).get()).data(),racePeer,'A removed rule cannot silently update history');
 await Promise.all(raceRows.map(row=>rows.doc(row.id).delete()));
 console.log('PASS TX-RULE-02 authoritative race, missing target, own scope, valid rule binding, removed rule and linked row');
 // TX-RULE-03 uses a separate personal-policy fixture, not a policy mutation
 // of the UI family. Only disposable emulator data is provisioned by Admin.
 const personalFamily=db.collection('families').doc('rule-private-'+id);
 const privateRows=personalFamily.collection('transactions');
 const privateScope={...raceScope,familyId:personalFamily.id,policy:'personal',displayScope:'own'};
 const privateRule={...raceRule,id:'private-rule'};
 const privateOwn={...raceChanged,id:'private-own',note:'QA private own',amount:83.21};
 const privatePeer={...racePeer,id:'private-peer',note:'QA private peer'};
 await personalFamily.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'QA private rules',budgetPolicy:'personal'});
 for(const [i,u] of users.entries())await personalFamily.collection('members').doc(i?'b':'a').set({id:i?'b':'a',userId:u.uid,name:i?'QA B':'QA A',color:'#4A7C59',isAdmin:!i});
 await personalFamily.collection('categories').doc('food').set({id:'food',label:'Продукты',color:'#4A7C59',icon:'tag',transactionType:'expense'});
 await privateRows.doc(privateOwn.id).set(privateOwn);await privateRows.doc(privatePeer.id).set(privatePeer);
 const privateAppend=await a.evaluate(args=>window.__budgetCrudTest.learnedRuleAppend(args),[privateScope,privateRule]);assert.deepEqual(privateAppend,{ok:true});
 const rulePrivateRef=personalFamily.collection('members').doc(users[0].uid).collection('rules').doc(privateRule.id);
 assert.deepEqual((await rulePrivateRef.get()).data(),privateRule);assert.equal((await personalFamily.collection('rules').doc(privateRule.id).get()).exists,false);
 const privateWrongPolicy=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...privateScope,policy:'family',displayScope:'all',rule:privateRule,candidateIds:[privateOwn.id]});
 assert.deepEqual(privateWrongPolicy,{ok:true,result:{changed:0,unchanged:0,missing:0,skipped:0,denied:1,unprocessed:0}});
 assert.deepEqual((await privateRows.doc(privateOwn.id).get()).data(),privateOwn);
 const privateDenied=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...privateScope,rule:privateRule,candidateIds:[privateOwn.id,privatePeer.id]});
 assert.deepEqual(privateDenied,{ok:true,result:{changed:0,unchanged:0,missing:0,skipped:0,denied:2,unprocessed:0}});
 assert.deepEqual((await privateRows.doc(privateOwn.id).get()).data(),privateOwn,'Denied private batch cannot partially write its allowed row');assert.deepEqual((await privateRows.doc(privatePeer.id).get()).data(),privatePeer);
 const privateSuccess=await a.evaluate(input=>window.__budgetCrudTest.learnedRuleApply(input),{...privateScope,rule:privateRule,candidateIds:[privateOwn.id]});
 assert.deepEqual(privateSuccess,{ok:true,result:{changed:1,unchanged:0,missing:0,skipped:0,denied:0,unprocessed:0}});
 assert.deepEqual((await privateRows.doc(privateOwn.id).get()).data(),{...privateOwn,note:raceTitle});assert.deepEqual((await privateRows.doc(privatePeer.id).get()).data(),privatePeer);
 // In the same independent private-policy fixture, the authenticated ordinary
 // editor must allow its actual owner but never the private peer's record.
 const privateEditScope={uid:users[0].uid,actorMemberId:'a',policy:'personal',displayScope:'own'};
 const privateOwnNow={...privateOwn,note:raceTitle};
 const privatePeerEdit=await a.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionEdit(input),{familyId:personalFamily.id,next:{...privatePeer,amount:999},expected:privatePeer,subcategoryTouched:false,scope:privateEditScope});
 assert.equal(privatePeerEdit.ok,false);assert.deepEqual((await privateRows.doc(privatePeer.id).get()).data(),privatePeer);
 const privateOwnEdit=await a.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionEdit(input),{familyId:personalFamily.id,next:{...privateOwnNow,amount:84.22},expected:privateOwnNow,subcategoryTouched:false,scope:privateEditScope});
 assert.deepEqual(privateOwnEdit,{ok:true});assert.deepEqual((await privateRows.doc(privateOwn.id).get()).data(),{...privateOwnNow,amount:84.22});
 console.log('PASS TX-EDIT-03 actual private own ordinary edit and denied peer, exact readback');
 // Future manual marks: check the authenticated personal writer against actual
 // authoritative emulator storage, including historical mismatch removal.
 const futureMonth=await a.evaluate(()=>{const d=new Date();const n=new Date(d.getFullYear(),d.getMonth()+1,1);return n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');});
 const futureBill={id:'future-bill',name:'QA future linked',amount:100,day:15,remind:false,memberId:'a',linkedDebtId:'future-debt'};
 const futureRegular={id:'future-regular',name:'QA future regular',amount:30,day:5,remind:false,memberId:'a'};
 const futureLoan={id:'future-debt',name:'QA mismatch loan',totalAmount:1000,currentBalance:500,monthlyPayment:200,color:'#4A7C59',memberId:'a',linkedExpenseId:futureBill.id};
 const personalCfg=personalFamily.collection('members').doc(users[0].uid).collection('config').doc('settings');
 const futureLoanRef=personalFamily.collection('debts').doc(futureLoan.id);
 const futureInitial={personalMandatoryExpenses:[futureBill,futureRegular],personalManualPaidExpenses:{[futureMonth]:[futureBill.id]}};
 await personalCfg.set(futureInitial);await futureLoanRef.set(futureLoan);
 const futureExpected={mandatoryExpenses:futureInitial.personalMandatoryExpenses,manualPaidExpenses:futureInitial.personalManualPaidExpenses};
 const futurePatch=ids=>({mandatoryExpenses:futureInitial.personalMandatoryExpenses,manualPaidExpenses:{[futureMonth]:ids}});
 const futureInvoke=(ids,changes=[])=>a.evaluate(args=>window.__budgetCrudTest.personalMandatoryPayment(args),[personalFamily.id,users[0].uid,'a',futurePatch(ids),changes,futureExpected]);
 const futureDenied=await futureInvoke([futureBill.id,futureRegular.id],[{id:futureLoan.id,changes:{currentBalance:400},expected:futureLoan}]);
 assert.equal(futureDenied.ok,false);assert.match(futureDenied.message,/Будущий период/);
 assert.deepEqual((await personalCfg.get()).data(),futureInitial);assert.deepEqual((await futureLoanRef.get()).data(),futureLoan);
 const genericDenied=await a.evaluate(args=>window.__budgetCrudTest.genericSettingsPatch(args),[personalFamily.id,users[0].uid,{personalManualPaidExpenses:{[futureMonth]:[futureBill.id,futureRegular.id]}}]);
 assert.equal(genericDenied.ok,false);assert.match(genericDenied.message,/Будущий период/);
 const directRemovalDenied=await a.evaluate(args=>window.__budgetCrudTest.personalMandatoryPayment(args),[personalFamily.id,users[0].uid,'a',futurePatch([]),[{id:futureLoan.id,changes:{currentBalance:400}}]]);
 assert.equal(directRemovalDenied.ok,false);assert.match(directRemovalDenied.message,/отдельно от изменения долга/);
 assert.deepEqual((await personalCfg.get()).data(),futureInitial);assert.deepEqual((await futureLoanRef.get()).data(),futureLoan);
 assert.deepEqual(await futureInvoke([futureBill.id]),{ok:true});
 assert.deepEqual(await a.evaluate(args=>window.__budgetCrudTest.personalMandatoryPayment(args),[personalFamily.id,users[0].uid,'a',futurePatch([]),[{id:futureLoan.id,changes:{}}]]),{ok:true});
 assert.deepEqual((await personalCfg.get()).data(),{...futureInitial,personalManualPaidExpenses:{[futureMonth]:[]}});
 assert.deepEqual((await futureLoanRef.get()).data(),futureLoan);
 await personalCfg.delete();await futureLoanRef.delete();
 console.log('PASS FUTURE-PAYMENT-01 authenticated personal future addition rejected, unchanged/removal exact server readback');
 // Cleanup only this synthetic fixture. No main fixture identity is changed.
 await Promise.all([privateRows.doc(privateOwn.id).delete(),privateRows.doc(privatePeer.id).delete(),rulePrivateRef.delete(),personalFamily.collection('categories').doc('food').delete(),personalFamily.collection('members').doc('a').delete(),personalFamily.collection('members').doc('b').delete()]);
 await personalFamily.delete();
 console.log('PASS TX-RULE-03 actual private policy/own rule, denied mixed peer batch, positive own write and exact server readback');
 // TX-EDIT-01: actual two-user drawers open the same immutable snapshot.
 // Use a local calendar-only legacy day; changing the amount/name must never
 // translate it to a UTC timestamp or implicitly clear historical metadata.
 const dateOnly=await a.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');});
 const staleRow={...original,id:'stale-edit',amount:100,note:'QA stale drawer',payee:'BANK Merchant untouched',rawNote:'  BANK Original untouched  ',date:dateOnly,category:'qa-edit-leaf',subcategory:'Legacy leaf',bankMeta:{untouched:true}};
 await family.collection('categories').doc('qa-edit-leaf').set({id:'qa-edit-leaf',label:'QA leaf',parentId:'food',icon:'tag',color:'#4A7C59',transactionType:'expense'});
 await rows.doc(staleRow.id).set(staleRow);
 for(const page of [a,b])await edit(page,staleRow.note).waitFor({state:'visible',timeout:30000});
 await edit(a,staleRow.note).click();await nameField(a).fill('QA unsaved stale draft');
 await edit(b,staleRow.note).click();await b.getByRole('textbox',{name:'Сумма операции'}).fill('200');await save(b,true);
 let newer=(await rows.doc(staleRow.id).get()).data();
 assert.equal(newer.amount,200);assert.equal(newer.payee,staleRow.payee);assert.equal(newer.rawNote,staleRow.rawNote);assert.equal(newer.date,dateOnly);assert.equal(newer.subcategory,'Legacy leaf');assert.deepEqual(newer.bankMeta,staleRow.bankMeta);
 const staleDialog=a.getByRole('dialog',{name:'Редактирование операции',exact:true});
 await staleDialog.getByRole('button',{name:'Сохранить изменения',exact:true}).click();
 await staleDialog.getByRole('alert').filter({hasText:'Операция изменилась. Откройте её заново.'}).waitFor({state:'visible',timeout:20000});
 assert.equal(await nameField(a).inputValue(),'QA unsaved stale draft');assert.equal(await staleDialog.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'100');
 assert.deepEqual((await rows.doc(staleRow.id).get()).data(),newer,'Stale drawer may not overwrite newer server row');
 await staleDialog.getByRole('button',{name:'Закрыть модальное окно'}).click();
 await staleDialog.getByRole('button',{name:'Отменить ввод',exact:true}).click();await staleDialog.waitFor({state:'hidden',timeout:20000});
 // The fresh desktop drawer explicitly selects the root category. Ordinary
 // amount-only edit above preserved the legacy subcategory, explicit select
 // removes that field from Firestore rather than leaving stale text behind.
 await edit(b,staleRow.note).click();
 const fresh=b.getByRole('dialog',{name:'Редактирование операции',exact:true});
 assert.equal(await fresh.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'200');
 await fresh.getByRole('button',{name:'Выбрать категорию'}).click();
 const choose=b.getByRole('dialog',{name:'Выбор категории',exact:true});
 const foodParent=choose.getByRole('button',{name:'Продукты',exact:true});
 // The selected leaf must auto-expand its parent on open. Do not toggle a
 // transient collapsed aria state while React initializes the accordion:
 // Playwright's stability wait can otherwise click after it has expanded.
 await foodParent.and(choose.locator('[aria-expanded="true"]')).waitFor({state:'visible',timeout:20000});
 const selectedLeaf=choose.getByRole('button',{name:/^QA leaf/});
 assert.equal(await selectedLeaf.getAttribute('aria-pressed'),'true','The original leaf must remain selected on open');
 const rootCategory=choose.getByRole('button',{name:/Все расходы \(Продукты\)/});
 await rootCategory.click();
 assert.equal(await rootCategory.getAttribute('aria-pressed'),'true','Explicit parent selection must be active before confirmation');
 await choose.getByRole('button',{name:'Подтвердить выбор',exact:true}).click();
 await choose.waitFor({state:'hidden',timeout:20000});await save(b,true);
 newer=(await rows.doc(staleRow.id).get()).data();
 assert.equal(newer.category,'food');assert.equal(Object.hasOwn(newer,'subcategory'),false);assert.equal(newer.amount,200);assert.equal(newer.payee,staleRow.payee);assert.equal(newer.rawNote,staleRow.rawNote);assert.equal(newer.date,dateOnly);assert.deepEqual(newer.bankMeta,staleRow.bankMeta);
 await a.reload({waitUntil:'domcontentloaded'});await clickIslandRoute(a,'Бюджет');await edit(a,staleRow.note).waitFor({state:'visible',timeout:30000});await edit(a,staleRow.note).click();
 assert.equal(await a.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'200');assert.equal(await a.getByLabel('Дата операции',{exact:true}).inputValue(),dateOnly);await a.getByRole('button',{name:'Закрыть модальное окно'}).click();
 console.log('PASS TX-EDIT-01 stale concurrent drawer retains draft; fresh explicit parent removal preserves date and metadata after reload');
 // TX-EDIT-02: actual authenticated write helper with wrong UID/member or
 // narrow personal display must reject a valid ordinary peer-row edit while
 // the row remains eligible for a legitimate shared edit.
 const editInput={familyId:fid,next:{...newer,amount:201},expected:newer,subcategoryTouched:false,scope:{uid:users[0].uid,actorMemberId:'a',policy:'family',displayScope:'all'}};
 const wrongMember=await a.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionEdit(input),{...editInput,scope:{...editInput.scope,actorMemberId:'b'}});assert.equal(wrongMember.ok,false);assert.match(wrongMember.message,/Профиль или режим изменился/);
 const wrongUid=await a.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionEdit(input),{...editInput,scope:{...editInput.scope,uid:users[1].uid,actorMemberId:'b'}});assert.equal(wrongUid.ok,false);
 const hiddenPeerAsB=await b.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionEdit(input),{...editInput,scope:{uid:users[1].uid,actorMemberId:'b',policy:'family',displayScope:'own'}});assert.equal(hiddenPeerAsB.ok,false);assert.match(hiddenPeerAsB.message,/только собственные/);
 assert.deepEqual((await rows.doc(staleRow.id).get()).data(),newer);
 const validPeer=await b.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionEdit(input),{...editInput,scope:{uid:users[1].uid,actorMemberId:'b',policy:'family',displayScope:'all'}});assert.deepEqual(validPeer,{ok:true});
 assert.deepEqual((await rows.doc(staleRow.id).get()).data(),{...newer,amount:201});
 await rows.doc(staleRow.id).delete();await family.collection('categories').doc('qa-edit-leaf').delete();
 // Actual legacy null and absent bank fields survive an unrelated drawer edit.
 for(const variant of ['absent','null']){
  const legacy={...original,id:'legacy-bank-'+variant,note:'QA legacy bank '+variant,amount:87.45};
  if(variant==='absent'){delete legacy.payee;delete legacy.rawNote;}else{legacy.payee=null;legacy.rawNote=null;}
  await rows.doc(legacy.id).set(legacy);
  await edit(a,legacy.note).waitFor({state:'visible',timeout:30000});await edit(a,legacy.note).click();
  await a.getByRole('textbox',{name:'Сумма операции'}).fill('88.45');await save(a,true);
  assert.deepEqual((await rows.doc(legacy.id).get()).data(),{...legacy,amount:88.45});
  await rows.doc(legacy.id).delete();
 }

 const malformed={...original,id:'legacy-negative',amount:-100,note:'QA legacy negative'};await rows.doc(malformed.id).set(malformed);
 await edit(a,malformed.note).waitFor({state:'visible',timeout:30000});await edit(a,malformed.note).click();await nameField(a).fill('QA do not silently repair sign');
 const malformedDialog=a.getByRole('dialog',{name:'Редактирование операции',exact:true});await malformedDialog.getByRole('button',{name:'Сохранить изменения',exact:true}).click();
 await malformedDialog.getByRole('alert').filter({hasText:'Исходные данные операции требуют сверки.'}).waitFor({state:'visible',timeout:20000});assert.deepEqual((await rows.doc(malformed.id).get()).data(),malformed);
 await malformedDialog.getByRole('button',{name:'Закрыть модальное окно'}).click();await malformedDialog.getByRole('button',{name:'Отменить ввод',exact:true}).click();await malformedDialog.waitFor({state:'hidden'});await rows.doc(malformed.id).delete();
 console.log('PASS TX-EDIT-02 actual wrong member/UID/own scope denial, joint positive control and legacy sign fail closed');
 {
 // TX-GOAL-01 actual drawer: the UI cannot silently bind an orphaned
 // historical transfer to the first/latest available goal. A declined edit
 // must leave the raw row unchanged. Use a valid expense category, with
 // the legacy savings classification carried by the original note.
 const orphanDialogRow={...original,id:'qa-goal-ui-orphan',amount:20,note:'QA перевод в копилку (без связи)'};
 await rows.doc(orphanDialogRow.id).set(orphanDialogRow);
 const uiGoalsBefore=(await family.collection('goals').get()).docs.map(d=>[d.id,d.data()]);
 await edit(a,orphanDialogRow.note).waitFor({state:'visible',timeout:30000});await edit(a,orphanDialogRow.note).click();
 const orphanDialog=a.getByRole('dialog',{name:'Редактирование операции',exact:true});
 await orphanDialog.getByRole('textbox',{name:'Сумма операции'}).fill('50');
 await orphanDialog.getByRole('button',{name:'Сохранить изменения',exact:true}).click();
 await orphanDialog.getByRole('alert').filter({hasText:'Перевод не привязан к накопительной цели. Сначала выполните сверку.'}).waitFor({state:'visible',timeout:20000});
 assert.deepEqual((await rows.doc(orphanDialogRow.id).get()).data(),orphanDialogRow);
 assert.deepEqual((await family.collection('goals').get()).docs.map(d=>[d.id,d.data()]),uiGoalsBefore);
 await orphanDialog.getByRole('button',{name:'Закрыть модальное окно'}).click();
 await orphanDialog.getByRole('button',{name:'Отменить ввод',exact:true}).click();
 await orphanDialog.waitFor({state:'hidden'});await rows.doc(orphanDialogRow.id).delete();
 console.log('PASS TX-GOAL-01 actual drawer orphaned goal edit rejected without new link or balance write');

 // TX-GOAL-02/03: isolated household with disposable real auth users.
 // The UI's own display guard alone is not authoritative. Exercise the
 // same exact SDK mutation wrappers through the guarded QA-only browser
 // harness. The actual Firestore rules and transaction execute; Admin
 // is used only to set fixtures, simulate peer changes and read back.
 // Direct wrapper access is necessary to submit an otherwise hidden
 // goal target or deliberately collide a new-goal ID. No production data.
 const goalFamily=db.collection('families').doc('goal-write-qa-'+id);
 const goalRows=goalFamily.collection('transactions'),goalRecords=goalFamily.collection('goals');
 await goalFamily.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'QA goal mutation',budgetPolicy:'family'});
 for(const [i,u] of users.entries())await goalFamily.collection('members').doc(i?'b':'a').set({id:i?'b':'a',userId:u.uid,name:i?'QA B':'QA A',color:'#4A7C59',isAdmin:!i});
 const ownerScope={uid:users[0].uid,actorMemberId:'a',policy:'family',displayScope:'own'};
 const jointScope={...ownerScope,displayScope:'all'};
 const peerScope={uid:users[1].uid,actorMemberId:'b',policy:'family',displayScope:'all'};
 const expectedGoal={id:'existing-goal',memberId:'a',title:'QA goal',targetAmount:5000,currentAmount:700,color:'#4A7C59',icon:'wallet'};
 const goalRef=goalRecords.doc(expectedGoal.id);
 const linked={...original,id:'qa-linked',category:'savings',linkedGoalId:expectedGoal.id,amount:20,note:'QA explicit goal'};
 const linkedRef=goalRows.doc(linked.id);
 const fresh={...linked,id:'qa-new',amount:10,note:'QA new explicit contribution'};
 const freshRef=goalRows.doc(fresh.id);
 const goalEdit=(expected,next,scope=ownerScope,goal=expectedGoal,allowNewGoal=false,page=a)=>page.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionEdit(input),{familyId:goalFamily.id,expected,next,scope,subcategoryTouched:false,goal,allowNewGoal});
 const goalAdd=(next=fresh,scope=ownerScope,goal=expectedGoal,allowNewGoal=false,page=a)=>page.evaluate(input=>window.__budgetCrudTest.ordinaryTransactionAdd(input),{familyId:goalFamily.id,next,scope,goal,allowNewGoal});
 const rejectGoal=(result,message)=>{assert.equal(result.ok,false);assert.match(result.message,message);};
 await linkedRef.set(linked);await goalRef.set(expectedGoal);
 // Another household member now owns the formerly own goal. Stale caller
 // goal object is deliberately provided; only the live server doc counts.
 const reassigned={...expectedGoal,memberId:'b'};await goalRef.set(reassigned);
 rejectGoal(await goalEdit(linked,{...linked,amount:50}),/недоступна в текущем режиме/);
 rejectGoal(await goalAdd(),/недоступна в текущем режиме/);
 assert.deepEqual((await linkedRef.get()).data(),linked);assert.deepEqual((await goalRef.get()).data(),reassigned);assert.equal((await freshRef.get()).exists,false);
 // A real second authenticated joint user may edit the explicit linkage.
 const changed={...linked,amount:50};
 assert.deepEqual(await goalEdit(linked,changed,peerScope,expectedGoal,false,b),{ok:true});
 assert.deepEqual((await linkedRef.get()).data(),changed);assert.deepEqual((await goalRef.get()).data(),{...reassigned,currentAmount:730});
 assert.deepEqual(await goalAdd(fresh,jointScope),{ok:true});
 assert.deepEqual((await freshRef.get()).data(),fresh);assert.deepEqual((await goalRef.get()).data(),{...reassigned,currentAmount:740});
 // Once explicitly reassigned back, positive own mode is allowed.
 const ownNow={...expectedGoal,currentAmount:740};await goalRef.set(ownNow);
 const ownEdit={...changed,amount:45};assert.deepEqual(await goalEdit(changed,ownEdit),{ok:true});
 const ownAdded={...fresh,id:'qa-own-new',amount:5};assert.deepEqual(await goalAdd(ownAdded),{ok:true});
 assert.deepEqual((await linkedRef.get()).data(),ownEdit);assert.deepEqual((await goalRows.doc(ownAdded.id).get()).data(),ownAdded);
 assert.deepEqual((await goalRef.get()).data(),ownNow);
 // Joint explicit legacy shared goal without memberId is still legal.
 const shared={...ownNow};delete shared.memberId;await goalRef.set(shared);
 const jointEdit={...ownEdit,amount:46};assert.deepEqual(await goalEdit(ownEdit,jointEdit,jointScope),{ok:true});
 assert.deepEqual((await linkedRef.get()).data(),jointEdit);assert.deepEqual((await goalRef.get()).data(),{...shared,currentAmount:741});
 console.log('PASS TX-GOAL-02 real authenticated SDK own-scope reassigned goal denied; valid explicit own, joint peer and legacy shared writes confirmed');

 // Malformed balances, malformed links and sub-kopeck amounts cannot be
 // erased or coerced into a new current balance by either scoped wrapper.
 const broken={...ownNow,currentAmount:'unknown'};await goalRef.set(broken);
 const deniedAdd={...fresh,id:'qa-never-created'};
 rejectGoal(await goalEdit(jointEdit,{...jointEdit,amount:55}),/Некорректный остаток/);
 rejectGoal(await goalAdd(deniedAdd),/Некорректный остаток/);
 assert.deepEqual((await linkedRef.get()).data(),jointEdit);assert.deepEqual((await goalRef.get()).data(),broken);assert.equal((await goalRows.doc(deniedAdd.id).get()).exists,false);
 await goalRef.set(ownNow);
 const missingLink={...jointEdit,id:'qa-orphan'};delete missingLink.linkedGoalId;
 const missingLinkRef=goalRows.doc(missingLink.id);await missingLinkRef.set(missingLink);
 rejectGoal(await goalEdit(missingLink,{...missingLink,linkedGoalId:expectedGoal.id,amount:50}),/не привязан к накопительной цели/);
 assert.deepEqual((await missingLinkRef.get()).data(),missingLink);assert.deepEqual((await goalRef.get()).data(),ownNow);
 const invalidAmount={...jointEdit,id:'qa-invalid-amount',amount:20.001};const invalidRef=goalRows.doc(invalidAmount.id);await invalidRef.set(invalidAmount);
 rejectGoal(await goalEdit(invalidAmount,{...invalidAmount,amount:20}),/Некорректная сумма или связь/);
 rejectGoal(await goalAdd({...deniedAdd,amount:0.0000000001}),/Проверьте сумму/);
 assert.deepEqual((await invalidRef.get()).data(),invalidAmount);assert.deepEqual((await goalRef.get()).data(),ownNow);assert.equal((await goalRows.doc(deniedAdd.id).get()).exists,false);
 // A missing formerly existing target cannot be recreated from a stale
 // caller object. Authorized new creation is subject to distinct collision
 // semantics and permits a valid new explicit goal only once.
 rejectGoal(await goalAdd(deniedAdd,ownerScope,expectedGoal,true),/уже существует/);
 assert.deepEqual((await goalRef.get()).data(),ownNow);assert.equal((await goalRows.doc(deniedAdd.id).get()).exists,false);
 const newGoal={...expectedGoal,id:'qa-new-goal',currentAmount:0};
 const newGoalRef=goalRecords.doc(newGoal.id);
 const newTransfer={...deniedAdd,linkedGoalId:newGoal.id,amount:20};
 rejectGoal(await goalAdd(newTransfer,ownerScope,newGoal,false),/удалена другим пользователем/);
 assert.equal((await newGoalRef.get()).exists,false);assert.equal((await goalRows.doc(newTransfer.id).get()).exists,false);
 assert.deepEqual(await goalAdd(newTransfer,ownerScope,newGoal,true),{ok:true});
 assert.deepEqual((await newGoalRef.get()).data(),{...newGoal,currentAmount:20});
 assert.deepEqual((await goalRows.doc(newTransfer.id).get()).data(),newTransfer);
 console.log('PASS TX-GOAL-03 real authenticated SDK malformed or orphaned records retained; new goal ID conflict, missing target and genuine new goal verified');
 }

 // C + R: create a new expense on mobile and confirm it in the other session.
 await openIslandManual(a);
 await heading(a,'Новая операция').waitFor({state:'visible'});
 const form=a.getByRole('dialog',{name:'Новая операция'});
 const amount=form.getByRole('textbox',{name:'Сумма операции'});
 // Regression: YYYY-MM-DD must not be interpreted as UTC by the editor.
 // Both authenticated browsers use the same negative UTC offset.
 assert.equal(await a.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone),'America/Los_Angeles');
 const localDay=(page,value)=>page.evaluate(value=>{
  const d=value?new Date(value):new Date();
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 },value);
 const selectedDay=await localDay(a,null);
 const dateField=form.getByLabel('Дата операции',{exact:true});
 await dateField.fill(selectedDay);
 assert.equal(await dateField.inputValue(),selectedDay);
 const displayDate=await a.evaluate(day=>new Date(day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}),selectedDay);
 await dateField.locator('..').getByText(displayDate,{exact:true}).waitFor({state:'visible'});
 await nameField(a).fill('QA новая операция');
 // Malformed pasted text must never silently become a different valid amount.
 const countBefore=(await rows.get()).size;
 for(const invalid of ['12abc','0x10','1e3','1.234','0','1/1000','0.004+0']){
  await amount.fill(invalid);
  assert.equal(await amount.inputValue(),invalid,'Invalid input must remain visible for correction');
  await form.getByRole('button',{name:'Добавить операцию',exact:true}).click();
  await form.getByRole('alert').waitFor({state:'visible'});
  assert.equal(await nameField(a).inputValue(),'QA новая операция');
  assert.equal((await rows.get()).size,countBefore,'Invalid amount created a record');
 }
 await amount.fill('45,67');
 // Offline before submit: no request, no persisted mutation, preserve open form.
 await a.context().setOffline(true);
 try{
  await a.waitForFunction(()=>navigator.onLine===false);
  await form.getByRole('button',{name:'Добавить операцию',exact:true}).click();
  await form.getByRole('alert').filter({hasText:'Операция не отправлена'}).waitFor({state:'visible'});
  assert.equal(await amount.inputValue(),'45,67');
  assert.equal(await nameField(a).inputValue(),'QA новая операция');
  assert.equal((await rows.get()).size,countBefore,'Offline preflight must not write');
 }finally{
  await a.context().setOffline(false);
 }
 await a.waitForFunction(()=>navigator.onLine===true);
 // Connectivity alone does not establish a confirmed family/financial read.
 // D03 intentionally exposes no cached member identity while the snapshot is stale.
 // Keep the SAME open draft until both authoritative UI gates recover.
 await a.locator('[data-financial-state]').filter({visible:true}).waitFor({state:'hidden',timeout:30000});
 const confirmedAssignee=form.getByRole('button',{name:'Исполнитель',exact:true}).getByText('QA A',{exact:true});
 await confirmedAssignee.waitFor({state:'visible',timeout:30000});
 await form.getByRole('button',{name:'Выбрать категорию',exact:true}).getByText('Продукты',{exact:true}).waitFor({state:'visible',timeout:30000});
 // The existing draft and selected local date survive recovery; no implicit save.
 assert.equal(await amount.inputValue(),'45,67');
 assert.equal(await nameField(a).inputValue(),'QA новая операция');
 assert.equal(await dateField.inputValue(),selectedDay);
 assert.equal((await rows.get()).size,countBefore,'Reconnect must not submit the retained draft');
 assert.equal((await rows.where('note','==','QA новая операция').get()).size,0,'Reconnect must not create the draft operation');
 console.log('PASS TERRA offline draft retained and no attempted write; confirmed financial data, assignee and category restored');
 // Two programmatic clicks in the same event loop exercise the synchronous guard.
 await form.getByRole('button',{name:'Добавить операцию',exact:true}).evaluate(button=>{button.click();button.click();});
 await form.waitFor({state:'hidden',timeout:20000});
 console.log('PASS transaction form rejects malformed paste without losing draft, comma amount and duplicate click');
 const created=await rows.where('note','==','QA новая операция').get();
 assert.equal(created.size,1,'exactly one expense must be stored');
 const createdRef=created.docs[0].ref;
 const createdData=created.docs[0].data();
 assert.equal(createdData.amount,45.67);
 assert.equal(await localDay(a,createdData.date),selectedDay,'Saved Firestore date must match the selected local day');
 console.log('PASS BUD-17 editor displays and persists selected local date in America/Los_Angeles');
 await edit(b,'QA новая операция').waitFor({state:'visible',timeout:20000});
 // Update the amount then read from Firestore; reopen via the mobile UI.
 await edit(b,'QA новая операция').click();
 assert.equal(await b.getByLabel('Дата операции',{exact:true}).inputValue(),selectedDay);
 await b.getByRole('textbox',{name:'Сумма операции'}).fill('56.78');
 await save(b,true);
 const updatedData=(await createdRef.get()).data();
 assert.equal(updatedData.amount,56.78);
 assert.equal(updatedData.date,createdData.date,'Amount-only edit must preserve the exact persisted timestamp');
 console.log('PASS BUD-17 other family member sees the selected day and preserves timestamp during edit');
 await a.waitForFunction(()=>Array.from(document.querySelectorAll('button[aria-label="Редактировать операцию: QA новая операция"]')).some(el=>el.getClientRects().length&&/56[,.]78/.test(el.textContent)),null,{timeout:20000});
 await edit(a,'QA новая операция').click();
 assert.equal(await a.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'56.78');
 // Hold A's old amount on screen while B commits a different one. A must
 // not delete B's new version. Reopening confirms the new amount explicitly.
 await edit(b,'QA новая операция').click();
 await b.getByRole('textbox',{name:'Сумма операции'}).fill('77.77');await save(b,true);
 const stale=a.getByRole('dialog',{name:'Редактирование операции',exact:true});
 assert.equal(await stale.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'56.78');
 await stale.getByRole('button',{name:'Удалить операцию',exact:true}).click();
 await stale.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await stale.getByRole('alert').filter({hasText:'Операция изменилась. Откройте её заново.'}).waitFor();
 assert.equal((await createdRef.get()).data().amount,77.77);
 await stale.getByRole('button',{name:'Закрыть модальное окно'}).click();await stale.waitFor({state:'hidden'});
 await edit(a,'QA новая операция').click();assert.equal(await a.getByRole('textbox',{name:'Сумма операции'}).inputValue(),'77.77');
 // D + R: delete with explicit confirmation and confirm both subscriptions.
 await a.getByRole('button',{name:'Удалить операцию',exact:true}).click();
 await a.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await heading(a,'Редактирование операции').waitFor({state:'hidden'});
 assert.equal((await createdRef.get()).exists,false);
 await edit(b,'QA новая операция').waitFor({state:'hidden'});
 // Real bank-like duplicates are distinct document IDs, never merged by fuzzy matching.
 const originalBefore=(await rows.doc(original.id).get()).data();
 const duplicateRef=rows.doc('alfa_'+'a'.repeat(40));
 await duplicateRef.set({...originalBefore,id:duplicateRef.id,note:'QA дублированный расход',payee:'QA дублированный расход'});
 await edit(a,'QA дублированный расход').waitFor({state:'visible',timeout:20000});
 await edit(b,'QA дублированный расход').waitFor({state:'visible',timeout:20000});
 // Leave a stale editor on the second account while the first deletes the selected copy.
 await edit(b,'QA дублированный расход').click();
 await heading(b,'Редактирование операции').waitFor({state:'visible'});
 await edit(a,'QA дублированный расход').click();
 await a.getByRole('button',{name:'Удалить операцию',exact:true}).click();
 await a.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await heading(a,'Редактирование операции').waitFor({state:'hidden',timeout:20000});
 assert.equal((await duplicateRef.get()).exists,false);
 assert.deepEqual((await rows.doc(original.id).get()).data(),originalBefore,'Deleting a duplicate must preserve the original document');
 await b.getByRole('button',{name:'Удалить операцию',exact:true}).click();
 await b.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
 await heading(b,'Редактирование операции').waitFor({state:'hidden',timeout:20000});
 assert.equal((await duplicateRef.get()).exists,false);
 assert.deepEqual((await rows.doc(original.id).get()).data(),originalBefore);
 await edit(b,'QA дублированный расход').waitFor({state:'hidden'});
 console.log('PASS delete selected bank-like duplicate, preserve original, stale second-account editor reconciles server absence');
 // Persistence across reload is mandatory, not just optimistic React state.
 await b.reload({waitUntil:'domcontentloaded'});
 await clickIslandRoute(b,'Бюджет');
 await edit(b,'QA переименовано').waitFor({state:'visible'});
 assert.equal((await rows.get()).size,1);
 // Actual isolated authenticated snapshot: maintenance export must use raw
 // fields before ledger sanitation, with no deletion or mutation.
 const archival={...original,id:'archive-raw-fixture',note:'QA archived raw',date:'1999-12-31',amount:-42.25,type:'legacy',bankMeta:{proof:'raw'}};
 const undated=[{...original,id:'archive-missing',note:'QA missing date'},{...original,id:'archive-null',date:null,note:'QA null date'},{...original,id:'archive-empty',date:'',note:'QA empty date'}];delete undated[0].date;
 await Promise.all([archival,...undated].map(row=>rows.doc(row.id).set(row)));
 await edit(b,'QA missing date').waitFor({state:'visible',timeout:30000});
 await visible(b.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/})).click();
 await visible(b.getByRole('button',{name:/^Управление данными/})).click();
 await visible(b.getByRole('button',{name:/^Экспорт операций/})).click();
 const archiveDialog=b.getByRole('dialog',{name:'Период экспорта',exact:true});await archiveDialog.waitFor();
 await archiveDialog.getByLabel('Начало периода').fill('1999-12-31');await archiveDialog.getByLabel('Конец периода').fill('1999-12-31');
 await archiveDialog.getByRole('status').filter({hasText:'Операций за период: 1'}).waitFor();
 await archiveDialog.getByText('Без однозначной даты: 3',{exact:false}).waitFor();
 const [archiveDownload]=await Promise.all([b.waitForEvent('download'),archiveDialog.getByRole('button',{name:'Экспортировать JSON',exact:true}).click()]);
 assert.deepEqual(JSON.parse(await readFile(await archiveDownload.path(),'utf8')),[archival]);await archiveDownload.delete();
 await archiveDialog.getByRole('button',{name:'Закрыть форму'}).click();await archiveDialog.waitFor({state:'hidden'});
 for(const row of [archival,...undated])assert.deepEqual((await rows.doc(row.id).get()).data(),row);
 await Promise.all([archival,...undated].map(row=>rows.doc(row.id).delete()));
 console.log('PASS authenticated raw maintenance export; malformed dates excluded without mutation');
 // Actual synthetic authenticated UI: freeze two selected period rows,
 // reject a concurrent field edit, then preserve a newly matching insertion.
 const bulkA={...original,id:'bulk-period-a',date:'2000-01-02',note:'QA bulk A'};
 const bulkB={...original,id:'bulk-period-b',date:'2000-01-02',note:'QA bulk B',memberId:'b',userId:users[1].uid};
 const bulkNew={...original,id:'bulk-period-new',date:'2000-01-02',note:'QA bulk new'};
 await Promise.all([bulkA,bulkB].map(row=>rows.doc(row.id).set(row)));
 await visible(b.getByRole('button',{name:/^Удалить операции за период/})).click();
 const periodDialog=b.getByRole('dialog',{name:'Период удаления',exact:true});await periodDialog.waitFor();
 await periodDialog.getByLabel('Начало периода').fill('2000-01-02');await periodDialog.getByLabel('Конец периода').fill('2000-01-02');
 await periodDialog.getByRole('status').filter({hasText:'Операций за период: 2'}).waitFor();
 await periodDialog.getByRole('button',{name:'Очистить историю за период'}).click();
 const finalPeriod=periodDialog.getByRole('button',{name:'Удалить (2)?',exact:true});await finalPeriod.waitFor();
 await rows.doc(bulkB.id).update({amount:234.56});
 await finalPeriod.click();
 await b.locator('[data-sonner-toast]').filter({hasText:'История изменилась. Откройте проверку заново'}).last().waitFor({state:'visible',timeout:20000});
 assert.deepEqual((await rows.doc(bulkA.id).get()).data(),bulkA);assert.equal((await rows.doc(bulkB.id).get()).data().amount,234.56);
 // Ensure the fresh confirmed listener has delivered the changed row by
 // reopening the settings view after reload before making a new plan.
 await b.reload({waitUntil:'domcontentloaded'});await clickIslandRoute(b,'Бюджет');
 await edit(b,'QA переименовано').waitFor({state:'visible'});
 await visible(b.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/})).click();
 await visible(b.getByRole('button',{name:/^Управление данными/})).click();
 await visible(b.getByRole('button',{name:/^Удалить операции за период/})).click();
 await periodDialog.waitFor();await periodDialog.getByLabel('Начало периода').fill('2000-01-02');await periodDialog.getByLabel('Конец периода').fill('2000-01-02');
 await periodDialog.getByRole('status').filter({hasText:'Операций за период: 2'}).waitFor();
 await periodDialog.getByRole('button',{name:'Очистить историю за период'}).click();await finalPeriod.waitFor();
 await rows.doc(bulkNew.id).set(bulkNew);
 await periodDialog.getByRole('status').filter({hasText:'Операций за период: 3'}).waitFor();
 await finalPeriod.click();await periodDialog.waitFor({state:'hidden',timeout:30000});
 assert.equal((await rows.doc(bulkA.id).get()).exists,false);assert.equal((await rows.doc(bulkB.id).get()).exists,false);
 assert.deepEqual((await rows.doc(bulkNew.id).get()).data(),bulkNew);await rows.doc(bulkNew.id).delete();
 // Real authenticated transaction helper: a selected duplicate may not
 // outlive its reviewed witness, or apply through the wrong actor/scope.
 const dupA={...original,id:'bulk-dup-a',note:'QA duplicate A',rawNote:'QA duplicate merchant'};
 const dupB={...original,id:'bulk-dup-b',note:'QA duplicate B',rawNote:'QA duplicate merchant'};
 await Promise.all([dupA,dupB].map(row=>rows.doc(row.id).set(row)));
 const dupRequest={familyId:fid,rows:[dupA,dupB],groups:[{key:dupA.id,items:[dupA,dupB]}],selected:[dupA.id],scope:{familyId:fid,uid:users[1].uid,actorMemberId:'b',policy:'family',displayScope:'all'}};
 const bulkCall=input=>b.evaluate(input=>window.__budgetCrudTest.bulkDeleteFixture(input),input);
 const wrong=await bulkCall({...dupRequest,scope:{...dupRequest.scope,actorMemberId:'a'}});assert.equal(wrong.ok,false);assert.match(wrong.message,/Профиль или режим/);
 await rows.doc(dupB.id).update({bankMeta:{changed:true}});
 const staleWitness=await bulkCall(dupRequest);assert.equal(staleWitness.ok,false);assert.match(staleWitness.message,/История изменилась/);
 assert.deepEqual((await rows.doc(dupA.id).get()).data(),dupA);assert.deepEqual((await rows.doc(dupB.id).get()).data(),{...dupB,bankMeta:{changed:true}});
 const freshWitness={...dupB,bankMeta:{changed:true}};
 const freshBulk=await bulkCall({...dupRequest,rows:[dupA,freshWitness]});assert.deepEqual(freshBulk,{ok:true,count:1});
 assert.equal((await rows.doc(dupA.id).get()).exists,false);assert.deepEqual((await rows.doc(dupB.id).get()).data(),freshWitness);
 await rows.doc(dupB.id).delete();
 console.log('PASS actual authenticated bulk period stale/frozen IDs and direct duplicate witness CAS');

 console.log('PASS authenticated transaction CRUD, imported rename, real rules, two independent sessions, server reread and reload');
 if(notificationFailure)process.exitCode=1;
}catch(error){
 for(const context of browser?.contexts()??[])for(const page of context.pages()){
  console.error('CRUD failure visible UI:',(await page.locator('body').innerText().catch(()=>'' )).slice(0,2500));
 }
 throw error;
}finally{
 await browser?.close();
 server?.kill();
 await deleteApp(admin);
}
