import {assertNoNewFutureManualMarks,currentManualPaymentDay,isFuturePaymentMonth} from './manualPaymentPeriod.ts';
import {paymentDueDay} from './paymentDueCalendar.ts';
import type { Debt, MandatoryExpense, Transaction, AppSettings } from '../types';
import { cents, money, formatBudgetMoney, parseBudgetTransactionDate, budgetTransactionDay, budgetTransactionMonth, actualTransactionsThrough,allocatePaymentEvidence,linkedPaymentAmountState,hasNoScheduledDebtPayment,validMandatoryPaymentAmount,INVALID_MANDATORY_PAYMENT_AMOUNT } from './budgetFinancialMath.ts';
import { planDebtPaymentToggle } from './debtPaymentToggle.ts';

/** Обязательство считается закрытым только при 100% суммы. */
export const PAYMENT_MATCH_THRESHOLD = 1;

/** Категория транзакций по умолчанию для погашения долгов */
export const DEBT_TRANSACTION_CATEGORY = 'debts';

/**
 * Источник отметки об оплате долга в текущем месяце
 */
export type DebtPaymentSource = 'transaction' | 'mandatory_expense' | 'manual_debt' | 'none';

export type PaymentStatusCode = 'paid' | 'partially_paid' | 'unpaid' | 'no_due';

/**
 * Расширенная информация о статусе погашения долга за указанный месяц
 */
export interface DebtMonthPaymentStatus {
  isPaid: boolean;
  status: PaymentStatusCode;
  paidAmount: number;
  expectedAmount: number;
  remainingAmount: number;
  source: DebtPaymentSource;
  linkedExpense?: MandatoryExpense;
  matchedTransactions: Transaction[];
  lastPaymentDate?: string;
  /** Unallocated/invalid/ambiguous or future evidence is never permission to change principal. */
  evidenceIssue?:boolean;
  allocationIssue?:boolean;
  legacyMarkMismatch?:boolean;
  amountMismatch?:boolean;
  noScheduledPayment?:boolean;
  displayStatusText: string;
}

/**
 * Проверяет, является ли обязательный платёж долговым обязательством
 * @param expense Обязательный платёж
 */
export function isDebtExpense(expense: MandatoryExpense): boolean {
  return expense.expenseType === 'debt' || Boolean(expense.linkedDebtId);
}

/**
 * Формирует ключ месяца в формате YYYY-MM
 * @param date Дата целевого месяца
 */
export function getMonthKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Находит обязательный платёж, связанный с указанным долгом
 * @param debtId Идентификатор долга
 * @param expenses Список обязательных платежей
 */
export function findLinkedExpenseForDebt(
  debtId: string,
  expenses: MandatoryExpense[] = []
): MandatoryExpense | undefined {
  if (!debtId || !expenses.length) return undefined;
  return expenses.find(e => e.linkedDebtId === debtId);
}

/**
 * Находит долг, связанный с указанным обязательным платежом
 * @param expense Обязательный платёж
 * @param debts Список долгов
 */
export function findLinkedDebtForExpense(
  expense: MandatoryExpense,
  debts: Debt[] = []
): Debt | undefined {
  if (!expense || !debts.length) return undefined;
  if (expense.linkedDebtId) {
    return debts.find(d => d.id === expense.linkedDebtId);
  }
  return debts.find(d => d.linkedExpenseId === expense.id);
}


/** Accept a unique forward or reverse link; contradictory or dangling links
 * cannot be used to change a principal balance. No persisted links are inferred. */
