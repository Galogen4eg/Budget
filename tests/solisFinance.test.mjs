import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mandatoryPaymentStates,monthlyMoneyTotals,sumMoney} from '../utils/budgetFinancialMath.ts';
import {solisFinanceAxisMax,solisGoalDisplayPercent} from '../utils/solisFinancePresentation.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Finance uses the five reference workspaces and retains canonical Budget dashboard and real editors',()=>{
 const app=read('App.tsx'),b=read('components/TerraBudget.tsx'),finance=read('components/SolisFinanceWorkspace.tsx'),debt=read('components/DebtSnowball.tsx');
 for(const id of ['payments','savings','debts','subscriptions','analytics','dashboard'])assert.match(app,new RegExp('data-solis-section-button="'+id+'"'));
 assert.match(b,/if\(solisFinance==='payments'\)[\s\S]*?<SolisFinancePage view="payments">[\s\S]*?renderMandatoryPayments\(solisCompact\?'mobile':'desktop'\)/);
 assert.match(b,/calculateFamilyBudgetProjection\(/);assert.match(b,/onToggleMandatoryPaid\(exp.id\)/);
 assert.match(b,/onSaveRate=\{async rate=>\{await updateSettings\(personalOnly\?\{personalSavingsRate:rate\}:\{savingsRate:rate\}\)/);
 assert.match(b,/onSaveManual=\{async amount=>\{await updateSettings\(personalOnly\?\{personalManualReservedAmount:amount\}:\{manualReservedAmount:amount\}\)/);
 assert.match(finance,/projectSavingsAccount\(/);assert.match(finance,/<SettingsValue label="Ручной резерв"/);
 assert.match(app,/setIsAddModalOpen\(true,direction\)/);assert.match(app,/initialSavingsDirection=\{initialSavingsDirection\}/);
 assert.match(app,/onSave=\{handleGoalSave\}/);assert.match(app,/budgetMonthScope:true,actualOnly:true,budgetMemberId:!householdPersonal&&!personalDisplayOnly&&budgetMode==='personal'\?feedOwner:undefined/);
 assert.match(debt,/data-solis-finance-view=\{solisFinance\?"debts":undefined\}/);assert.match(debt,/openPaymentAction\(debt.id,isPaidThisMonth\)/);
 const gap=finance.split('export function SolisSubscriptionsGap')[1].split('type Bucket=')[0];
 assert.match(gap,/Управление подписками пока недоступно/);assert.doesNotMatch(gap,/0 ₽|checkbox|toggle|onSave|paused/);
});

test('Finance presentation preserves actual ledger totals, partial and manual payment distinction',()=>{
 const bills=[{id:'bill',name:'Интернет',amount:20}],rows=[{id:'paid',type:'expense',amount:4.5,linkedExpenseId:'bill'},{id:'deposit',type:'expense',amount:5.01,savingsAccountScope:'shared'},{id:'withdrawal',type:'income',amount:1.01,savingsAccountScope:'shared'},{id:'salary',type:'income',amount:100.2}];
 const ordinary=mandatoryPaymentStates(bills,rows,[])[0],manual=mandatoryPaymentStates(bills,rows,['bill'])[0];
 assert.equal(ordinary.paidAmount,4.5);assert.equal(ordinary.amountNeeded,15.5);assert.equal(manual.paidAmount,4.5);assert.equal(manual.amountNeeded,0);
 const totals=monthlyMoneyTotals(rows);assert.deepEqual({income:totals.income,expense:totals.expense,net:totals.net},{income:100.2,expense:4.5,net:95.7});
 const finance=read('components/SolisFinanceWorkspace.tsx'),budget=read('components/TerraBudget.tsx');
 assert.match(budget,/actualPaid:fact,coveredByOperations,coveredByManual,outstanding,outsidePlan[\s\S]*=mandatoryPaymentTotals\(monthlyPaymentStates\)/);
 assert.match(budget,/id="solis-payments-outstanding" value=\{reserveRestricted\?'Недоступно':!privacy&&incomplete&&!hasKnownPlan\?'Не рассчитано':amount\(outstanding\)\}/);
 assert.match(finance,/const realRows=useMemo\(\(\)=>warmFinancialRows\(periodRows\)/);
 assert.match(finance,/monthlyMoneyTotals\(periodRows\)/);assert.match(finance,/buildBudgetCategoryBreakdown\(realRows,categories\)/);assert.match(finance,/buildAnalyticsSeries\(realRows,month,'daily'\)/);
 assert.match(finance,/scopeKnown/);assert.match(finance,/privacy\?<div className="solis-goal-well solis-private-panel"/);
 assert.match(finance,/privacy\?<div className="solis-private-panel" role="status">Диаграмма скрыта/);
});

test('Finance chart scales to actual small budgets and goal percent never falsely reaches 100',()=>{
 assert.equal(solisFinanceAxisMax([{income:100.2,expense:14.82}]),150);
 assert.equal(solisFinanceAxisMax([{income:.01,expense:0}]),.03);
 assert.equal(solisFinanceAxisMax([{income:0,expense:0}]),3);
 assert.ok(solisFinanceAxisMax([{income:485000,expense:144789}])>=485000*1.15);
 assert.equal(solisGoalDisplayPercent(99.99999999999),99.9);
 assert.equal(solisGoalDisplayPercent(14.000000000000002),14);
 assert.equal(solisGoalDisplayPercent(100),100);
});
