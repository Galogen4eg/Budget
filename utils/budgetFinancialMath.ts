import {paymentMonthDays} from './paymentDueCalendar.ts';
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
  category?:string;
}

export interface PaymentDebtRef {id:string;name:string;linkedExpenseId?:string|null;monthlyPayment?:number;currentBalance?:number}

export const INVALID_MANDATORY_PAYMENT_AMOUNT='Укажите корректную сумму обязательного платежа больше нуля с точностью до копейки.';
/** The mandatory editor accepts strictly positive whole, safe kopecks.
 * An invalid stored standalone amount is not a legitimate zero schedule. */
export function validMandatoryPaymentAmount(value:unknown):value is number{
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0)return false;
 const n=Math.round(value*100);
 return n>0&&Number.isSafeInteger(n)&&Math.abs(value*100-n)<=0.000001;
}
/** An unresolved schedule has no authoritative due amount. Preserve both stored
 * amounts; reserve the larger valid figure until the user reconciles the pair. */
export function linkedPaymentAmountState(billAmount:number,debtAmount:number|undefined){
 const valid=(n:number|undefined):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0&&Number.isSafeInteger(cents(n))&&Math.abs(n*100-cents(n))<0.000001;
 const bill=valid(billAmount)?cents(billAmount):0,debt=valid(debtAmount)?cents(debtAmount):0;
 return {amountMismatch:!bill||!debt||bill!==debt,requiredKopecks:Math.max(bill,debt)};
}
export interface MandatoryPaymentState {
  id: string;
  paidAmount: number;
  /** Canonical scheduled amount for this period; estimate if amounts disagree. */
  requiredAmount: number;
  isPaid: boolean;
  isManuallyPaid: boolean;
  amountNeeded: number;
  matchingIssue?:boolean;
  amountMismatch?:boolean;
  scheduleAmountUnknown?:boolean;
  noScheduledPayment?:boolean;
}

const normalized = (value: string | undefined) => (value || '').toLocaleLowerCase('ru-RU');

function keywordMatches(tx: BudgetPayment, bill: BudgetBill): boolean {
  const text = `${normalized(tx.note)} ${normalized(tx.rawNote)}`;
  const phrases = [bill.name, ...(bill.keywords || [])]
    .map(v=>normalized(v).trim()).filter(v=>v.length >= 3);
  return phrases.some(phrase=>text.includes(phrase));
}

/** One canonical payment target can be a bill, a standalone debt, or a
 * unique bill/debt pair. Both surfaces consume the SAME allocated evidence.
 * No write, no text-based fallback after explicit conflicting/dangling links. */
