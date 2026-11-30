import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAnalyticsSeries} from '../utils/analyticsPresentation.ts';
import {filterBudgetHistory} from '../utils/budgetHistory.ts';
import {groupBudgetTransactions} from '../utils/budgetUi.ts';

const month=new Date(2026,10,1);
const row=(id,date,amount,type='expense')=>({id,date,amount,type,category:'food',memberId:id==='legacy'?'a':'b',note:id});
const rows=[
 row('old',new Date(2026,9,31,23,59).toISOString(),99.99),
 row('legacy','2026-11-01',10.15),
 row('new',new Date(2026,10,1,0,1).toISOString(),20.05),
 row('evening',new Date(2026,10,1,23,55).toISOString(),0.10),
 row('income',new Date(2026,10,1,12,30).toISOString(),50,'income'),
];

test('BUD-19 daily and weekly analytics agree with local ledger at month rollover',()=>{
 for(const granularity of ['daily','weekly']){
  const chart=buildAnalyticsSeries(rows,month,granularity,null,new Date(2026,10,2));
  assert.equal(chart.expense,30.30);
  assert.equal(chart.income,50);
  assert.equal(chart.list[0].expense,30.30);
  assert.equal(chart.list[0].income,50);
 }
});
test('BUD-19 selected day includes date-only rows but not previous evening',()=>{
 const result=buildAnalyticsSeries(rows,month,'daily',month);
 assert.equal(result.list.length,1);
 assert.equal(result.expense,30.30);
 assert.equal(result.avgDaily,30.30);
});
test('BUD-19 history sorts date-only rows by their local midnight before pagination',()=>{
 const sorted=filterBudgetHistory(rows,'all','',[],[]);
 assert.deepEqual(sorted.map(r=>r.id),['evening','income','new','legacy','old']);
 assert.equal(rows[0].id,'old');
});
test('BUD-19 newest and oldest group modes preserve local calendar days and exact day totals',()=>{
 const newest=groupBudgetTransactions(rows);
 const oldest=groupBudgetTransactions(rows,'oldest');
 assert.deepEqual(newest.map(g=>[g.date,g.transactions.map(t=>t.id),g.net]),[['2026-11-01',['evening','income','new','legacy'],19.70],['2026-10-31',['old'],-99.99]]);
 assert.deepEqual(oldest.map(g=>[g.date,g.transactions.map(t=>t.id),g.net]),[['2026-10-31',['old'],-99.99],['2026-11-01',['legacy','new','income','evening'],19.70]]);
});
test('BUD-19 malformed dates must not roll into a valid chart bucket',()=>{
 const result=buildAnalyticsSeries([row('bad','2026-10-32',900),row('bad-leap','2026-02-29',800),row('bad-day','2026-11-31',700)],new Date(2026,11,1),'daily');
 assert.equal(result.expense,0);
 const march=buildAnalyticsSeries([row('bad-leap','2026-02-29',800)],new Date(2026,2,1),'daily');
 assert.equal(march.expense,0);
});
