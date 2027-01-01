import {useWarmReducedMotion} from './useWarmFeedback';
import {triggerWarmFeedback} from '../utils/warmFeedback';
import {useEffect,useRef,useState} from 'react';
import type {ShoppingItem} from '../types';
import {setShoppingCompletion} from '../utils/db';
import {recordPurchaseEvent} from '../utils/frequentPurchases';
import {toast} from 'sonner';
import {removeExactShoppingTransition} from '../utils/shoppingTransitionGuard';
type Transition={source:ShoppingItem;target:boolean;phase:'pending'|'acked'|'moving';stamp?:number|null;focus:boolean;focusRoot?:HTMLElement;scope:string;sourceRow?:HTMLElement;visualOwner?:HTMLElement};
export type ShoppingMotionLifecycle={token:object;start:(owner:HTMLElement)=>boolean;finish:(owner:HTMLElement)=>void};
const visibleRow=(row?:HTMLElement|null):row is HTMLElement=>Boolean(row?.isConnected&&row.getClientRects().length&&!row.closest('[inert],[aria-hidden=true]'));
export function useWarmShoppingCompletion(items:ShoppingItem[],familyId:string|null|undefined,uid:string|undefined,beginMutation?:()=>()=>boolean){
 const reduced=useWarmReducedMotion();
 const scope=JSON.stringify([familyId,uid]),scopeRef=useRef(scope);scopeRef.current=scope;
 const transitions=useRef(new Map<string,Transition>()),timers=useRef(new Map<string,number>()),[revision,setRevision]=useState(0);
 const refresh=()=>setRevision(v=>v+1);
 const focusFrames=useRef(new Set<number>());
 const release=(id:string,expected?:Transition,restoreFocus=true)=>{
  const entry=removeExactShoppingTransition(transitions.current,id,expected);if(!entry)return;
  window.clearTimeout(timers.current.get(id));timers.current.delete(id);refresh();
  if(!restoreFocus||!entry?.focus||entry.scope!==scopeRef.current||!entry.focusRoot)return;
  const root=entry.focusRoot,started=performance.now(),rowSelector=`[data-shopping-id="${CSS.escape(id)}"]`;
  const visible=(el:HTMLElement)=>el.getClientRects().length>0&&!el.closest('[inert]')&&!el.matches(':disabled');
  const attempt=()=>{
   if(entry.scope!==scopeRef.current||!root.isConnected||!root.getClientRects().length)return;
   const active=document.activeElement;if(active&&active!==document.body&&!active.closest(rowSelector))return;
   const target=Array.from(root.querySelectorAll<HTMLElement>(rowSelector+' [data-warm-shopping-toggle]')).find(visible);
   if(target){target.focus({preventScroll:true});if(document.activeElement===target)return;}
   const elapsed=performance.now()-started;
   if(elapsed>120&&root.matches('[data-warm-quick-shopping=true]')){
    const fallback=Array.from(root.querySelectorAll<HTMLElement>('[data-warm-shopping-fallback]')).find(visible);
    if(fallback){fallback.focus({preventScroll:true});return;}
   }
   if(elapsed<1200){const frame=requestAnimationFrame(()=>{focusFrames.current.delete(frame);attempt();});focusFrames.current.add(frame);}
  };
  const frame=requestAnimationFrame(()=>{focusFrames.current.delete(frame);attempt();});focusFrames.current.add(frame);
 };
 useEffect(()=>{for(const t of timers.current.values())window.clearTimeout(t);timers.current.clear();transitions.current.clear();refresh();return()=>{for(const frame of focusFrames.current)cancelAnimationFrame(frame);focusFrames.current.clear();for(const t of timers.current.values())window.clearTimeout(t);timers.current.clear();transitions.current.clear();};},[scope]);
 useEffect(()=>{
  for(const [id,entry] of transitions.current){
   if(entry.scope!==scope){release(id);continue;}
   const observed=items.find(i=>i.id===id);
   if(entry.phase==='moving'&&(reduced||!observed||Boolean(observed.completed)!==entry.target||(observed.completedAt??null)!==entry.stamp)){release(id);continue;}
   if(entry.phase!=='acked')continue;
   if(!observed||Boolean(observed.completed)!==entry.target||(observed.completedAt??null)!==entry.stamp)continue;
   window.clearTimeout(timers.current.get(id));
   if(reduced||!visibleRow(entry.sourceRow)){release(id);continue;}
   const moving:Transition={...entry,phase:'moving'};transitions.current.set(id,moving);refresh();
   // Only a missing/unmounted visual owner may reach this watchdog. A rendered
   // mark replaces it at actual visible DOM registration. No regrouping
   // on a nominal duration counted before the row can render.
   timers.current.set(id,window.setTimeout(()=>release(id,moving),5000));
  }
 },[items,scope,reduced,revision]);
 const toggle=async (item:ShoppingItem)=>{
  if(transitions.current.has(item.id))return false;if(!familyId||!uid){toast.error('Семейный аккаунт недоступен');return false;}
  let current=()=>true;try{if(beginMutation)current=beginMutation();}catch(error){toast.error(error instanceof Error?error.message:'Список покупок не подтверждён');return false;}
  const actual=items.find(i=>i.id===item.id);if(!actual)return false;
  const target=!Boolean(actual.completed),id=actual.id,rowSelector=`[data-shopping-id="${CSS.escape(id)}"]`,activeRow=document.activeElement?.closest<HTMLElement>(rowSelector),focus=!!activeRow;
  const sourceRow=visibleRow(activeRow)?activeRow:Array.from(document.querySelectorAll<HTMLElement>(rowSelector)).find(visibleRow);
  const entry:Transition={source:actual,target,phase:'pending',focus,focusRoot:document.activeElement?.closest<HTMLElement>('[data-warm-shopping=true],[data-warm-quick-shopping=true]')??undefined,scope,sourceRow};
  toast.dismiss('shopping-status-'+id);transitions.current.set(id,entry);refresh();
  try{
   const plan=await setShoppingCompletion(familyId,uid,actual,target);
   if(!current()){release(id,entry,false);return false;}
   if(scopeRef.current!==scope||transitions.current.get(id)!==entry)return false;
   if(plan.changed){triggerWarmFeedback(target?"success":"switch");const committed=plan.item;recordPurchaseEvent(committed.title,target?'completed':'restored',{category:committed.category,amount:committed.amount,unit:committed.unit,price:committed.estimatedPrice});}
   transitions.current.set(id,{...entry,phase:'acked',stamp:plan.completedAt});refresh();
   timers.current.set(id,window.setTimeout(()=>{release(id);toast.info('Статус получен. Обновите список, если отметка ещё не появилась.',{id:'shopping-status-'+id});},5000));return true;
  }catch(error){if(!current()){release(id,entry,false);return false;}
   if(scopeRef.current!==scope||transitions.current.get(id)!==entry)return false;release(id);toast.error(error instanceof Error&&/изменился|недоступен/.test(error.message)?error.message:'Не удалось подтвердить статус покупки. Повторите попытку.',{id:'shopping-status-'+id});return false;}
 };
 const find=(id:string)=>{const entry=transitions.current.get(id);return entry?.scope===scope?entry:undefined;};
 const motionLifecycle=(id:string):ShoppingMotionLifecycle|undefined=>{
  const entry=find(id);if(entry?.phase!=='moving')return;
  const owns=(owner:HTMLElement)=>scopeRef.current===entry.scope&&transitions.current.get(id)===entry&&entry.visualOwner===owner;
  return {token:entry,start:owner=>{
   if(scopeRef.current!==entry.scope||transitions.current.get(id)!==entry||!visibleRow(entry.sourceRow)||!entry.sourceRow.contains(owner)||!visibleRow(owner)||(entry.visualOwner&&entry.visualOwner!==owner))return false;
   if(!entry.visualOwner){entry.visualOwner=owner;window.clearTimeout(timers.current.get(id));timers.current.set(id,window.setTimeout(()=>release(id,entry),2000));}
   return true;
  },finish:owner=>{if(owns(owner))release(id,entry);}};
 };
 return {toggle,disabled:(id:string)=>Boolean(find(id)),busy:[...transitions.current.values()].some(e=>e.scope===scope),
  motionLifecycle,moving:(id:string)=>find(id)?.phase==='moving',checked:(item:ShoppingItem)=>find(item.id)?.phase==='moving'?find(item.id)!.target:Boolean(item.completed),
  rows:(rows:ShoppingItem[])=>rows.map(item=>{const entry=find(item.id);return entry?{...item,completed:Boolean(entry.source.completed),completedAt:entry.source.completedAt}:item;})};
}
export type WarmShoppingCompletion=ReturnType<typeof useWarmShoppingCompletion>;
