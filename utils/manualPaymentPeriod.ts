import {budgetTransactionDay} from './budgetFinancialMath.ts';
import {paymentMonthDays} from './paymentDueCalendar.ts';

type PaidHistory=Readonly<Record<string,readonly string[]>>;
export const FUTURE_MANUAL_PAYMENT='Будущий период: отметку оплаты можно поставить только после его начала. Фактические операции учитываются по дате.';
export function currentManualPaymentDay():string {
 return budgetTransactionDay(new Date().toISOString())??'';
}
export function isFuturePaymentMonth(monthKey:string,asOfDay:string):boolean {
 return paymentMonthDays(monthKey)!==null&&budgetTransactionDay(asOfDay)===asOfDay&&monthKey>asOfDay.slice(0,7);
}
/** Compare an authoritative old history and only the months supplied in a patch.
 * Existing future acknowledgements may be retained or removed; no migration.
 * The check does not alter recorded transactions, amounts or debt state. */
export function assertNoNewFutureManualMarks(previous:PaidHistory|undefined,patch:PaidHistory|undefined,asOfDay=currentManualPaymentDay()):void {
 if(patch!==undefined&&(patch===null||typeof patch!=='object'||Array.isArray(patch)))throw new Error('Некорректная история оплаты.');
 if(budgetTransactionDay(asOfDay)!==asOfDay)throw new Error('Дата учёта не подтверждена.');
 for(const [month,ids] of Object.entries(patch??{})){
  if(paymentMonthDays(month)===null||!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!id))throw new Error('Некорректная история оплаты.');
  if(isFuturePaymentMonth(month,asOfDay)){
   const prior=previous?.[month]??[];
   if(!Array.isArray(prior)||prior.some(id=>typeof id!=='string'||!id))throw new Error('Некорректная история оплаты.');
   const old=new Set(prior);
   if(ids.some(id=>!old.has(id)))throw new Error(FUTURE_MANUAL_PAYMENT);
  }
 }
}

/** Explicit future removals, not omitted months in a merge patch. A generic
 * Firestore merge with an empty map replaces the map; bundle empty patches
 * mean no update and callers must request a specific month to clear. */
export function removedFutureManualIds(previous:PaidHistory|undefined,patch:PaidHistory|undefined,asOfDay:string,emptyMapReplaces=false):Set<string>{
 const removed=new Set<string>();
 if(patch===undefined)return removed;
 const entries:ReadonlyArray<readonly [string,readonly string[]]>=emptyMapReplaces&&!Object.keys(patch).length?Object.keys(previous??{}).map(month=>[month,[]] as const):Object.entries(patch);
 for(const [month,ids] of entries){
  if(isFuturePaymentMonth(month,asOfDay)){
   for(const id of previous?.[month]??[])if(!ids.includes(id))removed.add(id);
  }
 }
 return removed;
}
