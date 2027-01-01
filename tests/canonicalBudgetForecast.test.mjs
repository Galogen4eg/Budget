import test from 'node:test';
import assert from 'node:assert/strict';
import {ordinaryForecastExpenses,forecastUntilSalary,forecastHasSufficientHistory} from '../utils/budgetPlanning.ts';
import {solisEligibleExpenses,solisObservedTrend} from '../utils/solisTrend.ts';
import {allocatedPaymentIds} from '../utils/budgetFinancialMath.ts';
const now=new Date(2027,0,1,12), row=(id,amount,date='2027-01-01',extra={})=>({id,amount,date,type:'expense',category:'food',note:'',...extra});
const actual=[
 row('ordinary-a',140,'2026-12-19'),row('ordinary-b',140),row('project',1400,'2026-12-25',{projectId:'pr'}),
 row('savings',700,'2026-12-25',{savingsAccountScope:'shared'}),row('legacy-savings',700,'2026-12-25',{category:'savings'}),
 row('inferred',200,'2026-12-25',{note:'Аренда'}),row('linked',500,'2026-12-25',{linkedExpenseId:'rent'}),
 row('future',999,'2027-01-02'),row('old',999,'2026-12-18'),row('invalid',999,'2026-02-31'),
 row('zero',0),row('subcent',.001),row('negative',-1),row('income',999,'2027-01-01',{type:'income'})
];
const paymentIds=allocatedPaymentIds({bills:[{id:'rent',name:'Аренда',amount:700}],debts:[],transactions:actual});
const estimate=(transactions,daysRemaining=5,totalBalance=100,reservedAmount=200,payments=paymentIds)=>forecastUntilSalary({transactions,paymentIds:payments,now,daysRemaining,totalBalance,reservedAmount});
test('both forecast horizons and observed trend use an identical actual positive 14-day population and signed shortage',()=>{
 assert.deepEqual([...paymentIds].sort(),['inferred','linked']);
 const ids=rows=>rows.map(r=>r.id);
 assert.deepEqual(ids(ordinaryForecastExpenses(actual,now,paymentIds)),['ordinary-a','ordinary-b']);
 assert.deepEqual(ids(solisEligibleExpenses(actual,now,paymentIds)),['ordinary-a','ordinary-b']);
 const points=solisObservedTrend(actual,new Date(2027,0,1),now,paymentIds);
 assert.equal(points.length,14);assert.equal(points[0].amount,140);assert.equal(points.at(-1).amount,140);
 const salary=estimate(actual,5),month=estimate(actual,4);
 assert.deepEqual([salary.averageDaily,month.averageDaily,salary.projectedSpending,month.projectedSpending],[20,20,100,80]);
 assert.deepEqual([salary.availableToday,salary.projectedFreeBalance,month.projectedFreeBalance],[0,-200,-180]);
 assert.equal(forecastHasSufficientHistory(salary),true);
 assert.equal(estimate(actual,5,300,200).projectedFreeBalance,0);
 assert.equal(estimate(actual,5,400,200).projectedFreeBalance,100);
});
test('dangling/conflicting references alone cannot waive ordinary expense; valid unique allocation excludes it',()=>{
 const rows=[row('dangling',49,'2027-01-01',{linkedExpenseId:'missing'}),row('conflict',50,'2027-01-01',{linkedExpenseId:'rent',linkedDebtId:'other'}),row('valid',200,'2027-01-01',{linkedExpenseId:'rent'}),row('ambiguous',60,'2027-01-01',{note:'Аренда и Свет'})];
 const ids=allocatedPaymentIds({bills:[{id:'rent',name:'Аренда',amount:200},{id:'light',name:'Свет',amount:60}],debts:[],transactions:rows});
 assert.deepEqual([...ids],['valid']);
 assert.deepEqual(ordinaryForecastExpenses(rows,now,ids).map(r=>r.id),['dangling','conflict','ambiguous']);
});
test('no history and single-row low confidence never become public zero estimates; genuine rounded zero survives',()=>{
 const none=estimate([]);assert.equal(none.projectedFreeBalance,null);assert.equal(forecastHasSufficientHistory(none),false);
 const single=estimate([row('a',100)]);assert.equal(single.hasHistory,true);assert.equal(forecastHasSufficientHistory(single),false);
 const zero=estimate([row('a',.01),row('b',.01)],2,100,100,new Set());
 assert.deepEqual([zero.averageDaily,zero.projectedSpending,zero.projectedFreeBalance,forecastHasSufficientHistory(zero)],[0,0,0,true]);
 assert.equal(forecastHasSufficientHistory(estimate([row('a',100),row('b',100)],0)),false);
});
test('Feb29 and date-only local calendar boundaries, including year crossing, are exact',()=>{
 const feb=new Date(2024,1,29,12), rows=[row('outside',1,'2024-02-15'),row('start',1,'2024-02-16'),row('end',2,'2024-02-29'),row('tomorrow',3,'2024-03-01')];
 assert.deepEqual(ordinaryForecastExpenses(rows,feb).map(r=>r.id),['start','end']);
});
