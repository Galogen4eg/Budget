import {clickIslandRoute} from './islandNavigation.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const visible=locator=>locator.filter({visible:true}).first();
const ids=['budget_history','budget_calendar','budget_day','budget_payments','budget_categories','budget_limits'];
export async function runBudgetPersonalization(page,otherPage,{family,settingsRef,otherSettingsRef}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||!family.id.startsWith('crud-'))throw new Error('Budget personalization requires isolated emulator');
 const sharedRef=family.collection('config').doc('settings'),rows=family.collection('transactions');
 const ledger=async()=>JSON.stringify((await rows.get()).docs.map(doc=>[doc.id,doc.data()]));
 const [original,otherBefore,sharedBefore,before]=await Promise.all([settingsRef.get(),otherSettingsRef.get(),sharedRef.get(),ledger()]);
 const originalWidgets=original.data()?.widgets??[],otherData=otherBefore.data(),sharedData=sharedBefore.data();
 const overview=page.locator('[data-tab-panel="overview"]'),budget=page.locator('[data-tab-panel="budget"]');
 const nav=(p,name)=>visible(p.locator('[data-terra-tabbar] [data-solis-hub-button="'+(name==='Бюджет'?'finance':'overview')+'"]'));
 const modal=page.getByRole('dialog',{name:'Настройки',exact:true}),section=modal.getByTestId('budget-widget-settings');
 const row=id=>section.locator('[data-budget-widget-id="'+id+'"]');
 const waitSaved=async(predicate,label)=>{
  for(let i=0;i<80;i++){const data=(await settingsRef.get()).data();if(predicate(data?.widgets??[]))return;await new Promise(r=>setTimeout(r,250));}
  throw new Error('Budget widget setting not persisted: '+label);
 };
 const idle=()=>page.waitForFunction(()=>document.querySelector('[data-testid="budget-widget-settings"]')?.getAttribute('aria-busy')==='false');
 const open=async()=>{
  await clickIslandRoute(page,'Фокус');
  await nav(page,'Фокус').and(page.locator('[aria-current="page"]')).waitFor({state:'visible'});
  const trigger=page.locator('[data-solis-header]').getByRole('button',{name:'Настройки',exact:true});
  await trigger.click();
  await modal.waitFor({state:'visible'});
  await visible(modal.getByRole('navigation',{name:'Разделы настроек'}).getByRole('button',{name:/^Персонализация/})).click();
  await modal.getByRole('group',{name:'Персонализация',exact:true}).getByRole('button',{name:'Бюджет',exact:true}).click();
  await section.waitFor({state:'visible'});
 };
 const close=async()=>{await visible(modal.getByRole('button',{name:'Закрыть настройки',exact:true})).click();await modal.waitFor({state:'hidden'});};
 const setVisible=async(id,value)=>{
  await row(id).getByRole('checkbox').setChecked(value);
  await waitSaved(w=>w.some(x=>x.id===id&&x.isVisible===value),id);await idle();
 };
 const layout=mode=>visible(budget.locator('[data-terra-layout="'+mode+'"]'));
 const order=mode=>layout(mode).locator('[data-budget-block]').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('data-budget-block')));
 // Check the actual visible panel rather than retained hidden DOM from another tab.
 const expectOrder=async(mode,expected)=>{
  await page.waitForFunction(({mode,expected})=>{
   const root=document.querySelector('[data-tab-panel="budget"] [data-terra-layout="'+mode+'"]');
   if(!root?.getClientRects().length)return false;
   const actual=[...root.querySelectorAll('[data-budget-block]')].map(el=>el.getAttribute('data-budget-block'));
   return JSON.stringify(actual)===JSON.stringify(expected);
  },{mode,expected});
  assert.deepEqual(await order(mode),expected);
 };
 const checkSettingsGeometry=async()=>{
  const geometry=await section.evaluate(el=>{
   const style=getComputedStyle(el),parent=el.parentElement;
   const content=el.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
   const columns=el.querySelector('[data-testid="budget-widget-columns"]');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   const labels=[...el.querySelectorAll('[data-budget-widget-label]')].map(label=>{
    const s=getComputedStyle(label);
    ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;
    return {text:label.textContent,width:label.getBoundingClientRect().width,word:Math.max(...label.textContent.trim().split(/\s+/).map(w=>ctx.measureText(w).width))};
   });
   return {width:el.getBoundingClientRect().width,parent:parent.clientWidth,overflow:el.scrollWidth-el.clientWidth,content,columns:columns?getComputedStyle(columns).gridTemplateColumns.split(/\s+/).length:null,labels};
  });
  assert.ok(Math.abs(geometry.width-geometry.parent)<=2,'Budget settings must span the available workspace '+JSON.stringify(geometry));
  assert.ok(geometry.overflow<=2,'Budget settings overflow');
  if(geometry.columns!==null)assert.equal(geometry.columns,geometry.content>=640?2:1,'Budget column layout must depend on available space');
  for(const label of geometry.labels)assert.ok(label.width+1>=label.word,'Budget settings label breaks a word '+JSON.stringify(label));
 };
 const capture=async(name)=>{
  await checkSettingsGeometry();
  await section.scrollIntoViewIfNeeded();
  await section.screenshot({path:'artifacts/terra-v2-pilot/budget-widget-'+name+'.png',animations:'disabled'});
 };
 const theme=async(value)=>{await settingsRef.set({theme:value},{merge:true});await page.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),value);};
 try{
  await mkdir('artifacts/terra-v2-pilot',{recursive:true});
  await settingsRef.set({widgets:originalWidgets.filter(w=>!ids.includes(w.id))},{merge:true});
  await theme('light');
  await page.setViewportSize({width:390,height:844});
  // The preceding personalization pilot reloads the app in its cleanup. Wait for the
  // authenticated financial screen, not just the navigation shell, before switching tabs.
  await clickIslandRoute(page,'Фокус');
  await visible(overview.getByTestId('overview-chart-mobile')).waitFor({state:'visible',timeout:60000});
  await clickIslandRoute(page,'Бюджет');
  try{
   await layout('mobile').getByTestId('budget-history-mobile').waitFor({state:'visible'});
  }catch(error){
   console.error('BUDGET PERSONALIZATION START '+JSON.stringify(await page.evaluate(()=>({
    viewport:{width:innerWidth,height:innerHeight},
    tabs:[...document.querySelectorAll('nav button[aria-current="page"]')].map(e=>e.getAttribute('aria-label')),
    panel:[...document.querySelectorAll('[data-tab-panel="budget"]')].map(el=>({display:getComputedStyle(el).display,text:el.innerText.slice(0,300),blocks:[...el.querySelectorAll('[data-budget-block]')].map(e=>e.getAttribute('data-budget-block'))}))
   }))));
   await page.screenshot({path:'artifacts/terra-v2-pilot/budget-personalization-start-failure.png',animations:'disabled'});
   throw error;
  }
  assert.deepEqual(await order('mobile'),ids);
  await open();
  await row('budget_calendar').getByRole('button',{name:'Выше: Календарь расходов'}).click();
  await waitSaved(w=>w.some(x=>x.id==='budget_calendar'&&x.budgetMobileOrder===0),'calendar up');await idle();
  await setVisible('budget_history',false);
  await capture('settings-mobile-light');await theme('dark');await capture('settings-mobile-dark');
  await close();await clickIslandRoute(page,'Бюджет');
  assert.equal(await layout('mobile').getByTestId('budget-history-mobile').count(),0);
  assert.equal(await layout('mobile').getByRole('group',{name:'Разделы бюджета'}).getByRole('button',{name:'Операции',exact:true}).count(),0);
  assert.deepEqual(await order('mobile'),ids.filter(id=>id!=='budget_history'));
  await page.reload({waitUntil:'domcontentloaded'});
  await nav(page,'Фокус').waitFor({state:'visible',timeout:60000});await clickIslandRoute(page,'Фокус');
  // App startup applies startTab after the personal settings snapshot arrives.
  // Wait for that authenticated screen before navigating, as at pilot entry.
  await visible(overview.getByTestId('overview-chart-mobile')).waitFor({state:'visible',timeout:60000});
  await clickIslandRoute(page,'Бюджет');
  await nav(page,'Бюджет').and(page.locator('[aria-current="page"]')).waitFor({state:'visible'});
  await expectOrder('mobile',ids.filter(id=>id!=='budget_history'));
  await page.setViewportSize({width:1440,height:900});await open();
  await section.getByRole('button',{name:'ПК',exact:true}).click();
  // B1 already places categories in the main column. Move the calendar and
  // day panel from aside to main to exercise an actual persisted column change.
  assert.equal(await row('budget_categories').getByRole('combobox').inputValue(),'main');
  assert.equal(await row('budget_calendar').getByRole('combobox').inputValue(),'aside');
  for(const id of ['budget_calendar','budget_day']){
   await row(id).getByRole('combobox').selectOption('main');
   await waitSaved(w=>w.some(x=>x.id===id&&x.budgetColumn==='main'),'move '+id);await idle();
  }
  await setVisible('budget_limits',false);await setVisible('budget_payments',false);
  await capture('settings-desktop-dark');await theme('light');await capture('settings-desktop-light');
  // Desktop preferences are also editable from a narrow phone.
  for(const width of [320,390,768,1024]){
   await page.setViewportSize({width,height:900});
   await capture('settings-desktop-mode-'+width);
  }
  await page.setViewportSize({width:1440,height:900});
  await close();await clickIslandRoute(page,'Бюджет');
  const workspace=layout('desktop').locator('[data-terra-grid="workspace"]');
  assert.equal(await workspace.getAttribute('data-single-column'),'true');
  assert.equal(await workspace.locator('[data-terra-stack="aside"]').count(),0);
  const main=workspace.locator('[data-terra-stack="main"]');
  await expectOrder('desktop',['budget_categories','budget_calendar','budget_day']);
  const [whole,stack]=await Promise.all([workspace.boundingBox(),main.boundingBox()]);
  assert.ok(whole&&stack&&Math.abs(whole.width-stack.width)<=1,'hidden column still occupies width');
  await page.screenshot({path:'artifacts/terra-v2-pilot/budget-widget-single-column.png',animations:'disabled'});
  await clickIslandRoute(otherPage,'Бюджет');
  await visible(otherPage.locator('[data-tab-panel="budget"] [data-testid^="budget-history-"]')).waitFor({state:'visible'});
  assert.deepEqual((await otherSettingsRef.get()).data(),otherData,'other account settings changed');
  assert.deepEqual((await sharedRef.get()).data(),sharedData,'shared settings changed');
  await open();
  await section.getByRole('button',{name:'ПК',exact:true}).click();
  await row('budget_calendar').getByRole('combobox').selectOption('aside');
  await waitSaved(w=>w.some(x=>x.id==='budget_calendar'&&x.budgetColumn==='aside'),'calendar aside');await idle();
  await close();await clickIslandRoute(page,'Бюджет');
  const asideCalendar=layout('desktop').locator('[data-terra-stack="aside"]').getByTestId('budget-calendar-desktop');
  await asideCalendar.waitFor({state:'visible'});
  for(const width of [1440,1280,1024,768]){
   await page.setViewportSize({width,height:900});
   await asideCalendar.scrollIntoViewIfNeeded();
   const geometry=await asideCalendar.evaluate(el=>{
    const scroller=el.querySelector('[data-testid="budget-calendar-grid-scroll-desktop"]');
    const cells=[...el.querySelectorAll('[data-budget-date-button]')];
    const rects=cells.map(cell=>cell.getBoundingClientRect());
    const overlap=rects.some((a,i)=>rects.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
    return {overflow:el.scrollWidth-el.clientWidth,scrollWidth:scroller.scrollWidth,clientWidth:scroller.clientWidth,minWidth:Math.min(...rects.map(r=>r.width)),minHeight:Math.min(...rects.map(r=>r.height)),overlap};
   });
   assert.ok(geometry.overflow<=1&&geometry.minWidth>=43.95&&geometry.minHeight>=43.95&&!geometry.overlap,'calendar geometry '+width+' '+JSON.stringify(geometry));
  }
  // An isolated 280px card stress test exercises actual scrolling even when the app
  // stacks its columns at narrow workspace widths. Restore inline styling afterwards.
  const priorStyle=await asideCalendar.getAttribute('style');
  try{
   await asideCalendar.evaluate(el=>{el.style.maxWidth='280px';});
   const scroller=asideCalendar.getByTestId('budget-calendar-grid-scroll-desktop');
   await scroller.scrollIntoViewIfNeeded();
   const dates=asideCalendar.locator('[data-budget-date-button]');
   const rightmostIndex=await dates.evaluateAll(nodes=>nodes.reduce((best,node,index)=>node.getBoundingClientRect().right>nodes[best].getBoundingClientRect().right+1?index:best,0));
   const target=dates.nth(rightmostIndex);
   await target.scrollIntoViewIfNeeded();
   const reachable=await target.evaluate(el=>{
    const r=el.getBoundingClientRect(),scroll=el.closest('[data-testid="budget-calendar-grid-scroll-desktop"]');
    return {scrollLeft:scroll.scrollLeft,overflow:scroll.scrollWidth-scroll.clientWidth,hit:document.elementsFromPoint(r.left+r.width/2,r.top+r.height/2).some(node=>node===el||el.contains(node))};
   });
   assert.ok(reachable.overflow>0&&reachable.scrollLeft>0&&reachable.hit,'calendar horizontal scroll '+JSON.stringify(reachable));
   await target.focus();await page.keyboard.press('Enter');
   assert.equal(await target.getAttribute('aria-pressed'),'true','calendar keyboard selection');
  }finally{await asideCalendar.evaluate((el,style)=>style===null?el.removeAttribute('style'):el.setAttribute('style',style),priorStyle);}
  await page.setViewportSize({width:1440,height:900});
  await open();
  for(const id of ['budget_calendar','budget_day','budget_categories'])await setVisible(id,false);
  await close();await clickIslandRoute(page,'Бюджет');
  await expectOrder('desktop',[]);
  await layout('desktop').getByTestId('budget-hidden-blocks').waitFor({state:'visible'});
  await layout('desktop').getByTestId('budget-metrics-desktop').waitFor({state:'visible'});
  await page.setViewportSize({width:390,height:844});
  await expectOrder('mobile',[]);
  assert.equal(await layout('mobile').getByRole('group',{name:'Разделы бюджета'}).count(),0);
  await layout('mobile').getByTestId('budget-hidden-blocks').waitFor({state:'visible'});
  await open();await section.getByRole('button',{name:'Вернуть стандартные блоки',exact:true}).click();
  await waitSaved(w=>!w.some(x=>ids.includes(x.id)),'restore defaults');await idle();await close();
  await clickIslandRoute(page,'Бюджет');
  await expectOrder('mobile',ids);
  await page.setViewportSize({width:1440,height:900});
  await expectOrder('desktop',['budget_history','budget_categories','budget_limits','budget_calendar','budget_day','budget_payments']);
  assert.equal(await ledger(),before,'layout changes modified the ledger');
  console.log('PASS BUDGET PERSONALIZATION order, visibility, cross-column move, reload, empty layout, reset and isolated settings');
 }finally{
  if(original.exists)await settingsRef.set(original.data());else await settingsRef.delete();
  await page.setViewportSize({width:1440,height:900});
  await page.reload({waitUntil:'domcontentloaded'});
  await nav(page,'Фокус').waitFor({state:'visible',timeout:60000});await clickIslandRoute(page,'Фокус');
  await clickIslandRoute(otherPage,'Фокус');
 }
}