export function resolveDebtExpenseLink(debt:Pick<Debt,'id'|'linkedExpenseId'>,expenses:readonly MandatoryExpense[],debts:readonly Debt[]=[]):{expense?:MandatoryExpense;conflict:boolean}{
 const candidates=expenses.filter(e=>e.linkedDebtId===debt.id||Boolean(debt.linkedExpenseId&&e.id===debt.linkedExpenseId));
 if(candidates.length>1||(debt.linkedExpenseId&&candidates[0]?.id!==debt.linkedExpenseId))return {conflict:true};
 const expense=candidates[0];
 if(!expense)return {conflict:false};
 if((expense.linkedDebtId&&expense.linkedDebtId!==debt.id)||debts.some(d=>d.id!==debt.id&&d.linkedExpenseId===expense.id))return {conflict:true};
 return {expense,conflict:false};
}
export function resolveExpenseDebtLink(bill:MandatoryExpense,debts:readonly Debt[],expenses:readonly MandatoryExpense[]):{debt?:Debt;conflict:boolean}{
 const candidates=debts.filter(d=>d.id===bill.linkedDebtId||d.linkedExpenseId===bill.id);
 if(candidates.length!==1)return {conflict:Boolean(bill.linkedDebtId)||candidates.length>1};
 const debt=candidates[0],link=resolveDebtExpenseLink(debt,expenses,debts);
 return !link.conflict&&link.expense?.id===bill.id?{debt,conflict:false}:{conflict:true};
}
/** Presentation-only permission gate. Full catalogue remains authoritative for
 * calculation. In a personal lens, neither forward nor reverse hidden records
 * may expose their values, including inferred reserve/remaining amounts. */
export function hasHiddenLinkedDebt(bill:Pick<MandatoryExpense,'id'|'linkedDebtId'>,allDebts:readonly Pick<Debt,'id'|'linkedExpenseId'>[],visibleDebts:readonly Pick<Debt,'id'>[]):boolean{
 const visible=new Set(visibleDebts.map(d=>d.id));
 return allDebts.some(d=>(d.id===bill.linkedDebtId||d.linkedExpenseId===bill.id)&&!visible.has(d.id));
}
export function hasHiddenLinkedBill(debt:Pick<Debt,'id'|'linkedExpenseId'>,allBills:readonly Pick<MandatoryExpense,'id'|'linkedDebtId'>[],visibleBills:readonly Pick<MandatoryExpense,'id'>[]):boolean{
 const visible=new Set(visibleBills.map(b=>b.id));
 return allBills.some(b=>(b.id===debt.linkedExpenseId||b.linkedDebtId===debt.id)&&!visible.has(b.id));
}
export function projectResolvedDebtLinks(bills:readonly MandatoryExpense[],debts:readonly Debt[],allBills:readonly MandatoryExpense[]=bills):MandatoryExpense[]{
 return bills.map(bill=>{
  const link=resolveExpenseDebtLink(bill,debts,allBills);
  return link.debt&&!bill.linkedDebtId?{...bill,linkedDebtId:link.debt.id,expenseType:'debt'}:bill;
 });
}

/** Complete authorized catalog required by live consumers. Standalone
 * callers/tests can pass a minimal target, but never invent competing rows. */
type PaymentAllocation=ReturnType<typeof allocatePaymentEvidence<Transaction>>;
export type DebtMonthlyEvidence={monthKey:string;asOfDay:string;sourceBills:readonly MandatoryExpense[];sourceDebts:readonly Debt[];sourceTransactions:readonly Transaction[];actual:PaymentAllocation;all:PaymentAllocation};
export type DebtPaymentContext={bills:readonly MandatoryExpense[];debts:readonly Debt[];asOfDay:string;monthlyEvidence?:DebtMonthlyEvidence};
export function buildDebtMonthlyEvidence(bills:readonly MandatoryExpense[],debts:readonly Debt[],transactions:readonly Transaction[],monthKey:string,asOfDay:string):DebtMonthlyEvidence{
 const selected=transactions.filter(tx=>budgetTransactionMonth(tx.date)===monthKey);
 const actualRows=actualTransactionsThrough(selected,asOfDay);
 return {monthKey,asOfDay,sourceBills:bills,sourceDebts:debts,sourceTransactions:transactions,actual:allocatePaymentEvidence({bills,debts,transactions:actualRows}),all:allocatePaymentEvidence({bills,debts,transactions:selected})};
}
function debtPaymentEvidence(debt:Debt,linkedExpense:MandatoryExpense|undefined,transactions:readonly Transaction[],month:Date,context?:DebtPaymentContext){
  const monthKey=getMonthKey(month),asOfDay=context?.asOfDay??budgetTransactionDay(new Date().toISOString())!;
  const bills=context?.bills??(linkedExpense?[linkedExpense]:[]),debts=context?.debts??[debt];
  const prepared=context?.monthlyEvidence;
  const allocation=prepared?.monthKey===monthKey&&prepared.asOfDay===asOfDay&&prepared.sourceBills===bills&&prepared.sourceDebts===debts&&prepared.sourceTransactions===transactions?prepared:buildDebtMonthlyEvidence(bills,debts,transactions,monthKey,asOfDay);
  const actual=allocation.actual.byDebt.get(debt.id);
  // Future booked payments do not count as actual. Still forbid an implicit
  // principal adjustment when there's a known scheduled/conflicting payment.
  const all=allocation.all.byDebt.get(debt.id);
  return {matchedTransactions:[...(actual?.rows??[])],issue:Boolean(actual?.issue||all?.issue||(all?.rows.length??0)>(actual?.rows.length??0))};
}
export function getDebtMatchingTransactions(debt:Debt,linkedExpense:MandatoryExpense|undefined,transactions:Transaction[]=[],month:Date=new Date(),context?:DebtPaymentContext):Transaction[]{
 return debtPaymentEvidence(debt,linkedExpense,transactions,month,context).matchedTransactions;
}

