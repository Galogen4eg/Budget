// Focused visual QA for DebtSnowball, using synthetic debts and no backend writes.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const shots=process.env.DEBT_SCREENSHOTS;
if(shots)await mkdir(shots,{recursive:true});
const fixtureTime=Date.UTC(2026,11,8,12);
const date=n=>{const t=new Date(fixtureTime+n*86400e3);return [t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join('-');};
const dueThisMonth=()=>date(0).slice(0,8)+'15';
const debts=[
 {id:'d1',name:'Рассрочка на рабочую технику',totalAmount:45000,currentBalance:25000,monthlyPayment:5000,dueDate:dueThisMonth(),finalClosingDate:date(365),color:'#4a7c59',strategy:'manual'},
 {id:'d2',name:'Автокредит',totalAmount:120000,currentBalance:80000,monthlyPayment:8000,dueDate:date(-2),color:'#4a7c59',strategy:'manual'},
 {id:'d3',name:'Рассрочка с очень длинным названием магазина, которое должно переноситься',totalAmount:32000,currentBalance:0,monthlyPayment:2000,color:'#4a7c59',strategy:'manual'},
];
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
 name:'debt-fixture',enforce:'pre',
 resolveId(id,importer){
  if(id==='virtual:debt-fixture')return '\0debt-fixture';
  if(importer?.endsWith('/components/DebtSnowball.tsx')&&id==='../contexts/AuthContext')return '\0debt-auth';
  if(importer?.endsWith('/components/DebtSnowball.tsx')&&id==='../contexts/DataContext')return '\0debt-data';
  if(importer?.endsWith('/components/DebtSnowball.tsx')&&id==='../utils/db')return '\0debt-db';
 },
 load(id){
  if(id==='\0debt-auth')return 'export const useAuth=()=>({familyId:"fixture-family",user:{uid:"fixture-user"}})';
  if(id==='\0debt-data')return 'export const useData=()=>window.debtFixtureData';
  if(id==='\0debt-db')return 'export const generateUniqueId=()=>"fixture";export const updateItem=async(_family,_collection,id,changes)=>{window.debtCalls.push(["reminder",id,changes]);};export const deleteItem=async(_family,_collection,id)=>{window.debtCalls.push(["delete",id]);};';
  if(id==='\0debt-fixture')return `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Debt from '/components/DebtSnowball.tsx';const p=new URLSearchParams(location.search);document.documentElement.classList.toggle('dark',p.get('theme')==='dark');window.debtCalls=[];function Fixture(){const [debts,setDebts]=useState(p.has('empty')?[]:${JSON.stringify(debts)});window.debtFixtureData={householdPersonal:false,personalDisplayOnly:false,members:[{id:'owner',userId:'fixture-user'}],financialSettings:{mandatoryExpenses:[]},debts,transactions:[],saveDebtEdit:async(d,creating)=>{window.debtCalls.push(['edit',d.id]);setDebts(previous=>creating?[...previous,d]:previous.map(x=>x.id===d.id?d:x));},updateMandatoryPaymentBundle:async(_settings,items)=>{window.debtCalls.push(['payment',items[0].id]);if(window.debtFixtureReject)throw new Error('Временная ошибка проверки');setDebts(previous=>previous.map(x=>x.id===items[0].id?{...x,...items[0].changes}:x));}};return React.createElement(Debt,{debts,setDebts,settings:{privacyMode:p.has('private'),mandatoryExpenses:[],incomeSources:[],categories:[]},transactions:[],onClose:()=>document.documentElement.dataset.debtReturned='true'})};createRoot(document.querySelector('#root')).render(React.createElement(Fixture));`;
 },
 configureServer(s){s.middlewares.use('/debt-fixture',async(_,res)=>{
  res.setHeader('content-type','text/html');
  res.end(await s.transformIndexHtml('/debt-fixture','<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/terra-ui.css"><link rel="stylesheet" href="/terra-tailwind.css"><body style="background:var(--terra-canvas);color:var(--terra-ink)"><main id="root" class="p-3 sm:p-5 max-w-6xl mx-auto"></main><script type="module" src="/@id/virtual:debt-fixture"></script>'));
 });},
}],optimizeDeps:{include:['react','react-dom/client','lucide-react','framer-motion','recharts','sonner']}});
let browser;
const button=(root,name)=>root.getByRole('button',{name,exact:true});
const snap=async(page,name)=>{if(shots)await page.screenshot({path:shots+'/'+name+'.png',animations:'disabled',fullPage:false});};
const fit=async(control)=>{const b=await control.boundingBox();assert.ok(b&&b.width>=44&&b.height>=44,JSON.stringify(b));};
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 const url=server.resolvedUrls.local[0]+'debt-fixture';
 for(const [width,height,theme] of [[320,568,'light'],[390,844,'dark'],[568,320,'dark'],[768,840,'light'],[1440,900,'light']]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.setDefaultTimeout(8500);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(fixtureTime);
  await page.goto(url+'?theme='+theme);
  const summary=page.getByRole('region',{name:'Сводка по долгам'});
  await summary.waitFor();
  const list=page.getByRole('region',{name:'Список кредитных обязательств'});
  const card=list.getByRole('article').filter({hasText:'Рассрочка на рабочую технику'});
  await card.waitFor();
  await snap(page,'debts-'+theme+'-'+width);
  console.log('geometry',width,theme,JSON.stringify({summary:await summary.boundingBox(),first:await list.getByRole('article').first().boundingBox()}));
  if(process.env.DEBT_BASELINE==='1'){await page.close();continue;}
  assert.match(await summary.innerText(),/105[\s\u00a0]000/);
  assert.match(await card.innerText(),/25[\s\u00a0]000/);
  const other=list.getByRole('article').filter({hasText:'Автокредит'});
  assert.match(await other.innerText(),/Просрочено/);
  assert.match(await summary.innerText(),/Просроченный платёж/);
  assert.match(await list.getByRole('article').last().innerText(),/Долг закрыт/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await fit(button(card,'История'));await fit(button(card,'Внести платёж'));
  const dialogFits=async(dialog)=>{
   const bounds=await dialog.boundingBox();
   assert.ok(bounds&&bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=width+.5&&bounds.y+bounds.height<=height+.5,JSON.stringify(bounds));
   assert.ok(Math.abs((bounds.y+bounds.height/2)-height/2)<=2,'dialog is not centered: '+JSON.stringify(bounds));
   assert.ok(await dialog.evaluate(el=>[el,el.querySelector('[data-terra-dialog-body]')].every(node=>node.scrollWidth<=node.clientWidth+1)),'dialog overflow');
  };
  const historyOpener=button(card,'История');
  await historyOpener.click();
  const history=page.getByRole('dialog',{name:'Рассрочка на рабочую технику'});
  await dialogFits(history);
  await fit(button(history,'Закрыть окно'));
  const current=history.locator('[data-current-month="true"]');
  assert.equal(await current.count(),1);
  assert.equal(await history.locator('[data-current-month="false"]').getByRole('button').count(),0);
  await snap(page,'history-'+theme+'-'+width);
  await button(current,'Внести платёж').click();
  const payment=page.getByRole('dialog',{name:'Внести платёж?'});
  await dialogFits(payment);
  await fit(button(payment,'Внести платёж'));
  assert.ok(await button(payment,'Отмена').evaluate(el=>document.activeElement===el));
  for(let i=0;i<5;i++){
   await page.keyboard.press('Tab');
   assert.ok(await payment.evaluate(el=>el.contains(document.activeElement)||document.activeElement===document.body),'focus escaped dialog to underlying controls');
  }
  await snap(page,'payment-'+theme+'-'+width);
  await page.keyboard.press('Escape');
  await payment.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.debtCalls.length),0);
  assert.ok(await button(current,'Внести платёж').evaluate(el=>document.activeElement===el));
  await page.keyboard.press('Escape');
  await history.waitFor({state:'hidden'});
  assert.ok(await historyOpener.evaluate(el=>document.activeElement===el));
  await button(card,'Внести платёж').click();
  await page.evaluate(()=>window.debtFixtureReject=true);
  await button(payment,'Внести платёж').click();
  await payment.getByRole('alert').getByText('Временная ошибка проверки').waitFor();
  assert.match(await card.innerText(),/25[\s\u00a0]000/);
  await page.evaluate(()=>window.debtFixtureReject=false);
  await button(payment,'Внести платёж').click();
  await payment.waitFor({state:'hidden'});
  await card.getByText('25 000,00 ₽',{exact:true}).waitFor({state:'hidden'});
  assert.match(await card.innerText(),/20[\s\u00a0]000/);
  await button(card,'Отменить платёж').click();
  const reverse=page.getByRole('dialog',{name:'Снять отметку об оплате?'});
  await button(reverse,'Снять отметку').click();
  await reverse.waitFor({state:'hidden'});
  assert.match(await card.innerText(),/25[\s\u00a0]000/);
  const reminder=button(card,'Напоминания');
  await reminder.click();
  const notify=page.getByRole('dialog',{name:'Напоминания'});
  await dialogFits(notify);
  const toggle=notify.getByRole('switch',{name:'Сообщать о просрочке'});
  await fit(toggle);
  await toggle.focus();
  await page.keyboard.press('Space');
  assert.equal(await toggle.getAttribute('aria-checked'),'true');
  await notify.getByRole('spinbutton',{name:'За сколько дней напоминать'}).fill('5');
  await snap(page,'reminder-'+theme+'-'+width);
  await button(notify,'Готово').click();
  await reminder.click();
  assert.equal(await notify.getByRole('spinbutton').inputValue(),'5');
  await page.keyboard.press('Escape');
  await button(card,'Редактировать параметры долга').click();
  const editor=page.getByRole('dialog',{name:'Редактировать долг'});
  await dialogFits(editor);
  const cancelEditor=button(editor,'Отмена'), save=button(editor,'Сохранить');
  await fit(save);
  const bottom=await save.boundingBox();
  await editor.locator('[data-terra-dialog-body]').evaluate(el=>el.scrollTop=el.scrollHeight);
  assert.equal((await save.boundingBox()).y,bottom.y,'save footer moves during body scrolling');
  await editor.locator('[data-terra-dialog-body]').evaluate(el=>el.scrollTop=0);
  const auto=button(editor,'Авторасчёт');
  await auto.click();
  assert.equal(await auto.getAttribute('aria-pressed'),'true');
  assert.ok(await editor.getByRole('textbox',{name:'Месячный взнос'}).evaluate(el=>el.readOnly));
  await button(editor,'Вручную').click();
  await snap(page,'editor-'+theme+'-'+width);
  await button(editor,'Удалить запись').click();
  const confirm=page.getByRole('alertdialog');
  await dialogFits(confirm);
  assert.ok(await button(confirm,'Отмена').evaluate(el=>document.activeElement===el));
  await snap(page,'delete-'+theme+'-'+width);
  await page.keyboard.press('Escape');
  assert.ok(await button(editor,'Удалить запись').evaluate(el=>document.activeElement===el));
  await auto.click();
  await cancelEditor.click();assert.equal(await list.getByRole('article').count(),3);
  const closed=list.getByRole('article').last();
  await button(closed,'Удалить карточку').click();await button(confirm,'Удалить').click();
  assert.equal(await list.getByRole('article').count(),2);
  const calculator=button(page,'Калькулятор досрочного погашения');await fit(calculator);await calculator.click();
  const payoff=page.getByRole('dialog',{name:'Досрочное погашение'});
  await payoff.getByTestId('debt-payoff-result').waitFor();
  const result=await payoff.getByTestId('debt-payoff-result').innerText();
  await payoff.getByRole('slider').focus();await page.keyboard.press('End');
  assert.notEqual(await payoff.getByTestId('debt-payoff-result').innerText(),result);
  await dialogFits(payoff);
  await snap(page,'payoff-'+theme+'-'+width);
  await button(payoff,'Закрыть калькулятор').click();
  await button(page,'Добавить долг').click();
  const create=page.getByRole('dialog',{name:'Новый долг'});
  assert.equal(await button(create,'Вручную').getAttribute('aria-pressed'),'true');
  await create.getByLabel('Название').fill('Новый тестовый долг');
  await create.getByLabel('Дата закрытия').fill(date(365));
  await create.getByLabel('Дата взноса').fill(dueThisMonth());
  await create.getByLabel('Общая сумма').fill('1000,25');
  await create.getByLabel('Месячный взнос').fill('200');
  await button(create,'Сохранить').click();
  await create.waitFor({state:'hidden'});
  await list.getByRole('heading',{name:'Новый тестовый долг',exact:true}).waitFor();
  const exit=button(page,'Все сервисы');await fit(exit);await exit.click();assert.equal(await page.locator('html').getAttribute('data-debt-returned'),'true');
  assert.deepEqual(errors,[]);
  await page.close();
 }
 if(process.env.DEBT_BASELINE!=='1'){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.clock.setFixedTime(fixtureTime);
  await page.goto(url+'?private&theme=dark');
  const summary=page.getByRole('region',{name:'Сводка по долгам'});
  await summary.getByText('•••',{exact:true}).first().waitFor();
  assert.doesNotMatch(await summary.innerText(),/\d[\d\s.,]*₽|\d+%/);
  await snap(page,'private');
  await button(page,'Калькулятор досрочного погашения').click();
  const payoff=page.getByRole('dialog',{name:'Досрочное погашение'});
  assert.equal(await payoff.getByTestId('debt-payoff-result').count(),0);
  await page.keyboard.press('Escape');
  await page.goto(url+'?empty');await page.getByText('Нет долгов',{exact:true}).waitFor();
  await fit(button(page,'Добавить долг'));await snap(page,'empty');
  console.log('PASS exact balances, outstanding status, reachable controls, add/edit, reminders, payment and reversal, payment failure/retry, nested focus, delete, payoff, privacy, empty');
 }
}finally{await browser?.close();await server.close();}