export function allocatePaymentEvidence<T extends BudgetPayment>(input:{bills:readonly BudgetBill[];debts?:readonly PaymentDebtRef[];transactions:readonly T[]}){
  const {bills,transactions}=input;
  // Compatibility for callers which possess only bills (e.g. Telegram's
  // deliberately per-bill safety probe). Live household projections supply
  // complete authoritative debts explicitly, including the empty catalog.
  const debts:readonly PaymentDebtRef[]=input.debts??[...new Set(bills.map(b=>b.linkedDebtId).filter((x):x is string=>Boolean(x)))].map(id=>({id,name:'',linkedExpenseId:undefined}));
  const billRows=new Map<string,BudgetBill[]>(),debtRows=new Map<string,PaymentDebtRef[]>();
  const graph=new Map<string,Set<string>>();
  const B=(id:string)=>'bill:'+id,D=(id:string)=>'debt:'+id;
  const node=(key:string)=>{if(!graph.has(key))graph.set(key,new Set());return graph.get(key)!;};
  const edge=(a:string,b:string)=>{node(a).add(b);node(b).add(a);};
  for(const bill of bills){const key=B(bill.id);node(key);billRows.set(key,[...(billRows.get(key)??[]),bill]);if(bill.linkedDebtId)edge(key,D(bill.linkedDebtId));}
  for(const debt of debts){const key=D(debt.id);node(key);debtRows.set(key,[...(debtRows.get(key)??[]),debt]);if(debt.linkedExpenseId)edge(key,B(debt.linkedExpenseId));}
  type Group={keys:string[];bills:BudgetBill[];debts:PaymentDebtRef[];valid:boolean;rows:T[];issue:boolean};
  const groups:Group[]=[],byKey=new Map<string,Group>();
  for(const key of graph.keys()){
    if(byKey.has(key))continue;
    const keys:string[]=[],seen=new Set<string>(),queue=[key];
    while(queue.length){const k=queue.pop()!;if(seen.has(k))continue;seen.add(k);keys.push(k);for(const n of graph.get(k)??[])queue.push(n);}
    const groupBills=keys.flatMap(k=>billRows.get(k)??[]),groupDebts=keys.flatMap(k=>debtRows.get(k)??[]);
    const valid=groupBills.length<=1&&groupDebts.length<=1&&groupBills.length+groupDebts.length===keys.length&&keys.length<=2;
    const group:Group={keys,bills:groupBills,debts:groupDebts,valid,rows:[],issue:!valid};groups.push(group);for(const k of keys)byKey.set(k,group);
  }
  const issues:Array<{reason:'invalid_link'|'ambiguous'|'duplicate_id';billIds:string[];debtIds:string[];transactionId?:string}>=[];
  const mark=(reason:'invalid_link'|'ambiguous'|'duplicate_id',affected:readonly Group[],txId?:string)=>{
    const unique=[...new Set(affected)];for(const g of unique)g.issue=true;
    issues.push({reason,billIds:[...new Set(unique.flatMap(g=>g.bills.map(b=>b.id)))],debtIds:[...new Set(unique.flatMap(g=>g.debts.map(d=>d.id)))],...(txId?{transactionId:txId}:{})});
  };
  for(const group of groups)if(!group.valid)mark('invalid_link',[group]);
  const textTargets=(tx:T)=>groups.filter(g=>g.bills.some(b=>keywordMatches(tx,b))||tx.category==='debts'&&g.debts.some(d=>{const name=normalized(d.name).trim();return name.length>=3&&`${normalized(tx.note)} ${normalized(tx.rawNote)}`.includes(name);}));
  const targets=(tx:T)=>{
   if(tx.linkedExpenseId||tx.linkedDebtId){
    const explicitKeys=[...(tx.linkedExpenseId?[B(tx.linkedExpenseId)]:[]),...(tx.linkedDebtId?[D(tx.linkedDebtId)]:[])];
    const mapped=explicitKeys.map(k=>byKey.get(k));
    const found=[...new Set(mapped.filter((x):x is Group=>Boolean(x)))];
    return {found,invalid:mapped.some(g=>!g)||found.length!==1||!found[0]?.valid,explicit:true};
   }
   const found=textTargets(tx);return {found,invalid:found.length>1||found.some(g=>!g.valid),explicit:false};
  };
  const rowsById=new Map<string,T[]>();
  for(const tx of transactions)if(tx.id)rowsById.set(tx.id,[...(rowsById.get(tx.id)??[]),tx]);
  const signature=(tx:T)=>JSON.stringify([tx.type,tx.amount,tx.note??'',tx.rawNote??'',tx.category??'',tx.linkedExpenseId??'',tx.linkedDebtId??'',tx.savingsAccountScope??'',(tx as T&{date?:string}).date??'',(tx as T&{memberId?:string}).memberId??'']);
  const seen=new Set<string>();
  for(const tx of transactions){
    if(seen.has(tx.id))continue;seen.add(tx.id);
    const duplicates=rowsById.get(tx.id)??[tx];
    if(duplicates.length>1&&duplicates.some(row=>signature(row)!==signature(tx))){mark('duplicate_id',duplicates.flatMap(row=>targets(row).found),tx.id);continue;}
    if(!tx.id||tx.type!=='expense'||!Number.isFinite(tx.amount)||!Number.isSafeInteger(cents(tx.amount))||cents(tx.amount)<=0)continue;
    if(isSavingsAccountTransfer(tx)){if(tx.linkedExpenseId||tx.linkedDebtId)mark('invalid_link',targets(tx).found,tx.id);continue;}
    const target=targets(tx);
    if(target.invalid){mark(target.explicit?'invalid_link':'ambiguous',target.found,tx.id);continue;}
    if(target.found.length===1)target.found[0].rows.push(tx);
  }
  const evidence=(group:Group)=>({rows:group.rows as readonly T[],paidKopecks:group.rows.reduce((sum,row)=>sum+cents(row.amount),0),issue:group.issue,amountState:input.debts&&group.valid&&group.bills.length===1&&group.debts.length===1?linkedPaymentAmountState(group.bills[0].amount,group.debts[0].monthlyPayment):undefined,linkedDebtBalance:input.debts&&group.valid&&group.bills.length===1&&group.debts.length===1?group.debts[0].currentBalance:undefined});
  const byBill=new Map(bills.map(b=>[b.id,evidence(byKey.get(B(b.id))!)] as const));
  const byDebt=new Map(debts.map(d=>[d.id,evidence(byKey.get(D(d.id))!)] as const));
  return {byBill,byDebt,issues};
}