/**
 * Вычисляет детальный статус погашения долга за текущий месяц с учётом транзакций и обязательных платежей
 */
export function computeDebtMonthPaymentStatus(
  debt: Debt,
  linkedExpense: MandatoryExpense | undefined,
  transactions: Transaction[] = [],
  settings: AppSettings,
  month: Date = new Date(),context?:DebtPaymentContext
): DebtMonthPaymentStatus {
  const expectedKopecks = Math.max(0, cents(debt.monthlyPayment || linkedExpense?.amount || 0));
  const expectedAmount = money(expectedKopecks);
  const monthKey = getMonthKey(month);
  const noScheduledPayment=hasNoScheduledDebtPayment(debt.currentBalance,{monthKey,asOfDay:context?.asOfDay??budgetTransactionDay(new Date().toISOString())!});
  const closedFlag=noScheduledPayment?{noScheduledPayment:true}:{};
  const manualPaidList = settings.manualPaidExpenses?.[monthKey] || [];

  const evidence=debtPaymentEvidence(debt,linkedExpense,transactions,month,context);
  const matchedTransactions=evidence.matchedTransactions;
  const paidKopecks = matchedTransactions.reduce((acc, tx) => acc + Math.max(0, cents(tx.amount)), 0);
  const totalPaidByTx = money(paidKopecks);
  const amountState=linkedExpense?linkedPaymentAmountState(linkedExpense.amount,debt.monthlyPayment):undefined;
  if(amountState?.amountMismatch)return {
    isPaid:false,status:noScheduledPayment?'no_due':'unpaid',paidAmount:totalPaidByTx,expectedAmount:money(amountState.requiredKopecks),
    remainingAmount:noScheduledPayment?0:money(Math.max(0,amountState.requiredKopecks-paidKopecks)),source:paidKopecks>0?'transaction':'none',
    linkedExpense,matchedTransactions,evidenceIssue:true,amountMismatch:true,...closedFlag,
    displayStatusText:noScheduledPayment?'Долг закрыт. Взнос не предусмотрен.':'Суммы платежа и взноса не совпадают. Согласуйте их в разделе «Долги».'
  };

  const isFullyPaidByTx = expectedKopecks > 0
    ? paidKopecks >= expectedKopecks
    : paidKopecks > 0;

  const isPartiallyPaidByTx = expectedKopecks > 0 && paidKopecks > 0 && paidKopecks < expectedKopecks;

  const isLinkedExpenseManualPaid = linkedExpense 
    ? manualPaidList.includes(linkedExpense.id) 
    : false;

  // The legacy flag represents only the real current month. It must not
  // overwrite historical month status when browsing past obligations.
  const legacyManualPaid = monthKey === (context?.asOfDay.slice(0,7)??getMonthKey(new Date())) && Boolean(debt.paidThisMonth) && (!debt.manualPaymentAdjustment || debt.manualPaymentAdjustment.month === monthKey);
  const isManualDebtPaid=legacyManualPaid&&!linkedExpense;
  const legacyMarkMismatch=Boolean(legacyManualPaid&&linkedExpense&&!isLinkedExpenseManualPaid&&!isFullyPaidByTx);
  const evidenceIssue=evidence.issue||legacyMarkMismatch;

  // Сортируем транзакции по дате (последняя первая)
  const sortedTxs = [...matchedTransactions].sort(
    (a, b) => parseBudgetTransactionDate(b.date).getTime() - parseBudgetTransactionDate(a.date).getTime()
  );
  const lastTx = sortedTxs[0];

  if (isFullyPaidByTx) {
    return {
      ...closedFlag,
      isPaid: true,
      status: 'paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount: 0,
      source: 'transaction',
      linkedExpense,
      matchedTransactions: sortedTxs,
      ...(evidenceIssue?{evidenceIssue:true}:{}),
      ...(evidence.issue?{allocationIssue:true}:{}),
      ...(legacyMarkMismatch?{legacyMarkMismatch:true}:{}),
      lastPaymentDate: lastTx?.date,
      displayStatusText: `Оплачено операцией (${formatBudgetMoney(totalPaidByTx)} ₽)`
    };
  }

  if (isLinkedExpenseManualPaid) {
    return {
      ...closedFlag,
      isPaid: true,
      status: 'paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount: 0,
      source: 'mandatory_expense',
      linkedExpense,
      matchedTransactions: sortedTxs,
      ...(evidenceIssue?{evidenceIssue:true}:{}),
      ...(evidence.issue?{allocationIssue:true}:{}),
      ...(legacyMarkMismatch?{legacyMarkMismatch:true}:{}),
      displayStatusText: `Отмечено через «${linkedExpense?.name || 'обязательный платёж'}»`
    };
  }

  if (isManualDebtPaid) {
    return {
      ...closedFlag,
      isPaid: true,
      status: 'paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount: 0,
      source: 'manual_debt',
      linkedExpense,
      matchedTransactions: sortedTxs,
      ...(evidenceIssue?{evidenceIssue:true}:{}),
      ...(evidence.issue?{allocationIssue:true}:{}),
      ...(legacyMarkMismatch?{legacyMarkMismatch:true}:{}),
      displayStatusText: 'Взнос отмечен вручную'
    };
  }

  if (isPartiallyPaidByTx) {
    const remainingAmount = noScheduledPayment?0:money(Math.max(0, expectedKopecks - paidKopecks));
    return {
      ...closedFlag,
      isPaid: false,
      status: 'partially_paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount,
      source: 'transaction',
      linkedExpense,
      matchedTransactions: sortedTxs,
      ...(evidenceIssue?{evidenceIssue:true}:{}),
      ...(evidence.issue?{allocationIssue:true}:{}),
      ...(legacyMarkMismatch?{legacyMarkMismatch:true}:{}),
      lastPaymentDate: lastTx?.date,
      displayStatusText: noScheduledPayment?`Долг закрыт; подтверждено операциями ${formatBudgetMoney(totalPaidByTx)} ₽`:`Частично оплачено (${formatBudgetMoney(totalPaidByTx)} из ${formatBudgetMoney(expectedAmount)} ₽, остаток ${formatBudgetMoney(remainingAmount)} ₽)`
    };
  }

  const remainingAmount = noScheduledPayment?0:expectedAmount;
  return {
    ...closedFlag,
    isPaid: false,
    status: noScheduledPayment?'no_due':'unpaid',
    paidAmount: totalPaidByTx,
    expectedAmount,
    remainingAmount,
    source: 'none',
    linkedExpense,
    matchedTransactions: sortedTxs,
    ...(evidenceIssue?{evidenceIssue:true}:{}),
      ...(evidence.issue?{allocationIssue:true}:{}),
      ...(legacyMarkMismatch?{legacyMarkMismatch:true}:{}),
    displayStatusText: noScheduledPayment?'Долг закрыт. Взнос не предусмотрен.':evidenceIssue?'Проверьте назначение или дату операции':linkedExpense
      ? paymentDueDay(monthKey,linkedExpense.day)===null?'Дата платежа не указана':`Ожидает оплаты (до ${paymentDueDay(monthKey,linkedExpense.day)}-го числа)`
      : 'Ожидает платежа в этом месяце'
  };
}

