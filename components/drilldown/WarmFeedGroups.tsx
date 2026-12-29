import React,{useEffect,useRef,useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../../hooks/useWarmFeedback';
import type {Transaction,Category,FamilyMember} from '../../types';
import {warmFeedDayLabel} from '../../utils/warmFeed';
import {formatSignedBudgetMoney} from '../../utils/budgetFinancialMath';
import DrillDownRow from './DrillDownRow';
import DrillDownEmpty from './DrillDownEmpty';
import type {WarmFeedActions} from './WarmFeedRow';
export type WarmGroup={dateKey:string;net:number;txs:Transaction[]};
interface Props{groups:WarmGroup[];categories:Category[];members:FamilyMember[];privacy:boolean;actions?:WarmFeedActions;onEdit:(t:Transaction)=>void;}
export function WarmFeedGroups({groups,categories,members,privacy,actions,onEdit}:Props){
 const reduced=Boolean(useReducedMotion()),[openId,setOpenId]=useState<string|null>(null),rootRef=useRef<HTMLDivElement>(null),lastIds=useRef<string[]>([]);
 const confirmedRef=useRef<readonly string[]>([]);confirmedRef.current=actions?.confirmedDeletes??[];
 const ids=groups.flatMap(g=>g.txs.map(t=>t.id));
 // Search/sort and scope transitions are immediate, not deletion animations.
 // Re-key the presence boundary for non-confirmed removals/additions, preventing
 // a rapidly restored filtered row from remaining in an exiting state.
 const presenceRef=useRef<{ids:string[];version:number}>({ids,version:0});
 const prior=presenceRef.current;const structuralChange=ids.some(id=>!prior.ids.includes(id))||prior.ids.some(id=>!ids.includes(id)&&!confirmedRef.current.includes(id));
 presenceRef.current={ids,version:prior.version+(structuralChange?1:0)};

 useEffect(()=>{if(openId&&!ids.includes(openId))setOpenId(null);const previous=lastIds.current;lastIds.current=ids;const missing=previous.find(id=>!ids.includes(id)&&actions?.confirmedDeletes.includes(id));if(!missing)return;const index=previous.indexOf(missing),next=ids[Math.min(index,ids.length-1)];const restore=()=>{const active=document.activeElement;if(active&&active!==document.body&&active.isConnected&&active.getClientRects().length&&!active.closest(`[data-warm-feed-row="${CSS.escape(missing)}"]`))return;const target=next?rootRef.current?.querySelector<HTMLButtonElement>(`[data-drilldown-row="${CSS.escape(next)}"]`):rootRef.current;target?.focus({preventScroll:true});};window.setTimeout(restore,reduced?0:340);},[ids.join(','),actions?.confirmedDeletes,openId]);
 return <div ref={rootRef} tabIndex={-1} data-warm-feed-groups className="warm-feed-groups" onPointerDown={event=>{if(openId&&!(event.target as HTMLElement).closest(`[data-warm-feed-row="${CSS.escape(openId)}"]`))setOpenId(null);}}>
  {!groups.length&&<DrillDownEmpty/>}
  <AnimatePresence key={(privacy?'private':'visible')+'-'+presenceRef.current.version} initial={false}>
   {groups.flatMap(group=>[
    <motion.div key={'header-'+group.dateKey} data-drilldown-day={group.dateKey} className="warm-feed-day" variants={{exit:()=>!reduced&&group.txs.some(t=>confirmedRef.current.includes(t.id))?{height:0,opacity:0,transition:{duration:.26,ease:[.32,.72,0,1]}}:{opacity:0,transition:{duration:0}}}} exit="exit"><h4>{warmFeedDayLabel(group.dateKey)}</h4><span>{privacy?'•••':`Итого: ${formatSignedBudgetMoney(group.net,false,true)}`}</span></motion.div>,
    ...group.txs.map(tx=><motion.div key={tx.id} className="warm-feed-row-slot" variants={{exit:()=>!reduced&&confirmedRef.current.includes(tx.id)?{height:0,opacity:0,transition:{duration:.26,ease:[.32,.72,0,1]}}:{opacity:0,transition:{duration:0}}}} exit="exit"><DrillDownRow tx={tx} category={categories.find(c=>c.id===tx.category)} member={members.find(m=>m.id===tx.memberId)} showMember={members.length>1} privacy={privacy} onEdit={onEdit} actions={actions} openId={openId} setOpenId={setOpenId}/></motion.div>)
   ])}
  </AnimatePresence>
 </div>;
}
