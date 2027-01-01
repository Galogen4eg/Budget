/** One civil-calendar due day. Never roll a 31st into the following month. */
export function clampPaymentDay(day:number,calendarDays:number):number|null{
 return Number.isInteger(day)&&day>=1&&day<=31&&Number.isInteger(calendarDays)&&calendarDays>=28&&calendarDays<=31?Math.min(day,calendarDays):null;
}
export function paymentMonthDays(monthKey:string):number|null{
 const match=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
 if(!match)return null;
 const date=new Date(0);date.setUTCFullYear(Number(match[1]),Number(match[2]),0);
 return date.getUTCDate();
}
export function paymentDueDay(monthKey:string,day:number):number|null{
 const last=paymentMonthDays(monthKey);
 return last===null?null:clampPaymentDay(day,last);
}
export function paymentDueDate(monthKey:string,day:number):string|undefined{
 const due=paymentDueDay(monthKey,day);
 return due===null?undefined:monthKey+'-'+String(due).padStart(2,'0');
}
export function localPaymentMonth(date:Date):string{
 return String(date.getFullYear()).padStart(4,'0')+'-'+String(date.getMonth()+1).padStart(2,'0');
}
/** Difference of civil calendar dates, independent of DST/UTC offset. */
export function paymentCalendarDaysBetween(from:string,to:string):number|null{
 const parse=(day:string)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;
  const stamp=Date.parse(day+'T00:00:00Z');
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===day?stamp:NaN;
 };
 const a=parse(from),b=parse(to);
 return Number.isFinite(a)&&Number.isFinite(b)?(b-a)/86400000:null;
}
