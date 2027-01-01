import {measureOverviewDensity,overviewDensityIssues} from './densityAcceptance.mjs';
import {chromium} from 'playwright';
import http from 'node:http';import {readFile,mkdir,writeFile} from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
const dist=path.resolve('dist'),out=path.resolve(process.env.PILOT_EVIDENCE||'evidence-layout');await mkdir(out,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://127.0.0.1');const f=path.resolve(dist,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname.slice(1)));if(!f.startsWith(dist+'/'))throw Error('path');res.setHeader('content-type',mime[path.extname(f)]||'application/octet-stream');res.end(await readFile(f));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:process.env.CI==='true'?{}:{executablePath:'/tmp/chromium'}),headless:true,args:['--no-sandbox','--disable-gpu','--disable-background-networking','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost']});
const results=[],errors=[],vis=l=>l.filter({visible:true}).first(),ov=p=>p.getByTestId('overview-scroll-container'),money=s=>Number(s.replace(/[^0-9,.-]/g,'').replace(',','.'));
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
 await p.addInitScript(({fixed,records,settings,debts,hide})=>{const Native=Date;window.Date=new Proxy(Native,{construct(t,args){return Reflect.construct(t,args.length?args:[fixed]);},apply(t){return new t(fixed).toString();},get(t,k){return k==='now'?()=>fixed:Reflect.get(t,k);}});if(!sessionStorage.getItem('qa-seeded')){sessionStorage.setItem('qa-seeded','true');if(hide)localStorage.setItem('terra:hide-shared-budget:'+JSON.stringify([null,'demo-local-user']),'1');localStorage.setItem('local_transactions',JSON.stringify(records));localStorage.setItem('local_debts',JSON.stringify(debts));localStorage.setItem('local_members',JSON.stringify([{id:'m1',name:'QA',userId:'demo-local-user',color:'#4A7C59',isAdmin:true},{id:'m2',name:'Other QA',userId:'other-local-user',color:'#4A7C59',isAdmin:false}]));localStorage.setItem('local_settings',JSON.stringify(settings));localStorage.setItem('theme','light');}
 const original=matchMedia.bind(window);window.matchMedia=q=>{const r=original(q);return q==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};},{fixed:Date.parse(date),records,settings:{...config,...patch},debts,hide});
 await p.goto(origin,{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:/Локальный демо-режим/}).click();await ov(p).waitFor({state:'visible',timeout:20000});await p.waitForTimeout(500);
 const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('local_transactions')).map(x=>x.id).sort());check(name+' exact seed identities',records.map(x=>x.id).sort(),stored);
 return {p,ctx,name,chart:ov(p).getByTestId(width<768?'overview-chart-mobile':'overview-chart-desktop')};
}
const m=async loc=>money(await vis(loc).textContent({timeout:3000}));
async function report(s,e){const p=s.p;await vis(ov(p).getByRole('button',{name:'Отчёт месяца',exact:true})).click();const d=p.getByRole('dialog',{name:'Месячный финансовый отчёт'});await d.waitFor({state:'visible'});const o={};for(const k of ['income','expense','deposits','balance','reserve','available']){const txt=(await d.getByTestId('solis-report-'+k).textContent()).trim();o[k]=txt==='Не рассчитано'?null:money(txt);if(k in e)check(s.name+' report '+k,e[k],o[k]);}await d.getByRole('button',{name:'Закрыть отчёт'}).click();await d.waitFor({state:'hidden'});return o;}

async function snap(s,suffix){await s.p.screenshot({path:out+'/'+s.name+'-'+suffix+'.png'});await writeFile(out+'/'+s.name+'-'+suffix+'.txt',await s.p.locator('body').innerText());}
async function trial(name,fn){if(process.env.QA_ONLY&&!name.startsWith(process.env.QA_ONLY))return;try{await fn();}catch(e){results.push({name,status:'BLOCKED',detail:String(e)});console.log('BLOCKED',name,String(e));}}

