import React from 'react';
import {ChevronLeft,ChevronRight,Plus,Mic,Loader2} from 'lucide-react';
import type {FamilyEvent,FamilyMember} from '../types';
import type {CalendarView} from '../utils/calendarMonthNavigation';
import {calendarViewPeriod,formatCalendarMonthTitle,formatCalendarWeekRange,parseLocalCalendarDate,matchesCalendarMember} from '../utils/calendarDates';
import {FILTER_CHIP, FILTER_CHIP_ACTIVE, FILTER_CHIP_IDLE, ICON_ACTION, TOOLBAR_ACTION, TOOLBAR_ACTION_PRIMARY, TOOLBAR_ACTION_QUIET} from './filterUiTokens';

interface Props{
 layout:'desktop'|'mobile';
 currentDate:Date;selectedDate:Date;viewMode:CalendarView;
 setViewMode:(view:CalendarView)=>void;
 navigatePeriod:(delta:number)=>void;onToday:()=>void;
 members:FamilyMember[];periodEvents:FamilyEvent[];
 filterMemberId:string;setFilterMemberId:(id:string)=>void;
 onAdd?:()=>void;onVoice?:()=>void;isListening?:boolean;isProcessingVoice?:boolean;
}
const modes:readonly {id:CalendarView;label:string}[]=[
 {id:'month',label:'Месяц'},{id:'week',label:'Неделя'},{id:'day',label:'День'},{id:'list',label:'Список'}
];
export default function PlansCalendarToolbar({layout,currentDate,selectedDate,viewMode,setViewMode,navigatePeriod,onToday,members,periodEvents,filterMemberId,setFilterMemberId,onAdd,onVoice,isListening,isProcessingVoice}:Props){
 const period=calendarViewPeriod(currentDate,selectedDate,viewMode);
 const title=viewMode==='week'?formatCalendarWeekRange(parseLocalCalendarDate(period.from),parseLocalCalendarDate(period.to),true):
   viewMode==='day'?selectedDate.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):formatCalendarMonthTitle(currentDate);
 const noun=viewMode==='day'?'день':viewMode==='week'?'неделя':'месяц';
 const previous=(noun==='неделя'?'Предыдущая ':'Предыдущий ')+noun;
 const next=(noun==='неделя'?'Следующая ':'Следующий ')+noun;
 const memberIds=members.map(member=>member.id);
 const filters=[{id:'all',name:'Все',color:undefined},...members.map(member=>({id:member.id,name:member.name,color:member.color})),
  ...(members.length>1?[{id:'common',name:'Общие',color:undefined}]:[])];
 const Heading=layout==='desktop'?'h1':'h2';
 return <header data-testid="plans-toolbar" className="min-w-0 flex flex-col gap-2 pb-2">
  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
   <Heading data-testid="plans-period-title" className="min-w-0 flex-[1_1_136px] font-headline text-lg font-semibold leading-tight text-[var(--terra-ink)] break-words">{title}</Heading>
   <div className="flex flex-none items-center gap-0.5">
    <button type="button" onClick={onToday} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_QUIET+' px-2 text-xs'}>Сегодня</button>
    <button type="button" onClick={()=>navigatePeriod(-1)} aria-label={previous} title={previous} className={ICON_ACTION+' '+TOOLBAR_ACTION_QUIET}><ChevronLeft size={18}/></button>
    <button type="button" onClick={()=>navigatePeriod(1)} aria-label={next} title={next} className={ICON_ACTION+' '+TOOLBAR_ACTION_QUIET}><ChevronRight size={18}/></button>
   </div>
   {layout==='desktop'&&<div className="flex flex-none items-center gap-2">
    {onVoice&&<button type="button" onClick={onVoice} aria-label="Голосовой ввод события" className={ICON_ACTION+' '+(isListening?'bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)]':isProcessingVoice?'bg-[var(--terra-pending-soft)] text-[var(--terra-pending-text)]':TOOLBAR_ACTION_QUIET)}>{isProcessingVoice?<Loader2 size={16} className="animate-spin motion-reduce:animate-none"/>:<Mic size={18}/>}</button>}
    {onAdd&&<button type="button" onClick={onAdd} aria-label="Добавить событие" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}><Plus size={18}/>Событие</button>}
   </div>}
  </div>
  <div role="group" aria-label="Вид календаря" className="terra-calendar-views grid grid-cols-4 gap-1 min-w-0 rounded-xl bg-[var(--terra-soft)] p-1">
   {modes.map(mode=><button type="button" key={mode.id} aria-label={mode.id==='list'?'Расписание':mode.label} aria-pressed={viewMode===mode.id}
    onClick={()=>setViewMode(mode.id)} className={'min-h-[44px] min-w-0 w-full rounded-lg px-1 text-xs font-semibold motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] '+(viewMode===mode.id?'bg-[var(--terra-surface)] text-[var(--terra-primary-text)]':'text-[var(--terra-muted)] hover:text-[var(--terra-ink)]')}>{mode.label}</button>)}
  </div>
  <div role="group" aria-label={layout==='mobile'?'Фильтр участников планов':'Участник планов'} className="flex flex-wrap gap-1 min-w-0">
   {filters.map(filter=>{
    const isSelected=filterMemberId===filter.id;
    const count=periodEvents.filter(event=>matchesCalendarMember(event,filter.id,memberIds)).length;
    return <button type="button" key={filter.id} aria-pressed={isSelected} onClick={()=>setFilterMemberId(filter.id)}
      className={FILTER_CHIP.replace('flex-none shrink-0','min-w-[44px] max-w-full').replace('whitespace-nowrap','whitespace-normal').replace('px-3.5','px-2.5').replace('text-sm','text-xs')+' '+(isSelected?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>
      {filter.color&&<span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{backgroundColor:filter.color}}/>}
      <span className="min-w-0 break-words">{filter.name}</span><span className="tabular-nums shrink-0">({count})</span>
    </button>;
   })}
  </div>
 </header>;
}
