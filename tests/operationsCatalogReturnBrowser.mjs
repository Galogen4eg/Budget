import assert from 'node:assert/strict';
import {eachOperationsProfile} from './helpers/operationsFixture.mjs';

await eachOperationsProfile(process.env.OPS_CATALOG_EVIDENCE||'artifacts/ops-catalog',async({page,year,tag,out,errors,baseline})=>{
await page.locator('[data-solis-hub-button=operations]').click();await page.locator('[data-solis-section-button=categories]').click();
const catalog=page.locator('[data-solis-operations-view=categories]'),limits=page.locator('[data-solis-operations-view=limits]');
const search=catalog.getByLabel('Поиск категории или подкатегории'),opener=catalog.getByRole('button',{name:'Настроить лимиты'});
await search.fill('несуществующая');await catalog.getByText('Категории не найдены',{exact:true}).waitFor();await opener.focus();await page.keyboard.press('Enter');
await limits.waitFor();assert.equal(await limits.getByRole('heading',{name:'Лимиты бюджета'}).evaluate(el=>el===document.activeElement),true);assert.equal(await catalog.isVisible(),false);
await page.keyboard.press('Tab');const back=limits.getByRole('button',{name:'Категории и правила'});assert.equal(await back.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');
await catalog.waitFor();assert.equal(await opener.evaluate(el=>el===document.activeElement),true);assert.equal(await search.inputValue(),'несуществующая');await search.fill('Продукты');
const pane=page.getByTestId('solis-categories');assert.equal(await pane.getByRole('button',{name:'Категория',exact:true}).isDisabled(),true);
const view=pane.getByRole('button',{name:/Посмотреть категорию:/}).first();await view.click();const dialog=page.getByRole('dialog',{name:'Просмотр категории'});await dialog.waitFor();
assert.equal(await dialog.getByLabel('Название категории').isDisabled(),true);assert.match(await dialog.innerText(),/Только просмотр/);assert.equal(await dialog.getByRole('button',{name:'Сохранить изменения'}).count(),0);
await page.screenshot({path:out+'/'+tag+'-readonly.png'});await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await view.evaluate(el=>el===document.activeElement),true);
assert.equal(await page.evaluate(()=>localStorage.getItem('local_transactions')),baseline);assert.deepEqual(errors,[]);console.log('PASS',tag,'keyboard focus, filter restoration, fail-closed read-only dialog');
});
