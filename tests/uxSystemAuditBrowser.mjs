import {clickIslandRoute,waitForSolisEntry} from './islandNavigation.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {TOUCH_TARGET_MEASURED_MIN_PX} from './touchTargetGeometry.mjs';
import {prepareFirstScreen,readFirstScreen,scrollEvidenceIssues} from './firstScreenEvidence.mjs';
import {measureChatDensity,chatDensityIssues} from './densityAcceptance.mjs';
import {measureOverviewDensity,overviewDensityIssues,measureDayDensity,dayDensityIssues} from './densityAcceptance.mjs';

const out='artifacts/ux-system';
const shown=loc=>loc.filter({visible:true}).first();
const allSections=[['overview','Фокус'],['budget','Бюджет'],['plans','Планы'],['shopping','Покупки'],['chat','Чат'],['services','Сервисы']];
const sizes=[[320,568],[360,800],[390,844],[430,932],[1440,900]];
export async function runUxSystemAudit({mobilePage,desktopPage,mobileSettingsRef,desktopSettingsRef,transactionsRef,selectedSections=[...allSections.map(([id])=>id),'settings']}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('Requires isolated emulators');
 const known=[...allSections.map(([id])=>id),'settings'];
 assert.ok(Array.isArray(selectedSections)&&selectedSections.length>0&&new Set(selectedSections).size===selectedSections.length&&selectedSections.every(id=>known.includes(id)),'invalid UX audit scope');
 const sections=allSections.filter(([id])=>selectedSections.includes(id));
 const includeDay=selectedSections.includes('budget'),includeSettings=selectedSections.includes('settings'),includePrivacy=selectedSections.some(id=>id==='overview'||id==='budget');
 await mkdir(out,{recursive:true});
 const ledger=async()=>JSON.stringify((await transactionsRef.get()).docs.map(d=>[d.id,d.data()]));
 const before=await ledger(), cases=[], findings=[], captureFailures=[];
 const sourceTransactions=new Map(JSON.parse(before));
 const add=(id,rule,severity,detail)=>findings.push({case:id,rule,severity,detail});
 const nav=async(page,id,name)=>{
  await clickIslandRoute(page,name);
  const panel=shown(page.locator('[data-tab-panel="'+id+'"]'));
  await panel.waitFor({state:'visible',timeout:15000});
  assert.equal(await page.locator('[data-warm-island]').getAttribute('data-current-route'),id,'navigation state');
  const ready={overview:()=>panel.getByRole('group',{name:/Период динамики расходов/}),budget:()=>page.getByTestId('warm-island-add'),plans:()=>panel.getByTestId('plans-scroll-container'),shopping:()=>panel.getByRole('button',{name:/Быстрые списки/}),chat:()=>page.viewportSize().width<768?panel.getByRole('button',{name:'К спискам чатов'}):panel.getByRole('heading',{name:'Семейные беседы',exact:true}),services:()=>panel.getByTestId('services-scroll-container')};
  await shown(ready[id]()).waitFor({state:'visible',timeout:15000});
  await waitForSolisEntry(page);
  return panel;
 };
 const screenshot=async(page,id)=>{
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:out+'/'+id+'.png',animations:'disabled',timeout:15000});
 };
 // Exercise real pointer transitions; media-query support alone is not a check.
 const settle=()=>new Promise(r=>setTimeout(r,220));
 const state=loc=>loc.evaluate(e=>{
  const s=getComputedStyle(e),r=e.getBoundingClientRect();
  return {x:r.x,y:r.y,w:r.width,h:r.height,bg:s.backgroundColor,color:s.color,border:s.borderColor,shadow:s.boxShadow,outline:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),focus:e.matches(':focus-visible')};
 });
 const stable=(a,b)=>['x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<=1);
 const palette=s=>[s.bg,s.color,s.border,s.shadow].join('|');
 async function inspectPointer(page,control,id,strict=false){
  await control.scrollIntoViewIfNeeded();
  await page.mouse.move(0,0);await settle();
  const idle=await state(control),fine=await page.evaluate(()=>matchMedia('(hover: hover) and (pointer: fine)').matches);
  await control.hover();await settle();
  const hovered=await state(control);
  if(!stable(idle,hovered))add(id,'VA-26',strict?'FAIL':'REVIEW',{reason:'hover shifts layout',idle,hovered});
  if(strict&&fine&&idle.bg===hovered.bg)add(id,'VA-26','FAIL',{reason:'row lacks pointer feedback',idle,hovered});
  if(strict&&!fine&&idle.bg!==hovered.bg)add(id,'VA-26','FAIL',{reason:'hover paints on coarse pointer',idle,hovered});
  if(fine)await screenshot(page,id+'-hover');
  let pressed=null,focused=null;
  if(strict&&fine){
   // Release inside the same modal, away from the row and all action buttons.
   // A release on the backdrop can synthesize a click on the backdrop's common ancestor.
   const heading=page.getByTestId('terra-day-detail').locator('#terra-day-detail-heading');
   await heading.waitFor({state:'visible'});
   const safe=await heading.boundingBox();
   assert.ok(safe,'missing noninteractive release target');
   await page.mouse.down();
   try{await settle();pressed=await state(control);await screenshot(page,id+'-pressed');}
   finally{await page.mouse.move(safe.x+safe.width/2,safe.y+safe.height/2);await page.mouse.up();}
   assert.equal(await page.getByTestId('terra-day-detail').isVisible(),true,'pointer cancellation unexpectedly closed day detail');
   assert.equal(await control.isVisible(),true,'pointer cancellation lost the transaction row');
   if(!stable(hovered,pressed)||pressed.bg===hovered.bg)add(id,'VA-26','FAIL',{reason:'pressed feedback missing or shifts row',hovered,pressed});
  }
  await page.mouse.move(0,0);await settle();
  const exit=await state(control);
  if(palette(idle)!==palette(exit)||!stable(idle,exit))add(id,'VA-26',strict?'FAIL':'REVIEW',{reason:'pointer exit does not restore appearance',idle,exit});
  if(strict&&fine){
   await page.keyboard.press('Tab');await control.focus();await settle();
   focused=await state(control);
   if(!focused.focus||focused.outline==='none'||focused.outlineWidth<1)add(id,'VA-26','FAIL',{reason:'keyboard focus not visible',focused});
   await screenshot(page,id+'-focus');
  }
  return {fine,idle,hovered,pressed,exit,focused};
 }
 async function transactionGeometry(rows,id,minInset=8){
  const values=await rows.evaluateAll(es=>es.map(e=>{
   const rect=x=>{const r=x.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
   const row=rect(e),icon=rect(e.querySelector('[data-terra-transaction-icon]')),title=rect(e.querySelector('[data-terra-transaction-title]')),meta=rect(e.querySelector('[data-terra-transaction-meta]')),amount=rect(e.querySelector('[data-terra-transaction-amount]'));
   return {id:e.getAttribute('data-terra-transaction-row'),row,icon,title,meta,amount,leftInset:icon.x-row.x,rightInset:row.right-amount.right,amountCenterDelta:Math.abs(amount.y+amount.h/2-(title.y+meta.bottom)/2),iconDelta:Math.abs(icon.y+icon.h/2-(title.y+meta.bottom)/2),overlap:title.right>amount.x+1||meta.right>amount.x+1,clipped:e.scrollWidth-e.clientWidth};
  }));
  if(!values.length)add(id,'VA-27','FAIL',{reason:'no populated transaction rows'});
  for(const v of values)if(v.leftInset<minInset-1||v.rightInset<minInset-1||v.amountCenterDelta>2||v.iconDelta>2||v.overlap||v.clipped>1)add(id,'VA-27','FAIL',v);
  return values;
 }
 async function measure(root,id,mobile,privacy=false){
  const m=await root.evaluate((el,{minimum,mobile,privacy})=>{
   const visible=e=>!!e?.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[inert],[hidden]');
   const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
   const name=e=>(e.getAttribute('aria-label')||e.getAttribute('title')||e.getAttribute('placeholder')||e.textContent?.trim()||[...(e.labels||[])].map(l=>l.textContent).join(' ')||'').replace(/\s+/g,' ').slice(0,100);
   const desc=e=>({tag:e.tagName.toLowerCase(),name:name(e),id:e.getAttribute('data-testid')||e.id||'',className:typeof e.className==='string'?e.className.slice(0,160):'',...rect(e)});
   const controlList=[...el.querySelectorAll('button,a[href],input,select,textarea,[role=button],[role=switch],[role=tab]')].filter(visible);
   const unnamed=controlList.filter(e=>!name(e)&&!e.getAttribute('aria-labelledby')).map(desc);
   // Native associated labels activate their control even outside the painted checkbox.
   // Do not count generic ancestors, disabled labels or labels with competing controls.
   const hitTargets=controlList.map(e=>{
    const own=rect(e);
    const label=e.matches('input[type="checkbox"],input[type="radio"]')?[...(e.labels||[])].find(l=>{
     const r=rect(l),s=getComputedStyle(l);
     return l.control===e&&visible(l)&&s.pointerEvents!=='none'&&r.w>=minimum&&r.h>=minimum&&
      ![...l.querySelectorAll('button,a[href],input,select,textarea,[role=button],[role=switch]')].some(other=>other!==e);
    }):undefined;
    return {element:e,own,effective:label?rect(label):own,source:label?'associated-label':'control'};
   });
   const undersized=hitTargets.filter(({element:e,effective:r})=>!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&(r.w<minimum||r.h<minimum)).map(({element:e,effective,source})=>({...desc(e),effective,source}));
   const labelTargets=hitTargets.filter(x=>x.source==='associated-label').map(({element:e,effective})=>({...desc(e),effective}));
   const scrolls=[...el.querySelectorAll('*')].filter(e=>{if(!visible(e)||e.clientHeight<1)return false;const s=getComputedStyle(e);return ['auto','scroll'].includes(s.overflowY)&&e.scrollHeight-e.clientHeight>2;});
   const nested=scrolls.filter(e=>scrolls.some(p=>p!==e&&p.contains(e))).map(e=>({...desc(e),scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,overscroll:getComputedStyle(e).overscrollBehaviorY,withinDialog:!!e.closest('[role=dialog]')}));
   const headers=[...el.querySelectorAll('[data-terra-mobile-header]')].filter(visible);
   const globalHeaders=el.matches('[data-tab-panel]')?[...document.querySelectorAll('[data-solis-header]')].filter(visible):[];
   const headerActions=[...globalHeaders,...headers].flatMap(h=>[...h.querySelectorAll('button')].filter(visible).map(e=>{const s=getComputedStyle(e);return {...desc(e),radius:s.borderTopLeftRadius,background:s.backgroundColor,color:s.color};}));
   const rails=[...el.querySelectorAll('[data-category-share-rail]')].filter(visible).map(e=>{
    const t=e.querySelector('[data-category-share-track]'),p=e.querySelector('[data-category-share]'),f=e.querySelector('[data-category-share-fill]');
    if(!t||!p||!f)return {missing:true};
    const a=rect(t),b=rect(p),fill=rect(f),limit=e.hasAttribute('data-category-limit-rail');
    return {name:p.textContent.trim(),limit,centerDelta:Math.abs(a.y+a.h/2-b.y-b.h/2),gap:b.x-a.right,trackWidth:a.w,fillWidth:fill.w,declaredPercent:parseFloat(f.style.width),shareWidth:b.w,clip:p.scrollWidth-p.clientWidth,overflow:e.scrollWidth-e.clientWidth,ariaValue:t.getAttribute('aria-valuenow')};
   });
   // Inventory actual visible first-screen content and semantic sections for visual review.
   const viewport={width:innerWidth,height:innerHeight};
   const firstScreen=e=>{
    const r=rect(e);if(r.w<=0||r.h<=0||r.y < -1||r.bottom>viewport.height+1||r.x < -1||r.right>viewport.width+1)return false;
    // Clip to scroll/overflow ancestors, not just the browser window.
    for(let p=e.parentElement;p;p=p.parentElement){
     const s=getComputedStyle(p),b=p.getBoundingClientRect(),x=b.left+p.clientLeft,y=b.top+p.clientTop;
     if(['auto','scroll','hidden','clip'].includes(s.overflowY)&&(r.y<y-1||r.bottom>y+p.clientHeight+1))return false;
     if(['auto','scroll','hidden','clip'].includes(s.overflowX)&&(r.x<x-1||r.right>x+p.clientWidth+1))return false;
    }
    const hit=document.elementFromPoint(r.x+r.w/2,r.y+r.h/2);
    return !!hit&&(hit===e||e.contains(hit));
   };
   const densityInventory={viewport,visibleControls:controlList.filter(firstScreen).length,visibleHeadings:[...el.querySelectorAll('h1,h2,h3,h4')].filter(e=>visible(e)&&firstScreen(e)).map(desc),sections:[...el.querySelectorAll('section,[data-terra-dialog-header],[data-terra-dialog-footer]')].filter(visible).map(desc)};
   return {densityInventory,mobile,privacy,hover:matchMedia('(hover: hover)').matches,coarse:matchMedia('(pointer: coarse)').matches,overflow:el.scrollWidth-el.clientWidth,controls:controlList.length,unnamed,undersized,labelTargets,nested,headerCount:headers.length,globalHeaderCount:globalHeaders.length,headerActions,rails};
  },{minimum:TOUCH_TARGET_MEASURED_MIN_PX,mobile,privacy});
  if(m.overflow>2)add(id,'VA-25','FAIL',{overflow:m.overflow});
  if(m.unnamed.length)add(id,'VA-22','REVIEW',{unnamed:m.unnamed});
  if(m.undersized.length)add(id,'VA-22','REVIEW',{undersized:m.undersized});
  if(mobile&&m.nested.some(x=>!x.withinDialog))add(id,'VA-19','REVIEW',{nested:m.nested.filter(x=>!x.withinDialog)});
  for(const a of m.rails){
   const bad=a.missing||a.centerDelta>1||a.gap<-.1||a.trackWidth<24||a.clip>1||a.overflow>2||!Number.isFinite(a.declaredPercent)||a.declaredPercent<0||a.declaredPercent>100||Math.abs(a.fillWidth-a.trackWidth*a.declaredPercent/100)>2||(a.limit&&Number(a.ariaValue)!==a.declaredPercent);
   if(bad)add(id,'VA-17/23','FAIL',a);
  }
  if(privacy&&m.rails.length)add(id,'VA-23','FAIL',{visiblePrivateRails:m.rails.length});
  return m;
 }
 async function runCase(page,id,fn){
  try{const result=await fn();cases.push({id,status:'MEASURED',...result});console.log('UX CASE '+id+' MEASURED');}
  catch(error){const detail=String(error?.message||error).slice(0,800);cases.push({id,status:'NOT_VERIFIED',detail});add(id,'coverage','NOT_VERIFIED',detail);console.error('UX CASE '+id+' NOT_VERIFIED '+detail);try{await screenshot(page,id+'-error');}catch(e){captureFailures.push({id,error:String(e)});}const dialogs=page.getByRole('dialog').filter({visible:true});if(await dialogs.count())await page.keyboard.press('Escape').catch(()=>{});}
 }
 try{
  for(const [width,height] of sizes){
   const mobile=width<768,page=mobile?mobilePage:desktopPage,settings=mobile?mobileSettingsRef:desktopSettingsRef;
   await page.setViewportSize({width,height});
   for(const theme of ['light','dark']){
    await settings.set({theme,privacyMode:false},{merge:true});
    await page.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme,{timeout:15000});
    const prefix=theme+'-'+width, headerGroups=new Map();
    for(const [section,name] of sections){
     const id=prefix+'-'+section;
     await runCase(page,id,async()=>{
      const panel=await nav(page,section,name);
      const initial=await prepareFirstScreen(panel,section);
      const measured=await measure(panel,id,mobile);
      let chatDensity=null;
      if(section==='chat'){
       chatDensity=await measureChatDensity(initial.owner);
       for(const reason of chatDensityIssues(chatDensity))add(id,'VA-28','FAIL',{reason,chatDensity});
      }
      let density=null;
      if(section==='overview'&&!mobile){
       await page.evaluate(()=>document.fonts.ready);
       density=await measureOverviewDensity(panel.getByTestId('overview-metrics-desktop'));
       for(const reason of overviewDensityIssues(density))add(id,'VA-28','FAIL',{reason,density});
      }
      if(measured.globalHeaderCount!==1)add(id,'VA-21','FAIL',{globalHeaderCount:measured.globalHeaderCount});
      if(mobile&&measured.headerCount!==({overview:0,budget:1,plans:1,shopping:1,chat:1,services:0}[section]))add(id,'VA-21','FAIL',{headerCount:measured.headerCount});
      if(section==='plans'&&mobile){
       const grid=panel.getByTestId('plans-month-grid').filter({visible:true});
       if(await grid.count()){
        const geometry=await grid.evaluate(el=>{
         const scroll=el.closest('[data-testid="plans-month-grid-scroll"]'),header=scroll?.querySelector('[data-testid="plans-weekday-heading"]');
         const dates=[...el.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {w:r.width,h:r.height,x:r.x};});
         const headings=[...(header?.children||[])].map(h=>h.getBoundingClientRect().x);
         return {count:dates.length,minW:Math.min(...dates.map(d=>d.w)),minH:Math.min(...dates.map(d=>d.h)),headingCount:headings.length,aligned:headings.length===7&&headings.every((x,i)=>Math.abs(x-dates[i]?.x)<=1),scrollOwner:Boolean(scroll),scrollWidth:scroll?.scrollWidth,clientWidth:scroll?.clientWidth};
        });
        if(!geometry.scrollOwner||geometry.count<28||geometry.minW<TOUCH_TARGET_MEASURED_MIN_PX||geometry.minH<TOUCH_TARGET_MEASURED_MIN_PX||!geometry.aligned)add(id,'VA-22','FAIL',{calendarGeometry:geometry});
       }else add(id,'VA-22','NOT_VERIFIED',{missingMonthGrid:true});
      }
      for(const action of measured.headerActions){
       if(!action.name)continue;
       if(action.w<TOUCH_TARGET_MEASURED_MIN_PX||action.h<TOUCH_TARGET_MEASURED_MIN_PX)add(id,'VA-21/22','FAIL',{headerAction:action});
       const prior=headerGroups.get(action.name);
       if(prior&&(Math.abs(prior.w-action.w)>1||Math.abs(prior.h-action.h)>1))add(id,'VA-21','REVIEW',{action:action.name,first:prior,current:action});
       else if(!prior)headerGroups.set(action.name,{section,...action});
      }
      await screenshot(page,id);
      const firstScreen=await readFirstScreen(initial.owner,initial.position);
      for(const reason of scrollEvidenceIssues(firstScreen))add(id,'VA-29','FAIL',{reason,firstScreen});
      let pointer=null;
      if(!mobile){
       const sample=shown(panel.locator('button:not(:disabled):not([aria-disabled="true"])'));
       if(await sample.count())pointer=await inspectPointer(page,sample,id+'-control');
       else add(id,'VA-26','REVIEW',{reason:'no enabled button sample'});
      }
      if(['overview','budget'].includes(section)){
       const card=section==='overview'?shown(panel.getByTestId('overview-categories-'+(mobile?'mobile':'desktop'))):shown(panel.getByTestId('budget-category-rows'));
       await card.waitFor({state:'visible',timeout:10000});
       await card.scrollIntoViewIfNeeded();
       await screenshot(page,id+'-categories');
       const cat=await measure(card,id+'-categories',mobile);
       if(!cat.rails.length)add(id,'VA-17','FAIL',{missingCategoryRails:true});
       if(section==='budget'){
        const limits=shown(panel.getByTestId('budget-planning'));
        await limits.scrollIntoViewIfNeeded();
        await screenshot(page,id+'-limits');
        const limitResult=await measure(limits,id+'-limits',mobile);
        if(!limitResult.rails.some(x=>x.limit))add(id,'VA-17','NOT_VERIFIED',{missingFixtureLimits:true});
       }
       const all=shown(panel.getByRole('button',{name:'Все категории расходов',exact:true}));
       await all.click();
       const dialog=page.getByTestId(section==='overview'?'overview-all-categories':'budget-all-categories');
       await dialog.waitFor({state:'visible'});
       await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
       const dialogResult=await measure(dialog,id+'-all-categories',mobile);
       if(!dialogResult.rails.length)add(id,'VA-17','FAIL',{missingFullListRails:true});
       await screenshot(page,id+'-all-categories');
       await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden',timeout:5000});
      }
      return {measurements:measured,pointer,density,chatDensity,firstScreen};
     });
    }
    if(includeDay)await runCase(page,prefix+'-day-detail',async()=>{
     const panel=await nav(page,'budget','Бюджет');
     const day=shown(panel.locator('[data-budget-date-button][data-budget-date-count]:not([data-budget-date-count="0"])'));
     await day.waitFor({state:'visible',timeout:10000});
     await day.click();
     const open=shown(panel.getByRole('button',{name:mobile?'Операции за выбранный день':'Операции за день',exact:true}));
     await open.click();
     const dialog=page.getByTestId('terra-day-detail');
     await dialog.waitFor({state:'visible'});
     const rows=dialog.locator('[data-terra-transaction-row]');
     await rows.first().waitFor({state:'visible'});
     await page.evaluate(()=>document.fonts.ready);await settle();
     const measured=await measure(dialog,prefix+'-day-detail',mobile);
     const geometry=await transactionGeometry(rows,prefix+'-day-detail',12);
     const metrics=await dialog.locator('.terra-day-metrics').evaluate(e=>{
      const labels=[...e.querySelectorAll('dt')].slice(0,3).map(x=>x.getBoundingClientRect()),values=[...e.querySelectorAll('dd')].slice(0,3).map(x=>x.getBoundingClientRect());
      return {overflow:e.scrollWidth-e.clientWidth,labels:labels.map(x=>({x:x.x,y:x.y})),values:values.map(x=>({x:x.x,y:x.y}))};
     });
     if(metrics.overflow>1||metrics.labels.length!==3||metrics.values.length!==3||metrics.labels.some((x,i)=>Math.abs(x.x-metrics.values[i].x)>1)||(!mobile&&Math.max(...metrics.values.map(x=>x.y))-Math.min(...metrics.values.map(x=>x.y))>1))add(prefix+'-day-detail','VA-27','FAIL',{metrics});
     const density=await measureDayDensity(dialog,mobile);
     for(const reason of dayDensityIssues(density))add(prefix+'-day-detail','VA-28','FAIL',{reason,density});
     await screenshot(page,prefix+'-day-detail');
     const pointer=await inspectPointer(page,rows.first(),prefix+'-day-detail-row',true);
     // Confirm an actual bank original from the same ledger can still be read,
     // through the existing edit action, without changing financial data.
     let bankOriginalVerified=false;
     if(width===390||width===1440){
      const ids=await rows.evaluateAll(es=>es.map(e=>e.getAttribute('data-terra-transaction-row')));
      const bankId=ids.find(id=>{const tx=sourceTransactions.get(id);return tx?.rawNote&&(tx.payee||tx.note)&&tx.rawNote!==(tx.payee||tx.note);});
      assert.ok(bankId,'bank original fixture missing');
      const bankText=sourceTransactions.get(bankId).rawNote;
      const target=dialog.locator('[data-terra-transaction-row='+JSON.stringify(bankId)+']');
      assert.ok(await target.count()===1,'bank fixture row missing');
      assert.ok((await target.innerText()).includes(bankText)===false,'raw bank original redundantly displayed in list');
      await target.click();
      const editor=page.getByRole('dialog',{name:'Редактирование операции',exact:true});
      await editor.waitFor({state:'visible'});
      const original=editor.getByTestId('transaction-bank-original');
      await original.waitFor({state:'attached'});
      assert.equal(await original.textContent(),bankText,'bank original changed or lost');
      bankOriginalVerified=true;
      await editor.getByRole('button',{name:'Закрыть модальное окно',exact:true}).click();
      await editor.waitFor({state:'hidden'});
     }
     if(await dialog.isVisible())await page.keyboard.press('Escape');
     await dialog.waitFor({state:'hidden',timeout:5000});
     return {measurements:measured,geometry,metrics,pointer,density,bankOriginalVerified};
    });
    if(includeSettings)await runCase(page,prefix+'-settings',async()=>{
     await nav(page,'overview','Фокус');
     await shown(page.locator('[data-solis-header]').getByRole('button',{name:'Настройки',exact:true})).click();
     const dialog=page.getByRole('dialog',{name:'Настройки',exact:true});
     await dialog.waitFor({state:'visible'});
     const measured=await measure(dialog,prefix+'-settings',mobile);
     await screenshot(page,prefix+'-settings');
     const pointer=!mobile?await inspectPointer(page,shown(dialog.locator('button:not(:disabled)')),prefix+'-settings-control'):null;
     await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden',timeout:5000});
     return {measurements:measured,pointer};
    });
    if(includePrivacy&&(width===320||width===390||width===1440)){
     await runCase(page,prefix+'-privacy',async()=>{
      await settings.set({privacyMode:true},{merge:true});
      const overview=await nav(page,'overview','Фокус');
      await shown(page.locator('[data-solis-header]').getByRole('button',{name:'Показать суммы',exact:true})).waitFor({state:'visible',timeout:15000});
      const a=await measure(overview,prefix+'-private-overview',mobile,true);
      const budget=await nav(page,'budget','Бюджет');
      const b=await measure(budget,prefix+'-private-budget',mobile,true);
      const card=shown(budget.getByTestId('budget-category-rows'));await card.scrollIntoViewIfNeeded();
      await screenshot(page,prefix+'-private-budget');
      await settings.set({privacyMode:false},{merge:true});
      await nav(page,'overview','Фокус');
      await shown(page.getByRole('button',{name:'Скрыть суммы',exact:true})).waitFor({state:'visible',timeout:15000});
      return {measurements:{overview:a,budget:b}};
     });
     await settings.set({privacyMode:false},{merge:true});
    }
   }
  }
 }finally{
  await mobileSettingsRef.set({theme:'light',privacyMode:false},{merge:true});
  await desktopSettingsRef.set({theme:'light',privacyMode:false},{merge:true});
  const ledgerUnchanged=(await ledger())===before;
  const report={schema:1,checkout:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),fixture:'populated-emulator',ledgerUnchanged,selectedSections,expectedCases:sizes.length*2*(sections.length+Number(includeDay)+Number(includeSettings))+(includePrivacy?6:0),cases,findings,captureFailures,notRun:['full modal/state inventory beyond explicit day detail','exhaustive control hover/pressed/disabled/selected permutations','physical device gestures, touch tap and keyboard','200% zoom and landscape','actual contrast for all states','scroll transfer and selection continuity outside prior targeted regression tests','subjective density, terminology and visual review outside explicit VA-28 geometry checks; first-screen inventory is not automatic visual acceptance']};
  await writeFile(out+'/browser-report.json',JSON.stringify(report,null,2));
  console.log('UX AUDIT SUMMARY '+JSON.stringify({expected:report.expectedCases,measured:cases.filter(c=>c.status==='MEASURED').length,notVerified:cases.filter(c=>c.status==='NOT_VERIFIED').length,fail:findings.filter(f=>f.severity==='FAIL').length,review:findings.filter(f=>f.severity==='REVIEW').length,ledgerUnchanged}));
  assert.equal(ledgerUnchanged,true,'UX audit changed transaction records');
  assert.equal(cases.length,report.expectedCases,'UX audit incomplete');
  assert.ok(cases.every(c=>c.status==='MEASURED'),'UX audit contains unverified cases');
  assert.ok(!findings.some(f=>['VA-26','VA-27'].includes(f.rule)&&f.severity==='FAIL'),'Pointer or transaction geometry acceptance failed');
  assert.ok(!findings.some(f=>f.rule==='VA-28'&&f.severity==='FAIL'),'Information density acceptance failed');
  assert.ok(!findings.some(f=>f.rule==='VA-29'&&f.severity==='FAIL'),'First-screen evidence invalid');
 }
}
