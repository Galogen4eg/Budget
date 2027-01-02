// Native Chromium feature regression with real XLSX, parser and ImportModal.
// Uses only synthetic history and mocked persistence callback. This is not an
// authenticated App/Firestore integration test; no user records or writes.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import * as XLSX from 'xlsx';

const directory=fileURLToPath(new URL('../',import.meta.url));
const origin='http://127.0.0.1:48754';
const moduleText=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ImportModal} from './components/ImportModal';
import {parseAlfaStatement} from './utils/alfaParser';

const categories=[{id:'food',label:'Продукты',transactionType:'expense',color:'#227755'}];
const memberId='synthetic';
const owner={id:memberId,name:'Тестовый участник'};
const historical=[{id:'legacy-copy',memberId,type:'expense',amount:50,category:'food',rawNote:'Магнит',note:'Магнит',date:new Date(2026,2,19,10,9,10).toISOString()}];
const mapping={date:'Дата операции',time:'Время',amount:'Сумма',note:'Описание'};
window.commits=[];
const root=createRoot(document.querySelector('#root'));
function Fixture(){
 const [preview,setPreview]=useState(null), [privacy,setPrivacy]=useState(false), [error,setError]=useState('');
 const load=async file=>{
  setPreview(null);setError('');let report;
  try{
   const rows=await parseAlfaStatement(file,mapping,memberId,[],categories,historical,r=>report=r);
   setPreview({rows,report});
  }catch(e){setError(e.message);}
 };
 return <>
  <label>Скрыть суммы<input type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/></label>
  <input type="file" aria-label="Синтетическая выписка" accept=".xlsx" onChange={e=>{if(e.target.files?.[0])void load(e.target.files[0]);}}/>
  {error&&<p role="alert">{error}</p>}
  {preview&&<ImportModal preview={preview.rows} report={preview.report}
   onConfirm={async rows=>{window.commits.push(rows);setPreview(null);return true;}}
   onCancel={()=>setPreview(null)} settings={{privacyMode:privacy,currency:'₽'}}
   onUpdateItem={()=>{}} onUpdateAll={()=>{}} onLearnRule={()=>{}}
   onAddCategory={()=>{}} categories={categories} transactions={historical}
   members={[owner]} goals={[]}/>}
 </>;
}
root.render(<Fixture/>);`;
const bundle=await build({
 stdin:{contents:moduleText,loader:'tsx',resolveDir:directory},
 bundle:true,format:'iife',jsx:'automatic',write:false,
 define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},
 plugins:[{name:'synthetic-firebase-only',setup(plugin){
  plugin.onResolve({filter:/^\.\.\/firebase$/},()=>({path:'fake',namespace:'offline'}));
  plugin.onLoad({filter:/.*/,namespace:'offline'},()=>({
   resolveDir:directory,contents:`import {initializeApp} from 'firebase/app';
   initializeApp({projectId:'demo-budget',apiKey:'demo-key',appId:'demo-local'});
   export const auth={currentUser:{uid:'synthetic'}},db={},googleProvider={},messaging=null;`
  }));
 }}]
});
function workbook(includeSafe){
 const book=XLSX.utils.book_new();
 const header=['Дата операции','Время','Сумма','Описание','Тип операции'];
 const same=['2026-03-19','10:09:10','-50.00','Магнит','Расход'];
 const rows=Array.from({length:45},()=>same);
 if(includeSafe)rows.push(['2026-03-19','11:08:09','-28.00','Пятерочка','Расход']);
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([header,...rows]),'Тест');
 return XLSX.write(book,{type:'buffer',bookType:'xlsx'});
}
const browser=await chromium.launch({
 ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),
 headless:true,args:['--no-sandbox','--disable-gpu','--disable-background-networking']
});
try{
 for(const [timezoneId,width,height] of [['UTC',390,844],['Europe/Moscow',1440,900]]){
  const page=await browser.newPage({timezoneId,viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
  try{
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/test.js"></script>'});
    if(url.pathname==='/test.js')return route.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text});
    return route.fulfill({status:404,body:''});
   });
   await page.goto(origin);
   const upload=page.getByLabel('Синтетическая выписка');
   const file=includeSafe=>({name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:workbook(includeSafe)});
   await upload.setInputFiles(file(false));
   const review=page.getByRole('region',{name:'Сверка с историей'});
   await review.waitFor({timeout:15000});
   assert.match(await review.innerText(),/Сверить с историей: 45/);
   assert.match(await review.innerText(),/не считаются подтверждёнными дублями/);
   assert.equal(await page.getByRole('button',{name:'Импортировать все (0)'}).isDisabled(),true);
   assert.equal(await review.getByRole('listitem').count(),20);
   assert.match(await review.getByRole('listitem').first().innerText(),/50/);
   assert.equal(await review.getByRole('button',{name:'Назад'}).isDisabled(),true);
   await review.getByRole('button',{name:'Дальше'}).click();
   assert.equal(await review.getByRole('listitem').count(),20);
   await review.getByRole('button',{name:'Дальше'}).click();
   assert.equal(await review.getByRole('listitem').count(),5);
   assert.equal(await review.getByRole('button',{name:'Дальше'}).isDisabled(),true);
   await page.getByRole('button',{name:'Отмена',exact:true}).click();
   await review.waitFor({state:'hidden'});
   assert.deepEqual(await page.evaluate(()=>window.commits),[]);
   await page.getByRole('checkbox',{name:'Скрыть суммы'}).check();
   await upload.setInputFiles(file(true));
   await review.waitFor({timeout:15000});
   assert.match(await review.innerText(),/Сверить с историей: 45/);
   assert.match(await review.getByRole('listitem').first().innerText(),/•••/);
   assert.doesNotMatch(await review.getByRole('listitem').first().innerText(),/50\s*₽/u);
   const commit=page.getByRole('button',{name:'Импортировать все (1)'});
   await commit.waitFor();assert.equal(await commit.isEnabled(),true);
   await commit.click();
   const commits=await page.evaluate(()=>window.commits);
   assert.equal(commits.length,1);assert.equal(commits[0].length,1);
   const saved=commits[0][0];assert.match(saved.id,/^alfa_[a-f0-9]{40}$/);assert.equal(saved.amount,28);assert.equal(saved.memberId,'synthetic');assert.equal(saved.rawNote,'Пятерочка');
   assert.deepEqual(errors,[]);
   console.log('PASS',timezoneId,width,'real XLSX; 45 held, 20/20/5; held-only cannot submit, cancellation no write; privacy; mixed submits only safe ID');
  }finally{await page.close();}
 }
}finally{await browser.close();}
