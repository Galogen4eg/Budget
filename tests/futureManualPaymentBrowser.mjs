import {chromium} from 'playwright';
import http from 'node:http';import {readFile,mkdir,writeFile} from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
const dist=path.resolve('dist'),out=path.resolve(process.env.PILOT_EVIDENCE||'evidence-future-manual');await mkdir(out,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://127.0.0.1');const f=path.resolve(dist,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname.slice(1)));if(!f.startsWith(dist+'/'))throw Error('path');res.setHeader('content-type',mime[path.extname(f)]||'application/octet-stream');res.end(await readFile(f));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
let browser;try{browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:process.env.CI==='true'?{}:{executablePath:'/tmp/chromium'}),headless:true,args:['--no-sandbox','--disable-gpu','--disable-background-networking','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost']});}catch(error){await new Promise(r=>server.close(r));throw error;}
const results=[],errors=[],vis=l=>l.filter({visible:true}).first(),ov=p=>p.getByTestId('overview-scroll-container');
const tx=(id,amount,type,category,date,extra={})=>({id,amount,type,category,date,note:id,payee:id,memberId:'m1',userId:'demo-local-user',...extra});



const a={id:'a',name:'QA Own bill',amount:80,day:20,memberId:'m1'};
const b={id:'b',name:'QA Other bill 91ABC',amount:420,day:20,memberId:'m2'};
const da={id:'da',name:'QA Own debt',totalAmount:1000,currentBalance:500,monthlyPayment:100,memberId:'m1',dueDate:'2027-01-20'};
const db={id:'db',name:'QA Other debt 91ABC',totalAmount:1000,currentBalance:500,monthlyPayment:100,memberId:'m2',dueDate:'2027-01-20'};
const config={defaultBudgetMode:'family',privacyMode:false,theme:'light',initialBalance:10000,initialBalanceDate:'2027-01-01',targetMonthlyBudget:1000,enableSmartReserve:true,manualReservedAmount:0,savingsRate:0,salaryDates:[20],mandatoryExpenses:[a,b],manualPaidExpenses:{},personalInitialBalanceDate:'2027-01-01'};
const records=[tx('own-income',5000,'income','salary','2027-01-05'),tx('own-expense-1',500,'expense','food','2027-01-06'),tx('own-expense-2',500,'expense','food','2027-01-07'),tx('other-income',2000,'income','salary','2027-01-05',{memberId:'m2',userId:'other-local-user'}),tx('other-expense',600,'expense','food','2027-01-06',{memberId:'m2',userId:'other-local-user'})];
function check(name,expected,actual){const pass=JSON.stringify(expected)===JSON.stringify(actual);const r={name,expected,actual,status:pass?'PASS':'FAIL'};results.push(r);console.log(JSON.stringify(r));}
async function profile(name,records,patch={},width=1440,tz='UTC',date='2027-01-15T13:00:00Z',debts=[da,db],hide=false){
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
try{
 const mismatchBill={...a,linkedDebtId:'da',expenseType:'debt',amount:80};
 const mismatchDebt={...da,linkedExpenseId:'a',monthlyPayment:100};
 const markedBill={id:'marked-regular',name:'QA old regular mark',amount:20,day:15,memberId:'m1'};
 const bills=[mismatchBill,b,markedBill],future='2027-02';
 for(const [width,theme] of [[1440,'light'],[390,'dark']]){
  const n=width+'-'+theme, s=await profile(n,records,{theme,mandatoryExpenses:bills,manualPaidExpenses:{[future]:['a','marked-regular']}},width,'Europe/Moscow','2027-01-15T13:00:00Z',[mismatchDebt,db]);
  try{
   const p=s.p, root=ov(p),before=await state(p),header=p.locator('[data-solis-header]');
   const next=async()=>{
    if(width<768){const picker=vis(header.getByRole('button',{name:/^Выбрать месяц:/}));await picker.click();await vis(header.getByRole('button',{name:'Следующий месяц',exact:true})).click();await picker.click();}
    else await vis(header.getByRole('button',{name:'Следующий месяц',exact:true})).click();
   };
   await next();
   const reserve=vis(root.getByRole('button',{name:/Открыть подробности (семейного|личного) резерва/}));
   await reserve.click();
   const dialog=p.getByRole('dialog',{name:'Структура резерва',exact:true});await dialog.waitFor();
   verify(n+' future notice',true,await dialog.getByText(/^Будущий период: отметку оплаты/).isVisible());
   verify(n+' future bulk button blocked',true,await dialog.getByRole('button',{name:'Отметить выбранные как оплаченные',exact:true}).isDisabled());
   verify(n+' future selections disabled',true,(await dialog.getByRole('checkbox').count())>0&&await dialog.getByRole('checkbox').first().isDisabled());
   verify(n+' future selected zero',true,/Выбрано: 0/.test(await dialog.innerText()));
   verify(n+' mismatched old marker removal exposed',true,await dialog.getByRole('button',{name:'Снять ручную отметку оплаты: QA Own bill',exact:true}).isVisible());
   await snap(s,'future-reserve');await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();await dialog.waitFor({state:'hidden'});
   await nav(p,'payments');
   await snap(s,'finance-entry');await vis(p.getByText(/^Будущий период: отметку оплаты/)).waitFor({state:'visible'});
   verify(n+' future notice in finance',true,await vis(p.getByText(/^Будущий период: отметку оплаты/)).isVisible());
   verify(n+' regular cannot add future mark',0,await row(p,'b').getByRole('button',{name:'Отметить платёж оплаченным вручную',exact:true}).count());
   verify(n+' old marker removable',true,await row(p,'marked-regular').getByRole('button',{name:'Снять ручную отметку оплаты',exact:true}).isVisible());
   verify(n+' mismatched mark removable',true,await row(p,'a').getByRole('button',{name:'Снять ручную отметку оплаты',exact:true}).isVisible());
   await row(p,'b').getByRole('button',{name:/Редактировать обязательный платёж/}).click();
   const edit=p.getByRole('dialog',{name:'Редактирование платежа',exact:true});await edit.waitFor();
   verify(n+' editor future add disabled',true,await edit.getByRole('button',{name:/Отметить оплаченным вручную/}).isDisabled());
   verify(n+' editor notice',true,await edit.getByText(/^Будущий период: отметку оплаты/).isVisible());
   await snap(s,'future-editor');await edit.getByRole('button',{name:'Закрыть',exact:true}).click();await edit.waitFor({state:'hidden'});
   await row(p,'a').getByRole('button',{name:'Снять ручную отметку оплаты',exact:true}).click();
   await row(p,'a').getByRole('button',{name:'Снять ручную отметку оплаты',exact:true}).waitFor({state:'hidden'});
   const after=await state(p);
   verify(n+' future removal keeps other mark', ['marked-regular'],after.manual[future]);
   verify(n+' future removal preserves debts',before.debts,after.debts);
   verify(n+' future removal preserves ledger',before.transactions,after.transactions);
   verify(n+' future removal preserves bills',before.bills,after.bills);
   await snap(s,'future-after');
  }finally{await s.ctx.close()}
 }
}finally{try{await writeFile(out+'/future-results.json',JSON.stringify({results,errors},null,2));}finally{try{await browser.close();}finally{await new Promise(r=>server.close(r));}}if(errors.length)process.exitCode=1}
