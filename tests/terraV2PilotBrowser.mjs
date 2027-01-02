import {assertDailyGuidePresentation} from './dailyGuideAcceptance.mjs';
import {clickIslandRoute,waitForSolisEntry} from './islandNavigation.mjs';
import {createQaCollector} from './qaCaseCollector.mjs';
import {NAVIGATION_SECTIONS,expectedModalPointerSamples} from '../scripts/navigationImpact.mjs';
import {meetsTouchTarget} from './touchTargetGeometry.mjs';
import {assertOverviewDensity,measureChatDensity,chatDensityIssues,assertDailyPairGeometry,assertMonthlyTileGeometry} from './densityAcceptance.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {geometryCases,runVisualCases,assertVisualCasesComplete} from './visualCaseRunner.mjs';

// This function runs only against the existing populated, isolated emulator.
const out='artifacts/terra-v2-pilot';
const visible=locator=>locator.filter({visible:true}).first();
const button=(root,name,exact=true)=>visible(root.getByRole('button',{name,exact}));
async function targetSize(locator,label){
 // Dialog spring may still be entering; measure the actual settled interactive target.
 let rect=await locator.boundingBox();
 for(let frame=0;frame<40&&!meetsTouchTarget(rect);frame++){await new Promise(r=>setTimeout(r,25));rect=await locator.boundingBox();}
 assert.ok(meetsTouchTarget(rect),label+' too small after bounded entrance settling '+JSON.stringify(rect));
}
// SOLIS intentionally retains the full-height right drawer during a nested
// selector. Its actual content must remain as compact as the former dialog,
// with every real option and back action physically reachable.
async function compactDrawerSelector(dialog,label,contentMax,buttonCount){
 await dialog.getByRole('button',{name:'Назад',exact:true}).waitFor({state:'visible'});
 const controls=await dialog.getByRole('button').filter({visible:true}).all();
 assert.equal(controls.length,buttonCount,label+' real selector option count');
 for(const c of controls)await targetSize(c,label+' real selector control');
 const g=await dialog.evaluate(root=>{
  const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
  const bounds=rect(root),heading=root.querySelector('h2'),buttons=[...root.querySelectorAll('button')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
  return {drawer:root.getAttribute('data-solis-drawer'),bounds,viewport:[innerWidth,innerHeight],heading:heading?rect(heading):null,buttons:buttons.map(e=>{const r=rect(e);return{label:e.getAttribute('aria-label')||e.textContent.trim(),rect:r,hit:[[.5,.5],[.2,.2],[.8,.2],[.2,.8],[.8,.8]].every(([x,y])=>e.contains(document.elementFromPoint(r.x+x*r.w,r.y+y*r.h)))};})};
 });
 assert.ok(g.drawer==='true'&&Math.abs(g.bounds.w-448)<=1&&Math.abs(g.bounds.right-g.viewport[0])<=1&&Math.abs(g.bounds.y)<=1&&Math.abs(g.bounds.h-g.viewport[1])<=1,label+' expected actual SOLIS right drawer '+JSON.stringify(g));
 assert.ok(g.heading&&g.buttons.length===buttonCount&&Math.max(g.heading.bottom,...g.buttons.map(b=>b.rect.bottom))-g.bounds.y<=contentMax,label+' oversized nested selector content '+JSON.stringify(g));
 assert.ok(g.buttons.every(b=>b.rect.w>=43.999&&b.rect.h>=43.999&&b.rect.x>=g.bounds.x-1&&b.rect.right<=g.bounds.right+1&&b.rect.y>=g.bounds.y-1&&b.rect.bottom<=g.bounds.bottom+1&&b.hit),label+' inaccessible nested selector '+JSON.stringify(g));
 console.log('SOLIS COMPACT SELECTOR '+JSON.stringify({label,...g}));
}

// Capture extra narrow sizes in the same open draft, not another full navigation matrix.
async function captureNarrowStates(page,mobile,theme,inspect){
 if(!mobile)return;
 const original=page.viewportSize();
 assert.ok(original);
 try{
  for(const [width,height] of [[320,568],[360,800],[430,932]]){
   await page.setViewportSize({width,height});
   await inspect(theme+'-'+width);
  }
 }finally{await page.setViewportSize(original);}
}
async function capture(page,name){
 await page.evaluate(async()=>{await document.fonts.ready;});
 // Playwright's animations:disabled completes CSS/Web Animations, not every
 // requestAnimationFrame-driven Motion transition. Capture the settled picker.
 try{await page.waitForFunction(()=>[...document.querySelectorAll('[data-terra-picker-panel],[data-terra-settle-panel]')].filter(el=>el.getClientRects().length&&!el.closest('[inert]')).every(el=>{
  const style=getComputedStyle(el),backdrop=getComputedStyle(el.parentElement);
  const m=new DOMMatrixReadOnly(style.transform==='none'?undefined:style.transform);
  return Number(style.opacity)>=.999&&Number(backdrop.opacity)>=.999&&Math.abs(m.m41)<.05&&Math.abs(m.m42)<.05&&Math.abs(m.a-1)<.001&&Math.abs(m.d-1)<.001;
 }),null,{timeout:4000});}catch(error){
  console.error('TERRA CAPTURE DIAGNOSTIC '+name+' '+JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('[data-terra-picker-panel],[data-terra-settle-panel]')].filter(el=>el.getClientRects().length&&!el.closest('[inert]')).map(el=>({testid:el.getAttribute('data-testid'),picker:el.getAttribute('data-terra-picker-panel'),opacity:getComputedStyle(el).opacity,transform:getComputedStyle(el).transform,parentOpacity:getComputedStyle(el.parentElement).opacity})))));
  await page.screenshot({path:out+'/'+name+'-unsettled.png',animations:'allow'}).catch(()=>{});
  throw error;
 }
 await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
}
// VA-26: exercise actual pointer states inside existing modal journeys.
// Never click a sampled action: the surrounding scenario owns all mutations.
async function modalPointerSample(page,control,id,results){
 await control.waitFor({state:'visible'});
 await control.scrollIntoViewIfNeeded();
 const fine=await page.evaluate(()=>matchMedia('(hover: hover) and (pointer: fine)').matches);
 assert.ok(fine,id+' desktop hover requires fine pointer');
 // In a loaded native browser the transition may still be pending even
 // after 220ms wall time. Wait for actual finite effects and stable geometry
 // and computed appearance on the requested pointer state instead.
 const settle=hovered=>control.evaluate((e,hovered)=>new Promise((resolve,reject)=>{
  let previous='',stable=0,frames=0;const start=performance.now();
  const tick=()=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e),next=JSON.stringify([r.x,r.y,r.width,r.height,s.backgroundColor,s.color,s.borderColor,s.borderRadius,s.boxShadow,s.outlineStyle,s.outlineWidth,s.padding]);
   const running=e.getAnimations().some(a=>(a.playState==='running'||a.pending)&&Number.isFinite(a.effect?.getComputedTiming().endTime));frames++;stable=next===previous&&!running&&e.matches(':hover')===hovered?stable+1:0;previous=next;
   if(frames>=3&&stable>=2)return resolve();if(performance.now()-start>2000)return reject(Error('Actual pointer state did not settle: '+JSON.stringify({hovered,running,next})));requestAnimationFrame(tick);
  };requestAnimationFrame(tick);
 }),hovered);
 const state=()=>control.evaluate(e=>{
  const r=e.getBoundingClientRect(),s=getComputedStyle(e);
  return {x:r.x,y:r.y,w:r.width,h:r.height,background:s.backgroundColor,color:s.color,border:s.borderColor,radius:s.borderRadius,shadow:s.boxShadow,outline:s.outlineStyle,outlineWidth:s.outlineWidth,padding:s.padding,disabled:e.matches(':disabled')||e.getAttribute('aria-disabled')==='true',selected:e.getAttribute('aria-pressed')??e.getAttribute('aria-selected'),busy:e.getAttribute('aria-busy'),hovered:e.matches(':hover')};
 });
 const appearance=s=>[s.background,s.color,s.border,s.radius,s.shadow,s.outline,s.outlineWidth,s.padding].join('|');
 const stable=(a,b)=>['x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<=1)&&a.padding===b.padding&&a.radius===b.radius;
 await page.mouse.move(0,0);await settle(false);
 const idle=await state();
 await capture(page,'pointer-'+id+'-idle');
 await control.hover();await settle(true);
 const hovered=await state();
 await capture(page,'pointer-'+id+'-hover');
 await page.mouse.move(0,0);await settle(false);
 const exit=await state();
 const problems=[];
 if(!stable(idle,hovered)||!stable(idle,exit))problems.push('geometry changed');
 if(appearance(idle)!==appearance(exit))problems.push('appearance not restored');
 if(idle.disabled!==hovered.disabled||idle.selected!==hovered.selected||idle.busy!==hovered.busy)problems.push('semantic state changed on hover');
 if(idle.hovered||!hovered.hovered||exit.hovered)problems.push('pointer transition not observed');
 if(idle.disabled&&appearance(idle)!==appearance(hovered))problems.push('disabled appearance changes on hover');
 if(/^(transaction-close|reserve-close)-/.test(id)&&appearance(idle)===appearance(hovered))problems.push('enabled close hover feedback missing');
 const entry={id,status:problems.length?'FAIL':'MEASURED',idle,hovered,exit,problems};
 results.push(entry);
 console.log('TERRA MODAL POINTER '+JSON.stringify(entry));
 assert.equal(problems.length,0,id+' pointer invariant '+JSON.stringify(entry));
}

async function noOverflow(locator,label){
 const bounds=await locator.evaluate(el=>({scrollWidth:el.scrollWidth,clientWidth:el.clientWidth}));
 assert.ok(bounds.scrollWidth<=bounds.clientWidth+2,label+' horizontal overflow '+JSON.stringify(bounds));
}
async function dialogPartsGeometry(dialog,label,withFooter=false){
 const result=await dialog.evaluate((root,withFooter)=>{
  const header=root.querySelector('[data-terra-dialog-header]'),body=root.querySelector('[data-terra-dialog-body]'),footer=root.querySelector('[data-terra-dialog-footer]');
  if(!header||!body||Boolean(footer)!==withFooter)return {missing:true};
  const h=header.getBoundingClientRect(),b=body.getBoundingClientRect(),f=footer?.getBoundingClientRect(),r=root.getBoundingClientRect();
  const prior=body.scrollTop,max=Math.max(0,body.scrollHeight-body.clientHeight);
  body.scrollTop=max;const reachable=body.scrollTop;body.scrollTop=prior;
  return {bodyHeight:b.height,headerHeight:h.height,headerOverlap:h.bottom-b.top,footerOverlap:f?b.bottom-f.top:0,
   footerHeight:f?.height??0,footerInside:f?f.top>=r.top-1&&f.bottom<=r.bottom+1:true,
   horizontalOverflow:body.scrollWidth-body.clientWidth,scrollMax:max,scrollReached:reachable,overflowY:getComputedStyle(body).overflowY};
 },withFooter);
 assert.ok(!result.missing&&result.headerHeight>0&&result.bodyHeight>0&&result.headerOverlap<=1&&result.footerOverlap<=1&&result.horizontalOverflow<=2&&['auto','scroll'].includes(result.overflowY)&&result.scrollReached>=result.scrollMax-1&&(!withFooter||(result.footerHeight>0&&result.footerInside)),label+' shared dialog geometry '+JSON.stringify(result));
}
async function categoryShareGeometry(rows,label,limit=false){
 const boxes=await rows.evaluateAll((els,limit)=>els.map(row=>{
  const track=row.querySelector(limit?'[data-testid="category-limit-progress"]':'[data-category-share-track]'),share=row.querySelector(limit?'[data-category-limit-percent]':'[data-category-share]');
  if(!track||!share)return null;
  const a=track.getBoundingClientRect(),b=share.getBoundingClientRect(),r=row.getBoundingClientRect();
  return {delta:Math.abs((a.top+a.bottom-b.top-b.bottom)/2),gap:b.left-a.right,trackWidth:a.width,shareWidth:b.width,overflow:row.scrollWidth-row.clientWidth,right:r.right-b.right,clipped:share.scrollWidth-share.clientWidth,percent:share.textContent};
 }),limit);
 assert.ok(boxes.length>0,label+' category rows absent');
 for(const box of boxes){
  assert.ok(box&&box.delta<=1&&box.gap>=0&&box.trackWidth>=24&&box.shareWidth>0&&box.overflow<=2&&box.clipped<=1&&box.right>=-1,label+' category bar and percentage must share one line '+JSON.stringify(box));
  assert.match(box.percent.replace(/\s/g,''),limit?/^\d+(?:,\d{1,2})?%$/:/^(?:<1|>99|\d+(?:,\d)?)%$/);
 }
}
async function axisFits(locator,label){
 if(await locator.locator('[data-warm-wave]').count()){
  const wave=await locator.evaluate(plot=>{
   const r=plot.getBoundingClientRect(),boxes=[...plot.querySelectorAll('[data-warm-wave-day],.warm-wave-ticks span')].map(e=>e.getBoundingClientRect());
   return {count:plot.querySelectorAll('[data-warm-wave-day]').length,overflow:plot.scrollWidth-plot.clientWidth,clipped:boxes.filter(b=>b.left<r.left-1||b.right>r.right+1||b.top<r.top-1||b.bottom>r.bottom+1).length};
  });
  assert.ok(wave.count>=28&&wave.count<=31&&wave.overflow<=2&&wave.clipped===0,label+' all daily wave dates must fit '+JSON.stringify(wave));return;
 }
 try{await locator.locator('[data-terra-money-tick]').first().waitFor({state:'visible',timeout:10000});}
 catch(error){console.error('TERRA axis diagnostic '+label+' '+JSON.stringify(await locator.evaluate(el=>({text:el.textContent?.slice(0,200),svg:[...el.querySelectorAll('svg')].map(svg=>({class:svg.getAttribute('class'),text:svg.textContent?.slice(0,200)})),rect:el.getBoundingClientRect().toJSON()}))));throw error;}
 const bounds=await locator.evaluate(plot=>{
  const svg=plot.querySelector('[data-terra-money-tick]').ownerSVGElement;
  const box=svg.getBoundingClientRect();
  const ticks=Array.from(svg.querySelectorAll('[data-terra-money-tick]'));
  return {count:ticks.length,clipped:ticks.map(tick=>({text:tick.textContent,rect:tick.getBoundingClientRect().toJSON()})).filter(tick=>tick.rect.left<box.left-.5||tick.rect.right>box.right+.5||tick.rect.top<box.top-.5||tick.rect.bottom>box.bottom+.5)};
 });
 assert.ok(bounds.count>=2,label+' missing Y-axis ticks');
 assert.deepEqual(bounds.clipped,[],label+' clipped Y-axis labels');
}


// Verify computed grid tracks and actual page/card rails, not just class names.
async function assertTerraLayoutGeometry(overview,label,width){
 const layout=overview.locator('[data-terra-layout="'+(width<768?'mobile':'desktop')+'"]').filter({visible:true}).first();
 await layout.waitFor({state:'visible'});await waitForSolisEntry(overview.page());
 const g=await layout.evaluate(root=>{
  const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  const visible=e=>e&&e.getClientRects().length>0;
  const surfaces=[...root.querySelectorAll('.terra-layout-surface,.solis-hero,.solis-period,.solis-mobile-trend')].filter(visible).map(e=>{const c=getComputedStyle(e),head=e.querySelector('[data-overview-section-head]');return {id:e.dataset.testid||e.className,material:e.matches('.solis-hero,.solis-period,.solis-mobile-trend,.terra-overview-list-card,.terra-overview-chart-card'),hero:e.matches('.solis-hero'),rect:rect(e),padding:[c.paddingTop,c.paddingRight,c.paddingBottom,c.paddingLeft].map(parseFloat),head:visible(head)?rect(head):null,overflow:e.scrollWidth-e.clientWidth};});
  const lead=root.querySelector('.solis-lead-grid'),stream=root.querySelector('[data-terra-grid=mobile]');
  return {surfaces,lead:lead?rect(lead):null,stream:stream?{rect:rect(stream),children:[...stream.children].filter(visible).map(rect)}:null,containerWidth:root.clientWidth};
 });
 assert.ok(g.surfaces.length>=5,label+' actual SOLIS surfaces missing');
 for(const card of g.surfaces){
  assert.ok(card.rect.width>0&&card.rect.height>0&&card.overflow<=2,label+' surface clipped '+JSON.stringify(card));
  assert.ok(card.padding.every(p=>Number.isFinite(p)&&p>=0&&p<=32),label+' unreasonable card padding '+JSON.stringify(card));
  if(card.material){if(width<=320&&card.hero)assert.ok(card.padding.every((n,i)=>Math.abs(n-[10,8,10,8][i])<=1)&&Math.abs(card.padding[1]-card.padding[3])<=1,label+' authored narrow hero inset '+JSON.stringify(card));else assert.ok(card.padding[1]>=13&&card.padding[3]>=13&&Math.abs(card.padding[1]-card.padding[3])<=1,label+' actual reference card inset/alignment '+JSON.stringify(card));}
  if(card.head)assert.ok(card.head.left>=card.rect.left-1&&card.head.right<=card.rect.right+1&&card.head.top>=card.rect.top-1&&card.head.bottom<=card.rect.bottom+1,label+' card heading not on content rails '+card.id);
 }
 if(width<768){assert.ok(g.stream&&g.stream.children.length>=5,label+' mobile stream');for(let i=1;i<g.stream.children.length;i++){const a=g.stream.children[i-1],b=g.stream.children[i];assert.ok(b.top>=a.bottom-1,label+' overlapping mobile sections');}}
 else assert.ok(g.lead&&g.lead.width>0,label+' actual SOLIS lead');
 const summary=overview.getByTestId(width<768?'overview-balance-mobile':'overview-metrics-desktop');
 await assertOverviewDensity(summary,label+' SOLIS reference 7:5');
 console.log('SOLIS LAYOUT GEOMETRY '+label+' '+JSON.stringify(g));
}

