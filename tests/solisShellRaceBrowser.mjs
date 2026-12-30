// SOLIS actual browser regression: first native click, latest intent in one
// event task, cancellation of a real WAAPI exit and same-identity scope change.
// Only an immutable locally served build and synthetic demo fixture; no writes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
const url=process.env.BUDGET_SMOKE_URL||'http://127.0.0.1:4173';
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname));
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
const results=[];
try{for(const width of [390,1920])for(const reduced of [false,true]){
 const page=await browser.newPage({viewport:{width,height:width===390?844:1080},deviceScaleFactor:1,hasTouch:width===390,reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block'});
 const errors=[];page.on('pageerror',err=>errors.push(String(err)));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
 await page.addInitScript(()=>{
   localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1000,defaultBudgetMode:'family',privacyMode:false,startTab:'overview'}));
   localStorage.setItem('local_transactions','[]');
   const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};
 });
 const hub=id=>page.locator('[data-solis-hub-button="'+id+'"]');
 const settle=async(id,tab)=>{
  await page.waitForFunction(({id,tab})=>document.querySelector('[data-solis-hub-button="'+id+'"][aria-current="page"]')&&[...document.querySelectorAll('[data-tab-panel].flex')].length===1&&document.querySelector('[data-tab-panel="'+tab+'"].flex:not([inert])'),{id,tab},{timeout:5000});
  assert.equal(await page.locator('[data-terra-tabbar] button[aria-current=page]').count(),1);
 };
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:/Локальный демо-режим/}).click();
 await hub('operations').waitFor({state:'visible'});
 await hub('operations').click();await settle('operations','budget'); // actual pointer after first visible nav
 await hub('overview').click();await settle('overview','overview');
 // Real DOM button handlers batched in one event task. Never fake app state.
 await page.evaluate(()=>{document.querySelector('[data-solis-hub-button=operations]').click();document.querySelector('[data-solis-hub-button=overview]').click();});
 await settle('overview','overview');
 await page.evaluate(()=>{document.querySelector('[data-solis-hub-button=operations]').click();document.querySelector('[data-solis-hub-button=home]').click();});
 await settle('home','shopping');
 await hub('overview').click();await settle('overview','overview');
 // Real scope button remains accessible while the outgoing canonical panel is inert.
 await page.getByTestId(width===390?'overview-scope-mobile':'overview-scope-desktop').waitFor();
 await page.evaluate(()=>{const family=document.querySelector('[data-solis-lens-target=family]');const personal=document.querySelector('[data-solis-lens-target=personal]');document.querySelector('[data-solis-hub-button=operations]').click();(family.getAttribute('aria-pressed')==='true'?personal:family).click();});
 await settle('operations','budget');await hub('overview').click();await settle('overview','overview');
 // Genuine browser cancellation, not fabricated a successful navigation.
 if(!reduced){
 const cancelled=await page.evaluate(()=>{document.querySelector('[data-solis-hub-button=operations]').click();const pane=document.querySelector('[data-tab-panel=overview]');const exit=pane.getAnimations().find(a=>a instanceof Animation&&a.effect?.getTiming().duration===140);if(!exit)return false;exit.cancel();return true;});
 assert.equal(cancelled,true);await settle('operations','budget');await hub('overview').click();await settle('overview','overview');
 }
 const final=await page.evaluate(()=>{let chosen=document.querySelector('[data-solis-hub-button][aria-current=page]'),lens=document.querySelector('[data-solis-nav-lens]'),a=chosen.getBoundingClientRect(),b=lens.getBoundingClientRect();return{chosen:chosen.dataset.solisHubButton,ready:lens.dataset.ready,ledger:localStorage.getItem('local_transactions'),target:a.width,lens:b.width};});
 assert.equal(final.chosen,'overview');assert.equal(final.ready,'true');assert.deepEqual(JSON.parse(final.ledger),[]);assert.deepEqual(errors,[]);
 results.push({width,reduced,status:'PASS',final});await page.close();
}}finally{await browser.close();if(process.env.BUDGET_SOLIS_OUTPUT)await fs.writeFile(process.env.BUDGET_SOLIS_OUTPUT,JSON.stringify(results,null,2));}
assert.equal(results.length,4);console.log(JSON.stringify(results));
