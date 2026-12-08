// Focused visual QA for DebtSnowball, using synthetic debts and no backend writes.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const shots=process.env.DEBT_SCREENSHOTS;
if(shots)await mkdir(shots,{recursive:true});
const date=n=>{const t=new Date(Date.now()+n*86400e3);return [t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join('-');};
const debts=[
 {id:'d1',name:'Рассрочка на рабочую технику',totalAmount:45000,currentBalance:25000,monthlyPayment:5000,dueDate:date(3),color:'#4a7c59',strategy:'manual'},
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
  if(id==='\0debt-auth')return 'export const useAuth=()=>({familyId:null,user:null})';
  if(id==='\0debt-data')return `export const useData=()=>({householdPersonal:false,personalDisplayOnly:false,members:[],financialSettings:{mandatoryExpenses:[]},debts:${JSON.stringify(debts)},transactions:[]})`;
  if(id==='\0debt-db')return 'export const generateUniqueId=()=>"fixture";export const updateItem=()=>{throw Error("No backend")};export const deleteItem=updateItem;';
  if(id==='\0debt-fixture')return `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Debt from '/components/DebtSnowball.tsx';const p=new URLSearchParams(location.search);document.documentElement.classList.toggle('dark',p.get('theme')==='dark');function Fixture(){const [debts,setDebts]=useState(p.has('empty')?[]:${JSON.stringify(debts)});return React.createElement(Debt,{debts,setDebts,settings:{privacyMode:p.has('private'),mandatoryExpenses:[],incomeSources:[],categories:[]},transactions:[],onClose:()=>document.documentElement.dataset.debtReturned='true'})};createRoot(document.querySelector('#root')).render(React.createElement(Fixture));`;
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
 for(const [width,height,theme] of [[320,568,'light'],[390,844,'dark'],[768,840,'light'],[1440,900,'light']]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.setDefaultTimeout(8500);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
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
  await button(card,'История').click();
  const history=page.getByRole('dialog',{name:'Рассрочка на рабочую технику'});
  await history.waitFor();
  await button(history,'Закрыть окно').click();
  await history.waitFor({state:'hidden'});
  await button(card,'Редактировать параметры долга').click();
  const editor=page.getByRole('dialog',{name:/редактир|измен|параметр/iu});
  await editor.waitFor();
  await button(editor,'Закрыть окно').click();
  await button(card,'Удалить карточку').click();
  const confirm=page.getByRole('alertdialog');
  await confirm.waitFor();await button(confirm,'Отмена').click();assert.equal(await list.getByRole('article').count(),3);
  const calculator=button(page,'Калькулятор досрочного погашения');await fit(calculator);await calculator.click();
  const payoff=page.getByRole('dialog',{name:'Досрочное погашение'});
  await payoff.getByTestId('debt-payoff-result').waitFor();
  await button(payoff,'Закрыть калькулятор').click();
  const exit=button(page,'Все сервисы');await fit(exit);await exit.click();assert.equal(await page.locator('html').getAttribute('data-debt-returned'),'true');
  assert.deepEqual(errors,[]);
  await page.close();
 }
 if(process.env.DEBT_BASELINE!=='1'){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(url+'?private&theme=dark');
  const summary=page.getByRole('region',{name:'Сводка по долгам'});
  await summary.getByText('•••',{exact:true}).first().waitFor();
  assert.doesNotMatch(await summary.innerText(),/\d[\d\s.,]*₽|\d+%/);
  await snap(page,'private');
  await page.goto(url+'?empty');await page.getByText('Нет долгов',{exact:true}).waitFor();
  await fit(button(page,'Добавить долг'));await snap(page,'empty');
  console.log('PASS exact balances, outstanding status, reachable controls, history, edit, delete cancel, payoff, privacy, empty');
 }
}finally{await browser?.close();await server.close();}
