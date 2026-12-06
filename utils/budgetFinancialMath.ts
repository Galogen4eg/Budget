/**
 * Monetary values are displayed in rubles but added in integer kopecks.
 * Existing Firestore transaction amounts and IDs are never rewritten.
 */
export function cents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Math.sign(value) * Number.EPSILON) * 100);
}

export function money(kopecks: number): number {
  return Math.round(kopecks) / 100;
}

export function sumMoney(values: readonly number[]): number {
  return money(values.reduce((sum, value) => sum + cents(value), 0));
}

export type CashFlowRow = {type:string;amount:number;savingsAccountScope?:'shared'|'personal'};
export function isSavingsAccountTransfer(row:{savingsAccountScope?:unknown}):boolean {
  return row.savingsAccountScope==='shared'||row.savingsAccountScope==='personal';
}

/** Main-account cash flow includes the money moved out to / in from savings. */
export function cashFlowTotals(
  transactions: readonly CashFlowRow[]
): {income:number;expense:number;net:number} {
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (tx.type === 'income') income += cents(tx.amount);
    if (tx.type === 'expense') expense += cents(tx.amount);
  }
  return {income:money(income),expense:money(expense),net:money(income-expense)};
}

/** Consumption/income report excludes only explicitly confirmed internal transfers.
 * Never reinterpret old categories, imported text or historical goal records. */
export function monthlyMoneyTotals(transactions:readonly CashFlowRow[]) {
  return cashFlowTotals(transactions.filter(tx=>!isSavingsAccountTransfer(tx)));
}

/** Never allocate more than the available money; includes carried balance. */
export function budgetDailyLimit(totalBalance: number, reservedAmount: number, days: number): number {
  const available = Math.max(0, cents(totalBalance) - Math.max(0,cents(reservedAmount)));
  if (!Number.isFinite(days) || days <= 0) return 0;
  return money(Math.floor(available / Math.ceil(days)));
}

export interface BudgetBill {
  id: string;
  name: string;
  amount: number;
  keywords?: string[];
  linkedDebtId?: string | null;
}

export interface BudgetPayment {
  id: string;
  amount: number;
  type: string;
  note?: string;
  rawNote?: string;
  linkedExpenseId?: string;
  linkedDebtId?: string | null;
  savingsAccountScope?: 'shared'|'personal';
}

export interface MandatoryPaymentState {
  id: string;
  paidAmount: number;
  isPaid: boolean;
  isManuallyPaid: boolean;
  amountNeeded: number;
}

const normalized = (value: string | undefined) => (value || '').toLocaleLowerCase('ru-RU');

function keywordMatches(tx: BudgetPayment, bill: BudgetBill): boolean {
  const text = `${normalized(tx.note)} ${normalized(tx.rawNote)}`;
  const phrases = [bill.name, ...(bill.keywords || [])]
    .map(v=>normalized(v).trim()).filter(v=>v.length >= 3);
  return phrases.some(phrase=>text.includes(phrase));
}

/**
 * An operation may satisfy ONE obligation only. Explicit links take priority;
 * ambiguous fuzzy matches remain unassigned for manual review.
 */
export function mandatoryPaymentStates(
  bills: readonly BudgetBill[],
  transactions: readonly BudgetPayment[],
  manuallyPaidIds: readonly string[]
): MandatoryPaymentState[] {
  const paid = new Map(bills.map(b=>[b.id,0]));
  for (const tx of transactions) {
    if (tx.type !== 'expense' || isSavingsAccountTransfer(tx)) continue;
    let target: BudgetBill|undefined;
    if (tx.linkedExpenseId || tx.linkedDebtId) {
      target = bills.find(b=>b.id===tx.linkedExpenseId);
      if (!target && tx.linkedDebtId) {
        const linked = bills.filter(b=>b.linkedDebtId===tx.linkedDebtId);
        if (linked.length===1) target=linked[0];
      }
    } else {
      const eligible=bills.filter(b=>keywordMatches(tx,b));
      if (eligible.length===1) target=eligible[0];
    }
    if(target)paid.set(target.id,(paid.get(target.id)||0)+Math.max(0,cents(tx.amount)));
  }
  const manuallyPaid = new Set(manuallyPaidIds);
  return bills.map(bill=>{
    const amount=Math.max(0,cents(bill.amount));
    const credited=paid.get(bill.id)||0;
    const isManuallyPaid=manuallyPaid.has(bill.id);
    const isPaid=isManuallyPaid || (amount>0 && credited>=amount);
    return {
      id:bill.id, paidAmount:money(credited), isPaid, isManuallyPaid,
      amountNeeded:isPaid?0:money(Math.max(0,amount-credited))
    };
  });
}