// Full-width visual acceptance of the overview, with actual populated emulator data.
async function budgetGeometryCase(page,{theme,width,height}){
 const budget=page.locator('[data-tab-panel="budget"]');
   const label='budget-'+theme+'-'+width,mobile=width<768,gap=mobile?12:16;
   await page.setViewportSize({width,height});
   await clickIslandRoute(page,'Бюджет');
   const layout=visible(budget.locator('[data-terra-layout="'+(mobile?'mobile':'desktop')+'"]'));
   await layout.waitFor({state:'visible'});
   const g=await layout.evaluate(root=>{
    const rect=e=>e.getBoundingClientRect().toJSON();
    const grids=[...root.querySelectorAll('[data-terra-grid]')].map(e=>({id:e.dataset.terraGrid,columns:getComputedStyle(e).gridTemplateColumns.trim().split(/\s+/).length,gap:parseFloat(getComputedStyle(e).columnGap),width:e.clientWidth,children:[...e.children].filter(x=>x.getClientRects().length).map(rect)}));
    const cards=[...root.querySelectorAll('.terra-layout-surface')].filter(e=>e.getClientRects().length).map(e=>({id:e.dataset.testid,material:e.matches('[data-budget-block]:not([data-budget-block=budget_limits]),[data-testid=budget-planning],[data-testid=budget-metrics-mobile],[data-terra-layout=desktop] [data-testid=budget-month-totals],[data-budget-daily-zone]>.terra-layout-surface'),padding:parseFloat(getComputedStyle(e).paddingLeft),paddingRight:parseFloat(getComputedStyle(e).paddingRight),overflow:e.scrollWidth-e.clientWidth}));
    const s=getComputedStyle(root);
    return {grids,cards,layoutWidth:root.clientWidth,padding:[parseFloat(s.paddingLeft),parseFloat(s.paddingRight)],contentWidth:root.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),overflow:root.scrollWidth-root.clientWidth};
   });
   assert.ok(g.overflow<=2,label+' page overflow');
   assert.ok(g.cards.length>=5,label+' missing surfaces');
   if(!mobile&&width>=1440){const expectedWidth=Math.min(1680,width-32);assert.equal(g.layoutWidth,expectedWidth,label+' SOLIS dashboard width');assert.deepEqual(g.padding,[24,24]);assert.equal(g.contentWidth,expectedWidth-48);}
   for(const card of g.cards){assert.ok(Number.isFinite(card.padding)&&card.padding>=0&&card.padding<=16&&Math.abs(card.padding-card.paddingRight)<=1,label+' inconsistent SOLIS/dashboard rails '+card.id);if(card.material)assert.ok(Math.abs(card.padding-(mobile?10:14))<=1,label+' actual SOLIS/dashboard card inset '+card.id);assert.ok(card.overflow<=2,label+' overflowing card '+card.id);}
   for(const grid of g.grids){
    assert.equal(grid.gap,gap,label+' grid gap');
    const expected=mobile?4:g.contentWidth>=1040?12:g.contentWidth>=520?8:4;
    assert.equal(grid.columns,expected,label+' columns '+grid.id);
    if(grid.id==='workspace'&&expected===12&&width>=1200){
     assert.equal(grid.children.length,2,label+' workspace columns');
     assert.ok(Math.abs(grid.children[0].top-grid.children[1].top)<=1,label+' workspace alignment');
    }
   }
   if(!mobile){
    const summary=g.grids.find(grid=>grid.id==='summary');
    if(summary&&summary.children.length>1){
     assert.equal(summary.children.length,2,label+' B1 financial zones');
     if(summary.columns===12){
      const [a,b]=summary.children;
      assert.ok(Math.abs(a.top-b.top)<=1,label+' B1 summary top axes');
      assert.ok(Math.abs(b.left-a.right-gap)<=1,label+' B1 summary gap');
     }
    }
   }
   const history=visible(budget.locator('[data-testid="budget-history-'+(mobile?'mobile':'desktop')+'"]'));
   await noOverflow(history,label+' history');
   const filtersToggle=history.getByRole('button',{name:/^Фильтры/});
   if(await filtersToggle.getAttribute('aria-expanded')!=='true')await filtersToggle.click();
   for(const field of await history.getByRole('combobox').all()){
    const geometry=await field.evaluate(el=>{
     const icon=el.parentElement.querySelector('[data-budget-select-chevron]'),r=el.getBoundingClientRect(),i=icon?.getBoundingClientRect(),s=getComputedStyle(el);
     return {appearance:s.appearance,padding:parseFloat(s.paddingRight),right:i?r.right-i.right:0,iconWidth:i?.width??0,pointer:icon?getComputedStyle(icon).pointerEvents:null,height:r.height};
    });
    assert.ok(geometry.appearance==='none'&&geometry.padding>=36&&geometry.right>=11&&geometry.iconWidth>=15&&geometry.pointer==='none'&&geometry.height>=44,label+' history select affordance '+JSON.stringify(geometry));
   }
   if(await filtersToggle.getAttribute('aria-expanded')==='true')await filtersToggle.click();
   for(const row of await history.locator('[data-history-row]').all()){
    const box=await row.boundingBox();if(box)assert.ok(box.height>=48,label+' short history row');
   }
   await layout.evaluate(el=>el.scrollTop=0);
   if(mobile){
    const summary=layout.getByTestId('budget-metrics-mobile');
    const flow=await summary.evaluate(el=>{
     const row=r=>({y:r.top,bottom:r.bottom,h:r.height}),rect=row(el.getBoundingClientRect()),style=getComputedStyle(el);
     const markers=['.terra-editorial-budget-heading','select[aria-label="Участник бюджета"]','[data-testid=family-daily-limit-mobile]','[data-testid=budget-today-metrics]','[data-testid=budget-month-totals]'];
     const children=[...el.children].filter(c=>c.getClientRects().length).map(c=>({...row(c.getBoundingClientRect()),field:markers.findIndex(sel=>c.matches(sel)||c.querySelector(sel))}));
     return {rect,children,outerTop:parseFloat(style.paddingTop)+parseFloat(style.borderTopWidth),outerBottom:parseFloat(style.paddingBottom)+parseFloat(style.borderBottomWidth)};
    });
    const blocks=flow.children;
    assert.deepEqual(blocks.map(b=>b.field),[0,1,2,3,4],label+' order of financial heading, participant, daily limit, today and monthly totals');
    assert.ok(blocks.every(b=>b.h>0),label+' empty summary block');
    assert.ok(Math.abs(blocks[0].y-flow.rect.y-flow.outerTop)<=1&&Math.abs(flow.rect.bottom-blocks.at(-1).bottom-flow.outerBottom)<=1,label+' summary is taller than its actual content');
    for(let i=1;i<blocks.length;i++)assert.ok(Math.abs(blocks[i].y-blocks[i-1].bottom-10)<=1,label+' summary blocks overlap or have dead space '+JSON.stringify(flow));
    const actions=await layout.locator('.terra-mobile-actions>button').evaluateAll(nodes=>nodes.map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,clip:getComputedStyle(el).backgroundClip})));
    for(const action of actions){assert.ok(meetsTouchTarget(action),label+' mobile action too small');assert.equal(action.clip,'padding-box');}
    if(width===390||width===320){
     const period=page.locator('[data-solis-header]').getByRole('button',{name:/^Выбрать месяц/});await targetSize(period,label+' actual global month control');
     const first=history.locator('[data-history-row]').first();await first.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
     const hit=await first.evaluate(e=>{const r=e.getBoundingClientRect(),nav=document.querySelector('[data-warm-island]').getBoundingClientRect(),t=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);return r.top>=0&&r.bottom<=nav.top&&e.contains(t);});
     assert.ok(hit,label+' dashboard first operation must be reachable and unobstructed after scroll');
     await layout.evaluate(e=>e.scrollTop=0);
     if(width===390){
      // The reference moves quick operation access to Operations → Лента.
      // Keep the dashboard reachability assertion and test the actual first fold.
      await page.locator('[data-terra-tabbar] [data-solis-hub-button=operations]').click();
      const feed=page.locator('[data-solis-section-button=txs]');await feed.waitFor({state:'visible'});if(await feed.getAttribute('aria-current')!=='page')await feed.click();
      await page.locator('[data-solis-shell][data-solis-hub=operations][data-solis-section=txs]').waitFor();
      const list=page.locator('[data-solis-operations-view=txs] [data-testid=budget-history-mobile]');await list.waitFor();await waitForSolisEntry(page);
      const complete=await list.locator('[data-history-row]').evaluateAll(rows=>rows.filter(e=>{const r=e.getBoundingClientRect(),dock=document.querySelector('[data-terra-tabbar]').getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.top>=0&&r.bottom<=dock.top+1&&r.height>=48&&e.contains(t);}).length);
      assert.ok(complete>=2,label+' dedicated ledger must show two complete reachable native rows');
      await clickIslandRoute(page,'Бюджет');await layout.waitFor();await waitForSolisEntry(page);
     }
    }
   }else{
    const toolbar=layout.getByTestId('budget-desktop-toolbar');
    const allOps=toolbar.getByRole('button',{name:/^Все операции/});
    const lines=await allOps.locator('span').evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return [...r.getClientRects()].filter(x=>x.width>0).map(x=>x.top);});
    assert.ok(lines.every(y=>Math.abs(y-lines[0])<=1),label+' all operations label wraps');
    await noOverflow(toolbar,label+' desktop toolbar');
   }
   await categoryShareGeometry(layout.locator('[data-budget-category-row]').filter({visible:true}),label+' budget categories');
 const limitRails=layout.locator('[data-category-limit-rail]').filter({visible:true});
 if(await limitRails.count())await categoryShareGeometry(limitRails,label+' category limits',true);
 await capture(page,'budget-reaudit-main-'+theme+'-'+width);
   await history.scrollIntoViewIfNeeded();
   await capture(page,'budget-reaudit-history-'+theme+'-'+width);
   console.log('PASS TERRA BUDGET GEOMETRY '+label);
   return ['budget-reaudit-main-'+theme+'-'+width,'budget-reaudit-history-'+theme+'-'+width].map(name=>out+'/'+name+'.png');
}

async function overviewGeometryCase(page,{theme,width,height}){
 const overview=page.locator('[data-tab-panel="overview"]');
 const visibleInOverview=selector=>overview.locator(selector).filter({visible:true});
   const label=theme+'-'+width;
   await page.setViewportSize({width,height});
   await clickIslandRoute(page,'Фокус');
   const limit=overview.getByTestId('overview-month-limit').filter({visible:true}).first();
   await limit.waitFor({state:'visible',timeout:20000});
   assert.equal(await limit.getAttribute('data-limit-status'),'over',label+' known dense expense exceeds limit');
   assert.match(await limit.innerText(),/Превышение:/);
   const progress=limit.getByRole('progressbar');
   assert.equal(await progress.getAttribute('aria-valuenow'),'100');
   assert.equal(await progress.locator('div').evaluate(el=>{const fill=getComputedStyle(el).backgroundColor;const probe=document.createElement('span');probe.style.color='var(--terra-danger-text)';el.appendChild(probe);const expected=getComputedStyle(probe).color;probe.remove();return fill===expected;}),true,label+' actual limit danger token');
   await noOverflow(limit,label+' limit');
   await assertTerraLayoutGeometry(overview,label,width);
   const toolbar=page.locator('[data-solis-header]');
   await noOverflow(toolbar,label+' controls');
   const controlBoxes=await toolbar.locator('button').filter({visible:true}).evaluateAll(nodes=>nodes.map(el=>({label:el.getAttribute('aria-label')||el.textContent,height:el.getBoundingClientRect().height,width:el.getBoundingClientRect().width,top:el.getBoundingClientRect().top})));
   if(width<768)assert.ok(controlBoxes.length>=3,label+' missing mobile context controls');
   else{
    const privacy=toolbar.getByRole('button',{name:/^(Скрыть|Показать) суммы$/});
    assert.equal(await privacy.count(),1,label+' unique privacy toggle');await targetSize(privacy,label+' privacy');
    const plus=page.getByRole('button',{name:'Добавить операцию',exact:true}).filter({visible:true});
    assert.equal(await plus.count(),1,label+' unique operation entry');assert.equal(await plus.getAttribute('data-testid'),'warm-island-add');await targetSize(plus,label+' operation entry');
    if(width===1440&&theme==='light'){
     await plus.click();await page.getByTestId('warm-island-manual').click();
     const form=page.getByRole('dialog',{name:'Новая операция'});await form.waitFor({state:'visible'});
     await form.getByRole('button',{name:'Закрыть модальное окно'}).click();await form.waitFor({state:'hidden'});
    }
   }
   if(width<768){const month=toolbar.getByTestId('overview-month-selector').getByRole('button',{name:/Выбрать месяц/});await targetSize(month,label+' month in period');assert.equal(await month.evaluate(el=>Boolean(el.closest('[data-solis-header]'))),true);}
   const financialSummary=overview.getByTestId(width<768?'overview-balance-mobile':'overview-metrics-desktop');
   const monthPicker=toolbar.getByRole('button',{name:/^Выбрать месяц/});
   await targetSize(monthPicker,label+' period belongs to financial summary');
   assert.equal(await monthPicker.evaluate(el=>Boolean(el.closest('[data-solis-header]'))),true,label+' selected period belongs to shared SOLIS context');
   const setup=overview.getByTestId('overview-savings-setup').filter({visible:true}),savings=overview.getByTestId('overview-savings-account').filter({visible:true});
   assert.equal((await setup.count())+(await savings.count()),1,label+' savings state missing');
   if(await setup.isVisible())await targetSize(setup.locator('xpath=ancestor::button'),label+' savings setup');
   if(await savings.isVisible())await noOverflow(savings,label+' savings row');
   assert.notEqual(await financialSummary.getAttribute('data-overview-financial-summary'),null);
   const summaryStyle=await financialSummary.evaluate(el=>({bg:getComputedStyle(el).backgroundColor,shadow:getComputedStyle(el).boxShadow}));
   assert.equal(summaryStyle.bg,'rgba(0, 0, 0, 0)',label+' financial rail should use open Warm canvas');
   assert.ok(await financialSummary.locator('[data-warm-money-value]').filter({visible:true}).count()>0,label+' real financial anchor');
   assert.equal(summaryStyle.shadow,'none',label+' decorative summary shadow');
   const dailyPair=overview.locator('.solis-period .terra-daily-pair,.solis-mobile-period-pilot .terra-daily-pair').filter({visible:true});
   if(await dailyPair.isVisible())await assertDailyPairGeometry(dailyPair,label);
   await noOverflow(financialSummary,label+' unified summary');
   for(const box of controlBoxes)assert.ok(meetsTouchTarget(box),label+' too small control '+JSON.stringify(box));
   const scopeControl=toolbar.getByTestId(width<768?'overview-scope-mobile':'overview-scope-desktop');
   assert.equal(await scopeControl.evaluate(el=>Boolean(el.closest('[data-solis-header]'))),true,label+' shared context filter belongs to operations');
   const scopeBoxes=await scopeControl.getByRole('button').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
   assert.equal(scopeBoxes.length,2,label+' missing scope options');
   assert.ok(scopeBoxes.every(b=>meetsTouchTarget(b))&&Math.abs(scopeBoxes[0].top-scopeBoxes[1].top)<=1,label+' scope controls misaligned');
   await overview.getByTestId('overview-scroll-container').evaluate(el=>{el.scrollTop=0;});
   await assertOverviewDensity(financialSummary,label);
   if(width<768){
    const bounds=await financialSummary.boundingBox();
    if(width===390)assert.ok(bounds.height<=430,label+' first-screen balance too tall '+bounds.height);
    const controls=await toolbar.locator('[data-testid="overview-month-selector"],[data-testid="overview-scope-mobile"]').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
    assert.equal(controls.length,2,label+' selected month and scope controls');
    const [a,b]=controls;assert.ok(a.width>0&&b.width>0&&(a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1),label+' compact global period controls overlap');
   }
   if(width>=768){
    const summary=overview.getByTestId('overview-metrics-desktop');
    if(width>=1440){
     const funds=summary.locator('[data-overview-summary-zone="balance"]');
     const pads=await funds.evaluate(el=>{const a=el.getBoundingClientRect(),b=el.querySelector('.terra-overview-funds-core').getBoundingClientRect();return [b.top-a.top,a.bottom-b.bottom,b.left-a.left,a.right-b.right];});
     assert.ok(pads.every(px=>px>=15)&&Math.abs(pads[2]-pads[3])<=1,label+' funds retain equal horizontal inset and no content clipping: '+pads.join(', '));
     const group=overview.locator('.terra-overview-month-group').filter({visible:true});
     await noOverflow(group,label+' monthly group');
     await assertMonthlyTileGeometry(group,label+' factual monthly tiles');
     const zones=await summary.locator('.solis-lead-grid > :is(.solis-hero,.solis-period)').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
     assert.equal(zones.length,2,label+' two primary SOLIS zones');
     assert.ok(Math.abs(zones[1].left-zones[0].right-20)<=2&&Math.abs(zones[0].top-zones[1].top)<=2,label+' funds and analytics share the SOLIS lead rails');
    }
    await noOverflow(summary,label+' financial summary');
    const chartCard=overview.getByTestId('overview-chart-desktop');
    const plot=chartCard.getByTestId('overview-chart-plot');
    const plotBounds=await plot.boundingBox();
    assert.ok(plotBounds.height<=224,label+' chart plot too tall');
    const mode=chartCard.getByRole('group',{name:'Представление динамики расходов'});
    await noOverflow(mode,label+' chart modes');
    for(const action of await mode.getByRole('button').all())await targetSize(action,label+' chart mode');
    if(width>=1440)assert.ok((await chartCard.boundingBox()).height<=440,label+' graph card unnecessarily tall');
   }
   for(const header of await visibleInOverview('[data-overview-section-head]').all()){
    await noOverflow(header,label+' section header');
    for(const action of await header.getByRole('button').filter({visible:true}).all())await targetSize(action,label+' section action');
   }
   await overview.getByTestId('overview-scroll-container').evaluate(el=>{el.scrollTop=0;});
   await capture(page,'overview-reaudit-main-'+label);
   const scopedEvidence=[];
   if([390,1440,1920].includes(width)){
    const scope=page.locator('[data-solis-header]').getByTestId(width<768?'overview-scope-mobile':'overview-scope-desktop');
    assert.equal(await scope.getAttribute('aria-label'),'Операции');
    const personal=scope.getByRole('button',{name:'Мои',exact:true}),family=scope.getByRole('button',{name:'Семьи',exact:true});
    assert.equal(await family.getAttribute('aria-pressed'),'true');assert.equal(await personal.getAttribute('aria-pressed'),'false');
    const balance=financialSummary.locator('.terra-overview-main-amount');
    const monthly=overview.locator('.terra-overview-month-group').filter({visible:true});
    const originalBalance=await balance.innerText();
    const daily=overview.getByTestId(width<768?'overview-daily-mobile':'overview-daily-desktop').filter({visible:true});
    const dailyAmounts=()=>daily.locator('dd').allTextContents();const initialDaily=await dailyAmounts();
    const amounts=async()=>{const text=await monthly.locator('dd,[data-testid=overview-month-result]>strong').allTextContents();assert.equal(text.length,3);const cents=text.map(v=>Math.round(Number(v.replace(/[^0-9,\-−]/g,'').replace('−','-').replace(',','.'))*100));assert.ok(cents.every(Number.isSafeInteger));assert.equal(cents[0]-cents[1],cents[2]);return cents;};
    const initialMonthly=await amounts();
    try{
     await personal.click();
     await monthly.getByText('Личные доходы',{exact:true}).waitFor({state:'visible'});
     assert.equal(await balance.innerText(),originalBalance,label+' shared balance changed by personal history filter');
     assert.equal(await financialSummary.getByText('Семейный баланс',{exact:true}).isVisible(),true,label+' funds scope label');
     assert.equal(await monthly.getByText('Личные расходы',{exact:true}).isVisible(),true,label+' personal period label');
     assert.equal(await daily.getByText('Сегодня · семья',{exact:true}).isVisible(),true,label+' daily scope label');
     assert.equal(await personal.getAttribute('aria-pressed'),'true');assert.equal(await family.getAttribute('aria-pressed'),'false');
     assert.equal(await overview.getByText('Баланс и дневной ориентир остаются семейными.',{exact:true}).filter({visible:true}).count(),1);
     assert.deepEqual(await dailyAmounts(),initialDaily,label+' daily family amounts unchanged under operations filter');
     const personalMonthly=await amounts();assert.ok(personalMonthly[0]<=initialMonthly[0]&&personalMonthly[1]<=initialMonthly[1]&&(personalMonthly[0]<initialMonthly[0]||personalMonthly[1]<initialMonthly[1]),label+' populated other-member history excluded');
     await assertMonthlyTileGeometry(monthly,label+' personal monthly tiles');
     assert.equal(await overview.getByTestId('overview-month-limit').filter({visible:true}).count(),0,label+' family limit must not be shown as personal');
     await noOverflow(financialSummary,label+' personal mode summary');
     const history=overview.getByTestId(width<768?'overview-history-mobile':'overview-history-desktop');
     const duplicates=await history.locator('[data-overview-history-row]').evaluateAll(rows=>rows.filter(row=>{const key=s=>s?.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU');const title=key(row.querySelector('[data-overview-history-title]')?.textContent),meta=key(row.querySelector('[data-overview-history-meta]')?.textContent);return title&&meta===title;}).length);
     assert.equal(duplicates,0,label+' duplicate personal transaction metadata');
     await assertOverviewDensity(financialSummary,label+' personal');
     await overview.getByTestId('overview-scroll-container').evaluate(el=>{el.scrollTop=0;});
     await capture(page,'overview-reaudit-personal-'+label);
     scopedEvidence.push(out+'/overview-reaudit-personal-'+label+'.png');
    }finally{
     await family.click();
     await monthly.getByText('Доходы за месяц',{exact:true}).waitFor({state:'visible'});
     assert.equal(await family.getAttribute('aria-pressed'),'true');assert.equal(await personal.getAttribute('aria-pressed'),'false');assert.deepEqual(await amounts(),initialMonthly,label+' family monthly facts restored');assert.deepEqual(await dailyAmounts(),initialDaily,label+' family daily facts restored');
    }
   }
   if((width===390||width===1440)&&theme==='light'){
    const chart=overview.getByTestId(width<768?'overview-chart-mobile':'overview-chart-desktop');
    const periods=chart.getByRole('group',{name:'Период динамики расходов'});
    const week=button(periods,'Неделя');
    await week.click();
    const controls=chart.getByTestId('overview-chart-week-controls');
    const range=controls.getByTestId('overview-chart-week-range');
    await range.waitFor({state:'visible'});
    const previous=button(controls,'Предыдущая неделя'),next=button(controls,'Следующая неделя');
    const original=await range.innerText();
    await targetSize(previous,label+' week previous');await targetSize(next,label+' week next');
    if(await previous.isEnabled()){
     await previous.click();assert.notEqual(await range.innerText(),original,label+' previous week unchanged');
     await next.click();assert.equal(await range.innerText(),original,label+' week return');
    }else if(await next.isEnabled()){
     await next.click();assert.notEqual(await range.innerText(),original,label+' next week unchanged');
     await previous.click();assert.equal(await range.innerText(),original,label+' week return');
    }else assert.fail(label+' no week navigation in month');
    await noOverflow(controls,label+' week controls');
    await chart.scrollIntoViewIfNeeded();
    await capture(page,'overview-reaudit-week-'+label);
    scopedEvidence.push(out+'/overview-reaudit-week-'+label+'.png');
    await button(periods,'День').click();
    await controls.waitFor({state:'hidden'});
   }
   if(width===390&&theme==='light'&&await setup.isVisible()){
    await setup.locator('xpath=ancestor::button').click();
    const settings=page.getByRole('dialog',{name:'Настройки',exact:true});
    await settings.waitFor({state:'visible'});
    await button(settings.getByRole('navigation',{name:'Разделы настроек'}),/^Счета и остатки/,false).click();
    try{
     await settings.locator('[data-testid="savings-account-settings"][data-account-scope="shared"]').waitFor({state:'visible'});
     await capture(page,'overview-reaudit-savings-setup-'+label);
     scopedEvidence.push(out+'/overview-reaudit-savings-setup-'+label+'.png');
    }finally{
     if(await settings.isVisible()){await button(settings,'Закрыть настройки').click();await settings.waitFor({state:'hidden'});}
    }
   }
   for(const kind of ['history','category']){
    const rows=visibleInOverview('[data-overview-'+kind+'-row]');
    assert.ok(await rows.count()>=4,label+' '+kind+' rows');
    const boxes=await rows.evaluateAll((els,kind)=>els.map(row=>{
      const rect=el=>el.getBoundingClientRect().toJSON();
      const title=row.querySelector('[data-overview-'+kind+'-title]');
      const amount=row.querySelector('[data-overview-'+kind+'-amount]');
      const secondary=row.querySelector(kind==='history'?'[data-overview-history-meta]':'[data-overview-category-percent]');
      const meta=kind==='history'?rect(row.querySelector('[data-terra-transaction-meta]')):null;
      return {row:rect(row),title:rect(title),amount:rect(amount),secondary:secondary?rect(secondary):null,icon:kind==='history'?rect(row.querySelector('[data-terra-transaction-icon]')):null,titleGroup:meta?{top:Math.min(rect(title).top,meta.top),bottom:Math.max(rect(title).bottom,meta.bottom)}:null,historyInline:kind==='history'&&getComputedStyle(row).gridTemplateAreas.includes('icon title meta amount'),meta,inline:kind==='category'&&getComputedStyle(amount.parentElement).display==='grid',overflow:row.scrollWidth-row.clientWidth,titleOverflow:title.scrollWidth-title.clientWidth,amountOverflow:amount.scrollWidth-amount.clientWidth};
    }),kind);
    const first=boxes[0];
    for(const box of boxes){
     assert.ok(Math.max(box.overflow,box.titleOverflow,box.amountOverflow)<=2,label+' '+kind+' overflow '+JSON.stringify(box));
     assert.ok(box.title.right<=box.amount.left+1,label+' '+kind+' text overlaps amount');
     if(kind==='history')assert.ok(box.amount.width<=Math.max(88,box.row.width*.34)+1,label+' history amount column too wide');
     assert.ok(Math.abs((box.row.right-box.amount.right)-(first.row.right-first.amount.right))<=1,label+' '+kind+' amount right axis');
     assert.ok(Math.abs((box.title.left-box.row.left)-(first.title.left-first.row.left))<=1,label+' '+kind+' title left axis');
     if(kind==='history'){
       if(box.historyInline){
        assert.ok(box.title.right<=box.meta.left+1&&box.meta.right<=box.amount.left+1,label+' compact history column overlap');
        assert.ok(Math.abs(box.meta.left-first.meta.left)<=1,label+' compact history metadata axis');
       }else if(box.secondary)assert.ok(Math.abs(box.secondary.left-box.title.left)<=1&&box.secondary.top>=box.title.bottom-1,label+' history author/date alignment');
       const center=r=>(r.top+r.bottom)/2;
       assert.ok(Math.abs(center(box.icon)-center(box.titleGroup))<=2,label+' history icon and title group vertical alignment '+JSON.stringify(box));
       assert.ok(Math.abs(center(box.amount)-center(box.titleGroup))<=2,label+' history amount and title group vertical alignment '+JSON.stringify(box));
       assert.ok(box.icon.left-box.row.left>=7&&box.row.right-box.amount.right>=7,label+' history row inset '+JSON.stringify(box));
     }
     else assert.ok(box.secondary&&Math.abs(box.secondary.right-box.amount.right)<=1&&box.secondary.top>=box.amount.bottom-1,label+' category percentage alignment');
    }
    if(kind==='category'){
     assert.ok(boxes.every(box=>Math.abs(box.row.left-first.row.left)<=1&&Math.abs(box.row.right-first.row.right)<=1),label+' categories must share one vertical list');
     await categoryShareGeometry(rows,label+' overview');
    }
    const card=overview.getByTestId((kind==='category'?'overview-categories':'overview-history')+(width<768?'-mobile':'-desktop'));
    await card.scrollIntoViewIfNeeded();
    await capture(page,'overview-reaudit-'+kind+'-'+label);
    await card.screenshot({path:out+'/overview-reaudit-card-'+kind+'-'+label+'.png',animations:'disabled'});
    await rows.last().scrollIntoViewIfNeeded();
    await capture(page,'overview-reaudit-'+kind+'-end-'+label);
   }
   console.log('PASS TERRA OVERVIEW GEOMETRY '+label+' limit, row axes, metadata and overflow');
   return [...['overview-reaudit-main-'+label,...['history','category'].flatMap(kind=>['overview-reaudit-'+kind+'-'+label,'overview-reaudit-card-'+kind+'-'+label,'overview-reaudit-'+kind+'-end-'+label])].map(name=>out+'/'+name+'.png'),...scopedEvidence];
}

// Isolated geometry matrix: a failure does not suppress later widths, themes or sections.
// It remains a failed release check, with actual screenshot evidence and a complete case manifest.
export async function runTerraGeometryPilot(page,{settingsRef,transactionsRef,sections=['overview','budget']}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw new Error('Geometry pilot requires isolated emulator');
 await mkdir(out,{recursive:true});
 const ledger=async()=>JSON.stringify((await transactionsRef.get()).docs.map(doc=>[doc.id,doc.data()]));
 const before=await ledger();
 assert.ok(Array.isArray(sections)&&sections.length>0&&new Set(sections).size===sections.length&&sections.every(s=>['overview','budget'].includes(s)),'invalid geometry scope');
 const cases=sections.flatMap(geometryCases);
 const checkoutSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 const event=process.env.GITHUB_EVENT_PATH?JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8')):null;
 const recoverGeometryPage=async()=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  // A failed modal assertion must not leave the next independent case behind its overlay.
  if(await page.getByRole('dialog').filter({visible:true}).count()){
   await page.reload({waitUntil:'domcontentloaded'});
  }
  const section=sections[0],name=section==='overview'?'Фокус':'Бюджет';
  await clickIslandRoute(page,name);
  await page.locator('[data-tab-panel="'+section+'"] [data-terra-layout]').filter({visible:true}).first().waitFor({state:'visible',timeout:10000});
  await page.getByTestId(section+'-scroll-container').filter({visible:true}).first().evaluate(el=>el.scrollTop=0);
 };
 try{
  const results=await runVisualCases(cases,{
   execute:async(c,{recover})=>{
    await page.setViewportSize({width:c.width,height:c.height});
    if(recover)await recoverGeometryPage();
    await settingsRef.set({theme:c.theme,privacyMode:false},{merge:true});
    await page.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),c.theme);
    const files=await (c.section==='overview'?overviewGeometryCase:budgetGeometryCase)(page,c);
    for(const file of files)assert.ok((await stat(file)).size>0,'empty screenshot '+file);
    return files;
   },
   onFailure:async c=>{
    const file=out+'/geometry-failure-'+c.id+'.png';
    await page.screenshot({path:file,animations:'disabled',timeout:5000});
    assert.ok((await stat(file)).size>0,'empty failure screenshot '+file);
    return [file];
   }
  });
  const ledgerUnchanged=await ledger()===before;
  const report={schema:1,checkoutSha,prHeadSha:event?.pull_request?.head?.sha??null,runId:process.env.GITHUB_RUN_ID??null,fixture:'populated-emulator',visualReview:'NOT_REVIEWED',sections,ledgerUnchanged,expectedCaseIds:cases.map(c=>c.id),results};
  await writeFile(out+'/geometry-results.json',JSON.stringify(report,null,2)+'\n');
  console.log('TERRA GEOMETRY SUMMARY '+JSON.stringify({checkoutSha,passed:results.filter(r=>r.status==='PASS').length,total:cases.length,failed:results.filter(r=>r.status!=='PASS').map(r=>r.id),ledgerUnchanged}));
  assert.equal(ledgerUnchanged,true,'Geometry pilot changed transaction records');
  // Exercise recovery even when every actual geometry assertion passes.
  // Start on Budget, recover to Overview, then prove a subsequent Budget navigation sticks.
  await recoverGeometryPage();
  const lastSection=sections.at(-1);
  await clickIslandRoute(page,lastSection==='overview'?'Фокус':'Бюджет');
  await page.locator('[data-tab-panel="'+lastSection+'"] [data-terra-layout]').filter({visible:true}).first().waitFor({state:'visible',timeout:10000});
  console.log('PASS geometry recovery in initialized browser session');
  assertVisualCasesComplete(cases,results);
 }finally{
  await settingsRef.set({theme:'light',privacyMode:false},{merge:true});
  await page.setViewportSize({width:1440,height:900});
 }
}

