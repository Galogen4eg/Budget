import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const visible=locator=>locator.filter({visible:true}).first();
const ids=['month_chart','category_analysis','recent_transactions','shopping','week_events'];
const labels={recent_transactions:'Последние операции',month_chart:'Динамика расходов',category_analysis:'Категории расходов',shopping:'Список покупок',week_events:'События недели'};
export async function runOverviewPersonalization(page,otherPage,{family,settingsRef,otherSettingsRef}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||!family.id.startsWith('crud-'))throw new Error('Overview personalization requires isolated emulator');
 const sharedRef=family.collection('config').doc('settings');
 const [original,otherBefore,sharedBefore]=await Promise.all([settingsRef,otherSettingsRef,sharedRef].map(ref=>ref.get()));
 const otherData=otherBefore.data(),sharedData=sharedBefore.data();
 const overview=page.locator('[data-tab-panel="overview"]');
 const nav=p=>visible(p.locator('nav').getByRole('button',{name:'Обзор',exact:true}));
 const modal=page.getByRole('dialog',{name:'Настройки',exact:true});
 const section=modal.getByTestId('overview-widget-settings');
 const readOrder=()=>section.locator('[data-widget-id]').evaluateAll(nodes=>nodes.map(el=>el.dataset.widgetId));
 const waitSaved=async(predicate,label)=>{
  for(let i=0;i<80;i++){const data=(await settingsRef.get()).data();if(predicate(data?.widgets??[]))return;await new Promise(r=>setTimeout(r,250));}
  throw new Error('Widget setting not persisted: '+label);
 };
 const open=async()=>{
  const trigger=visible(overview.getByRole('button',{name:'Настройки и профиль',exact:true}));
  // Do not force clicks or dismiss feedback: a passive success toast must not block navigation.
  const passive=page.locator('[data-sonner-toast][data-type="success"]:not(:has(button,a,[role="button"],input,select,textarea))').filter({visible:true});
  for(const item of await passive.all()){
   assert.equal(await item.evaluate(el=>getComputedStyle(el).pointerEvents),'none','Passive toast intercepts navigation');
   const [toastBox,headerBox]=await Promise.all([item.boundingBox(),visible(overview.locator('[data-terra-mobile-header]')).boundingBox()]);
   if(toastBox&&headerBox)assert.ok(toastBox.y>=headerBox.y+headerBox.height-1,'Passive toast overlaps overview header');
  }
  await trigger.click();
  await modal.waitFor({state:'visible'});
  await visible(modal.getByRole('navigation',{name:'Разделы настроек'}).getByRole('button',{name:/^Персонализация/})).click();
  await modal.getByRole('group',{name:'Персонализация',exact:true}).getByRole('button',{name:'Обзор',exact:true}).click();
  await section.waitFor({state:'visible'});
 };
 const close=async()=>{await visible(modal.getByRole('button',{name:'Закрыть настройки',exact:true})).click();await modal.waitFor({state:'hidden'});};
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
   const description=id==='category_analysis'||id==='week_events'?'ПК · левая колонка':'ПК · правая колонка';
   assert.equal(await control.getAttribute('aria-describedby'),'overview-widget-description-'+id);
   assert.equal(await row.locator('#overview-widget-description-'+id).innerText(),description);
  }
  await section.getByRole('button',{name:'Ниже: Динамика расходов',exact:true}).click();
  await waitSaved(w=>w.some(x=>x.id==='month_chart'&&x.overviewOrder===1),'move chart down');
  await page.waitForFunction(()=>document.querySelector('[data-testid="overview-widget-settings"]')?.getAttribute('aria-busy')==='false');
  assert.deepEqual(await readOrder(),['category_analysis','month_chart','recent_transactions','shopping','week_events']);
  await page.screenshot({path:'artifacts/terra-v2-pilot/overview-widget-settings-mobile.png',animations:'disabled'});
  await close();
  const actualOrder=()=>overview.locator('[data-terra-grid="mobile"]>section').filter({visible:true}).evaluateAll(nodes=>nodes.map(el=>el.dataset.testid));
  assert.ok((await actualOrder()).indexOf('overview-categories-mobile')<(await actualOrder()).indexOf('overview-chart-mobile'));
  await page.reload({waitUntil:'domcontentloaded'});await nav(page).waitFor({state:'visible',timeout:60000});await nav(page).click();
  await overview.getByTestId('overview-chart-mobile').waitFor({state:'visible'});
  assert.ok((await actualOrder()).indexOf('overview-categories-mobile')<(await actualOrder()).indexOf('overview-chart-mobile'),'order lost after reload');
  await page.setViewportSize({width:1440,height:900});
  const summary=overview.getByTestId('overview-metrics-desktop');
  await summary.getByTestId('overview-chart-desktop').waitFor({state:'visible'});
  assert.equal(await overview.getByTestId('overview-chart-desktop').count(),1,'promoted chart must not be duplicated');
  assert.equal(await summary.getAttribute('data-chart-in-summary'),'true');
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
  assert.equal(await summary.locator('[data-overview-lane] > [data-testid^="overview-"]').count(),0,'all hidden retains optional desktop widgets');
  assert.equal(await overview.locator('[data-terra-grid="mobile"]>section[data-testid^="overview-history-"],[data-terra-grid="mobile"]>section[data-testid^="overview-chart-"],[data-terra-grid="mobile"]>section[data-testid^="overview-categories-"],[data-terra-grid="mobile"]>section[data-testid="overview-shopping-card"],[data-terra-grid="mobile"]>section[data-testid^="overview-events-"]').count(),0,'all hidden retains mobile widgets');
  await open();for(const id of ['shopping','week_events'])await setVisible(id,true);await close();
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await overview.getByTestId('overview-chart-desktop').count(),0,'hidden chart must not reserve a placeholder');
  assert.equal(await summary.getAttribute('data-chart-in-summary'),'false');
  const left=summary.locator('[data-overview-lane="funds"]'),right=summary.locator('[data-overview-lane="analytics"]');
  await left.waitFor({state:'visible'});
  await right.waitFor({state:'visible'});
  assert.equal(await left.getByTestId('overview-events-desktop').count(),1);
  assert.equal(await right.getByTestId('overview-shopping-card').count(),1);
  assert.equal(await summary.getByTestId('overview-history-desktop').count(),0);
  assert.equal(await summary.getByTestId('overview-categories-desktop').count(),0);
  for(const lane of [left,right]){
   const gap=await lane.evaluate(el=>{const [a,b]=[...el.children].map(x=>x.getBoundingClientRect());return b.top-a.bottom;});
   assert.ok(Math.abs(gap-16)<=2,'hidden widget must not reserve a hole');
  }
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
