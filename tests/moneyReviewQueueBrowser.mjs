// Run only with Firebase Auth and Firestore emulators, never a published app.
// Build: VITE_MONEY_PILOT=1 npx vite build --config tests/fixtures/viteCrud.config.ts --outDir dist-crud-money
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';

const host='127.0.0.1',port=4419,origin='http://'+host+':'+port;
if(process.env.FIRESTORE_EMULATOR_HOST!==host+':8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!==host+':9099')
  throw new Error('Requires loopback Firebase emulators; refusing to run');
const out='artifacts/money-review-final';
const admin=initializeApp({projectId:'demo-budget'},'queue-'+randomUUID());
const db=getFirestore(admin),auth=getAuth(admin);
const button=(root,name)=>root.getByRole('button',{name,exact:typeof name==='string'});
const frames=p=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
const rowsOf=async col=>(await col.get()).docs.map(doc=>[doc.id,doc.data()]);
const seeds=['Тестовая пекарня','Тестовый трамвай'];
const personal='Тестовый мост';
async function seed(theme){
  const key=randomUUID(),password='emulator-only-'+key;
  const users=await Promise.all(['a','b'].map(label=>auth.createUser({
    email:label+'-'+key+'@example.test',password,emailVerified:true,displayName:'QA '+label,
  })));
  const family=db.collection('families').doc('review-'+key);
  const transactions=family.collection('transactions');
  const day=new Date().toISOString();
  await family.set({ownerId:users[0].uid,members:users.map(u=>u.uid),name:'Тестовая семья',budgetPolicy:'family'});
  await family.collection('config').doc('settings').set({currency:'₽',initialBalance:12345.67,initialBalanceDate:day.slice(0,10)});
  await family.collection('categories').doc('food').set({id:'food',label:'Продукты',color:'#4A7C59',icon:'tag',transactionType:'expense'});
  await transactions.doc('qa1').set({id:'qa1',amount:123.45,type:'expense',category:'food',memberId:'a',userId:users[0].uid,date:day,note:'Тестовая покупка'});
  const queues=[];
  for(const [i,user] of users.entries()){
    const memberId=i?'b':'a';
    await db.collection('users').doc(user.uid).set({familyId:family.id,email:user.email});
    await family.collection('members').doc(memberId).set({id:memberId,userId:user.uid,name:i?'Тестовый Б':'Тестовый А',color:'#4A7C59',isAdmin:i===0});
    const member=family.collection('members').doc(user.uid);
    await member.collection('config').doc('settings').set({defaultBudgetMode:'family',startTab:'overview',theme});
    const queue=member.collection('alfaReview');queues.push(queue);
    for(const [j,note] of (i?[personal]:seeds).entries()){
      const id='alfa_'+String(i*2+j+1).repeat(40);
      await queue.doc(id).set({id,reason:'category',createdAt:day,row:{id,memberId,type:'expense',
        amount:[115.25,43.89][j],date:day,category:'other',note,rawNote:note}});
    }
  }
  return {users,password,queues,snapshot:()=>Promise.all([transactions,...queues].map(rowsOf))};
}
async function signIn(p,fx,i,theme,r){
  p.setDefaultTimeout(7500);
  p.on('pageerror',err=>r.errors.push(err.message));
  p.on('response',resp=>{if(resp.status()>=400)r.http.push(new URL(resp.url()).pathname+':'+resp.status());});
  await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if((url.origin===origin&&!url.pathname.startsWith('/api/'))||
      ['http://127.0.0.1:8080','http://127.0.0.1:9099'].includes(url.origin))return route.continue();
    if(url.pathname.startsWith('/api/'))r.apiAttempts.push([route.request().method(),url.pathname]);
    r.blocked.add(url.origin);return route.abort();
  });
  await p.addInitScript(theme=>localStorage.setItem('theme',theme),theme);
  await p.goto(origin+'/?money=1',{waitUntil:'domcontentloaded'});
  await p.getByPlaceholder('например: alexander или family1').fill(fx.users[i].email,{timeout:15000});
  await p.locator('input[type=password]').fill(fx.password);
  const login=p.waitForResponse(resp=>resp.url().startsWith('http://127.0.0.1:9099/')&&resp.url().includes('accounts:signInWithPassword')&&resp.request().method()==='POST');
  await button(p,'Войти').click();
  assert.equal((await (await login).json()).localId,fx.users[i].uid);
  await p.waitForFunction(()=>window.__budgetAlfaReviewProtocol===1&&window.__budgetCrudTest?.network!==undefined,null,{timeout:25000});
  const shell=p.locator('[data-money-pilot]:visible');
  await shell.getByTestId('alfa-review-open').waitFor({state:'visible',timeout:15000});
  assert.equal(await shell.getAttribute('data-money-theme'),theme);
  return shell;
}
const checks=[];
let server,browser;
try{
  await mkdir(out,{recursive:true});
  server=await preview({configFile:'tests/fixtures/viteCrud.config.ts',build:{outDir:'dist-crud-money'},preview:{host,port,strictPort:true}});
  browser=await chromium.launch({executablePath:process.env.QA_CHROME||undefined,args:['--disable-dev-shm-usage','--disable-background-networking']});
  const widths=(process.argv.slice(2).length?process.argv.slice(2).map(Number):[320,375,390,430,768,1024,1440,1920]);
  for(const w of widths)for(const theme of ['light','dark']){
    const h=({320:640,375:812,390:844,430:932,768:1024,1024:768,1440:900,1920:1080})[w];
    const label=w+'-'+theme;
    const r={label,passed:[],errors:[],http:[],blocked:new Set(),apiAttempts:[]};checks.push(r);
    const fx=await seed(theme),before=await fx.snapshot();
    const settings={viewport:{width:w,height:h},isMobile:w<768,hasTouch:w<768,colorScheme:theme,serviceWorkers:'block',
      timezoneId:'Europe/Moscow',locale:'ru-RU',reducedMotion:theme==='light'?'reduce':'no-preference'};
    const p=await browser.newPage(settings);
    let secondary;
    const pass=k=>r.passed.push(k);
    const click=async node=>w<768?node.tap():node.click();
    const shot=async n=>{await frames(p);await p.screenshot({path:out+'/'+label+'-'+n+'.png',animations:'disabled'});};
    const focused=async node=>{
      await node.waitFor({state:'visible'});
      await p.waitForFunction(el=>document.activeElement===el,await node.elementHandle(),{timeout:2200});
    };
    let step='login';
    try{
      const shell=await signIn(p,fx,0,theme,r);
      const open=shell.getByTestId('alfa-review-open');
      const menu=button(shell,'Действия и настройки Money');
      const bell=button(shell,'Открыть уведомления');
      const review=p.getByRole('dialog',{name:'Операции на разбор',exact:true});
      const edit=p.getByRole('dialog',{name:'Редактирование операции',exact:true});
      const back=async()=>{await p.goBack({waitUntil:'domcontentloaded'});await frames(p);};
      const ready=async()=>{
        await review.waitFor({state:'visible'});await focused(button(review,'Закрыть модальное окно'));
        assert.equal(await review.locator('[data-import-row]').count(),2);
        assert.equal(await review.locator('[data-needs-category=true]').count(),2);
        assert.deepEqual(await review.getByRole('textbox',{name:'Название операции в истории',exact:true}).evaluateAll(nodes=>nodes.map(n=>n.value)),seeds);
        assert.equal(await button(review,/Импортировать все/).isDisabled(),true);
        assert.equal(await review.getByText(personal,{exact:true}).count(),0);
      };
      step='overview';await click(open);await ready();await shot('review');
      r.review=await review.evaluate(node=>{
        const scroll=node.querySelector('[data-testid=import-scroll]'),foot=node.querySelector('[data-testid=import-footer]');
        return {width:node.clientWidth,scrollWidth:node.scrollWidth,feedHeight:scroll.clientHeight,overflow:scroll.scrollWidth-scroll.clientWidth,
          footerBottom:Math.ceil(foot.getBoundingClientRect().bottom),windowHeight:innerHeight,
          headerVisible:node.querySelector('[data-testid=import-header]').getBoundingClientRect().top>=-0.01,
          pageOverflow:document.documentElement.scrollWidth-innerWidth,theme:node.getAttribute('data-money-theme')};
      });
      assert(r.review.feedHeight>0&&r.review.overflow<=1&&r.review.pageOverflow<=1&&r.review.width+1>=r.review.scrollWidth&&r.review.footerBottom<=r.review.windowHeight&&r.review.headerVisible);
      pass('nonempty-queue');
      step='search';const search=review.getByRole('searchbox',{name:'Поиск по выписке'});
      await search.fill('трамвай');await review.locator('[data-import-row]').first().waitFor();
      assert.equal(await review.locator('[data-import-row]').count(),1);
      await search.fill('');assert.equal(await review.locator('[data-import-row]').count(),2);pass('search-and-reset');
      step='editor';const editTrigger=button(review,'Редактировать операцию '+seeds[0]);await click(editTrigger);await edit.waitFor();await shot('editor');
      const category=button(edit,'Выбрать категорию'),field=edit.getByRole('textbox',{name:'Название в истории'});
      r.previewLabel=(await category.innerText()).replace(/\s+/g,' ').trim();
      assert.match(r.previewLabel,/Не определено/);pass('unassigned-label');
      step='dirty-escape';await field.fill('Только черновик');
      await p.keyboard.press('Escape');
      const guard=edit.getByRole('group',{name:'Несохранённые изменения'});
      await guard.waitFor();await shot('editor-guard');await focused(button(guard,'Продолжить редактирование'));
      await click(button(guard,'Продолжить редактирование'));assert.equal(await field.inputValue(),'Только черновик');pass('editor-dirty-escape');
      step='dirty-back';await back();await guard.waitFor();
      await click(button(guard,'Не сохранять'));await edit.waitFor({state:'hidden'});await focused(editTrigger);
      assert.equal(await review.getByRole('textbox',{name:'Название операции в истории'}).first().inputValue(),seeds[0]);
      pass('dirty-back-and-discard');
      step='unchanged-draft';const unmodified=review.getByRole('textbox',{name:'Название операции в истории'}).first();
      await unmodified.fill('Правка, которую отменят');await unmodified.fill(seeds[0]);
      step='cancel';await click(button(review,'Отмена'));await review.waitFor({state:'hidden'});await focused(open);pass('undone-no-false-guard');pass('overview-focus-return');
      step='actions';await click(menu);await click(button(shell,/^На разбор/));await ready();await p.keyboard.press('Escape');await review.waitFor({state:'hidden'});await focused(menu);pass('actions-focus-return');
      step='notifications';const direct=await bell.isVisible();
      if(direct)await click(bell);else {await click(menu);await click(button(shell,'Уведомления'));}
      await click(p.getByTestId('notification-open-review'));await p.getByTestId('terra-notifications-dialog').waitFor({state:'hidden'});await ready();
      await click(button(review,'Закрыть модальное окно'));await review.waitFor({state:'hidden'});await focused(direct?bell:menu);pass(direct?'notification-return':'notification-via-menu-return');
      step='back-category';await click(open);await ready();
      const picker=button(review,'Выбрать категорию').first();await click(picker);
      assert.equal(await picker.getAttribute('aria-expanded'),'true');await back();await focused(picker);
      assert.equal(await picker.getAttribute('aria-expanded'),'false');pass('picker-one-level-back');
      step='back-review';await back();await review.waitFor({state:'hidden'});await focused(open);
      assert.equal(p.url(),origin+'/?money=1');pass('queue-one-level-back');
      step='inline';await click(open);await ready();
      const title=review.getByRole('textbox',{name:'Название операции в истории'}).first();await title.fill('Пробная правка');
      await back();const leave=p.getByRole('alertdialog',{name:'Выйти из разбора?'});await leave.waitFor();await shot('queue-guard');
      await click(button(leave,'Продолжить разбор'));await leave.waitFor({state:'hidden'});assert.equal(await title.inputValue(),'Пробная правка');
      await click(button(review,'Отмена'));await leave.waitFor();await click(button(leave,'Выйти без сохранения'));await review.waitFor({state:'hidden'});await focused(open);
      await click(open);await ready();await p.keyboard.press('Escape');await review.waitFor({state:'hidden'});await focused(open);
      pass('inline-draft-and-reopen');
      step='analyzer-back';await click(open);await ready();
      const analyze=button(review,/Предложить категории/);await click(analyze);
      const closeAnalyzer=button(p,'Закрыть анализатор');
      await closeAnalyzer.waitFor();await back();await closeAnalyzer.waitFor({state:'hidden'});await focused(analyze);
      await back();await review.waitFor({state:'hidden'});await focused(open);pass('analyzer-back');
      step='budget';const nav=shell.getByRole('navigation',{name:w<1024?'Основная навигация Money':'Основные разделы Money',exact:true});
      const budget=button(nav,'Бюджет');
      if(await budget.isVisible()){
        await click(budget);await p.locator('[data-heritage-section="budget"]:visible').first().waitFor();
        await click(open);await ready();await p.keyboard.press('Escape');await review.waitFor({state:'hidden'});await focused(open);
        assert.equal(await shell.getAttribute('data-heritage-section'),'budget');pass('budget-route-return');
      }else throw new Error('Budget entry not visible');
      step='second-owner';secondary=await browser.newPage(settings);const shellB=await signIn(secondary,fx,1,theme,r);
      await click(shellB.getByTestId('alfa-review-open'));const reviewB=secondary.getByRole('dialog',{name:'Операции на разбор',exact:true});await reviewB.waitFor();
      assert.deepEqual(await reviewB.getByRole('textbox',{name:'Название операции в истории'}).evaluateAll(nodes=>nodes.map(n=>n.value)),[personal]);
      await click(button(reviewB,'Отмена'));await reviewB.waitFor({state:'hidden'});pass('private-queue-second-owner');
      step='stale-owner';const id='alfa_'+'4'.repeat(40),createdAt=new Date().toISOString();
      await fx.queues[0].doc(id).set({id,reason:'category',createdAt,row:{id,memberId:'b',type:'expense',amount:27.43,date:createdAt,category:'other',note:'Тест несовпадения'}});
      const invalid=await fx.snapshot();
      await shell.getByText('На разбор: 3',{exact:true}).waitFor();await click(open);
      await p.getByText('Владелец операции изменился. Требуется проверка профиля.',{exact:true}).waitFor();
      assert.equal(await review.isVisible(),false);assert.deepEqual(await fx.snapshot(),invalid);pass('stale-owner-blocked');
      const end=await fx.snapshot();
      assert.deepEqual([end[0],end[1].slice(0,2),end[2]],before);pass('ledger-and-existing-queues-unchanged');
      step='network-and-theme';
      assert.deepEqual(r.errors,[]);assert.deepEqual(r.http,[]);
      // Each login mounts FamilyPlans. Its read-only subscription-status request
      // is expected but must be blocked before any network call leaves the page.
      assert.deepEqual(r.apiAttempts,[['GET','/api/calendar-telegram-sync'],['GET','/api/calendar-telegram-sync']]);
      assert.equal(r.review.theme,theme);
      pass('no-app-errors-or-unexpected-api');r.ok=true;
    } catch(e) {
      r.ok=false;r.step=step;r.reason=e.message.slice(0,650);
      r.active=await p.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.dataset.testid||document.activeElement?.tagName).catch(()=>null);
      await shot('failed').catch(()=>{});
    } finally {
      r.blocked=[...r.blocked];await secondary?.close();await p.close();
      await writeFile(out+'/'+label+'.json',JSON.stringify(r,null,2));
      console.log(label,r.passed.length,r.ok?'PASS':'FAIL '+r.step+' '+r.reason+' focus '+r.active);
    }
  }
  assert(checks.length&&checks.every(r=>r.ok),'Inspect '+out+' for actual failures');
}finally{
  await browser?.close();await server?.close();await deleteApp(admin);
}

