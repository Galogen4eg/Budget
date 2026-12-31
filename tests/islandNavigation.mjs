import assert from 'node:assert/strict';
const ids={'Фокус':'overview','Бюджет':'budget','Планы':'plans','Покупки':'shopping','Чат':'chat','Сервисы':'services'};
export async function clickIslandRoute(page,name){
 const id=ids[name];assert.ok(id,'Known actual route: '+name);
 const nav=page.locator('[data-terra-tabbar]');
 const hub={overview:'overview',budget:'finance',plans:'home',shopping:'home',chat:'family',services:'home'}[id];
 const button=nav.locator('[data-solis-hub-button="'+hub+'"]');
 await button.waitFor({state:'visible',timeout:60000});
 if(await button.getAttribute('aria-current')!=='page')await button.click();
 const section={overview:'overview',budget:'dashboard',plans:'calendar',shopping:'shopping',chat:'chat',services:'services'}[id];
 if(hub==='home'||hub==='finance'||hub==='family'){
  const control=page.locator('[data-solis-section-button="'+section+'"]');
  await control.waitFor({state:'visible'});
  if(await control.getAttribute('aria-current')!=='page')await control.click();
 }
 await page.locator('[data-solis-shell][data-solis-hub="'+hub+'"][data-solis-section="'+section+'"][data-solis-active-tab="'+id+'"]').waitFor({state:'visible'});
 await page.locator('[data-tab-panel="'+id+'"].flex:not([inert])').waitFor({state:'visible'});
 await nav.waitFor({state:'visible'});
 assert.equal(await page.locator('[data-warm-island]').getAttribute('data-current-route'),id);
 assert.equal(await nav.locator('[aria-current="page"]').count(),1);
}
// Read settled physical geometry without disabling the real route animation.
// Wait only finite entry owners, not ambient/wave/pulse loops.
export async function waitForSolisEntry(page){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.waitForFunction(()=>{const panel=document.querySelector('[data-solis-shell] [data-tab-panel].flex:not([inert])');return !!panel&&panel.getAnimations({subtree:true}).every(a=>!['solis-view-in','solis-sub-in','solis-card-in'].includes(a.animationName)||(!a.pending&&a.playState!=='running'));},{},{timeout:2000});
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
export async function openIslandManual(page){
 await page.getByTestId('warm-island-add').click();
 await page.getByTestId('warm-island-manual').click();
 await page.getByRole('dialog',{name:'Новая операция'}).waitFor({state:'visible'});
}
