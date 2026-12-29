import {currentWarmFeedbackScope,triggerWarmFeedback} from '../utils/warmFeedback';
import { TerraEmptyState } from './TerraEmptyState';
import { FILTER_RAIL, FILTER_CHIP, FILTER_CHIP_ACTIVE, FILTER_CHIP_IDLE } from './filterUiTokens';
import React, { useEffect, useMemo, useState } from 'react';
import {AnimatePresence, motion, MotionConfig} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import { agendaDisclosureTransition } from '../utils/uiMotion';
import { CalendarDays, Download, Bell, Send, Plus, Repeat2, ListTodo, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import type { FamilyEvent, FamilyMember } from '../types';
import { formatLocalCalendarDate } from '../utils/calendarDates';
import { upcomingAgenda, buildCalendarOccurrences } from '../utils/familyPlanEngine';
import { makeCalendarICS } from '../utils/calendarExport';

interface Props {
 events: FamilyEvent[];
 members: FamilyMember[];
 onOpenEvent:(event?:FamilyEvent|null,prefill?:Record<string,unknown>)=>void;
 onToggleTask:(event:FamilyEvent)=>Promise<void>;
 onEnableReminders:()=>void;
 remindersEnabled:boolean;
 pushEnabled?:boolean;
 telegramRemindersEnabled?:boolean;
 telegramConfigured?:boolean;
 onToggleTelegramReminders?:()=>void;
}
type View='today'|'week'|'month'|'tasks';
export const FamilyAgendaPanel:React.FC<Props>=({
 events,members,onOpenEvent,onToggleTask,onEnableReminders,remindersEnabled,pushEnabled=false,telegramRemindersEnabled=false,telegramConfigured=false,onToggleTelegramReminders
})=>{
 const [view,setView]=useState<View>('week');
 const [expanded,setExpanded]=useState(false);
 const contentRef=React.useRef<HTMLDivElement|null>(null);
 const reduceMotion=useReducedMotion();
 const panelOpen=expanded;
 useEffect(()=>{
   if(contentRef.current) contentRef.current.inert=!panelOpen;
 },[panelOpen]);
 const [savingId,setSavingId]=useState<string|null>(null);
 const taskPending=React.useRef(false);
 const [pendingTask,setPendingTask]=useState<{key:string;original:FamilyEvent;before:boolean;acked:boolean;focus:boolean}|null>(null);
 const [movingTask,setMovingTask]=useState<{key:string;event:FamilyEvent;before:boolean;focus:boolean}|null>(null);
 const moveTimer=React.useRef<number>();const ackTimer=React.useRef<number>();
 const taskKey=(event:FamilyEvent)=>event.seriesId?`${event.seriesId}::${event.occurrenceDate||event.date}`:event.recurrence&&event.recurrence!=='none'?`${event.id}::${event.date}`:event.id;
 useEffect(()=>()=>{window.clearTimeout(moveTimer.current);window.clearTimeout(ackTimer.current);},[]);

 const [today,setToday]=useState(()=>formatLocalCalendarDate(new Date()));
 useEffect(()=>{
   const id=window.setInterval(()=>{
     const current=formatLocalCalendarDate(new Date());
     setToday(previous=>previous===current?previous:current);
   },60000);
   return ()=>window.clearInterval(id);
 },[]);
 const projected=useMemo(()=>{
  const count=view==='today'?1:view==='week'?7:30;
  const start=new Date(today+'T12:00:00'),end=new Date(start);end.setDate(end.getDate()+count-1);
  const from=new Date(start);if(view==='tasks')from.setDate(from.getDate()-30);
  const all=buildCalendarOccurrences(events,formatLocalCalendarDate(from),formatLocalCalendarDate(end));
  const open=upcomingAgenda(events,today,count).filter(x=>view==='tasks'?x.kind==='task':true);
  const overdue=view==='tasks'?all.filter(x=>x.kind==='task'&&!x.completed&&x.date<today):[];
  return {all,active:[...overdue,...open].sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time)).slice(0,60),
    completed:all.filter(x=>x.kind==='task'&&Boolean(x.completed)).sort((a,b)=>(b.completedAt||b.date).localeCompare(a.completedAt||a.date)).slice(0,60)};
 },[events,today,view]);
 const overlay=movingTask??(pendingTask?{key:pendingTask.key,event:pendingTask.original,before:pendingTask.before,focus:pendingTask.focus}:null);
 const withOverlay=(rows:FamilyEvent[],completed:boolean)=>{
   if(!overlay)return rows;
   const rest=rows.filter(row=>taskKey(row)!==overlay.key);
   if(overlay.before!==completed)return rest;
   return [...rest,overlay.event].sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time));
 };
 const agenda=withOverlay(projected.active,false),done=withOverlay(projected.completed,true);
 useEffect(()=>{
  if(!pendingTask?.acked)return;
  const observed=projected.all.find(e=>taskKey(e)===pendingTask.key);
  if(!observed||Boolean(observed.completed)===pendingTask.before)return;
  window.clearTimeout(ackTimer.current);
  const move={key:pendingTask.key,event:observed,before:pendingTask.before,focus:pendingTask.focus};
  setPendingTask(null);setMovingTask(move);
  const finish=()=>{setMovingTask(null);setSavingId(null);taskPending.current=false;
    const active=document.activeElement;
    if(move.focus&&(!active||active===document.body||(active as HTMLElement).closest?.(`[data-task-key="${CSS.escape(move.key)}"]`))){
     requestAnimationFrame(()=>contentRef.current?.querySelector<HTMLButtonElement>(`[data-task-key="${CSS.escape(move.key)}"] [data-task-toggle]`)?.focus({preventScroll:true}));
    }};
  moveTimer.current=window.setTimeout(finish,reduceMotion||window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:350);
 },[pendingTask,projected,reduceMotion]);
 useEffect(()=>{if(!movingTask||!reduceMotion)return;window.clearTimeout(moveTimer.current);const key=movingTask.key,focus=movingTask.focus,active=document.activeElement;setMovingTask(null);setSavingId(null);taskPending.current=false;if(focus&&(!active||active===document.body||(active as HTMLElement).closest?.(`[data-task-key="${CSS.escape(key)}"]`)))requestAnimationFrame(()=>contentRef.current?.querySelector<HTMLButtonElement>(`[data-task-key="${CSS.escape(key)}"] [data-task-toggle]`)?.focus({preventScroll:true}));},[movingTask,reduceMotion]);
 const exportICS=()=>{
  const ics=makeCalendarICS(events);
  const url=URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download='budget-family-calendar.ics';
  document.body.appendChild(a);a.click();a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const memberNames=(event:FamilyEvent)=>event.memberIds.length
  ?event.memberIds.map(id=>members.find(member=>member.id===id)?.name).filter(Boolean).join(', ')
  :'Общее дело';
 const toggle=async(event:FamilyEvent)=>{
  if(taskPending.current)return;
  taskPending.current=true;
  const key=taskKey(event),before=Boolean(event.completed),focus=Boolean((document.activeElement as HTMLElement|null)?.closest?.(`[data-task-key="${CSS.escape(key)}"]`));
  toast.dismiss('warm-plan-task-status');
  setSavingId(key);setPendingTask({key,original:event,before,acked:false,focus});
  const feedbackScope=currentWarmFeedbackScope();
  try{await onToggleTask(event);if(feedbackScope===currentWarmFeedbackScope())triggerWarmFeedback(before?"switch":"success");setPendingTask(prev=>prev?.key===key?{...prev,acked:true}:prev);
   ackTimer.current=window.setTimeout(()=>{setPendingTask(null);setSavingId(null);taskPending.current=false;toast.info('Изменение принято. Обновите календарь, если отметка ещё не появилась.',{id:'warm-plan-task-status'});},5000);
  }catch(error){setPendingTask(null);taskPending.current=false;setSavingId(null);toast.error(error instanceof Error&&/изменено на другом устройстве|недоступна/.test(error.message)?error.message:'Не удалось подтвердить отметку. Повторите попытку.',{id:'warm-plan-task-status'});}
 };
 const renderAgendaRow=(event:FamilyEvent)=>{
  const key=taskKey(event),completed=Boolean(event.completed),pulse=movingTask?.key===key;
  return <div key={key} data-task-key={key} data-task-completed={completed?'true':'false'} data-task-moving={pulse?'true':undefined} className="warm-agenda-row">
   {event.kind==='task'?<button type="button" data-task-toggle title="Отметить выполнение" disabled={savingId!==null}
      onClick={()=>void toggle(event)} aria-label={completed?'Вернуть задачу':'Отметить выполнение'} aria-pressed={completed} className="warm-task-toggle">
    <motion.span className="warm-task-check" initial={false} animate={!reduceMotion&&pulse?{scale:[1,.86,1.08,1]}:{scale:1}} transition={{duration:reduceMotion?0:.26}}>
     {completed&&<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path className="warm-task-path" d="M3 8l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1"/></svg>}
    </motion.span>
   </button>:<CalendarDays size={18} className="warm-agenda-event-icon" aria-hidden="true"/>}
   <button type="button" onClick={()=>onOpenEvent(event)} className="warm-agenda-open">
    <span className="warm-agenda-title">{event.title}{event.recurrence&&event.recurrence!=='none'&&<Repeat2 size={12} className="inline ml-1" aria-hidden="true"/>}</span>
    <span className="warm-agenda-meta">{event.date} · {event.time||'Весь день'} · {memberNames(event)} {event.kind==='task'&&!completed&&event.date<today?'· Просрочено':''}</span>
   </button>
  </div>;
 };
 return <section data-plans-agenda="p2" className="border-b border-[var(--terra-border)] dark:border-white/10 bg-[var(--terra-surface)] dark:bg-[var(--terra-surface)] px-3 sm:px-5 py-2.5 space-y-2 shrink-0">
  <div className="flex items-center justify-between flex-wrap gap-2">
   <button type="button" onClick={()=>setExpanded(prev=>!prev)} aria-expanded={panelOpen}
      aria-controls="family-agenda-content"
      className="min-h-[44px] flex items-center gap-2 rounded-xl px-2 text-sm font-semibold text-[var(--terra-ink)] dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
    <ListTodo size={17} className="text-[#4A7C59]"/>
    <span className="warm-agenda-heading-text">Ближайшие дела семьи <span className="text-xs font-normal text-[var(--terra-muted)]">({agenda.length})</span></span>
    <ChevronDown size={16} aria-hidden="true" className={`text-stone-500 transition-transform motion-reduce:transition-none ${expanded?'rotate-180':''}`}/>
   </button>
   <details data-testid="plans-agenda-actions" className="terra-plans-menu">
     <summary aria-label="Действия с ближайшими делами" className="terra-plans-menu-trigger">•••</summary>
     <div className="terra-plans-menu-content">
       <button type="button" aria-label="Создать задачу" onClick={()=>onOpenEvent(null,{kind:'task',date:today})} className="min-h-[44px] flex items-center gap-2 text-sm text-left px-2"><Plus size={16}/>Создать задачу</button>
       <button type="button" onClick={onEnableReminders} aria-pressed={remindersEnabled} title={pushEnabled?"Фоновые push включены":"Напоминания работают при открытом приложении"} className="min-h-[44px] flex items-center gap-2 text-sm text-left px-2"><Bell size={16}/>{remindersEnabled?(pushEnabled?'Push включены':'Напоминания вкл.'):'Включить напоминания'}</button>
       <button type="button" onClick={onToggleTelegramReminders} aria-pressed={telegramRemindersEnabled} title={telegramConfigured?'Фоновые напоминания через Telegram по расписанию Vercel':'Сначала настройте Telegram-бота'} className="min-h-[44px] flex items-center gap-2 text-sm text-left px-2"><Send size={16}/>{telegramRemindersEnabled?'Telegram: вкл.':'Telegram: выкл.'}</button>
       <button type="button" onClick={exportICS} title="Скачать события в формате iCalendar" className="min-h-[44px] flex items-center gap-2 text-sm text-left px-2"><Download size={16}/>Экспорт .ics</button>
     </div>
   </details>
  </div>
  <div id="family-agenda-content">
   <MotionConfig reducedMotion={reduceMotion?'always':'never'}>
    <AnimatePresence initial={false}>
     {panelOpen && (
      <motion.div ref={contentRef} key="agenda-disclosure" initial={{ height: 0, opacity: 0 }}
        animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
        transition={agendaDisclosureTransition(Boolean(reduceMotion))}
        aria-hidden={!panelOpen}
        className="overflow-hidden space-y-2">
  <div className={FILTER_RAIL} role="group" aria-label="Период календаря">
   {([['today','Сегодня'],['week','7 дней'],['month','30 дней'],['tasks','Задачи']] as const).map(([id,label])=>
    <button key={id} type="button" aria-pressed={view===id} disabled={savingId!==null} onClick={()=>setView(id)}
     className={`${FILTER_CHIP} ${view===id ? FILTER_CHIP_ACTIVE : FILTER_CHIP_IDLE}`}>
     {label}
    </button>
   )}
  </div>
  <div className="divide-y divide-[var(--terra-border)] terra-density-list terra-plans-agenda-list" role="region" tabIndex={0} aria-label="Ближайшие события и семейные задачи">
   {agenda.length===0&&done.length===0&&<TerraEmptyState compact message="Пока нет запланированных дел на этот период."/>}
   {agenda.map(event=>renderAgendaRow(event))}
   {done.length>0&&<div className="warm-agenda-completed"><h4>Выполнено <span>{done.length}</span></h4>{done.map(event=>renderAgendaRow(event))}</div>}
  </div>
  <p className="text-xs leading-relaxed text-stone-500 dark:text-stone-400">{pushEnabled?'Фоновые push настроены для устройства.':'Обычные напоминания работают при открытом Budget.'} Telegram-напоминания отправляются с сервера, если включены.</p>
      </motion.div>
     )}
    </AnimatePresence>
   </MotionConfig>
  </div>
 </section>;
};
export default FamilyAgendaPanel;
