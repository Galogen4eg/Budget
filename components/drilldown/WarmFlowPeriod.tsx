import React from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {shiftCalendarMonth} from '../../utils/calendarMonthNavigation';
import {formatBudgetMonthLabel} from '../../utils/budgetUi';
export function WarmFlowPeriod({period,onChange}:{period?:Date;onChange?:(date:Date)=>void}){
 if(!period||!onChange)return null;
 return <div className="warm-flow-period" role="group" aria-label="Период потоков">
 <button type="button" aria-label="Предыдущий месяц потоков" onClick={()=>onChange(shiftCalendarMonth(period,-1))}><ChevronLeft size={18}/></button>
 <button type="button" aria-label="Текущий месяц потоков" onClick={()=>onChange(new Date())}>{formatBudgetMonthLabel(period)}</button>
 <button type="button" aria-label="Следующий месяц потоков" onClick={()=>onChange(shiftCalendarMonth(period,1))}><ChevronRight size={18}/></button>
 </div>;
}
