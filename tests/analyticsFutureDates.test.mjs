import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAnalyticsSeries} from '../utils/analyticsPresentation.ts';
const expense=(date,amount)=>({date,amount,type:'expense'});
const income=(date,amount)=>({date,amount,type:'income'});
const month=new Date(2026,1,1),today=new Date(2026,1,10,12);
test('current month charts retain future-dated ledger entries but average only elapsed expense',()=>{
 const rows=[expense('2026-02-01',0.1),expense('2026-02-10T23:59:59',0.2),expense('2026-02-25',999.99),income('2026-02-28',25.01)];
 for(const grouping of ['daily','weekly']){
  const result=buildAnalyticsSeries(rows,month,grouping,null,today);
  assert.equal(result.expense,1000.29);
  assert.equal(result.income,25.01);
  assert.equal(result.avgDaily,0.03);
  assert.equal(result.days,10);
  assert.equal(result.hasFutureAmounts,true);
  assert.equal(Math.round(result.list.reduce((sum,p)=>sum+p.expense,0)*100),100029);
 }
});
test('future selected month and day show registered amounts but have no elapsed days',()=>{
 const march=new Date(2026,2,1),day=new Date(2026,2,7);
 for(const selected of [null,day]){
  const result=buildAnalyticsSeries([expense('2026-03-07',10.05)],march,'daily',selected,today);
  assert.equal(result.expense,10.05);
  assert.equal(result.days,0);
  assert.equal(result.avgDaily,0);
  assert.equal(result.hasFutureAmounts,true);
 }
});
test('past leap month, selected today and invalid dates preserve elapsed averages',()=>{
 const past=buildAnalyticsSeries([expense('2024-02-29',29),expense('2024-02-30',1000)],new Date(2024,1,1),'weekly',null,today);
 assert.equal(past.days,29);assert.equal(past.expense,29);assert.equal(past.avgDaily,1);assert.equal(past.hasFutureAmounts,false);
 const current=buildAnalyticsSeries([expense('2026-02-10T23:59:59',10.01)],month,'daily',today,today);
 assert.equal(current.days,1);assert.equal(current.avgDaily,10.01);assert.equal(current.hasFutureAmounts,false);
});
