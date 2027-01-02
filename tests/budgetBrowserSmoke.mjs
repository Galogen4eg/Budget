import {clickIslandRoute,openIslandManual,waitForSolisEntry} from './islandNavigation.mjs';
import {measureOverviewDensity,overviewDensityIssues} from './densityAcceptance.mjs';
import {createQaCollector} from './qaCaseCollector.mjs';
import {meetsTouchDimension,meetsTouchTarget,TOUCH_TARGET_MEASURED_MIN_PX} from './touchTargetGeometry.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Smoke-only: verifies unauthenticated app rendering in an actual browser.
// It never creates accounts, sends credentials, or modifies financial data.
const baseURL = process.env.BUDGET_SMOKE_URL || 'http://127.0.0.1:4173';
// Local preview only. Allow the existing read-only presentation assets, not
// Firebase, Telegram, analytics or other external API requests.
const previewOrigin=new URL(baseURL).origin;
if(!['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname))throw new Error('Browser smoke requires a loopback preview');
const staticTypes=new Map([
 ['https://fonts.googleapis.com','stylesheet'],
 ['https://fonts.gstatic.com','font']
]);
const isolate=async page=>page.route('**/*',route=>{
 const request=route.request(),origin=new URL(request.url()).origin;
 const allowed=origin===previewOrigin||(request.method()==='GET'&&staticTypes.get(origin)===request.resourceType());
 return allowed?route.continue():route.abort();
});
const child = process.env.BUDGET_SMOKE_URL ? null : spawn(
  'npm', ['run','preview','--','--host','127.0.0.1','--port','4173','--strictPort'],
  {stdio:'inherit',shell:process.platform==='win32'}
);

const waitForServer=async()=>{
  for(let attempt=0;attempt<40;attempt++){
    try{
      const response=await fetch(baseURL,{signal:AbortSignal.timeout(2500)});
      if(response.ok)return;
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  throw new Error('Budget preview server did not become healthy');
};

// Framer springs run on rAF. DOM visibility/fill alone does not mean the
// bottom sheet reached its final position. Never relax the viewport tolerance.
async function assertSettledCategoryEditor(editor,label){
 const g=await editor.evaluate(el=>new Promise((resolve,reject)=>{
  let frame=0,last=null,lastTransform='',stable=0;
  const timer=setTimeout(()=>{cancelAnimationFrame(frame);reject(Error('Category editor motion did not settle: '+JSON.stringify({rect:last,transform:lastTransform,opacity:getComputedStyle(el).opacity})));},3000);
  const sample=()=>{
   const r=el.getBoundingClientRect(),css=getComputedStyle(el),t=css.transform;
   const m=t==='none'?new DOMMatrixReadOnly():new DOMMatrixReadOnly(t);
   const v=[r.left,r.top,r.right,r.bottom];
   const identity=m.is2D&&[m.a-1,m.b,m.c,m.d-1,m.e,m.f].every(n=>Math.abs(n)<.00001);
   const atRest=identity&&Number(css.opacity)===1;
   stable=atRest?(last&&v.every((n,i)=>Math.abs(n-last[i])<.001)?stable+1:1):0;
   last=v;lastTransform=t;
   if(stable<3){frame=requestAnimationFrame(sample);return;}
   clearTimeout(timer);
   resolve({left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:el.clientWidth,scroll:el.scrollWidth,vw:innerWidth,vh:innerHeight,
    overflowY:getComputedStyle(el.querySelector('.terra-v62-dialog-body')).overflowY});
  };frame=requestAnimationFrame(sample);
 }));
 assert.ok(g.scroll<=g.width+2&&g.left>=-2&&g.top>=-2&&g.right<=g.vw+2&&g.bottom<=g.vh+2,label+' category editor overflow '+JSON.stringify(g));
 assert.match(g.overflowY,/auto|scroll/,label+' category editor body must be scrollable');
 if(g.vw<768)for(const name of ['Закрыть форму','Отмена','Сохранить изменения']){
  const control=editor.getByRole('button',{name,exact:true});
  await control.scrollIntoViewIfNeeded();
  assert.ok(await control.isEnabled(),label+' disabled category editor action '+name);
  const c=await control.evaluate(el=>{
   const r=el.getBoundingClientRect(),body=el.closest('.terra-v62-dialog-body')?.getBoundingClientRect();
   const bound={left:Math.max(0,body?.left??0),top:Math.max(0,body?.top??0),right:Math.min(innerWidth,body?.right??innerWidth),bottom:Math.min(innerHeight,body?.bottom??innerHeight)};
   return {width:r.width,height:r.height,rect:[r.left,r.top,r.right,r.bottom],bound,
    fullyVisible:r.left>=bound.left-2&&r.top>=bound.top-2&&r.right<=bound.right+2&&r.bottom<=bound.bottom+2,
    hit:el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};
  });
  assert.ok(c.fullyVisible&&c.hit&&meetsTouchTarget(c),label+' inaccessible category editor action '+name+' '+JSON.stringify(c));
 }
}

// Read actual geometry and native touch scrolling on real demo screens.
// Short content is allowed; clipping an oversized element is not.
async function verifyMobileScroll(page,id,label,{requireOverflow=false,synthetic=false}={}){
 const loc=page.getByTestId(id);
 await loc.waitFor({state:'visible'});
 if(synthetic)await loc.evaluate(el=>{
   const probe=document.createElement('div');
   probe.dataset.qaScrollProbe='1';probe.style.cssText='height:1800px;flex:none;pointer-events:none';
   probe.textContent='QA layout probe';el.appendChild(probe);
 });
 try{
   const m=await loc.evaluate(el=>{
     el.scrollTop=0;
     const rect=el.getBoundingClientRect();
     return {top:rect.top,bottom:rect.bottom,height:el.clientHeight,scroll:el.scrollHeight,width:rect.width,left:rect.left,viewport:innerHeight,overflow:getComputedStyle(el).overflowY};
   });
   assert.ok(m.height>0&&m.bottom<=m.viewport+2&&m.top>=-2,label+': clipped '+id+' '+JSON.stringify(m));
   assert.match(m.overflow,/auto|scroll/,label+': missing scroll viewport '+id);
   if(m.scroll<=m.height+3){
     assert.ok(!requireOverflow,label+': expected long content '+id);
     console.log('PASS',label,id,'short content fits');return;
   }
   await loc.evaluate(el=>{el.scrollTop=el.scrollHeight;});
   assert.ok(await loc.evaluate(el=>el.scrollTop)>0,label+': cannot reach end '+id);
   await loc.evaluate(el=>{el.scrollTop=0;});
   // Use the padding edge rather than a horizontal chart or rail.
   const x=Math.round(m.left+Math.min(8,m.width/2));
   const y=Math.round(Math.min(m.bottom-12,m.viewport-78));
   const end=Math.max(m.top+12,y-145);
   assert.ok(y-end>25,label+': no room for touch gesture '+id);
   const cdp=await page.context().newCDPSession(page);
   try{
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     for(let step=1;step<=10;step++){
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(end-y)*step/10}]});
       await page.waitForTimeout(16);
     }
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     try{await page.waitForFunction(id=>document.querySelector('[data-testid="'+id+'"]').scrollTop>5,id,{timeout:5000});}catch(error){console.error('NATIVE TOUCH DIAGNOSTIC '+label+' '+id+' '+JSON.stringify(await loc.evaluate((el,{x,y})=>{let node=document.elementFromPoint(x,y),chain=[];while(node&&chain.length<9){const s=getComputedStyle(node);chain.push({tag:node.tagName,id:node.dataset?.testid,cls:String(node.className).slice(0,180),touchAction:s.touchAction,overflowY:s.overflowY,scrollTop:node.scrollTop});node=node.parentElement;}return {scrollTop:el.scrollTop,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,x,y,chain};},{x,y})));throw error;}
   }finally{await cdp.detach();}
   await loc.evaluate(el=>{el.scrollTop=0;});
   console.log('PASS',label,id,'native touch scroll',synthetic?'synthetic long content':'real content');
 }finally{if(synthetic)await loc.evaluate(el=>el.querySelector('[data-qa-scroll-probe]')?.remove());}
}
// Measure rendered words, not only the scroll width: a split word can fit
// inside its button and previously passed the horizontal-overflow assertion.
async function assertSettingsControlText(scope,description){
 const issues=await scope.evaluate(root=>{
 const issues=[];
 for(const el of root.querySelectorAll('.terra-v62-tabs button,.terra-v62-theme-option,.terra-v62-primary,.terra-v62-secondary,.terra-v62-danger-button,.terra-v62-text-action')){
  const box=el.getBoundingClientRect();const style=getComputedStyle(el);
  if(!box.width||!box.height||style.visibility!=='visible')continue;
  const label=el.textContent.trim();if(!label)continue;
  const range=document.createRange(),walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  const all=[];
  for(let n=walker.nextNode();n;n=walker.nextNode()){
   if(n.parentElement.closest('svg,[aria-hidden="true"]'))continue;
   if(!n.parentElement.getClientRects().length||getComputedStyle(n.parentElement).visibility!=='visible')continue;
   for(const word of n.textContent.matchAll(/\S+/gu)){
    range.setStart(n,word.index);range.setEnd(n,word.index+word[0].length);
    const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
    if(new Set(rects.map(r=>Math.round(r.top))).size>1)issues.push({label,word:word[0],issue:'word split'});
    for(const r of rects){all.push(r);if(r.left<box.left-1||r.right>box.right+1||r.top<box.top-1||r.bottom>box.bottom+1)issues.push({label,word:word[0],issue:'text outside button'});}
   }
  }
  if(el.closest('.terra-v62-tabs')&&new Set(all.map(r=>Math.round(r.top))).size>1)issues.push({label,issue:'tab label must stay on one line'});
  if(el.scrollWidth>el.clientWidth+1)issues.push({label,issue:'horizontal clipping'});
 }
 return issues;
 });
 assert.deepEqual(issues,[],description+': unreadable settings controls '+JSON.stringify(issues));
}

// Capture real populated local-demo overview before navigation to other sections.
async function captureOverviewR2(page,label,width){
  const root=page.getByTestId('overview-scroll-container');
  await root.waitFor({state:'visible',timeout:15000});
  const summary=page.locator('[data-overview-financial-summary]:visible');
  await summary.waitFor({state:'visible'});
  assert.equal(await summary.getAttribute('data-current-period'),'true',label+': screenshot must show current month');
  await root.locator('[data-overview-history-row]:visible').first().waitFor({state:'visible'});
  await root.locator('[data-overview-category-row]:visible').first().waitFor({state:'visible'});
  const chart=root.getByTestId(width<768?'overview-chart-mobile':'overview-chart-desktop');
  await chart.locator('[data-terra-chart-visual="true"]').waitFor({state:'visible'});
  await chart.locator('[data-warm-wave-day] .warm-wave-ink:visible').first().waitFor({state:'visible'});
  const waveDays=await chart.locator('[data-warm-wave-day]').count();
  assert.ok(waveDays>=28&&waveDays<=31,label+' daily wave must retain all days of selected month');
  assert.ok(await chart.locator('[data-wave-amount]:not([data-wave-amount="0"])').count()>0,label+' populated wave did not render actual amounts');
  await page.evaluate(()=>document.fonts.ready);
  await root.evaluate(el=>{el.scrollTop=0;});
  const geometry=await summary.evaluate(el=>{
    const funds=el.querySelector('.terra-overview-summary-main');
    const core=funds.querySelector('.terra-overview-funds-core');
    const accounts=funds.querySelector('.terra-overview-funds-accounts')??[...el.closest('[data-testid=overview-scroll-container]').querySelectorAll('.warm-mobile-account-details .terra-overview-funds-accounts')].find(e=>e.getClientRects().length);
    if(!accounts)throw Error('Visible account/reserve details missing');
    const style=getComputedStyle(funds);
    const rect=funds.getBoundingClientRect();
    const inner=core.getBoundingClientRect();
    return {padding:parseFloat(style.paddingLeft),paddingTop:parseFloat(style.paddingTop),actualInset:inner.left-rect.left,
      actualTop:inner.top-rect.top,accountOverflow:accounts.scrollWidth-accounts.clientWidth,
      width:el.clientWidth,overflow:el.scrollWidth-el.clientWidth};
  });
  assert.ok(geometry.padding>=16&&geometry.paddingTop>=16&&geometry.actualInset>=15&&geometry.actualTop>=15,
    label+': R2 financial card lost its inset '+JSON.stringify(geometry));
  assert.ok(geometry.accountOverflow<=2&&geometry.overflow<=2,label+': funds overflow '+JSON.stringify(geometry));
  // The accepted SOLIS overview replaces the old 46:54 in-card lanes with
  // the actual 7:5 hero/trend and independent lower widgets. Validate the
  // reference geometry, real header controls and financial scope, not old DOM.
  await waitForSolisEntry(page);
  const density=await measureOverviewDensity(summary);
  assert.deepEqual(overviewDensityIssues(density),[],label+' SOLIS overview density '+JSON.stringify(density));
  await page.screenshot({path:'artifacts/budget-browser/'+label+'-overview-r2-populated.png',animations:'disabled'});
  if(width<768){
    await root.locator('[data-overview-category-row]:visible').first().scrollIntoViewIfNeeded();
    await page.screenshot({path:'artifacts/budget-browser/'+label+'-overview-r2-analytics.png',animations:'disabled'});
    await root.evaluate(el=>{el.scrollTop=0;});
  }
  console.log('PASS',label,'populated Overview B+ R2 geometry',JSON.stringify(geometry));
  return geometry;
}


