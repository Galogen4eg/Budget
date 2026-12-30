import assert from 'node:assert/strict';
const ids={'Фокус':'overview','Бюджет':'budget','Планы':'plans','Покупки':'shopping','Чат':'chat','Сервисы':'services'};
export async function clickIslandRoute(page,name){
 const id=ids[name];assert.ok(id,'Known actual route: '+name);
 const nav=page.locator('[data-terra-tabbar]');
 const hub={overview:'overview',budget:'finance',plans:'home',shopping:'home',chat:'family',services:'home'}[id];
 const button=nav.locator('[data-solis-hub-button="'+hub+'"]');
 if(await button.getAttribute('aria-current')!=='page')await button.click();
 if(hub==='home'||hub==='finance'){
  const section={budget:'dashboard',plans:'calendar',shopping:'shopping',services:'services'}[id];
  const control=page.locator('[data-solis-section-button="'+section+'"]');
  await control.waitFor({state:'visible'});
  if(await control.getAttribute('aria-current')!=='page')await control.click();
 }
 await page.locator('[data-tab-panel="'+id+'"]').waitFor({state:'visible'});
 await nav.waitFor({state:'visible'});
 assert.equal(await page.locator('[data-warm-island]').getAttribute('data-current-route'),id);
 assert.equal(await nav.locator('[aria-current="page"]').count(),1);
}
export async function openIslandManual(page){
 await page.getByTestId('warm-island-add').click();
 await page.getByTestId('warm-island-manual').click();
 await page.getByRole('dialog',{name:'Новая операция'}).waitFor({state:'visible'});
}
