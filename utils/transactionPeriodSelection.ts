import {budgetTransactionDay} from './budgetFinancialMath.ts';

// History maintenance is deliberately conservative: only literal calendar
// dates or explicit-offset ISO timestamps name an unambiguous operation day.
// Reuse the ledger's validated local-day semantics, without changing its
// general compatibility parser or migrating older data.
const calendarDay=/^\d{4}-\d{2}-\d{2}$/;
const offsetTimestamp=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;
export function archiveTransactionDay(raw:unknown):string|null{
 if(typeof raw!=='string'||raw.trim()!==raw||(!calendarDay.test(raw)&&!offsetTimestamp.test(raw)))return null;
 return budgetTransactionDay(raw);
}
export function validTransactionPeriod(start:unknown,end:unknown):boolean{
 return typeof start==='string'&&typeof end==='string'&&start.trim()===start&&end.trim()===end&&calendarDay.test(start)&&calendarDay.test(end)
  &&budgetTransactionDay(start)===start&&budgetTransactionDay(end)===end&&start<=end;
}
export function selectTransactionPeriod<T extends {date?:unknown}>(rows:readonly T[],start:string,end:string):{valid:boolean;selected:T[];excludedDateCount:number}{
 if(!validTransactionPeriod(start,end))return {valid:false,selected:[],excludedDateCount:0};
 const selected:T[]=[];let excludedDateCount=0;
 for(const row of rows){
  const day=archiveTransactionDay(row?.date);
  if(day===null){excludedDateCount++;continue;}
  if(day>=start&&day<=end)selected.push(row);
 }
 return {valid:true,selected,excludedDateCount};
}
