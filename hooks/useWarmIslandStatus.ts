import {triggerWarmFeedback,type WarmSound} from '../utils/warmFeedback';
import {useEffect,useRef,useState} from 'react';
import {WARM_STATUS_MS,WARM_UNDO_MAX_MS,warmUndoActive,type WarmUndoToken} from '../utils/warmIslandUndo';
export type WarmStatusKind='pending'|'success'|'error'|'cancel';
export type WarmStatus={id:number;scope:string;kind:WarmStatusKind;text:string;undo?:WarmUndoToken;remaining:number;createdAt:number;paused:boolean;revision:number};
/** Timer changes React state only on start/pause/resume/expiry. The progress line is CSS. */
export function useWarmIslandStatus(scope:string){
 const [status,setStatus]=useState<WarmStatus|null>(null);
 const count=useRef(0),last=useRef(0),scopeRef=useRef(scope),current=useRef<WarmStatus|null>(null),timer=useRef<number|undefined>(),hoverFocus=useRef(false);scopeRef.current=scope;
 const commit=(next:WarmStatus|null)=>{current.current=next;setStatus(next);};
 const stop=()=>{if(timer.current!==undefined)window.clearTimeout(timer.current);timer.current=undefined;};
 const clear=()=>{stop();commit(null);};
 const remaining=()=>{const item=current.current;return !item?0:Math.max(0,item.remaining-(item.paused||item.kind==='pending'?0:Math.max(0,performance.now()-last.current)));};
 const schedule=()=>{stop();const item=current.current;if(!item||item.kind==='pending')return;const wall=Math.max(0,WARM_UNDO_MAX_MS-(Date.now()-item.createdAt));timer.current=window.setTimeout(clear,Math.min(wall,item.paused?wall:remaining()));};
 const publish=(kind:WarmStatusKind,text:string,undo?:WarmUndoToken,previousRemaining=WARM_STATUS_MS,feedback?:WarmSound)=>{if(kind==="success")triggerWarmFeedback(feedback??"success");stop();const createdAt=undo?.createdAt??Date.now();last.current=performance.now();hoverFocus.current=false;const paused=document.visibilityState!=='visible';commit({id:++count.current,scope:scopeRef.current,kind,text,undo,remaining:Math.max(0,Math.min(previousRemaining,WARM_STATUS_MS)),createdAt,paused,revision:0});schedule();};
 const sync=()=>{const item=current.current;if(!item||item.kind==='pending')return;const next=hoverFocus.current||document.visibilityState!=='visible';if(next===item.paused)return;const left=remaining();if(left<=0){clear();return;}last.current=performance.now();commit({...item,remaining:left,paused:next,revision:item.revision+1});schedule();};
 const setPaused=(pause:boolean)=>{hoverFocus.current=pause;sync();};
 useEffect(()=>{if(current.current&&current.current.scope!==scope)clear();},[scope]);
 useEffect(()=>{document.addEventListener('visibilitychange',sync);return()=>{document.removeEventListener('visibilitychange',sync);stop();};},[]);
 const getUndo=()=>{const item=current.current,left=remaining();if(!item?.undo||item.kind==='pending'||!warmUndoActive(item.undo,scopeRef.current,Date.now(),left))return null;return {token:item.undo,remaining:left};};
 return {status:status?.scope===scope?status:null,publish,clear,setPaused,getUndo};
}
