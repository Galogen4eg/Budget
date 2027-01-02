// Controlled native component harness. Real DuplicatesModal with delayed
// synthetic ACK; no Firebase call, network route, or actual deletion.
import {build} from 'esbuild';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root='http://127.0.0.1:48765';
const manifest=await build({stdin:{sourcefile:'pending-probe.tsx',resolveDir:fileURLToPath(new URL('../tests',import.meta.url)),loader:'tsx',contents:`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Modal from '../components/DuplicatesModal';import {BudgetSettingsSection} from '../components/BudgetSettingsSection';import {toast,Toaster} from 'sonner';
const rows=[{id:'a',date:'2027-01-01',type:'expense',amount:100,category:'food',memberId:'member',note:'alpha',rawNote:'BANK TEST'},{id:'b',date:'2027-01-01',type:'expense',amount:100,category:'food',memberId:'member',note:'beta',rawNote:'BANK TEST'}];
let resolve,reject,ignoreResolve,ignoreReject,commits=0,closes=0,ignores=[],setFixtureRows,setFixtureReady,setVisit,visitEpoch=0,fresh=true,running=false,finished=false;
const prepare=()=>{fresh=true;return {count:1,canCommit:true,isScopeCurrent:()=>true,isCurrent:()=>running||finished||fresh,commit:()=>{commits++;running=true;return new Promise((ok,no)=>{resolve=ok;reject=no;});}}};
window.qa={state:()=>({commits,closes,ignores}),finish:()=>{running=false;finished=true;resolve('committed');},fail:()=>{running=false;reject(Error('QA отказ сервера'));},loseReady:()=>{fresh=false;setFixtureReady(false);},recover:()=>{setFixtureReady(true);setFixtureRows(rows);},changeRows:()=>setFixtureRows([rows[0]]),nextVisit:()=>{visitEpoch++;setVisit(visitEpoch);},finishIgnore:()=>ignoreResolve(),failIgnore:()=>ignoreReject(Error('QA stale ignore')),toasts:()=>toast.getToasts().map(t=>String(t.title||t.description||''))};
function Probe(){const [data,setData]=useState(rows),[ready,setReady]=useState(true),[visit,setInstance]=useState(0);setFixtureRows=setData;setFixtureReady=setReady;setVisit=setInstance;
const isPeriod=new URLSearchParams(location.search).has('period');
return <><Toaster/>{isPeriod?<BudgetSettingsSection settings={{privacyMode:false}} mode="history" transactions={data} historyReady={ready} onPreparePeriodDeletion={prepare} onUpdateSetting={()=>{}} onSavePatch={async()=>true} savingsRate={0} setSavingsRate={()=>{}}/>:<Modal key={visit} isVisitCurrent={()=>visit===visitEpoch} reviewReady={ready} ignoredPairs={[]} transactions={data} onClose={()=>closes++} onIgnore={pairs=>{ignores.push(pairs);return new Promise((ok,no)=>{ignoreResolve=ok;ignoreReject=no;});}} onPrepareDelete={prepare}/>}</>;}

createRoot(document.getElementById('root')).render(<Probe/>);
`},bundle:true,write:false,format:'esm',jsx:'automatic',define:{'import.meta.env':'{}'},plugins:[{name:'fixture-firebase',setup(b){b.onResolve({filter:/\.\.\/firebase$/},()=>({path:'isolated-firebase',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({resolveDir:fileURLToPath(new URL('..',import.meta.url)),contents:"import {initializeApp} from 'firebase/app';import {getFirestore} from 'firebase/firestore';const app=initializeApp({projectId:'demo-qa',apiKey:'fake',appId:'fake'});export const auth={currentUser:{uid:'u'}},db=getFirestore(app),googleProvider={},messaging=null;"}));}}],logLevel:'warning'});
const bundle=manifest.outputFiles[0].text;
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-background-networking']});
try {
 for(const width of [390,1440])for(const outcome of ['resolve','reject','readiness-reject']){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(10000);page.on('pageerror',e=>console.error('fixture page error:',String(e)));
  try{
   await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==root)return r.abort();return r.fulfill({body:u.pathname==='/'?'<!doctype html><html><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>':bundle,contentType:u.pathname==='/'?'text/html':'text/javascript'});});
   await page.goto(root);const dlg=page.getByRole('dialog',{name:'Проверка возможных дублей',exact:true});await dlg.waitFor();
   const choose=dlg.getByRole('button',{name:/Выбрать для удаления: alpha/});
   const start=dlg.getByRole('button',{name:'Удалить выбранные (1)'});
   const final=dlg.getByRole('button',{name:'Подтвердить удаление (1)'});
   const cancel=dlg.getByRole('button',{name:'Отмена удаления'}),ignore=dlg.getByRole('button',{name:'Не дубль',exact:true});
   await choose.click();await start.click();await final.waitFor();
   assert.ok(await ignore.isDisabled());assert.equal(await cancel.isDisabled(),false);
   await cancel.click();await start.waitFor();assert.equal(await ignore.isDisabled(),false);
   await start.click();await final.click();await dlg.getByRole('button',{name:'Удаление…'}).waitFor();
   for(const target of [cancel,ignore,choose,dlg.getByRole('button',{name:'Закрыть проверку дублей'})]){
    assert.ok(await target.isDisabled());
    await target.evaluate(button=>button.dispatchEvent(new MouseEvent('click',{bubbles:true})));
   }
   await page.keyboard.press('Escape');
   assert.deepEqual(await page.evaluate(()=>window.qa.state()),{commits:1,closes:0,ignores:[]});
   await page.evaluate(()=>window.qa.changeRows());await dlg.getByRole('button',{name:'Удаление…'}).waitFor();
   assert.equal(await choose.getAttribute('aria-pressed'),'true');
   if(outcome==='resolve'){
    await page.evaluate(()=>window.qa.finish());await page.waitForFunction(()=>window.qa.state().closes===1);
    assert.deepEqual(await page.evaluate(()=>window.qa.state()),{commits:1,closes:1,ignores:[]});
   }else{
    if(outcome==='readiness-reject'){await page.evaluate(()=>window.qa.loseReady());await dlg.getByRole('button',{name:'Удаление…'}).waitFor();}
    await page.evaluate(()=>window.qa.fail());
    if(outcome==='readiness-reject'){await dlg.getByText('Дождитесь подтверждения истории операций.').waitFor();assert.equal(await dlg.getByRole('button',{name:'Закрыть проверку дублей'}).isDisabled(),false);await page.evaluate(()=>window.qa.recover());await choose.waitFor();assert.equal(await choose.getAttribute('aria-pressed'),'false');assert.equal(await final.count(),0);await page.waitForFunction(()=>window.qa.toasts().some(t=>t.includes('QA отказ сервера')));}else await dlg.getByText('Похожих операций не найдено').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.qa.state()),{commits:1,closes:0,ignores:[]});
   }
   console.log('PASS',width,outcome,'precommit cancel; pending controls disabled; source change retains frozen selection; explicit ACK');
  }finally{await page.close();}
 }
 for(const width of [390,1440])for(const outcome of ['resolve','reject']){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(10000);
  try{
   await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==root)return r.abort();return r.fulfill({body:u.pathname==='/'?'<!doctype html><html><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>':bundle,contentType:u.pathname==='/'?'text/html':'text/javascript'});});
   await page.goto(root);const dlg=page.getByRole('dialog',{name:'Проверка возможных дублей',exact:true});await dlg.waitFor();
   await dlg.getByRole('button',{name:'Не дубль',exact:true}).click();
   await page.waitForFunction(()=>window.qa.state().ignores.length===1);
   await page.evaluate(()=>window.qa.nextVisit());
   await dlg.getByRole('button',{name:'Не дубль',exact:true}).waitFor();assert.equal(await dlg.getByRole('button',{name:'Не дубль',exact:true}).isDisabled(),false);
   await page.evaluate(outcome=>outcome==='resolve'?window.qa.finishIgnore():window.qa.failIgnore(),outcome);
   await page.waitForTimeout(100);
   assert.deepEqual(await page.evaluate(()=>window.qa.toasts()),[]);
   assert.equal(await dlg.getByRole('button',{name:'Не дубль',exact:true}).isDisabled(),false);
   assert.deepEqual(await page.evaluate(()=>window.qa.state()),{commits:0,closes:0,ignores:[['a_b']]});
   console.log('PASS',width,'old ignore',outcome,'no stale toast or new view mutation');
  }finally{await page.close();}
 }
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(10000);
  try{
   await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==root)return r.abort();return r.fulfill({body:u.pathname==='/'?'<!doctype html><html><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>':bundle,contentType:u.pathname==='/'?'text/html':'text/javascript'});});
   await page.goto(root+'/?period');
   await page.getByRole('button',{name:/^Удалить операции за период/}).click();
   const dlg=page.getByRole('dialog',{name:'Период удаления',exact:true});await dlg.waitFor();
   await dlg.getByLabel('Начало периода').fill('2027-01-01');await dlg.getByLabel('Конец периода').fill('2027-01-01');
   await dlg.getByRole('button',{name:'Очистить историю за период'}).click();await dlg.getByRole('button',{name:'Удалить (1)?',exact:true}).click();
   await page.evaluate(()=>window.qa.loseReady());await dlg.getByRole('button',{name:'Удаление…'}).waitFor();
   await page.evaluate(()=>window.qa.fail());await dlg.getByRole('status').filter({hasText:'Дождитесь подтверждения истории операций.'}).waitFor();
   assert.equal(await dlg.getByLabel('Начало периода').isDisabled(),false);assert.equal(await dlg.getByRole('button',{name:'Удаление…'}).count(),0);
   await page.evaluate(()=>window.qa.recover());await dlg.getByRole('button',{name:'Очистить историю за период'}).waitFor();
   assert.equal(await dlg.getByRole('button',{name:'Очистить историю за период'}).isDisabled(),false);assert.equal(await dlg.getByRole('button',{name:'Удалить (1)?',exact:true}).count(),0);
   await page.waitForFunction(()=>window.qa.toasts().some(t=>t.includes('QA отказ сервера')));
   console.log('PASS',width,'period readiness loss rejection releases busy and demands fresh confirmation');
  }finally{await page.close();}
 }
}finally{await browser.close();}