async function assertR3Activity(page,label,width,expectedRows,expectedShopping){
 const root=page.getByTestId('overview-scroll-container');
 const history=root.getByTestId(width<768?'overview-history-mobile':'overview-history-desktop');
 const shopping=root.getByTestId('overview-shopping-card').filter({visible:true});
 await history.waitFor({state:'visible'});await shopping.waitFor({state:'visible'});
 await page.waitForFunction(({rows,shop})=>{
  const root=document.querySelector('[data-testid="overview-scroll-container"]');
  const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;
  return [...root.querySelectorAll('[data-overview-history-row]')].filter(visible).length===rows
   && [...root.querySelectorAll('.terra-overview-shopping-row')].filter(visible).length===shop;
 },{rows:expectedRows,shop:expectedShopping});
 const geometry=await history.evaluate(el=>{
  const root=el.closest('[data-testid="overview-scroll-container"]');
  const shopping=[...root.querySelectorAll('[data-testid="overview-shopping-card"]')].find(e=>e.getBoundingClientRect().width>0);
  const pair=el.closest('.solis-lower-pair');
  const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,overflow:e.scrollWidth-e.clientWidth};};
  const categories=pair?.querySelector('[data-testid="overview-categories-desktop"]');
  const h=rect(el),s=rect(shopping);
  return {history:h,shopping:s,pair:pair?rect(pair):null,categories:categories?rect(categories):null,pairChildren:pair?.children.length??0,
   historyHead:rect(el.querySelector('[data-overview-section-head]')),shoppingHead:rect(shopping.querySelector('[data-overview-section-head]')),
   rootOverflow:root.scrollWidth-root.clientWidth};
 });
 assert.ok(Math.max(geometry.history.overflow,geometry.shopping.overflow,geometry.rootOverflow)<=2,label+' R3 overflow '+JSON.stringify(geometry));
 assert.ok(geometry.historyHead.left>=geometry.history.left-1&&geometry.historyHead.right<=geometry.history.right+1&&geometry.shoppingHead.left>=geometry.shopping.left-1&&geometry.shoppingHead.right<=geometry.shopping.right+1,label+' activity headings outside their actual cards');
 if(geometry.pair){
  assert.equal(geometry.pairChildren,2,label+' default visible history/categories must be paired');
  const {history:h,categories:c,pair,shopping}=geometry;
  assert.ok(c&&c.overflow<=2,label+' actual category surface missing or clipped');
  if(width>=1024){const usable=pair.width-20;assert.ok(Math.abs(h.left-pair.left)<=2&&Math.abs(c.right-pair.right)<=2&&Math.abs(c.left-h.right-20)<=2&&Math.abs(h.top-c.top)<=2&&Math.abs(h.width-usable*7/12)<=2&&Math.abs(c.width-usable*5/12)<=2,label+' reference history/category axes');}
  else assert.ok(Math.abs(h.left-c.left)<=2&&Math.abs(h.right-c.right)<=2&&Math.abs(c.top-h.bottom-20)<=2,label+' stacked history/category axes');
  assert.ok(shopping.top>=Math.max(h.bottom,c.bottom)-1,label+' independent shopping widget overlaps row');
 }else if(width>=1440)assert.fail(label+' missing wide desktop history/category pair');
 assert.equal(await history.locator('[data-overview-history-row]').count(),expectedRows);
 assert.equal(await shopping.locator('.terra-overview-shopping-row').count(),expectedShopping);
 if(expectedRows===0)await history.getByText('Операций за выбранный период нет.',{exact:true}).waitFor({state:'visible'});
 if(expectedShopping===0)await shopping.getByText('Список пуст',{exact:true}).waitFor({state:'visible'});
 if(expectedRows===1||expectedRows===0)assert.ok(geometry.history.height<240,label+' sparse history stretched '+JSON.stringify(geometry));
 if(expectedShopping===0)assert.ok(geometry.shopping.height<240,label+' empty shopping stretched');
 await history.scrollIntoViewIfNeeded();
 await page.screenshot({path:'artifacts/budget-browser/'+label+'-overview-r3.png',animations:'disabled'});
 console.log('PASS OVERVIEW R3 '+label+' '+JSON.stringify(geometry));
 return geometry;
}

const overviewOnly=process.env.BUDGET_SMOKE_SCOPE==='overview';
const overviewOperationScope=page=>page.locator('[data-solis-header]').getByRole('group',{name:'Операции',exact:true}).filter({visible:true});
const scopeButton=(page,key)=>overviewOperationScope(page).getByRole('button',{name:key==='family'?'Семьи':'Мои',exact:true}).and(page.locator('[data-solis-lens-target="'+key+'"]'));
async function assertOperationScope(page,key,label){
  const group=overviewOperationScope(page);
  await group.waitFor({state:'visible'});
  assert.equal(await group.getByRole('button').count(),2,label+': actual operation filters');
  assert.equal(await scopeButton(page,key).getAttribute('aria-pressed'),'true',label+': selected operation filter');
  assert.equal(await scopeButton(page,key==='family'?'personal':'family').getAttribute('aria-pressed'),'false',label+': other filter must be unselected');
}
async function assertPersonalCashUnknown(page,label){
  const root=page.getByTestId('overview-scroll-container');
  await root.waitFor({state:'visible'});
  assert.equal(await root.getAttribute('data-finance-view'),'personal-only',label+': actual personal finance view');
  const header=page.locator('[data-solis-header]');
  assert.equal(await header.locator('[data-solis-lens-target]').filter({visible:true}).count(),0,label+': no shared toggle');
  assert.equal(await overviewOperationScope(page).count(),0,label+': no redundant operation group');
  const balance=root.locator('.solis-hero').filter({visible:true});
  await balance.getByRole('heading',{name:'Личный баланс',exact:true}).waitFor({state:'visible'});
  assert.equal((await balance.locator('[data-warm-money-value]').textContent()).trim(),'Не рассчитано',label+': no fabricated opening balance');
  assert.match(await balance.innerText(),/Начальный остаток личного бюджета не задан или не подтверждён/u,label+': reason for unknown balance');
  assert.match(await balance.getByRole('button',{name:'Настроить начальный остаток'}).innerText(),/Не рассчитано/u,label+': unknown reserve');
  assert.equal(await root.locator('.solis-reserve-breakdown').count(),0,label+': no fictitious allocation');
  assert.equal(await root.locator('.solis-estimate-detail').count(),0,label+': no fictitious forecast');
  return root;
}
// Explicit CI scope: local browser state only; no Firebase, accounts or real financial data.
async function runFocusedOverview(page,label,width,theme){
  const root=page.getByTestId('overview-scroll-container');
  await page.addInitScript(({theme})=>{
    const now=new Date();
    const day=(offset)=>new Date(now.getFullYear(),now.getMonth(),Math.max(1,now.getDate()-offset),12).toISOString();
    const rows=[
      ['salary',142800,'income','salary','m1','Зарплата',6],
      ['food1',2450.50,'expense','food','m1','Продукты',0],
      ['transport1',650,'expense','transport','m2','Транспорт',1],
      ['food2',3240.25,'expense','food','m2','Супермаркет',2],
      ['food3',725.75,'expense','food','m1','Продукты',3],
      ['transport2',1800,'expense','transport','m1','Такси',4],
      ['food4',3125,'expense','food','m2','Покупки',5]
    ].map(([id,amount,type,category,memberId,note,offset])=>({id:'qa-r2-'+id,amount,type,category,memberId,note,date:day(offset)}));
    const state=sessionStorage.getItem('qa-overview-r3-state')||'populated';
    const archived={...rows[1],date:new Date(now.getFullYear(),now.getMonth()-1,15,12).toISOString()};
    localStorage.setItem('local_transactions',JSON.stringify(state==='empty'?[archived]:state==='few'?[rows[1]]:rows));
    const purchases=Array.from({length:6},(_,i)=>({id:'qa-r3-shop-'+i,title:i===0?'Средство для мытья посуды':i===1?'Молоко':'Покупка '+i,amount:i===0?'2':'1',unit:'шт',completed:state==='empty',memberId:'m1',priority:'medium',category:'other'}));
    localStorage.setItem('local_shopping',JSON.stringify(state==='few'?purchases.slice(0,1):purchases));
    localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:false,theme,initialBalance:35000,
      savingsAccountOpening:{amount:125000,date:day(6).slice(0,10)}}));
    localStorage.setItem('theme',theme);
    const original=window.matchMedia.bind(window);
    window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
  },{theme});
  await page.goto(baseURL,{waitUntil:'domcontentloaded',timeout:45000});
  await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:30000});
  await root.waitFor({state:'visible',timeout:15000});
  await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,theme==='dark',{timeout:15000});
  const family=scopeButton(page,'family');
  await family.waitFor({state:'visible'});
  if(await family.getAttribute('aria-pressed')!=='true')await family.click();
  await assertOperationScope(page,'family',label);
  const monthly=root.locator('[data-overview-month-money]').filter({visible:true}).locator('dd');
  const rubles=text=>Number(text.replace(/[^0-9,.-]/g,'').replace(',','.'));
  assert.equal(rubles(await monthly.nth(0).innerText()),142800,label+': actual family income fixture');
  assert.equal(rubles(await monthly.nth(1).innerText()),11991.5,label+': actual family expense fixture');
  const geometry=await captureOverviewR2(page,label,width);
  await assertR3Activity(page,label+'-populated',width,4,4);
  const chart=root.getByTestId(width<768?'overview-chart-mobile':'overview-chart-desktop');
  const periods=chart.getByRole('group',{name:'Период динамики расходов'});
  for(const name of ['Неделя','Месяц','День']){
    const tab=periods.getByRole('button',{name,exact:true});
    await tab.click();
    assert.equal(await tab.getAttribute('aria-pressed'),'true',label+': chart period '+name);
    assert.ok(meetsTouchTarget(await tab.boundingBox()),label+': small period control');
    const panel=chart.getByTestId('overview-chart-toolbar-compact');
    const modes=chart.getByRole('group',{name:'Представление динамики расходов'});
    const plot=chart.getByTestId('overview-chart-plot');
    const geometry=async()=>panel.evaluate(el=>{
      const rect=n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height,overflow:n.scrollWidth-n.clientWidth};};
      const h=el.querySelector('[data-chart-heading]'),row=el.querySelector('[data-chart-actions]'),title=h.querySelector('h3'),link=h.querySelector('button');
      const groups=[...row.querySelectorAll('[data-chart-control-group]')].filter(n=>n.getClientRects().length&&getComputedStyle(n).position!=='absolute').map(rect);
      return {panel:rect(el),heading:rect(h),title:rect(title),link:rect(link),row:rect(row),groups};
    });
    const check=async(view)=>{
      const g=await geometry();
      assert.ok(Math.max(g.panel.overflow,g.heading.overflow,g.row.overflow,...g.groups.map(x=>x.overflow))<=2,label+' chart toolbar overflow '+JSON.stringify(g));
      assert.ok(g.link.left>=g.title.right-1&&Math.abs(g.link.top+g.link.height/2-g.heading.top-g.heading.height/2)<=2,label+' heading axes');
      assert.ok(g.groups.every(x=>x.left>=g.row.left-1&&x.right<=g.row.right+1),label+' controls out of bounds');
      for(let i=0;i<g.groups.length;i++)for(let j=i+1;j<g.groups.length;j++){
        const a=g.groups[i],b=g.groups[j];assert.ok(Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1,label+' chart controls overlap');
      }
      if(name==='Неделя'){
        const week=chart.getByTestId('overview-chart-week-controls');
        const range=week.getByTestId('overview-chart-week-range');
        assert.ok((await week.boundingBox()).width<=260,label+' overly wide week control');
        await range.waitFor({state:'visible'});
        if(view==='chart'){
          const back=week.getByRole('button',{name:'Предыдущая неделя'});
          const forward=week.getByRole('button',{name:'Следующая неделя'});
          const [step,undo]=await back.isEnabled()?[back,forward]:[forward,back];
          const original=await range.innerText();
          const before=await plot.boundingBox();
          const x=(await week.boundingBox()).x;
          await step.click();
          assert.notEqual(await range.innerText(),original,label+' week did not change');
          assert.ok(Math.abs((await plot.boundingBox()).height-before.height)<=1,label+' week plot height changed');
          assert.ok(Math.abs((await week.boundingBox()).x-x)<=2,label+' week controls moved');
          await undo.click();
          assert.equal(await range.innerText(),original,label+' week round trip');
        }
      }else assert.equal(await chart.getByTestId('overview-chart-week-controls').count(),0);
      if(await modes.count()){
        assert.equal(await modes.getByRole('button',{name:view==='table'?'Таблица':'График',exact:true}).getAttribute('aria-pressed'),'true');
        for(const b of await modes.getByRole('button').all())assert.ok(meetsTouchTarget(await b.boundingBox()),label+' small mode target');
      }
      assert.equal(await chart.getByText('Выберите день',{exact:true}).count(),0);
      assert.equal(await chart.getByText('Выберите месяц',{exact:true}).count(),0);
      await chart.scrollIntoViewIfNeeded();
      await page.screenshot({path:'artifacts/budget-browser/'+label+'-chart-compact-'+name+'-'+view+'.png',animations:'disabled'});
      console.log('PASS CHART COMPACT '+label+' '+name+' '+view+' '+JSON.stringify(g));
    };
    await check('chart');
    if(await modes.count() && await modes.getByRole('button',{name:'Таблица',exact:true}).isEnabled()){
      await modes.getByRole('button',{name:'Таблица',exact:true}).click();
      await chart.getByTestId('overview-chart-values').waitFor({state:'visible'});
      assert.equal(await plot.count(),0);
      await check('table');
      await modes.getByRole('button',{name:'График',exact:true}).click();
      await plot.waitFor({state:'visible'});
    }
  }
  // Exercise sparse and empty states on both themes in the existing focused
  // workflow; full smoke retains the populated regression without extra reloads.
  if(overviewOnly){
   for(const [state,count] of [['few',1],['empty',0]]){
    await page.evaluate(state=>sessionStorage.setItem('qa-overview-r3-state',state),state);
    await page.reload({waitUntil:'domcontentloaded'});
    const demo=page.getByRole('button',{name:/Локальный демо-режим/});
    await Promise.race([demo.waitFor({state:'visible',timeout:30000}),root.waitFor({state:'visible',timeout:30000})]);
    if(await demo.isVisible())await demo.click();
    await root.waitFor({state:'visible'});
    await family.waitFor({state:'visible'});
    if(await family.getAttribute('aria-pressed')!=='true')await family.click();
    await assertR3Activity(page,label+'-'+state,width,count,count);
   }
  }
  await root.evaluate(el=>{el.scrollTop=0;});
  await writeFile('artifacts/budget-browser/'+label+'-overview-r2-geometry.json',JSON.stringify({
    revision:process.env.CIRCLE_SHA1||process.env.GITHUB_SHA||null,label,width,theme,geometry,visualReview:'NOT_REVIEWED'
  },null,2));
}

