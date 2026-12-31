import {FILTER_CHIP,FILTER_CHIP_ACTIVE,FILTER_CHIP_IDLE} from './filterUiTokens';
import { TerraEmptyState } from './TerraEmptyState';
import {TerraDialogHeader,TerraDialogBody} from './TerraDialogParts';
import {TerraCloseButton} from './TerraIconButton';
import React, { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {motion,useIsPresent} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import useModalBackHandler from '../hooks/useModalBackHandler';
import { X } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { notificationView, markNotificationsRead, type NotificationFilter } from '../utils/notificationView';

interface NotificationsModalProps { readonly onClose: () => void; readonly pendingReviewCount?: number; readonly onOpenReview?: () => void; readonly reviewAvailable?: boolean; readonly onOpenEvent?: (id:string,date:string)=>void; }
const control = 'min-h-[44px] min-w-[44px] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] transition-colors motion-reduce:transition-none';
export const NotificationsModal: React.FC<NotificationsModalProps> = ({ onClose, pendingReviewCount = 0, onOpenReview, reviewAvailable = true, onOpenEvent }) => {
 const { notifications, setNotifications, dismissNotification } = useData();
 const [filter,setFilter] = useState<NotificationFilter>('all');
 const {items,unread} = notificationView(notifications,filter);
 const hasReview = pendingReviewCount > 0;
 const visibleCount = items.length + (hasReview ? 1 : 0);
 const headingId = useId();
 const closeRef = useRef<HTMLButtonElement>(null);
 const present=useIsPresent();
 useBodyScrollLock(present);
 useModalBackHandler(present,onClose);
 const reduced=Boolean(useReducedMotion());
 const dialogRef=useRef<HTMLDivElement>(null);
 const measuredHeight=useRef(110);
 React.useLayoutEffect(()=>{const node=dialogRef.current;if(!present||!node)return;const sync=()=>{measuredHeight.current=node.offsetHeight;};const observer=new ResizeObserver(sync);observer.observe(node);sync();return()=>observer.disconnect();},[present]);
 const onDialogKeyDown=useDialogFocus(dialogRef,closeRef,onClose,{enabled:present});
 return createPortal(
  <div data-solis-portal="true" data-solis-overlay-present={present} className="solis-notification-overlay fixed inset-0 z-[2000]">
   <motion.div initial={reduced?false:{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:reduced?0:.26,ease:[.25,.1,.25,1]}} onClick={present?onClose:undefined} aria-hidden="true" className="absolute inset-0 solis-overlay-scrim"/>
   <motion.div ref={dialogRef} tabIndex={-1} data-terra-dialog role={present?"dialog":undefined} aria-modal={present?"true":undefined} aria-hidden={!present||undefined} aria-labelledby={present?headingId:undefined}
    onKeyDown={onDialogKeyDown}
    data-terra-settle-panel data-testid={present?"terra-notifications-dialog":undefined} data-solis-overlay-exit={!present?"notifications":undefined}
    initial={reduced?false:{opacity:0,y:-8,scale:.96}} animate={{opacity:1,y:0,scale:1}} exit={reduced?{opacity:0}:{opacity:0,y:-8,scale:.96}} transition={reduced?{duration:0}:{duration:.30,ease:[.22,1.32,.36,1],opacity:{duration:.20,ease:[.25,.1,.25,1]}}}
    style={!present?{height:measuredHeight.current}:undefined} className="solis-notification-panel bg-[var(--terra-surface)] text-[var(--terra-ink)] flex flex-col overflow-hidden">
    {present&&<><TerraDialogHeader className="flex-wrap">
     <div className="flex items-center gap-2 min-w-0">
      <TerraCloseButton ref={closeRef} label="Закрыть" onClick={onClose}/>
      <h2 id={headingId} className="text-lg font-semibold">Уведомления</h2>
     </div>
     <button type="button" onClick={()=>setNotifications(markNotificationsRead)} disabled={unread===0} className={control+' px-3 text-sm font-semibold hover:bg-[var(--terra-soft)] disabled:opacity-50'}>Прочитать все</button>
    </TerraDialogHeader>
    <div role="group" aria-label="Фильтр уведомлений" className="flex gap-2 px-4 py-2 shrink-0">
     {([{id:'all',label:'Все',count:notifications.length+(hasReview?1:0)},{id:'unread',label:'Новые',count:unread+(hasReview?1:0)}] as const).map(option=>
      <button key={option.id} type="button" aria-pressed={filter===option.id} onClick={()=>setFilter(option.id)} className={FILTER_CHIP+' terra-press '+(filter===option.id?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>{option.label} <span className="tabular-nums">{option.count}</span></button>
     )}
    </div>
    <TerraDialogBody padding="list" className="divide-y divide-[var(--terra-border)]">
     {visibleCount===0 ? <TerraEmptyState align="center" message={filter==='unread'?'Нет новых уведомлений':'Нет уведомлений'}/> :
      <>{hasReview && <article data-testid="pending-review-notification" className="py-3 flex gap-2 items-start"><div className="flex-1 min-w-0"><h3 className="text-sm font-semibold">Операции требуют разбора</h3><p className="text-sm mt-1">На разбор: {pendingReviewCount}</p><button type="button" data-testid="notification-open-review" disabled={!reviewAvailable || !onOpenReview} onClick={onOpenReview} className={control+' mt-2 px-3 text-sm font-semibold bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)] disabled:opacity-50'}>Перейти к разбору</button></div></article>}{items.map(item=><article key={item.id} className="py-3 flex gap-2 items-start">
       <div className="flex-1 min-w-0 break-words">
        <h3 className="text-sm font-semibold">{item.title}</h3>
        {!item.isRead&&<span className="text-xs text-[var(--terra-ink)]">Новое</span>}
        <p className="text-sm mt-1 leading-relaxed">{item.message}</p>
        {item.target?.kind==='plan-event' && onOpenEvent && <button type="button" className={control+' mt-2 px-3 text-sm font-semibold bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]'} onClick={()=>onOpenEvent(item.target!.eventId,item.target!.date)}>Открыть событие</button>}
        {Number.isFinite(Date.parse(item.date))&&<time dateTime={item.date} className="text-xs text-[var(--terra-muted)]">{new Date(item.date).toLocaleString('ru-RU')}</time>}
       </div>
       <button type="button" onClick={()=>dismissNotification(item.id)} aria-label={'Скрыть уведомление: '+item.title} className={control+' flex items-center justify-center hover:bg-[var(--terra-surface)]'}><X size={18} aria-hidden="true"/></button>
      </article>)}</>
     }
    </TerraDialogBody></>}
   </motion.div>
  </div>,document.body
 );
};
export default NotificationsModal;
