import type { Debt, MandatoryExpense, Transaction, AppSettings } from '../types';
import { cents, money, formatBudgetMoney, parseBudgetTransactionDate } from './budgetFinancialMath.ts';
import { planDebtPaymentToggle } from './debtPaymentToggle.ts';

/** Обязательство считается закрытым только при 100% суммы. */
export const PAYMENT_MATCH_THRESHOLD = 1;

/** Категория транзакций по умолчанию для погашения долгов */
export const DEBT_TRANSACTION_CATEGORY = 'debts';

/**
 * Источник отметки об оплате долга в текущем месяце
 */
export type DebtPaymentSource = 'transaction' | 'mandatory_expense' | 'manual_debt' | 'none';

export type PaymentStatusCode = 'paid' | 'partially_paid' | 'unpaid';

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
export function projectResolvedDebtLinks(bills:readonly MandatoryExpense[],debts:readonly Debt[],allBills:readonly MandatoryExpense[]=bills):MandatoryExpense[]{
 return bills.map(bill=>{
  const link=resolveExpenseDebtLink(bill,debts,allBills);
  return link.debt&&!bill.linkedDebtId?{...bill,linkedDebtId:link.debt.id,expenseType:'debt'}:bill;
 });
}

/**
 * Находит все транзакции расходов за указанный месяц, относящиеся к долгу или связанному платежу
 */
export function getDebtMatchingTransactions(
  debt: Debt,
  linkedExpense: MandatoryExpense | undefined,
  transactions: Transaction[] = [],
  month: Date = new Date()
): Transaction[] {
  const targetYear = month.getFullYear();
  const targetMonth = month.getMonth();
  const debtNameLower = debt.name.trim().toLowerCase();
  const keywords = linkedExpense?.keywords || [];

  return transactions.filter(tx => {
    if (tx.type !== 'expense') return false;

    const txDate = parseBudgetTransactionDate(tx.date);
    if (txDate.getFullYear() !== targetYear || txDate.getMonth() !== targetMonth) {
      return false;
    }

    // Explicit links are authoritative. Conflicting links never fall back to text.
    if(tx.linkedDebtId || tx.linkedExpenseId){
      return (!tx.linkedDebtId || tx.linkedDebtId===debt.id)
        && (!tx.linkedExpenseId || tx.linkedExpenseId===linkedExpense?.id);
    }

    const note = (tx.note || '').toLowerCase();
    const rawNote = (tx.rawNote || '').toLowerCase();

    // Совпадение по ключевым словам связанного обязательного платежа
    if (keywords.length > 0) {
      const matchKeyword = keywords.some(
        k => k.trim() && (note.includes(k.toLowerCase()) || rawNote.includes(k.toLowerCase()))
      );
      if (matchKeyword) return true;
    }

    // Совпадение по имени долга при категории "Долги"
    if (tx.category === DEBT_TRANSACTION_CATEGORY && debtNameLower) {
      return note.includes(debtNameLower) || rawNote.includes(debtNameLower);
    }

    return false;
  });
}

/**
 * Вычисляет детальный статус погашения долга за текущий месяц с учётом транзакций и обязательных платежей
 */