/** Transactions use the same local calendar as the history view. Date-only
 * legacy records describe a calendar day, not midnight UTC. */
export function parseBudgetTransactionDate(value: string): Date {
  const match=typeof value==='string'?/^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value):null;
  if(!match)return new Date(NaN);
  const day=match[1];
  const validation=new Date(day+'T00:00:00Z');
  if(!Number.isFinite(validation.getTime())||validation.toISOString().slice(0,10)!==day)return new Date(NaN);
  return new Date(value===day?day+'T00:00:00':value);
}

export function budgetTransactionDay(value: string): string|null {
  const date=parseBudgetTransactionDate(value);
  if(!Number.isFinite(date.getTime()))return null;
  return [String(date.getFullYear()).padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}

export function budgetTransactionMonth(value: string): string|null {
  return budgetTransactionDay(value)?.slice(0,7)??null;
}

/** Balance from persisted expenses/income, including carried initial balance. */
export function ledgerBalance(
  transactions: readonly (CashFlowRow & {date:string})[],
  initialBalance: number,
  initialBalanceDate?: string
): number {
  const since=initialBalanceDate?.slice(0,10);
  const rows=transactions.filter(tx=>{
    const day=budgetTransactionDay(tx.date);
    return day!==null&&(!since||day>=since);
  });
  return money(cents(initialBalance)+cents(cashFlowTotals(rows).net));
}

/** Show kopecks when present and don't round individual operations to rubles. */
export function formatBudgetMoney(value: number): string {
  const wholeKopecks=cents(value);
  const hasKopecks=Math.abs(wholeKopecks)%100!==0;
  return new Intl.NumberFormat('ru-RU',{
    minimumFractionDigits:hasKopecks?2:0, maximumFractionDigits:2
  }).format(money(wholeKopecks));
}

/** Calendar-day distance to next salary (DST-independent). */
export function daysUntilNextSalary(today: Date, configuredDays: readonly number[]): number {
  const days=[...new Set(configuredDays.filter(day=>Number.isInteger(day)&&day>=1&&day<=31))]
    .sort((a,b)=>a-b);
  if(!days.length) days.push(1);
  const todayUtc=Date.UTC(today.getFullYear(),today.getMonth(),today.getDate());
  for(let monthOffset=0;monthOffset<14;monthOffset++){
    const year=today.getFullYear();
    const month=today.getMonth()+monthOffset;
    const daysInMonth=new Date(year,month+1,0).getDate();
    for(const day of days){
      const candidate=new Date(year,month,Math.min(day,daysInMonth));
      const candidateUtc=Date.UTC(candidate.getFullYear(),candidate.getMonth(),candidate.getDate());
      if(candidateUtc>todayUtc)return Math.max(1,Math.round((candidateUtc-todayUtc)/86400000));
    }
  }
  return 1;
}

/** Exact signed amounts for financial drill-downs. Privacy never exposes a sign or currency. */
export function formatSignedBudgetMoney(value:number,privacy=false,showSign=false):string {
 if(privacy)return '•••';
 const normalized=money(cents(value))||0;
 return (showSign&&normalized>0?'+':'')+formatBudgetMoney(normalized)+' ₽';
}
