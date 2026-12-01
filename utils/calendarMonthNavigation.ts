/**
 * Shift the calendar month while keeping the selected day whenever possible.
 * Setting month directly on Jan 31 can overflow February and jump to March.
 */
export function shiftCalendarMonth(date: Date, delta: number): Date {
  if (!Number.isInteger(delta)) throw new Error('Month offset must be an integer');
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + delta);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

/** Preserve the selected day, clamped to the target month. */
export function selectedDayInMonth(selected: Date, target: Date): Date {
  const lastDay=new Date(target.getFullYear(),target.getMonth()+1,0).getDate();
  return new Date(target.getFullYear(),target.getMonth(),Math.min(selected.getDate(),lastDay));
}


export type CalendarView = 'month' | 'week' | 'day' | 'list';
/** The selected date owns the displayed month. */
export function shiftCalendarSelection(selected:Date,view:CalendarView,delta:number):Date {
  if(!Number.isInteger(delta))throw new Error('Calendar offset must be an integer');
  if(view==='month'||view==='list')return shiftCalendarMonth(selected,delta);
  const next=new Date(selected);
  next.setDate(next.getDate()+delta*(view==='week'?7:1));
  return next;
}
export function normalizeCalendarMemberFilter(filter:string,memberIds:readonly string[]):string{
  return filter==='all'||(filter==='common'?memberIds.length>1:memberIds.includes(filter))?filter:'all';
}
