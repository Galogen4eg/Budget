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
 active?:boolean;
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
type TaskMove={key:string;event:FamilyEvent;before:boolean;focus:boolean;sourceRow?:HTMLElement;owner?:HTMLElement};
const taskRowVisible=(row?:HTMLElement|null):row is HTMLElement=>Boolean(row?.isConnected&&row.getClientRects().length&&!row.closest('[inert],[aria-hidden=true]'));
function AgendaTaskMark({checked,move,onStart,onFinish}:{checked:boolean;move?:TaskMove|null;onStart:(move:TaskMove,owner:HTMLElement)=>boolean;onFinish:(move:TaskMove,owner:HTMLElement)=>void}){
 const ref=React.useRef<HTMLSpanElement>(null),reduced=useReducedMotion();
 React.useLayoutEffect(()=>{
  const node=ref.current;if(!node||!move||reduced)return;
  const required=new Set(checked?['warm-task-pulse','warm-task-draw']:['warm-task-pulse']),started=new Set<string>(),finished=new Set<string>();let owned=onStart(move,node);
  const relevant=(e:AnimationEvent)=>required.has(e.animationName)&&(e.animationName==='warm-task-pulse'?e.target===node:e.target===node.querySelector('.warm-task-path'));
  const start=(e:AnimationEvent)=>{if(relevant(e)&&onStart(move,node)){owned=true;started.add(e.animationName);}};
  const end=(e:AnimationEvent)=>{if(owned&&relevant(e)&&started.has(e.animationName)){finished.add(e.animationName);if(finished.size===required.size)onFinish(move,node);}};
  const cancel=(e:AnimationEvent)=>{if(owned&&relevant(e))onFinish(move,node);};
  node.addEventListener('animationstart',start);node.addEventListener('animationend',end);node.addEventListener('animationcancel',cancel);
  return()=>{node.removeEventListener('animationstart',start);node.removeEventListener('animationend',end);node.removeEventListener('animationcancel',cancel);if(owned)queueMicrotask(()=>{if(!taskRowVisible(node))onFinish(move,node);});};
 },[move,checked,reduced]);
 return <span ref={ref} className="warm-task-check" data-solis-task-animate={Boolean(move)&&!reduced||undefined}>{checked&&<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path className="warm-task-path" d="M3 8l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1"/></svg>}</span>;
}
export const FamilyAgendaPanel:React.FC<Props>=({
 active=true,events,members,onOpenEvent,onToggleTask,onEnableReminders,remindersEnabled,pushEnabled=false,telegramRemindersEnabled=false,telegramConfigured=false,onToggleTelegramReminders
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
 const [pendingTask,setPendingTask]=useState<{key:string;original:FamilyEvent;before:boolean;acked:boolean;focus:boolean;sourceRow?:HTMLElement}|null>(null);
 const [movingTask,setMovingTask]=useState<TaskMove|null>(null),movingRef=React.useRef<TaskMove|null>(null),visibleRef=React.useRef(active&&panelOpen);visibleRef.current=active&&panelOpen;
 const moveTimer=React.useRef<number>();const ackTimer=React.useRef<number>();
 const focusFrame=React.useRef<number>(),focusGeneration=React.useRef(0);
 const cancelTaskFocus=()=>{focusGeneration.current++;if(focusFrame.current!==undefined)cancelAnimationFrame(focusFrame.current);focusFrame.current=undefined;};
 useEffect(()=>{if(!active||!panelOpen)cancelTaskFocus();},[active,panelOpen]);
 const taskKey=(event:FamilyEvent)=>event.seriesId?`${event.seriesId}::${event.occurrenceDate||event.date}`:event.recurrence&&event.recurrence!=='none'?`${event.id}::${event.date}`:event.id;
 useEffect(()=>()=>{movingRef.current=null;cancelTaskFocus();window.clearTimeout(moveTimer.current);window.clearTimeout(ackTimer.current);},[]);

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
 const finishMove=(move:TaskMove)=>{
  if(movingRef.current!==move)return;
  window.clearTimeout(moveTimer.current);movingRef.current=null;setMovingTask(null);setSavingId(null);taskPending.current=false;
  if(!move.focus||!visibleRef.current)return;
  cancelTaskFocus();const generation=focusGeneration.current,scope=currentWarmFeedbackScope(),started=performance.now(),rowSelector=`[data-task-key="${CSS.escape(move.key)}"]`;
  const attempt=()=>{
   focusFrame.current=undefined;
   const root=contentRef.current,focus=document.activeElement;
   if(generation!==focusGeneration.current||scope!==currentWarmFeedbackScope()||!visibleRef.current||!root?.isConnected||!taskRowVisible(root))return;
   if(focus&&focus!==document.body&&!focus.closest(rowSelector))return;
   const target=root.querySelector<HTMLButtonElement>(rowSelector+' [data-task-toggle]');
   if(taskRowVisible(target)&&!target.disabled){target.focus({preventScroll:true});if(document.activeElement===target){target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});return;}}
   // React may still have the old disabled row during the first frame after
   // the native .26s ends. Wait only for this exact task's real enabled row.
   if(performance.now()-started<1200)focusFrame.current=requestAnimationFrame(attempt);
  };
  focusFrame.current=requestAnimationFrame(attempt);
 };
 const startMove=(move:TaskMove,owner:HTMLElement)=>{
  if(movingRef.current!==move||!visibleRef.current||!taskRowVisible(move.sourceRow)||!move.sourceRow.contains(owner)||!taskRowVisible(owner)||(move.owner&&move.owner!==owner))return false;
  if(!move.owner){move.owner=owner;window.clearTimeout(moveTimer.current);moveTimer.current=window.setTimeout(()=>finishMove(move),2000);}
  return true;
 };
 const endMove=(move:TaskMove,owner:HTMLElement)=>{if(move.owner===owner)finishMove(move);};
 useEffect(()=>{
  if(!pendingTask?.acked)return;
  const observed=projected.all.find(e=>taskKey(e)===pendingTask.key);
  if(!observed||Boolean(observed.completed)===pendingTask.before){
   if(!visibleRef.current||!taskRowVisible(pendingTask.sourceRow)){window.clearTimeout(ackTimer.current);setPendingTask(null);setSavingId(null);taskPending.current=false;}
   return;
  }
  window.clearTimeout(ackTimer.current);
  const move:TaskMove={key:pendingTask.key,event:observed,before:pendingTask.before,focus:pendingTask.focus,sourceRow:pendingTask.sourceRow};
  movingRef.current=move;setPendingTask(null);
  if(reduceMotion||!visibleRef.current||!taskRowVisible(move.sourceRow)){finishMove(move);return;}
  setMovingTask(move);moveTimer.current=window.setTimeout(()=>finishMove(move),5000);
 },[pendingTask,projected,reduceMotion,active,panelOpen]);
 useEffect(()=>{if(!movingTask)return;const observed=projected.all.find(e=>taskKey(e)===movingTask.key);if(reduceMotion||!active||!panelOpen||!taskRowVisible(movingTask.sourceRow)||!observed||Boolean(observed.completed)!==Boolean(movingTask.event.completed))finishMove(movingTask);},[movingTask,reduceMotion,active,panelOpen,projected]);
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
 const toggle=async(event:FamilyEvent,source:HTMLElement)=>{
  if(taskPending.current)return;
  cancelTaskFocus();taskPending.current=true;
  const key=taskKey(event),before=Boolean(event.completed),focus=Boolean((document.activeElement as HTMLElement|null)?.closest?.(`[data-task-key="${CSS.escape(key)}"]`));
  toast.dismiss('warm-plan-task-status');
  setSavingId(key);setPendingTask({key,original:event,before,acked:false,focus,sourceRow:source.closest<HTMLElement>('[data-task-key]')??undefined});
  const feedbackScope=currentWarmFeedbackScope();
  try{await onToggleTask(event);if(feedbackScope===currentWarmFeedbackScope())triggerWarmFeedback(before?"switch":"success");setPendingTask(prev=>prev?.key===key?{...prev,acked:true}:prev);
   ackTimer.current=window.setTimeout(()=>{setPendingTask(null);setSavingId(null);taskPending.current=false;toast.info('Изменение принято. Обновите календарь, если отметка ещё не появилась.',{id:'warm-plan-task-status'});},5000);
  }catch(error){setPendingTask(null);taskPending.current=false;setSavingId(null);toast.error(error instanceof Error&&/изменено на другом устройстве|недоступна/.test(error.message)?error.message:'Не удалось подтвердить отметку. Повторите попытку.',{id:'warm-plan-task-status'});}
 };
 const renderAgendaRow=(event:FamilyEvent)=>{
  const key=taskKey(event),completed=Boolean(event.completed),pulse=movingTask?.key===key;
  return <div key={key} data-task-key={key} data-task-completed={completed?'true':'false'} data-task-moving={pulse?'true':undefined} className="warm-agenda-row">
   {event.kind==='task'?<button type="button" data-task-toggle title="Отметить выполнение" disabled={savingId!==null}
      onClick={e=>void toggle(event,e.currentTarget)} aria-label={completed?'Вернуть задачу':'Отметить выполнение'} aria-pressed={completed} className="warm-task-toggle">
    <AgendaTaskMark checked={completed} move={pulse?movingTask:null} onStart={startMove} onFinish={endMove}/>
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
