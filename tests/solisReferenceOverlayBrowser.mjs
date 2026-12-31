// Physical private-simulation regression; serves only the given dist bytes, no external traffic.
// SOLIS_DIST=dist CHROMIUM_EXECUTABLE=/path/to/chromium node tests/solisReferenceOverlayBrowser.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const dist=resolve(process.env.SOLIS_DIST||'dist'),origin='http://127.0.0.1:4588',
 mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--disable-gpu','--disable-dev-shm-usage']});
const results=[];
try{
 for(const [width,mode] of [[1440,'normal'],[390,'os-reduced'],[390,'app-reduced']]){
  const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<600,serviceWorkers:'block',reducedMotion:mode==='os-reduced'?'reduce':'no-preference'}),page=await context.newPage();
  try{
   await context.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
    const file=resolve(dist,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));if(!file.startsWith(dist+sep))return r.abort();
    try{return await r.fulfill({body:await readFile(file),contentType:mime[extname(file)]||'application/octet-stream'});}catch{return r.fulfill({status:404,body:''});}
   });
   await page.addInitScript(mode=>{
    localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1234.56,privacyMode:false,startTab:'overview'}));
    if(mode==='app-reduced')localStorage.setItem('budget:warm-feedback:demo',JSON.stringify({soundEnabled:false,volume:.25,hapticsEnabled:false,reduceMotion:true}));
    const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};
   },mode);
   await page.goto(origin);await page.getByRole('button',{name:/Локальный демо-режим/}).click();
   const trigger=page.getByRole('button',{name:'Открыть подробности семейного резерва'}).filter({visible:true}).first();await trigger.waitFor();await trigger.evaluate(n=>n.dataset.qaReferenceOpener='1');
   const result=await page.evaluate(async({mode,width})=>{
    const source=document.querySelector('[data-qa-reference-opener="1"]'),sel='[data-solis-modal-surface="reserve"]',sleep=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(r=>requestAnimationFrame(r)),ledger=localStorage.getItem('local_transactions');
    const watch=async fn=>{const until=performance.now()+2400;while(!fn()){if(performance.now()>until)throw Error('timed out waiting for '+fn.toString());await frame();}};
    const open=async()=>{source.focus();source.click();await watch(()=>document.querySelector(sel)?.getAttribute('role')==='dialog');return document.querySelector(sel);};
    const panel=await open(),matrix=()=>{const css=getComputedStyle(panel);return new DOMMatrix(css.transform==='none'?'matrix(1,0,0,1,0,0)':css.transform);},scales=[matrix().m11];const until=performance.now()+500;
    while(performance.now()<until){await frame();scales.push(matrix().m11);}
    await watch(()=>getComputedStyle(panel).opacity==='1');panel.querySelector('[aria-label="Закрыть"]').click();await Promise.resolve();
    const masked=()=>!panel.isConnected||(!panel.getAttribute('role')&&panel.closest('[inert]')&&panel.textContent===''&&!panel.querySelector('button,input,textarea,select'));
    const maskedAtFirstCommit=Boolean(masked());const retained=panel.isConnected;await watch(()=>!panel.isConnected);const returned=document.activeElement===source;
    const second=await open();await sleep(470);second.querySelector('[aria-label="Закрыть"]').click();await sleep(30);const third=await open();await sleep(510);
    const single=document.querySelectorAll(sel).length===1&&third.getAttribute('role')==='dialog';third.querySelector('[aria-label="Закрыть"]').click();await watch(()=>!document.querySelector(sel));
    return {width,mode,minScale:Math.min(...scales),maxScale:Math.max(...scales),retained,maskedAtFirstCommit,returned,single,ledgerUnchanged:localStorage.getItem('local_transactions')===ledger};
   },{width,mode});
   assert.ok(result.maskedAtFirstCommit&&result.returned&&result.single&&result.ledgerUnchanged,JSON.stringify(result));
   if(mode==='normal')assert.ok(result.minScale<.995&&result.retained,JSON.stringify(result));
   else assert.ok(Math.abs(result.minScale-1)<.0001&&Math.abs(result.maxScale-1)<.0001,JSON.stringify(result));
   results.push(result);
  }finally{await context.close();}
 }
 console.log(JSON.stringify(results));
}finally{await browser.close();}