/** A uniquely allocated payment is not ordinary discretionary spending, even
 * when legacy rows have no explicit persisted link. Both maps may point to
 * the same logical payment; a set avoids double counting. */
export function allocatedPaymentIds(input:{bills:readonly BudgetBill[];debts?:readonly PaymentDebtRef[];transactions:readonly BudgetPayment[]}):Set<string>{
 const evidence=allocatePaymentEvidence(input),ids=new Set<string>();
 for(const row of [...evidence.byBill.values(),...evidence.byDebt.values()])for(const tx of row.rows)ids.add(tx.id);
 return ids;
}

/** A zero principal is evidence of current closure, not the date of closure.
 * Earlier months must retain their recorded history and reconstruction. */
export type PaymentReadPeriod={monthKey:string;asOfDay:string};
export function hasNoScheduledDebtPayment(currentBalance:number|undefined,period?:PaymentReadPeriod):boolean{
 if(currentBalance!==0||!period||paymentMonthDays(period.monthKey)===null||budgetTransactionDay(period.asOfDay)!==period.asOfDay)return false;
 return period.monthKey>=period.asOfDay.slice(0,7);
}

/** Manual acknowledgments are separate from recorded transaction money. */
export function mandatoryPaymentStates(
  bills: readonly BudgetBill[],
  transactions: readonly BudgetPayment[],
  manuallyPaidIds: readonly string[],
  debts?:readonly PaymentDebtRef[],period?:PaymentReadPeriod
): MandatoryPaymentState[] {
  const paid=allocatePaymentEvidence({bills,debts,transactions}).byBill;
  const manuallyPaid = new Set(manuallyPaidIds);
  return bills.map(bill=>{
    const evidence=paid.get(bill.id),credited=evidence?.paidKopecks??0;
    const amountMismatch=Boolean(evidence?.amountState?.amountMismatch);
    const scheduleAmountUnknown=!evidence?.amountState&&!validMandatoryPaymentAmount(bill.amount);
    const noScheduledPayment=hasNoScheduledDebtPayment(evidence?.linkedDebtBalance,period);
    const amount=evidence?.amountState?.requiredKopecks??Math.max(0,cents(bill.amount));
    const isManuallyPaid=manuallyPaid.has(bill.id);
    const isPaid=!amountMismatch&&(isManuallyPaid || (amount>0 && credited>=amount));
    return {
      id:bill.id, paidAmount:money(credited), requiredAmount:noScheduledPayment?0:money(amount), isPaid, isManuallyPaid,
      amountNeeded:isPaid||noScheduledPayment?0:money(Math.max(0,amount-credited)),
      ...(evidence?.issue?{matchingIssue:true}:{}),
      ...(amountMismatch?{amountMismatch:true}:{}),
      ...(scheduleAmountUnknown?{scheduleAmountUnknown:true}:{}),
      ...(noScheduledPayment?{noScheduledPayment:true}:{})
    };
  });
}

