import test from 'node:test';
import assert from 'node:assert/strict';
import {
 executeAssistantTools,buildAnswerContext,verifiedAssistantFallback,directAssistantReply,plannerContext
} from '../utils/budgetAssistantTools.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
import {budgetTransactionMonth,ledgerBalanceAsOf,mandatoryPaymentStates} from '../utils/budgetFinancialMath.ts';
import {readFileSync} from 'node:fs';
const day='2027-01-15',month='2027-01',huge=9007199254740991;
const bill={id:'bad',name:'QA обязательство',amount:0,day:20,memberId:'me',remind:false};
const valid={id:'known',name:'QA действующий платёж',amount:100,day:18,memberId:'me',remind:false};
const debt={id:'d',name:'QA долг',linkedExpenseId:'bad',monthlyPayment:0,currentBalance:500,memberId:'me',totalAmount:1000,color:'#4A7C59'};
const posted=(id,amount,extra={})=>({id,amount,date:day,type:'expense',category:'food',note:id,memberId:'me',...extra});
const rows=[posted('actual',25,{linkedExpenseId:bill.id}),posted('future',777,{linkedExpenseId:bill.id,date:'2027-01-20'}),posted('internal',10,{savingsAccountScope:'shared'})];
const source=(bills=[bill],debts=[],transactions=rows,settings={},extra={})=>({
 privateView:false,personal:false,ownerId:'me',scope:'family',today:day,currency:'₽',financialReady:true,financialCatalogReady:true,plansReady:true,shoppingReady:true,
 settings:{mandatoryExpenses:bills,manualPaidExpenses:{},salaryDates:[20],enableSmartReserve:true,manualReservedAmount:0,savingsRate:0,initialBalance:1000,initialBalanceDate:'2027-01-01',...settings},
 transactions,categories:[{id:'food',label:'Продукты',transactionType:'expense'}],members:[{id:'me',name:'QA'},{id:'other',name:'Другой'}],goals:[],debts,events:[],shopping:[],knowledge:[],
 balance:ledgerBalanceAsOf(transactions,1000,'2027-01-01',day),...extra
});
const execute=d=>executeAssistantTools([{tool:'payments'},{tool:'budget'}],d);
const payment=(r,id=0)=>r[0].items.items[id];
const noMalformedReserve=r=>{
 assert.equal(r.reserve,null);assert.equal(r.available,null);
 for(const key of ['dailyUntilSalary','dailyRemaining','todayOutsideReserve','todayReserveBacked','dailyOverage'])assert.equal(r[key],null,key);
 assert.equal(r.reserveUnconfirmed,true);assert.match(r.note,/не определены.*без корректной суммы/);
};
const projection=d=>{
 const monthRows=d.transactions.filter(tx=>budgetTransactionMonth(tx.date)===month);
 return calculateFamilyBudgetProjection({
  transactions:d.transactions,monthTransactions:monthRows,bills:d.settings.mandatoryExpenses,debts:d.debts,categories:d.categories,
  manuallyPaidIds:d.settings.manualPaidExpenses?.[month]??[],initialBalance:1000,initialBalanceDate:'2027-01-01',asOfDay:day,monthKey:month,dailyGuideDays:5,
  enableSmartReserve:d.settings.enableSmartReserve,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[]
 });
};
const aggregate=(p,scope='family',ownerId='me')=>({scope,ownerId,reserve:p.reservedAmount,available:p.actualAvailableBalance,daily:p.dailyGuide,days:5});
const serialized=(results,d)=>[JSON.stringify(results),buildAnswerContext(results,[],d),verifiedAssistantFallback(results,d)];
function assertUnknownRow(row,paid=25,manual=false){
 assert.equal(row.amount,null);assert.equal(row.amountNeeded,null);assert.equal(row.isPaid,null);
 assert.equal(row.scheduleAmountUnknown,true);assert.equal(row.paidAmount,paid);assert.equal(row.isManuallyPaid,manual);
 assert.equal(row.estimatedRequiredAmount,undefined);
}
test('visible malformed standalone values produce null, exact posted fact and no unconfirmed reserve, through actual tools and fallback',()=>{
 for(const amount of [0,-5,NaN,null,10.001,huge,Infinity]){
  const d=source([{...bill,amount}]);
  const before=structuredClone(d),r=execute(d);
  assertUnknownRow(payment(r));noMalformedReserve(r[1]);
  assert.equal(r[1].balance,965);assert.equal(r[1].todaySpent,25);assert.equal(r[1].expense,25);assert.equal(r[1].income,0);
  assert.doesNotMatch(JSON.stringify(r),/9007199254740991|900719925474099100|10\.001|777/);
  const context=JSON.parse(buildAnswerContext(r,[],d));assert.deepEqual(context.results,r);
  const answer=verifiedAssistantFallback(r,d);
  assert.match(answer,/сумма и остаток не определены/);assert.match(answer,/операциями: 25,00/);assert.match(answer,/Резерв: не определено/);assert.match(answer,/Фактически сегодня потрачено: 25,00/);
  assert.doesNotMatch(answer,/9[\s\u00a0]007[\s\u00a0]199|777,00|10,00/);
  assert.deepEqual(d,before);
 }
});
test('existing manual acknowledgement is not actual payment or known schedule; unrelated valid subtotal still visible',()=>{
 const mixed=[...rows,posted('known-part',20,{linkedExpenseId:valid.id})];
 const d=source([{...bill,amount:huge},valid],[],mixed,{manualPaidExpenses:{[month]:[bill.id]}});
 const r=execute(d);assertUnknownRow(payment(r),25,true);noMalformedReserve(r[1]);
 assert.equal(payment(r,1).amount,100);assert.equal(payment(r,1).amountNeeded,80);assert.equal(payment(r,1).paidAmount,20);
 assert.equal(r[1].balance,945);assert.equal(r[1].expense,45);assert.equal(r[1].todaySpent,45);
 assert.match(verifiedAssistantFallback(r,d),/ручная отметка \(не расходная операция\)/);
 for(const text of serialized(r,d))assert.doesNotMatch(text,/9007199254740991|9[\s\u00a0]007[\s\u00a0]199/);
});
test('linked both-invalid is wholly unknown, one valid side is an estimate, closed zero legitimately has no schedule',()=>{
 const both=source([{...bill,linkedDebtId:'d',amount:huge}],[{...debt,monthlyPayment:0}]);
 const r=execute(both);assertUnknownRow(payment(r));assert.equal(payment(r).amountMismatch,true);noMalformedReserve(r[1]);
 for(const text of serialized(r,both))assert.doesNotMatch(text,/9007199254740991|9[\s\u00a0]007[\s\u00a0]199/);
 for(const [nominal,linked,expected,recorded] of [[huge,200,200,null],[100,0,100,100]]){
  const d=source([{...bill,linkedDebtId:'d',amount:nominal}],[{...debt,monthlyPayment:linked}]);
  const r=execute(d),row=payment(r);assert.equal(row.amount,recorded);assert.equal(row.estimatedRequiredAmount,expected);assert.equal(row.paidAmount,25);
  assert.equal(row.amountNeeded,expected-25);assert.equal(row.isPaid,false);assert.equal(row.scheduleAmountUnknown,undefined);
  assert.equal(r[1].reserve,expected-25);assert.equal(r[1].available,965-(expected-25));assert.equal(r[1].reserveUnconfirmed,undefined);
  assert.match(verifiedAssistantFallback(r,d),/оценка плана/);
 }
 const closed=source([{...bill,amount:0,linkedDebtId:'d'}],[{...debt,currentBalance:0,monthlyPayment:0}]);
 const cr=execute(closed),c=payment(cr);
 assert.equal(c.due,null);assert.equal(c.noScheduledPayment,true);assert.equal(c.amount,null);assert.equal(c.amountNeeded,0);
 assert.equal(c.paidAmount,25);assert.equal(c.scheduleAmountUnknown,undefined);assert.equal(cr[1].reserve,0);assert.equal(cr[1].available,965);
 assert.match(verifiedAssistantFallback(cr,closed),/долг закрыт, взнос не предусмотрен.*операциями: 25,00/);
});
test('scope-matched precomputed huge projection cannot override unknown guard; smart-off stays independent',()=>{
 const bad=source([{...bill,amount:huge}]);const p=projection(bad);
 assert.ok(p.reservedAmount>1e12);
 for(const scoped of [aggregate(p),aggregate(p,'personal','other')]){
  const d={...bad,paymentStates:p.monthlyPaymentStates,budgetProjection:scoped};
  const r=execute(d);assertUnknownRow(payment(r));noMalformedReserve(r[1]);
  assert.equal(r[1].todaySpent,25);assert.equal(r[1].balance,965);
  for(const text of serialized(r,d))assert.doesNotMatch(text,/9007199254740991|9[\s\u00a0]007[\s\u00a0]199/);
 }
 const off=source([{...bill,amount:huge}],[],rows,{enableSmartReserve:false});
 for(const d of [off,{...off,paymentStates:projection(off).monthlyPaymentStates,budgetProjection:aggregate(projection(off))}]){
  const r=execute(d);assertUnknownRow(payment(r));
  assert.equal(r[1].reserve,0);assert.equal(r[1].available,965);assert.equal(r[1].reserveUnconfirmed,undefined);
  assert.equal(r[1].todaySpent,25);assert.ok(typeof r[1].dailyUntilSalary==='number');
  assert.equal(r[1].todayOutsideReserve,25);assert.equal(r[1].todayReserveBacked,0);
 }
});
test('valid baseline and accepted aggregate keep exact reserve and actuals; wrong aggregate ignored',()=>{
 const d=source([{...bill,amount:100}]);const p=projection(d),r=execute(d);
 assert.equal(payment(r).amount,100);assert.equal(payment(r).amountNeeded,75);assert.equal(payment(r).paidAmount,25);
 assert.equal(payment(r).scheduleAmountUnknown,undefined);assert.equal(r[1].reserve,75);assert.equal(r[1].available,890);assert.equal(r[1].todaySpent,25);
 const pre=execute({...d,paymentStates:p.monthlyPaymentStates,budgetProjection:aggregate(p)});
 assert.equal(pre[1].reserve,p.reservedAmount);assert.equal(pre[1].dailyRemaining,p.dailyGuide.remaining);
 const wrong=execute({...d,budgetProjection:{...aggregate(p,'personal','other'),reserve:999999}});
 assert.equal(wrong[1].reserve,75);
 const balanceReply=directAssistantReply('Какой баланс?',d);assert.match(balanceReply,/965,00/);
});
test('restricted own nominal only; no hidden malformed flags, amounts, or actuals, and privacy remains blocked',()=>{
 for(const ownAmount of [100,huge]){
  const visible={...bill,amount:ownAmount,linkedDebtId:'d'};
  const hidden={...debt,memberId:'other',name:'QA секретный долг',monthlyPayment:huge};
  const hiddenRows=[posted('hidden-paid',43210.67,{memberId:'other',linkedExpenseId:visible.id})];
  const evidence=mandatoryPaymentStates([visible],hiddenRows,[],[hidden],{monthKey:month,asOfDay:day});
  const d=source([visible],[],hiddenRows,{},{
   personal:true,scope:'personal',balance:1000,restrictedPaymentIds:[visible.id],paymentStates:evidence
  });
  const r=execute(d),row=payment(r);
  assert.equal(row.amount,ownAmount===100?100:null);assert.equal(row.restrictedLink,true);
  assert.equal(row.amountNeeded,null);assert.equal(row.paidAmount,null);assert.equal(row.scheduleAmountUnknown,undefined);assert.equal(row.estimatedRequiredAmount,undefined);
  assert.equal(r[1].reserve,null);assert.equal(r[1].available,null);assert.equal(r[1].dailyUntilSalary,null);assert.equal(r[1].todaySpent,null);
  assert.equal(r[1].reserveUnconfirmed,undefined);assert.match(r[1].note,/скрыты в личном режиме/);
  for(const value of serialized(r,d))assert.doesNotMatch(value,/9007199254740991|43210\.67|QA секретный долг|reserveUnconfirmed/);
 }
 const privateData=source([{...bill,amount:huge}],[],rows,{}, {privateView:true});
 assert.throws(()=>execute(privateData),/приватност/);assert.equal(plannerContext(privateData,[{role:'user',text:'private'}]).history.length,0);
});
test('catalog/readiness barriers take precedence, no hidden diagnostic; conversational history preserved',()=>{
 const d=source([{...bill,amount:huge}],[],rows,{}, {financialCatalogReady:false});
 const r=execute(d);assert.equal(r[1].reserve,null);assert.equal(r[1].todaySpent,null);assert.equal(r[1].reserveUnconfirmed,undefined);assert.match(r[1].note,/каталога категорий/);
 const notReady=execute({...d,financialReady:false});assert.ok(notReady.every(x=>x.error));assert.doesNotMatch(JSON.stringify(notReady),/9007199254740991/);
 const ready={...d,financialCatalogReady:true};
 const history=[{role:'user',text:'Я записал число 9007199254740991, это моя история.'}];
 const context=JSON.parse(buildAnswerContext(execute(ready),history,ready));
 assert.equal(context.history[0].text,history[0].text);assert.doesNotMatch(JSON.stringify(context.results),/9007199254740991/);
 const server=readFileSync(new URL('../functions/cloudflareAiService.cjs',import.meta.url),'utf8');
 assert.match(server,/null означает «не определено», а не ноль; при scheduleAmountUnknown, reserveUnconfirmed или scheduleUnconfirmed не восстанавливай неизвестные суммы/);
});

