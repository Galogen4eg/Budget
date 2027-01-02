import { monthlyMoneyTotals, sumMoney, parseBudgetTransactionDate, budgetTransactionDay,isSavingsAccountTransfer } from './budgetFinancialMath.ts';

type DatedTransaction = {id:string;date:string;amount:number;type:string};

export function groupBudgetTransactions<T extends DatedTransaction>(transactions: readonly T[],sortOrder:'newest'|'oldest'='newest') {
  const groups=new Map<string,T[]>();
  for(const tx of transactions){
    const day=budgetTransactionDay(tx.date);
    if(day===null)continue;
    if(!groups.has(day))groups.set(day,[]);
    groups.get(day)!.push(tx);
  }
  const direction=sortOrder==='newest'?-1:1;
  return [...groups.entries()].sort(([a],[b])=>direction*a.localeCompare(b)).map(([date,items])=>{
    const sorted=[...items].sort((a,b)=>direction*(parseBudgetTransactionDate(a.date).getTime()-parseBudgetTransactionDate(b.date).getTime()));
    const {income,expense,net}=monthlyMoneyTotals(sorted);
    return {date,transactions:sorted,dayIncome:income,dayExpense:expense,net};
  });
}

export function clampBudgetDay(month: Date,selectedDay:number):number{
  const max=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  return Math.min(max,Math.max(1,Number.isFinite(selectedDay)?Math.floor(selectedDay):1));
}

/** Native history picker is scoped to the currently selected month; date-only
 * values describe a local calendar day (never UTC midnight). */
export function budgetHistoryDayBounds(month:Date,requestedDay:number){
  const key=[String(month.getFullYear()).padStart(4,'0'),String(month.getMonth()+1).padStart(2,'0')].join('-');
  const max=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  return {value:key+'-'+String(clampBudgetDay(month,requestedDay)).padStart(2,'0'),min:key+'-01',max:key+'-'+String(max).padStart(2,'0')};
}
export function budgetHistoryDayChoice(month:Date,value:string):number|null{
  const bounds=budgetHistoryDayBounds(month,1);
  if(budgetTransactionDay(value)!==value||value<bounds.min||value>bounds.max)return null;
  return Number(value.slice(8,10));
}

export type BudgetPeriod = 'context'|'all'|'current_month'|'last_month'|'7_days'|'30_days'|'custom';

function localDay(value:string):Date|null{
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if(!match)return null;
  const year=Number(match[1]),month=Number(match[2])-1,day=Number(match[3]);
  const date=new Date(year,month,day);
  return date.getFullYear()===year&&date.getMonth()===month&&date.getDate()===day?date:null;
}

/** Uses local calendar days, including today. No UTC parsing of YYYY-MM-DD. */
export function filterBudgetPeriod<T extends {date:string}>(
  rows:readonly T[],period:BudgetPeriod,now:Date,
  customStart?:string,customEnd?:string
):T[]{
  if(period==='all'||period==='context')return [...rows];
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  let start:Date,end:Date;
  switch(period){
    case 'current_month':
      start=new Date(now.getFullYear(),now.getMonth(),1);
      end=new Date(now.getFullYear(),now.getMonth()+1,1);
      break;
    case 'last_month':
      start=new Date(now.getFullYear(),now.getMonth()-1,1);
      end=new Date(now.getFullYear(),now.getMonth(),1);
      break;
    case '7_days':
    case '30_days':
      start=new Date(today);
      start.setDate(start.getDate()-(period==='7_days'?6:29));
      end=new Date(today);
      end.setDate(end.getDate()+1);
      break;
    case 'custom': {
      const from=localDay(customStart||''),to=localDay(customEnd||'');
      if(!from||!to||from>to)return [];
      start=from;
      end=new Date(to);
      end.setDate(end.getDate()+1);
      break;
    }
  }
  return rows.filter(tx=>{
    const time=parseBudgetTransactionDate(tx.date).getTime();
    return Number.isFinite(time)&&time>=start.getTime()&&time<end.getTime();
  });
}

export function visibleBudgetTransactions<T>(
  rows:readonly T[],isDesktop:boolean,showAll:boolean,hasActiveFilters:boolean
):T[]{
  if(isDesktop||showAll||hasActiveFilters)return [...rows];
  return rows.slice(0,15);
}

/** Use the actual month/year parts rather than removing Cyrillic letters from the label. */
export function formatBudgetMonthLabel(date:Date):string{
  const parts=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).formatToParts(date);
  return [parts.find(part=>part.type==='month')?.value,parts.find(part=>part.type==='year')?.value].filter(Boolean).join(' ');
}

/** Compact cell-only representation; exact money remains in the selected-day detail. */
export function formatBudgetCalendarMagnitude(value:number):string{
  const amount=Math.abs(value);
  const number=(n:number,digits:number)=>new Intl.NumberFormat('ru-RU',{useGrouping:false,maximumFractionDigits:digits}).format(n);
  if(amount>=999950)return number(amount/1000000,1)+'м';
  if(amount>=1000)return number(amount/1000,1)+'к';
  return number(amount,2);
}

/** Exact expense total on a local calendar day, including across month/year boundaries. */
export function budgetSpendForDay(rows:readonly {date:string;type:string;amount:number;savingsAccountScope?:'shared'|'personal'}[],reference:Date,offset=0):number{
 const start=new Date(reference.getFullYear(),reference.getMonth(),reference.getDate()+offset);
 const end=new Date(start.getFullYear(),start.getMonth(),start.getDate()+1);
 return sumMoney(rows.filter(row=>{const time=parseBudgetTransactionDate(row.date).getTime();return row.type==='expense'&&!isSavingsAccountTransfer(row)&&time>=start.getTime()&&time<end.getTime();}).map(row=>row.amount));
}

/** A compact ledger result only; an obligation or manual paid mark is not a transaction. */
export function formatBudgetCalendarNetBadge(net:number,count:number):string{
 if(count===0)return '—';
 return net===0?'0':(net>0?'+':'-')+formatBudgetCalendarMagnitude(net);
}