// Reproduce a browser focus on an SVG group rather than only testing the active bar.
async function assertChartVisualFocus(plot,label,{probe=false}={}){
 if(await plot.locator('[data-warm-wave]').count()){
  const slider=plot.getByRole('slider',{name:'Выбрать день на графике расходов'});
  const result=await slider.evaluate((el,probe)=>{
   const previous=document.activeElement;if(probe)el.focus({preventScroll:true});
   const result={focused:!probe||document.activeElement===el,hidden:el.closest('[data-testid="overview-chart-plot"]').getAttribute('aria-hidden'),max:Number(el.getAttribute('aria-valuemax')),value:Number(el.getAttribute('aria-valuenow')),text:el.getAttribute('aria-valuetext')};
   if(probe&&previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});return result;
  },probe);
  assert.ok(result.focused&&result.hidden!=='true'&&result.max>=28&&result.max<=31&&result.value>=1&&result.value<=result.max&&Boolean(result.text),label+' accessible wave selection '+JSON.stringify(result));return;
 }
 const result=await plot.evaluate((root,probe)=>{
  const group=root.querySelector('.recharts-bar-rectangles')||root.querySelector('svg g');
  const previous=document.activeElement,old=group?.getAttribute('tabindex');
  try{
   if(probe&&group){group.setAttribute('tabindex','-1');group.focus({preventScroll:true});}
   const elements=[...root.querySelectorAll('.recharts-wrapper,.recharts-surface,.recharts-surface *')];
   return {hidden:root.getAttribute('aria-hidden'),probed:!probe||document.activeElement===group,
    outlines:elements.filter(el=>getComputedStyle(el).outlineStyle!=='none'&&parseFloat(getComputedStyle(el).outlineWidth)>0).map(el=>({tag:el.tagName,cls:el.getAttribute('class'),outline:getComputedStyle(el).outline})).slice(0,10)};
  }finally{
   if(probe&&group){
    group.blur();if(old===null)group.removeAttribute('tabindex');else group.setAttribute('tabindex',old);
    if(previous instanceof HTMLElement&&previous.isConnected&&previous!==document.body)previous.focus({preventScroll:true});
   }
  }
 },probe);
 assert.equal(result.hidden,'true',label+' visual plot exposed as an interactive SVG group');
 assert.equal(result.probed,true,label+' SVG group focus probe did not focus');
 assert.deepEqual(result.outlines,[],label+' native chart outline');
}
async function tapChartPoint(page,box){
 // Chromium CDP sends touch events rather than treating a narrow viewport as a mouse.
 const session=await page.context().newCDPSession(page);
 try{
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }finally{
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await session.detach();
 }
}