const state=p=>p.evaluate(()=>({transactions:JSON.parse(localStorage.getItem('local_transactions')),debts:JSON.parse(localStorage.getItem('local_debts')),bills:JSON.parse(localStorage.getItem('local_settings')).mandatoryExpenses,manual:JSON.parse(localStorage.getItem('local_settings')).manualPaidExpenses}));
const row=(p,id)=>vis(p.locator('[data-budget-payment-row="'+id+'"]'));
const debt=(p,id)=>vis(p.locator('[data-solis-debt="'+id+'"]'));
async function nav(p,target){if(target==='overview'){await vis(p.locator('[data-solis-hub-button=overview]')).click();await ov(p).waitFor({state:'visible'});return;}if(await ov(p).isVisible()){await vis(ov(p).getByTestId('solis-action-mandatory')).click();await p.locator('[data-solis-shell][data-solis-section="payments"]').waitFor({state:'visible'});}if(target==='payments'&&await p.locator('[data-solis-shell][data-solis-section="payments"]').count())return;await vis(p.locator('.solis-section-strip').getByRole('button',{name:target==='payments'?'Платежи':'Долги',exact:true})).click();await p.locator('[data-solis-shell][data-solis-section="'+target+'"]').waitFor({state:'visible'});}
async function openReportHidden(p){await vis(ov(p).getByRole('button',{name:'Отчёт месяца',exact:true})).click();const d=p.getByRole('dialog',{name:'Месячный финансовый отчёт'});await d.waitFor({state:'visible'});return d;}
async function reportCore(s,e){if(!await ov(s.p).isVisible())await nav(s.p,'overview');await report(s,e);check(s.name+' mandatory reserve',e.reserve,await m(ov(s.p).getByTestId('solis-action-mandatory').locator('strong')));}

async function sums(s,i,e){const root=ov(s.p),dd=vis(root.locator('[data-overview-month-money]')).locator('dd');check(s.name+' own/family actual income',i,await m(dd.nth(0)));check(s.name+' own/family actual expense',e,await m(dd.nth(1)));check(s.name+' actual net',i-e,await m(root.getByTestId('overview-month-result').locator('strong')));}
async function shellCheck(s,theme){const p=s.p;check(s.name+' shell visible',true,await p.locator('[data-solis-shell]').isVisible());check(s.name+' theme preserved',theme==='dark',await p.evaluate(()=>document.documentElement.classList.contains('dark')));}
async function see(s,expected,kind){const p=s.p,r=ov(p),before=await state(p);await sums(s,expected.income,expected.expense);await report(s,expected);const cash=await vis(r.locator('.solis-hero [data-warm-money-value]')).textContent();check(s.name+' headline factual/unknown',expected.headline===null?'Не рассчитано':expected.headline,expected.headline===null?cash.trim():money(cash));const guide=await vis(r.getByTestId('overview-daily-summary')).locator('dd').first().textContent();if(expected.balance===null&&kind!=='filter'){check(s.name+' no calculated guide','—',guide.trim());check(s.name+' no predicted balance',0,await r.locator('.solis-estimate-detail').count());check(s.name+' explanatory text',true,/Начальный остаток|не действует/.test(await vis(r.getByTestId('overview-balance-explanation')).innerText()));}else{check(s.name+' numeric guide',true,/\d/.test(guide));}
 check(s.name+' finance view',kind==='personal'?'personal-only':'shared-available',await r.getAttribute('data-finance-view'));await shellCheck(s,kind==='personal'&&s.name.includes('dark')?'dark':'light');await snap(s,'overview');check(s.name+' actual records unchanged',before,await state(p));
}


