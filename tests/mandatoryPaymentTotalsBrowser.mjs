import {chromium} from 'playwright';
import http from 'node:http';import {readFile,mkdir,writeFile} from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
const dist=path.resolve('dist'),out=path.resolve(process.env.PILOT_EVIDENCE||'evidence-payment-totals');await mkdir(out,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://127.0.0.1');const f=path.resolve(dist,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname.slice(1)));if(!f.startsWith(dist+'/'))throw Error('path');res.setHeader('content-type',mime[path.extname(f)]||'application/octet-stream');res.end(await readFile(f));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
let browser;try{browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:process.env.CI==='true'?{}:{executablePath:'/tmp/chromium'}),headless:true,args:['--no-sandbox','--disable-gpu','--disable-background-networking','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost']});}catch(error){await new Promise(r=>server.close(r));throw error;}
const results=[],errors=[],vis=l=>l.filter({visible:true}).first(),ov=p=>p.getByTestId('overview-scroll-container');
const tx=(id,amount,type,category,date,extra={})=>({id,amount,type,category,date,note:id,payee:id,memberId:'m1',userId:'demo-local-user',...extra});



const mk=(id,name,amount,extra={})=>({id,name,amount,day:20,memberId:'m1',remind:false,...extra});
const billA=mk('a','QA low bill',100,{linkedDebtId:'da',expenseType:'debt'});
const billB=mk('b','QA high bill',200,{linkedDebtId:'db',expenseType:'debt'});
const regular=mk('regular','QA overpaid regular',100);
const manual=mk('manual','QA manual',50),open=mk('open','QA open',40);
const closed=mk('closed','QA closed debt',80,{linkedDebtId:'dc',expenseType:'debt'});
const invalid=mk('invalid','QA unknown estimate',0,{linkedDebtId:'di',expenseType:'debt'});
const loan=(id,bill,monthlyPayment,currentBalance=500,extra={})=>({id,name:'QA '+id,totalAmount:1000,currentBalance,monthlyPayment,memberId:'m1',dueDate:'2027-01-20',linkedExpenseId:bill,color:'#4A7C59',...extra});
const bills=[billA,billB,regular,manual,open,closed,invalid];
const defaultDebts=[loan('da','a',200),loan('db','b',100),loan('dc','closed',80,0),loan('di','invalid',0)];
const config={defaultBudgetMode:'family',privacyMode:false,theme:'light',initialBalance:10000,initialBalanceDate:'2026-12-01',targetMonthlyBudget:1000,enableSmartReserve:true,manualReservedAmount:0,savingsRate:0,salaryDates:[20],mandatoryExpenses:bills,manualPaidExpenses:{'2027-01':['manual']},personalInitialBalanceDate:'2026-12-01',personalInitialBalance:3000};
const pay=(id,amount,bill,date='2027-01-10',extra={})=>tx(id,amount,'expense','debt',date,{linkedExpenseId:bill,...extra});
const records=[tx('income',5000,'income','salary','2027-01-05'),pay('partial-a',150,'a'),pay('partial-b',150,'b'),pay('over',130,'regular'),pay('manual-part',10,'manual'),pay('closed-actual',90,'closed'),pay('closed-history',120,'closed','2026-12-10'),pay('future-row',1000,'a','2027-01-20')];
function check(name,expected,actual){const pass=JSON.stringify(expected)===JSON.stringify(actual);const r={name,expected,actual,status:pass?'PASS':'FAIL'};results.push(r);console.log(JSON.stringify(r));}
async function profile(name,records,patch={},width=1440,tz='UTC',date='2027-01-15T13:00:00Z',debts=defaultDebts,hide=false){
 const ctx=await browser.newContext({viewport:{width,height:width<768?844:1080},timezoneId:tz,serviceWorkers:'block',reducedMotion:'reduce'});const p=await ctx.newPage();p.setDefaultTimeout(5000);p.on('pageerror',e=>errors.push({name,error:String(e)}));
 await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await p.addInitScript(({fixed,records,settings,debts,hide})=>{const Native=Date;window.Date=new Proxy(Native,{construct(t,args){return Reflect.construct(t,args.length?args:[fixed]);},apply(t){return new t(fixed).toString();},get(t,k){return k==='now'?()=>fixed:Reflect.get(t,k);}});if(!sessionStorage.getItem('qa-seeded')){sessionStorage.setItem('qa-seeded','true');if(hide)localStorage.setItem('terra:hide-shared-budget:'+JSON.stringify([null,'demo-local-user']),'1');localStorage.setItem('local_transactions',JSON.stringify(records));localStorage.setItem('local_debts',JSON.stringify(debts));localStorage.setItem('local_members',JSON.stringify([{id:'m1',name:'QA',userId:'demo-local-user',color:'#4A7C59',isAdmin:true},{id:'m2',name:'Other QA',userId:'other-local-user',color:'#4A7C59',isAdmin:false}]));localStorage.setItem('local_settings',JSON.stringify(settings));localStorage.setItem('theme',settings.theme);}
 const original=matchMedia.bind(window);window.matchMedia=q=>{const r=original(q);return q==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};},{fixed:Date.parse(date),records,settings:{...config,...patch},debts,hide});
 await p.goto(origin,{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:/Локальный демо-режим/}).click();await ov(p).waitFor({state:'visible',timeout:20000});await p.waitForTimeout(500);
 const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('local_transactions')).map(x=>x.id).sort());check(name+' exact seed identities',records.map(x=>x.id).sort(),stored);
 return {p,ctx,name,chart:ov(p).getByTestId(width<768?'overview-chart-mobile':'overview-chart-desktop')};
}
async function snap(s,suffix){await s.p.screenshot({path:out+'/'+s.name+'-'+suffix+'.png'});await writeFile(out+'/'+s.name+'-'+suffix+'.txt',await s.p.locator('body').innerText());}
const state=p=>p.evaluate(()=>({transactions:JSON.parse(localStorage.getItem('local_transactions')),debts:JSON.parse(localStorage.getItem('local_debts')),bills:JSON.parse(localStorage.getItem('local_settings')).mandatoryExpenses,manual:JSON.parse(localStorage.getItem('local_settings')).manualPaidExpenses}));
const row=(p,id)=>vis(p.locator('[data-budget-payment-row="'+id+'"]'));
async function nav(p,target){if(target==='overview'){await vis(p.locator('[data-solis-hub-button=overview]')).click();await ov(p).waitFor({state:'visible'});return;}if(await ov(p).isVisible()){await vis(ov(p).getByTestId('solis-action-mandatory')).click();await p.locator('[data-solis-shell][data-solis-section="payments"]').waitFor({state:'visible'});}if(target==='payments'&&await p.locator('[data-solis-shell][data-solis-section="payments"]').count())return;await vis(p.locator('.solis-section-strip').getByRole('button',{name:target==='payments'?'Платежи':'Долги',exact:true})).click();await p.locator('[data-solis-shell][data-solis-section="'+target+'"]').waitFor({state:'visible'});}
const verify=(name,expected,actual)=>{assert.deepEqual(actual,expected,name);check(name,expected,actual)};
const amount=s=>Number(s.replace(/[^0-9,.-]/g,'').replace(',','.'));
const kpi=(p,id)=>p.getByTestId('solis-payments-'+id);
const metricText=async(p,id)=>kpi(p,id).evaluate(el=>el.closest('section').textContent);
const reserveDialog=async p=>{await vis(ov(p).getByRole('button',{name:/Открыть подробности (?:(?:семейного|личного) )?резерва/})).click();const d=p.getByRole('dialog',{name:'Структура резерва',exact:true});await d.waitFor();return d;};
const reserveBill=(d,name)=>d.locator('[data-reserve-bill]').filter({hasText:name});
const closeReserve=async d=>{await d.getByRole('button',{name:'Закрыть',exact:true}).click();await d.waitFor({state:'hidden'});};
const prevMonth=async(p,width)=>{const header=p.locator('[data-solis-header]');if(width<768){const picker=vis(header.getByRole('button',{name:/^Выбрать месяц:/}));await picker.click();await vis(header.getByRole('button',{name:'Предыдущий месяц',exact:true})).click();await picker.click();}else await vis(header.getByRole('button',{name:'Предыдущий месяц',exact:true})).click();};
const checkCurrent=async(s,smart=true)=>{
 const {p,name:n}=s,before=await state(p);
 const d=await reserveDialog(p);
 verify(n+' reserve total',smart?'Не рассчитано':0,smart?(await d.getByTestId('reserve-total').textContent()).trim():amount(await d.getByTestId('reserve-total').textContent()));
 if(smart){verify(n+' paired unknown leaves known subtotal',true,/Обязательные платежи · из известных\s*140/.test(await d.innerText()));verify(n+' paired unknown availability withheld',true,/Свободно после резервов\s*Не рассчитано/.test(await d.innerText()));}
 const ar=reserveBill(d,'QA low bill');
 verify(n+' reserve mismatch estimated remaining',true,/Оценка остатка\s*50/.test(await ar.innerText()));
 verify(n+' reserve mismatch plan',true,/Оценка плана: 200/.test(await ar.innerText()));
 verify(n+' reserve mismatch actual',true,/Операциями: 150/.test(await ar.innerText()));
 verify(n+' reserve overpay actual',true,/Операциями: 130/.test(await reserveBill(d,'QA overpaid regular').innerText()));
 verify(n+' reserve closed actual',true,/Операциями: 90/.test(await reserveBill(d,'QA closed debt').innerText()));
 await snap(s,'reserve');await closeReserve(d);
 await nav(p,'payments');await kpi(p,'planned').waitFor();
 verify(n+' estimated plan',590,amount(await kpi(p,'planned').textContent()));
 verify(n+' exact actual paid',530,amount(await kpi(p,'paid').textContent()));
 verify(n+' exact outstanding',140,amount(await kpi(p,'outstanding').textContent()));
 verify(n+' covered / outside plan separated',true,/В счёт плана: 410.*не зачтено: 120/.test(await metricText(p,'paid')));
 verify(n+' separate manual amount',true,/40.*не расходные операции/.test(await p.getByTestId('solis-payments-manual-coverage').innerText()));
 verify(n+' reserve on/off truthful',true,(await metricText(p,'outstanding')).includes(smart?'Резерв требует проверки':'Умный резерв отключён'));
 verify(n+' no invalid schedule as certain zero',true,(await row(p,'invalid').innerText()).includes('Корректная сумма не определена'));
 verify(n+' row mismatch both directions same estimate',true,(await Promise.all(['a','b'].map(id=>row(p,id).innerText()))).every(t=>/Оценка плана: 200.*Оценка остатка: 50/.test(t)));
 verify(n+' row overpay actual untruncated',true,/Операциями: 130/.test(await row(p,'regular').innerText()));
 verify(n+' no horizontal overflow',true,await p.locator('[data-solis-finance-view=payments]').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await snap(s,'payments');
 verify(n+' no writes',before,await state(p));
};
try{
 for(const [width,theme] of [[1440,'light'],[1440,'dark'],[390,'light'],[390,'dark']]){
  const n=width+'-'+theme,s=await profile(n,records,{theme},width,'Europe/Moscow');try{
   await checkCurrent(s);
   if(width===1440&&theme==='light'){
    await prevMonth(s.p,width);
    await kpi(s.p,'planned').waitFor();
    await s.p.waitForFunction(()=>document.querySelector('[data-testid="solis-payments-planned"]')?.textContent?.includes('670'));
    verify(n+' historical closed scheduled amount retained',670,amount(await kpi(s.p,'planned').textContent()));
    verify(n+' historical actual preserved',120,amount(await kpi(s.p,'paid').textContent()));
    verify(n+' historical outstanding',590,amount(await kpi(s.p,'outstanding').textContent()));
    verify(n+' historical closed row not labelled closed',true,!(await row(s.p,'closed').innerText()).includes('Долг закрыт'));
    await snap(s,'historical');
   }
  }finally{await s.ctx.close()}
 }
 // Native reproduction of legacy standalone malformed schedule: all invalid
 // values remain untouched; new mark routes blocked, old marker removable.
 const malformed=[mk('bad-zero','QA bad zero',0),mk('bad-negative','QA bad negative',-5),mk('bad-null','QA bad null',null),mk('bad-fraction','QA bad fraction',10.001),mk('bad-unsafe','QA bad unsafe',9007199254740991)];
 const badRows=[pay('unknown-actual',25,'bad-zero')];
 for(const [width,theme] of [[1440,'light'],[390,'dark']]){
  const n='standalone-'+width+'-'+theme, s=await profile(n,badRows,{theme,mandatoryExpenses:malformed,manualPaidExpenses:{'2027-01':['bad-negative']}},width,'Europe/Moscow',undefined,[]);
  try{
   const {p}=s,before=await state(p);
   verify(n+' overview actual balance remains visible',true,/9\s?975/.test(await ov(p).innerText()));
   verify(n+' overview unsafe reserve never shown',false,/9\s?007\s?199\s?254\s?741/.test(await ov(p).innerText()));
   const d=await reserveDialog(p);
   for(const bill of malformed){
    const billRow=reserveBill(d,bill.name),checkbox=billRow.getByRole('checkbox');
    verify(n+' '+bill.id+' reserve not selectable',true,await checkbox.isDisabled());
    verify(n+' '+bill.id+' reserve no zero payable',true,(await billRow.innerText()).includes('Сумма не определена'));
   }
   verify(n+' no bulk selected',true,/Выбрано: 0/.test(await d.innerText()));
   verify(n+' bulk disabled',true,await d.getByRole('button',{name:'Отметить выбранные как оплаченные',exact:true}).isDisabled());
   verify(n+' incomplete reserve disclosed',true,(await d.innerText()).includes('неполная оценка'));
   verify(n+' unsafe reserve total unavailable','Не рассчитано',(await d.getByTestId('reserve-total').textContent()).trim());
   verify(n+' unsafe reserve never shown',false,/9\s?007\s?199\s?254\s?741/.test(await d.innerText()));
   verify(n+' free after unreliable reserve unknown',true,/Свободно после резервов\s*Не рассчитано/.test(await d.innerText()));
   await snap(s,'reserve');await closeReserve(d);
   await nav(p,'payments');await kpi(p,'planned').waitFor();
   verify(n+' plan unknown','Не рассчитано',(await kpi(p,'planned').textContent()).trim());
   verify(n+' outstanding unknown','Не рассчитано',(await kpi(p,'outstanding').textContent()).trim());
   verify(n+' actual retained',25,amount(await kpi(p,'paid').textContent()));
   for(const bill of malformed){
    const billRow=row(p,bill.id);
    verify(n+' '+bill.id+' new manual absent',0,await billRow.getByRole('button',{name:'Отметить платёж оплаченным вручную'}).count());
    verify(n+' '+bill.id+' requires correction',true,(await billRow.innerText()).includes('Корректная сумма не определена'));
   }
   verify(n+' no mutation from viewing and disabled routes',before,await state(p));
   await row(p,'bad-zero').getByRole('button',{name:/Редактировать обязательный платёж/}).click();
   const edit=p.getByRole('dialog',{name:'Редактирование платежа',exact:true});await edit.waitFor();
   verify(n+' editor new mark blocked',true,await edit.getByRole('button',{name:/Отметить оплаченным вручную/}).isDisabled());
   await snap(s,'editor');await edit.getByRole('button',{name:'Закрыть',exact:true}).click();await edit.waitFor({state:'hidden'});
   await row(p,'bad-negative').getByRole('button',{name:'Снять ручную отметку оплаты'}).click();
   await row(p,'bad-negative').getByRole('button',{name:'Снять ручную отметку оплаты'}).waitFor({state:'hidden'});
   const after=await state(p);verify(n+' old mark removed',[],after.manual['2027-01']);verify(n+' undo preserves bills',before.bills,after.bills);verify(n+' undo preserves ledger',before.transactions,after.transactions);verify(n+' undo preserves debts',before.debts,after.debts);
   await snap(s,'payments');
  }finally{await s.ctx.close()}
 }
 const mixedUnknown=await profile('standalone-mixed',[pay('unknown-actual',25,'bad-zero'),pay('known-actual',10,'regular')],{mandatoryExpenses:[malformed[0],regular],manualPaidExpenses:{}},390,'Europe/Moscow',undefined,[]);
 try{const p=mixedUnknown.p;await nav(p,'payments');await kpi(p,'planned').waitFor();
  verify('mixed known subtotal',100,amount(await kpi(p,'planned').textContent()));
  verify('mixed known outstanding',90,amount(await kpi(p,'outstanding').textContent()));
  verify('mixed full actual retained',35,amount(await kpi(p,'paid').textContent()));
  verify('mixed incomplete clearly labelled',true,/неполная оценка/.test(await metricText(p,'planned')));
  await snap(mixedUnknown,'payments');
 }finally{await mixedUnknown.ctx.close();}
 for(const [name,bill,linked,paid,expectedReserve,expectedPlan] of [
  ['linked-one-valid',billA,loan('da','a',200),150,50,200],
  ['closed-both-invalid',{...closed,amount:0},loan('dc','closed',0,0),90,0,0]
 ]){
  const one=await profile(name,[pay(name+'-actual',paid,bill.id)],{mandatoryExpenses:[bill],manualPaidExpenses:{}},390,'Europe/Moscow',undefined,[linked]);
  try{const p=one.p,d=await reserveDialog(p);
   verify(name+' reserve correctly known',expectedReserve,amount(await d.getByTestId('reserve-total').textContent()));
   await snap(one,'reserve');await closeReserve(d);await nav(p,'payments');await kpi(p,'planned').waitFor();
   verify(name+' known plan exact',expectedPlan,amount(await kpi(p,'planned').textContent()));
   verify(name+' full actual exact',paid,amount(await kpi(p,'paid').textContent()));
   verify(name+' outstanding exact',expectedReserve,amount(await kpi(p,'outstanding').textContent()));
   await snap(one,'payments');
  }finally{await one.ctx.close();}
 }
 const off=await profile('smart-off',records,{enableSmartReserve:false},390,'Europe/Moscow');try{await checkCurrent(off,false);}finally{await off.ctx.close();}
 const privateProfile=await profile('privacy',records,{privacyMode:true,theme:'dark'},390,'Europe/Moscow');try{
  const {p}=privateProfile;const before=await state(p);const diagnostic=/корректная сумма|сумма не определена|требует проверки|требуется сверка|неполная оценка|оценка остатка|уточните суммы|согласуйте их|проверьте суммы/i;
  verify('privacy overview diagnostic neutral',false,diagnostic.test(await ov(p).innerText()));const d=await reserveDialog(p);
  verify('privacy reserve no actual numeric details',0,await d.getByText(/^Операциями:/).count());verify('privacy reserve diagnostic neutral',false,diagnostic.test(await d.innerText()));await snap(privateProfile,'reserve');await closeReserve(d);
  await nav(p,'payments');await kpi(p,'planned').waitFor();
  for(const id of ['planned','paid','outstanding'])verify('privacy '+id,'•••',(await kpi(p,id).textContent()).trim());
  verify('privacy no new amount/details elements',0,await p.locator('[data-payment-estimate],[data-payment-actual],[data-testid=solis-payments-manual-coverage]').count());
  verify('privacy payment row diagnostic neutral',false,diagnostic.test(await p.locator('[data-solis-finance-view=payments]').innerText()));
  await snap(privateProfile,'payments');verify('privacy no writes',before,await state(p));
 }finally{await privateProfile.ctx.close();}
 const hiddenDebt=loan('hidden','a',98765.43,500,{memberId:'m2',name:'QA secret debt'});
 const hidden=await profile('hidden-link',[pay('secret-linked',54321.67,'a','2027-01-10',{memberId:'m2',userId:'other-local-user'})],{mandatoryExpenses:[{...billA,linkedDebtId:'hidden'}],manualPaidExpenses:{}},390,'Europe/Moscow',undefined,[hiddenDebt],true);
 try{
  const {p}=hidden,before=await state(p);const d=await reserveDialog(p);
  verify('hidden reserve unavailable','Недоступно',(await d.getByTestId('reserve-total').innerText()).trim());
  verify('hidden reserve no leakage',false,/98\s?765|54\s?321|QA secret debt/.test(await d.innerText()));await snap(hidden,'reserve');await closeReserve(d);
  await nav(p,'payments');await kpi(p,'planned').waitFor();
  for(const id of ['planned','paid','outstanding'])verify('hidden '+id,'Недоступно',(await kpi(p,id).textContent()).trim());
  verify('hidden no derived row fields',0,await row(p,'a').locator('[data-payment-estimate],[data-payment-actual]').count());
  verify('hidden payment page no leakage',false,/98\s?765|54\s?321|QA secret debt/.test(await p.locator('[data-solis-finance-view=payments]').innerText()));await snap(hidden,'payments');
  verify('hidden no writes',before,await state(p));
 }finally{await hidden.ctx.close();}
}finally{try{await writeFile(out+'/payment-results.json',JSON.stringify({results,errors},null,2));}finally{try{await browser.close();}finally{await new Promise(r=>server.close(r));}}if(errors.length)process.exitCode=1}
