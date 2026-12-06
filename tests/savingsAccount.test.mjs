import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSavingsAccountOpening,projectSavingsAccount,validateSavingsAccountTransfer,assertSavingsAccountOpening,sameSavingsAccountOpening,savingsAccountOpeningKey,assertSavingsTransferWrite,assertSavingsTransferOpening} from '../utils/savingsAccount.ts';
import {monthlyMoneyTotals,cashFlowTotals,ledgerBalance,mandatoryPaymentStates} from '../utils/budgetFinancialMath.ts';
import {buildBudgetCategoryBreakdown,isUncategorizedBudgetExpense} from '../utils/budgetCategoryBreakdown.ts';
import {buildCategoryBudgetRows} from '../utils/budgetPlanning.ts';
import {buildBudgetDayMoney} from '../utils/budgetDayMoney.ts';
import {buildMonthlyBudgetReport} from '../utils/budgetMonthlyReport.ts';
import {overviewPeriodComparison,overviewAttention} from '../utils/overviewPresentation.ts';
import {isGoalSavingsTransfer,savingsContributionKopecks,assertBulkDeleteSafe} from '../utils/transactionSavingsConsistency.ts';
import {isSavingsTransfer} from '../utils/savingsSync.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';

const row=(id,type,amount,extra={})=>({id,type,amount,memberId:'a',category:'food',note:'',date:'2026-12-01',...extra});
const deposit=row('dep','expense',5000.15,{savingsAccountScope:'shared'});
const withdrawal=row('return','income',2000.05,{savingsAccountScope:'shared'});
const opening={amount:25000,date:'2026-12-01'};
const project=(transactions,overrides={})=>projectSavingsAccount({opening,transactions,scope:{kind:'shared'},asOf:'2026-12-06',...overrides});
test('deposit and withdrawal conserve combined assets without counting as income or consumption',()=>{
 const rows=[deposit,withdrawal];
 assert.equal(project(rows).balance,28000.1);
 assert.deepEqual(monthlyMoneyTotals(rows),{income:0,expense:0,net:0});
 assert.deepEqual(cashFlowTotals(rows),{income:2000.05,expense:5000.15,net:-3000.1});
 assert.equal(ledgerBalance(rows,45000,'2026-12-01'),41999.9);
 assert.equal(ledgerBalance(rows,45000,'2026-12-01')+project(rows).balance,70000);
});
test('edit amount, delete, undo and replay of one authoritative record have no accumulated deltas',()=>{
 assert.equal(project([deposit]).balance,30000.15);
 const edited={...deposit,amount:5000.25};
 assert.equal(project([edited]).balance,30000.25);
 assert.equal(project([edited]).balance,30000.25);
 assert.equal(project([]).balance,25000);
 assert.equal(project([withdrawal]).balance,22999.95);
 assert.equal(project([edited,edited]).status,'invalid');
});
test('scope isolation: shared, own personal, another member, legacy goal and external transfers',()=>{
 const own={...deposit,id:'own',savingsAccountScope:'personal',amount:110};
 const other={...own,id:'other',memberId:'b',amount:990};
 const legacy={...deposit,id:'legacy',savingsAccountScope:undefined,linkedGoalId:'g'};
 const external={...legacy,id:'bank',linkedGoalId:undefined,externalSavingsConfirmed:true};
 const rows=[deposit,own,other,legacy,external];
 assert.equal(project(rows).balance,30000.15);
 assert.equal(project(rows,{scope:{kind:'personal',memberId:'a'}}).balance,25110);
 assert.equal(project(rows,{scope:{kind:'personal',memberId:'b'}}).balance,25990);
 assert.equal(project(rows,{scope:{kind:'personal',memberId:''}}).status,'invalid');
 assert.equal(monthlyMoneyTotals([legacy,external]).expense,10000.3);
});
test('opening is start of day, future and prior transfers are not double counted',()=>{
 const before={...deposit,id:'before',date:'2026-11-30'};
 const future={...deposit,id:'future',date:'2026-12-07'};
 assert.equal(project([before,deposit,future]).balance,30000.15);
 assert.equal(project([before,deposit,future],{asOf:'2026-12-07'}).balance,35000.3);
 assert.equal(project([deposit],{opening:{amount:7,date:'2026-12-07'}}).status,'notStarted');
 assert.equal(project([deposit],{opening:null}).status,'unset');
 assert.equal(project([],{opening:{amount:0,date:'2026-12-01'}}).balance,0);
 assert.equal(project([withdrawal],{opening:{amount:0,date:'2026-12-01'}}).status,'overdrawn');
 assert.equal(project([withdrawal],{opening:{amount:0,date:'2026-12-01'}}).balance,-2000.05);
});
test('opening accepts zero and exact kopecks, rejects malformed or imprecise amounts/dates',()=>{
 assert.deepEqual(parseSavingsAccountOpening('12 345,67','2026-12-01'),{amount:12345.67,date:'2026-12-01'});
 assert.deepEqual(parseSavingsAccountOpening('0','2026-12-01'),{amount:0,date:'2026-12-01'});
 for(const raw of ['','-1','1.001','NaN','1e6','Infinity','9999999999999999999'])assert.equal(parseSavingsAccountOpening(raw,'2026-12-01'),null);
 assert.equal(parseSavingsAccountOpening('1','2026-02-30'),null);
 assert.equal(project([],{opening:{amount:-5,date:'2026-12-01'}}).status,'invalid');
});
test('account transfers cannot also update goals, settle debts or be silently treated as legacy transfers',()=>{
 assert.doesNotThrow(()=>validateSavingsAccountTransfer(deposit));
 for(const extra of [{linkedGoalId:'g'},{linkedExpenseId:'bill'},{linkedDebtId:'debt'},{externalSavingsConfirmed:true},{amount:0},{amount:-1},{amount:1.001},{memberId:''},{date:'bad'},{type:'transfer'}]){
  assert.throws(()=>validateSavingsAccountTransfer({...deposit,...extra}),/Некорректный перевод/);
 }
 assert.equal(isSavingsTransfer(deposit),true);
 assert.equal(isGoalSavingsTransfer(deposit),false);
 assert.equal(savingsContributionKopecks(deposit),0);
 assert.throws(()=>assertBulkDeleteSafe([deposit],[deposit.id]),/накоплен/);
});
test('transfer is still a history/calendar record but excluded from spending statistics and obligations',()=>{
 const ordinary=row('food','expense',123.45);
 const wage=row('income','income',10000,{category:'salary'});
 const rows=[ordinary,wage,deposit,withdrawal];
 const categories=[{id:'food',label:'Еда'},{id:'salary',label:'Зарплата'}];
 assert.deepEqual(monthlyMoneyTotals(rows),{income:10000,expense:123.45,net:9876.55});
 assert.equal(buildBudgetCategoryBreakdown(rows,categories)[0].sum,123.45);
 assert.equal(buildCategoryBudgetRows(rows,categories,{food:1000})[0].spent,123.45);
 assert.equal(buildMonthlyBudgetReport(rows,categories,{food:1000},new Date(2026,11,1)).expense,123.45);
 assert.deepEqual(buildBudgetDayMoney(rows,new Date(2026,11,1))[1],{income:10000,expense:123.45,net:9876.55,count:4});
 assert.equal(mandatoryPaymentStates([{id:'b',name:'Еда',amount:100}], [{...deposit,note:'Еда'}],[])[0].paidAmount,0);
 assert.equal(isUncategorizedBudgetExpense({...deposit,category:'unknown'},new Map()),false);
 assert.deepEqual(overviewAttention([], [{...deposit,category:'unknown'}],[],new Date(2026,11,6),0).missingIds,[]);
 assert.equal(overviewPeriodComparison([ordinary,deposit,{...ordinary,id:'prior',date:'2026-11-01'}],new Date(2026,11,1),new Date(2026,11,6)).current,123.45);
});
test('confirmed deposit fulfils savings target once, withdrawal is not salary and reserve stays independent',()=>{
 const salary=row('salary','income',100000,{category:'salary'});
 const transferred={...deposit,amount:6000.15};
 const back={...withdrawal,amount:1000.1,category:'salary'};
 const p=calculateFamilyBudgetProjection({transactions:[salary,transferred,back],monthTransactions:[salary,transferred,back],bills:[],categories:[],manuallyPaidIds:[],initialBalance:0,savingsRate:10,manualReservedAmount:300.05,goalSavedAmounts:[40000]});
 assert.equal(p.monthlySalary,100000);
 assert.equal(p.ledger,94999.95);
 assert.equal(p.savingsReserve,4999.95);
 assert.equal(p.manualReserve,300.05);
 assert.equal(p.availableBalance,89699.95);
});

