import test from 'node:test';
import assert from 'node:assert/strict';
import {warmFinancialRows,warmTransferRows,warmCategoryComparisons,warmCategoryDelta} from '../utils/warmFlows.ts';
import {monthlyMoneyTotals,cashFlowTotals} from '../utils/budgetFinancialMath.ts';
import {buildAnalyticsSeries,buildPayeeAnalytics} from '../utils/analyticsPresentation.ts';
const categories=[{id:'food',label:'Продукты'},{id:'coffee',label:'Кофе',parentId:'food'},{id:'transport',label:'Транспорт'}];
const row=(id,date,amount,category='food',type='expense',extra={})=>({id,date,amount,category,type,note:id,memberId:'member',...extra});
test('Flow financial analytics and actual account movements retain exact independent totals',()=>{
 const rows=[row('a','2026-03-01',10.11),row('b','2026-03-03',.01,'coffee'),row('i','2026-03-02',20,'salary','income'),row('out','2026-03-01',5.01,'food','expense',{savingsAccountScope:'shared'}),row('in','2026-03-02',1.01,'salary','income',{savingsAccountScope:'shared'})];
 const real=warmFinancialRows(rows),moves=warmTransferRows(rows);
 assert.deepEqual(monthlyMoneyTotals(rows),{income:20,expense:10.12,net:9.88});
 assert.deepEqual(cashFlowTotals(moves),{income:1.01,expense:5.01,net:-4});
 assert.equal(buildAnalyticsSeries(real,new Date(2026,2,1),'daily').expense,10.12);
 assert.equal(buildPayeeAnalytics(real,categories)[0].totalSpent,10.12);
 assert.equal(real.length,3);assert.equal(rows.length,5);
});
test('Comparable days use real prior denominator, descendant categories, zero bases and no future inflation',()=>{
 const rows=[row('prior-food','2026-02-01',10,'coffee'),row('prior-transport','2026-02-02',10,'transport'),row('prior-late','2026-02-28',100,'food'),row('current-food','2026-03-01',15,'food'),row('current-unknown','2026-03-04',2,'unknown'),row('future','2026-03-31',1000,'food'),row('future-only','2026-03-31',20,'new'),row('transfer','2026-02-02',200,'food','expense',{savingsAccountScope:'personal'})];
 const result=warmCategoryComparisons(rows,categories,new Date(2026,2,1),new Date(2026,2,4,12));
 assert.deepEqual(result.food,{days:4,previousAmount:10,previousShare:50,delta:50,currentComparable:15});
 assert.equal(result.uncategorized.delta,null);assert.equal(warmCategoryDelta(result.uncategorized.delta),'Нет базы');
 assert.equal(result.transport.delta,-100);
 assert.deepEqual(warmCategoryComparisons(rows,categories,new Date(2026,2,1),new Date(2026,2,4),new Date(2026,2,1)),{});
 assert.deepEqual(warmCategoryComparisons(rows,categories,new Date(2026,3,1),new Date(2026,2,4)),{});
});