try{
 const s=await profile('family-control',records,{},1440);
 try{
  const p=s.p,root=ov(p),before=await state(p),hero=vis(root.locator('.solis-hero'));
  const checkEq=(name,expected,actual)=>{assert.deepEqual(actual,expected,name);check(name,expected,actual)};
  checkEq('available',14900,await m(hero.locator('[data-warm-money-value]')));
  checkEq('ledger',15400,await m(hero.locator('.heritage-ledger strong')));
  checkEq('reserve',500,await m(hero.getByRole('button',{name:'Открыть подробности семейного резерва'}).locator('span').last()));
  await sums(s,7000,1600);
  checkEq('one visible available figure before disclosure',false,await hero.getByTestId('solis-allocation').isVisible());
  const breakdown=hero.locator('.solis-reserve-breakdown>summary');await breakdown.focus();await p.keyboard.press('Enter');
  checkEq('allocation disclosed',true,await hero.getByTestId('solis-allocation').isVisible());checkEq('setup reachable',true,await hero.getByTestId('overview-savings-setup').isVisible());checkEq('one savings setup',1,await root.getByTestId('overview-savings-setup').filter({visible:true}).count());checkEq('no duplicated account inside allocation',0,await hero.locator('.solis-reserve-breakdown').getByTestId('overview-savings-setup').count());
  await snap(s,'reserve-open');await breakdown.click();await vis(root.locator('.solis-forecast-disclosure>summary')).click();
  checkEq('forecast real plot visible',true,await vis(root.locator('.solis-trend svg')).isVisible());await snap(s,'forecast-open');
  await p.getByRole('button',{name:'Скрыть суммы',exact:true}).filter({visible:true}).click();
  await p.waitForFunction(()=>document.querySelector('[data-solis-overview]').getAttribute('data-warm-private')==='true');
  checkEq('privacy allocation absent',0,await root.getByTestId('solis-allocation').count());checkEq('privacy graph absent',0,await root.locator('.solis-trend svg').count());
  await p.getByRole('button',{name:'Показать суммы',exact:true}).filter({visible:true}).click();
  await p.waitForFunction(()=>document.querySelector('[data-solis-overview]').getAttribute('data-warm-private')==='false');
  checkEq('available restored',14900,await m(hero.locator('[data-warm-money-value]')));
  await vis(root.locator('.solis-forecast-disclosure>summary')).click();
  await vis(p.locator('[data-solis-lens-target="personal"]')).click();await p.waitForTimeout(300);
  checkEq('family amount remains',14900,await m(hero.locator('[data-warm-money-value]')));await sums(s,5000,1000);
  checkEq('family cash is explicitly labeled',true,await vis(root.getByText('Баланс и дневной ориентир остаются семейными.',{exact:true})).isVisible());
  checkEq('personal history does not show family projection',0,await root.locator('.solis-estimate-detail').count());
  const density=await measureOverviewDensity(root.getByTestId('overview-metrics-desktop'));assert.equal(density.todayScopeValid,true);assert.equal(density.todayInPeriod,true);assert.deepEqual(overviewDensityIssues(density),[],JSON.stringify(density));
  await p.getByRole('button',{name:'Предыдущий месяц',exact:true}).filter({visible:true}).click();await p.waitForFunction(()=>document.querySelector('[data-testid=overview-metrics-desktop]').dataset.currentPeriod==='false');const archived=await measureOverviewDensity(root.getByTestId('overview-metrics-desktop'));assert.equal(archived.todayCount,0);assert.deepEqual(overviewDensityIssues(archived),[],JSON.stringify(archived));
  await p.getByRole('button',{name:'Следующий месяц',exact:true}).filter({visible:true}).click();await p.waitForFunction(()=>document.querySelector('[data-testid=overview-metrics-desktop]').dataset.currentPeriod==='true');
  await vis(root.getByTestId('solis-action-mandatory')).click();await p.locator('[data-solis-shell][data-solis-section="payments"]').waitFor();await nav(p,'overview');
  checkEq('financial records unchanged',before,await state(p));
 }finally{await s.ctx.close()}
 for(const theme of ['light','dark'])for(const negative of [false,true]){
  const caseName='forecast-'+theme+'-'+(negative?'deficit':'positive');
  const sample=negative?records.map(r=>r.type==='expense'?{...r,amount:r.amount*100}:r):records;
  const f=await profile(caseName,sample,{theme},1440);try{const p=f.p,root=ov(p),value=vis(root.locator('.solis-forecast-summary-value'));assert.equal(await value.getAttribute('data-negative'),String(negative));assert.equal(await value.evaluate(e=>{const s=getComputedStyle(e),probe=document.createElement('span');probe.style.color='var('+ (e.dataset.negative==='true'?'--solis-danger':'--terra-primary-text') +')';e.append(probe);const correct=s.color===getComputedStyle(probe).color;probe.remove();return correct;}),true,'Semantic forecast tone');await snap(f,'tone');}finally{await f.ctx.close()}
 }
 const t=await profile('personal-unknown',records,{},390,'UTC','2027-01-15T13:00:00Z',[da,db],true);
 try{const p=t.p,root=ov(p);assert.equal(await p.locator('[data-solis-header] [data-solis-lens-target]').count(),0);assert.equal((await vis(root.locator('.solis-hero [data-warm-money-value]')).textContent()).trim(),'Не рассчитано');assert.equal(await root.locator('.solis-reserve-breakdown').count(),0);assert.equal(await root.getByRole('button',{name:'Настроить начальный остаток'}).filter({visible:true}).count(),1);assert.match(await vis(root.getByRole('button',{name:'Настроить начальный остаток'})).innerText(),/Не рассчитано/);assert.match(await vis(root.locator('[data-testid=overview-daily-summary]')).innerText(),/Укажите начальный остаток/);assert.doesNotMatch(await root.innerText(),/other-income|other-expense|Семейный календарь/);await sums(t,5000,1000);await vis(root.getByRole('button',{name:'Настроить начальный остаток'})).click();await p.getByRole('dialog',{name:'Настройки',exact:true}).waitFor({state:'visible'});await snap(t,'setup-open')}finally{await t.ctx.close()}
}finally{await writeFile(out+'/results-controls.json',JSON.stringify({results,errors},null,2));await browser.close();await new Promise(r=>server.close(r));if(errors.length)process.exitCode=1}