const combined=d=>executeAssistantTools([{tool:'payments'},{tool:'budget'},{tool:'debts'}],d);
const actionableUnknown=x=>{
 assert.equal(x.scheduleUnconfirmed,true);assert.equal(x.noScheduledPayment,false);
 for(const key of ['minPayment','monthlyPayment','dueDate','paymentDay'])assert.equal(x[key],null,key);
};
const scheduleDebt=(values={})=>({...debt,linkedExpenseId:null,dueDate:'2027-01-20',paymentDay:20,...values});
test('combined tool/context/fallback cannot leak the same unsafe linked amount through visible debt tool or actionable standalone',()=>{
 const linked={...debt,monthlyPayment:huge,minPayment:huge,dueDate:'2027-01-20',paymentDay:20};
 const standalone=scheduleDebt({id:'standalone',name:'QA самостоятельный долг',monthlyPayment:huge,minPayment:huge,currentBalance:900});
 const d=source([{...bill,linkedDebtId:'d',amount:huge}],[linked,standalone]);
 const before=structuredClone(d),r=combined(d);
 assertUnknownRow(payment(r));noMalformedReserve(r[1]);assert.equal(r[1].todaySpent,25);
 const debts=r[2];assert.equal(debts.totalBalance,1400);
 for(const [x,expectedBalance] of [[debts.items.items[0],500],[debts.items.items[1],900]]){
  actionableUnknown(x);assert.equal(x.balance,expectedBalance);assert.equal(x.total,1000);
  assert.equal(x.recordedMinPayment,null);assert.equal(x.recordedMonthlyPayment,null);
  assert.equal(x.recordedDueDate,'2027-01-20');assert.equal(x.recordedPaymentDay,20);
 }
 for(const value of serialized(r,d))assert.doesNotMatch(value,/9007199254740991|900719925474099100|9[\s\u00a0]007[\s\u00a0]199/);
 assert.match(verifiedAssistantFallback(r,d),/QA самостоятельный долг.*график взносов требует проверки/);
 const history=[{role:'user',text:'Исходное значение 9007199254740991 — моя запись.'}];
 const context=JSON.parse(buildAnswerContext(r,history,d));assert.equal(context.history[0].text,history[0].text);assert.doesNotMatch(JSON.stringify(context.results),/9007199254740991/);
 assert.deepEqual(d,before);
});
test('standalone schedule requires valid positive monthly; optional minimum missing allowed, explicit malformed minimum withheld',()=>{
 for(const bad of [0,-5,NaN,null,undefined,10.001,huge,Infinity]){
  const d=source([], [scheduleDebt({monthlyPayment:bad,minPayment:50})],[]);
  const x=combined(d)[2].items.items[0];actionableUnknown(x);
  assert.equal(x.recordedMonthlyPayment,null);assert.equal(x.recordedMinPayment,50);
  assert.equal(x.recordedDueDate,'2027-01-20');assert.equal(x.recordedPaymentDay,20);
 }
 for(const bad of [0,-5,NaN,10.001,huge,Infinity]){
  const d=source([], [scheduleDebt({monthlyPayment:100,minPayment:bad})],[]);
  const x=combined(d)[2].items.items[0];actionableUnknown(x);
  assert.equal(x.recordedMinPayment,null);assert.equal(x.recordedMonthlyPayment,100);
 }
 for(const absent of [undefined,null]){
  const x=combined(source([], [scheduleDebt({monthlyPayment:100,minPayment:absent})],[]))[2].items.items[0];
  assert.equal(x.scheduleUnconfirmed,false);assert.equal(x.monthlyPayment,100);assert.equal(x.minPayment,null);assert.equal(x.dueDate,'2027-01-20');
 }
 const invalidDates=combined(source([], [scheduleDebt({monthlyPayment:100,minPayment:50,dueDate:'2027-02-31',paymentDay:huge})],[]))[2].items.items[0];
 assert.equal(invalidDates.recordedDueDate,null);assert.equal(invalidDates.recordedPaymentDay,null);assert.equal(invalidDates.dueDate,null);assert.equal(invalidDates.paymentDay,null);
});
test('true closure and one-valid-side estimate keep historical valid schedule fields and no fabricated action',()=>{
 for(const [amount,min] of [[0,0],[huge,huge],[100,50]]){
  const closed=scheduleDebt({currentBalance:0,monthlyPayment:amount,minPayment:min});
  const d=source([], [closed],[]),x=combined(d)[2].items.items[0];
  assert.equal(x.noScheduledPayment,true);assert.equal(x.scheduleUnconfirmed,false);
  for(const key of ['minPayment','monthlyPayment','dueDate','paymentDay'])assert.equal(x[key],null,key);
  assert.equal(x.recordedMonthlyPayment,amount===huge?null:amount);assert.equal(x.recordedMinPayment,min===huge?null:min);
  assert.equal(x.recordedDueDate,'2027-01-20');assert.equal(x.recordedPaymentDay,20);
 }
 for(const [nominal,linked,estimate] of [[huge,200,200],[100,huge,100]]){
  const d=source([{...bill,amount:nominal,linkedDebtId:'d'}],[{...debt,monthlyPayment:linked,minPayment:50,dueDate:'2027-01-20',paymentDay:20}]);
  const r=combined(d),x=r[2].items.items[0];
  assert.equal(payment(r).estimatedRequiredAmount,estimate);assert.equal(payment(r).amountNeeded,estimate-25);assert.equal(r[1].reserve,estimate-25);
  actionableUnknown(x);assert.equal(x.recordedMonthlyPayment,linked===huge?null:linked);assert.equal(x.recordedMinPayment,50);
  for(const value of serialized(r,d))assert.doesNotMatch(value,/9007199254740991|9[\s\u00a0]007[\s\u00a0]199/);
 }
});
test('restricted malformed own schedule has no hidden status flag; valid archival values remain permitted',()=>{
 const own=scheduleDebt({memberId:'me',monthlyPayment:huge,minPayment:50});
 // In the actual personal source the hidden bill is not present at all;
 // only the existing restriction ID is forwarded by the scoped caller.
 const d=source([],[own],[],{}, {personal:true,scope:'personal',restrictedDebtIds:[own.id]});
 const r=combined(d),x=r[2].items.items[0];
 assert.equal(x.restrictedLink,true);assert.equal(x.scheduleUnconfirmed,false);
 assert.equal(x.monthlyPayment,null);assert.equal(x.minPayment,null);assert.equal(x.dueDate,null);assert.equal(x.paymentDay,null);
 assert.equal(x.recordedMonthlyPayment,null);assert.equal(x.recordedMinPayment,50);assert.equal(x.recordedDueDate,'2027-01-20');
 for(const value of serialized(r,d))assert.doesNotMatch(value,/9007199254740991|9[\s\u00a0]007[\s\u00a0]199/);
});