/** A wholly unknown schedule cannot support derived reserve guidance.
 * Real closure (no scheduled payment) is known zero; one valid side of a
 * linked mismatch remains a conservative, meaningful estimate. */
export function isMandatoryScheduleUnknown(state:MandatoryPaymentState):boolean{
 return !state.noScheduledPayment&&Boolean(state.scheduleAmountUnknown||state.amountMismatch&&state.requiredAmount===0);
}
export interface MandatoryPaymentTotals {
 planned:number;actualPaid:number;coveredByOperations:number;coveredByManual:number;
 outstanding:number;outsidePlan:number;mismatchCount:number;unknownEstimateCount:number;
}
/** Display-only reconciliation. The recorded sum is never capped; coverage is
 * capped independently per obligation. Manual acknowledgements cover only the
 * otherwise unpaid amount, never become bank/ledger money. */
export function mandatoryPaymentTotals(states:readonly MandatoryPaymentState[]):MandatoryPaymentTotals{
 let planned=0,actualPaid=0,coveredByOperations=0,coveredByManual=0,outstanding=0,mismatchCount=0,unknownEstimateCount=0;
 for(const state of states){
  const required=Math.max(0,cents(state.requiredAmount)),actual=Math.max(0,cents(state.paidAmount));
  // Keep the projection/ledger unchanged. An invalid schedule contributes no
  // *known* planned amount, but its allocated operation is still a full fact.
  if(state.scheduleAmountUnknown&&isMandatoryScheduleUnknown(state)){actualPaid+=actual;unknownEstimateCount++;continue;}
  const covered=Math.min(required,actual),remaining=Math.max(0,cents(state.amountNeeded));
  planned+=required;actualPaid+=actual;coveredByOperations+=covered;outstanding+=remaining;
  if(state.isManuallyPaid&&state.isPaid&&!state.amountMismatch&&!state.noScheduledPayment)coveredByManual+=Math.max(0,required-covered);
  if(state.amountMismatch&&!state.noScheduledPayment){mismatchCount++;if(isMandatoryScheduleUnknown(state))unknownEstimateCount++;}
 }
 return {planned:money(planned),actualPaid:money(actualPaid),coveredByOperations:money(coveredByOperations),coveredByManual:money(coveredByManual),outstanding:money(outstanding),outsidePlan:money(actualPaid-coveredByOperations),mismatchCount,unknownEstimateCount};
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

/** Presentation only: a booked operation is future if its local ledger day is after the actual cutoff. */
export function isFutureBudgetTransaction(value:string,asOfDay:string):boolean{
  const day=budgetTransactionDay(value);
  return day!==null&&budgetTransactionDay(asOfDay)===asOfDay&&day>asOfDay;
}

export function budgetTransactionMonth(value: string): string|null {
  return budgetTransactionDay(value)?.slice(0,7)??null;
}

/** Actual accounting cut-off uses the same local calendar as the ledger.
 * Date-only records are literal days; ISO timestamps are assigned their local
 * day. A record later today is included, but a future calendar day is not. */
export function actualTransactionsThrough<T extends {date:string}>(rows:readonly T[],asOfDay:string):T[]{
  if(budgetTransactionDay(asOfDay)!==asOfDay)return [];
  return rows.filter(row=>{const day=budgetTransactionDay(row.date);return day!==null&&day<=asOfDay;});
}

/** Current cash, not a projection of every booked row. A future or invalid
 * opening cannot establish today's balance. Legacy undefined opening day
 * still means all valid history; explicit zero and negative anchors are valid. */
export function ledgerBalanceAsOf(
  transactions:readonly (CashFlowRow&{date:string})[],initialBalance:number,initialBalanceDate:string|undefined,asOfDay:string
):number|null{
  if(!Number.isFinite(initialBalance)||budgetTransactionDay(asOfDay)!==asOfDay)return null;
  const since=initialBalanceDate?budgetTransactionDay(initialBalanceDate):undefined;
  if(initialBalanceDate&&(!since||since>asOfDay))return null;
  return ledgerBalance(actualTransactionsThrough(transactions,asOfDay),initialBalance,since||undefined);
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
