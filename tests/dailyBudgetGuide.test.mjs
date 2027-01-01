import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateFamilyBudgetProjection,calculateDailyBudgetGuide} from '../utils/familyBudgetProjection.ts';
import {budgetTransactionDay} from '../utils/budgetFinancialMath.ts';
const day='2027-01-15',month='2027-01';
const bill={id:'rent',name:'Аренда',amount:300,day:20};
const row=(id,amount,date=day,patch={})=>({id,amount,date,type:'expense',category:'food',memberId:'me',...patch});
const input=(transactions=[],patch={})=>({transactions,monthTransactions:transactions.filter(t=>budgetTransactionDay(t.date)?.slice(0,7)===month),bills:[bill],debts:[],categories:[],manuallyPaidIds:[],initialBalance:1000,enableSmartReserve:true,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[],asOfDay:day,monthKey:month,dailyGuideDays:5,...patch});
test('morning allowance remains fixed, actual cash moves with spend and actual salary',()=>{
 const original=calculateFamilyBudgetProjection(input());
 const after=calculateFamilyBudgetProjection(input([row('ordinary',100),row('salary',500,day,{type:'income',category:'salary'}),row('future',999,'2027-01-16'),row('futureSalary',999,'2027-01-16',{type:'income',category:'salary'})]));
 assert.equal(original.dailyGuide.allowance,140);assert.equal(after.dailyGuide.allowance,140);
 assert.equal(after.dailyGuide.outsideReserveSpent,100);assert.equal(after.dailyGuide.remaining,40);
 assert.equal(after.ledger,1400);assert.equal(after.availableBalance,1100);
});
test('partial then full bill payment is covered only by morning remaining reserve; excess counts once',()=>{
 const before=row('prior',100,'2027-01-14',{linkedExpenseId:'rent'});
 for(const [amount,covered,outside,remaining] of [[40,40,20,120],[200,200,20,120],[250,200,70,70]]){
  const p=calculateFamilyBudgetProjection(input([before,row('paid',amount,day,{linkedExpenseId:'rent'}),row('ordinary',20)]));
  assert.equal(p.dailyGuide.morningCash,900);assert.equal(p.dailyGuide.morningReserve,200);assert.equal(p.dailyGuide.allowance,140);
  assert.equal(p.dailyGuide.reserveBackedSpent,covered);assert.equal(p.dailyGuide.outsideReserveSpent,outside);
  assert.equal(p.dailyGuide.remaining,remaining);assert.equal(p.dailyGuide.actualSpent,amount+20);
  assert.equal(p.ledger,900-amount-20);
 }
});
test('unique fuzzy allocation, ambiguous, dangling, standalone debt and off reserve are distinct',()=>{
 const fuzzy=row('x',100,day,{note:'Аренда'});
 assert.equal(calculateDailyBudgetGuide(input([fuzzy])).outsideReserveSpent,0);
 const ambiguous=input([fuzzy],{bills:[bill,{id:'other',name:'Аренда',amount:100,day:20}]});
 assert.equal(calculateDailyBudgetGuide(ambiguous).outsideReserveSpent,100);
 assert.equal(calculateDailyBudgetGuide(input([row('dangling',100,day,{linkedExpenseId:'unknown',note:'Аренда'})])).reserveBackedSpent,0);
 const debt={id:'debt',name:'Кредит',monthlyPayment:100,currentBalance:500};
 assert.equal(calculateDailyBudgetGuide(input([row('debtOnly',100,day,{linkedDebtId:'debt'})],{debts:[debt]})).outsideReserveSpent,100);
 assert.equal(calculateDailyBudgetGuide(input([fuzzy],{enableSmartReserve:false})).outsideReserveSpent,100);
 assert.equal(calculateDailyBudgetGuide(input([fuzzy],{manuallyPaidIds:['rent']})).outsideReserveSpent,100);
});
test('same-day linked pair allocated once; hidden other-member rows never counted as own spending',()=>{
 const debt={id:'d',name:'Аренда',monthlyPayment:300,currentBalance:700,linkedExpenseId:'rent'};
 const pair={...bill,linkedDebtId:'d'};
 const own=row('own',50,day,{linkedDebtId:'d',linkedExpenseId:'rent'});
 const mixed=row('other',100,day,{linkedExpenseId:'rent',memberId:'other'});
 const p=calculateDailyBudgetGuide(input([own],{bills:[pair],debts:[debt],paymentContext:{bills:[pair],transactions:[own,mixed],manuallyPaidIds:[]}}));
 assert.equal(p.actualSpent,50);assert.equal(p.reserveBackedSpent,50);assert.equal(p.outsideReserveSpent,0);
});
test('missing/future opening unknown, explicit today anchor and zero allowance valid',()=>{
 assert.equal(calculateDailyBudgetGuide(input([],{openingKnown:false})).allowance,null);
 assert.equal(calculateDailyBudgetGuide(input([],{initialBalanceDate:'2027-01-16'})).allowance,null);
 assert.equal(calculateDailyBudgetGuide(input([],{initialBalanceDate:day})).allowance,140);
 const zero=calculateDailyBudgetGuide(input([row('expense',1)],{initialBalance:0,initialBalanceDate:day}));
 assert.equal(zero.allowance,0);assert.equal(zero.overage,1);assert.equal(zero.remaining,0);
 assert.equal(calculateDailyBudgetGuide(input([],{monthKey:'2026-12'})),null);
 assert.equal(calculateDailyBudgetGuide(input([],{dailyGuideDays:0})),null);
});
test('month rollover and local timestamps preserve actual day; internal transfer is not spending',()=>{
 const date='2027-01-15T00:30:00Z';
 const local=budgetTransactionDay(date),p=calculateDailyBudgetGuide(input([row('x',10,date),row('transfer',70,day,{savingsAccountScope:'shared'})]));
 assert.equal(p.actualSpent,local===day?10:0);
 assert.equal(p.morningCash,local<day?990:1000);
 const january='2027-01-01',rows=[row('old',200,'2026-12-31',{linkedExpenseId:'rent'}),row('new',20,january,{linkedExpenseId:'rent'})];
 const rollover=calculateDailyBudgetGuide(input(rows,{asOfDay:january,dailyGuideDays:4,monthTransactions:rows.filter(t=>t.date.startsWith('2027-01'))}));
 assert.equal(rollover.morningCash,800);assert.equal(rollover.morningReserve,300);assert.equal(rollover.allowance,125);assert.equal(rollover.reserveBackedSpent,20);
});
test('savings target uses prior salary, actual internal transfer changes current funds independently',()=>{
 const prior=row('priorSalary',500,'2027-01-14',{type:'income',category:'salary'});
 const today=row('todaySalary',200,day,{type:'income',category:'salary'});
 const transfer=row('save',40,day,{savingsAccountScope:'shared'});
 const p=calculateFamilyBudgetProjection(input([prior,today,transfer],{savingsRate:10,manualReservedAmount:30}));
 assert.equal(p.dailyGuide.morningCash,1500);assert.equal(p.dailyGuide.morningReserve,380);assert.equal(p.dailyGuide.allowance,224);
 assert.equal(p.dailyGuide.actualSpent,0);assert.equal(p.dailyGuide.remaining,224);
 assert.equal(p.reservedAmount,360);assert.equal(p.ledger,1660);
});
test('source consumers distinguish actual total and daily guide; charts never mark historical expenses above today guide',async()=>{
 const {readFileSync}=await import('node:fs');const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const overview=read('components/TerraOverview.tsx'),budget=read('components/TerraBudget.tsx');
 assert.match(overview,/dailyGuideDays:daysRemaining/);assert.match(budget,/dailyGuideDays:remainingDays/);
 assert.match(overview,/guideSpent>dailyLimit/);assert.match(budget,/dailyGuide!\.remaining\?\?0\)-\(dailyGuide!\.overage/);
 assert.match(overview,/overview-today-factual/);assert.match(budget,/budget-today-guide-spent/);
 for(const source of [overview,budget,read('components/DayDetailModal.tsx')])assert.match(source,/Расчёт на начало дня по текущим настройкам/);
 assert.match(budget,/Семье доступно сейчас после резерва/);
 assert.match(budget,/Вне резерва: превышение/);
 assert.doesNotMatch(overview,/По текущему ориентиру:.*дней/);
 assert.doesNotMatch(budget,/yesterdaySpent<safeDailyLimit/);
});
test('assistant local aggregate matches factual reserve and morning guide; restricted or missing cash stays unknown',async()=>{
 const {executeAssistantTools}=await import('../utils/budgetAssistantTools.ts');
 const rows=[row('paid',300,day,{linkedExpenseId:'rent'}),row('ordinary',100),row('salary',500,day,{type:'income',category:'salary'})];
 const p=calculateFamilyBudgetProjection(input(rows));
 const base={privateView:false,personal:false,ownerId:'me',scope:'family',today:day,currency:'₽',financialReady:true,plansReady:true,shoppingReady:true,settings:{mandatoryExpenses:[bill],manualPaidExpenses:{},salaryDates:[20],enableSmartReserve:true,manualReservedAmount:0},transactions:rows,categories:[],members:[],goals:[],debts:[],events:[],shopping:[],knowledge:[],balance:p.ledger,paymentStates:p.monthlyPaymentStates,budgetProjection:{scope:'family',ownerId:'me',reserve:p.reservedAmount,available:p.actualAvailableBalance,daily:p.dailyGuide,days:5}};
 const [tool]=executeAssistantTools([{tool:'budget'}],base);
 assert.equal(tool.reserve,p.reservedAmount);assert.equal(tool.available,p.actualAvailableBalance);
 assert.equal(tool.dailyUntilSalary,140);assert.equal(tool.dailyRemaining,40);assert.equal(tool.todayOutsideReserve,100);assert.equal(tool.todayReserveBacked,300);
 for(const patch of [{balance:null},{restrictedPaymentIds:['rent']}]){const [r]=executeAssistantTools([{tool:'budget'}],{...base,...patch});assert.equal(r.available,null);assert.equal(r.dailyUntilSalary,null);assert.equal(r.todayOutsideReserve,null);}
});
