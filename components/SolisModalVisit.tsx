import {Fragment,useState,type ReactNode} from 'react';
import {usePresence,PresenceContext} from 'framer-motion';

/** Retain a blank visual exit, never the previous visit's editable state.
 * AnimatePresence reuses identical keys on a quick close → open. Remount the
 * form on that edge so cancel cannot resurrect a stale draft or busy action.
 * The derived render-time update is scoped to this wrapper; no frame delay,
 * external effect or action on the underlying data.
 */
export type ModalVisitPhase={present:boolean;onMotionExit?:()=>void};
export function SolisModalVisit({children}:{children:(phase:ModalVisitPhase)=>ReactNode}){
 // Only this stable owner registers for removal. A keyed editable subtree
 // must not register itself: interrupted visits would leave obsolete IDs.
 const [open,remove]=usePresence();
 const [visit,setVisit]=useState({open,key:0});
 if(visit.open!==open)setVisit({open,key:visit.key+(open?1:0)});
 return <PresenceContext.Provider value={null}><Fragment key={visit.key}>{children({present:open,onMotionExit:remove??undefined})}</Fragment></PresenceContext.Provider>;
}