export function computeDebtMonthPaymentStatus(
  debt: Debt,
  linkedExpense: MandatoryExpense | undefined,
  transactions: Transaction[] = [],
  settings: AppSettings,
  month: Date = new Date()
): DebtMonthPaymentStatus {
  const expectedKopecks = Math.max(0, cents(debt.monthlyPayment || linkedExpense?.amount || 0));
  const expectedAmount = money(expectedKopecks);
  const monthKey = getMonthKey(month);
  const manualPaidList = settings.manualPaidExpenses?.[monthKey] || [];

  const matchedTransactions = getDebtMatchingTransactions(debt, linkedExpense, transactions, month);
  const paidKopecks = matchedTransactions.reduce((acc, tx) => acc + Math.max(0, cents(tx.amount)), 0);
  const totalPaidByTx = money(paidKopecks);

  const isFullyPaidByTx = expectedKopecks > 0
    ? paidKopecks >= expectedKopecks
    : paidKopecks > 0;

  const isPartiallyPaidByTx = expectedKopecks > 0 && paidKopecks > 0 && paidKopecks < expectedKopecks;

  const isLinkedExpenseManualPaid = linkedExpense 
    ? manualPaidList.includes(linkedExpense.id) 
    : false;

  // The legacy flag represents only the real current month. It must not
  // overwrite historical month status when browsing past obligations.
  const isManualDebtPaid = getMonthKey(month) === getMonthKey(new Date()) && Boolean(debt.paidThisMonth) && (!debt.manualPaymentAdjustment || debt.manualPaymentAdjustment.month === monthKey);

  // Сортируем транзакции по дате (последняя первая)
  const sortedTxs = [...matchedTransactions].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  const lastTx = sortedTxs[0];

  if (isFullyPaidByTx) {
    return {
      isPaid: true,
      status: 'paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount: 0,
      source: 'transaction',
      linkedExpense,
      matchedTransactions: sortedTxs,
      lastPaymentDate: lastTx?.date,
      displayStatusText: `Оплачено операцией (${formatBudgetMoney(totalPaidByTx)} ₽)`
    };
  }

  if (isLinkedExpenseManualPaid) {
    return {
      isPaid: true,
      status: 'paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount: 0,
      source: 'mandatory_expense',
      linkedExpense,
      matchedTransactions: sortedTxs,
      displayStatusText: `Отмечено через «${linkedExpense?.name || 'обязательный платёж'}»`
    };
  }

  if (isManualDebtPaid) {
    return {
      isPaid: true,
      status: 'paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount: 0,
      source: 'manual_debt',
      linkedExpense,
      matchedTransactions: sortedTxs,
      displayStatusText: 'Взнос отмечен вручную'
    };
  }

  if (isPartiallyPaidByTx) {
    const remainingAmount = money(Math.max(0, expectedKopecks - paidKopecks));
    return {
      isPaid: false,
      status: 'partially_paid',
      paidAmount: totalPaidByTx,
      expectedAmount,
      remainingAmount,
      source: 'transaction',
      linkedExpense,
      matchedTransactions: sortedTxs,
      lastPaymentDate: lastTx?.date,
      displayStatusText: `Частично оплачено (${formatBudgetMoney(totalPaidByTx)} из ${formatBudgetMoney(expectedAmount)} ₽, остаток ${formatBudgetMoney(remainingAmount)} ₽)`
    };
  }

  const remainingAmount = expectedAmount;
  return {
    isPaid: false,
    status: 'unpaid',
    paidAmount: totalPaidByTx,
    expectedAmount,
    remainingAmount,
    source: 'none',
    linkedExpense,
    matchedTransactions: sortedTxs,
    displayStatusText: linkedExpense 
      ? `Ожидает оплаты (до ${linkedExpense.day}-го числа)` 
      : 'Ожидает платежа в этом месяце'
  };
}

/** A budget checkbox is an absolute desired mark, not a second payment.
 * Historical marks never change today's principal. */
export function planLinkedDebtPaymentChange(
  debt: Debt, bill: MandatoryExpense, transactions: Transaction[],
  settings: AppSettings, month: Date, paid: boolean
): {changes: Partial<Debt>; balanceRestored: boolean | null} {
  if((bill.linkedDebtId&&bill.linkedDebtId!==debt.id)||(debt.linkedExpenseId&&debt.linkedExpenseId!==bill.id)||(!bill.linkedDebtId&&debt.linkedExpenseId!==bill.id))throw new Error('Связь платежа с долгом изменилась.');
  const key=getMonthKey(month);
  const unchanged={changes:{},balanceRestored:null};
  if(key!==getMonthKey(new Date()))return unchanged;
  const wasMarked=(settings.manualPaidExpenses?.[key]||[]).includes(bill.id);
  if(wasMarked===paid)return unchanged;
  const status=computeDebtMonthPaymentStatus(debt,bill,transactions,settings,month);
  if(status.source==='transaction'||status.paidAmount>0)throw new Error('Платёж связан с операциями. Проверьте записи в бюджете перед изменением остатка.');
  if(status.isPaid===paid)return unchanged;
  const result=planDebtPaymentToggle(debt,status.isPaid,status.expectedAmount,key);
  return {...result,balanceRestored:paid?null:result.balanceRestored};
}

/** A single plan for both overview and budget marks, including bulk selections.
 * Capture the source debt even when only the mark (not the principal) changes. */
export function planMandatoryDebtChanges(billIds:readonly string[],debts:readonly Debt[],transactions:Transaction[],settings:AppSettings,month:Date,paid:boolean){
 const changes:Array<{id:string;changes:Partial<Debt>;expected:Debt}>=[];
 let balanceRestored:boolean|null=null;
 const bills=settings.mandatoryExpenses??[];
 for(const id of new Set(billIds)){
  const bill=bills.find(e=>e.id===id);
  if(!bill)throw new Error('Платёж недоступен.');
  const link=resolveExpenseDebtLink(bill,debts,bills);
  if(link.conflict)throw new Error('Связь платежа с долгом неоднозначна. Проверьте связи.');
  if(!link.debt)continue;
  const result=planLinkedDebtPaymentChange(link.debt,bill,transactions,settings,month,paid);
  changes.push({id:link.debt.id,changes:result.changes,expected:link.debt});
  if(result.balanceRestored===false)balanceRestored=false;
 }
 return {debtChanges:changes,balanceRestored};
}