test('opening persistence rejects malformed and future baselines; compares whole expected value',()=>{
 const opening={amount:0,date:'2026-12-01'};
 assert.doesNotThrow(()=>assertSavingsAccountOpening(opening,'2026-12-06'));
 for(const invalid of [{...opening,amount:-1},{...opening,amount:0.001},{...opening,date:'2026-12-07'},{...opening,date:'2026-02-30'},{amount:5},{...opening,extra:true}]){
  assert.throws(()=>assertSavingsAccountOpening(invalid,'2026-12-06'));
 }
 assert.equal(sameSavingsAccountOpening(undefined,null),true);
 assert.equal(sameSavingsAccountOpening(opening,{date:opening.date,amount:0}),true);
 assert.equal(sameSavingsAccountOpening(opening,{...opening,amount:1}),false);
 assert.equal(sameSavingsAccountOpening(opening,{...opening,date:'2026-12-02'}),false);
 assert.equal(savingsAccountOpeningKey('personal'),'personalSavingsAccountOpening');
 assert.equal(savingsAccountOpeningKey('shared'),'savingsAccountOpening');
});

test('internal transfer writes preserve scope and owner; opening and local day are validated',()=>{
 const row={id:'transfer1',memberId:'a',type:'expense',amount:12.34,date:'2026-12-03',savingsAccountScope:'shared'};
 const opening={amount:25000,date:'2026-12-01'};
 assert.doesNotThrow(()=>assertSavingsTransferWrite(null,row));
 assert.doesNotThrow(()=>assertSavingsTransferWrite(row,{...row,amount:13.45,type:'income'}));
 assert.throws(()=>assertSavingsTransferWrite(row,{...row,savingsAccountScope:undefined}));
 assert.throws(()=>assertSavingsTransferWrite(row,{...row,savingsAccountScope:'personal'}));
 assert.throws(()=>assertSavingsTransferWrite(row,{...row,memberId:'b'}));
 assert.throws(()=>assertSavingsTransferWrite({...row,savingsAccountScope:undefined},row));
 assert.throws(()=>assertSavingsTransferWrite(null,{...row,linkedGoalId:'g'}));
 assert.doesNotThrow(()=>assertSavingsTransferOpening(row,opening,'2026-12-06'));
 assert.throws(()=>assertSavingsTransferOpening(row,null,'2026-12-06'));
 assert.throws(()=>assertSavingsTransferOpening({...row,date:'2026-11-30'},opening,'2026-12-06'));
 assert.throws(()=>assertSavingsTransferOpening({...row,date:'2026-12-07'},opening,'2026-12-06'));
});