/** A budget checkbox is an absolute desired mark, not a second payment.
 * Historical marks never change today's principal. */
export function planLinkedDebtPaymentChange(
  debt: Debt, bill: MandatoryExpense, transactions: Transaction[],
  settings: AppSettings, month: Date, paid: boolean,context?:DebtPaymentContext
): {changes: Partial<Debt>; balanceRestored: boolean | null} {
  if((bill.linkedDebtId&&bill.linkedDebtId!==debt.id)||(debt.linkedExpenseId&&debt.linkedExpenseId!==bill.id)||(!bill.linkedDebtId&&debt.linkedExpenseId!==bill.id))throw new Error('Связь платежа с долгом изменилась.');
  const key=getMonthKey(month);
  const unchanged={changes:{},balanceRestored:null};
  const wasMarked=(settings.manualPaidExpenses?.[key]||[]).includes(bill.id);
  const asOfDay=context?.asOfDay??currentManualPaymentDay();
  if(paid&&!wasMarked&&hasNoScheduledDebtPayment(debt.currentBalance,{monthKey:key,asOfDay}))throw new Error('Долг закрыт. Новый взнос не предусмотрен.');
  if(paid)assertNoNewFutureManualMarks(settings.manualPaidExpenses,{[key]:[bill.id]},asOfDay);
  // Removing an existing future marker is not a principal change, even if its linked amounts disagree.
  if(!paid&&wasMarked&&isFuturePaymentMonth(key,asOfDay))return unchanged;
  if(wasMarked!==paid&&linkedPaymentAmountState(bill.amount,debt.monthlyPayment).amountMismatch)throw new Error('Суммы платежа и взноса не совпадают. Согласуйте их в разделе «Долги».');
  if(key!==asOfDay.slice(0,7))return unchanged;
  if(wasMarked===paid)return unchanged;
  const status=computeDebtMonthPaymentStatus(debt,bill,transactions,settings,month,context);
  // Explicitly syncing an existing same-month manual debt mark is not another payment.
  if(paid&&status.legacyMarkMismatch&&!status.allocationIssue&&status.paidAmount===0)return unchanged;
  if(status.evidenceIssue)throw new Error('Проверьте назначение или дату операции перед изменением остатка долга.');
  if(status.source==='transaction'||status.paidAmount>0)throw new Error('Платёж связан с операциями. Проверьте записи в бюджете перед изменением остатка.');
  if(status.isPaid===paid)return unchanged;
  const result=planDebtPaymentToggle(debt,status.isPaid,status.expectedAmount,key);
  return {...result,balanceRestored:paid?null:result.balanceRestored};
}

