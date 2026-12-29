import React,{useEffect,useRef,useState} from 'react';
import {motion, useMotionValue, animate} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../../hooks/useWarmFeedback';
import {Copy,Trash2} from 'lucide-react';
import {warmFeedGesture,FEED_REVEAL_PX,type FeedSide} from '../../utils/warmFeed';
import {triggerHaptic} from '../../utils/haptics';
import type {Transaction} from '../../types';
export type WarmFeedActions={canRepeat:(row:Transaction)=>boolean;canDelete:(row:Transaction)=>boolean;onRepeat:(row:Transaction)=>void;onDelete:(row:Transaction)=>void;confirmedDeletes:readonly string[]};
type Props={row:Transaction;title:string;actions:WarmFeedActions;openId:string|null;setOpenId:(id:string|null)=>void;children:React.ReactNode;privacy:boolean};
export function WarmFeedRow({row,title,actions,openId,setOpenId,children,privacy}:Props){
 const reduced=Boolean(useReducedMotion()),x=useMotionValue(0),[side,setSide]=useState<FeedSide|null>(null),[threshold,setThreshold]=useState<FeedSide|null>(null);
 const drag=useRef<{id:number;startX:number;startY:number;axis:'pending'|'horizontal'|'vertical';crossed:FeedSide|null}|null>(null),suppress=useRef(false),suppressTimer=useRef<number>(),animation=useRef<ReturnType<typeof animate>|null>(null);
 const canRepeat=!privacy&&actions.canRepeat(row),canDelete=!privacy&&actions.canDelete(row);
 const settle=(value:number)=>{animation.current?.stop();if(reduced)x.set(value);else animation.current=animate(x,value,{type:'spring',stiffness:460,damping:34,mass:.8});};
 const close=()=>{setSide(null);setThreshold(null);settle(0);if(openId===row.id)setOpenId(null);};
 useEffect(()=>{if(openId!==row.id||privacy){setSide(null);setThreshold(null);settle(0);}},[openId,privacy,reduced]);
 useEffect(()=>()=>{animation.current?.stop();window.clearTimeout(suppressTimer.current);},[]);
 const invoke=(action:FeedSide)=>{if(action==='repeat'?!canRepeat:!canDelete)return;close();if(action==='repeat')actions.onRepeat(row);else actions.onDelete(row);};
 const suppressClick=()=>{suppress.current=true;window.clearTimeout(suppressTimer.current);suppressTimer.current=window.setTimeout(()=>{suppress.current=false;},400);};
 return <div data-warm-feed-row={row.id} data-feed-side={side??'closed'} data-feed-threshold={threshold??''} className="warm-feed-row" onKeyDown={event=>{if(event.key==='Escape'&&side){event.stopPropagation();close();}}}>
  <div className="warm-feed-actions" aria-label="Действия с операцией">
   {canRepeat&&<button type="button" data-feed-action="repeat" aria-label={'Повторить операцию: '+title} title="Повторить" onClick={()=>invoke('repeat')}><motion.i className="warm-feed-action-icon" animate={!reduced&&threshold==='repeat'?{scale:[.85,1.18,1]}:{scale:1}} transition={{duration:.26}}><Copy size={17} aria-hidden="true"/></motion.i><span>Повторить</span></button>}
   {canDelete&&<button type="button" data-feed-action="delete" aria-label={'Удалить операцию: '+title} title="Удалить" onClick={()=>invoke('delete')}><motion.i className="warm-feed-action-icon" animate={!reduced&&threshold==='delete'?{scale:[.85,1.18,1]}:{scale:1}} transition={{duration:.26}}><Trash2 size={17} aria-hidden="true"/></motion.i><span>Удалить</span></button>}
  </div>
  <motion.div className="warm-feed-row-content" style={{x}} onClickCapture={event=>{if(suppress.current||side){event.preventDefault();event.stopPropagation();if(side)close();suppress.current=false;}}}
   onPointerDown={event=>{if(event.pointerType==='mouse'||!canDelete&&!canRepeat||!event.isPrimary)return;if(side){close();suppressClick();return;}setOpenId(row.id);animation.current?.stop();drag.current={id:event.pointerId,startX:event.clientX,startY:event.clientY,axis:'pending',crossed:null};}}
   onPointerMove={event=>{const d=drag.current;if(!d||event.pointerId!==d.id)return;const result=warmFeedGesture(event.clientX-d.startX,event.clientY-d.startY,d.axis,canRepeat,canDelete);d.axis=result.axis;if(d.axis!=='horizontal')return;if(!event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.setPointerCapture(event.pointerId);if(event.cancelable)event.preventDefault();if(!reduced)x.set(result.x);if(result.side!==d.crossed){d.crossed=result.side;setThreshold(result.side);if(result.side)triggerHaptic('light');}}}
   onPointerUp={event=>{const d=drag.current;if(!d||event.pointerId!==d.id)return;drag.current=null;if(d.axis!=='horizontal'){if(openId===row.id)setOpenId(null);return;}suppressClick();if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);const result=warmFeedGesture(event.clientX-d.startX,event.clientY-d.startY,d.axis,canRepeat,canDelete);setThreshold(null);if(result.side){setSide(result.side);setOpenId(row.id);settle(result.side==='repeat'?FEED_REVEAL_PX:-FEED_REVEAL_PX);}else close();}}
   onPointerCancel={()=>{drag.current=null;close();}}>{children}</motion.div>
 </div>;
}
