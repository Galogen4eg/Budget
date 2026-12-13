// Interactive Money draft guards. Only a local emulator build, never a published app.
// Build: VITE_MONEY_PILOT=1 npx vite build --config tests/fixtures/viteCrud.config.ts --outDir dist-crud-money
// Run: firebase emulators:exec --project demo-budget --config firebase.test.json --only auth,firestore "node tests/moneyDraftGuardsBrowser.mjs"
import {chromium} from 'playwright';
import {preview} from 'vite';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';

const host='127.0.0.1',port=4421,origin='http://'+host+':'+port;
if(process.env.FIRESTORE_EMULATOR_HOST!==host+':8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!==host+':9099')
  throw new Error('Requires loopback Firebase emulators; refusing to run');
const group=process.argv[2]||'primary';
if(!['primary','related-before','related-after'].includes(group))throw Error('Use primary, related-before or related-after');
const related=group!=='primary',red=group==='related-before';
const out='artifacts/money-draft-guards'+(related?'-'+group:'');
const app=origin+'/?money=1',previous=origin+'/local-start.html';
const cases=related?(red?['rule','member']:['rule','member','nested']):['event','debt','wallet','settings','nested','operation'], widths=[390,1440];
const records=[],hash=s=>createHash('sha256').update(s).digest('hex');
const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const dates={event:day(3),closure:day(381),due:day(14),prior:day(-3)};
mkdirSync(out,{recursive:true});

const b=(l,n)=>l.getByRole('button',{name:n,exact:typeof n==='string'});
const wait=async p=>{await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})};