/** A single plan for both overview and budget marks, including bulk selections.
 * Capture the source debt even when only the mark (not the principal) changes. */
export function planMandatoryDebtChanges(billIds:readonly string[],debts:readonly Debt[],transactions:Transaction[],settings:AppSettings,month:Date,paid:boolean,asOfDay=currentManualPaymentDay()){
 if(paid)assertNoNewFutureManualMarks(settings.manualPaidExpenses,{[getMonthKey(month)]:[...billIds]},asOfDay);
 const changes:Array<{id:string;changes:Partial<Debt>;expected:Debt}>=[];
 let balanceRestored:boolean|null=null;
 const bills=settings.mandatoryExpenses??[];
 for(const id of new Set(billIds)){
  const bill=bills.find(e=>e.id===id);
  if(!bill)throw new Error('Платёж недоступен.');
  const link=resolveExpenseDebtLink(bill,debts,bills);
  if(link.conflict)throw new Error('Связь платежа с долгом неоднозначна. Проверьте связи.');
  if(!link.debt){
   if(paid&&!(settings.manualPaidExpenses?.[getMonthKey(month)]??[]).includes(id)&&!validMandatoryPaymentAmount(bill.amount))throw new Error(INVALID_MANDATORY_PAYMENT_AMOUNT);
   continue;
  }
  const result=planLinkedDebtPaymentChange(link.debt,bill,transactions,settings,month,paid,{bills,debts,asOfDay:asOfDay});
  changes.push({id:link.debt.id,changes:result.changes,expected:link.debt});
  if(result.balanceRestored===false)balanceRestored=false;
 }
 return {debtChanges:changes,balanceRestored};
}
