import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const visible=locator=>locator.filter({visible:true}).first();
const ids=['recent_transactions','category_analysis','month_chart','shopping','week_events'];
const labels={recent_transactions:'Последние операции',month_chart:'Динамика расходов',category_analysis:'Категории расходов',shopping:'Список покупок',week_events:'События недели'};
export async function runOverviewPersonalization(page,otherPage,{family,settingsRef,otherSettingsRef}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||!family.id.startsWith('crud-'))throw new Error('Overview personalization requires isolated emulator');
 const sharedRef=family.collection('config').doc('settings');
 const [original,otherBefore,sharedBefore]=await Promise.all([settingsRef,otherSettingsRef,sharedRef].map(ref=>ref.get()));
 const otherData=otherBefore.data(),sharedData=sharedBefore.data();
 const overview=page.locator('[data-tab-panel="overview"]');
 const nav=p=>visible(p.locator('[data-terra-tabbar] [data-solis-hub-button=overview]'));
 const modal=page.getByRole('dialog',{name:'Настройки',exact:true});
 const section=modal.getByTestId('overview-widget-settings');
 const readOrder=()=>section.locator('[data-widget-id]').evaluateAll(nodes=>nodes.map(el=>el.dataset.widgetId));
 const waitSaved=async(predicate,label)=>{
  for(let i=0;i<80;i++){const data=(await settingsRef.get()).data();if(predicate(data?.widgets??[]))return;await new Promise(r=>setTimeout(r,250));}
  throw new Error('Widget setting not persisted: '+label);
 };
 const open=async()=>{
  const trigger=visible(page.locator('[data-solis-header]').getByRole('button',{name:'Настройки',exact:true}));
  // Do not force clicks or dismiss feedback: a passive success toast must not block navigation.
  const passive=page.locator('[data-sonner-toast][data-type="success"]:not(:has(button,a,[role="button"],input,select,textarea))').filter({visible:true});
  for(const item of await passive.all()){
   assert.equal(await item.evaluate(el=>getComputedStyle(el).pointerEvents),'none','Passive toast intercepts navigation');
   const [toastBox,headerBox]=await Promise.all([item.boundingBox(),visible(page.locator('[data-solis-header]')).boundingBox()]);
   if(toastBox&&headerBox)assert.ok(toastBox.y>=headerBox.y+headerBox.height-1,'Passive toast overlaps overview header');
  }
  await trigger.click();
  await modal.waitFor({state:'visible'});
  await visible(modal.getByRole('navigation',{name:'Разделы настроек'}).getByRole('button',{name:/^Персонализация/})).click();
  await modal.getByRole('group',{name:'Персонализация',exact:true}).getByRole('button',{name:'Фокус',exact:true}).click();
  await section.waitFor({state:'visible'});
 };
 const close=async()=>{await visible(modal.getByRole('button',{name:'Закрыть настройки',exact:true})).click();await modal.waitFor({state:'hidden'});/* A fresh-open menu is defined after the actual retained visual exit detaches. Rapid same-owner reentry intentionally keeps its submenu. */await page.locator('[data-solis-portal] .warm-settings-dialog').waitFor({state:'detached',timeout:2500});};
 const setVisible=async(id,value)=>{
  const box=section.locator('[data-widget-id="'+id+'"]').getByRole('checkbox');
  await box.setChecked(value);
  await waitSaved(w=>w.some(x=>x.id===id&&x.isVisible===value),id);
  await page.waitForFunction(()=>document.querySelector('[data-testid="overview-widget-settings"]')?.getAttribute('aria-busy')==='false');
 };
 try{
  await mkdir('artifacts/terra-v2-pilot',{recursive:true});
  // Start with a known default order while retaining legacy widget fields.
  const defaults=ids.map(id=>({id,isVisible:true,mobile:{colSpan:2,rowSpan:1},desktop:{colSpan:1,rowSpan:1}}));
  await settingsRef.set({widgets:defaults,privacyMode:false},{merge:true});
  await page.setViewportSize({width:390,height:844});await nav(page).click();
  await open();assert.deepEqual(await readOrder(),ids);
  for(const id of ids){
   const row=section.locator('[data-widget-id="'+id+'"]');
   const control=row.getByRole('checkbox',{name:labels[id],exact:true});
   assert.equal(await control.count(),1,'widget accessible name: '+id);
   const description='Позиция ниже сводки: '+(ids.indexOf(id)+1);
   assert.equal(await control.getAttribute('aria-describedby'),'overview-widget-description-'+id);
   assert.equal(await row.locator('#overview-widget-description-'+id).innerText(),description);
  }
  await section.getByRole('button',{name:'Ниже: Динамика расходов',exact:true}).click();
  await waitSaved(w=>w.some(x=>x.id==='month_chart'&&x.overviewOrder===3),'move chart down');
  await page.waitForFunction(()=>document.querySelector('[data-testid="overview-widget-settings"]')?.getAttribute('aria-busy')==='false');
  assert.deepEqual(await readOrder(),['recent_transactions','category_analysis','shopping','month_chart','week_events']);
  await page.screenshot({path:'artifacts/terra-v2-pilot/overview-widget-settings-mobile.png',animations:'disabled'});
  await close();
  const actualOrder=()=>overview.locator('[data-terra-grid="mobile"]>section').filter({visible:true}).evaluateAll(nodes=>nodes.map(el=>el.dataset.testid));
  const mobileOrder=['overview-history-mobile','overview-categories-mobile','overview-shopping-card','overview-chart-mobile','overview-events-mobile'];
  assert.deepEqual((await actualOrder()).filter(id=>mobileOrder.includes(id)),mobileOrder);
  await page.reload({waitUntil:'domcontentloaded'});await nav(page).waitFor({state:'visible',timeout:60000});await nav(page).click();
  await overview.getByTestId('overview-chart-mobile').waitFor({state:'visible'});
  assert.deepEqual((await actualOrder()).filter(id=>mobileOrder.includes(id)),mobileOrder,'order lost after reload');
  await page.setViewportSize({width:1440,height:900});
  const summary=overview.getByTestId('overview-metrics-desktop');
  await overview.getByTestId('overview-chart-desktop').waitFor({state:'visible'});
  assert.equal(await overview.getByTestId('overview-chart-desktop').count(),1,'promoted chart must not be duplicated');
  assert.equal(await summary.getAttribute('data-chart-in-summary'),'true','Visible forecast summary independent of lower chart ordering');
  assert.equal(await summary.locator('.solis-period .solis-forecast-disclosure').count(),1,'One independent forecast summary');
  const customStack=summary.locator('[data-overview-lane=stack]');await customStack.waitFor({state:'visible'});
  const customOrder=await customStack.locator(':scope > [data-testid]').evaluateAll(nodes=>nodes.map(el=>el.dataset.testid));
  const desktopOrder=['overview-history-desktop','overview-categories-desktop','overview-shopping-card','overview-chart-desktop','overview-events-desktop'];
  assert.deepEqual(customOrder.filter(id=>desktopOrder.includes(id)),desktopOrder,'actual desktop custom rank lost');
  await page.setViewportSize({width:390,height:844});
  await open();await setVisible('month_chart',false);await setVisible('category_analysis',false);
  // Reset belongs to the enclosing settings section, not the widget list.
  const resetOrder=section.locator('..').getByRole('button',{name:'Восстановить порядок',exact:true});
  assert.equal(await resetOrder.count(),1,'unique Overview reset action');
  await resetOrder.click();
  await waitSaved(w=>w.every(x=>x.overviewOrder===undefined)&&['month_chart','category_analysis'].every(id=>w.some(x=>x.id===id&&x.isVisible===false)),'reset order retains hidden widgets');
  await page.waitForFunction(()=>document.querySelector('[data-testid="overview-widget-settings"]')?.getAttribute('aria-busy')==='false');
  assert.deepEqual(await readOrder(),ids);
  for(const id of ['recent_transactions','shopping','week_events'])await setVisible(id,false);
  await close();
  assert.equal(await overview.locator('[data-testid=overview-history-desktop],[data-testid=overview-chart-desktop],[data-testid=overview-categories-desktop],[data-testid=overview-events-desktop]').count(),0,'all hidden retains optional desktop widgets');
  assert.equal(await overview.getByTestId('overview-shopping-card').count(),0,'all hidden retains shopping');
  assert.equal(await overview.locator('[data-terra-grid="mobile"]>section[data-testid^="overview-history-"],[data-terra-grid="mobile"]>section[data-testid^="overview-chart-"],[data-terra-grid="mobile"]>section[data-testid^="overview-categories-"],[data-terra-grid="mobile"]>section[data-testid="overview-shopping-card"],[data-terra-grid="mobile"]>section[data-testid^="overview-events-"]').count(),0,'all hidden retains mobile widgets');
  await open();for(const id of ['shopping','week_events'])await setVisible(id,true);await close();
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await overview.getByTestId('overview-chart-desktop').count(),0,'hidden chart must not reserve a placeholder');
  assert.equal(await summary.getAttribute('data-chart-in-summary'),'false');
  const visibleWidgets=summary.locator('[data-testid=overview-events-desktop],[data-testid=overview-shopping-card]').filter({visible:true});
  await summary.getByTestId('overview-events-desktop').waitFor({state:'visible'});await summary.getByTestId('overview-shopping-card').waitFor({state:'visible'});
  assert.equal(await visibleWidgets.count(),2,'only the two enabled widgets remain');
  assert.equal(await summary.getByTestId('overview-history-desktop').count(),0);
  assert.equal(await summary.getByTestId('overview-categories-desktop').count(),0);
  const geometry=await visibleWidgets.evaluateAll(nodes=>nodes.map(e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,overflow:e.scrollWidth-e.clientWidth};}));
  const [a,b]=geometry;assert.ok(a.overflow<=2&&b.overflow<=2&&Math.abs(a.left-b.left)<=2&&Math.abs(a.right-b.right)<=2&&Math.abs(b.top-a.bottom-16)<=2,'hidden widget must not reserve a hole '+JSON.stringify(geometry));
  await page.screenshot({path:'artifacts/terra-v2-pilot/overview-widget-single-column.png',animations:'disabled'});
  await nav(otherPage).click();
  await otherPage.locator('[data-tab-panel="overview"] [data-testid^="overview-chart-"]').filter({visible:true}).first().waitFor({state:'visible'});
  assert.deepEqual((await otherSettingsRef.get()).data(),otherData,'other account settings changed');
  assert.deepEqual((await sharedRef.get()).data(),sharedData,'shared settings changed');
  console.log('PASS OVERVIEW PERSONALIZATION persisted order, hidden columns, full width and isolated account settings');
 }finally{
  if(original.exists)await settingsRef.set(original.data());else await settingsRef.delete();
  await page.setViewportSize({width:1440,height:900});
  await page.reload({waitUntil:'domcontentloaded'});
  await nav(page).waitFor({state:'visible',timeout:60000});
 }
}