async function authFixture(theme){
 const id=randomUUID();const fid='settings-'+id;
 const admin=initializeApp({projectId:'demo-budget'},'settings-'+id);const db=getFirestore(admin);const auth=getAuth(admin);
 const pass='test-only-'+id;const users=await Promise.all(['a','b'].map(label=>auth.createUser({email:label+'-'+id.slice(0,8)+'@example.test',password:pass,emailVerified:true,displayName:'QA '+label})));
 const family=db.collection('families').doc(fid),rows=family.collection('transactions');
 const date=new Date().toISOString();
 await family.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'Тестовая семья',budgetPolicy:'family'});
 for(const [i,u] of users.entries()){
  await db.collection('users').doc(u.uid).set({familyId:fid,email:u.email});
  await family.collection('members').doc(i?'b':'a').set({id:i?'b':'a',userId:u.uid,name:i?'Тест • Леонид':'Тест • Ира',color:'#4A7C59',isAdmin:!i});
  await family.collection('members').doc(u.uid).collection('config').doc('settings').set({defaultBudgetMode:'family',startTab:'overview',theme});
 }
 await family.collection('config').doc('settings').set({currency:'₽',familyName:'Тестовая семья',initialBalance:12345.67,personalInitialBalance:678.99,initialBalanceDate:date.slice(0,10),salaryDates:[5,20],savingsRate:12,enableSmartReserve:true});
 // A fresh two-category family is automatically enriched by DataContext after sign-in.
 // Seed the same built-in catalog as moneyShoppingEditorBrowser to avoid crediting bootstrap as UI writes.
 const source=readFileSync('constants.tsx','utf8').split('export const INITIAL_CATEGORIES: Category[] = [')[1].split('];')[0];
 const catalog=source.split('\n').filter(line=>line.trim().startsWith('{ id:')).map(line=>
   Object.fromEntries([...line.matchAll(/(\w+): '([^']+)'/g)].map(([,k,v])=>[k,v])));
 assert.ok(catalog.length>70&&catalog.every(item=>item.id&&item.label&&item.color&&item.icon));
 const batch=db.batch();for(const item of catalog)batch.set(family.collection('categories').doc(item.id),item);
 await batch.commit();
 await rows.doc('qa1').set({id:'qa1',amount:123.45,type:'expense',category:'food',memberId:'a',userId:users[0].uid,date,note:'Тестовая покупка'});
 await family.collection('goals').doc('qa1').set({id:'qa1',memberId:'a',title:'Поездка',targetAmount:10000,currentAmount:1324.95,icon:'Plane',color:'#11685A'});
 return {ledger:async()=>JSON.stringify((await rows.get()).docs.map(doc=>doc.data())),family,cleanup:async()=>{await deleteApp(admin)},signin:async(p)=>{
 await p.getByPlaceholder('например: alexander или family1').fill(users[0].email,{timeout:15000});
 await p.locator('input[type=password]').fill(pass);
 const signed=p.waitForResponse(r=>r.url().startsWith('http://127.0.0.1:9099/')&&r.url().includes('accounts:signInWithPassword')&&r.request().method()==='POST',{timeout:14000});
 await p.getByRole('button',{name:'Войти',exact:true}).click();
 const result=await signed;const ident=await result.json();assert.equal(result.ok(),true);assert.equal(ident.localId,users[0].uid);
 await p.locator('[data-money-pilot]:visible').waitFor({timeout:22000});
 await p.waitForFunction(()=>window.__budgetCrudTest?.network!==undefined);
 }};
}

let browser,server;
try{
 server=await preview({configFile:'tests/fixtures/viteCrud.config.ts',build:{outDir:'dist-crud-money'},preview:{host,port,strictPort:true}});
 browser=await chromium.launch({executablePath:process.env.QA_CHROME||undefined,args:['--disable-dev-shm-usage','--disable-background-networking']});
 for(const w of widths)for(const k of cases){
 const mobile=w<768,h=mobile?844:900,theme=mobile?'light':'dark';
 const z={w,h,k,theme,checks:[],flow:[],errors:[],http:[],blocked:[],console:[]};records.push(z);
 const f=await authFixture(theme);
 const cfg=f.family.collection('config').doc('settings');
 const lb=await f.ledger(),balance=(await cfg.get()).get('initialBalance');
 const counts=async()=>Object.fromEntries(await Promise.all(
   ['events','debts','loyalty','categories',...(related?['rules','members']:[])].map(async name=>[name,(await f.family.collection(name).get()).size])));
 const profile=async()=>Object.fromEntries((await f.family.collection('members').get()).docs.map(doc=>{
   const m=doc.data();return [doc.id,{uid:m.userId,name:m.name,color:m.color,email:m.email||'',admin:!!m.isAdmin}];
 }));
 const initialProfiles=related?await profile():null;
 z.before=await counts();
 assert.ok(z.before.categories>70);
 const p=await browser.newPage({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,colorScheme:theme,locale:'ru-RU',timezoneId:'Europe/Moscow',reducedMotion:'reduce',serviceWorkers:'block'});p.setDefaultTimeout(7500);
 const aid=w+'-'+k,click=el=>mobile?el.tap():el.click(),field=(d,n)=>d.getByLabel(n,{exact:true});
 const ok=(name,condition)=>{z.checks.push({name,pass:!!condition});assert.ok(condition,name)};
 const checkGuard=async el=>{
   const rect=await el.boundingBox();
   ok('dialog fits viewport',!!rect&&rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=w+1&&rect.y+rect.height<=h+1);
   ok('guard controls are tap sized',await el.locator('button:visible').evaluateAll(bs=>bs.length>=2&&bs.every(btn=>{
     const r=btn.getBoundingClientRect();return r.width>=43.99&&r.height>=43.99;
   })));
   await shot('guard');
 };
 const shot=async label=>{await wait(p);await p.screenshot({path:out+'/'+aid+'-'+label+'.png',animations:'disabled'})};
 const mark=async step=>{await wait(p);const state=await p.evaluate(()=>({url:location.pathname+location.search,at:navigation.currentEntry.index,length:history.length,id:history.state?.modalId??null,focus:document.activeElement?.getAttribute('aria-label')||document.activeElement?.innerText?.slice(0,40)||document.activeElement?.tagName}));z.flow.push({step,...state});assert.equal(p.url(),app);return state;};
 const back=async()=>{await p.goBack({waitUntil:'commit'});await wait(p);assert.equal(p.url(),app)};
 const action=async n=>{await click(b(p,'Действия и настройки Money'));await click(b(p.getByLabel('Дополнительные действия',{exact:true}),n))};
 p.on('pageerror',e=>z.errors.push(e.message.slice(0,180)));p.on('response',resp=>{if(resp.status()>=400)z.http.push({url:new URL(resp.url()).pathname,code:resp.status(),method:resp.request().method(),stage,after:z.checks.length})});
 p.on('console',m=>{if(['warning','error'].includes(m.type())&&/permission[- ]denied|insufficient permissions|allow statements|не удалось сохранить|could not restore|failed to save/i.test(m.text()))z.console.push(m.text().split('projects/')[0].replace(/[a-zA-Z0-9_-]{20,}/g,'…').slice(0,160))});
 await p.route('**/*',route=>{const u=new URL(route.request().url());if(u.href===previous)return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!DOCTYPE html><html lang="ru"><body><h1>Страница до Budget</h1><a href="/?money=1">Открыть Budget</a></body></html>'});if((u.origin===origin&&!u.pathname.startsWith('/api/'))||['http://127.0.0.1:8080','http://127.0.0.1:9099'].includes(u.origin))return route.continue();z.blocked.push(u.origin===origin?u.pathname:u.origin);return route.abort()});
 let stage='open';
 try{
  await p.goto(previous);await click(p.getByRole('link',{name:'Открыть Budget'}));await f.signin(p);
  await p.getByRole('heading',{name:'Обзор',exact:true}).waitFor();await p.getByText('Тестовая покупка',{exact:true}).first().waitFor({state:'attached'});await wait(p);
  ok('normal browser history over a previous page',await p.evaluate(()=>!matchMedia('(display-mode: standalone)').matches&&navigation.entries().some(e=>e.url?.endsWith('/local-start.html'))));
  ok('Money loaded in requested theme',await p.locator('[data-money-pilot]:visible').getAttribute('data-money-theme')===theme);
  const settings=p.getByRole('dialog',{name:'Настройки',exact:true});
  const section=async name=>{await click(settings.locator('[data-settings-nav="'+name+'"]:visible'));await settings.locator('[data-settings-section="'+name+'"]:visible').waitFor()};
  let launch,d,primary,fill,save,cancel,signal,look,changed,secondary,alternate;
  const collection=async (col,key,value)=>(await f.family.collection(col).get()).docs.map(x=>x.data()).filter(x=>x[key]===value);
  if(k==='event'){
   await action('Семейные планы');launch=b(p,'Добавить событие');d=p.getByRole('dialog',{name:'Новый план',exact:true});primary=field(d,'Название события');
   const note=field(d,'Заметка или место встречи'),repeat=field(d,'Повторять'),until=field(d,'Повторять до (необязательно)');
   fill=async()=>{await primary.fill('Встреча в пятницу');await note.fill('Принести материалы. Договорились встретиться всем вместе.');await repeat.selectOption({index:1});await until.fill(dates.event);};
   secondary=note;alternate='Изменена только заметка';save=b(d,'Создать');cancel=b(d,'Закрыть редактор события');
   changed=async()=>[await primary.inputValue(),await note.inputValue(),await repeat.inputValue(),(await until.count())?await until.inputValue():null];
   look=()=>collection('events','title','Встреча в пятницу');signal=data=>data.recurrence==='daily'&&data.recurrenceUntil===dates.event&&data.description.includes('Принести материалы');
  }else if(k==='debt'){
   await action('Долги');launch=b(p,'Добавить долг');d=p.getByRole('dialog',{name:'Новый долг',exact:true});primary=field(d,'Название');
   const parts=['Дата закрытия','Общая сумма','Выплачено','Месячный взнос','Дата взноса'].map(s=>field(d,s));
   fill=async()=>{await primary.fill('Тестовый долг');for(const [i,v] of [dates.closure,'95000','5000','7500',dates.due].entries())await parts[i].fill(v)};
   secondary=parts[3];alternate='7500';save=b(d,'Сохранить');cancel=b(d,'Отмена');
   changed=()=>Promise.all([primary,...parts].map(part=>part.inputValue()));
   look=()=>collection('debts','name','Тестовый долг');signal=data=>data.totalAmount===95000&&data.currentBalance===90000&&data.monthlyPayment===7500&&data.dueDate===dates.due;
  }else if(k==='wallet'){
   await action('Карты лояльности');launch=b(p,'Добавить карту');d=p.getByRole('dialog',{name:'Новая карта',exact:true});primary=d.getByPlaceholder('Например, Лента');
   const number=d.getByPlaceholder('Номер карты');
   fill=async()=>{await primary.fill('Тестовая карта');await number.fill('1234567890123')};
   secondary=number;alternate='1234567890123';save=b(d,'Добавить в кошелёк');cancel=b(d,'Отмена');
   changed=async()=>[await primary.inputValue(),await number.inputValue()];
   look=()=>collection('loyalty','name','Тестовая карта');signal=data=>data.number==='1234567890123'&&data.barcodeFormat==='code128';
  }else if(k==='settings'){
   await action('Настройки');await section('accounts');
   launch=b(settings,'Изменить: Начальный баланс');d=settings;primary=field(d,'Начальный баланс');
   secondary=field(d,'Дата начала учета');alternate=dates.prior;
   fill=()=>primary.fill('13579,91');save=b(d,'Сохранить');cancel=b(d,'Отмена');
   changed=async()=>[await primary.inputValue(),await field(d,'Дата начала учета').inputValue()];
   look=async()=>{const v=(await cfg.get()).get('initialBalance');return v===balance?[]:[v]};signal=data=>data===13579.91;
  }else if(k==='nested'){
   await action('Настройки');await section('categories');launch=b(settings,'Категория');d=p.getByRole('dialog',{name:'Новая категория',exact:true});primary=field(d,'Название категории');
   fill=async()=>{await primary.fill('Категория пятницы');await field(d,'Тип операции категории').selectOption({label:'Доход'})};
   secondary=field(d,'Тип операции категории');alternate={label:'Доход'};
   save=b(d,'Сохранить изменения');cancel=b(d,'Закрыть форму');
   changed=async()=>[await primary.inputValue(),await field(d,'Тип операции категории').inputValue()];
   look=()=>collection('categories','label','Категория пятницы');signal=data=>data.transactionType==='income';
  }else if(k==='rule'){
   await action('Настройки');await section('categories');await click(b(settings,/^Правила \(/));await wait(p);
   launch=b(settings,'Правило');d=p.getByRole('dialog',{name:'Новое правило',exact:true});primary=field(d,'Ключевые фразы');
   secondary=field(d,'Категория правила');alternate={index:1};
   const byPhone=d.getByLabel('Правило по номеру телефона'),payee=field(d,'Получатель');
   fill=async()=>{
    await primary.fill('Ромашка\nПятничная доставка');await secondary.selectOption(alternate);
    await byPhone.check();await payee.fill('Покупатель');
   };
   save=b(d,'Сохранить правило');cancel=b(d,'Отмена');
   changed=async()=>[await primary.inputValue(),await secondary.inputValue(),await byPhone.isChecked(),await payee.count()?await payee.inputValue():null];
   look=()=>collection('rules','keyword','ромашка');signal=item=>item.keywords?.join('|')==='ромашка|пятничная доставка'&&item.categoryId===z.draft[1];
  }else if(k==='member'){
   await action('Настройки');await section('family');
   launch=b(settings,/^Редактировать участника: /).first();
   d=p.getByRole('dialog',{name:'Редактирование участника',exact:true});primary=field(d,'Отображаемое имя');
   secondary=field(d,'Email для приглашения');alternate='editor-check@example.test';
   const colors=b(d,/^Цвет участника /);
   fill=async()=>{await primary.fill('Пример');await click(colors.nth(2))};
   save=b(d,'Сохранить участника');cancel=b(d,'Отменить');
   changed=async()=>[await primary.inputValue(),await secondary.inputValue(),await colors.evaluateAll(bs=>bs.map(x=>x.getAttribute('aria-pressed')))];
   look=()=>collection('members','name','Пример');signal=item=>item.color?.toLowerCase()==='#10b981'&&!item.email;
  }else if(k==='operation'){
   launch=b(p,'Операция');d=p.getByRole('dialog',{name:'Новая операция',exact:true});primary=field(d,'Сумма операции');
   const note=field(d,'Название в истории');
   fill=async()=>{await primary.fill('341,97');await note.fill('Синтетический расход')};
   changed=async()=>[await primary.inputValue(),await note.inputValue()];
  }else throw Error('Unknown case');
  await launch.waitFor();const base=await mark('baseline');
  const open=async()=>{await click(launch);await primary.waitFor();await wait(p);return mark('open')};
  const guard=k==='operation'?p.locator('[data-money-draft-guard]'):p.getByRole('alertdialog');
  const resume=b(guard,'Продолжить редактирование'),discard=b(guard,'Не сохранять');
  const prompt=async label=>{await resume.waitFor();const a=await mark(label);ok(label+': prompt has focus in exactly one editor entry',await guard.evaluate(el=>el.contains(document.activeElement))&&a.at===base.at+1&&!!a.id);};
  const restored=async(label,values)=>{
    await guard.waitFor({state:'hidden'});await primary.waitFor();await wait(p);const s=await mark(label);
    ok(label+': retained all fields and returned focus',JSON.stringify(await changed())===JSON.stringify(values)&&await d.evaluate(el=>el.contains(document.activeElement))&&s.at===base.at+1);
  };
  const closed=async(label)=>{
    await primary.waitFor({state:'hidden'});await launch.waitFor();await wait(p);await p.waitForTimeout(100);
    const s=await mark(label);
    ok(label+': layer and history restored',s.at===base.at&&s.id===base.id&&!await guard.isVisible()&&await launch.isVisible());
    ok(label+': focus restored to opener',await launch.evaluate(el=>el===document.activeElement));
    if(k==='settings'||k==='nested'||k==='rule'||k==='member')ok(label+': settings remain open',await settings.isVisible());
  };
  if(k==='operation'){
    await open();await fill();const values=await changed();await back();await prompt('operation dirty');await click(resume);await restored('operation continue',values);
    await back();await prompt('operation dirty again');await click(discard);await d.waitFor({state:'hidden'});await shot('control');
    ok('control: no operation written',await f.ledger()===lb&&p.url()===app);
    z.after=await counts();assert.deepEqual(z.after,z.before);
    ok('control: no unhandled errors',!z.errors.length&&!z.http.length);
    ok('control: no external API access',z.blocked.every(u=>['https://fonts.googleapis.com','/api/calendar-telegram-sync'].includes(u)));
    z.pass=true;continue;
  }
  if(red){
   stage='red';await open();const from=await changed();await fill();const dirty=await changed();await shot('filled');
   assert.notDeepEqual(dirty,from);assert.equal(await guard.isVisible(),false);await back();await shot('back');
   const lost=!await guard.isVisible()&&!await d.isVisible()&&await settings.isVisible();
   if(lost){await open();z.reopened=await changed();await shot('reopened')}
   z.reproduced=lost&&JSON.stringify(z.reopened)===JSON.stringify(from);
   z.draft=dirty;z.from=from;z.after=await counts();
   assert.deepEqual(z.after,z.before);assert.equal(lb,await f.ledger());assert.equal(balance,(await cfg.get()).get('initialBalance'));
   assert.deepEqual(await profile(),initialProfiles);
   z.unwritten=true;
   ok('dirty Back should show confirmation without losing the editor',!z.reproduced&&await guard.isVisible()&&await d.isVisible());
   z.pass=true;continue;
  }
  stage='pristine';const opened=await open();const original=await primary.inputValue();
  ok('one owned entry on open',opened.at===base.at+1&&!!opened.id);
  await back();await closed('pristine back');
  stage='dirty';await open();await fill();const data=await changed();z.draft=data;await shot('filled');
  await back();await prompt('first back');await checkGuard(guard);
  await click(resume);await restored('continued',data);
  await back();await prompt('still dirty');await back();await restored('back on prompt',data);
  stage='escape';await primary.focus();await p.keyboard.press('Escape');await prompt('escape');
  await p.keyboard.press('Escape');await restored('escape on prompt',data);
  if(related&&k!=='nested'){
   stage='cross';await click(b(d,'Закрыть форму'));await prompt('cross');await click(resume);await restored('cross continue',data);
  }
  stage='discard';await click(cancel);await prompt('explicit exit');await click(discard);await closed('discard');
  ok('discard did not write',!(await look()).length&&await f.ledger()===lb&&(await cfg.get()).get('initialBalance')===balance);
  stage='reverted';await open();ok('reopens original',await primary.inputValue()===original);
  await primary.fill(k==='settings'?'5432,10':'Только черновик');await back();await prompt('single-field edit');await click(resume);await guard.waitFor({state:'hidden'});
  await primary.fill(original);await back();await closed('revert and first Back');
  stage='secondary-only';await open();const oldSecond=await secondary.inputValue();
  const setSecond=v=>k==='nested'||k==='rule'?secondary.selectOption(v):secondary.fill(v);
  await setSecond(alternate);const secondDraft=await changed();
  ok('secondary-only edit distinct from baseline',await secondary.inputValue()!==oldSecond&&await primary.inputValue()===original);
  await back();await prompt('secondary-only back');await click(resume);await restored('secondary-only continue',secondDraft);
  await setSecond(oldSecond);await back();await closed('secondary revert');
  if(k==='settings'){
   stage='settings-internal';
   await open();await primary.fill('5432,10');const data=await changed();
   await click(b(settings,'Закрыть настройки'));await prompt('settings X');await click(resume);await restored('settings X continue',data);
   const leave=()=>mobile?click(b(settings,'Назад')):click(settings.locator('[data-settings-nav="categories"]:visible'));
   await leave();await prompt('internal navigation');await click(resume);await restored('internal continue',data);
   ok('internal continue focuses field',await primary.evaluate(el=>el===document.activeElement));
   await leave();await prompt('internal retry');await click(discard);await guard.waitFor({state:'hidden'});
   if(mobile)await section('categories');else await settings.locator('[data-settings-section="categories"]:visible').waitFor();
   if(mobile)await click(b(settings,'Назад'));await section('accounts');await open();
   ok('category trip discarded only with consent',await primary.inputValue()===original&&(await cfg.get()).get('initialBalance')===balance);
   await primary.focus();await p.keyboard.press('Escape');await closed('inline clean Escape');
  }
  if(k==='member'){
   stage='color-only';await open();const colors=b(d,/^Цвет участника /);await click(colors.nth(2));
   const onlyColor=await changed();ok('only third color changed',onlyColor[0]===original&&!onlyColor[1]&&onlyColor[2][2]==='true');
   await back();await prompt('color only');await click(resume);await restored('color only resume',onlyColor);
   await back();await prompt('color again');await click(discard);await closed('color only discard');
  }
  stage='save';await open();await fill();await back();await prompt('before save');await click(resume);await restored('save resume',data);
  ok('no implicit writes',!(await look()).length&&await f.ledger()===lb);
  if(k==='rule'){
   // An invalid phone rule must retain the draft and must not write any rule.
   await click(save);await d.getByText('Укажите корректный номер телефона.',{exact:true}).waitFor();
   ok('invalid phone keeps draft',JSON.stringify(await changed())===JSON.stringify(data)&&!(await look()).length);
   await back();await prompt('after invalid phone');await click(resume);await restored('invalid rule continue',data);
   await d.getByLabel('Правило по номеру телефона').uncheck();
  }
  if(related){assert.deepEqual(await profile(),initialProfiles);z.profilesCleanBeforeSave=true;}
  z.preSave=await counts();
  assert.deepEqual(z.preSave,z.before,'no additional rows during draft handling');
  await click(save);await primary.waitFor({state:'hidden',timeout:6500});await wait(p);await p.waitForTimeout(200);const saved=await mark('saved');
  const actual=await look();
  z.stored={count:actual.length,contentMatches:actual.length===1&&signal(actual[0]),ledgerBefore:hash(lb),ledgerAfter:hash(await f.ledger()),initialBalance:(await cfg.get()).get('initialBalance')};
  z.after=await counts();
  const expected={...z.before},added={rule:'rules',event:'events',debt:'debts',wallet:'loyalty',nested:'categories'}[k];
  if(added)expected[added]++;
  assert.deepEqual(z.after,expected,'only the selected collection changes its row count');
  if(related){
   const expectedProfile=structuredClone(initialProfiles);
   if(k==='member'){
    const originalMember=Object.values(expectedProfile).find(m=>m.name===original);
    assert.ok(originalMember);
    originalMember.name='Пример';originalMember.color='#10B981';
   }
   assert.deepEqual(await profile(),expectedProfile);
   ok('profiles unchanged apart from selected name and color',true);
  }
  ok('only explicit save writes once',z.stored.contentMatches&&z.stored.ledgerAfter===z.stored.ledgerBefore&&z.stored.initialBalance===(k==='settings'?13579.91:balance));
  await shot('saved');
  ok('save returns history to original entry',saved.at===base.at&&saved.id===base.id);
  ok('save returns focus',await launch.evaluate(el=>el===document.activeElement));
  ok('no unusable Back entries',z.flow.every(e=>e.at<=base.at+1&&e.length<=opened.length));
  ok('no unhandled errors',!z.errors.length&&!z.http.length);
  ok('no external API access',z.blocked.every(u=>['https://fonts.googleapis.com','/api/calendar-telegram-sync'].includes(u)));
  z.pass=true;
 }catch(error){
  z.failure={stage,message:error.message.slice(0,430)};
  z.location=p.url()===app?'Money':p.url()===previous?'previous':'other';
  await shot('error').catch(()=>{});process.exitCode=1;
 }finally{await p.close();await f.cleanup();writeFileSync(out+'/runs.json',JSON.stringify(records,null,2));console.log(w,k,z.pass?'PASS':'FAIL',z.checks.length,z.failure||'');}
}
 assert.equal(records.length,cases.length*widths.length);
 assert.ok(records.every(record=>record.pass));
}finally{await browser?.close();await server?.close();}
