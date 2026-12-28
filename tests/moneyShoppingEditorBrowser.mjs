// Run only with Firebase Auth and Firestore emulators, never a published app.
// Build: VITE_MONEY_PILOT=1 npx vite build --config tests/fixtures/viteCrud.config.ts --outDir dist-crud-money
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';

const host='127.0.0.1',port=4419,origin='http://'+host+':'+port;
if(process.env.FIRESTORE_EMULATOR_HOST!==host+':8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!==host+':9099')
  throw new Error('Requires loopback Firebase emulators; refusing to run');
const mode=process.argv[2]||'after';
if(!['before','after'].includes(mode))throw Error('Use before or after');
const out='artifacts/money-shopping-'+mode;
const admin=initializeApp({projectId:'demo-budget'},'shopping-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin);
const button=(root,name)=>root.getByRole('button',{name,exact:typeof name==='string'});
const frames=p=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
const rowsOf=async col=>(await col.get()).docs.map(doc=>[doc.id,doc.data()]);

const initial='Тестовое молоко',updated='Тестовое молоко 3,2%',target='shop-milk';
async function seed(){
  const key=randomUUID(),password='emulator-only-'+key;
  const users=await Promise.all(['a','b'].map(label=>auth.createUser({
    email:label+'-'+key+'@example.test',password,emailVerified:true,displayName:'QA '+label,
  })));
  const family=db.collection('families').doc('shopping-'+key);
  const transactions=family.collection('transactions');
  const day=new Date().toISOString();
  await family.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'Тестовая семья',budgetPolicy:'family'});
  await family.collection('config').doc('settings').set({currency:'₽',initialBalance:12345.67,initialBalanceDate:day.slice(0,10)});
  // A populated family has the built-in catalog already. Avoid racing bootstrap on two fresh devices.
  const source=(await readFile('constants.tsx','utf8')).split('export const INITIAL_CATEGORIES: Category[] = [')[1].split('];')[0];
  const catalog=source.split('\n').filter(line=>line.trim().startsWith('{ id:')).map(line=>
    Object.fromEntries([...line.matchAll(/(\w+): '([^']+)'/g)].map(([,k,v])=>[k,v])));
  assert.ok(catalog.length>70&&catalog.every(item=>item.id&&item.label&&item.color&&item.icon));
  const batch=db.batch();
  for(const item of catalog)batch.set(family.collection('categories').doc(item.id),item);
  await batch.commit();
  report.seededCategoryCount=catalog.length;
  await transactions.doc('qa1').set({id:'qa1',amount:123.45,type:'expense',category:'food',memberId:'a',userId:users[0].uid,date:day,note:'Тестовая покупка'});

  for(const [i,user] of users.entries()){
    const memberId=i?'b':'a';
    await db.collection('users').doc(user.uid).set({familyId:family.id,email:user.email});
    await family.collection('members').doc(memberId).set({id:memberId,userId:user.uid,name:i?'Тестовый Б':'Тестовый А',color:'#4A7C59',isAdmin:i===0});
    const member=family.collection('members').doc(user.uid);
    await member.collection('config').doc('settings').set({defaultBudgetMode:'family',startTab:'overview',theme:i?'dark':'light'});

  }
  const shop=family.collection('shopping');
  await shop.doc(target).set({id:target,title:initial,category:'dairy',memberId:'b',amount:'1',unit:'л',priority:'medium',completed:false,note:'Для завтрака',estimatedPrice:120});
  await shop.doc('shop-bread').set({id:'shop-bread',title:'Тестовый хлеб',category:'bakery',memberId:'a',amount:'2',unit:'шт',priority:'medium',completed:false});
  const snapshot=async()=>({
    items:await rowsOf(shop),operations:await rowsOf(transactions),members:await rowsOf(family.collection('members')),categories:await rowsOf(family.collection('categories')),
    bindings:await Promise.all(users.map(async u=>(await db.collection('users').doc(u.uid).get()).get('familyId'))),
    policy:(await family.get()).get('budgetPolicy'),
  });
  return {users,password,shop,family,snapshot};
}
async function signIn(p,fx,i,theme,r){
  p.setDefaultTimeout(7500);
  p.on('pageerror',err=>r.errors.push(err.message));
  p.on('console',m=>{if(['warning','error'].includes(m.type())&&/permission[- ]denied|insufficient permissions|allow statements|не удалось сохранить|could not restore|failed to save/i.test(m.text()))r.diagnostics.push({client:i,stage:step,kind:m.type(),message:m.text().split('projects/')[0].replace(/[a-zA-Z0-9_-]{20,}/g,'…').slice(0,170)});});
  p.on('response',resp=>{if(resp.status()>=400)r.http.push(new URL(resp.url()).pathname+':'+resp.status());});
  await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if((url.origin===origin&&!url.pathname.startsWith('/api/'))||
      ['http://127.0.0.1:8080','http://127.0.0.1:9099'].includes(url.origin))return route.continue();
    if(url.pathname.startsWith('/api/'))r.apiAttempts.push([route.request().method(),url.pathname]);
    r.blocked.add(url.origin);return route.abort();
  });
  await p.addInitScript(({theme,origin})=>{if(location.origin===origin)localStorage.setItem('theme',theme);},{theme,origin});
  await p.goto(origin+'/?money=1',{waitUntil:'domcontentloaded'});
  await p.getByPlaceholder('например: alexander или family1').fill(fx.users[i].email,{timeout:15000});
  await p.locator('input[type=password]').fill(fx.password);
  const login=p.waitForResponse(resp=>resp.url().startsWith('http://127.0.0.1:9099/')&&resp.url().includes('accounts:signInWithPassword')&&resp.request().method()==='POST');
  await button(p,'Войти').click();
  assert.equal((await (await login).json()).localId,fx.users[i].uid);

  await p.waitForFunction(()=>window.__budgetCrudTest?.network!==undefined,null,{timeout:25000});
  const home=p.locator('[data-money-pilot]:visible');
  await home.getByRole('heading',{name:'Обзор',exact:true}).waitFor({timeout:20000});
  assert.equal(await home.getAttribute('data-money-theme'),theme);
  await p.evaluate(()=>{
    const trace=window.__shop_trace={frames:0,legacy:0,urls:[],leftShop:0,watch:false};
    function scan(){
      trace.frames++;
      if(trace.urls.at(-1)!==location.href)trace.urls.push(location.href);
      const visible=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
      if([...document.querySelectorAll('[data-terra-tabbar],[data-terra-sidebar]')].some(visible))trace.legacy++;
      if(trace.watch&&!visible(document.querySelector('[data-money-workspace-shell="shopping"]')))trace.leftShop++;
      requestAnimationFrame(scan);
    }
    scan();
  });
  return home;
}
const checks=[],report={mode,checks,assertions:[],errors:[],http:[],diagnostics:[],blocked:new Set(),apiAttempts:[]};
let step='setup';
const safe=(name,value)=>{report.assertions.push({name,pass:!!value});assert.ok(value,name);};
const active=p=>p.evaluate(()=>{const a=document.activeElement;return a?.getAttribute('aria-label')||a?.getAttribute('placeholder')||a?.tagName;});
const clients=[];
let server,browser;
try{
  await mkdir(out,{recursive:true});
  server=await preview({configFile:'tests/fixtures/viteCrud.config.ts',build:{outDir:'dist-crud-money'},preview:{host,port,strictPort:true}});
  browser=await chromium.launch({executablePath:process.env.QA_CHROME||undefined,args:['--disable-dev-shm-usage','--disable-background-networking']});

  const fx=await seed();
  report.browser=browser.version();
  for(const [i,w] of [390,1440].entries()){
    const theme=i?'dark':'light',h=i?900:844;
    step='sign-in-'+w;
    const p=await browser.newPage({viewport:{width:w,height:h},isMobile:!i,hasTouch:!i,colorScheme:theme,serviceWorkers:'block',
      timezoneId:'Europe/Moscow',locale:'ru-RU',reducedMotion:i?'no-preference':'reduce'});
    const r={w,h,theme,states:{},probes:{}};checks.push(r);
    const home=await signIn(p,fx,i,theme,report);
    const shop=p.locator('[data-money-workspace-shell="shopping"]:visible');
    const nav=root=>root.getByRole('navigation',{name:i?'Основные разделы Money':'Основная навигация Money',exact:true});
    const editor=p.getByTestId('terra-shopping-editor');
    const title=editor.getByPlaceholder(i?'Например: Сыр маасдам, Хлеб, Яблоки...':'Например: Сыр Российский',{exact:true});
    const qty=editor.getByRole('textbox',{name:'Количество товара',exact:true});
    const row=shop.locator('[data-shopping-id="'+target+'"]');
    const close=button(editor,'Закрыть редактор товара'),save=button(editor,'Сохранить изменения');
    const tap=el=>i?el.click():el.tap();
    const shot=async label=>{await frames(p);await p.screenshot({path:out+'/'+w+'-'+label+'.png',animations:'disabled'});};
    const select=async()=>{
      await tap(button(nav(home),'Покупки'));
      await shop.getByTestId('shopping-scroll-container').waitFor();
      await row.waitFor();await frames(p);
      await p.evaluate(()=>{window.__shop_trace.watch=true;});
    };
    const revisit=async()=>{
      await p.evaluate(()=>{window.__shop_trace.watch=false;});
      await tap(button(nav(shop),'Обзор'));
      await home.getByRole('heading',{name:'Обзор',exact:true}).waitFor();
      await select();
    };
    const checkRow=async(label,name,amount)=>{
      await button(row,'Редактировать товар: '+name).waitFor();
      await row.locator('[data-shopping-quantity]').filter({hasText:new RegExp('^'+amount.replace('.','[.]')+'$')}).waitFor();
      const data=await row.evaluate(el=>Object.fromEntries(['title','quantity','unit','author','note'].map(k=>[k,el.querySelector('[data-shopping-'+k+']')?.textContent])));
      r.states[label]={...data,tab:await button(nav(shop),'Покупки').getAttribute('aria-current'),url:p.url()};
      assert.deepEqual(data,{title:name,quantity:amount,unit:'л',author:'Тестовый Б',note:'Для завтрака'});
      safe(w+': '+label+' Money active, same row and author',r.states[label].tab==='page'&&p.url()===origin+'/?money=1'&&await shop.locator('[data-shopping-id]').count()===2);
    };
    const open=async(name,amount)=>{
      await tap(button(row,'Редактировать товар: '+name));await editor.waitFor();
      await p.waitForFunction(el=>document.activeElement===el,await title.elementHandle(),{timeout:2000});
      await frames(p);
      assert.equal(await title.inputValue(),name);assert.equal(await qty.inputValue(),amount);
    };
    const hidden=async()=>{await editor.waitFor({state:'hidden'});await frames(p);};
    clients.push({i,w,p,r,shop,home,nav,row,editor,title,qty,close,save,tap,shot,select,revisit,checkRow,open,hidden});
  }
  step='joint-family';
  const base=await fx.snapshot();
  safe('2 accounts, one family, two items, one control transaction',base.members.length===2&&base.policy==='family'&&base.bindings.every(id=>id===fx.family.id)&&base.items.length===2&&base.operations.length===1);
  const verifyServer=async(label,name,amount)=>{
    const actual=await fx.snapshot();
    const expected=structuredClone(base);
    Object.assign(expected.items.find(([id])=>id===target)[1],{title:name,amount});
    assert.deepEqual(actual,expected);
    (report.server??=[]).push({label,items:actual.items,memberCount:actual.members.length,controlTransactions:actual.operations.length,unchangedCategories:actual.categories.length,bindingsIntact:actual.bindings.every(id=>id===fx.family.id)});
    safe(label+': only title/quantity fields; family, members, other item, transaction unchanged',true);
  };
  for(const c of clients){step='enter-'+c.w;await c.select();await c.checkRow('entered',initial,'1');await c.shot('list');}
  // The confirmation belongs to the editor. Continue cannot add an invisible Back step.
  const historyEntry=p=>p.evaluate(()=>({index:navigation.currentEntry.index,length:history.length,id:history.state?.modalId??null}));
  if(mode==='after')for(const {w,r,p,qty,tap,open,hidden,row} of clients){
    step='continued-draft-'+w;
    const h=r.history={list:await historyEntry(p)};
    const guard=p.getByRole('alertdialog'),resume=button(guard,'Продолжить редактирование');
    const back=()=>p.goBack({waitUntil:'commit'});
    await open(initial,'1');h.open=await historyEntry(p);
    safe(w+': one editor entry',h.open.index===h.list.index+1&&!!h.open.id);
    await qty.fill('2,45');await back();await guard.waitFor();
    await tap(resume);await guard.waitFor({state:'hidden'});h.resume=await historyEntry(p);
    safe(w+': Continue preserves draft without adding an entry',await qty.inputValue()==='2,45'&&
      h.resume.index===h.open.index&&h.resume.id===h.open.id&&h.resume.length===h.open.length);
    await back();await guard.waitFor();
    safe(w+': first subsequent Back prompts if still dirty',await qty.inputValue()==='2,45');
    await tap(resume);await guard.waitFor({state:'hidden'});
    await qty.fill('1');await back();await hidden();h.reverted=await historyEntry(p);
    safe(w+': first Back after revert returns to row and restores focus',h.reverted.index===h.list.index&&
      h.reverted.id===h.list.id&&h.reverted.length===h.open.length&&await row.evaluate(el=>el.contains(document.activeElement)));
  }
  for(const c of clients){
    const {w,i,r,p,editor,title,qty,save,tap,shot,open,hidden}=c;
    step='edit-'+w;
    await open(i?updated:initial,i?'1.25':'1');
    const next=i?'2.125':'1.25';
    if(!i)await title.fill(updated);
    await qty.fill(next.replace('.',','));
    await shot('edit');
    r.layout=await save.evaluate(el=>{const box=el.getBoundingClientRect();return {x:Math.round(box.x),y:Math.round(box.y),width:Math.round(box.width),height:Math.round(box.height),visible:box.x>=0&&box.y>=0&&box.bottom<=innerHeight+1&&box.right<=innerWidth+1,overflow:document.documentElement.scrollWidth-innerWidth};});
    safe(w+': visible save control and no horizontal page overflow',r.layout.visible&&r.layout.overflow<=1);
    step='save-'+w;await tap(save);await hidden();r.probes.afterSave=await active(p);
    if(mode==='after'){
      const h=r.history;
      await p.waitForFunction(index=>navigation.currentEntry.index===index,h.list.index,{timeout:2000});
      h.saved=await historyEntry(p);
      safe(w+': save consumes only the editor entry',h.saved.id===h.list.id&&h.saved.length===h.open.length);
    }
    for(const peer of clients){step='sync-'+w+'-to-'+peer.w;await peer.checkRow('saved-by-'+w,updated,next);}
    await verifyServer('saved-by-'+w,updated,next);
    await shot('saved');
    step='revisit-'+w;await c.revisit();await c.checkRow('revisited',updated,next);
    await open(updated,next);await shot('reopened');
    safe(w+': same editor data after overview and return',true);
    await tap(c.close);await hidden();
  }
  for(const c of clients){
    const {p,w,r,tap,close,editor,save,shot,open,hidden,title,qty}=c;
    step='keyboard-'+w;
    await open(updated,'2.125');
    const z=r.probes;
    z.semanticDialog=await editor.evaluate(el=>el.getAttribute('role')==='dialog'&&el.getAttribute('aria-modal')==='true');
    z.namedTitle=await title.evaluate(el=>!!(el.labels?.length||el.getAttribute('aria-labelledby')||el.getAttribute('aria-label')));
    await close.focus();await p.keyboard.press('Shift+Tab');await frames(p);
    z.reverseTarget=await active(p);z.reverseInside=await editor.evaluate(el=>el.contains(document.activeElement));
    await save.focus();await p.keyboard.press('Tab');await frames(p);
    z.forwardTarget=await active(p);z.forwardInside=await editor.evaluate(el=>el.contains(document.activeElement));
    await title.focus();await p.keyboard.press('Escape');
    await editor.waitFor({state:'hidden',timeout:850}).catch(()=>{});
    z.escapeClosed=!await editor.isVisible();
    if(!z.escapeClosed)await tap(close);
    await hidden();z.afterDismiss=await active(p);
    step='unsaved-'+w;
    await open(updated,'2.125');await title.fill('Несохранённый черновик');await tap(close);await frames(p);
    const guard=p.getByRole('alertdialog');
    await guard.waitFor({timeout:700}).catch(()=>{});
    z.dirtyGuard=await guard.isVisible();
    if(z.dirtyGuard){
      await shot('dirty');
      await button(guard,'Продолжить редактирование').click();await guard.waitFor({state:'hidden'});
      z.draftPreserved=await title.inputValue()==='Несохранённый черновик';
      z.editorRestored=await editor.evaluate(el=>el.contains(document.activeElement));
      await title.focus();await p.keyboard.press('Escape');
      await guard.waitFor();await p.keyboard.press('Escape');await guard.waitFor({state:'hidden'});
      z.escapePreserves=await title.inputValue()==='Несохранённый черновик'&&await editor.evaluate(el=>el.contains(document.activeElement));
      await p.goBack({waitUntil:'commit'});await guard.waitFor();
      await p.goBack({waitUntil:'commit'});await guard.waitFor({state:'hidden'});
      z.backPreserves=await title.inputValue()==='Несохранённый черновик'&&await editor.evaluate(el=>el.contains(document.activeElement));
      if(c.i)await tap(button(editor,'Отмена'));else await tap(close);
      await guard.waitFor();await tap(button(guard,'Выйти без сохранения'));await guard.waitFor({state:'hidden'});
    }
    await hidden();await c.checkRow('cancel-no-write',updated,'2.125');
    step='browser-back-'+w;
    await open(updated,'2.125');
    r.beforeBack=await p.evaluate(()=>window.__shop_trace);
    await shot('before-back');
    await p.goBack({waitUntil:'commit',timeout:1800}).catch(e=>{z.backError=e.message.slice(0,95);});
    await editor.waitFor({state:'hidden',timeout:850}).catch(()=>{});
    z.backUrl=p.url();z.backClosed=!await editor.isVisible()&&await c.shop.isVisible()&&p.url()===origin+'/?money=1';
    if(await editor.isVisible())await tap(close);
    await hidden();
    r.trace=(await p.evaluate(()=>window.__shop_trace))??r.beforeBack;
    if(await c.shop.isVisible())await c.checkRow('back',updated,'2.125');
    if(z.backClosed)await shot('back-list');
    if(mode==='after'){
      const h=r.history;h.final=await historyEntry(p);
      safe(w+': dismissals leave no stale history markers',h.final.id===h.list.id&&
        h.final.index===h.list.index&&h.final.length===h.open.length);
    }
    console.log(w,JSON.stringify(z),JSON.stringify(r.trace));
    for(const [k,v] of Object.entries({afterSave:z.afterSave==='Редактировать товар: '+updated,semanticDialog:z.semanticDialog,namedTitle:z.namedTitle,
        reverseInside:z.reverseInside,forwardInside:z.forwardInside,escapeClosed:z.escapeClosed,afterDismiss:z.afterDismiss==='Редактировать товар: '+updated,
        dirtyGuard:z.dirtyGuard&&z.draftPreserved,editorRestored:z.editorRestored,escapePreserves:z.escapePreserves,backPreserves:z.backPreserves,backClosed:z.backClosed,onlyMoney:r.trace?.legacy===0&&r.trace?.leftShop===0&&r.trace?.urls.length===1})){
      (r.results??={})[k]=Boolean(v);
    }
  }
  await verifyServer('final',updated,'2.125');
  safe('no unhandled application errors or failed server responses',!report.errors.length&&!report.http.length);
  safe('no API except blocked calendar bootstrap',report.apiAttempts.every(([method,path])=>method==='GET'&&path==='/api/calendar-telegram-sync'));
  if(mode==='after')for(const c of clients)for(const [k,v] of Object.entries(c.r.results))safe(c.w+': '+k,v);
  report.complete=true;
} catch(error){
  console.error(step,error.stack.slice(0,900));report.failure={step,error:error.message.slice(0,700)};process.exitCode=1;
  for(const c of clients)await c.shot('failed').catch(()=>{});
} finally{
  report.blocked=[...report.blocked];await writeFile(out+'/evidence.json',JSON.stringify(report,null,2));
  console.log(mode,report.complete?'journey complete':'incomplete',report.assertions.length);
  await browser?.close();await server?.close();await deleteApp(admin);
}