let browser;
const qa=createQaCollector('Browser smoke');
const allSettings=['accounts','budget','goals','categories','account','family','appearance','navigation','integrations','data','diagnostics'];
try{
  const ready=await qa.run('preview setup',async()=>{
    await waitForServer();
    await mkdir('artifacts/budget-browser',{recursive:true});
    browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
  });
  const viewports=overviewOnly? [['phone-390-light',390,844],['desktop-1440-light',1440,900],['phone-390-dark',390,844],['desktop-1440-dark',1440,900]] : [['phone-320',320,700],['phone-390',390,844],['tablet-768',768,1024],['laptop-1280',1280,800],['desktop-1440',1440,900],['desktop-1920',1920,1080]];

  for(const [label,width,height] of viewports){
    if(!ready){qa.block(label,'Browser preview setup failed');continue;}
    let page,errors=[],healthy=false;
    const failureShot=name=>async()=>{
      if(!page||page.isClosed())return [];
      const path='artifacts/budget-browser/'+label+'-'+name+'-failure.png';
      await page.screenshot({path,animations:'disabled',timeout:5000});
      return [path];
    };
    const newPage=async({installed=false,enter=false}={})=>{
      if(page&&!page.isClosed())await page.close();
      page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:width<1024,serviceWorkers:'block'});
      await isolate(page);
      errors=[];const pageErrors=errors;
      page.on('pageerror',error=>pageErrors.push(String(error)));
    if(width<1024)await page.addInitScript(()=>{
      if(!localStorage.getItem('local_shopping'))localStorage.setItem('local_shopping',JSON.stringify(Array.from({length:24},(_,i)=>({id:'qa-shopping-'+i,title:'QA товар '+i,amount:'1',unit:'шт',completed:false,memberId:'m1',priority:'medium',category:'dairy'}))));
    });

      if(installed){
    await page.addInitScript(()=>{
      const original=window.matchMedia.bind(window);
      window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
    });

        await page.goto(baseURL,{waitUntil:'domcontentloaded',timeout:45000});
        const demo=page.getByRole('button',{name:/Локальный демо-режим/});
        await demo.waitFor({state:'visible',timeout:30000});
        if(enter){await demo.click();await page.getByTestId(width<768?'overview-chart-mobile':'overview-chart-desktop').waitFor({state:'visible',timeout:30000});}
      }
    };
    const phase=async(name,execute,{enter=true,recover}={})=>{
      if(!healthy){
        healthy=await qa.run(label+'/recover-'+name,async()=>{await newPage({installed:true,enter});if(recover)await recover();},failureShot('recover-'+name));
        if(!healthy){qa.block(label+'/'+name,'Independent demo setup failed');return;}
      }
      healthy=await qa.run(label+'/'+name,execute,failureShot(name));
    };
    try{
      if(overviewOnly){
        await qa.run(label+'/focused-overview',async()=>{
          await newPage();
          await runFocusedOverview(page,label,width,label.endsWith('-dark')?'dark':'light');
          assert.deepEqual(errors,[],label+': page errors');
        },failureShot('focused-overview'));
        continue;
      }
      healthy=await qa.run(label+'/startup',async()=>{
        await newPage();
    if(label==='phone-390'){
      const dark=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'});
      await isolate(dark);
      try{
        await dark.addInitScript(()=>localStorage.setItem('theme','dark'));
        // Pause only the app bundle: the inline theme bootstrap must already be dark.
        await dark.route('**/assets/*.js',route=>route.abort());
        await dark.goto(baseURL,{waitUntil:'domcontentloaded',timeout:45000});
        const splash=dark.locator('[data-terra-boot]');
        await splash.waitFor({state:'visible',timeout:15000});
        assert.equal(await dark.evaluate(()=>document.documentElement.classList.contains('dark')),true,'dark startup must respect stored theme');
        await splash.locator('.terra-splash-compact').waitFor({state:'visible'});
        assert.equal(await splash.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(18, 18, 20)');
        assert.equal(await splash.locator('.terra-splash-emblem:visible,.terra-splash-brand:visible,.terra-splash-caption:visible').count(),3);
        assert.equal(await splash.locator('.terra-splash-brand').innerText(),'SOLIS');
        assert.equal(await splash.getByRole('status').innerText(),'Запускаем приложение…');
        assert.equal(await splash.locator('.terra-splash-motion i').first().evaluate(el=>getComputedStyle(el).animationName),'none');
        await dark.screenshot({path:'artifacts/budget-browser/phone-390-startup-dark.png',animations:'disabled'});
      }finally{await dark.close();}
    }
    // Hold the app bundle so we can see the actual pre-React loading screen.
    let releaseBoot;
    const bootGate=new Promise(resolve=>{releaseBoot=resolve;});
    await page.route('**/assets/*.js',async route=>{await bootGate;await route.continue();});
    try{
      const response=await page.goto(baseURL,{waitUntil:'commit',timeout:45000});
      assert.equal(response?.status(),200,label+': page did not return 200');
      const boot=page.locator('[data-terra-boot]');
      await boot.waitFor({state:'visible',timeout:30000});
      const compact=boot.locator('.terra-splash-compact');
      await compact.waitFor({state:'visible',timeout:15000});
      assert.equal(await boot.locator('.terra-splash-art,.terra-splash-image').count(),0);
      assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(entry=>entry.name.includes('terra-mobile.webp')).length),0);
      const bounds=await compact.boundingBox();
      assert.ok(bounds&&Math.abs(bounds.x+bounds.width/2-width/2)<=2&&Math.abs(bounds.y+bounds.height/2-height/2)<=2,label+': centered startup geometry');
      assert.equal(await compact.locator('.terra-splash-emblem:visible,.terra-splash-brand:visible,.terra-splash-caption:visible').count(),3);
      assert.equal(await compact.locator('.terra-splash-brand').innerText(),'SOLIS');
      assert.equal(await compact.getByRole('status').innerText(),'Запускаем приложение…');
      const emblem=await compact.locator('.terra-splash-emblem').boundingBox();
      const emblemSize=height<=420?44:68;
      assert.ok(emblem&&emblem.width===emblemSize&&emblem.height===emblemSize,label+': compact brand geometry');
      const motion=boot.locator('.terra-splash-motion i').filter({visible:true});
      assert.equal(await motion.count(),1);
      assert.equal(await motion.first().evaluate(el=>getComputedStyle(el).animationName),'solis-startup-scan');
      assert.equal(await boot.locator('[role=progressbar],[aria-valuenow]').count(),0);
      await page.screenshot({path:'artifacts/budget-browser/'+label+'-startup.png',animations:'disabled',timeout:15000});
      console.log('PASS',label,'responsive SOLIS startup');
    }finally{releaseBoot();}

    await page.getByRole('button',{name:/Войти/i}).waitFor({state:'visible',timeout:30000});
    assert.equal(await page.locator('input[type="password"]').count()>0,true,label+': password field missing');
    assert.equal(await page.locator('.terra-splash').count(),0,label+': splash stays after login is ready');
    if(label==='phone-390'){
      await page.unroute('**/assets/*.js');
      let releaseReload;
      const reloadGate=new Promise(resolve=>{releaseReload=resolve;});
      await page.route('**/assets/*.js',async route=>{await reloadGate;await route.continue();});
      try{
        await page.reload({waitUntil:'commit',timeout:45000});
        const boot=page.locator('[data-terra-boot]');
        await boot.locator('.terra-splash-compact').waitFor({state:'visible',timeout:15000});
        assert.equal(await boot.locator('.terra-splash-art,.terra-splash-image').count(),0);
        assert.equal(await boot.locator('.terra-splash-emblem:visible,.terra-splash-brand:visible,.terra-splash-caption:visible').count(),3);
        assert.equal(await boot.locator('.terra-splash-brand').innerText(),'SOLIS');
        await page.screenshot({path:'artifacts/budget-browser/phone-390-reload.png',animations:'disabled'});
      }finally{releaseReload();}
      await page.getByRole('button',{name:/Войти/i}).waitFor({state:'visible',timeout:30000});
     // Exercise the compiled utilities (including arbitrary values and dark variants), not just the presence of a CSS file.
     const compiled=await page.evaluate(()=>{
       const probe=document.createElement('div');
       probe.className='flex min-h-[44px] rounded-2xl bg-[var(--terra-surface)] text-[var(--terra-ink)]';
       document.body.appendChild(probe);
       const style=getComputedStyle(probe);
       const actual={display:style.display,minHeight:style.minHeight,radius:style.borderRadius,background:style.backgroundColor,color:style.color};
       probe.remove();
       return {actual,cdn:!!document.querySelector('script[src*="cdn.tailwindcss.com"]'),localSheets:[...document.styleSheets].some(s=>s.href&&new URL(s.href).origin===location.origin&&/\/assets\/.*\.css$/.test(new URL(s.href).pathname))};
     });
     assert.deepEqual(compiled.actual,{display:'flex',minHeight:'44px',radius:'16px',background:'rgb(253, 251, 247)',color:'rgb(26, 25, 23)'},label+': compiled CSS contract');
     assert.equal(compiled.cdn,false,label+': runtime Tailwind CDN still present');
     assert.equal(compiled.localSheets,true,label+': compiled CSS asset missing');
      assert.equal(await page.locator('.terra-splash').count(),0);
    }
    await page.waitForTimeout(450);
    if(width<768)await verifyMobileScroll(page,'login-scroll-container',label);
    const widthInfo=await page.evaluate(()=>({
      viewport:window.innerWidth,
      document:document.documentElement.scrollWidth,
      body:document.body.scrollWidth,
    }));
    assert.ok(widthInfo.document<=widthInfo.viewport+2 && widthInfo.body<=widthInfo.viewport+2,
      label+': horizontal overflow '+JSON.stringify(widthInfo));
    assert.deepEqual(errors,[],label+': JavaScript page errors');
    await page.screenshot({path:'artifacts/budget-browser/'+label+'.png',fullPage:true,animations:'disabled'});
    // Ordinary browser login must not offer local/autonomous mode.
    assert.equal(await page.getByRole('button',{name:/Локальный демо-режим|Открыть в автономном режиме/}).count(),0,label+': browser offers local mode');
    // Existing isolated demo tests now exercise the installed PWA launch surface.
    // Override only display-mode detection; do not bypass authentication or use external data.
    await page.addInitScript(()=>{
      const original=window.matchMedia.bind(window);
      window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
    });
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:/Локальный демо-режим/}).waitFor({state:'visible',timeout:30000});
    console.log('PASS',label,'local mode only in installed application');

      },failureShot('startup'));
      await phase('budget-and-overview',async()=>{
    if(label==='desktop-1920'){
      // The local demo is isolated from family Firestore; exercise the real
      // Overview UI on Full HD, not just the unauthenticated login page.
      // Only this disposable desktop test gets an explicit owner and four
      // current-month ledger rows. Preserve the member names used by Budget.
      // Local noon makes both members' operations current even on the first day.
      await page.evaluate(()=>{
        const now=new Date();
        const date=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12).toISOString();
        const members=[
          {id:'m1',name:'Папа',color:'#007AFF',isAdmin:true,userId:'demo-local-user'},
          {id:'m2',name:'Мама',color:'#FF2D55',isAdmin:true,userId:'demo-user-2'},
        ];
        const rows=[
          {id:'qa-desktop-own-income',amount:50000,type:'income',category:'salary',memberId:'m1',note:'QA свой доход',date},
          {id:'qa-desktop-own-expense',amount:1500,type:'expense',category:'food',memberId:'m1',note:'QA свой расход',date},
          {id:'qa-desktop-other-income',amount:12000.50,type:'income',category:'salary',memberId:'m2',note:'QA доход другого',date},
          {id:'qa-desktop-other-expense',amount:300,type:'expense',category:'transport',memberId:'m2',note:'QA расход другого',date},
        ];
        localStorage.setItem('local_members',JSON.stringify(members));
        localStorage.setItem('local_transactions',JSON.stringify(rows));
      });
      const demo=page.getByRole('button',{name:/Локальный демо-режим/});
      await demo.click({timeout:10000});
      await page.getByRole('group',{name:'Период динамики расходов'}).waitFor({state:'visible',timeout:15000});
      const tabs=page.getByRole('group',{name:'Период динамики расходов'});
      for(const name of ['Неделя','Месяц','День']){
        const tab=tabs.getByRole('button',{name,exact:true});
        await tab.click();
        assert.equal(await tab.getAttribute('aria-pressed'),'true','1920: chart '+name+' not selected');
        const rect=await tab.boundingBox();
        assert.ok(rect && meetsTouchDimension(rect.height),'1920: small chart control '+name);
      }
      const picker=page.getByRole('button',{name:/Выбрать месяц\. Сейчас:/});
      await picker.click();
      assert.equal(await picker.getAttribute('aria-expanded'),'true','1920: month picker did not open');
      const options=page.getByRole('group',{name:'Доступные месяцы',exact:true}).getByRole('button');
      assert.ok(await options.count()>0,'1920: no month options');
      await options.first().click();
      assert.equal(await picker.getAttribute('aria-expanded'),'false','1920: month picker did not close');
      // Return to the current real calendar month before validating family
      // calculations and taking screenshots with demo transactions present.
      await picker.click();
      const currentLabel=await page.evaluate(()=>new Date().toLocaleString('ru-RU',{month:'long',year:'numeric'}).replace(/\s+г\.?$/u,''));
      const currentOption=page.getByRole('group',{name:'Доступные месяцы',exact:true}).getByRole('button',{name:new RegExp('^'+currentLabel+'$','i')});
      await currentOption.click();
      assert.equal(await picker.getAttribute('aria-expanded'),'false','1920: latest month picker did not close');
      const personal=scopeButton(page,'personal');
      const family=scopeButton(page,'family');
      const overview=page.getByTestId('overview-scroll-container'),hero=overview.locator('.solis-hero').filter({visible:true});
      // The month picker closes before its selected month/data necessarily settle.
      // Compare against the actual disposable DEMO ledger, not the previous month's
      // transient text. Date-only records retain their literal local day.
      const currentFlow=await page.evaluate(()=>{
        const day=value=>{if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;const d=new Date(value);return Number.isFinite(d.getTime())?[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'):'';};
        const today=day(new Date().toISOString());
        const members=JSON.parse(localStorage.getItem('local_members')||'[]');
        const own=members.find(member=>member.userId==='demo-local-user')?.id;
        const rows=JSON.parse(localStorage.getItem('local_transactions')||'[]').filter(row=>{const key=day(row.date);return key&&key<=today&&key.slice(0,7)===today.slice(0,7)&&!['shared','personal'].includes(row.savingsAccountScope);});
        const sums=records=>['income','expense'].map(type=>records.filter(row=>row.type===type).reduce((total,row)=>total+Math.round(row.amount*100),0)/100);
        return {own,other:members.find(member=>member.id==='m2')?.userId,ids:rows.map(row=>row.id).sort(),family:sums(rows),personal:sums(own?rows.filter(row=>row.memberId===own):[])};
      });
      assert.equal(currentFlow.own,'m1','1920: synthetic current user must own m1');
      assert.equal(currentFlow.other,'demo-user-2','1920: independent member m2 must exist');
      assert.deepEqual(currentFlow.ids,['qa-desktop-other-expense','qa-desktop-other-income','qa-desktop-own-expense','qa-desktop-own-income'],'1920: both current-day member fixtures must survive demo initialization');
      assert.deepEqual(currentFlow.family,[62000.50,1800],'1920: independently expected combined flow');
      assert.deepEqual(currentFlow.personal,[50000,1500],'1920: independently expected nonzero own flow');
      assert.ok(currentFlow.personal.every((value,i)=>value>0&&value<currentFlow.family[i]),'1920: both own sums must differ from family');
      const waitFlow=async(expected,label)=>{
        await page.waitForFunction(expected=>{
          const block=[...document.querySelectorAll('[data-overview-month-money]')].find(el=>el.getClientRects().length&&el.getBoundingClientRect().width>0);
          const amounts=block&&[...block.querySelectorAll('dd')].map(el=>Number(el.textContent.replace(/[^0-9,.-]/g,'').replace(',','.')));
          return amounts?.length===2&&amounts.every((amount,i)=>amount===expected[i]);
        },expected,{timeout:15000});
        const raw=await overview.locator('[data-overview-month-money]').filter({visible:true}).locator('dd').allTextContents();
        assert.deepEqual(raw.map(text=>Number(text.replace(/[^0-9,.-]/g,'').replace(',','.'))),expected,label);
      };
      await overview.locator('[data-overview-financial-summary][data-current-period=true]').filter({visible:true}).waitFor({state:'visible'});
      // The persisted/default lens may be personal; explicitly select family before capturing its baseline.
      await family.waitFor({state:'visible'});
      if(await family.getAttribute('aria-pressed')!=='true')await family.click();
      await assertOperationScope(page,'family','1920 initial current month');
      await waitFlow(currentFlow.family,'1920: family actual current-month flow');
      const familyCash=(await hero.locator('[data-warm-money-value]').textContent()).trim();
      await personal.click();
      await assertOperationScope(page,'personal','1920');
      assert.equal((await hero.locator('[data-warm-money-value]').textContent()).trim(),familyCash,'1920: own history cannot reallocate family cash');
      await hero.getByText('Баланс и дневной ориентир остаются семейными.',{exact:true}).waitFor({state:'visible'});
      assert.equal(await overview.getAttribute('data-finance-view'),'shared-available');
      await waitFlow(currentFlow.personal,'1920: actual own operations, no other member data');
      await family.click();
      await assertOperationScope(page,'family','1920');
      assert.equal((await hero.locator('[data-warm-money-value]').textContent()).trim(),familyCash);
      await waitFlow(currentFlow.family,'1920: family flows restored');
      assert.deepEqual(errors,[],'1920: Overview generated runtime errors');
      await page.screenshot({path:'artifacts/budget-browser/desktop-1920-overview.png',fullPage:true,animations:'disabled'});
      console.log('PASS desktop-1920 Overview demo interactions');

      // The member chips are HISTORY filters. They must not reallocate
      // the shared family opening balance, paid bills or savings reserve.
      await clickIslandRoute(page,'Бюджет');
      const budgetPanel=page.locator('[data-tab-panel="budget"]');
      const budgetMetrics=budgetPanel.locator('.terra-budget-metrics');
      const familyLimit=budgetPanel.getByTestId('family-daily-limit-desktop');
      const globalPeriod=page.locator('[data-solis-header]');
      const selectCurrentMonth=async()=>{const picker=globalPeriod.getByRole('button',{name:/^Выбрать месяц/});const label=await page.evaluate(()=>{const raw=new Date().toLocaleDateString('ru-RU',{month:'long',year:'numeric'}).replace(/\s+г\.?$/u,'').trim();return raw.charAt(0).toUpperCase()+raw.slice(1);});await picker.click();await globalPeriod.getByRole('group',{name:'Доступные месяцы'}).getByRole('button',{name:label,exact:true}).click();};
      // Navigation can lazily mount this panel. Wait for its actual period
      // state instead of counting a conditional button before mount.
      await budgetMetrics.waitFor({state:'visible'});
      const initialPeriod=await budgetMetrics.getAttribute('data-current-period');
      assert.ok(['true','false'].includes(initialPeriod),'Budget period state missing');
      if(initialPeriod==='false'){
        await selectCurrentMonth();
      }
      await budgetPanel.locator('.terra-budget-metrics[data-current-period="true"]').waitFor({state:'visible'});
      await familyLimit.waitFor({state:'visible'});
      await globalPeriod.getByRole('button',{name:'Предыдущий месяц',exact:true}).click();
      const archiveMetrics=budgetPanel.locator('.terra-budget-metrics[data-current-period="false"]');
      await archiveMetrics.waitFor({state:'visible'});
      await familyLimit.waitFor({state:'hidden'});
      assert.equal(await archiveMetrics.locator(':scope > div').count(),1,'Archive must not contain duplicate KPI cards');
      await page.screenshot({path:'artifacts/budget-browser/desktop-1920-budget-archive.png',animations:'disabled'});
      await selectCurrentMonth();
      await budgetPanel.locator('.terra-budget-metrics[data-current-period="true"]').waitFor({state:'visible'});
      await familyLimit.waitFor({state:'visible'});
      const originalFamilyLimit=(await familyLimit.innerText()).trim();
      const memberSelect=budgetPanel.getByRole('combobox',{name:'Участник бюджета'}).filter({visible:true}).first();
      await memberSelect.waitFor({state:'visible'});
      const memberOptions=await memberSelect.locator('option').evaluateAll(nodes=>nodes.map(el=>({value:el.value,label:el.textContent})));
      for(const name of ['Папа','Мама','Все']){
        const option=memberOptions.find(item=>item.label.toLowerCase().includes(name.toLowerCase()));
        assert.ok(option,'1920: missing member '+name);
        await memberSelect.selectOption(option.value);
        assert.equal(await memberSelect.inputValue(),option.value,'1920: filter '+name+' did not select');
        assert.equal((await familyLimit.innerText()).trim(),originalFamilyLimit,'1920: member history filter changed shared family daily guidance');
      }
      // Verify Full HD calendar selection, day details and a safe unsaved
      // transaction form. Do not write or mutate persistent/demo data.
      // Full HD actions must remain reachable without tiny click targets.
      for(const name of ['Предыдущий месяц','Следующий месяц']){
        const arrow=page.getByRole('button',{name,exact:true}).filter({visible:true}).first();
        const bounds=await arrow.boundingBox();
        assert.ok(meetsTouchTarget(bounds),
          '1920: undersized Budget month control '+name);
      }
      // This fixture intentionally contains only current-day actual records.
      // On days 1–14 the formerly hardcoded 15th is an empty future day,
      // whose correct contract omits the day metrics. Keep this existing
      // actual-day/geometry check on today's explicitly marked calendar cell.
      const calendarDay=budgetPanel.getByTestId('budget-calendar-desktop').locator('button[data-budget-date-button][aria-current="date"]').filter({visible:true}).first();
      await calendarDay.click();
      assert.equal(await calendarDay.getAttribute('aria-pressed'),'true','1920: selected calendar day not reflected');
      const expandDay=page.getByRole('button',{name:'Операции за день',exact:true}).filter({visible:true}).first();
      const expandBounds=await expandDay.boundingBox();
      assert.ok(expandBounds && meetsTouchDimension(expandBounds.height),'1920: undersized day details action');
      await expandDay.click();
      const dayDialog=page.getByTestId('terra-day-detail');
      await dayDialog.waitFor({state:'visible'});
      assert.equal(await dayDialog.getAttribute('aria-modal'),'true');
      assert.equal(await dayDialog.getByTestId('day-detail-future').count(),0,'1920: actual-day geometry fixture must not be a future day');
      for(const metric of ['day-detail-net','day-detail-income','day-detail-expense']){
        await dayDialog.getByTestId(metric).waitFor({state:'visible'});
      }
      const closeDay=dayDialog.getByRole('button',{name:'Закрыть детали дня',exact:true});
      // R9 enters from scale(.94)/opacity(0). DOM visibility is not the
      // completed pose. Keep the 44px contract and sample the actual resting
      // geometry, rather than taking a transient animation frame or sleeping.
      await dayDialog.evaluate(el=>new Promise((resolve,reject)=>{
        let frame=0,last=null,stable=0;
        const timer=setTimeout(()=>{cancelAnimationFrame(frame);reject(Error('Day detail motion did not settle: '+JSON.stringify({rect:last,transform:getComputedStyle(el).transform,opacity:getComputedStyle(el).opacity})));},3000);
        const sample=()=>{
          const r=el.getBoundingClientRect(),css=getComputedStyle(el),t=css.transform;
          const m=t==='none'?new DOMMatrixReadOnly():new DOMMatrixReadOnly(t);
          const v=[r.left,r.top,r.right,r.bottom];
          const identity=m.is2D&&[m.a-1,m.b,m.c,m.d-1,m.e,m.f].every(n=>Math.abs(n)<.00001);
          stable=identity&&Number(css.opacity)===1?(last&&v.every((n,i)=>Math.abs(n-last[i])<.001)?stable+1:1):0;
          last=v;
          if(stable<3){frame=requestAnimationFrame(sample);return;}
          clearTimeout(timer);resolve();
        };frame=requestAnimationFrame(sample);
      }));
      const closeBounds=await closeDay.boundingBox();
      assert.ok(meetsTouchTarget(closeBounds),
        '1920: undersized day details close action '+JSON.stringify(closeBounds));
      await closeDay.click();
      await dayDialog.waitFor({state:'hidden'});
      await openIslandManual(page);
      const transactionEditor=page.getByRole('dialog',{name:'Новая операция',exact:true});
      await transactionEditor.getByRole('heading',{name:'Новая операция',exact:true}).waitFor({state:'visible'});
      assert.equal(await transactionEditor.getAttribute('aria-modal'),'true');
      const amountField=transactionEditor.getByRole('textbox',{name:'Сумма операции'});
      await amountField.fill('1250');
      assert.equal(await amountField.inputValue(),'1250','1920: amount field does not accept expense');
      // The visible ledger also contains income rows; it must stay inert while
      // the modal is open. Select the actual transaction-type control, not a row.
      assert.equal(await budgetPanel.locator('[data-history-row="qa-desktop-other-income"]').filter({visible:true}).evaluate(el=>Boolean(el.closest('[inert]'))),true,'1920: background ledger must remain inert');
      const incomeTab=transactionEditor.getByRole('button',{name:'+ Доход',exact:true});
      assert.equal(await incomeTab.count(),1,'1920: unique income type control');
      await incomeTab.click();
      assert.equal(await incomeTab.getAttribute('aria-pressed'),'true','1920: income mode not selected');
      await transactionEditor.getByRole('button',{name:'Закрыть модальное окно',exact:true}).click();
      await transactionEditor.getByText('Закрыть без сохранения?',{exact:true}).waitFor();
      await transactionEditor.getByRole('button',{name:'Отменить ввод',exact:true}).click();
      await transactionEditor.waitFor({state:'hidden'});
      assert.deepEqual(errors,[],'1920: calendar or transaction dialog raised runtime errors');
      console.log('PASS desktop-1920 calendar day details and unsaved transaction form');

      assert.deepEqual(errors,[],'1920: Budget family filter generated runtime errors');
      await page.screenshot({path:'artifacts/budget-browser/desktop-1920-budget-family.png',fullPage:true,animations:'disabled'});
      console.log('PASS desktop-1920 family projection stable across member filters');

      // Iteration 66: fully exercise mandatory bill create/edit/mark/delete
      // in the local demo only. No authenticated Firestore writes.
      const addBill=page.getByRole('button',{name:'Добавить обязательный платёж'}).filter({visible:true}).last();
      await addBill.click();
      await page.getByRole('heading',{name:'Новый обязательный платёж'}).waitFor({state:'visible'});
      await page.locator('#paymentName').fill('Тест итерации 66');
      await page.locator('#paymentAmount').fill('1250.45');
      await page.locator('#paymentDay').fill('18');
      const markManual=page.getByRole('button',{name:/Отметить оплаченным вручную/});
      await markManual.click();
      assert.equal(await markManual.getAttribute('aria-pressed'),'true','1920: manual-paid flag not selected');
      await page.getByRole('button',{name:'Добавить платёж',exact:true}).click();
      await page.getByRole('heading',{name:'Новый обязательный платёж'}).waitFor({state:'hidden'});
      const editBill=page.getByRole('button',{name:'Редактировать обязательный платёж: Тест итерации 66'}).filter({visible:true}).last();
      await editBill.click();
      await page.getByRole('heading',{name:'Редактирование платежа'}).waitFor({state:'visible'});
      assert.equal(await page.locator('#paymentAmount').inputValue(),'1250.45');
      assert.equal(await page.getByRole('button',{name:/Отметить оплаченным вручную/}).getAttribute('aria-pressed'),'true');
      await page.locator('#paymentAmount').fill('1300.55');
      await page.getByRole('button',{name:'Сохранить изменения',exact:true}).click();
      await page.getByRole('heading',{name:'Редактирование платежа'}).waitFor({state:'hidden'});
      await editBill.click();
      assert.equal(await page.locator('#paymentAmount').inputValue(),'1300.55');
      await page.getByRole('button',{name:'Удалить платеж',exact:true}).click();
      await page.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
      await page.getByRole('heading',{name:'Редактирование платежа'}).waitFor({state:'hidden'});
      assert.equal(await editBill.count(),0,'1920: deleted mandatory payment still visible');
      assert.deepEqual(errors,[],'1920: mandatory payment CRUD raised runtime errors');
      console.log('PASS desktop-1920 mandatory payment create/edit/manual-paid/delete demo');


    }
    if(label!=='desktop-1920'){
      // Other requested viewport widths: validate the newly added mandatory
      // entry point and full modal save/delete in isolated demo state.
      await page.getByRole('button',{name:/Локальный демо-режим/}).click();
      if(width<768)await verifyMobileScroll(page,'overview-scroll-container',label,{requireOverflow:true});
      await clickIslandRoute(page,'Бюджет');
      if(width<768)await verifyMobileScroll(page,'budget-scroll-container',label,{requireOverflow:true});
      const add=page.getByRole('button',{name:'Добавить обязательный платёж'}).filter({visible:true}).last();
      const bounds=await add.boundingBox();
      assert.ok(bounds && meetsTouchDimension(bounds.height),label+': mandatory create target too small');
      await add.click();
      await page.getByRole('heading',{name:'Новый обязательный платёж'}).waitFor({state:'visible'});
      await page.locator('#paymentName').fill('QA обязательство '+label);
      await page.locator('#paymentAmount').fill('100.15');
      await page.locator('#paymentDay').fill('12');
      await page.screenshot({path:'artifacts/budget-browser/'+label+'-mandatory.png',fullPage:true,animations:'disabled'});
      await page.getByRole('button',{name:'Добавить платёж',exact:true}).click();
      await page.getByRole('heading',{name:'Новый обязательный платёж'}).waitFor({state:'hidden'});
      const edit=page.getByRole('button',{name:'Редактировать обязательный платёж: QA обязательство '+label}).filter({visible:true}).last();
      await edit.click();
      await page.getByRole('button',{name:'Удалить платеж',exact:true}).click();
      await page.getByRole('button',{name:'Подтвердить удаление',exact:true}).click();
      await page.getByRole('heading',{name:'Редактирование платежа'}).waitFor({state:'hidden'});
      assert.equal(await edit.count(),0,label+': deleted demo payment still visible');
      assert.deepEqual(errors,[],label+': mandatory flow generated errors');
      console.log('PASS',label,'mandatory payment create/delete demo');
    }

      },{enter:false});
      await phase('shopping-and-plans',async()=>{
    // Shopping section smoke: verify real navigation and responsive quick-list
    // expansion on each viewport, without writing any family data.
    const shoppingPanel=page.locator('[data-tab-panel="shopping"]');
    assert.equal(await shoppingPanel.locator('button').count(),0,label+': shopping mounted before first visit');
    await clickIslandRoute(page,'Покупки');
    const quickLists=page.getByRole('button',{name:/Быстрые списки/}).filter({visible:true}).first();
    const repeat=page.getByRole('button',{name:/Повторить покупки/}).filter({visible:true}).first();
    await quickLists.waitFor({state:'visible'});await repeat.waitFor({state:'visible'});
    await waitForSolisEntry(page);
    assert.ok(await shoppingPanel.locator('button').count()>0,label+': lazy shopping did not mount');
    for(const control of [quickLists,repeat]){
      const dimensions=await control.boundingBox();
      assert.ok(dimensions && meetsTouchDimension(dimensions.height),label+': small shopping panel control');
      await control.click();
      assert.equal(await control.getAttribute('aria-expanded'),'true',label+': shopping panel did not expand');
    }
    if(width<1024){
      // Exercise real scrolling with the panel expanded and then a native touch
      // swipe on a product card. A clipped but unbounded element must fail.
      const scroll=page.getByTestId('shopping-scroll-container');
      const metrics=await scroll.evaluate(el=>({height:el.clientHeight,scrollHeight:el.scrollHeight,bottom:el.getBoundingClientRect().bottom}));
      assert.ok(metrics.height>0&&metrics.scrollHeight>metrics.height+100&&metrics.bottom<=height+2,label+': unbounded shopping viewport '+JSON.stringify(metrics));
      await repeat.click();
      assert.equal(await repeat.getAttribute('aria-expanded'),'false');
      const row=scroll.locator('article').nth(5);
      await row.scrollIntoViewIfNeeded();
      const bounds=await row.boundingBox();
      const viewport=await scroll.boundingBox();
      assert.ok(bounds&&viewport,label+': product row not visible');
      const x=Math.round(bounds.x+bounds.width*.5);
      const y=Math.round(Math.min(bounds.y+bounds.height*.5,height-95,viewport.y+viewport.height-20));
      const end=Math.max(viewport.y+72,y-120);
      assert.ok(y-end>25,label+': insufficient gesture area');
      const before=await scroll.evaluate(el=>el.scrollTop);
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      for(let step=1;step<=10;step++){
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+(end-y)*step/10}]});
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.waitForFunction(start=>document.querySelector('[data-testid="shopping-scroll-container"]').scrollTop>start+5,before);
      await cdp.detach();
      await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      const bottom=scroll.locator('[aria-label^="Редактировать товар: "], [aria-label^="Вернуть в список: "]').filter({visible:true}).last();
      const last=await bottom.boundingBox();
      const scrollBounds=await scroll.boundingBox();
      assert.ok(last&&scrollBounds&&meetsTouchDimension(last.height)&&last.y>=scrollBounds.y-2&&last.y+last.height<=Math.min(scrollBounds.y+scrollBounds.height,height-(width<768?50:0))+2,label+': last shopping controls obscured');
      await scroll.evaluate(el=>{el.scrollTop=0;});
    }
    const shoppingOverflow=await page.evaluate(()=>({
      viewport:window.innerWidth,body:document.body.scrollWidth,
      document:document.documentElement.scrollWidth
    }));
    assert.ok(shoppingOverflow.body<=shoppingOverflow.viewport+2 &&
      shoppingOverflow.document<=shoppingOverflow.viewport+2,
      label+': shopping horizontal overflow '+JSON.stringify(shoppingOverflow));
    await page.screenshot({path:'artifacts/budget-browser/'+label+'-shopping.png',fullPage:true,animations:'disabled'});
    assert.deepEqual(errors,[],label+': shopping panel runtime errors');
    console.log('PASS',label,'Shopping quick lists / repeat navigation and responsive layout');
    // Calendar is independent of the financial calendar. Exercise the actual
    // Plans screen in isolated demo mode, without saving or sending events.
    await clickIslandRoute(page,'Планы');
    const plans=page.getByTestId('plans-scroll-container');
    await plans.waitFor({state:'visible'});
    assert.ok(await shoppingPanel.locator('button').count()>0,label+': previously visited shopping state was discarded');
    assert.equal(await shoppingPanel.isVisible(),false,label+': hidden shopping remains visible');
    const calendarView=plans.getByRole('combobox',{name:'Вид календаря',exact:true}).filter({visible:true}).first();
    await calendarView.waitFor({state:'visible'});await waitForSolisEntry(page);
    for(const value of ['month','week','day','list']){
      await calendarView.selectOption(value);
      assert.equal(await calendarView.inputValue(),value,label+': calendar view '+value);
      const bounds=await calendarView.boundingBox();
      assert.ok(meetsTouchTarget(bounds),label+': settled calendar view target '+value);
      assert.ok(await calendarView.evaluate(e=>{const r=e.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!t&&e.contains(t);}),label+': actual calendar target obstructed '+value);
    }
    await calendarView.selectOption('day');
    await plans.getByRole('button',{name:'Следующий день',exact:true}).filter({visible:true}).first().click();
    await plans.getByRole('button',{name:'Предыдущий день',exact:true}).filter({visible:true}).first().click();
    const addEvent=plans.getByRole('button',{name:'Добавить событие',exact:true}).filter({visible:true}).first();
    await addEvent.click();
    const eventDialog=page.getByRole('dialog').filter({has:page.locator('#event-title-input')});
    await eventDialog.waitFor({state:'visible'});
    await eventDialog.locator('#event-title-input').fill('QA календарь '+label);
    await eventDialog.getByRole('button',{name:'Закрыть редактор события'}).click();
    await eventDialog.waitFor({state:'hidden'});
    await calendarView.selectOption('month');
    // A selected mid-month date must follow the visible month, not stay in
    // the previous month while the user opens the day details.
    const midMonthDay=plans.getByRole('button',{name:/^Выбрать (?:дату \d{4}-\d{2}-15|15 число месяца)$/,exact:true}).filter({visible:true}).first();
    // Click the date label, not the nested quick-add action in desktop cells.
    await midMonthDay.locator('span').first().click();
    const selectedMidMonthDay=plans.getByRole('button',{name:/^Выбрать (?:дату \d{4}-\d{2}-15|15 число месяца)$/,pressed:true}).filter({visible:true});
    assert.equal(await selectedMidMonthDay.count(),1,label+': selected calendar day before navigation');
    await plans.getByRole('button',{name:'Следующий месяц',exact:true}).filter({visible:true}).first().click();
    assert.equal(await selectedMidMonthDay.count(),1,label+': selected calendar day must follow next month');
    await plans.getByRole('button',{name:'Предыдущий месяц',exact:true}).filter({visible:true}).first().click();
    assert.equal(await selectedMidMonthDay.count(),1,label+': selected calendar day must follow previous month');
    {
      const metrics=await plans.evaluate(el=>{
        const initial=el.scrollTop;
        el.scrollTop=0;
        el.scrollTop=el.scrollHeight;
        const result={height:el.clientHeight,scrollHeight:el.scrollHeight,scrollTop:el.scrollTop};
        el.scrollTop=initial;
        return result;
      });
      if(metrics.scrollHeight>metrics.height+2)assert.ok(metrics.scrollTop>0,label+': plans scroll blocked');
    }
    if(width<768)await verifyMobileScroll(page,'plans-scroll-container',label);
    if(width===1280){
      const originalViewport=page.viewportSize();
      await page.setViewportSize({width,height:480});
      try{
        const metrics=await plans.evaluate(el=>{
          el.scrollTop=el.scrollHeight;
          return {height:el.clientHeight,scrollHeight:el.scrollHeight,scrollTop:el.scrollTop};
        });
        assert.ok(metrics.scrollHeight>metrics.height+2 && metrics.scrollTop>0,
          label+': short desktop viewport must scroll real calendar content '+JSON.stringify(metrics));
        await plans.evaluate(el=>{el.scrollTop=0;});
      }finally{await page.setViewportSize(originalViewport);}
    }
    const plansOverflow=await page.evaluate(()=>({viewport:innerWidth,body:document.body.scrollWidth,document:document.documentElement.scrollWidth}));
    assert.ok(plansOverflow.body<=plansOverflow.viewport+2&&plansOverflow.document<=plansOverflow.viewport+2,label+': plans horizontal overflow '+JSON.stringify(plansOverflow));
    await page.screenshot({path:'artifacts/budget-browser/'+label+'-plans.png',fullPage:true,animations:'disabled'});
    await clickIslandRoute(page,'Фокус');
    await plans.waitFor({state:'hidden'});
    await clickIslandRoute(page,'Планы');
    await plans.waitFor({state:'visible'});
    assert.deepEqual(errors,[],label+': plans navigation runtime errors');
    console.log('PASS',label,'Plans views / day navigation / unsaved editor / return');

      });
      await phase('mobile-shell',async()=>{
    // Chat has no cloud data in demo; test its viewport with temporary DOM-only
    // content, without sending messages or claiming message-sync verification.
    if(width<768){
      const nav=page.getByRole('navigation',{name:'Основная навигация'});
      await clickIslandRoute(page,'Чат');
      await verifyMobileScroll(page,'chat-messages-scroll-container',label,{requireOverflow:true,synthetic:true});
      await page.getByRole('button',{name:'К спискам чатов'}).click();
      await verifyMobileScroll(page,'chat-topics-scroll-container',label);
      await clickIslandRoute(page,'Сервисы');
      await verifyMobileScroll(page,'services-scroll-container',label);
      await page.getByRole('button',{name:/Долги/}).filter({visible:true}).first().click();
      await verifyMobileScroll(page,'services-scroll-container',label,{requireOverflow:true});
      await clickIslandRoute(page,'Планы');
    }
    // Geometry, not a fixed pixel spacer, is the contract.
    if(width<768){
      for(const [id,name] of [['overview','Фокус'],['budget','Бюджет'],['plans','Планы'],['shopping','Покупки'],['chat','Чат'],['services','Сервисы']]){
        await clickIslandRoute(page,name);
        const panel=page.locator('[data-tab-panel="'+id+'"]');
        await panel.waitFor({state:'visible'});
        await page.locator('[data-solis-header]').waitFor({state:'visible'});
        const layout=await panel.evaluate(el=>{
          const shell=document.querySelector('[data-terra-shell]'),tabbar=document.querySelector('[data-terra-tabbar]');
          const shown=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
          return {globalHeaderCount:[...document.querySelectorAll('[data-solis-header]')].filter(shown).length,headerCount:[...el.querySelectorAll('[data-terra-mobile-header]')].filter(shown).length,overlap:el.getBoundingClientRect().bottom>tabbar.getBoundingClientRect().top+2,overflow:shell.scrollWidth>shell.clientWidth+1};
        });
        assert.deepEqual(layout,{globalHeaderCount:1,headerCount:{overview:0,budget:1,plans:1,shopping:1,chat:1,services:0}[id],overlap:false,overflow:false},label+': global and local shell geometry '+id);
      }
      await clickIslandRoute(page,'Планы');
    }

      });
      await phase('settings-interactions',async()=>{
    // Exercise the actual settings dialog at every viewport. Changes are local demo only.
    const nav=page.getByRole('navigation',{name:'Основная навигация'});
    const openSettings=page.locator('[data-solis-header]').getByRole('button',{name:'Настройки',exact:true});
    await openSettings.click();
    const settingsDialog=page.getByRole('dialog',{name:'Настройки',exact:true});
    await settingsDialog.waitFor({state:'visible'});
    if(width>=768){
      const bounds=await settingsDialog.boundingBox();
      assert.ok(bounds&&bounds.width<=1122&&bounds.height<=782,label+': oversized settings dialog');
      assert.ok(await settingsDialog.getByRole('navigation',{name:'Разделы настроек'}).isVisible());
    }
    if(width<768){
      await verifyMobileScroll(page,'settings-menu-scroll-container',label);
      await settingsDialog.getByRole('button',{name:/Категории и правила/}).filter({visible:true}).first().click();
      await verifyMobileScroll(page,'settings-section-scroll-container',label,{requireOverflow:true});
      await settingsDialog.getByRole('button',{name:'Назад',exact:true}).click();
    }
    await settingsDialog.getByRole('button',{name:/Внешний вид/}).filter({visible:true}).first().click();
    if(width===390||width===1920){
      const showShared=settingsDialog.getByRole('switch',{name:/Показывать совместный бюджет/});
      assert.equal(await showShared.getAttribute('aria-checked'),'true');
      let migrations=0;
      const observe=request=>{if(new URL(request.url()).pathname==='/api/budget-policy')migrations++;};
      page.on('request',observe);
      await showShared.click();
      assert.equal(await showShared.getAttribute('aria-checked'),'false');
      await settingsDialog.getByRole('button',{name:'Закрыть настройки'}).filter({visible:true}).click();
      await settingsDialog.waitFor({state:'hidden'});
      await clickIslandRoute(page,'Фокус');
      await assertPersonalCashUnknown(page,label);
      await clickIslandRoute(page,'Бюджет');
      await page.getByText('Утренний ориентир',{exact:true}).filter({visible:true}).first().waitFor({state:'visible'});
      assert.equal(await page.getByText('Семейный утренний ориентир',{exact:true}).filter({visible:true}).count(),0);
      const ownGuide=page.getByTestId(width<768?'family-daily-limit-mobile':'family-daily-limit-desktop').filter({visible:true});
      await ownGuide.waitFor({state:'visible'});
      assert.equal((await ownGuide.innerText()).trim(),'—',label+': no personal guide without opening balance');
      await clickIslandRoute(page,'Планы');
      await openSettings.click();
      await settingsDialog.waitFor({state:'visible'});
      await settingsDialog.getByRole('button',{name:/Внешний вид/}).filter({visible:true}).first().click();
      assert.equal(await showShared.getAttribute('aria-checked'),'false');
      await showShared.click();
      assert.equal(await showShared.getAttribute('aria-checked'),'true');
      assert.equal(migrations,0,label+': display preference must not call SET-12');
      page.off('request',observe);
    }
    const appearance=settingsDialog.locator('.terra-appearance-grid');
    await appearance.waitFor({state:'visible'});
    assert.equal(await appearance.locator(':scope > section').count(),3);
    assert.equal(await appearance.locator('[data-warm-feedback]').count(),1);
    assert.ok(await appearance.evaluate(el=>el.scrollWidth<=el.clientWidth+2),label+': appearance overflow');
    const themes=settingsDialog.getByRole('group',{name:'Тема приложения'});
    const startupSelect=settingsDialog.getByRole('combobox',{name:'Стартовый раздел'});
    await themes.getByRole('button',{name:'Тёмная',exact:true}).click();
    await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
    if(width<768)await settingsDialog.getByRole('button',{name:'Назад',exact:true}).click();
    await settingsDialog.getByRole('button',{name:/^Персонализация/}).filter({visible:true}).first().click();
    assert.equal(await startupSelect.evaluate(el=>getComputedStyle(el).colorScheme),'dark',label+': native select color scheme');
    assert.equal(await startupSelect.locator('option').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(36, 37, 40)',label+': dark option background');
    if(width<768)await settingsDialog.getByRole('button',{name:'Назад',exact:true}).click();
    await settingsDialog.getByRole('button',{name:/Внешний вид/}).filter({visible:true}).first().click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('theme')),'dark',label+': startup theme not persisted');
    await themes.getByRole('button',{name:'Светлая',exact:true}).click();
    await page.waitForFunction(()=>!document.documentElement.classList.contains('dark'));
    await page.emulateMedia({colorScheme:'dark'});
    await themes.getByRole('button',{name:'Системная',exact:true}).click();
    await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
    await page.emulateMedia({colorScheme:'light'});
    await page.waitForFunction(()=>!document.documentElement.classList.contains('dark'));
    await themes.getByRole('button',{name:'Светлая',exact:true}).click();
    if(width<768)await settingsDialog.getByRole('button',{name:'Назад',exact:true}).click();
    const settingsSearch=settingsDialog.getByRole('searchbox',{name:'Поиск настроек'}).filter({visible:true});
    await settingsSearch.fill('пароль');
    assert.equal(await settingsDialog.getByRole('button',{name:/Мой профиль/}).filter({visible:true}).count(),1);
    assert.equal(await settingsDialog.getByRole('button',{name:/^Персонализация/}).filter({visible:true}).count(),0);
    await settingsSearch.fill('несуществующая настройка');
    await settingsDialog.getByText('Настройки не найдены',{exact:true}).filter({visible:true}).waitFor({state:'visible'});
    await settingsSearch.fill('');
    await settingsDialog.getByRole('button',{name:/^Персонализация/}).filter({visible:true}).first().click();
    assert.equal(await settingsDialog.getByRole('checkbox',{name:'Фокус',exact:true}).isDisabled(),true,label+': overview must remain reachable');
    const services=settingsDialog.getByRole('checkbox',{name:'Сервисы',exact:true});
    const startup=settingsDialog.getByRole('combobox',{name:'Стартовый раздел'});
    await startup.selectOption('services');
    assert.equal(await startup.inputValue(),'services');
    await services.uncheck();
    await page.waitForFunction(()=>!document.querySelector('[data-warm-island]')?.getAttribute('data-enabled-routes').split(',').includes('services'));
    assert.equal(await startup.inputValue(),'overview',label+': invalid startup tab not reset');
    await services.check();
    await page.waitForFunction(()=>document.querySelector('[data-warm-island]')?.getAttribute('data-enabled-routes').split(',').includes('services'));
    await settingsDialog.getByRole('group',{name:'Персонализация',exact:true}).getByRole('button',{name:'Фокус',exact:true}).click();
    const shoppingWidget=settingsDialog.getByRole('checkbox',{name:'Список покупок',exact:true});
    await shoppingWidget.uncheck();
    const settingsOverflow=await settingsDialog.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
    assert.ok(settingsOverflow.scroll<=settingsOverflow.width+2,label+': settings horizontal overflow '+JSON.stringify(settingsOverflow));
    await page.screenshot({path:'artifacts/budget-browser/'+label+'-settings.png',fullPage:true,animations:'disabled'});
    await settingsDialog.getByRole('button',{name:'Закрыть настройки'}).filter({visible:true}).click();
    await settingsDialog.waitFor({state:'hidden'});
    await clickIslandRoute(page,'Фокус');
    await page.getByRole('heading',{name:/^Список покупок$/i}).filter({visible:true}).first().waitFor({state:'hidden'});
    // Reopen from a section with an accessible header action, restore the card,
    // then inspect the PWA guide without opening a native installation dialog.
    await clickIslandRoute(page,'Планы');
    await openSettings.click();
    await settingsDialog.getByRole('button',{name:/^Персонализация/}).filter({visible:true}).first().click();
    await settingsDialog.getByRole('group',{name:'Персонализация',exact:true}).getByRole('button',{name:'Фокус',exact:true}).click();
    assert.equal(await shoppingWidget.isChecked(),false,label+': widget preference not retained');
    await shoppingWidget.check();
    if(width<768)await settingsDialog.getByRole('button',{name:'Назад',exact:true}).click();
    await settingsDialog.getByRole('button',{name:/^Диагностика/}).filter({visible:true}).first().click();
    await settingsDialog.getByRole('heading',{name:'Подключение и данные'}).waitFor({state:'visible'});
    const installGuide=settingsDialog.getByRole('button',{name:'Как установить',exact:true});
    if(await installGuide.isVisible()){
      await installGuide.click();
      const guide=page.getByRole('dialog',{name:'Установка приложения',exact:true});
      await guide.waitFor({state:'visible'});
      assert.ok(await guide.getByText(/iPhone: в Safari/).isVisible());
      assert.ok(await guide.getByText(/Android: в Chrome/).isVisible());
      await guide.getByRole('button',{name:'Понятно',exact:true}).click();
      await guide.waitFor({state:'hidden'});
    }else{
      assert.ok(await settingsDialog.getByRole('button',{name:'Установить приложение',exact:true}).isVisible() ||
        await settingsDialog.getByText('Приложение открыто в отдельном окне.').isVisible());
    }
    await settingsDialog.getByRole('button',{name:'Закрыть настройки'}).filter({visible:true}).click();
    await settingsDialog.waitFor({state:'hidden'});
    await clickIslandRoute(page,'Фокус');
    await page.getByRole('heading',{name:/^Список покупок$/i}).filter({visible:true}).first().waitFor({state:'visible'});
    assert.deepEqual(errors,[],label+': settings runtime errors');

      },{recover:async()=>{await clickIslandRoute(page,'Планы');}});
      await phase('chart-and-theme',async()=>{
    // Verify actual dashboard surface and interaction geometry at every width.
    const chart=page.getByTestId(width<768?'overview-chart-mobile':'overview-chart-desktop');
    await chart.waitFor({state:'visible'});
    const periods=chart.getByRole('group',{name:/Период динамики расходов/});
    const day=periods.getByRole('button',{name:'День',exact:true});if(await day.getAttribute('aria-pressed')!=='true')await day.click();
    await waitForSolisEntry(page);
    const baseHeight=await chart.boundingBox();
    for(const name of ['Неделя','Месяц','День']){
      const tab=periods.getByRole('button',{name,exact:true});
      await tab.click();
      assert.equal(await tab.getAttribute('aria-pressed'),'true',label+': chart period');
      const size=await tab.boundingBox();
      assert.ok(meetsTouchTarget(size),label+': chart control too small');
    }
    await waitForSolisEntry(page);
    const endHeight=await chart.boundingBox();
    assert.equal(await day.getAttribute('aria-pressed'),'true',label+': chart did not return to same period');
    assert.ok(baseHeight&&endHeight&&Math.abs(baseHeight.height-endHeight.height)<=2&&Math.abs(baseHeight.width-endHeight.width)<=2,label+': chart layout jumps after settled return to same period');
    const style=await chart.evaluate(el=>{const s=getComputedStyle(el);return {radius:s.borderTopLeftRadius,bg:s.backgroundColor,border:s.borderTopWidth,shadow:s.boxShadow,blur:s.backdropFilter,overflow:el.scrollWidth-el.clientWidth};});
    assert.equal(style.radius,'24px',label+': actual SOLIS chart rounded reference surface');
    assert.notEqual(style.bg,'rgba(0, 0, 0, 0)',label+': actual SOLIS glass material');
    assert.equal(style.border,'1px',label+': actual SOLIS chart rim');
    assert.ok(style.blur.includes('blur(28px)'),label+': actual SOLIS chart backdrop blur');
    assert.equal(style.shadow,'none',label+': lower chart must not add decorative shadow');
    assert.ok(style.overflow<=2,label+': chart horizontal overflow');
    const surface=chart.locator('.recharts-wrapper[tabindex], .recharts-surface[tabindex]').filter({visible:true}).first();
    if(await surface.count()){
      await surface.click({position:{x:8,y:8}});
      const focus=await surface.evaluate(el=>({visible:el.matches(':focus-visible'),outline:getComputedStyle(el).outlineColor,style:getComputedStyle(el).outlineStyle,token:(()=>{const probe=document.createElement('span');probe.style.color='var(--terra-focus)';el.appendChild(probe);const value=getComputedStyle(probe).color;probe.remove();return value;})()}));
      assert.ok(focus.style==='none'||focus.outline===focus.token,label+': unexpected chart focus '+JSON.stringify(focus));
    }

    await page.emulateMedia({reducedMotion:'reduce'});
    const reduced=await page.evaluate(()=>{
      const el=document.createElement('div');el.className='terra-progress';document.body.appendChild(el);
      const duration=getComputedStyle(el).transitionDuration;el.remove();return duration;
    });
    assert.equal(reduced,'0s',label+': reduced-motion width transition');
    await page.emulateMedia({reducedMotion:'no-preference'});
    console.log('PASS',label,'dashboard chart surface, controls and reduced motion');
    if(width===390){
      await page.evaluate(()=>localStorage.setItem('theme','dark'));
      await page.addInitScript(()=>{window.__themeTransitions=[];const observe=()=>{if(!document.documentElement)return;new MutationObserver(()=>window.__themeTransitions.push(document.documentElement.classList.contains('dark'))).observe(document.documentElement,{attributes:true,attributeFilter:['class']});};if(document.documentElement)observe();else document.addEventListener('readystatechange',observe,{once:true});});
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
      await page.waitForTimeout(1200);
      assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('dark')&&!window.__themeTransitions.includes(false)),label+': persisted dark theme flashes light during startup');
    }
    console.log('PASS',label,'login visible, no horizontal overflow or page errors');

      },{recover:async()=>{await clickIslandRoute(page,'Фокус');}});

      // A populated geometry case must not depend on the default demo's historical dates.
      // Reuse the focused overview's current-month fixture in a separate isolated context.
      if(['phone-390','desktop-1440','desktop-1920'].includes(label)){
        let populatedPage;
        const populatedErrors=[];
        try{
          await qa.run(label+'/overview-populated',async()=>{
            populatedPage=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:width<1024,serviceWorkers:'block'});
            await isolate(populatedPage);
            populatedPage.on('pageerror',error=>populatedErrors.push(String(error)));
            await runFocusedOverview(populatedPage,label,width,'light');
            assert.deepEqual(populatedErrors,[],label+': populated overview page errors');
          },async()=>{
            if(!populatedPage||populatedPage.isClosed())return [];
            const path='artifacts/budget-browser/'+label+'-overview-populated-failure.png';
            await populatedPage.screenshot({path,animations:'disabled',timeout:5000});
            return [path];
          });
        }finally{if(populatedPage&&!populatedPage.isClosed())await qa.run(label+'/overview-populated-cleanup',()=>populatedPage.close());}
      }

      // Every settings section is independent of startup, chart or CRUD assertions.
      if(['phone-390','desktop-1440'].includes(label)){
        await qa.run(label+'/personal-display-only',async()=>{
          await newPage({installed:true,enter:true});
          const open=async()=>{await page.locator('[data-solis-header]').getByRole('button',{name:'Настройки',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Настройки',exact:true});await dialog.waitFor({state:'visible'});return dialog;};
          let dialog=await open();
          const nav=key=>dialog.locator('[data-settings-nav="'+key+'"]').filter({visible:true}).first();
          const back=async()=>{if(width<768)await dialog.getByRole('button',{name:'Назад',exact:true}).click();};
          await nav('appearance').click();
          const toggle=dialog.getByRole('switch',{name:'Показывать совместный бюджет',exact:true});
          if(await toggle.getAttribute('aria-checked')==='true')await toggle.click();
          assert.equal(await toggle.getAttribute('aria-checked'),'false');
          assert.equal(await dialog.locator('#settings-budget-default').count(),0);
          await back();
          assert.equal(await dialog.locator('[data-settings-nav="family"]').count(),0);
          await nav('goals').click();
          assert.equal(await dialog.getByText('Мои и общие цели',{exact:true}).count(),0);
          await dialog.getByRole('heading',{name:'Мои цели',exact:true}).waitFor({state:'visible'});
          await back();
          await nav('budget').click();
          assert.equal(await dialog.getByRole('group',{name:'Область финансовых настроек'}).count(),0);
          await back();
          await nav('data').click();
          assert.equal(await dialog.getByRole('button',{name:'Найти дубли',exact:true}).count(),0);
          assert.equal(await dialog.getByRole('button',{name:/^Удалить операции за период/}).count(),0);
          await dialog.getByRole('button',{name:/^Экспорт операций/}).waitFor({state:'visible'});
          const close=async()=>{await dialog.getByRole('button',{name:'Закрыть настройки'}).filter({visible:true}).click();await dialog.waitFor({state:'hidden'});};
          const assertPersonalOverview=async()=>{
            const overview=page.getByTestId('overview-scroll-container');
            await overview.waitFor({state:'visible'});
            assert.equal(await overview.getAttribute('data-finance-view'),'personal-only');
            assert.equal(await page.locator('[data-solis-header] [data-solis-lens-target]').count(),0);
            // The desktop summary shell also contains shared organizer widgets.
            // Check the actual financial zones, not their layout ancestor.
            const balance=overview.locator('[data-overview-summary-zone="balance"]').filter({visible:true});
            const period=overview.locator('.solis-period,.solis-mobile-period-pilot').filter({visible:true});
            await balance.waitFor({state:'visible'});
            await period.waitFor({state:'visible'});
            assert.equal(await balance.count(),1);
            assert.equal(await period.count(),1);
            const finance=overview.locator('.solis-hero,.solis-period,.solis-mobile-period-pilot,.solis-mobile-trend,[data-testid^="overview-chart-"]').filter({visible:true});
            const content=(await finance.allInnerTexts()).join(' ');
            await assertPersonalCashUnknown(page,label);
            assert.equal(await balance.getByRole('heading',{name:'Личный баланс',exact:true}).count(),1,'actual personal finance heading');
            assert.doesNotMatch(content,/семейн|сегодня\s*·\s*семья|семейного лимита/iu);
          };
          await close();
          await assertPersonalOverview();
          await clickIslandRoute(page,'Бюджет');
          const budget=page.locator('[data-tab-panel="budget"]');await budget.waitFor({state:'visible'});
          assert.doesNotMatch(await budget.innerText(),/семейн|траты семьи|все участники/iu);
          await clickIslandRoute(page,'Фокус');
          await assertPersonalOverview();
          await page.reload({waitUntil:'domcontentloaded'});
          const demo=page.getByRole('button',{name:/Локальный демо-режим/});
          await Promise.race([demo.waitFor({state:'visible',timeout:30000}),page.getByTestId('overview-scroll-container').waitFor({state:'visible',timeout:30000})]);
          if(await demo.isVisible())await demo.click();
          await assertPersonalOverview();
          // Geometry in the fully personal interface, not just the family
          // operations filter. Keep shared organizer widgets visible.
          const capturePersonalR3=async(theme)=>{
            await assertPersonalOverview();
            const overview=page.getByTestId('overview-scroll-container');
            const history=overview.getByTestId(width<768?'overview-history-mobile':'overview-history-desktop');
            const shopping=overview.getByTestId('overview-shopping-card').filter({visible:true});
            await history.waitFor({state:'visible'});
            await shopping.waitFor({state:'visible'});
            await page.evaluate(()=>document.fonts.ready);
            const rows=await history.locator('[data-overview-history-row]').count();
            const purchases=await shopping.locator('.terra-overview-shopping-row').count();
            await assertR3Activity(page,label+'-personal-'+theme,width,rows,purchases);
            await overview.evaluate(el=>{el.scrollTop=0;});
            const g=await overview.evaluate(el=>{
              const visible=e=>e&&e.getClientRects().length&&e.getBoundingClientRect().width>0;
              const period=[...el.querySelectorAll('.solis-period,.solis-mobile-period-pilot')].find(visible);
              const header=document.querySelector('[data-solis-header]'),head=header.querySelector('.solis-header-context');
              const title=period?.querySelector('h2,h3');
              const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,overflow:e.scrollWidth-e.clientWidth};};
              const children=[...head.querySelectorAll('button')].filter(visible).map(e=>({...rect(e),label:e.getAttribute('aria-label'),hit:e.contains(document.elementFromPoint(e.getBoundingClientRect().x+e.getBoundingClientRect().width/2,e.getBoundingClientRect().y+e.getBoundingClientRect().height/2))}));
              return {head:rect(head),title:rect(title),children,period:rect(period),rootOverflow:el.scrollWidth-el.clientWidth};
            });
            assert.equal(g.children.length,width<768?1:3,label+' actual personal month controls');
            assert.ok(g.children.filter(x=>/^Выбрать месяц/.test(x.label)).length===1&&g.children.every(x=>meetsTouchTarget(x)&&x.hit),label+' month controls missing/clipped');
            assert.ok(Math.max(g.head.overflow,g.period.overflow,g.rootOverflow)<=2,label+' personal summary overflow '+JSON.stringify(g));
            assert.ok(g.title.top>=g.period.top-1&&g.title.bottom<=g.period.bottom+1,label+' actual period heading outside card');
            for(const child of g.children)assert.ok(child.left>=g.head.left-2&&child.right<=g.head.right+2,label+' personal header outside rails');
            for(let i=0;i<g.children.length;i++)for(let j=i+1;j<g.children.length;j++){
              const a=g.children[i],b=g.children[j];
              assert.ok(Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1,label+' personal month header overlap');
            }
            await page.screenshot({path:'artifacts/budget-browser/'+label+'-personal-'+theme+'-summary.png',animations:'disabled'});
            console.log('PASS PERSONAL R3 '+label+' '+theme+' '+JSON.stringify(g));
          };
          for(const theme of ['light','dark']){
            dialog=await open();
            await nav('appearance').click();
            await dialog.getByRole('group',{name:'Тема приложения'}).getByRole('button',{name:theme==='light'?'Светлая':'Тёмная',exact:true}).click();
            await page.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme);
            await close();
            await capturePersonalR3(theme);
            await clickIslandRoute(page,'Бюджет');
            const budget=page.locator('[data-tab-panel="budget"]');
            const layout=budget.locator('[data-terra-layout="'+(width<768?'mobile':'desktop')+'"]').filter({visible:true});
            await layout.waitFor({state:'visible'});
            const history=layout.getByTestId(width<768?'budget-history-mobile':'budget-history-desktop');
            const calendar=layout.getByTestId(width<768?'budget-calendar-mobile':'budget-calendar-desktop');
            await history.waitFor({state:'visible'});await calendar.waitFor({state:'visible'});
            assert.equal(await layout.locator('.terra-budget-member-filter').count(),0);
            const search=history.getByRole('searchbox',{name:'Поиск по истории операций'});
            assert.doesNotMatch(await search.getAttribute('placeholder'),/участник/i);
            const toggle=history.getByRole('button',{name:/^Фильтры/});
            if(await toggle.getAttribute('aria-expanded')==='true')await toggle.click();
            await page.evaluate(()=>document.fonts.ready);
            await layout.evaluate(el=>{el.scrollTop=0;});
            const geometry=await layout.evaluate(el=>{
              const rect=n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height,overflow:n.scrollWidth-n.clientWidth};};
              const history=el.querySelector('[data-budget-block="budget_history"]'),calendar=el.querySelector('[data-budget-block="budget_calendar"]');
              const search=history.querySelector('[data-terra-search-field]'),filter=history.querySelector('.terra-history-filter-toggle');
              const h=rect(history),c=rect(calendar),s=rect(search),f=rect(filter);
              const summary=el.querySelector('[data-testid^="budget-metrics-"]');
              return {history:h,calendar:c,search:s,filter:f,summary:rect(summary),rootOverflow:el.scrollWidth-el.clientWidth,summaryZones:summary.querySelectorAll(':scope > [data-budget-daily-zone],:scope > [data-testid="budget-month-totals"]').length};
            });
            assert.ok(Math.max(geometry.history.overflow,geometry.calendar.overflow,geometry.rootOverflow,geometry.summary.overflow)<=2,label+' B1 personal overflow '+JSON.stringify(geometry));
            assert.ok(Math.abs(geometry.search.top-geometry.filter.top)<=2,label+' B1 search and filter alignment');
            assert.ok(geometry.search.right<=geometry.filter.left+1,label+' B1 search overlaps filter');
            if(width>=1440){
              assert.equal(geometry.summaryZones,2,label+' B1 summary zones');
              assert.ok(Math.abs(geometry.history.top-geometry.calendar.top)<=2,label+' B1 history/calendar alignment');
              assert.ok(geometry.history.right<=geometry.calendar.left,label+' B1 workspace overlap');
            }
            await page.screenshot({path:'artifacts/budget-browser/'+label+'-budget-b1-personal-'+theme+'.png',animations:'disabled'});
            await search.fill('QA-NONEXISTENT-B1');
            assert.equal(await history.locator('[data-history-row]').count(),0);
            await search.fill('');
            await toggle.click();
            assert.equal(await toggle.getAttribute('aria-expanded'),'true');
            await history.getByRole('combobox',{name:'Тип операций в истории'}).waitFor({state:'visible'});
            await toggle.click();
            await clickIslandRoute(page,'Фокус');
            await assertPersonalOverview();
            console.log('PASS BUDGET B1 PERSONAL '+label+' '+theme+' '+JSON.stringify(geometry));
          }
          dialog=await open();
          await nav('appearance').click();
          assert.equal(await dialog.getByRole('switch',{name:'Показывать совместный бюджет',exact:true}).getAttribute('aria-checked'),'false');
          await dialog.getByRole('switch',{name:'Показывать совместный бюджет',exact:true}).click();
          await dialog.locator('#settings-budget-default').waitFor({state:'visible'});
          await back();
          await nav('family').waitFor({state:'visible'});
          await close();
          assert.equal(await page.getByTestId('overview-scroll-container').getAttribute('data-finance-view'),'shared-available');
          await overviewOperationScope(page).waitFor({state:'visible'});
          await scopeButton(page,'family').click();
          await assertOperationScope(page,'family',label+' restored shared view');
        },failureShot('personal-display-only'));
      }
            // After a failure discard the entire demo context instead of using a half-open editor.
      for(const theme of ['light','dark']){
        let settingsDialog;
        const settingsNav=key=>settingsDialog.locator('[data-settings-nav="'+key+'"]').filter({visible:true}).first();
        const settingsBack=async()=>{if(width<768)await settingsDialog.getByRole('button',{name:'Назад',exact:true}).click();};
        const openMatrix=async()=>{
          await newPage({installed:true,enter:true});
          await page.locator('[data-solis-header]').getByRole('button',{name:'Настройки',exact:true}).click();
          settingsDialog=page.getByRole('dialog',{name:'Настройки',exact:true});
          await settingsDialog.waitFor({state:'visible'});
          await settingsNav('appearance').click();
          await settingsDialog.getByRole('group',{name:'Тема приложения'}).getByRole('button',{name:theme==='light'?'Светлая':'Тёмная',exact:true}).click();
          await page.waitForFunction(theme=>document.documentElement.classList.contains('dark')===(theme==='dark'),theme);
          await settingsBack();
        };
        let available=await qa.run(label+'/settings-'+theme+'-setup',openMatrix,failureShot('settings-'+theme+'-setup'));
        for(const key of allSettings){
          const name='settings-'+theme+'-'+key;
          if(!available){qa.block(label+'/'+name,'Settings context could not be initialized');continue;}
          const passed=await qa.run(label+'/'+name,async()=>{
        await settingsNav(key).click();
        const body=settingsDialog.locator('[data-settings-section="'+key+'"]').filter({visible:true});
        await body.waitFor({state:'visible'});
        const g=await body.evaluate(el=>{
          const rect=el.getBoundingClientRect();
          return {width:el.clientWidth,scroll:el.scrollWidth,offenders:[...el.querySelectorAll('*')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().right>rect.right+2).slice(0,8).map(n=>({tag:n.tagName,label:(n.getAttribute('aria-label')||n.textContent||'').trim().slice(0,100),right:n.getBoundingClientRect().right,bound:rect.right}))};
        });
        assert.ok(g.scroll<=g.width+2,label+' settings '+key+' '+theme+' horizontal overflow '+JSON.stringify(g));
        await assertSettingsControlText(body,label+' settings '+key+' '+theme);

        if(key==='categories'){
          assert.equal(await page.getByTestId('mobile-category-editor').count(),0,'Category editor must start closed');
          const expectedIcons={food:'shopping-basket',restaurants:'utensils',auto:'car',income:'landmark'};
          for(const [id,icon] of Object.entries(expectedIcons)){
            const glyph=body.locator('[data-category-glyph="'+id+'"]');
            await glyph.locator('svg.lucide-'+icon).waitFor({state:'visible',timeout:5000});
          }
          const edit=body.getByRole('button',{name:/^Редактировать категорию:/}).first();await edit.click();
          const editor=page.getByRole('dialog',{name:'Редактирование категории',exact:true});
          await editor.waitFor({state:'visible'});
          // A modal must block input, not paint over the entire parent workspace.
          const layer=await editor.evaluate(el=>{
            const overlay=el.closest('.terra-v62-editor-overlay');
            const parent=document.querySelector('[data-terra-settings="true"]');
            return {background:getComputedStyle(overlay).backgroundColor,parentVisible:!!parent?.getClientRects().length&&getComputedStyle(parent).visibility==='visible'&&Number(getComputedStyle(parent).opacity)>0,parentInert:!!parent?.closest('[inert]')};
          });
          assert.deepEqual(layer,{background:'rgba(0, 0, 0, 0)',parentVisible:true,parentInert:true},label+' settings modal layer');
          const name=editor.getByRole('textbox',{name:'Название категории',exact:true});
          await name.fill('QA несохранённое название');assert.equal(await name.inputValue(),'QA несохранённое название');
          await assertSettledCategoryEditor(editor,label);
          await assertSettingsControlText(editor,label+' category editor '+theme);
          await editor.locator('summary').filter({hasText:'Цвет и значок'}).click();
          const iconGroup=editor.getByRole('group',{name:'Значок категории'});
          const selectedIcon=iconGroup.locator('button[aria-pressed="true"]');
          assert.equal(await selectedIcon.count(),1,label+' existing category glyph must be selected');
          assert.ok(await selectedIcon.locator('svg').count(),label+' selected glyph must render');
          await editor.locator('summary').filter({hasText:'Цвет и значок'}).click();
          await page.screenshot({path:'artifacts/budget-browser/'+label+'-settings-'+theme+'-category-editor.png',animations:'disabled'});
          await page.keyboard.press('Escape');await editor.waitFor({state:'hidden'});
          assert.ok(await edit.evaluate(el=>document.activeElement===el),'Category editor focus not restored');
          await body.getByRole('button',{name:/^Правила \(/}).click();
          await assertSettingsControlText(body,label+' settings rules '+theme);
          const search=body.getByRole('textbox',{name:'Поиск правил',exact:true});await search.fill('QA_NO_RULE_98473201');
          await body.getByText('Правила не найдены',{exact:true}).waitFor({state:'visible'});
          await search.fill('');await page.screenshot({path:'artifacts/budget-browser/'+label+'-settings-'+theme+'-rules.png',animations:'disabled'});
          await body.getByRole('button',{name:/^Категории \(/}).click();
        }
        if(key==='integrations'){
          await body.getByRole('button',{name:/^Telegram/}).click();
          const telegram=page.getByRole('dialog',{name:'Telegram',exact:true});
          await telegram.getByTestId('telegram-config-status').waitFor({state:'visible'});
          await telegram.getByRole('button',{name:'Закрыть форму'}).click();await telegram.waitFor({state:'hidden'});
          await body.getByRole('button',{name:/^Google Gemini/}).click();
          const gemini=page.getByRole('dialog',{name:'Google Gemini',exact:true});
          await gemini.getByTestId('gemini-config-status').waitFor({state:'visible'});
          const keyInput=gemini.getByLabel('Ключ Google Gemini API',{exact:true});
          if(!await keyInput.inputValue())assert.ok(await gemini.getByRole('button',{name:'Проверить ключ ИИ',exact:true}).isDisabled());
          await gemini.getByRole('button',{name:'Закрыть форму'}).click();await gemini.waitFor({state:'hidden'});
        }
        if(key==='budget'||key==='goals'){
          const scopeTabs=body.getByRole('group',{name:'Область финансовых настроек'});
          if(await scopeTabs.count()){
            const personal=scopeTabs.getByRole('button',{name:'Личные',exact:true});
            const shared=scopeTabs.getByRole('button',{name:'Общие',exact:true});
            await personal.click();assert.equal(await personal.getAttribute('aria-pressed'),'true');
            await assertSettingsControlText(body,label+' settings '+key+' personal '+theme);
            await shared.click();assert.equal(await shared.getAttribute('aria-pressed'),'true');
            await assertSettingsControlText(body,label+' settings '+key+' shared '+theme);
          }
        }
        if(key==='diagnostics')await body.getByTestId('settings-sync-status').waitFor({state:'visible'});
        if(key==='budget'){
          assert.equal(await body.getByRole('group',{name:'Дни выплаты зарплаты'}).count(),0,'Salary editor starts closed');
          await body.getByRole('button',{name:'Изменить дни зарплаты',exact:true}).click();
          const days=body.getByRole('group',{name:'Дни выплаты зарплаты'}).getByRole('button');
          assert.equal(await days.count(),31);
          assert.ok(await days.evaluateAll((nodes,min)=>nodes.every(e=>{const r=e.getBoundingClientRect();return r.width>=min&&r.height>=min;}),TOUCH_TARGET_MEASURED_MIN_PX),label+' salary targets');
          await body.getByRole('button',{name:'Отмена',exact:true}).click();
        }
        if(key==='account'){
          await body.getByRole('button',{name:/^Логин \/ email/}).click();
          const login=page.getByRole('dialog',{name:'Логин / email',exact:true});await login.locator('#settings-account-login').waitFor({state:'visible'});
          await login.getByRole('button',{name:'Закрыть форму'}).click();await login.waitFor({state:'hidden'});
        }
        if(key==='data'){
          await body.getByRole('button',{name:/^Экспорт операций/}).click();
          const range=page.getByRole('dialog',{name:'Период экспорта',exact:true});await range.getByLabel('Начало периода').waitFor({state:'visible'});await range.getByLabel('Конец периода').waitFor({state:'visible'});
          await range.getByRole('button',{name:'Закрыть форму'}).click();await range.waitFor({state:'hidden'});
        }
        if(key==='family')await body.getByRole('button',{name:'Пригласить участника',exact:true}).waitFor({state:'visible'});
        await page.screenshot({path:'artifacts/budget-browser/'+label+'-settings-'+theme+'-'+key+'.png',animations:'disabled'});
        await settingsBack();

            assert.deepEqual(errors,[],label+' '+name+': page errors');
          },failureShot(name));
          if(!passed&&key!==allSettings.at(-1))available=await qa.run(label+'/recover-'+name,openMatrix,failureShot('recover-'+name));
        }
      }
    }finally{
      if(page&&!page.isClosed())await qa.run(label+'/cleanup',()=>page.close());
    }
  }
}catch(error){
  await qa.run('unexpected suite failure',()=>{throw error;});
}finally{
  try{await qa.run('browser cleanup',async()=>{await browser?.close();});}
  finally{child?.kill('SIGTERM');await qa.write('artifacts/budget-browser');}
}
qa.assertPassed();
