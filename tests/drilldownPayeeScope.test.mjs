import test from 'node:test';
import assert from 'node:assert/strict';
import * as analytics from '../utils/analyticsPresentation.ts';
import {monthlyMoneyTotals} from '../utils/budgetFinancialMath.ts';
const month=new Date(2026,10,1);
const row=(id,amount,type='expense',payee='',note='')=>({id,amount,type,payee,note,category:'food',date:'2026-11-03'});
const rows=[row('a',10.15,'expense','  Магазин  ','Чек'),row('b',20.05,'expense','','Магазин'),row('c',0.10,'expense','Магазин'),row('refund',50,'income','Магазин'),row('other',900,'expense','Другой'),row('none',11.11),row('blank',0.09,'expense','  ','  '),row('named',20,'expense','Другое')];
test('payee scope includes explicit payee and note fallback, across ledger, chart and merchant breakdown',()=>{
 const scoped=analytics.scopeAnalyticsPayee(rows,'Магазин');
 assert.deepEqual(scoped.map(r=>r.id),['a','b','c','refund']);
 assert.deepEqual(monthlyMoneyTotals(scoped),{expense:30.3,income:50,net:19.7});
 for(const granularity of ['daily','weekly']){
  const chart=analytics.buildAnalyticsSeries(scoped,month,granularity,null,new Date(2026,10,5));
  assert.equal(chart.expense,30.3);assert.equal(chart.income,50);
 }
 const groups=analytics.buildPayeeAnalytics(scoped,[{id:'food',label:'Продукты'}]);
 assert.equal(groups[0].totalSpent,30.3);assert.equal(groups[0].payeesList[0].name,'Магазин');
});
test('missing recipient is selectable, but does not absorb an actual named recipient',()=>{
 const unknown=analytics.scopeAnalyticsPayee(rows,'Без получателя');
 assert.deepEqual(unknown.map(r=>r.id),['none','blank']);
 assert.equal(monthlyMoneyTotals(unknown).expense,11.2);
 assert.deepEqual(analytics.scopeAnalyticsPayee(rows,'Другое').map(r=>r.id),['named']);
});
test('reset preserves input order and stale selection returns no rows',()=>{
 assert.deepEqual(analytics.scopeAnalyticsPayee(rows,null),rows);
 assert.deepEqual(analytics.scopeAnalyticsPayee(rows,'Удалённый магазин'),[]);
 assert.equal(rows.length,8);
});
