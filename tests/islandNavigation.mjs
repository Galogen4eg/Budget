import assert from 'node:assert/strict';
const ids={'Фокус':'overview','Бюджет':'budget','Планы':'plans','Покупки':'shopping','Чат':'chat','Сервисы':'services'};
export async function clickIslandRoute(page,name){
 const id=ids[name];assert.ok(id,'Known actual route: '+name);
 const nav=page.locator('[data-terra-tabbar]');
 const direct=nav.locator('[data-warm-route="'+id+'"]');
 if(await direct.isVisible())await direct.click();else{
  await nav.getByRole('button',{name:'Ещё',exact:true}).click();
  await page.getByRole('dialog',{name:'Дополнительные разделы'}).locator('[data-warm-route="'+id+'"]').click();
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