async function checkBarHighlight(page,plot,label,{weekly=false}={}){
  // Scrolling underneath an existing pointer may itself activate a Recharts
  // shape and replace the path. Clear pointer before selecting the new shape.
  await page.mouse.move(0,0);
  await plot.scrollIntoViewIfNeeded();
  if(await plot.locator('[data-warm-wave]').count()){
    const bars=plot.locator('[data-warm-wave-day]'),index=await bars.evaluateAll(nodes=>nodes.reduce((best,n,i)=>{const amount=Math.abs(Number(n.getAttribute('data-wave-amount')));return amount>best.amount?{i,amount}:best;},{i:-1,amount:0}).i);
    assert.ok(index>=0,label+' populated real wave bar missing');
    const column=bars.nth(index),box=await column.boundingBox(),before=await plot.boundingBox();assert.ok(box&&before,label+' wave geometry unavailable');
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.waitForFunction(({index})=>[...document.querySelectorAll('[data-warm-wave]')].filter(e=>e.getBoundingClientRect().width>0).some(e=>e.querySelectorAll('[data-warm-wave-day]')[index]?.getAttribute('data-wave-selected')==='true'),{index});
    const readout=plot.getByTestId('overview-chart-readout');await readout.waitFor({state:'visible'});
    const tip=await readout.boundingBox(),after=await plot.boundingBox();assert.ok(tip&&after&&tip.x>=after.x-1&&tip.x+tip.width<=after.x+after.width+1&&tip.y>=after.y-1&&tip.y+tip.height<=after.y+after.height+1,label+' wave tooltip outside plot');
    assert.equal(await readout.evaluate(el=>getComputedStyle(el).pointerEvents),'none',label+' wave tooltip intercepts input');
    for(const k of ['x','y','width','height'])assert.ok(Math.abs(after[k]-before[k])<=1,label+' wave tooltip shifts layout '+k);
    await assertChartVisualFocus(plot,label);
    await capture(page,'chart-active-'+label);return box;
  }
  if(weekly){
    // aria-pressed changes before Recharts finishes replacing daily paths.
    // Wait for the actual weekly SVG axis, not only the selected control.
    // Use the rendered tick content, not Recharts' internal axis class.
    const ticks=plot.locator('svg text').filter({hasText:/^\s*\d+–\d+\s*$/});
    try{
      await ticks.first().waitFor({state:'visible',timeout:5000});
    }catch(error){
      console.error('BUD-21 WEEKLY AXIS '+label+' '+JSON.stringify(await plot.evaluate(root=>({
        text:root.textContent?.slice(0,1000),
        ticks:[...root.querySelectorAll('svg text')].map(node=>({text:node.textContent,cls:node.getAttribute('class'),rect:node.getBoundingClientRect().toJSON()})),
        bars:root.querySelectorAll('.recharts-bar-rectangle path').length
      }))));
      await capture(page,'analytics-weekly-axis-failure-'+label);
      throw error;
    }
  }
  const bars=plot.locator('.recharts-bar-rectangle path');
  await bars.first().waitFor({state:'attached'});
  // Require the same connected paths and geometry across consecutive frames.
  // This is a bounded readiness condition, not a fixed delay or a retry.
  await plot.evaluate(root=>new Promise((resolve,reject)=>{
    const deadline=performance.now()+4000;
    let previous=[],stable=0;
    const frame=()=>{
      const current=[...root.querySelectorAll('.recharts-bar-rectangle path')].map(node=>{
        const {x,y,width,height}=node.getBoundingClientRect();
        return {node,x,y,width,height};
      });
      const hasBar=current.some(bar=>bar.width>2&&bar.height>2);
      const same=hasBar&&current.length===previous.length&&current.every((bar,i)=>{
        const old=previous[i];
        return bar.node.isConnected&&bar.node===old.node&&['x','y','width','height'].every(key=>Math.abs(bar[key]-old[key])<0.1);
      });
      stable=same?stable+1:0;previous=current;
      if(stable>=3){resolve();return;}
      if(performance.now()>deadline){reject(new Error('Chart paths did not settle'));return;}
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }));
  await assertChartVisualFocus(plot,label,{probe:true});
  const index=await bars.evaluateAll(nodes=>nodes.reduce((best,el,i)=>{const b=el.getBoundingClientRect();const area=b.width*b.height;return b.width>2&&b.height>2&&area>best.area?{index:i,area}:best;},{index:-1,area:0}).index);
  assert.ok(index>=0,label+' populated bar missing');
  const bar=bars.nth(index);
  await bar.scrollIntoViewIfNeeded();
  const box=await bar.boundingBox();
  const beforeHoverPlot=await plot.boundingBox();
  assert.ok(box&&beforeHoverPlot,label+' bar bounds missing');
  // Use Playwright's hit-tested hover rather than stale page coordinates.
  await bar.hover();
  await capture(page,'chart-hover-probe-'+label);
  // The actual rectangle is highlighted in place; no overlay shape or tooltip.
  const isOverview=await plot.getAttribute('data-testid')==='overview-chart-plot';
  const active=plot.locator(isOverview?'path[fill="var(--terra-expense-chart-active)"]':'path[stroke="var(--terra-ink)"]');
  try{await active.first().waitFor({state:'visible',timeout:5000});}
  catch(error){
    console.error('CHART HIGHLIGHT '+label+' '+JSON.stringify(await plot.evaluate(el=>({hovered:[...el.querySelectorAll(':hover')].map(n=>n.getAttribute('class')),paths:[...el.querySelectorAll('path')].slice(0,40).map(n=>({class:n.getAttribute('class'),stroke:n.getAttribute('stroke'),fill:n.getAttribute('fill')}))}))));
    throw error;
  }
  assert.equal(await plot.locator('.recharts-tooltip-cursor,.recharts-tooltip-wrapper').count(),0,label+' floating chart overlay');
  const readout=page.getByTestId(label.startsWith('overview')?'overview-chart-readout':'analytics-chart-readout').filter({visible:true}).first();
  await readout.waitFor({state:'visible'});
  assert.equal(await readout.getAttribute('data-active'),'true',label+' readout inactive');
  const plotBox=await plot.boundingBox(),readoutBox=await readout.boundingBox();
  assert.ok(plotBox&&readoutBox,label+' readout geometry unavailable');
  if(isOverview){
    assert.ok(readoutBox.x>=plotBox.x-1&&readoutBox.x+readoutBox.width<=plotBox.x+plotBox.width+1&&readoutBox.y>=plotBox.y-1&&readoutBox.y+readoutBox.height<=plotBox.y+plotBox.height+1,label+' tooltip outside plot');
    assert.equal(await readout.evaluate(el=>getComputedStyle(el).pointerEvents),'none',label+' tooltip intercepts input');
    for(const k of ['x','y','width','height'])assert.ok(Math.abs(plotBox[k]-beforeHoverPlot[k])<=1,label+' tooltip shifts plot '+k);
  }else assert.ok(readoutBox.y>=plotBox.y+plotBox.height-1,label+' analytics readout overlaps plot');
  if(isOverview)assert.ok(await active.evaluateAll(nodes=>nodes.every(el=>getComputedStyle(el).stroke==='none'||parseFloat(getComputedStyle(el).strokeWidth)===0)),label+' active bar adds a painted stroke');
  const activeBoxes=await active.evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
  assert.ok(activeBoxes.some(b=>Math.abs(b.x-box.x)<=1&&Math.abs(b.y-box.y)<=1&&Math.abs(b.width-box.width)<=1&&Math.abs(b.height-box.height)<=1),label+' highlight changes bar geometry');
  await assertChartVisualFocus(plot,label);
  await capture(page,'chart-active-'+label);
  return box;
}

export async function runTerraV2Pilot(page,{settingsRef,transactionsRef,shoppingRef,shortEventTemplateTitle,sections=NAVIGATION_SECTIONS}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw new Error('Pilot requires isolated emulator');
 await mkdir(out,{recursive:true});
 const ledger=async()=>JSON.stringify((await transactionsRef.get()).docs.map(doc=>[doc.id,doc.data()]));
 const before=await ledger(),modalPointerResults=[],completed=[];
 const qa=createQaCollector('Authenticated navigation pilot');
 const expected=expectedModalPointerSamples(sections);
 const selected=new Set(sections);
 if(!selected.size||selected.size!==sections.length||sections.some(s=>!NAVIGATION_SECTIONS.includes(s)))throw Error('Invalid pilot selection');
 const overview=page.locator('[data-tab-panel="overview"]');
 const globalHeader=page.locator('[data-solis-header]');
 try{
  for(const theme of ['light','dark']){
   for(const [width,height] of [[1440,900],[390,844]]){
    const mobile=width<768,label=theme+'-'+width;
    const chart=overview.getByTestId(mobile?'overview-chart-mobile':'overview-chart-desktop');
    const prepare=async()=>{
     await page.emulateMedia({reducedMotion:'no-preference'});
     await settingsRef.set({theme,privacyMode:false},{merge:true});
     await page.setViewportSize({width,height});
     await page.reload({waitUntil:'domcontentloaded'});
     await page.locator('[data-terra-tabbar] [data-solis-hub-button=overview]').waitFor({state:'visible',timeout:60000});
     await clickIslandRoute(page,'Фокус');
     // Wait for initialized real financial data before navigation.
     await chart.waitFor({state:'visible',timeout:30000});
     await page.waitForFunction(theme=>document.documentElement.classList.contains('dark')===(theme==='dark'),theme);
    };
    const evidence=section=>async()=>{
     const path=out+'/failure-'+section+'-'+label+'.png';
     await page.screenshot({path,animations:'disabled',timeout:5000});
     return [path];
    };
    let healthy=await qa.run(label+'/setup',prepare,evidence('setup'));
    const sectionCase=async(section,execute)=>{
     if(!healthy){
      healthy=await qa.run(label+'/recover-'+section,prepare,evidence('recover-'+section));
      if(!healthy){qa.block(label+'/'+section,'Authenticated fixture or UI could not be restored');return;}
     }
     healthy=await qa.run(label+'/'+section,execute,evidence(section));
    };
    if(selected.has('overview'))await sectionCase('overview',async()=>{
    const plot=chart.getByTestId('overview-chart-plot');
    // The populated fixture must be rendered before the invariant is sampled.
    // Its finite route entrance intentionally scales ancestors, so visibility
    // alone does not mean the physical plot has reached its resting height.
    await chart.locator('[data-testid="overview-chart-plot"][data-terra-chart-visual="true"]:not([data-compact-empty="true"])').waitFor({state:'visible',timeout:30000});
    await waitForSolisEntry(page);
    await noOverflow(overview,label+' overview');await noOverflow(chart,label+' chart');
    const beforeHeight=(await plot.boundingBox()).height;
    const periods=chart.getByRole('group',{name:'Период динамики расходов'});
    for(const period of ['Неделя','Месяц','День']){
     const tab=button(periods,period);await targetSize(tab,label+' '+period);await tab.click();
     assert.equal(await tab.getAttribute('aria-pressed'),'true');
     const afterHeight=(await plot.boundingBox()).height;
     assert.ok(Math.abs(afterHeight-beforeHeight)<=1,label+' chart height changed '+period+': '+beforeHeight+' → '+afterHeight);
    }
    // Reproduce the reported monthly-chart selection after scrolling the actual page.
    await button(periods,'Месяц').click();
    const monthBar=await checkBarHighlight(page,plot,'overview-month-'+label);
    const activeMonthText=(await chart.getByTestId('overview-chart-readout').innerText()).trim();
    const monthMatch=activeMonthText.match(/(Янв|Фев|Мар|Апр|Май|Июн|Июл|Авг|Сен|Окт|Ноя|Дек)\s+(\d{4})/i);
    assert.ok(monthMatch,label+' missing monthly tooltip date '+activeMonthText);
    const monthIndex=['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'].indexOf(monthMatch[1].toLowerCase());
    const monthWord=new Date(Number(monthMatch[2]),monthIndex,1).toLocaleDateString('ru-RU',{month:'long'});
    if(mobile){await page.mouse.move(0,0);await tapChartPoint(page,monthBar);}else await page.mouse.click(monthBar.x+monthBar.width/2,monthBar.y+monthBar.height/2);
    await page.waitForFunction(({month,year})=>[...document.querySelectorAll('button[aria-label^="Выбрать месяц"]')].some(el=>el.getClientRects().length&&el.getAttribute('aria-label').toLowerCase().includes(month)&&el.getAttribute('aria-label').includes(year)),{month:monthWord.toLowerCase(),year:monthMatch[2]});
    await assertChartVisualFocus(plot,'overview-month-click-'+label);
    await capture(page,'overview-month-click-'+label);
    // The accessible HTML values remain independently keyboard operable.
    const disclosure=chart.getByRole('button',{name:'Таблица',exact:true});
    await disclosure.focus();await page.keyboard.press('Enter');
    const keyboardChartValues=chart.getByTestId('overview-chart-values');await keyboardChartValues.waitFor({state:'visible'});
    assert.equal(await plot.count(),0,label+' table must replace plot');
    assert.equal(await disclosure.getAttribute('aria-pressed'),'true');
    const valueButton=keyboardChartValues.getByRole('button').first();await valueButton.focus();
    assert.equal(await valueButton.evaluate(el=>document.activeElement===el&&el.matches(':focus-visible')&&(getComputedStyle(el).outlineStyle!=='none'||getComputedStyle(el).boxShadow!=='none')),true,label+' accessible chart value focus');
    await chart.getByRole('button',{name:'График',exact:true}).focus();await page.keyboard.press('Enter');
    await keyboardChartValues.waitFor({state:'hidden'});
    // Reset navigation/selected month before the original current-day scenarios.
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-terra-tabbar] [data-solis-hub-button=overview]').waitFor({state:'visible',timeout:60000});
    await clickIslandRoute(page,'Фокус');
    await chart.waitFor({state:'visible',timeout:30000});
    await button(periods,'День').click();
    await axisFits(plot,label+' overview');
    const selectedBar=await checkBarHighlight(page,plot,'overview-'+label);
    if(mobile){await page.mouse.move(0,0);await tapChartPoint(page,selectedBar);}else await page.mouse.click(selectedBar.x+selectedBar.width/2,selectedBar.y+selectedBar.height/2);
    if(await plot.locator('[data-warm-wave]').count()){
      await plot.locator('[data-warm-wave-day][data-wave-pinned="true"]').waitFor({state:'visible'});
      await plot.getByTestId('overview-chart-readout').filter({visible:true}).waitFor({state:'visible'});
      assert.equal(await plot.getByTestId('overview-chart-readout').getAttribute('data-wave-pinned'),'true');
      const details=plot.getByTestId('warm-wave-details');await targetSize(details,label+' wave day details');await details.click();
    }
    const clickedDay=page.getByTestId('terra-day-detail');
    try{await clickedDay.waitFor({state:'visible'});}catch(error){
     console.error('CHART DAY TAP '+label+' '+JSON.stringify(await plot.evaluate((root,box)=>{
      const x=box.x+box.width/2,y=box.y+box.height/2,el=document.elementFromPoint(x,y);
      return {x,y,target:el?.outerHTML.slice(0,500),plot:root.getBoundingClientRect().toJSON(),active:document.activeElement?.outerHTML.slice(0,200)};
     },selectedBar)));
     await capture(page,'chart-day-tap-failure-'+label);throw error;
    }
    await page.keyboard.press('Escape');
    await clickedDay.waitFor({state:'hidden'});
    await assertChartVisualFocus(plot,'overview-day-return-'+label);
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await button(periods,'День').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    await page.emulateMedia({reducedMotion:'no-preference'});
    if(mobile){
     const picker=button(globalHeader,/^Выбрать месяц:/,false);
     await picker.click();const monthGroup=globalHeader.locator('#solis-overview-months');
     await monthGroup.waitFor({state:'visible'});
     const menuBounds=await monthGroup.boundingBox();
     assert.ok(menuBounds&&menuBounds.x>=-1&&menuBounds.x+menuBounds.width<=width+1,label+' month menu outside viewport '+JSON.stringify(menuBounds));
     const previous=button(monthGroup,'Предыдущий месяц'),next=button(monthGroup,'Следующий месяц');
     await targetSize(previous,label+' previous');await targetSize(next,label+' next');
     const prior=await picker.getAttribute('aria-label');await previous.click();assert.notEqual(await picker.getAttribute('aria-label'),prior);
     await next.click();assert.equal(await picker.getAttribute('aria-label'),prior);
     await button(monthGroup,'Текущий месяц').click();await monthGroup.waitFor({state:'hidden'});
     await overview.getByTestId('overview-daily-mobile').waitFor({state:'visible'});
     await picker.click();await previous.click();
     await overview.getByTestId('overview-daily-mobile').waitFor({state:'hidden'});
     await button(monthGroup,'Текущий месяц').click();await monthGroup.waitFor({state:'hidden'});
     await targetSize(button(overview,/Открыть подробности .* резерва/,false),label+' reserve shortcut');
    }
    // The calendar widget is intentionally tied to today, not the selected ledger month.
    const eventPeriod=overview.getByTestId(mobile?'overview-events-mobile':'overview-events-desktop').getByTestId('overview-events-period');
    await eventPeriod.waitFor({state:'visible'});
    const expectedWeek='Текущий период: 26–29 ноября 2026';
    assert.equal(await eventPeriod.innerText(),expectedWeek,label+' current week scope');
    const emptyMonthHistory=overview.getByTestId(mobile?'overview-history-mobile':'overview-history-desktop');
    const monthPicker=button(globalHeader,/^Выбрать месяц/,false);
    const moveMonth=async(step,count)=>{
     if(mobile&&await monthPicker.getAttribute('aria-expanded')!=='true')await monthPicker.click();
     const controls=mobile?globalHeader.locator('#solis-overview-months'):globalHeader;
     for(let i=0;i<count;i++){
      const beforeMonth=await monthPicker.getAttribute('aria-label');
      await button(controls,step>0?'Следующий месяц':'Предыдущий месяц').click();
      assert.notEqual(await monthPicker.getAttribute('aria-label'),beforeMonth,label+' month step did not change selection');
     }
     if(mobile&&await monthPicker.getAttribute('aria-expanded')==='true')await monthPicker.click();
    };
    for(const [offset,expectedDate] of [[1,'2026-12-01'],[-7,'2026-04-01']]){
     const step=Math.sign(offset);
     await moveMonth(step,Math.abs(offset));
     await emptyMonthHistory.getByText('Операций за выбранный период нет.',{exact:true}).waitFor({state:'visible'});
     assert.equal(await eventPeriod.innerText(),expectedWeek,label+' historical/future month changed the calendar widget');
     await button(emptyMonthHistory,'Добавить первую операцию').click();
     const emptyEditor=page.getByRole('dialog',{name:'Новая операция',exact:true});
     await emptyEditor.waitFor({state:'visible'});
     assert.equal(await emptyEditor.locator('[aria-label="Дата операции"]').inputValue(),expectedDate,label+' wrong empty-month editor date');
     await capture(page,'overview-empty-month-operation-'+label+'-'+(offset>0?'future':'past'));
     await page.keyboard.press('Escape');await emptyEditor.waitFor({state:'hidden'});
     await moveMonth(-step,Math.abs(offset));
    }
    const shoppingTrigger=page.locator('[data-terra-tabbar] [data-solis-hub-button=home]');
    const describedText=async(locator)=>locator.evaluate(el=>{const id=el.getAttribute('aria-describedby');return id?document.getElementById(id)?.textContent?.trim()??'MISSING':null;});
    const shoppingCount=(await shoppingRef.get()).docs.filter(doc=>!doc.data().completed).length;
    assert.equal(await describedText(shoppingTrigger),shoppingCount?'Покупок в списке: '+shoppingCount:null,label+' shopping accessible count');
    const daily=overview.getByTestId(mobile?'overview-daily-mobile':'overview-daily-desktop');
    if(await daily.isVisible()){
     await noOverflow(daily,label+' daily comparison');
     await assertDailyGuidePresentation(daily,label);
    }
    // Exercise modal focus and real UI states without contacting AI providers or writing a ledger.
    const notificationTrigger=button(globalHeader,'Уведомления');
    await notificationTrigger.click();
    const notificationDialog=page.getByTestId('terra-notifications-dialog');
    await notificationDialog.waitFor({state:'visible'});
    await noOverflow(notificationDialog,label+' notifications');
     await dialogPartsGeometry(notificationDialog,label+' notifications');
    const notificationFilters=notificationDialog.getByRole('group',{name:'Фильтр уведомлений'});
    const unreadFilter=button(notificationFilters,/^Новые/,false);
    if(!mobile)await modalPointerSample(page,unreadFilter,'notifications-filter-'+label,modalPointerResults);
    const unreadCount=Number((await unreadFilter.innerText()).match(/\d+/)?.[0]);
    assert.ok(Number.isInteger(unreadCount)&&unreadCount>=0,label+' unread count absent');
    const pendingReview=notificationDialog.getByTestId('pending-review-notification');
    const pendingCountText=await pendingReview.isVisible()?await pendingReview.getByText(/^На разбор:/).innerText():null;
    const pendingCount=pendingCountText===null?0:Number(pendingCountText.match(/^На разбор: (\d+)$/)?.[1]);
    assert.ok(Number.isInteger(pendingCount)&&pendingCount>=0&&(pendingCountText===null||pendingCount>0&&unreadCount>=1),label+' actual review count absent');
    assert.equal(await describedText(notificationTrigger),unreadCount?'Уведомлений: '+unreadCount+', операций на разбор: '+pendingCount:null,label+' notification and actual pending-review accessible counts');
    await targetSize(unreadFilter,label+' unread filter');await unreadFilter.click();
    assert.equal(await unreadFilter.getAttribute('aria-pressed'),'true');
    if(!mobile)await modalPointerSample(page,unreadFilter,'notifications-selected-'+label,modalPointerResults);
    await capture(page,'overview-notifications-'+label);
    await page.keyboard.press('Escape');await notificationDialog.waitFor({state:'hidden'});
    assert.equal(await notificationTrigger.evaluate(el=>document.activeElement===el),true,label+' notifications focus return');
    const assistantTrigger=button(globalHeader,'AI Ассистент');
    await assistantTrigger.click();
    const assistant=page.getByTestId('terra-ai-dialog');await assistant.waitFor({state:'visible'});
    await noOverflow(assistant,label+' assistant');
    const assistantComposer=assistant.getByRole('textbox',{name:'Сообщение ассистенту'});
    await targetSize(button(assistant,'Закрыть чат'),label+' assistant close');
    const composerColors=await assistantComposer.evaluate(el=>({placeholder:getComputedStyle(el,'::placeholder').color,opacity:getComputedStyle(el,'::placeholder').opacity,muted:getComputedStyle(el).getPropertyValue('--terra-muted').trim()}));
    assert.equal(composerColors.opacity,'1',label+' placeholder opacity');
    assert.ok(composerColors.muted,label+' semantic muted color absent');
    assert.equal(await assistantComposer.evaluate(el=>{const probe=document.createElement('span');probe.style.color='var(--terra-muted)';el.parentElement.append(probe);const color=getComputedStyle(probe).color;probe.remove();return getComputedStyle(el,'::placeholder').color===color;}),true,label+' placeholder must use Terra muted token');
    await capture(page,'overview-assistant-'+label);
    const attach=button(assistant,'Дополнительные действия');
    await attach.click();assert.equal(await attach.getAttribute('aria-expanded'),'true');
    await capture(page,'overview-assistant-actions-'+label);
    await page.keyboard.press('Escape');assert.equal(await attach.getAttribute('aria-expanded'),'false');
    assert.equal(await attach.evaluate(el=>document.activeElement===el),true,label+' assistant actions focus return');
    await attach.click();await button(assistant,'Быстрый список покупок').click();
    assert.equal(await assistantComposer.inputValue(),'Добавь в список покупок: ',label+' quick list must only prepare a draft');
    await assistantComposer.fill('');
    // Mock speech input only inside the isolated browser. No real microphone or external request.
    await page.evaluate(()=>{
      const previous=Object.getOwnPropertyDescriptor(window,'SpeechRecognition');
      window.__terraQaRestoreSpeech=()=>{if(previous)Object.defineProperty(window,'SpeechRecognition',previous);else delete window.SpeechRecognition;};
      class QaSpeechRecognition{
        start(){queueMicrotask(()=>this.onstart?.());}
        stop(){this.onresult?.({results:[[{transcript:'QA голосовой черновик'}]]});this.onend?.();}
        abort(){}
      }
      Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:QaSpeechRecognition});
    });
    try{
      await attach.click();await button(assistant,'Голосовой ввод / Запись').click();
      const voice=page.getByRole('dialog',{name:'Голосовой ввод',exact:true});await voice.waitFor({state:'visible'});
      const assertVoiceBounds=async()=>{
        const parent=await assistant.boundingBox(), panel=await voice.boundingBox();
        assert.ok(parent&&panel,label+' voice geometry missing');
        assert.ok(panel.x>=parent.x-1&&panel.y>=parent.y-1&&panel.x+panel.width<=parent.x+parent.width+1&&panel.y+panel.height<=parent.y+parent.height+1,label+' voice outside assistant '+JSON.stringify({parent,panel}));
        if(!mobile)assert.ok(Math.abs((panel.y+panel.height/2)-(parent.y+parent.height/2))<=2,label+' desktop voice not centered');
        for(const name of ['Отменить','Завершить запись'])await targetSize(button(voice,name),label+' voice '+name);
      };
      await capture(page,'overview-assistant-voice-'+label);
      await assertVoiceBounds();
      assert.equal(await voice.locator('[class*="animate-wave-"]').count(),0,label+' voice must not show simulated audio levels');
      const message=assistant.locator('.msg-in').first();
      await message.waitFor({state:'visible'});
      const voiceOverlay=voice.locator('..');
      await page.emulateMedia({reducedMotion:'reduce'});
      try{
        for(const target of [message,voiceOverlay]){
          const style=await target.evaluate(el=>({animation:getComputedStyle(el).animationName,opacity:getComputedStyle(el).opacity}));
          assert.equal(style.animation,'none',label+' reduced-motion animation '+JSON.stringify(style));
          assert.equal(style.opacity,'1',label+' reduced-motion content visible');
        }
        await assertVoiceBounds();
        // Computed CSS utility probe: not a real pending operation.
        const utilityMotion=await page.evaluate(()=>{
          const probe=document.createElement('span');probe.className='animate-spin';document.body.append(probe);
          const spin=getComputedStyle(probe).animationName;probe.className='animate-pulse';
          const pulse=getComputedStyle(probe).animationName;probe.remove();return {spin,pulse};
        });
        assert.deepEqual(utilityMotion,{spin:'none',pulse:'none'},label+' reduced CSS loaders');
        await capture(page,'overview-assistant-voice-reduced-'+label);
        console.log('PASS TERRA assistant reduced motion '+label);
      }finally{await page.emulateMedia({reducedMotion:'no-preference'});}
      const finish=button(voice,'Завершить запись');await voice.locator('button:enabled').filter({hasText:'Завершить запись'}).waitFor({state:'visible'});await finish.click();await voice.waitFor({state:'hidden'});
      assert.equal(await assistantComposer.inputValue(),'QA голосовой черновик',label+' real transcript remains a draft');
    }finally{await page.evaluate(()=>{window.__terraQaRestoreSpeech?.();delete window.__terraQaRestoreSpeech;});}
    await assistantComposer.fill('');
    await page.keyboard.press('Escape');await assistant.waitFor({state:'hidden'});
    assert.equal(await assistantTrigger.evaluate(el=>document.activeElement===el),true,label+' assistant focus return');
    await button(periods,'День').click();
    const values=chart.getByRole('button',{name:'Таблица',exact:true});
    await values.waitFor({state:'visible'});await targetSize(values,label+' chart values');await values.click();
    const valueTable=chart.getByTestId('overview-chart-values');
    const expectedDates=await page.evaluate(()=>{const now=new Date();return Array.from({length:now.getDate()},(_,i)=>new Date(now.getFullYear(),now.getMonth(),i+1).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}));});
    const actualDates=await valueTable.getByRole('button').locator(':scope > span:first-child').allTextContents();
    assert.deepEqual(actualDates,expectedDates,label+' only elapsed dates including today');
    assert.doesNotMatch(await valueTable.innerText(),/Будущий период/);
    const tableGeometry=await valueTable.evaluate(el=>({overflow:getComputedStyle(el).overflowY,client:el.clientHeight,scroll:el.scrollHeight}));
    assert.equal(tableGeometry.overflow,'visible',label+' table captures vertical scrolling');
    assert.ok(tableGeometry.scroll<=tableGeometry.client+1,label+' table content is internally clipped');
    if(mobile){
     const middle=valueTable.getByRole('button').nth(Math.floor(expectedDates.length/2));
     await middle.scrollIntoViewIfNeeded();
     const pageScroll=overview.getByTestId('overview-scroll-container').filter({visible:true}).first();
     const beforeScroll=await pageScroll.evaluate(el=>el.scrollTop);
     const box=await middle.boundingBox();
     await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
     await page.mouse.wheel(0,140);
     await page.waitForFunction(before=>[...document.querySelectorAll('[data-testid="overview-scroll-container"]')].some(el=>el.getClientRects().length&&el.scrollTop>before+10),beforeScroll);
    }
    await capture(page,'overview-elapsed-table-'+label);
    const point=valueTable.getByRole('button').first();
    await point.waitFor({state:'visible'});await targetSize(point,label+' detail value');
    await point.click();
    const dayDialog=page.getByTestId('terra-day-detail');
    await dayDialog.waitFor({state:'visible'});
    assert.equal(await dayDialog.getAttribute('aria-modal'),'true');
    await noOverflow(dayDialog,label+' day detail');
    for(const action of await dayDialog.getByRole('button').filter({visible:true}).all())await targetSize(action,label+' day detail action');
    await capture(page,'overview-day-detail-'+label);
    const addForDay=button(dayDialog,/Добавить операцию/,false);
    await addForDay.click();
    const dayEditor=page.getByRole('dialog',{name:'Новая операция',exact:true});
    await dayEditor.waitFor({state:'visible'});
    const expectedDay=await page.evaluate(()=>{const date=new Date();return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-01';});
    assert.equal(await dayEditor.locator('[aria-label="Дата операции"]').inputValue(),expectedDay,label+' wrong date in day editor');
    await noOverflow(dayEditor,label+' day editor');await targetSize(dayEditor.getByRole('textbox',{name:'Сумма операции'}),label+' transaction amount');await capture(page,'overview-day-new-operation-'+label);
    if(!mobile)await modalPointerSample(page,button(dayEditor,'Закрыть модальное окно'),'transaction-close-'+label,modalPointerResults);
    const assigneeTrigger=button(dayEditor,'Исполнитель');
    await targetSize(assigneeTrigger,label+' assignee trigger');await assigneeTrigger.click();
    const backFromAssignee=button(dayEditor,'Назад');await backFromAssignee.waitFor({state:'visible'});
    await targetSize(backFromAssignee,label+' assignee back');
    if(!mobile)await compactDrawerSelector(dayEditor,label+' two-member selector',360,3);
    await noOverflow(dayEditor,label+' assignee selector');await capture(page,'overview-day-assignee-'+label);
    await page.keyboard.press('Escape');await assigneeTrigger.waitFor({state:'visible'});
    assert.equal(await assigneeTrigger.evaluate(el=>document.activeElement===el),true,label+' assignee focus return');
    const bindingTrigger=button(dayEditor,'Привязать к платежу');
    await targetSize(bindingTrigger,label+' payment link');await bindingTrigger.click();
    await button(dayEditor,'Не привязывать').waitFor({state:'visible'});
    if(!mobile)await compactDrawerSelector(dayEditor,label+' three-payment selector',480,5);
    await noOverflow(dayEditor,label+' payment selector');await capture(page,'overview-day-payment-binding-'+label);
    // Exercise the real history entry as well as Escape in the preceding selector.
    await page.evaluate(()=>window.history.back());await bindingTrigger.waitFor({state:'visible'});
    assert.equal(await bindingTrigger.evaluate(el=>document.activeElement===el),true,label+' binding focus return');
    assert.equal(await dayEditor.locator('[aria-label="Дата операции"]').inputValue(),expectedDay,label+' date retained after nested views');
    const pickerTrigger=button(dayEditor,'Выбрать категорию');
    if(!mobile)await modalPointerSample(page,pickerTrigger,'transaction-category-'+label,modalPointerResults);
    await pickerTrigger.click();
    const nestedPicker=page.getByRole('dialog',{name:'Выбор категории',exact:true});
    await nestedPicker.waitFor({state:'visible'});await noOverflow(nestedPicker,label+' nested category picker');await capture(page,'overview-day-category-picker-'+label);
    await page.keyboard.press('Escape');await nestedPicker.waitFor({state:'hidden'});
    assert.equal(await pickerTrigger.evaluate(el=>document.activeElement===el),true,label+' category picker focus return');
    await button(dayEditor,'Закрыть модальное окно').click();await dayEditor.waitFor({state:'hidden'});
    await dayDialog.waitFor({state:'visible'});
    assert.equal(await addForDay.evaluate(el=>document.activeElement===el),true,label+' day editor focus return');
    await button(dayDialog,'Закрыть детали дня').focus();
    await page.keyboard.press('Escape');
    await dayDialog.waitFor({state:'hidden'});
    assert.equal(await point.evaluate(el=>document.activeElement===el),true,label+' focus return');
    await chart.getByRole('button',{name:'График',exact:true}).click();
    await chart.getByTestId('overview-chart-values').waitFor({state:'hidden'});
    const overviewEventTrigger=button(overview,'Создать событие');
    await targetSize(overviewEventTrigger,label+' create event');await overviewEventTrigger.click();
    const overviewEventDialog=page.getByRole('dialog',{name:'Новый план',exact:true});
    await overviewEventDialog.waitFor({state:'visible'});
    await noOverflow(overviewEventDialog,label+' overview event dialog');
    await targetSize(overviewEventDialog.locator('#event-title-input'),label+' event title');
    await overviewEventDialog.locator('#event-title-input').fill('QA черновик события');
    await capture(page,'overview-event-draft-'+label);
    if(!mobile)await modalPointerSample(page,button(overviewEventDialog,'Закрыть редактор события'),'event-close-'+label,modalPointerResults);
    if(mobile&&shortEventTemplateTitle){
     const titleInput=overviewEventDialog.locator('#event-title-input');
     const scroll=overviewEventDialog.getByTestId('terra-event-scroll');
     const templates=button(overviewEventDialog,/^Шаблоны \(\d+\)$/,false);
     await templates.waitFor({state:'visible'});
     await templates.click();
     const list=overviewEventDialog.getByTestId('terra-event-templates');
     await list.waitFor({state:'visible'});
     assert.equal(await list.evaluate(el=>Boolean(el.closest('[data-testid="terra-event-scroll"]'))),true,label+' template list is outside scroll body');
     try{
      for(const shortHeight of [320,190]){
       await page.setViewportSize({width:568,height:shortHeight});
       await noOverflow(overviewEventDialog,label+' short editor '+shortHeight);
       assert.equal(await titleInput.inputValue(),'QA черновик события');
       const scrollBox=await scroll.boundingBox();
       assert.ok(scrollBox&&scrollBox.height>0,label+' event scroll body collapsed '+shortHeight);
       for(const action of ['Создать','Отмена']){
        const control=button(overviewEventDialog,action);
        await targetSize(control,label+' short event '+action);
        const box=await control.boundingBox();
        assert.ok(box&&box.y>=0&&box.y+box.height<=shortHeight+1,label+' event footer clipped '+action+' '+shortHeight+' '+JSON.stringify(box));
        assert.ok(await control.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),label+' event footer covered '+action);
       }
       await capture(page,'overview-event-templates-short-'+theme+'-'+shortHeight);
      }
      const template=button(list,new RegExp('^'+shortEventTemplateTitle),false);
      await template.click();
      await list.waitFor({state:'hidden'});
      assert.equal(await titleInput.inputValue(),shortEventTemplateTitle,label+' template application');
      assert.equal(await templates.evaluate(el=>document.activeElement===el),true,label+' template selection focus return');
     }finally{
      await page.setViewportSize({width,height});
     }
     assert.equal(await templates.evaluate(el=>document.activeElement===el),true,label+' template focus after viewport restoration');
     console.log('PASS TERRA EVENT SHORT '+label+' draft, templates, footer, focus and viewport restoration');
    }
    await page.keyboard.press('Escape');await overviewEventDialog.waitFor({state:'hidden'});
    assert.equal(await overviewEventTrigger.evaluate(el=>document.activeElement===el),true,label+' event focus return');
    const reserveTrigger=button(overview,/Открыть подробности .* резерва/,false);
    await reserveTrigger.click();const reserveDialog=page.getByTestId('terra-reserve-dialog');
    await reserveDialog.waitFor({state:'visible'});await noOverflow(reserveDialog,label+' reserve');
    await targetSize(reserveDialog.getByRole('textbox',{name:'Сумма вручную'}),label+' manual reserve input');
    for(const action of await reserveDialog.getByRole('button').filter({visible:true}).all())await targetSize(action,label+' reserve action');
    await dialogPartsGeometry(reserveDialog,label+' reserve',true);
    await capture(page,'overview-reserve-'+label);
    if(!mobile){
     await modalPointerSample(page,button(reserveDialog,'Закрыть'),'reserve-close-'+label,modalPointerResults);
     const save=button(reserveDialog,'Сохранить ручной резерв');
     assert.equal(await save.isDisabled(),true,label+' untouched reserve save');
     await modalPointerSample(page,save,'reserve-disabled-'+label,modalPointerResults);
    }
    const editReserveBill=button(reserveDialog,/^Редактировать обязательный платеж:/,false);
    await editReserveBill.click();
    const reserveBillEditor=page.getByTestId('terra-mandatory-dialog');
    await reserveBillEditor.waitFor({state:'visible'});
    await noOverflow(reserveBillEditor,label+' mandatory editor');
    await capture(page,'overview-mandatory-editor-'+label);
    await button(reserveBillEditor,'Удалить платеж').click();
    const confirmBillDelete=button(reserveBillEditor,'Подтвердить удаление');
    await confirmBillDelete.scrollIntoViewIfNeeded();
    await targetSize(confirmBillDelete,label+' mandatory confirm delete');
    await noOverflow(reserveBillEditor,label+' mandatory confirmation');
    await capture(page,'overview-mandatory-delete-'+label);
    await button(reserveBillEditor,'Отмена').click();
    await button(reserveBillEditor,'Закрыть').focus();
    await page.keyboard.press('Escape');await reserveBillEditor.waitFor({state:'hidden'});
    await reserveDialog.waitFor({state:'visible'});
    assert.equal(await editReserveBill.evaluate(el=>document.activeElement===el),true,label+' mandatory editor focus return');
    const reserveDraft=reserveDialog.getByRole('textbox',{name:'Сумма вручную'});
    await reserveDraft.fill('12.345');
    const reserveSave=button(reserveDialog,'Сохранить ручной резерв');
    await targetSize(reserveSave,label+' reserve save');await reserveSave.click();
    await reserveDialog.getByRole('alert').waitFor({state:'visible'});
    await capture(page,'overview-reserve-invalid-'+label);
    await page.keyboard.press('Escape');await reserveDialog.waitFor({state:'hidden'});
    assert.equal(await reserveTrigger.evaluate(el=>document.activeElement===el),true,label+' reserve focus return');
    const overviewSettingsTrigger=button(globalHeader,'Настройки');
    await overviewSettingsTrigger.click();
    const overviewSettings=page.getByRole('dialog',{name:'Настройки',exact:true});
    await overviewSettings.waitFor({state:'visible'});
    await button(overviewSettings.getByRole('navigation',{name:'Разделы настроек'}),/^Счета и остатки/,false).click();
    const accountSettings=overviewSettings.locator('[data-settings-section="accounts"]');
    await accountSettings.waitFor({state:'visible'});await noOverflow(accountSettings,label+' account settings');
    await button(accountSettings,'Изменить: Начальный баланс').click();
    await targetSize(accountSettings.getByRole('textbox',{name:'Начальный баланс'}),label+' initial balance');
    await button(accountSettings,'Отмена').click();
    if(mobile)await button(overviewSettings,'Назад').click();
    await button(overviewSettings.getByRole('navigation',{name:'Разделы настроек'}),/^Параметры бюджета/,false).click();
    const financeSettings=overviewSettings.locator('[data-settings-section="budget"]');
    await financeSettings.waitFor({state:'visible'});await noOverflow(financeSettings,label+' finance settings');
    await targetSize(financeSettings.getByRole('switch',{name:'Включить авторезерв'}),label+' smart reserve');
    await capture(page,'overview-finance-settings-'+label);
    await button(overviewSettings,'Закрыть настройки').click();
    await overviewSettings.waitFor({state:'hidden'});
    assert.equal(await overviewSettingsTrigger.evaluate(el=>document.activeElement===el),true,label+' settings focus return');
    await overview.getByTestId('overview-scroll-container').evaluate(el=>{el.scrollTop=0;});
    const attentionBanner=overview.getByTestId('overview-attention').filter({visible:true}).first();
    if(await attentionBanner.isVisible()){
     const financial=overview.getByTestId(mobile?'overview-balance-mobile':'overview-metrics-desktop');
     if(!mobile)assert.equal(await attentionBanner.evaluate(el=>Boolean(el.closest('[data-overview-toolbar]'))),true,label+' attention belongs to header');
     const bannerBox=await attentionBanner.boundingBox(),financialBox=await financial.boundingBox();
     assert.ok(bannerBox&&financialBox&&bannerBox.y+bannerBox.height<=financialBox.y+1,label+' attention must precede financial summary');
     const toggle=attentionBanner.locator('summary');
     await targetSize(toggle,label+' attention disclosure');
     if(await attentionBanner.evaluate(el=>el.open))await toggle.click();
     assert.ok((await attentionBanner.boundingBox()).height<=48,label+' compact attention collapsed height');
     await toggle.focus();await toggle.press('Enter');
     assert.equal(await attentionBanner.evaluate(el=>el.open),true,label+' attention keyboard disclosure');
     assert.ok(await attentionBanner.locator('.terra-overview-attention-items button').first().isVisible(),label+' attention action reachable');
     await noOverflow(attentionBanner,label+' expanded attention');
     await capture(page,'overview-attention-expanded-'+label);
     await toggle.click();
     assert.equal(await attentionBanner.evaluate(el=>el.open),false,label+' attention collapse');
    }
    if(mobile){
     const balance=overview.getByTestId('overview-balance-mobile');const rect=await balance.boundingBox();
     assert.ok(rect&&rect.height<=430,label+' first-screen balance too tall '+JSON.stringify(rect));
     const historyCard=overview.getByTestId('overview-history-mobile');
     const attention=overview.getByTestId('overview-attention').filter({visible:true}).first();
     const top=await (await attention.isVisible()?attention:historyCard).boundingBox();
     const tab=await page.locator('[data-terra-tabbar]').boundingBox();
     assert.ok(top&&tab&&top.y+32<tab.y,label+' primary recent history or attention heading outside first viewport');
     const scope=page.locator('[data-solis-header]').getByTestId('overview-scope-mobile');if(await scope.isVisible())assert.equal(await scope.getByRole('button').count(),2);
    }
    const history=overview.getByTestId(mobile?'overview-history-mobile':'overview-history-desktop');
    const all=history.getByTestId(mobile?'overview-history-all-mobile':'overview-history-all-desktop');
    await targetSize(all,label+' history link');
    const linkContrast=await all.evaluate(el=>{
     const rgb=value=>value.match(/[\d.]+/g).map(Number),luminance=channels=>channels.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
     const actual=getComputedStyle(el).color;const probe=document.createElement('span');probe.style.color='var(--terra-primary-text)';el.appendChild(probe);const expected=getComputedStyle(probe).color;probe.remove();
     const chain=[];for(let p=el;p;p=p.parentElement)chain.push(rgb(getComputedStyle(p).backgroundColor));let bg=[255,255,255];for(const color of chain.reverse()){const alpha=color.length===3?1:color[3];bg=bg.map((channel,i)=>channel*(1-alpha)+color[i]*alpha);}
     const a=luminance(rgb(actual)),b=luminance(bg);return {semantic:actual===expected,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
    });assert.ok(linkContrast.semantic&&linkContrast.ratio>=4.5,label+' actual history link semantic/contrast '+JSON.stringify(linkContrast));
    await capture(page,'overview-'+label);
    await history.scrollIntoViewIfNeeded();await capture(page,'overview-history-'+label);
    const editRecent=button(history,/^Редактировать операцию:/,false);
    await editRecent.click();
    const recentEditor=page.getByRole('dialog',{name:'Редактирование операции',exact:true});
    await recentEditor.waitFor({state:'visible'});
    await noOverflow(recentEditor,label+' recent editor');
    await capture(page,'overview-recent-editor-'+label);
    await button(recentEditor,'Удалить операцию').click();
    const confirmRecentDelete=button(recentEditor,'Подтвердить удаление');
    await confirmRecentDelete.scrollIntoViewIfNeeded();
    await targetSize(confirmRecentDelete,label+' transaction confirm delete');
    await noOverflow(recentEditor,label+' transaction confirmation');
    await capture(page,'overview-recent-delete-'+label);
    await button(recentEditor,'Закрыть модальное окно').click();await recentEditor.waitFor({state:'hidden'});
    assert.equal(await editRecent.evaluate(el=>document.activeElement===el),true,label+' recent editor focus return');
    const categoryCard=overview.getByTestId(mobile?'overview-categories-mobile':'overview-categories-desktop');
    const categoryRows=categoryCard.getByRole('button',{name:/^Аналитика категории:/});
    assert.equal(await categoryRows.count(),6,label+' dense category preview must stay compact');
    const countText=await categoryCard.getByTestId('overview-category-preview-count').innerText();
    const countMatch=countText.match(/^Показано 6 из (\d+)$/);
    assert.ok(countMatch&&Number(countMatch[1])>=30,label+' full active root category count missing');
    await noOverflow(categoryCard,label+' dense categories');
    await categoryCard.scrollIntoViewIfNeeded();await capture(page,'overview-categories-'+label);
    const manage=button(categoryCard,'Управление категориями');await manage.click();
    const managementPicker=page.getByRole('dialog',{name:'Выбор категории',exact:true});
    await managementPicker.waitFor({state:'visible'});const overviewCategorySearch=managementPicker.getByRole('textbox',{name:'Поиск по категориям'});
    await targetSize(overviewCategorySearch,label+' category search');await overviewCategorySearch.fill('терра-нет-категории');
    await managementPicker.getByText('Категории не найдены',{exact:true}).waitFor({state:'visible'});
    await capture(page,'overview-category-picker-empty-'+label);
    if(!mobile)await modalPointerSample(page,button(managementPicker,'Очистить поиск'),'category-clear-'+label,modalPointerResults);
    await targetSize(button(managementPicker,'Очистить поиск'),label+' clear category search');await button(managementPicker,'Очистить поиск').click();
    assert.equal(await overviewCategorySearch.inputValue(),'',label+' clear category search value');
    assert.equal(await overviewCategorySearch.evaluate(el=>document.activeElement===el),true,label+' clear category search focus');
    await managementPicker.getByText('Категории не найдены',{exact:true}).waitFor({state:'hidden'});
    await noOverflow(managementPicker,label+' category management');await capture(page,'overview-category-picker-'+label);
    await button(managementPicker,mobile?'Создать':'Создать категорию').click();
    const categoryForm=managementPicker.locator('[data-terra-create-panel]');
    await categoryForm.waitFor({state:'visible'});
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-terra-create-panel]')].every(el=>Number(getComputedStyle(el).opacity)>=.999));
    const categoryName=categoryForm.getByRole('textbox',{name:'Название категории',exact:true});
    const subcategoryName=categoryForm.getByRole('textbox',{name:'Название подкатегории',exact:true});
    for(const field of [categoryName,subcategoryName])await targetSize(field,label+' category create field');
    await categoryName.fill('QA категория — черновик');await subcategoryName.fill('QA подкатегория');
    const addSubcategory=button(categoryForm,'Добавить подкатегорию');await targetSize(addSubcategory,label+' add subcategory');await addSubcategory.click();
    const removeTag=button(categoryForm,'Удалить подкатегорию: QA подкатегория');
    await targetSize(removeTag,label+' remove tag');
    await targetSize(button(categoryForm,'Сохранить категорию'),label+' save category');
    await noOverflow(categoryForm,label+' create category');await capture(page,'overview-category-create-'+label);
    await removeTag.click();await removeTag.waitFor({state:'hidden'});
    await categoryName.focus();
    // Never submit the category draft in a visual pilot.
    await page.keyboard.press('Escape');await managementPicker.waitFor({state:'hidden'});
    assert.equal(await manage.evaluate(el=>document.activeElement===el),true,label+' category management focus return');
    const allCategories=button(categoryCard,'Все категории расходов');
    await targetSize(allCategories,label+' all categories');
    await allCategories.click();
    const categoryDialog=page.getByTestId('overview-all-categories');
    await categoryDialog.waitFor({state:'visible'});
    const allRows=categoryDialog.getByRole('button',{name:/^Операции категории:/});
    assert.equal(await allRows.count(),Number(countMatch[1]),label+' complete category list');
    await noOverflow(categoryDialog,label+' categories dialog');
    const shares=await categoryDialog.locator('[data-category-share]').allTextContents();
    assert.ok(shares.length>0&&shares.every(value=>/^(?:<1|>99|\d+(?:,\d)?)%$/.test(value)),label+' category share presentation '+JSON.stringify(shares));
    await categoryShareGeometry(allRows,label+' overview full categories');
    await dialogPartsGeometry(categoryDialog,label+' overview categories');
     await capture(page,'overview-all-categories-'+label);
    await allRows.last().scrollIntoViewIfNeeded();
    await targetSize(allRows.last(),label+' last category');
    await page.keyboard.press('Escape');
    await categoryDialog.waitFor({state:'hidden'});
    assert.equal(await allCategories.evaluate(el=>document.activeElement===el),true,label+' category focus return');
    await allCategories.click();
    await categoryDialog.waitFor({state:'visible'});
    await allRows.last().click();
    await categoryDialog.waitFor({state:'hidden'});
    const categoryDetail=page.getByTestId('transaction-drilldown');
    await categoryDetail.waitFor({state:'visible'});
    await button(categoryDetail,mobile?'Закрыть или вернуться назад':'Закрыть').click();
    await categoryDetail.waitFor({state:'hidden'});
    await chart.scrollIntoViewIfNeeded();
    await capture(page,'overview-chart-'+label);
    // Verify the exact existing drilldown path and its controls; no new route.
    await button(overview,'Аналитика всех категорий').click();
    const dialog=page.getByTestId('transaction-drilldown');
    await dialog.waitFor({state:'visible'});
    // The desktop Motion panel enters at scale .98; a visible dialog is not
    // necessarily at its final geometry. Do not relax the 44px requirement.
    await page.waitForFunction(()=>{
      const panel=document.querySelector('[data-testid="transaction-drilldown"]');
      if(!panel||!panel.getClientRects().length)return false;
      const style=getComputedStyle(panel);
      const transform=new DOMMatrixReadOnly(style.transform==='none'?undefined:style.transform);
      return Number(style.opacity)===1&&transform.isIdentity;
    },null,{timeout:4000});
    // BUD-19: capture the affected registry, not just its analytics view.
    const registryDays=dialog.locator('[data-drilldown-day]');
    await registryDays.first().waitFor({state:'visible'});
    const readRegistryDays=()=>registryDays.evaluateAll(groups=>groups.map(group=>group.getAttribute('data-drilldown-day')));
    const newest=button(dialog,'Сначала новые');
    const registryRows=dialog.locator('[data-drilldown-row]');
    const checkRegistryRows=async(name)=>{
     const rows=await registryRows.evaluateAll(items=>items.slice(0,20).map(el=>{
      const row=el.getBoundingClientRect(),title=el.querySelector('[data-drilldown-title]'),amount=el.querySelector('[data-drilldown-amount]');
      const a=amount.getBoundingClientRect(),t=title.getBoundingClientRect();
      const icon=el.querySelector('[data-terra-transaction-icon]').getBoundingClientRect(),meta=el.querySelector('[data-terra-transaction-meta]').getBoundingClientRect();
      const center=r=>(r.top+r.bottom)/2;
      return {id:el.getAttribute('data-drilldown-row'),button:el.tagName==='BUTTON',width:row.width,height:row.height,
       warm:Boolean(el.closest('[data-warm-feed-row]')),titleOverflow:title.scrollWidth>title.clientWidth+1,amountOverflow:amount.scrollWidth>amount.clientWidth+1,
       overlap:t.right>a.left+1||meta.right>a.left+1,right:a.right>row.right+1,centerDelta:Math.abs(center(icon)-(t.top+meta.bottom)/2),amountCenterDelta:Math.abs(center(a)-(t.top+meta.bottom)/2),leftInset:icon.left-row.left,rightInset:row.right-a.right};
     }));
     assert.ok(rows.length>0,name+' populated rows');
     for(const row of rows)assert.ok(row.button&&row.width>=44&&row.height>=44&&!row.titleOverflow&&!row.amountOverflow&&!row.overlap&&!row.right&&row.centerDelta<=2&&row.amountCenterDelta<=2&&row.leftInset>=(row.warm?4:7)&&row.rightInset>=(row.warm?4:7)&&Math.abs(row.leftInset-row.rightInset)<=1,name+' row geometry '+JSON.stringify(row));
    };
    const filters=dialog.getByTestId('drilldown-filters');
    const registrySearch=filters.getByRole('textbox',{name:'Поиск по операциям'});
    await targetSize(registrySearch,label+' registry search');
    const typeControls=filters.getByRole('group',{name:'Тип операций в реестре'});
    for(const filter of ['Расход','Доход']){
     const control=button(typeControls,filter);await targetSize(control,label+' '+filter);await control.click();
     assert.equal(await control.getAttribute('aria-pressed'),'true');
     await registryRows.first().waitFor({state:'visible'});
    }
    await button(typeControls,/^Все \(/,false).click();
    const registryTitle=await registryRows.first().locator('[data-drilldown-title]').innerText();
    await registrySearch.fill('терра-нет-такой-операции');
    const registryEmpty=dialog.getByTestId('drilldown-empty');
    await registryEmpty.waitFor({state:'visible'});
    assert.equal(await registryRows.count(),0,label+' unmatched registry search');
    assert.match(await registryEmpty.innerText(),/Операции не найдены/);
    await capture(page,'drilldown-registry-empty-'+label);
    const clearRegistry=button(filters,'Очистить поиск операций');await targetSize(clearRegistry,label+' registry clear');await clearRegistry.click();
    await registryRows.first().waitFor({state:'visible'});
    await registrySearch.fill(registryTitle);
    await registryRows.first().waitFor({state:'visible'});
    await clearRegistry.click();
    await registryRows.first().waitFor({state:'visible'});
    await targetSize(newest,label+' registry sort');
    await checkRegistryRows(label);
    const registryEdit=registryRows.first();
    assert.equal(await registryEdit.getAttribute('aria-label'),'Редактировать операцию: '+await registryEdit.locator('[data-drilldown-title]').innerText());
    await registryEdit.focus();
    await registryEdit.press('Enter');
    const registryEditor=page.getByRole('dialog',{name:'Редактирование операции',exact:true});
    await registryEditor.waitFor({state:'visible'});
    await button(registryEditor,'Закрыть модальное окно').click();
    await registryEditor.waitFor({state:'hidden'});
    assert.equal(await registryEdit.evaluate(el=>document.activeElement===el),true,label+' registry editor focus return');
    if(mobile){
     const summary=dialog.getByTestId('drilldown-summary');
     const analyticsEntry=button(dialog,'Аналитика и график трат');
     await registrySearch.scrollIntoViewIfNeeded();
     await targetSize(analyticsEntry,label+' analytics shortcut');
     const summaryBounds=await summary.boundingBox(),entryBounds=await analyticsEntry.boundingBox();
     assert.ok(summaryBounds&&summaryBounds.height<=280,label+' oversized mobile summary '+JSON.stringify(summaryBounds));
     assert.ok(entryBounds&&entryBounds.y+entryBounds.height<=height,label+' analytics shortcut below first viewport '+JSON.stringify(entryBounds));
     await capture(page,'drilldown-registry-start-'+label);
     await page.setViewportSize({width:320,height:740});
     await checkRegistryRows(theme+'-320');await noOverflow(dialog,theme+'-320 registry');
     await targetSize(newest,theme+'-320 registry sort');
     await newest.scrollIntoViewIfNeeded();
     await capture(page,'drilldown-registry-320-'+theme);
     await page.setViewportSize({width,height});
    }
    await newest.scrollIntoViewIfNeeded();
    await capture(page,'drilldown-registry-newest-'+label);
    const descending=await readRegistryDays();
    assert.ok(descending.length>1,label+' populated registry needs multiple days');
    assert.ok(descending.every(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)),label+' invalid local day key');
    assert.equal(new Set(descending).size,descending.length,label+' duplicate local-day groups');
    assert.deepEqual(descending,[...descending].sort().reverse(),label+' newest day order');
    await newest.click();
    const oldest=button(dialog,'Сначала старые');
    await oldest.waitFor({state:'visible'});
    assert.deepEqual(await readRegistryDays(),[...descending].reverse(),label+' oldest day order and same day set');
    await oldest.scrollIntoViewIfNeeded();
    await capture(page,'drilldown-registry-oldest-'+label);
    await oldest.click();
    await newest.waitFor({state:'visible'});
    assert.deepEqual(await readRegistryDays(),descending,label+' restored day order');
    await noOverflow(dialog,label+' drilldown registry');
    console.log('PASS BUD-19 registry local day grouping and both sort directions '+label);
    const originalRegistryIds=await registryRows.evaluateAll(rows=>rows.map(row=>row.getAttribute('data-drilldown-row')));
    const ledgerRows=(await transactionsRef.get()).docs.map(doc=>({id:doc.id,...doc.data()})).filter(row=>originalRegistryIds.includes(row.id));
    assert.equal(ledgerRows.length,originalRegistryIds.length,label+' fixture identity');
    const recipientName=row=>(row.payee||'').trim()||(row.note||'').trim()||'Без получателя';
    const candidate=ledgerRows.find(row=>row.type==='expense'&&row.amount>0&&recipientName(row)!=='Без получателя');
    assert.ok(candidate,label+' payee fixture missing');
    const selectedPayee=recipientName(candidate);
    const expectedPayeeRows=ledgerRows.filter(row=>recipientName(row)===selectedPayee);
    assert.ok(expectedPayeeRows.length<ledgerRows.length,label+' fixture needs multiple payees');
    const expectedPayeeExpense=expectedPayeeRows.filter(row=>row.type==='expense').reduce((sum,row)=>sum+Math.round(row.amount*100),0);
    const readMoneyCents=text=>Math.round(Number(text.replace(/[^\d,.-]/g,'').replace(',','.'))*100);

    await button(dialog,mobile?'Аналитика и график трат':'Аналитика и графики трат').click();
    await page.locator('[data-testid="transaction-drilldown"][data-view="analytics"]').waitFor({state:'visible'});
    if(mobile){
      const defaultGrouping=dialog.getByRole('group',{name:'Группировка аналитики'});
      assert.equal(await button(defaultGrouping,'По неделям').getAttribute('aria-pressed'),'true',label+' mobile default weekly');
      const heading=dialog.getByTestId('drilldown-analytics-heading');
      assert.ok((await heading.boundingBox()).height<=88,label+' redundant mobile analytics header');
      await targetSize(button(dialog,'Назад к операциям'),label+' compact header back');
    }
    const choosePayee=async value=>{
     if(mobile){const picker=dialog.getByRole('combobox',{name:'Получатель',exact:true});await targetSize(picker,label+' recipient selector');await picker.selectOption(value||'');}
     else{const picker=dialog.getByRole('group',{name:'Получатель',exact:true});const control=button(picker,value||'Все получатели');await targetSize(control,label+' recipient selector');await control.click();assert.equal(await control.getAttribute('aria-pressed'),'true');}
    };
    await choosePayee(selectedPayee);
    const expenseTotal=dialog.getByTestId('drilldown-expense-total');
    assert.equal(readMoneyCents(await expenseTotal.innerText()),expectedPayeeExpense,label+' recipient KPI expense');
    const scopedValues=dialog.locator('summary').filter({hasText:'Значения графика'});
    await scopedValues.click();
    const scopedChart=dialog.getByTestId('analytics-values');
    await scopedChart.waitFor({state:'visible'});
    const displayedExpense=await scopedChart.locator(':scope > button > span:nth-child(2)').allTextContents();
    assert.equal(displayedExpense.reduce((sum,value)=>sum+readMoneyCents(value),0),expectedPayeeExpense,label+' recipient chart total');
    await scopedValues.click();
    await expenseTotal.scrollIntoViewIfNeeded();await capture(page,'analytics-recipient-'+label);
    await button(dialog,mobile?'Назад к операциям':'Реестр операций').click();
    assert.deepEqual((await registryRows.evaluateAll(rows=>rows.map(row=>row.getAttribute('data-drilldown-row')))).sort(),expectedPayeeRows.map(row=>row.id).sort(),label+' registry recipient identity');
    await choosePayee(null);
    assert.deepEqual((await registryRows.evaluateAll(rows=>rows.map(row=>row.getAttribute('data-drilldown-row')))).sort(),[...originalRegistryIds].sort(),label+' registry recipient reset');
    await button(dialog,mobile?'Аналитика и график трат':'Аналитика и графики трат').click();
    console.log('PASS BUD-21 recipient scope KPI chart registry reset '+label);
    const grouping=dialog.getByRole('group',{name:'Группировка аналитики'});
    for(const period of ['По неделям','По дням']){
     const tab=button(grouping,period);await targetSize(tab,label+' analytics '+period);await tab.click();
     assert.equal(await tab.getAttribute('aria-pressed'),'true');
    }
    await noOverflow(dialog,label+' analytics dialog');
    const series=dialog.getByRole('group',{name:'Состав графика'});
    for(const name of ['Расходы','Доходы','Все']){
     const tab=button(series,name);await targetSize(tab,label+' series '+name);await tab.click();
     assert.equal(await tab.getAttribute('aria-pressed'),'true');
    }
    await noOverflow(dialog.getByTestId('drilldown-chart'),label+' shared chart');
    await axisFits(dialog.getByTestId('drilldown-chart'),label+' analytics');
    if(mobile){
      const scroll=dialog.getByRole('region',{name:'Дневной график',exact:true});
      const plot=dialog.getByTestId('drilldown-chart');
      for(const width of [390,320]){
        await page.setViewportSize({width,height:width===320?740:844});
        await scroll.scrollIntoViewIfNeeded();
        await plot.locator('.recharts-bar-rectangle path').first().waitFor({state:'attached'});
        const geometry=await scroll.evaluate(el=>{
          const plot=el.querySelector('[data-testid="drilldown-chart"]');
          const bars=[...plot.querySelectorAll('.recharts-bar-rectangle path')].map(node=>node.getBoundingClientRect()).filter(box=>box.height>2);
          return {clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,plotWidth:plot.getBoundingClientRect().width,barWidths:bars.map(box=>box.width)};
        });
        assert.ok(geometry.scrollWidth>geometry.clientWidth+100,label+' daily scroll missing '+width);
        assert.ok(geometry.barWidths.length>0&&geometry.barWidths.every(w=>w>=6),label+' unreadable daily bars '+JSON.stringify(geometry));
        await noOverflow(dialog,label+' daily outer dialog '+width);
        await axisFits(plot,label+' daily axes '+width);
        await scroll.focus();
        await scroll.evaluate(el=>el.scrollTo({left:0,behavior:'instant'}));
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(()=>document.querySelector('[data-testid="drilldown-chart-scroll"]').scrollLeft>0);
        // Wait for native keyboard scroll animation to settle before repositioning.
        await scroll.evaluate(async el=>{
          let last=el.scrollLeft,stable=0;
          for(let frame=0;frame<120&&stable<8;frame++){
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const now=el.scrollLeft;stable=now===last?stable+1:0;last=now;
          }
          if(stable<8)throw Error('Keyboard scrolling did not settle');
          el.blur();
          el.scrollTo({left:el.scrollWidth,behavior:'instant'});
        });
        const end=await scroll.evaluate(el=>el.scrollLeft+el.clientWidth>=el.scrollWidth-2);
        assert.ok(end,label+' last daily bars not reachable '+width);
        await capture(page,'analytics-daily-end-'+label+'-'+width);
        await scroll.evaluate(el=>el.scrollTo({left:0,behavior:'instant'}));
        await page.waitForFunction(()=>document.querySelector('[data-testid="drilldown-chart-scroll"]').scrollLeft===0);
        const readVisibleAxis=()=>scroll.evaluate(el=>{
          const left=el.getBoundingClientRect().left+el.clientLeft,right=left+el.clientWidth;
          const ticks=[...el.querySelectorAll('[data-terra-money-tick]')];
          return el.scrollLeft===0&&ticks.length>=2&&ticks.every(tick=>{const box=tick.getBoundingClientRect();return box.left>=left-.5&&box.right<=right+.5;});
        });
        assert.ok(await readVisibleAxis(),label+' Y-axis clipped at daily scroll start '+width);
        await capture(page,'analytics-daily-start-'+label+'-'+width);
        assert.ok(await readVisibleAxis(),label+' Y-axis moved during capture '+width);
      }
      await page.setViewportSize({width:390,height:844});
      await button(grouping,'По неделям').click();
      const weeklyScroll=dialog.getByTestId('drilldown-chart-scroll');
      const expectedWeeklyTicks=(await dialog.getByTestId('analytics-values').locator(':scope > button > span:first-child').allTextContents()).map(value=>value.split(' ')[0]);
      assert.ok(expectedWeeklyTicks.length>=4&&expectedWeeklyTicks.length<=5,label+' weekly fixture buckets');
      for(const width of [390,320]){
        await page.setViewportSize({width,height:width===320?740:844});
        await weeklyScroll.scrollIntoViewIfNeeded();
        try{
          await page.waitForFunction(({width,expected})=>{
            const el=document.querySelector('[data-testid="drilldown-chart-scroll"]');
            const ticks=[...(el?.querySelectorAll('[data-terra-period-tick]')||[])];
            const svg=ticks[0]?.ownerSVGElement;
            return window.innerWidth===width&&svg&&Math.abs(svg.getBoundingClientRect().width-el.clientWidth)<2&&ticks.map(tick=>tick.textContent).join('|')===expected.join('|');
          },{width,expected:expectedWeeklyTicks},{timeout:10000});
        }catch(error){
          console.error('BUD-22 WEEKLY DIAGNOSTIC '+JSON.stringify({width,expected:expectedWeeklyTicks,actual:await weeklyScroll.evaluate(el=>({clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,scrollLeft:el.scrollLeft,ticks:[...el.querySelectorAll('[data-terra-period-tick]')].map(t=>({text:t.textContent,rect:t.getBoundingClientRect().toJSON()})),svgs:[...el.querySelectorAll('svg')].map(s=>({class:s.getAttribute('class'),width:s.getBoundingClientRect().width,text:s.textContent?.slice(0,160)}))}))}));
          await capture(page,'analytics-weekly-diagnostic-'+label+'-'+width);
          throw error;
        }
        assert.ok(await weeklyScroll.evaluate(el=>el.scrollWidth<=el.clientWidth+2),label+' weekly chart should fit '+width);
        const tickGeometry=await weeklyScroll.evaluate(el=>{
          const left=el.getBoundingClientRect().left+el.clientLeft,right=left+el.clientWidth;
          const rects=[...el.querySelectorAll('[data-terra-period-tick]')].map(tick=>tick.getBoundingClientRect());
          return rects.every((box,i)=>box.left>=left-.5&&box.right<=right+.5&&(!i||rects[i-1].right<=box.left+.5));
        });
        assert.ok(tickGeometry,label+' weekly tick labels clipped or overlapping '+width);
        await capture(page,'analytics-weekly-fit-'+label+(width===320?'-320':''));
        const kpis=dialog.getByTestId('analytics-kpi-grid');
        await kpis.scrollIntoViewIfNeeded();
        const layout=await kpis.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
        assert.equal(layout,width===320?1:2,label+' analytics KPI columns '+width);
        for(const id of ['analytics-daily-amount','analytics-income-amount']){
          const amount=dialog.getByTestId(id);
          const geometry=await amount.evaluate(el=>({height:el.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(el).lineHeight),client:el.clientWidth,scroll:el.scrollWidth,text:el.innerText}));
          assert.ok(geometry.height<=geometry.lineHeight+1&&geometry.scroll<=geometry.client+1,label+' KPI amount wrapped or clipped '+width+' '+JSON.stringify(geometry));
        }
        await capture(page,'analytics-kpis-'+label+'-'+width);
      }
      await page.setViewportSize({width:390,height:844});
      console.log('PASS BUD-22 mobile daily readable bars and reachable month at 390/320 '+label);
    }
    // Preserve independent hover/touch checks on the full weekly chart on mobile.
    if(mobile){
      const weekly=button(grouping,'По неделям');
      await weekly.click();
      assert.equal(await weekly.getAttribute('aria-pressed'),'true',label+' weekly selected');
      // Independent data-layer check before inspecting the SVG.
      const values=dialog.locator('summary').filter({hasText:'Значения графика'});
      await values.click();
      const table=dialog.getByTestId('analytics-values');
      await table.waitFor({state:'visible'});
      const rows=await table.locator(':scope > button').evaluateAll(nodes=>nodes.map(node=>[...node.querySelectorAll(':scope > span')].map(span=>span.textContent||'')));
      console.log('BUD-21 WEEKLY VALUES '+label+' '+JSON.stringify(rows));
      assert.ok(rows.length>=4&&rows.length<=5,label+' weekly bucket count');
      assert.ok(rows[0][0].startsWith('1–7 '),label+' weekly first bucket');
      assert.equal(rows.reduce((sum,row)=>sum+readMoneyCents(row[1]),0),ledgerRows.filter(row=>row.type==='expense').reduce((sum,row)=>sum+Math.round(row.amount*100),0),label+' weekly expense sum');
      assert.equal(rows.reduce((sum,row)=>sum+readMoneyCents(row[2]),0),ledgerRows.filter(row=>row.type==='income').reduce((sum,row)=>sum+Math.round(row.amount*100),0),label+' weekly income sum');
      await values.click();
    }
    const analyticsPlot=dialog.getByTestId('drilldown-chart');
    const analyticsBar=await checkBarHighlight(page,analyticsPlot,'analytics-'+label,{weekly:mobile});
    if(mobile){await page.mouse.move(0,0);await tapChartPoint(page,analyticsBar);await assertChartVisualFocus(analyticsPlot,'analytics-touch-'+label);await capture(page,'analytics-touch-'+label);}
    else await page.mouse.click(analyticsBar.x+analyticsBar.width/2,analyticsBar.y+analyticsBar.height/2);
    const analyticsReadout=dialog.getByTestId('analytics-chart-readout');
    await page.mouse.move(0,0);
    assert.equal(await analyticsReadout.getAttribute('data-selected'),'true',label+' tap/click selection not retained');
    await button(series,'Расходы').click();
    assert.equal(await analyticsReadout.getAttribute('data-selected'),'false',label+' stale series selection');
    await button(series,'Все').click();
    if(mobile)await button(grouping,'По дням').click();
    const analyticsValues=dialog.locator('summary').filter({hasText:'Значения графика'});await analyticsValues.click();
    const valueRows=dialog.getByTestId('analytics-values');
    await valueRows.waitFor({state:'visible'});
    const firstValue=valueRows.getByRole('button').first();
    await firstValue.focus();await page.keyboard.press('Enter');
    assert.equal(await firstValue.getAttribute('aria-pressed'),'true',label+' keyboard point selection');
    await page.keyboard.press('Enter');
    assert.equal(await firstValue.getAttribute('aria-pressed'),'false',label+' keyboard selection reset');
    await analyticsValues.click();
    const merchant=dialog.getByRole('searchbox',{name:'Поиск магазина или получателя'});
    const categoryToggle=dialog.getByTestId('analytics-category-toggle').first();
    await categoryToggle.click();
    assert.equal(await categoryToggle.getAttribute('aria-expanded'),'true');
    const payeeRow=dialog.getByTestId('analytics-payee-row').first();
    await payeeRow.waitFor({state:'visible'});
    const payeeName=await payeeRow.locator('p').first().innerText();
    await merchant.fill(payeeName);
    await dialog.getByTestId('analytics-payee-row').first().waitFor({state:'visible'});
    const matching=ledgerRows.filter(row=>row.type==='expense'&&row.amount>0&&recipientName(row).toLocaleLowerCase('ru-RU').includes(payeeName.trim().toLocaleLowerCase('ru-RU')));
    assert.equal(readMoneyCents(await dialog.getByTestId('analytics-search-total').innerText()),matching.reduce((sum,row)=>sum+Math.round(row.amount*100),0),label+' merchant matching sum');
    const matchedGroup=dialog.getByTestId('analytics-category-toggle').first();
    assert.equal(await matchedGroup.getAttribute('aria-expanded'),'true',label+' search expands results');
    await matchedGroup.click();
    assert.equal(await matchedGroup.getAttribute('aria-expanded'),'false',label+' first click collapses auto-expanded result');
    await matchedGroup.click();
    assert.equal(await matchedGroup.getAttribute('aria-expanded'),'true',label+' result reopens');
    await merchant.fill('терра-нет-такого-получателя');
    await dialog.getByText('Ничего не найдено',{exact:true}).waitFor({state:'visible'});
    await dialog.getByRole('button',{name:'Очистить поиск получателя',exact:true}).click();
    assert.equal(await merchant.inputValue(),'',label+' clear search');
    assert.equal(await merchant.evaluate(el=>document.activeElement===el),true,label+' search focus restored');
    assert.equal(await dialog.getByTestId('analytics-search-total').count(),0,label+' stale search total');
    await noOverflow(dialog,label+' merchant search');
    await capture(page,'analytics-'+label);
    await dialog.getByTestId('drilldown-chart').scrollIntoViewIfNeeded();
    await capture(page,'analytics-chart-'+label);
    await button(dialog,mobile?'Назад к операциям':'Реестр операций').click();
    await button(dialog,mobile?'Закрыть или вернуться назад':'Закрыть').click();
    await dialog.waitFor({state:'hidden'});
    // Privacy is the existing personal setting, not a local mock.
    const hide=button(globalHeader,'Скрыть суммы');await hide.click();
    await chart.getByText('График скрыт в режиме приватности',{exact:true}).waitFor({state:'visible'});
    assert.equal(await chart.locator('.recharts-wrapper').count(),0);
    if(await daily.isVisible()){
     assert.equal(await daily.getByRole('progressbar').count(),0,label+' private daily progress visible');
     assert.equal(await daily.getByTestId('overview-daily-live-status').textContent(),'',label+' private amounts announced');
     const privateDailyValues=await daily.locator('dl dd').allTextContents();
     assert.equal(privateDailyValues.length,2,label+' private daily metrics missing');
     for(const value of privateDailyValues)assert.equal(value,'••••••',label+' daily amount visible in privacy mode');
    }
    await button(overview,'Аналитика всех категорий').click();
    await dialog.waitFor({state:'visible'});
    await dialog.locator('[data-drilldown-amount]').first().waitFor({state:'visible'});
    const privateAmounts=await dialog.locator('[data-drilldown-amount]').allTextContents();
    assert.ok(privateAmounts.length>0&&privateAmounts.every(value=>value==='•••'),label+' registry amount exposed in privacy mode');
    await button(dialog,mobile?'Аналитика и график трат':'Аналитика и графики трат').click();
    await dialog.getByText('График скрыт в режиме приватности',{exact:true}).waitFor({state:'visible'});
    assert.equal(await dialog.getByTestId('drilldown-chart').count(),0);
    assert.equal(await dialog.getByTestId('analytics-peak').count(),0);
    assert.equal(await dialog.getByRole('searchbox',{name:'Поиск магазина или получателя'}).count(),0);
    await button(dialog,mobile?'Назад к операциям':'Реестр операций').click();
    await button(dialog,mobile?'Закрыть или вернуться назад':'Закрыть').click();
    await dialog.waitFor({state:'hidden'});
    await button(globalHeader,'Показать суммы').click();
    await chart.getByText('График скрыт в режиме приватности',{exact:true}).waitFor({state:'hidden'});
    console.log('PASS TERRA V2 PILOT '+label+' overview/analytics, period, targets, chart geometry and privacy');
    // Budget uses the exact same populated family and selected month.
    completed.push({section:'overview',label});
    });
    if(selected.has('budget'))await sectionCase('budget',async()=>{
    await clickIslandRoute(page,'Бюджет');
    const budget=page.locator('[data-tab-panel="budget"]');
    const metrics=budget.getByTestId(mobile?'budget-metrics-mobile':'budget-metrics-desktop');
    await metrics.waitFor({state:'visible'});
    await noOverflow(metrics,label+' budget summary');
    assert.equal(await budget.getByRole('group',{name:'Разделы бюджета'}).count(),0,label+' removed shortcuts');
    for(const name of ['budget-month-totals','budget-today-metrics']){
     const block=metrics.getByTestId(name);
     await block.waitFor({state:'visible'});
     await noOverflow(block,label+' '+name);
    }
    const calendar=budget.getByTestId(mobile?'budget-calendar-mobile':'budget-calendar-desktop');
    assert.equal(await calendar.getByRole('group',{name:'Масштаб календаря расходов'}).count(),0,label+' monthly-only calendar');
    if(mobile){
     const scrollRegion=calendar.getByTestId('budget-calendar-grid-scroll');
     const horizontalOverflow=await scrollRegion.evaluate(el=>el.scrollWidth>el.clientWidth+1);
     assert.equal(await calendar.locator('.terra-budget-calendar-scroll-hint').isVisible(),horizontalOverflow,label+' calendar scroll hint matches actual overflow');
    }
    const dayCells=calendar.locator('[aria-label^="Выбрать "][aria-pressed]');
    for(const cell of await dayCells.all())await targetSize(cell,label+' calendar date');
    const netBadges=await calendar.locator('[data-budget-calendar-amount]').evaluateAll(nodes=>nodes.map(el=>({text:el.textContent,width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,scrollHeight:el.scrollHeight})));
    assert.ok(netBadges.length>=28,label+' missing daily net badges');
    for(const badge of netBadges)assert.ok(badge.scrollWidth<=badge.width+1&&badge.scrollHeight<=badge.height+1,label+' clipped calendar amount '+JSON.stringify(badge));
    await calendar.scrollIntoViewIfNeeded();await capture(page,'budget-calendar-month-'+label);
    const dateChoice=calendar.locator('[aria-label^="Выбрать 1 "][aria-pressed]').first();
    const secondDate=calendar.locator('[aria-label^="Выбрать 2 "][aria-pressed]').first();
    for(const choice of [dateChoice,secondDate,dateChoice]){
     await choice.scrollIntoViewIfNeeded();
     const before=await choice.evaluate(el=>el.getBoundingClientRect().top);
     await choice.click();
     assert.equal(await choice.getAttribute('aria-pressed'),'true');
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     const after=await choice.evaluate(el=>el.getBoundingClientRect().top);
     assert.ok(Math.abs(after-before)<=2,label+' calendar moved after selecting day: '+JSON.stringify({before,after}));
    }
    await capture(page,'budget-calendar-stable-'+label);
    const selectedDayHistory=budget.getByTestId(mobile?'budget-history-mobile':'budget-history-desktop');
    for(const row of await selectedDayHistory.locator('[data-history-row]').all()){
     const metadata=await row.locator('[data-history-title]+span').innerText();
     assert.doesNotMatch(metadata,/\b\d{2}:\d{2}\b/,label+' transaction time must not be shown');
    }
    await button(budget,mobile?'Операции за выбранный день':'Операции за день').click();
    const budgetDay=page.getByTestId('terra-day-detail');
    await budgetDay.waitFor({state:'visible'});
    await dialogPartsGeometry(budgetDay,label+' day detail',true);
    await capture(page,'budget-day-details-'+label);
    await button(budgetDay,/Добавить операцию/,false).click();
    const budgetEditor=page.getByRole('dialog',{name:'Новая операция',exact:true});
    await budgetEditor.waitFor({state:'visible'});
    const expectedBudgetDate=await page.evaluate(()=>{const date=new Date();return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-01';});
    assert.equal(await budgetEditor.locator('[aria-label="Дата операции"]').inputValue(),expectedBudgetDate,label+' wrong date from Budget day details');
    await targetSize(budgetEditor.getByRole('textbox',{name:'Название в истории'}),label+' transaction name field');
    const ruleSwitch=budgetEditor.getByRole('checkbox',{name:'Запомнить правило',exact:true});
    await targetSize(ruleSwitch.locator('..'),label+' transaction rule switch');
    await noOverflow(budgetEditor,label+' transaction editor');
    await dialogPartsGeometry(budgetEditor,label+' transaction editor',true);
    await capture(page,'budget-day-editor-'+label);
    if(mobile){
     const nameField=budgetEditor.getByRole('textbox',{name:'Название в истории'}),oldName=await nameField.inputValue();
     await nameField.fill('QA несохранённый черновик');
     try{
      await page.setViewportSize({width,height:520});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      await dialogPartsGeometry(budgetEditor,label+' short transaction editor',true);
      assert.equal(await nameField.inputValue(),'QA несохранённый черновик');
      for(const action of ['Отмена','Добавить операцию']){
       const control=budgetEditor.locator('[data-terra-dialog-footer]').getByRole('button',{name:action,exact:true});
       await targetSize(control,label+' short editor '+action);
       assert.ok(await control.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),label+' short editor covered '+action);
      }
      await capture(page,'budget-day-editor-short-'+label);
     }finally{await page.setViewportSize({width,height});await nameField.fill(oldName);}
    }
    await page.keyboard.press('Escape');
    await budgetEditor.waitFor({state:'hidden'});
    await budgetDay.waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await budgetDay.waitFor({state:'hidden'});

    await metrics.scrollIntoViewIfNeeded();await capture(page,'budget-summary-'+label);
    const budgetHistory=budget.getByTestId(mobile?'budget-history-mobile':'budget-history-desktop');
    const controls=budgetHistory.getByTestId('budget-history-controls');
    assert.equal(await controls.locator('.terra-history-filters').count(),0,label+' filters initially collapsed');
    const filterToggle=controls.getByRole('button',{name:/^Фильтры/});await targetSize(filterToggle,label+' filter toggle');await filterToggle.click();
    const filterGeometry=await controls.evaluate(el=>{
     const search=el.querySelector('input[type="search"]');
     const filters=el.querySelector('.terra-history-filters');
     const select=filters.querySelector('select');
     const s=search.getBoundingClientRect(),f=filters.getBoundingClientRect(),v=select.getBoundingClientRect();
     const sameRow=Math.min(s.bottom,f.bottom)-Math.max(s.top,f.top)>1;
     return {sameRow,delta:Math.abs(s.bottom-v.bottom)};
    });
    if(filterGeometry.sameRow)assert.ok(filterGeometry.delta<=1,label+' history filter bottom alignment '+JSON.stringify(filterGeometry));
    const historyPeriod=controls.getByRole('group',{name:'Период истории операций'});
    await button(historyPeriod,'Весь месяц').click();
    const budgetRows=budgetHistory.locator('[data-history-row]');
    assert.equal(await budgetRows.count(),20,label+' initial month history window');
    const firstIds=await budgetRows.evaluateAll(nodes=>nodes.map(el=>el.dataset.historyRow));
    const groups=budgetHistory.locator('[data-budget-history-group]');
    assert.ok(await groups.count()>0,label+' missing history date groups');
    assert.equal(await budgetHistory.locator('[data-budget-history-date]').count(),await groups.count());
    const dateKeys=await groups.evaluateAll(nodes=>nodes.map(el=>el.dataset.budgetHistoryGroup));
    assert.deepEqual(dateKeys,[...new Set(dateKeys)].sort().reverse(),label+' duplicate or unordered date groups');
    const totalText=await controls.getByRole('status').innerText();
    assert.ok(Number(totalText.split(' из ')[0])>=500,label+' month history dataset too small');
    const rowsGeometry=await budgetRows.evaluateAll(rows=>rows.map(row=>{
      const a=row.querySelector('[data-terra-transaction-title]').getBoundingClientRect(),b=row.querySelector('[data-terra-transaction-amount]').getBoundingClientRect(),r=row.getBoundingClientRect();
      const icon=row.querySelector('[data-terra-transaction-icon]').getBoundingClientRect(),meta=row.querySelector('[data-terra-transaction-meta]').getBoundingClientRect(),center=r=>(r.top+r.bottom)/2;
      return {titleRight:Math.max(a.right,meta.right),amountLeft:b.left,amountRight:b.right,rowRight:r.right,centerDelta:Math.abs(center(icon)-(a.top+meta.bottom)/2),amountCenterDelta:Math.abs(center(b)-(a.top+meta.bottom)/2),leftInset:icon.left-r.left,rightInset:r.right-b.right};
    }));
    for(const row of rowsGeometry){
     assert.ok(row.titleRight<=row.amountLeft+1,label+' history content overlaps sum');
     assert.ok(row.centerDelta<=2&&row.amountCenterDelta<=2,label+' history icon and amount centered on title group '+JSON.stringify(row));
     assert.ok(row.leftInset>=7&&row.rightInset>=7,label+' history row inset '+JSON.stringify(row));
     assert.ok(Math.abs(row.rowRight-row.amountRight-(rowsGeometry[0].rowRight-rowsGeometry[0].amountRight))<=1,label+' history sum alignment');
    }
    // Exercise the common row in the actual visible layout, not merely its source syntax.
    const firstHistoryRow=budgetRows.first();
    const rowTitle=await firstHistoryRow.locator('[data-history-title]').innerText();
    assert.equal(await firstHistoryRow.getAttribute('aria-label'),'Редактировать операцию: '+rowTitle,label+' accessible history name');
    assert.equal(await firstHistoryRow.evaluate(el=>el.tagName==='BUTTON'&&el.tabIndex===0),true,label+' history keyboard target');
    await firstHistoryRow.focus();
    await firstHistoryRow.press('Enter');
    const historyEditor=page.getByRole('dialog',{name:'Редактирование операции',exact:true});
    await historyEditor.waitFor({state:'visible'});
    await button(historyEditor,'Закрыть модальное окно').click();
    await historyEditor.waitFor({state:'hidden'});
    assert.equal(await firstHistoryRow.evaluate(el=>document.activeElement===el),true,label+' history editor focus return');
    const historySearch=controls.getByRole('searchbox',{name:'Поиск по истории операций'});
    await historySearch.fill('terra-no-matching-history-91763');
    assert.equal(await budgetRows.count(),0,label+' unmatched history search');
    await controls.getByRole('button',{name:'Сбросить фильтры истории'}).click();
    assert.deepEqual(await budgetRows.evaluateAll(nodes=>nodes.map(el=>el.dataset.historyRow)),firstIds,label+' reset restores history');
    const historyType=controls.getByRole('combobox',{name:'Тип операций в истории'});
    const firstType=await budgetRows.first().getAttribute('data-history-type');
    assert.ok(['income','expense'].includes(firstType));
    await historyType.selectOption(firstType);
    const filteredTypes=await budgetRows.evaluateAll(nodes=>nodes.map(el=>el.dataset.historyType));
    assert.ok(filteredTypes.length>0&&filteredTypes.every(type=>type===firstType),label+' history type filter');
    await controls.getByRole('button',{name:'Сбросить фильтры истории'}).click();
    assert.deepEqual(await budgetRows.evaluateAll(nodes=>nodes.map(el=>el.dataset.historyRow)),firstIds,label+' type reset restores history');
    await controls.scrollIntoViewIfNeeded();await capture(page,'budget-month-history-'+label);
    const more=button(budgetHistory,/^Показать ещё /,false);
    await targetSize(more,label+' history next page');await more.click();
    assert.equal(await budgetRows.count(),40,label+' expanded month history window');
    assert.deepEqual((await budgetRows.evaluateAll(nodes=>nodes.map(el=>el.dataset.historyRow))).slice(0,20),firstIds);
    await button(historyPeriod,/^День ·/,false).click();
    const budgetAll=button(budget,'Все категории расходов');
    await targetSize(budgetAll,label+' budget full categories');await budgetAll.scrollIntoViewIfNeeded();
    const categoryPreview=visible(budget.getByTestId('budget-category-rows'));
    const previewRows=categoryPreview.locator('[data-budget-category-row]');
    assert.equal(await previewRows.count(),6,label+' preview category count');
    await noOverflow(categoryPreview,label+' category preview');
    for(const row of await previewRows.all()){
      await targetSize(row,label+' category preview target');
      const name=await row.locator('[data-budget-category-name]').innerText();
      assert.equal(await row.getAttribute('aria-label'),'Аналитика категории: '+name);
      const geometry=await row.evaluate(el=>{
       const a=el.querySelector('[data-budget-category-name]').getBoundingClientRect();
       const b=el.querySelector('[data-budget-category-money]').getBoundingClientRect();
       const verticalOverlap=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
       const horizontalOverlap=Math.min(a.right,b.right)-Math.max(a.left,b.left)>1;
       return {verticalOverlap,horizontalOverlap};
      });
      const {verticalOverlap,horizontalOverlap}=geometry;
      assert.ok(!(verticalOverlap&&horizontalOverlap),label+' category name overlaps money');
    }
    await categoryShareGeometry(previewRows,label+' budget preview');
    await capture(page,'budget-category-preview-'+label);
    await budgetAll.click();
    const budgetCategories=page.getByTestId('budget-all-categories');
    await budgetCategories.waitFor({state:'visible'});
    const categoryItems=budgetCategories.locator('[data-category-id]');
    assert.ok(await categoryItems.count()>=30,label+' budget active root categories');
    await noOverflow(budgetCategories,label+' budget all categories');
    {
    const shares=await budgetCategories.locator('[data-category-share]').allTextContents();
    assert.ok(shares.length>0&&shares.every(value=>/^(?:<1|>99|\d+(?:,\d)?)%$/.test(value)),label+' category share presentation '+JSON.stringify(shares));
    }
    await categoryShareGeometry(categoryItems,label+' budget full categories');
    await dialogPartsGeometry(budgetCategories,label+' budget categories');
     await capture(page,'budget-all-categories-'+label);
    await categoryItems.last().scrollIntoViewIfNeeded();
    await targetSize(categoryItems.last(),label+' budget last category');
    await page.keyboard.press('Escape');
    await budgetCategories.waitFor({state:'hidden'});
    assert.equal(await budgetAll.evaluate(el=>document.activeElement===el),true,label+' budget categories focus return');
    const planning=visible(budget.getByTestId('budget-planning'));
    const limitAdd=button(planning,'+ Лимит');
    await targetSize(limitAdd,label+' add limit');await limitAdd.click();
    const limitCategory=planning.getByRole('combobox',{name:'Категория',exact:true});
    const limitOptions=await limitCategory.locator('option').evaluateAll(nodes=>nodes.map(el=>el.value).filter(Boolean));
    assert.ok(limitOptions.length>0,label+' limit category options');
    await limitCategory.selectOption(limitOptions[0]);
    const limitInput=planning.getByRole('textbox',{name:/Лимит в месяц/});
    await targetSize(limitInput,label+' limit amount');
    await limitInput.fill('12.345');
    await button(planning,'Сохранить лимит').click();
    await planning.getByRole('alert').filter({hasText:'Укажите положительный лимит с точностью до копейки.'}).waitFor({state:'visible'});
    await noOverflow(planning,label+' invalid limit form');
    await capture(page,'budget-limit-invalid-'+label);
    await button(planning,'Закрыть').click();
    assert.equal(await limitInput.count(),0,label+' limit cancel did not close');
    const paymentList=budget.getByTestId(mobile?'budget-payments-mobile':'budget-payments-desktop');
    await paymentList.scrollIntoViewIfNeeded();
    await noOverflow(paymentList,label+' payment list');
    const paymentAmounts=await paymentList.locator('[data-payment-amount]').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().right));
    assert.ok(paymentAmounts.every(x=>Math.abs(x-paymentAmounts[0])<=1),label+' payment amount axes');
    await capture(page,'budget-payment-list-'+label);
    const paymentAdd=button(budget,'Добавить обязательный платёж');
    await paymentAdd.click();
    const payment=page.getByTestId('terra-mandatory-dialog');
    await payment.waitFor({state:'visible'});
    await noOverflow(payment,label+' Budget payment editor');
    const memberButtons=payment.getByRole('group',{name:'Кто платит?'}).getByRole('button');
    assert.ok(await memberButtons.count()>=2,label+' payer choices');
    for(const option of await memberButtons.all()){
     await targetSize(option,label+' payer target');
     const name=option.locator('[data-payment-member-name]');
     assert.ok(await name.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' payer name clipped');
    }
    await memberButtons.last().click();assert.equal(await memberButtons.last().getAttribute('aria-pressed'),'true');
    await capture(page,'budget-payment-editor-'+label);
    await page.keyboard.press('Escape');
    await payment.waitFor({state:'hidden'});
    await clickIslandRoute(page,'Фокус');
    console.log('PASS TERRA BUDGET PILOT '+label+' summary, all shortcuts, month history 20/40, full categories, focus');
    completed.push({section:'budget',label});
    });
    if(selected.has('plans'))await sectionCase('plans',async()=>{
    await clickIslandRoute(page,'Планы');
    const plans=page.locator('[data-tab-panel="plans"]');
    const scroll=plans.getByTestId('plans-scroll-container');
    const views=plans.getByRole('combobox',{name:'Вид календаря',exact:true});
    await views.waitFor({state:'visible'});
    await targetSize(views,label+' calendar view');
    await noOverflow(scroll,label+' plans');
    const participants=plans.getByRole('combobox',{name:'Участник планов',exact:true});
    await noOverflow(participants,label+' participants');await targetSize(participants,label+' participant');
    const options=await participants.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value));
    if(!mobile&&options.length>1){
      const id=options.find(id=>id!=='all'),original=page.viewportSize();
      assert.ok(id);await participants.selectOption(id);
      await page.setViewportSize({width:390,height:844});
      await participants.waitFor({state:'visible'});
      assert.equal(await participants.inputValue(),id,label+' participant retained on mobile');
      await page.setViewportSize(original);
      await participants.waitFor({state:'visible'});
      assert.equal(await participants.inputValue(),id,label+' participant retained on desktop');
      await participants.selectOption('all');
    }
    const toolbar=plans.getByTestId('plans-period-toolbar');
    await noOverflow(toolbar,label+' compact period toolbar');
    assert.equal(await toolbar.locator('select').count(),2,label+' compact calendar controls');
    await scroll.evaluate(el=>{el.scrollTop=0;});
    const weekdayHeading=plans.getByTestId('plans-weekday-heading');
    const weekdayLabels=weekdayHeading.locator(':scope > *');
    assert.equal(await weekdayLabels.count(),7,label+' calendar weekday count');
    for(const weekday of await weekdayLabels.all()){
     const contrast=await weekday.evaluate(el=>{
      const rgb=value=>value.match(/[\d.]+/g).map(Number);
      const luminance=channels=>channels.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
      const foreground=rgb(getComputedStyle(el).color);
      let parent=el,background;
      while(parent){
       const color=rgb(getComputedStyle(parent).backgroundColor);
       if(color.length===3||color[3]===1){background=color;break;}
       parent=parent.parentElement;
      }
      if(!background||foreground.length!==3)return 0;
      const a=luminance(foreground),b=luminance(background);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
     });
     assert.ok(contrast>=4.5,label+' unreadable weekday '+await weekday.innerText()+' contrast '+contrast);
    }
    await capture(page,'plans-month-'+label);
    if(!mobile){
     const previous=plans.getByTestId('plans-month-grid').locator('.terra-calendar-day-select[aria-pressed="true"]');
     const unselected=plans.getByTestId('plans-month-grid').locator('[data-current-month="true"] .terra-calendar-day-select[aria-pressed="false"]').first();
     assert.ok(await unselected.isVisible(),label+' native calendar date');
     const nextLabel=await unselected.getAttribute('aria-label');
     assert.ok(nextLabel);
     const next=plans.getByTestId('plans-month-grid').getByRole('button',{name:nextLabel,exact:true});
     await targetSize(next,label+' native calendar date');
     const oldLabel=await previous.count()===1?await previous.getAttribute('aria-label'):null;
     await next.focus();await next.press('Enter');
     assert.equal(await next.getAttribute('aria-pressed'),'true',label+' keyboard date selection');
     if(oldLabel)await plans.getByRole('button',{name:oldLabel,exact:true}).click();
    }
    const selectedDay=plans.getByTestId('plans-selected-day');
    if(mobile){
     const jump=button(plans,/^События дня \(/,false);
     await targetSize(jump,label+' selected day shortcut');await jump.click();
     assert.equal(await selectedDay.evaluate(el=>document.activeElement===el),true,label+' selected day focus');
     assert.ok(await scroll.evaluate(el=>el.scrollTop>0),label+' selected day did not scroll');
    }else await selectedDay.scrollIntoViewIfNeeded();
    assert.ok(!(await selectedDay.innerText()).includes('(+2 дн.)')&&!(await selectedDay.innerText()).includes('(+4 дн.)'),label+' fixture duration leaked as multiple days');
    await capture(page,'plans-selected-day-'+label);
    for(const mode of ['week','day','list']){
     await views.selectOption(mode);
     assert.equal(await views.inputValue(),mode);
     await views.scrollIntoViewIfNeeded();await noOverflow(scroll,label+' '+mode);await capture(page,'plans-'+mode+'-'+label);
    }
    await views.selectOption('month');
    const add=button(plans,'Добавить событие');await add.click();
    const editor=page.getByRole('dialog',{name:'Новый план'});
    await editor.waitFor({state:'visible'});
    await noOverflow(editor,label+' event editor');
    const titleInput=editor.locator('#event-title-input');
    const noteInput=editor.getByRole('textbox',{name:'Заметка или место встречи'});
    for(const field of [titleInput,noteInput]){
     await targetSize(field,label+' event text input');
     const colors=await field.evaluate(el=>{
      const style=getComputedStyle(el),placeholder=getComputedStyle(el,'::placeholder');
      return {bg:style.backgroundColor,fg:style.color,placeholder:placeholder.color};
     });
     const luminance=color=>{
      const rgb=color.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
      return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
     };
     const contrast=(a,b)=>{const [high,low]=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (high+.05)/(low+.05);};
     assert.ok(contrast(colors.bg,colors.fg)>=4.5,label+' unreadable editor text '+JSON.stringify(colors));
     assert.ok(contrast(colors.bg,colors.placeholder)>=4.5,label+' unreadable editor placeholder '+JSON.stringify(colors));
    }
    const recurrenceInput=editor.getByLabel('Повторять',{exact:true});
    const recurrenceHandle=await recurrenceInput.elementHandle();
    const titleBeforeRecurrence=await titleInput.evaluate((el,recurrence)=>Boolean(el.compareDocumentPosition(recurrence)&Node.DOCUMENT_POSITION_FOLLOWING),recurrenceHandle);
    await recurrenceHandle.dispose();
    assert.ok(titleBeforeRecurrence,label+' title must precede recurrence controls');
    await targetSize(recurrenceInput,label+' recurrence selector');
    await button(editor,'+ Своё').click();
    const reminderValue=editor.getByLabel('Количество для напоминания',{exact:true});
    const reminderUnit=editor.getByLabel('Единица времени напоминания',{exact:true});
    const reminderClose=button(editor,'Закрыть настройку напоминания');
    for(const field of [reminderValue,reminderUnit,reminderClose])await targetSize(field,label+' reminder control');
    await reminderValue.fill('17');await reminderUnit.selectOption('min');
    await noOverflow(editor,label+' custom reminder editor');
    await capture(page,'plans-custom-reminder-'+label);
    await captureNarrowStates(page,mobile,theme,async narrow=>{
     for(const field of [reminderValue,reminderUnit,reminderClose,button(editor,'Добавить')])await targetSize(field,narrow+' reminder control');
     await noOverflow(editor,narrow+' custom reminder editor');
     await reminderValue.scrollIntoViewIfNeeded();
     await capture(page,'plans-custom-reminder-'+narrow);
    });
    await button(editor,'Добавить').click();
    const removeCustom=button(editor,/^Удалить напоминание:/,false);
    await targetSize(removeCustom,label+' remove custom reminder');
    await capture(page,'plans-custom-reminder-added-'+label);
    await captureNarrowStates(page,mobile,theme,async narrow=>{
     await targetSize(removeCustom,narrow+' remove custom reminder');
     await noOverflow(editor,narrow+' added reminder editor');
     await removeCustom.scrollIntoViewIfNeeded();
     await capture(page,'plans-custom-reminder-added-'+narrow);
    });
    await removeCustom.click();await removeCustom.waitFor({state:'hidden'});
    const startTimeInput=editor.getByLabel('Время начала',{exact:true});
    const durationInput=editor.getByLabel('Длительность события',{exact:true});
    const endTimePreview=editor.getByTestId('event-end-time');
    for(const [start,duration,expected] of [['12:15','0.5','12:45'],['23:45','0.5','00:15 (+1 дн.)'],['09:30','24','09:30 (+1 дн.)']]){
     await startTimeInput.fill(start);await durationInput.selectOption(duration);
     await endTimePreview.scrollIntoViewIfNeeded();
     assert.equal(await endTimePreview.innerText(),expected,label+' end-time preview '+start+' '+duration);
     await noOverflow(editor,label+' overnight preview');
    }
    await capture(page,'plans-editor-overnight-'+label);
    await startTimeInput.fill('12:00');await durationInput.selectOption('1');
    console.log('PASS plans editor overnight preview '+label);
    await titleInput.fill('QA — проверка читаемости');
    await noteInput.fill('Тестовая заметка, без сохранения');
    await capture(page,'plans-editor-filled-'+label);
    await titleInput.fill('');await noteInput.fill('');
    await capture(page,'plans-editor-'+label);
    await button(editor,'Закрыть редактор события').click();await editor.waitFor({state:'hidden'});
    console.log('PASS TERRA PLANS PILOT '+label+' selected day scroll, period views, event editor');
    completed.push({section:'plans',label});
    });
    if(selected.has('shopping'))await sectionCase('shopping',async()=>{
    await clickIslandRoute(page,'Покупки');
    const shopping=page.locator('[data-tab-panel="shopping"]');
    const shoppingScroll=shopping.getByTestId('shopping-scroll-container');
    const library=shopping.getByTestId('shopping-library');
    await library.waitFor({state:'visible'});
    await noOverflow(shoppingScroll,label+' shopping');
    await shoppingScroll.evaluate(el=>{el.scrollTop=0;});
    await capture(page,'shopping-main-'+label);
    const activeRows=shopping.locator('.terra-active-shopping-row[data-terra-shopping-item]').filter({visible:true});
    assert.ok(await activeRows.count()>0,label+' populated shopping rows missing');
    const alignment=await activeRows.evaluateAll(rows=>rows.map(row=>{
      const rect=el=>el.getBoundingClientRect();
      const title=row.querySelector('[data-shopping-title]'),author=row.querySelector('[data-shopping-author]'),controls=row.querySelector('[data-shopping-controls]');
      const a=rect(title),b=author?rect(author):null,r=rect(row),q=rect(controls),name=rect(row.querySelector('.terra-shopping-name'));
      return {id:row.getAttribute('data-shopping-id'),authorDelta:b?Math.abs(a.left-b.left):0,authorBelow:!b||b.top>=a.bottom-1,overflow:row.scrollWidth-row.clientWidth,titleOverflow:title.scrollWidth-title.clientWidth,controlsInside:q.left>=r.left-1&&q.right<=r.right+1&&q.bottom<=r.bottom+1,noOverlap:name.right<=q.left+1||name.bottom<=q.top+1,targets:[...controls.querySelectorAll('button')].map(btn=>({width:rect(btn).width,height:rect(btn).height}))};
    }));
    for(const row of alignment){
     assert.ok(row.authorDelta<=1&&row.authorBelow&&row.overflow<=2&&row.titleOverflow<=2&&row.controlsInside&&row.noOverlap,label+' shopping alignment '+JSON.stringify(row));
     assert.equal(row.targets.length,2);
     for(const target of row.targets)assert.ok(target.width>=43.999&&target.height>=43.999,label+' shopping quantity target');
    }
    await activeRows.first().scrollIntoViewIfNeeded();
    await capture(page,'shopping-alignment-'+label);
    console.log('PASS SHOPPING ROW ALIGNMENT '+label+' '+alignment.length+' active rows');
    const repeat=button(library,'Повторить покупки');
    await targetSize(repeat,label+' repeat purchases');
    if(await repeat.getAttribute('aria-expanded')!=='true')await repeat.click();
    const frequent=library.getByTestId('family-frequent-purchases');
    await frequent.waitFor({state:'visible',timeout:20000});
    await noOverflow(frequent,label+' family frequency');
    for(const count of await frequent.getByTestId('frequency-count').all())assert.ok(Number((await count.innerText()).replace('×',''))>=2,label+' invalid frequency');
    await repeat.scrollIntoViewIfNeeded();
    await capture(page,'shopping-repeat-'+label);
    const templates=button(library,'Быстрые списки');
    await templates.click();
    await button(library,'Продукты на неделю · 4').click();
    const preview=library.getByRole('region',{name:'Состав быстрого списка'});
    await preview.waitFor({state:'visible'});
    assert.equal(await preview.locator('li').count(),4);
    await preview.scrollIntoViewIfNeeded();await capture(page,'shopping-template-'+label);
    await button(preview,'Отмена').click();
    const pantryToggle=button(library,/^Кладовая/,false);
    await pantryToggle.click();
    const pantryWorkspace=page.locator('[data-solis-home-view=pantry]');
    const pantry=pantryWorkspace.getByTestId('pantry-list');
    await pantry.waitFor({state:'visible',timeout:20000});
    await noOverflow(pantry,label+' pantry');
    assert.ok(await pantry.evaluate(el=>getComputedStyle(el).overflowY!=='auto'),label+' nested pantry scroll');
    await pantry.scrollIntoViewIfNeeded();await capture(page,'shopping-pantry-'+label);
    const editStock=button(pantry,/^Редактировать запас:/,false);
    await targetSize(editStock,label+' stock edit');await editStock.click();
    const stockEditor=pantryWorkspace.getByRole('form',{name:'Редактирование запаса'});
    await stockEditor.waitFor({state:'visible'});
    await noOverflow(stockEditor,label+' stock editor');await capture(page,'shopping-pantry-editor-'+label);
    await button(stockEditor,'Отмена').click();await stockEditor.waitFor({state:'hidden'});
    await button(pantryWorkspace,'К покупкам').click();
    await library.waitFor({state:'visible'});
    console.log('PASS TERRA SHOPPING PILOT '+label+' actual family history, templates, pantry and editor');
    completed.push({section:'shopping',label});
    });
    if(selected.has('chat'))await sectionCase('chat',async()=>{
    await clickIslandRoute(page,'Чат');
    const chat=page.locator('[data-tab-panel="chat"]');
    const feed=chat.getByTestId('chat-messages-scroll-container');
    const composer=chat.getByRole('textbox',{name:'Сообщение семье'});
    await chat.getByTestId('chat-message-text').filter({hasText:'Посмотрим планы на вечер.'}).waitFor({state:'visible',timeout:20000});
    assert.ok(await chat.getByTestId('chat-message-text').count()>=40,label+' long chat fixture');
    await noOverflow(feed,label+' chat');
    await targetSize(composer,label+' composer');
    await targetSize(button(chat,'Отправить сообщение'),label+' send');
    assert.equal(await chat.getByRole('button',{name:'Удалить чат'}).count(),0);
    assert.equal(await chat.getByRole('button',{name:'Прикрепить чек или файл'}).count(),0);
    await feed.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    const chatDensity=await measureChatDensity(feed);
    assert.deepEqual(chatDensityIssues(chatDensity),[],label+' compact chat '+JSON.stringify(chatDensity));
    console.log('CHAT DENSITY '+label+' '+JSON.stringify(chatDensity));
    await capture(page,'chat-main-'+label);
    await feed.evaluate(el=>{el.scrollTop=0;});
    const latest=button(chat,'К последним сообщениям');
    await latest.waitFor({state:'visible'});await targetSize(latest,label+' latest');
    await capture(page,'chat-history-'+label);
    const searchToggle=button(chat,'Поиск');
    await searchToggle.click();
    const search=chat.getByRole('textbox',{name:'Поиск по сообщениям'});
    await targetSize(search,label+' search');
    await search.fill('  ТЕРМОС  ');
    assert.equal(await chat.getByTestId('chat-message-text').count(),1);
    await capture(page,'chat-search-'+label);
    await search.fill('QA отсутствующий запрос');
    assert.equal(await chat.getByTestId('chat-message-text').count(),0);
    await searchToggle.click();
    await search.waitFor({state:'hidden'});
    assert.ok(await chat.getByTestId('chat-message-text').count()>=40,label+' closed search did not restore history');
    assert.ok(await feed.evaluate(el=>el.scrollTop<=5),label+' search lost reading position');
    await latest.click();
    await latest.waitFor({state:'hidden'});
    assert.ok(await feed.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<=120),label+' latest failed');
    await composer.fill('QA строка 1\nQA строка 2\nQA строка 3');
    const fullHeight=(await composer.boundingBox()).height;
    assert.ok(fullHeight>44,label+' multiline composer did not expand');
    await capture(page,'chat-composer-'+label);
    if(mobile){
      await page.setViewportSize({width,height:520});
      const box=await composer.boundingBox();
      assert.ok(box&&box.y>=0&&box.y+box.height<=520,label+' composer clipped in reduced viewport');
      await capture(page,'chat-reduced-viewport-'+label);
      await page.setViewportSize({width,height});
    }
    await composer.fill('');
    await clickIslandRoute(page,'Фокус');
    console.log('PASS TERRA CHAT PILOT '+label+' history, search restore, latest, multiline and viewport');
    completed.push({section:'chat',label});
    });
    if(selected.has('services'))await sectionCase('services',async()=>{
    await clickIslandRoute(page,'Сервисы');
    const services=page.locator('[data-tab-panel="services"]');
    const serviceScroll=services.getByTestId('services-scroll-container');
    const grid=services.locator('[data-purpose="service-cards-grid"]');
    await grid.waitFor({state:'visible'});
    await noOverflow(serviceScroll,label+' services');
    await capture(page,'services-main-'+label);
    const debtButton=button(grid,/^Долги/,false);
    await debtButton.click();
    const summary=services.getByRole('region',{name:'Сводка по долгам'});
    await summary.waitFor({state:'visible',timeout:20000});
    await noOverflow(summary,label+' debt summary');
    assert.doesNotMatch(await services.innerText(),/Экономия ~248 000|Безопасно \(24%\)|Автосписание настроено|\+1\.2%/);
    await summary.scrollIntoViewIfNeeded();await capture(page,'services-debts-'+label);
    const calculator=button(services,'Калькулятор досрочного погашения');
    await targetSize(calculator,label+' calculator');
    const calculatorCard=services.getByRole('region',{name:'Досрочное погашение'});
    await calculatorCard.scrollIntoViewIfNeeded();
    await noOverflow(calculatorCard,label+' calculator card');
    const cardLayout=await calculatorCard.evaluate(el=>({width:el.clientWidth,copyWidth:el.querySelector('p').clientWidth,copy:el.querySelector('p').getBoundingClientRect().toJSON(),action:el.querySelector('button').getBoundingClientRect().toJSON()}));
    assert.ok(cardLayout.copyWidth>=Math.min(240,cardLayout.width-40),label+' calculator description squeezed');
    if(mobile)assert.ok(cardLayout.copy.bottom<=cardLayout.action.top,label+' calculator must stack on mobile');
    await capture(page,'services-payoff-card-'+label);
    await calculator.click();
    const payoff=page.getByRole('dialog',{name:'Досрочное погашение'});
    await payoff.waitFor({state:'visible'});
    const result=payoff.getByTestId('debt-payoff-result');
    await result.waitFor({state:'visible'});
    await noOverflow(payoff,label+' payoff');
    assert.match(await payoff.innerText(),/без новых процентов и комиссий/);
    await capture(page,'services-payoff-'+label);
    await button(payoff,'Закрыть калькулятор').click();
    await settingsRef.set({privacyMode:true},{merge:true});
    await summary.getByText('•••',{exact:true}).first().waitFor({state:'visible',timeout:20000});
    assert.doesNotMatch(await summary.innerText(),/\d[\d\s.,]*₽|\d+%/);
    await summary.scrollIntoViewIfNeeded();await capture(page,'privacy-debts-'+label);
    await calculator.click();
    await payoff.getByText(/Расчёт скрыт в режиме приватности/).waitFor({state:'visible'});
    assert.equal(await payoff.getByTestId('debt-payoff-result').count(),0);
    await capture(page,'privacy-payoff-'+label);
    await button(payoff,'Закрыть калькулятор').click();
    await settingsRef.set({privacyMode:false},{merge:true});
    await summary.getByText('•••',{exact:true}).first().waitFor({state:'hidden',timeout:20000});
    await button(services,'Все сервисы').click();
    await grid.waitFor({state:'visible'});
    assert.equal(await debtButton.evaluate(el=>document.activeElement===el),true,label+' services focus return');
    await button(grid,/^Карты лояльности/,false).click();
    const cardSearch=services.getByRole('textbox',{name:'Поиск карт'});
    await cardSearch.waitFor({state:'visible',timeout:20000});
    await targetSize(cardSearch,label+' wallet search');
    await noOverflow(serviceScroll,label+' wallet');
    await capture(page,'services-wallet-'+label);
    await button(services,'Все сервисы').click();
    await button(grid,/^Чеки ФНС и выписки/,false).click();
    const qr=services.locator('#receipt-qr-input');
    await qr.fill('invalid');
    await button(services,'Показать реквизиты').click();
    await services.getByRole('alert').waitFor({state:'visible'});
    await qr.fill('t=20261126T1435&s=1460.07&fn=9999440300645512&i=18491&fp=293810293&n=1');
    await button(services,'Показать реквизиты').click();
    const receipt=services.getByRole('region',{name:'Реквизиты из QR-кода'});
    await receipt.waitFor({state:'visible'});
    assert.match(await receipt.innerText(),/1[\s\u00a0]460,07/);
    await noOverflow(receipt,label+' QR result');
    await capture(page,'services-receipt-'+label);
    await button(services,'Все сервисы').click();
    await clickIslandRoute(page,'Фокус');
    console.log('PASS TERRA SERVICES PILOT '+label+' real debt values, payoff, wallet and QR');
    completed.push({section:'services',label});
    });
    if(selected.has('settings'))await sectionCase('settings',async()=>{
    await clickIslandRoute(page,'Фокус');
    await button(globalHeader,'Настройки').click();
    const settings=page.getByRole('dialog',{name:'Настройки',exact:true});
    await settings.waitFor({state:'visible'});
    await button(settings.getByRole('navigation',{name:'Разделы настроек'}),/^Мой профиль/,false).click();
    const profile=settings.locator('[data-settings-section="account"]');await capture(page,'account-main-'+label);
    await button(profile,/^Логин \/ email/,false).click();
    let account=page.getByRole('dialog',{name:'Логин / email',exact:true});
    const login=account.locator('#settings-account-login');
    await login.waitFor({state:'visible'});
    assert.match(await login.inputValue(),/@example\.test$/);
    await targetSize(login,label+' login');await noOverflow(account,label+' account');
    await capture(page,'account-main-'+label);
    await login.fill('QA display name');
    assert.equal(await button(account,'Сохранить логин').isDisabled(),true);
    if(!mobile)await modalPointerSample(page,button(account,'Сохранить логин'),'settings-disabled-'+label,modalPointerResults);
    await capture(page,'account-invalid-'+label);
    await button(account,'Закрыть форму').click();await account.waitFor({state:'hidden'});
    await button(profile,/^Изменить пароль/,false).click();account=page.getByRole('dialog',{name:'Изменить пароль',exact:true});
    const newPassword=account.locator('#settings-password-new'),confirm=account.locator('#settings-password-confirm');
    await newPassword.fill('emulator-test-only');await confirm.fill('different');
    assert.equal(await button(account,'Обновить пароль').isDisabled(),true);
    await newPassword.scrollIntoViewIfNeeded();
    await targetSize(newPassword,label+' password');
    await button(account,'Показать новый пароль').click();
    assert.equal(await newPassword.getAttribute('type'),'text');
    await button(account,'Скрыть новый пароль').click();
    await capture(page,'account-password-'+label);
    await newPassword.fill('');await confirm.fill('');
    await button(account,'Закрыть форму').click();await account.waitFor({state:'hidden'});
    await button(settings,/^Выйти из профиля/,false).click();
    const logout=page.getByRole('alertdialog',{name:'Выйти из профиля?',exact:true});
    await logout.waitFor({state:'visible'});
    const inspectLogout=async sizeLabel=>{
     const copy=await logout.innerText();
     assert.ok(copy.includes('Перед выходом убедитесь, что изменения сохранены.')&&!/Все записано|Синхронизировано|Локальные данные синхронизированы с облаком/.test(copy),sizeLabel+' truthful logout copy');
     await noOverflow(logout,sizeLabel+' logout dialog');
     const remain=button(logout,'Остаться'),confirmExit=button(logout,'Да, выйти');
     for(const action of [remain,confirmExit]){
      await action.scrollIntoViewIfNeeded();
      const bounds=await action.boundingBox();
      assert.ok(bounds&&bounds.width>0&&bounds.height>0&&bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=page.viewportSize().width+1&&bounds.y+bounds.height<=page.viewportSize().height+1,sizeLabel+' logout action not visible');
     }
     await capture(page,'settings-logout-'+sizeLabel);
    };
    await inspectLogout(label);
    await captureNarrowStates(page,mobile,theme,inspectLogout);
    await button(logout,'Остаться').click();
    await logout.waitFor({state:'hidden'});
    await button(settings,'Закрыть настройки').click();
    await settings.waitFor({state:'hidden'});
    console.log('PASS TERRA ACCOUNT PILOT '+label+' actual login, invalid input, masked password and responsive form');
    completed.push({section:'settings',label});
    });
   }
  }
  await qa.run('ledger invariant',async()=>assert.equal(await ledger(),before,'UI pilot changed transaction records'));
  await qa.run('section coverage',async()=>{
   assert.equal(completed.length,sections.length*4,'selected pilot sections incomplete');
   assert.equal(new Set(completed.map(x=>x.section+':'+x.label)).size,sections.length*4,'duplicate pilot sections');
  });
  await qa.run('modal pointer coverage',async()=>{
   if(sections.length===NAVIGATION_SECTIONS.length)assert.equal(modalPointerResults.length,18,'modal pointer samples incomplete');
   assert.equal(modalPointerResults.length,expected,'selected modal pointer samples incomplete');
   assert.ok(modalPointerResults.every(x=>x.status==='MEASURED'),'modal pointer samples not accepted');
  });
 }catch(error){await qa.run('unexpected navigation failure',()=>{throw error;});}
 finally{
  await writeFile(out+'/modal-pointer-report.json',JSON.stringify({checkout:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sections,completed,expected,results:modalPointerResults,notRun:['all controls and permutations','physical touch taps','busy state hover','full mobile hover audit']},null,2));
  await qa.run('restore pilot state',async()=>{
   await page.emulateMedia({reducedMotion:'no-preference'});
   await settingsRef.set({theme:'light',privacyMode:false},{merge:true});
   await page.setViewportSize({width:1440,height:900});
  });
  await qa.write(out+'/navigation-cases');
 }
 qa.assertPassed();
}
