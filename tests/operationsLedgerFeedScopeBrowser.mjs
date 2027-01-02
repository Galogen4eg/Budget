import assert from 'node:assert/strict';
import {eachOperationsProfile} from './helpers/operationsFixture.mjs';

await eachOperationsProfile(process.env.OPS_FEED_EVIDENCE||'artifacts/ops-feed',async({page,year,tag,out,errors,baseline})=>{
await page.locator('[data-solis-hub-button=operations]').click();await page.locator('[data-solis-section-button=txs]').click();
const ledger=page.locator('[data-solis-operations-view=txs]'),feed=page.getByTestId('transaction-drilldown');
const member=ledger.getByLabel('Участник бюджета'),query=ledger.getByLabel('Поиск по истории операций'),type=ledger.getByLabel('Тип операций в истории'),category=ledger.getByLabel('Категория операций в истории');
const opener=ledger.getByRole('button',{name:'Расширенная лента'}),getLedger=()=>ledger.locator('[data-history-row]').evaluateAll(nodes=>nodes.map(e=>e.dataset.historyRow));
async function compare(ids,tag2){assert.deepEqual(await getLedger(),ids);await opener.click();await feed.waitFor({state:'visible'});await feed.getByText('По фильтрам ленты',{exact:true}).waitFor();await page.waitForTimeout(500);
 assert.deepEqual(await feed.locator('[data-warm-feed-row]').evaluateAll(es=>es.map(e=>e.dataset.warmFeedRow)),ids);
 if(tag2==='month'){assert.doesNotMatch(await feed.innerText(),/QA Other|Noise row/);await page.screenshot({path:out+'/'+tag+'-'+tag2+'.png'});}
 await page.keyboard.press('Escape');await feed.waitFor({state:'hidden'});assert.deepEqual(await getLedger(),ids);assert.equal(await opener.evaluate(el=>document.activeElement===el),true);}
await member.selectOption('m1');await type.selectOption('expense');await category.selectOption('category:food');await query.fill('QA Match');await compare(['own-31','own-20','own-15','own-1'],'month');
await ledger.getByRole('button',{name:/^День/}).click();await ledger.getByLabel('Дата истории операций').fill(year+'-01-20');await compare(['own-20'],'day');assert.equal(await ledger.getByLabel('Дата истории операций').inputValue(),year+'-01-20');
await query.fill('несуществующий');await compare([],'empty');await ledger.getByRole('button',{name:'Весь месяц'}).click();await type.selectOption('transfer');await query.fill('');await compare(['savings'],'transfer');
assert.equal(await member.inputValue(),'m1');assert.equal(await page.evaluate(()=>localStorage.getItem('local_transactions')),baseline);assert.deepEqual(errors,[]);console.log('PASS',tag,'4 ledger/expanded/return scenarios');
});
