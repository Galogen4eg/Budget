import {motion,AnimatePresence} from 'framer-motion';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertTriangle,ArrowRight,CalendarDays,Clock,X} from 'lucide-react';
import type {FamilyEvent,FamilyMember} from '../types';
import {warmConflictProposals} from '../utils/warmPlanSnapshot';
import {formatLocalCalendarDate} from '../utils/calendarDates';
import {useModalSurface} from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
interface Props{
 isOpen:boolean;onClose:()=>void;conflictPair:{eventA:FamilyEvent;eventB:FamilyEvent}|null;members:FamilyMember[];
 onUpdateEvent?:(event:FamilyEvent)=>Promise<void>;onOpenEvent?:(event:FamilyEvent)=>void;
}
const time=(d:Date)=>d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const day=(d:Date)=>d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
const interval=(a:Date,b:Date)=>formatLocalCalendarDate(a)===formatLocalCalendarDate(b)?day(a)+' · '+time(a)+'–'+time(b):day(a)+' '+time(a)+' — '+day(b)+' '+time(b);
export function ConflictResolverModal(props:Props){
 return <AnimatePresence>{props.isOpen&&props.conflictPair&&<ConflictVisit key={props.conflictPair.eventA.id+':'+props.conflictPair.eventB.id} {...props}/>}</AnimatePresence>;
}
function ConflictVisit(props:Props){
 return <SolisModalVisit>{phase=><ConflictContent {...props} {...phase}/>}</SolisModalVisit>;
}
function ConflictContent({present,onMotionExit,isOpen,onClose,conflictPair,members,onUpdateEvent,onOpenEvent}:Props & ModalVisitPhase){
 const [option,setOption]=useState<'shift'|'shorten'|'keep'>('shift'),[busy,setBusy]=useState(false),[error,setError]=useState(''),pending=useRef(false);
 const close=()=>{if(!pending.current)onClose();};
 const surface=useModalSurface(close,{enabled:present&&isOpen&&Boolean(conflictPair),initialSelector:'[aria-label="Закрыть конфликт"]'});
 useModalBackHandler(present&&isOpen&&Boolean(conflictPair),close);
 const pose=useSolisModalMotion(present,onMotionExit,surface.ref);
 useEffect(()=>{if(isOpen){setOption('shift');setError('');}},[isOpen,conflictPair?.eventA.id,conflictPair?.eventB.id]);
 if(!isOpen||!conflictPair)return null;
 const {eventA,eventB}=conflictPair,proposal=warmConflictProposals(eventA,eventB);
 const names=(event:FamilyEvent)=>event.memberIds?.length?event.memberIds.map(id=>members.find(m=>m.id===id)?.name??'Участник без профиля').join(', '):'Вся семья';
 const affected=members.filter(m=>(!eventA.memberIds?.length||eventA.memberIds.includes(m.id))&&(!eventB.memberIds?.length||eventB.memberIds.includes(m.id))).map(m=>m.name).join(', ');
 const apply=async()=>{
  if(pending.current)return;
  if(option==='keep'){onClose();return;}
  const next=option==='shift'?proposal?.shift:proposal?.shorten;
  if(!next||!onUpdateEvent){setError('Этот вариант недоступен. Настройте событие вручную.');return;}
  pending.current=true;setBusy(true);setError('');
  try{await onUpdateEvent(next);onClose();}catch(e){setError(e instanceof Error&&/изменено на другом устройстве|недоступна|изменилось/.test(e.message)?e.message:'Не удалось сохранить изменение. Проверьте подключение и повторите попытку.');}
  finally{pending.current=false;setBusy(false);}
 };
 return createPortal(<div data-solis-portal="true" data-solis-overlay-present={present} aria-hidden={!present||undefined} {...(!present?{inert:''}:{})} className={'warm-conflict-overlay'+(!present?' pointer-events-none':'')}>
  <motion.div aria-hidden="true" className="solis-conflict-scrim" initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={present?close:undefined}/>
  <motion.section {...surface} role={present?'dialog':undefined} aria-modal={present?'true':undefined} aria-label={present?'Конфликт расписания':undefined} aria-busy={present?busy:undefined} data-warm-plan-editor="true" data-testid={present?"warm-conflict-dialog":undefined} data-solis-modal-surface="conflict" className="warm-conflict-dialog relative" initial={pose.reduced?false:pose.closedPose} animate={pose.panel} style={pose.closedHeight?{height:pose.closedHeight}:undefined} onClick={e=>e.stopPropagation()}>
   {present&&<>   <header className="warm-conflict-header">
    <span className="warm-conflict-alert"><AlertTriangle size={20}/></span><div><h2>События пересекаются</h2><p>{proposal?interval(proposal.overlapStart,proposal.overlapEnd)+' · '+proposal.overlapMinutes+' мин':'Интервал изменился; обновите календарь'}</p></div>
    <button type="button" aria-label="Закрыть конфликт" disabled={busy} onClick={close}><X size={20}/></button>
   </header>
   <div className="warm-conflict-body">
    {affected&&<p className="warm-conflict-participants">Общие участники: <strong>{affected}</strong></p>}
    <div className="warm-conflict-events">
     {[eventA,eventB].map((event,i)=><article key={event.id}><CalendarDays size={17} aria-hidden="true"/><div><h3>{event.title}</h3>{proposal&&<p>{i===0?interval(proposal.startA,proposal.endA):interval(proposal.startB,proposal.endB)}</p>}<p>{names(event)}</p></div></article>)}
    </div>
    <h3 className="warm-conflict-section-title">Как поступить с «{eventA.title}»?</h3>
    <fieldset disabled={busy} className="warm-conflict-options">
     <label data-selected={option==='shift'}><input type="radio" name="warm-conflict-option" checked={option==='shift'} disabled={!proposal||!onUpdateEvent} onChange={()=>setOption('shift')}/><span><strong>Перенести событие</strong><small>{proposal?interval(proposal.shiftStart,proposal.shiftEnd):'Недоступно'}</small></span><ArrowRight size={17}/></label>
     <label data-selected={option==='shorten'}><input type="radio" name="warm-conflict-option" checked={option==='shorten'} disabled={!proposal?.shorten||!onUpdateEvent} onChange={()=>setOption('shorten')}/><span><strong>Оставить только непересекающуюся часть</strong><small>{proposal?.shorten?day(proposal.endB)+' '+proposal.shorten.time+' · '+proposal.shortenMinutes+' мин':'После пересечения остаётся меньше 30 минут'}</small></span><Clock size={17}/></label>
     <label data-selected={option==='keep'}><input type="radio" name="warm-conflict-option" checked={option==='keep'} onChange={()=>setOption('keep')}/><span><strong>Оставить как есть</strong><small>Ничего не изменится</small></span></label>
    </fieldset>
    <p className="warm-conflict-note">Предложения рассчитаны для этой пары. Другие события могут остаться пересекающимися.</p>
   </div>
   <footer className="warm-conflict-footer">{error&&<p role="alert" className="warm-conflict-error">{error}</p>}<button type="button" disabled={busy} onClick={close}>Отмена</button>{onOpenEvent&&<button type="button" disabled={busy} onClick={()=>{onClose();onOpenEvent(eventA);}}>Вручную настроить</button>}<button type="button" className="warm-conflict-apply" disabled={busy||option!=='keep'&&(!onUpdateEvent||!proposal||option==='shorten'&&!proposal.shorten)} onClick={()=>void apply()}>{busy?'Сохраняем…':option==='keep'?'Оставить как есть':'Применить'}</button></footer>
   </>}</motion.section>
 </div>,document.body);
}
