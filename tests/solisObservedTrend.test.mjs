import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solisObservedTrend,solisWeightedTrend} from '../utils/solisTrend.ts';
import {forecastUntilSalary} from '../utils/budgetPlanning.ts';
const row=(id,date,amount,extra={})=>({id,date,amount,type:'expense',category:'food',note:'',memberId:'member',...extra});
test('current rolling trend is fourteen actual days including previous month, no excluded or future rows',()=>{
 const now=new Date(2026,11,3,12),rows=[row('a','2026-11-20',1.25),row('b','2026-12-03',2.75),row('outside','2026-11-19',99),row('future','2026-12-04',99),row('linked','2026-12-03',99,{linkedExpenseId:'e'}),row('debt','2026-12-03',99,{linkedDebtId:'d'}),row('project','2026-12-03',99,{projectId:'p'}),row('savings','2026-12-03',99,{savingsAccountScope:'shared'}),row('salary','2026-12-03',99,{type:'income'})];
 const points=solisObservedTrend(rows,new Date(2026,11,1),now);assert.equal(points.length,14);assert.equal(points[0].amount,1.25);assert.equal(points.at(-1).amount,2.75);assert.equal(points.reduce((sum,p)=>sum+p.amount,0),4);
 const real=forecastUntilSalary({transactions:rows.filter(r=>!r.projectId),now,daysRemaining:3,totalBalance:100,reservedAmount:10});assert.equal(Math.round(points.reduce((sum,p)=>sum+p.amount,0)*100/14)/100,real.averageDaily);
 assert.equal(solisObservedTrend(rows,new Date(2027,0,1),now).length,0);
 const history=solisObservedTrend(rows,new Date(2026,10,1),now);assert.equal(history.length,14);assert.equal(history.reduce((sum,p)=>sum+p.amount,0),100.25);
});
test('weighted smoothing uses adjacent factual points including edge replication and no floor',()=>{
 const points=[{label:'a',amount:0},{label:'b',amount:34},{label:'c',amount:0}];const trend=solisWeightedTrend(points);assert.deepEqual(trend,[10,14,10]);assert.deepEqual(solisWeightedTrend([{label:'empty',amount:0}]),[0]);
});
