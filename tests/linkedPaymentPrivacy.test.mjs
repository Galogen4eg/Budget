import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasHiddenLinkedBill,hasHiddenLinkedDebt} from '../utils/debtPaymentSync.ts';
import {mandatoryPaymentStates} from '../utils/budgetFinancialMath.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
import {reserveSelection} from '../utils/reserveSelection.ts';
import {executeAssistantTools,buildAnswerContext,verifiedAssistantFallback} from '../utils/budgetAssistantTools.ts';
const bill={id:'b',name:'Мой платёж',amount:100,day:1,linkedDebtId:'d',memberId:'my'};
const hiddenDebt={id:'d',name:'Чужой долг',monthlyPayment:98765.43,linkedExpenseId:'b',memberId:'other'};
const hiddenBill={...bill,amount:98765.43,memberId:'other',name:'Чужой платёж'};
const ownDebt={...hiddenDebt,monthlyPayment:100,memberId:'my',name:'Мой долг'};
const day='2027-01-15';
test('both directions of restricted link are recognized, family-visible relations are not restricted',()=>{
 for(const [b,d] of [[bill,{...hiddenDebt,linkedExpenseId:null}],[{...bill,linkedDebtId:null},hiddenDebt]]){
  assert.equal(hasHiddenLinkedDebt(b,[d],[]),true);
  assert.equal(hasHiddenLinkedDebt(b,[d],[d]),false);
 }
 for(const [b,d] of [[hiddenBill,{...ownDebt,linkedExpenseId:null}],[{...hiddenBill,linkedDebtId:null},ownDebt]]){
  assert.equal(hasHiddenLinkedBill(d,[b],[]),true);
  assert.equal(hasHiddenLinkedBill(d,[b],[b]),false);
 }
 assert.equal(hasHiddenLinkedDebt(bill,[],[]),false);
});
test('private lens hides derived row/reserve payment money in serialized assistant results without changing internal arithmetic',()=>{
 const states=mandatoryPaymentStates([bill],[],[],[hiddenDebt]);
 const projection=calculateFamilyBudgetProjection({transactions:[],monthTransactions:[],bills:[bill],debts:[hiddenDebt],categories:[],manuallyPaidIds:[],initialBalance:100000,asOfDay:day,savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[]});
 assert.equal(projection.mandatoryReserve,98765.43);
 assert.equal(projection.availableBalance,1234.57);
 assert.deepEqual(reserveSelection([{expense:bill,...states[0],restrictedLink:true}],new Set(['b'])),{ids:[],total:0});
 const source={privateView:false,personal:true,ownerId:'my',scope:'personal',today:day,currency:'₽',financialReady:true,settings:{mandatoryExpenses:[bill],enableSmartReserve:true},transactions:[],categories:[],members:[],goals:[],debts:[],events:[],shopping:[],knowledge:[],balance:100000,paymentStates:states,restrictedPaymentIds:['b']};
 const results=executeAssistantTools([{tool:'payments'},{tool:'budget'}],source);
 assert.equal(results[0].items.items[0].amount,100);
 assert.equal(results[0].items.items[0].amountNeeded,null);
 assert.equal(results[0].items.items[0].paidAmount,null);
 assert.equal(results[1].reserve,null);
 assert.equal(results[1].available,null);
 assert.equal(results[1].dailyUntilSalary,null);
 for(const serialized of [JSON.stringify(results),buildAnswerContext(results,[],source),verifiedAssistantFallback(results,source)]){
   assert.doesNotMatch(serialized,/98765|98.?765|1234\.57|Чужой долг/);
 }
 const shared=executeAssistantTools([{tool:'payments'},{tool:'budget'}],{...source,personal:false,scope:'family',debts:[hiddenDebt],restrictedPaymentIds:[]});
 assert.equal(shared[0].items.items[0].amountNeeded,98765.43);
 assert.equal(shared[1].reserve,98765.43);
});
test('presentation guards cover both editors, overview reserve math, report, forecast, finance and reserve modal',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const debt=read('components/DebtSnowball.tsx'),modal=read('components/MandatoryExpenseModal.tsx'),overview=read('components/TerraOverview.tsx'),budget=read('components/TerraBudget.tsx'),reserve=read('components/ReserveDetailsModal.tsx');
 assert.match(debt,/originalLinkedBill=!restrictedEditorLink&&/);
 assert.match(debt,/!restrictedEditorLink&&needsAmountRepair&&/);
 assert.match(debt,/form="debt-editor-form" disabled=\{isSavingDebt\|\|restrictedEditorLink\}/);
 assert.match(modal,/if\(restrictedLink\)\{setFormError/);
 assert.match(modal,/type="submit"\s+disabled=\{isSaving\|\|restrictedLink\}/);
 assert.match(overview,/reserveKnown=personalOpeningKnown&&!reserveRestricted/);
 assert.match(overview,/value:reportBalanceKnown&&!reserveRestricted&&catalogReady&&!reserveUnreliable\?reservedAmount:null/);
 assert.match(overview,/periodEstimate=!settings\.privacyMode&&isCurrentCalendarMonth&&reserveKnown/);
 assert.match(overview,/reserveLinkValue=reserveRestricted\?'Недоступно':!catalogReady\?'—':!reserveKnown&&!settings\.privacyMode\?'Не рассчитано':formatAmount\(reservedAmount\)/);
 assert.match(budget,/reserveRestricted\?'Недоступно':!privacy&&incomplete&&!hasKnownPlan\?'Не рассчитано':amount\(outstanding\)/);
 assert.match(budget,/personalOpeningKnown=profileOpeningKnown&&familyProjection\.ledgerKnown&&!reserveRestricted/);
 assert.match(reserve,/reserveRestricted\?'Недоступно':mandatoryReserveUnreliable&&!privacyMode\?'Не рассчитано':formatMoney\(reservedAmount\)/);
 assert.match(reserve,/item\.restrictedLink\?item\.expense\.amount:isPaid\?item\.requiredAmount\?\?item\.expense\.amount:item\.amountNeeded/);
});

test('restricted schedules are excluded from due lists and shown as unknown in forecast',()=>{
 const debt=readFileSync(new URL('../components/DebtSnowball.tsx',import.meta.url),'utf8');
 assert.match(debt,/!status.isPaid&&!status.restrictedLink&&!status.amountMismatch/);
 assert.match(debt,/unconfirmedSchedules\?'Нет подтверждённых ближайших взносов'/);
 assert.match(debt,/data-paid=\{item.restrictedLink\|\|item.amountMismatch\?undefined:item.isPaid\}/);
 assert.match(debt,/Взнос по записи · связь недоступна/);
});
test('hidden closure cannot change payments KPI detail; generic restriction takes precedence',()=>{
 const budget=readFileSync(new URL('../components/TerraBudget.tsx',import.meta.url),'utf8');
 assert.match(budget,/confidentialDetail=reserveRestricted\?'Связанные обязательства недоступны в личном режиме':privacy\?'Суммы скрыты':undefined/);
 assert.match(budget,/id="solis-payments-paid" value=\{reserveRestricted\?'Недоступно':amount\(fact\)\} detail=\{confidentialDetail\?\?/);
 assert.match(budget,/!confidentialDetail&&coveredByManual>0/);
 assert.match(budget,/!confidentialDetail&&mismatches>0/);
});
