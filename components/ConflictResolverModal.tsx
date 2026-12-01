import React from 'react';
import {createPortal} from 'react-dom';
import {X,AlertTriangle} from 'lucide-react';
import type {FamilyEvent,FamilyMember} from '../types';
import {eventOverlap,localCalendarClock} from '../utils/eventConflicts';
import {formatLocalCalendarDate,parseLocalCalendarDate,calendarEndTime} from '../utils/calendarDates';
import {useBodyScrollLock} from '../hooks/useBodyScrollLock';
import {useModalSurface} from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {ICON_ACTION,TOOLBAR_ACTION,TOOLBAR_ACTION_QUIET} from './filterUiTokens';

interface Props{
 isOpen:boolean;onClose:()=>void;
 conflictPair:{eventA:FamilyEvent;eventB:FamilyEvent}|null;
 members:FamilyMember[];
 onOpenEvent?:(event:FamilyEvent)=>void;
}
export const ConflictResolverModal:React.FC<Props>=({isOpen,onClose,conflictPair,members,onOpenEvent})=>{
 const enabled=isOpen&&Boolean(conflictPair);
 useBodyScrollLock(enabled);
 useModalBackHandler(enabled,onClose);
 const surface=useModalSurface(onClose,{enabled,initialSelector:'[aria-label="Закрыть пересечение"]'});
 if(!isOpen||!conflictPair)return null;
 const {eventA,eventB}=conflictPair;
 const overlap=eventOverlap(eventA,eventB);
 const dateLabel=(date:string)=>parseLocalCalendarDate(date).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
 const assigned=(event:FamilyEvent)=>event.memberIds?.length?event.memberIds.map(id=>members.find(m=>m.id===id)?.name||'Участник').join(', '):'Вся семья';
 return createPortal(<div className="fixed inset-0 z-[2000] bg-black/40 flex items-center justify-center p-3" onClick={onClose}>
  <section {...surface} role="dialog" aria-modal="true" aria-label="Пересечение событий" onClick={e=>e.stopPropagation()}
   className="w-full max-w-lg max-h-full min-h-0 flex flex-col rounded-2xl bg-[var(--terra-surface)] text-[var(--terra-ink)] border border-[var(--terra-border)] overflow-hidden">
   <header className="flex items-center justify-between gap-2 p-3 border-b border-[var(--terra-border)] shrink-0">
    <h2 className="text-base font-semibold flex items-center gap-2 min-w-0"><AlertTriangle size={18} className="shrink-0"/>Пересечение событий</h2>
    <button type="button" aria-label="Закрыть пересечение" onClick={onClose} className={ICON_ACTION+' '+TOOLBAR_ACTION_QUIET}><X size={18}/></button>
   </header>
   <div className="min-h-0 overflow-y-auto overscroll-y-contain p-3 space-y-3">
    {overlap&&<p className="text-sm text-[var(--terra-muted)]">Пересечение: {dateLabel(formatLocalCalendarDate(new Date(overlap.start)))} {localCalendarClock(overlap.start)} — {dateLabel(formatLocalCalendarDate(new Date(overlap.end)))} {localCalendarClock(overlap.end)} ({Math.round((overlap.end-overlap.start)/60000)} мин).</p>}
    {[eventA,eventB].map((event,index)=><div key={event.id+':'+index} className="border border-[var(--terra-border)] rounded-xl p-3 space-y-1">
     <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{event.title}</h3>
     <p className="text-xs text-[var(--terra-muted)]">{dateLabel(event.date)} · {event.time?event.time+' — '+calendarEndTime(event.time,event.duration??1):'Без времени'}</p>
     <p className="text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">{assigned(event)}</p>
     {onOpenEvent&&<button type="button" onClick={()=>{onClose();onOpenEvent(event);}} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_QUIET+' w-full'}>Изменить событие {index+1}</button>}
    </div>)}
    <p className="text-xs text-[var(--terra-muted)]">Выберите событие для изменения. В редакторе можно проверить свободное время и подтвердить сохранение.</p>
   </div>
   <footer className="p-3 border-t border-[var(--terra-border)] flex justify-end shrink-0"><button type="button" onClick={onClose} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_QUIET}>Оставить как есть</button></footer>
  </section>
 </div>,document.body);
};
