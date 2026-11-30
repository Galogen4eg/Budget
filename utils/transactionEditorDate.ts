import { budgetTransactionDay, parseBudgetTransactionDate } from './budgetFinancialMath.ts';

/** Existing invalid dates must be corrected explicitly, not replaced with today. */
export function transactionEditorDay(original:string|undefined,fallback:Date):string {
 if(original!==undefined)return budgetTransactionDay(original)??'';
 return Number.isFinite(fallback.getTime())?budgetTransactionDay(fallback.toISOString())??'':'';
}

/** Preserve unchanged persisted values; new historical dates use local noon. */
export function transactionEditorTimestamp(day:string,original:string|undefined,now:Date):string|null {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const selected=parseBudgetTransactionDate(day);
 if(!Number.isFinite(selected.getTime())||budgetTransactionDay(day)!==day)return null;
 if(original!==undefined&&budgetTransactionDay(original)===day)return original;
 if(original===undefined&&Number.isFinite(now.getTime())&&budgetTransactionDay(now.toISOString())===day)return now.toISOString();
 selected.setHours(12,0,0,0);
 const result=selected.toISOString();
 return budgetTransactionDay(result)===day?result:null;
}
