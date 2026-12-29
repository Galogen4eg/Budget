import React from 'react';
import {Zap} from 'lucide-react';
import type {ShoppingItem} from '../types';
import {TerraIconButton} from './TerraIconButton';

export function TerraShoppingCopy({item,memberName,onEdit}:{item:ShoppingItem;memberName?:string;onEdit:()=>void}){
 const descriptionId=React.useId();
 return <button type="button" onClick={event=>{event.stopPropagation();onEdit();}}
  aria-label={`Редактировать товар: ${item.title}`}
  aria-describedby={memberName?descriptionId:undefined}
  className="terra-shopping-copy min-h-[44px] min-w-[44px] rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
  <span data-shopping-title className="text-sm font-semibold text-[var(--terra-ink)] leading-snug">{item.title}</span>
  {(memberName||item.priority==='high')&&<span className="terra-shopping-meta">
   {memberName&&<span id={descriptionId} data-shopping-author className="text-xs text-[var(--terra-muted)]">{memberName}</span>}
   {item.priority==='high'&&<span className="terra-shopping-priority inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--terra-offline-soft)] text-[var(--terra-offline-text)] text-xs font-semibold"><Zap size={10} aria-hidden="true"/>Срочно</span>}
  </span>}
  {item.note&&<span data-shopping-note className="text-xs text-[var(--terra-muted)]">{item.note}</span>}
 </button>;
}

export function TerraShoppingQuantity({item,onAdjust}:{item:ShoppingItem;onAdjust:(delta:number)=>void}){
 return <div data-shopping-controls role="group" aria-label={`Количество: ${item.title}`} className="terra-shopping-stepper" onClick={event=>event.stopPropagation()}>
  <TerraIconButton label={`Уменьшить количество: ${item.title}`} onClick={()=>onAdjust(-1)}><span aria-hidden="true" className="text-lg font-semibold">−</span></TerraIconButton>
  <span className="terra-shopping-measure tabular-nums text-center">
   <span data-shopping-quantity className="text-sm font-semibold">{item.amount||'1'}</span>{' '}
   <span data-shopping-unit className="text-xs text-[var(--terra-muted)]">{item.unit||'шт'}</span>
  </span>
  <TerraIconButton label={`Увеличить количество: ${item.title}`} onClick={()=>onAdjust(1)}><span aria-hidden="true" className="text-lg font-semibold">+</span></TerraIconButton>
 </div>;
}

import {motion} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
export function WarmShoppingMark({checked,moving}:{checked:boolean;moving:boolean}){const reduced=useReducedMotion();return <motion.span className="warm-shopping-check" data-checked={checked} initial={false} animate={moving&&!reduced?{scale:[1,.86,1.08,1]}:{scale:1}} transition={{duration:moving&&!reduced ? .26 : 0}}>{checked&&<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path className="warm-shopping-check-path" d="M3 8l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1"/></svg>}</motion.span>;}
