import test from 'node:test';
import assert from 'node:assert/strict';
import {chartBarPercent,buildAnalyticsSeries,buildPayeeAnalytics} from '../utils/analyticsPresentation.ts';
test('zero, negative and nonfinite values do not invent chart volume',()=>{
 for(const v of [0,-1,NaN,Infinity])assert.equal(chartBarPercent(v,100),0);
 assert.equal(chartBarPercent(10,0),0);
});
test('small positive values keep their actual share instead of a decorative minimum',()=>{
 assert.equal(chartBarPercent(1,100),1);
 assert.equal(chartBarPercent(25,100),25);
 assert.equal(chartBarPercent(120,100),100);
});

test('analytics chart and recipient totals exclude explicitly scoped savings transfers, not ordinary saving categories',()=>{
 const period=new Date(2026,11,1),today=new Date(2026,11,9);
 const rows=[
  {date:'2026-12-09',type:'income',amount:1000.11,category:'salary'},
  {date:'2026-12-09',type:'expense',amount:150.22,category:'food',payee:'Shop'},
  {date:'2026-12-08',type:'expense',amount:20,category:'food',payee:'Shop'},
  {date:'2026-12-09',type:'expense',amount:200.12,category:'saving',savingsAccountScope:'personal'},
  {date:'2026-12-09',type:'income',amount:75,category:'saving',savingsAccountScope:'shared'},
 ];
 const daily=buildAnalyticsSeries(rows,period,'daily',null,today);
 assert.equal(daily.expense,170.22);assert.equal(daily.income,1000.11);
 assert.equal(daily.avgDaily,18.91);assert.equal(daily.list[8].expense,150.22);
 const weekly=buildAnalyticsSeries(rows,period,'weekly',null,today);
 assert.equal(weekly.expense,170.22);assert.equal(weekly.list[1].expense,170.22);
 const day=buildAnalyticsSeries(rows,period,'daily',today,today);
 assert.equal(day.expense,150.22);
 const groups=buildPayeeAnalytics(rows,[{id:'food',label:'Food'},{id:'saving',label:'Saving'}]);
 assert.equal(groups.length,1);assert.equal(groups[0].totalSpent,170.22);assert.equal(groups[0].payeesList[0].spent,170.22);
 const legacy={date:'2026-12-09',type:'expense',amount:5,category:'saving'};
 assert.equal(buildAnalyticsSeries([...rows,legacy],period,'daily',null,today).expense,175.22);
 assert.equal(buildPayeeAnalytics([...rows,legacy],[{id:'food',label:'Food'},{id:'saving',label:'Saving'}]).length,2);
});
