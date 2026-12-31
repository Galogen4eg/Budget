import React from 'react';
import {motion} from 'framer-motion';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import type {useModalSurface} from '../hooks/useDialogFocus';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';

type AuxiliaryProps={
 kind:string;label:string;role:'dialog'|'alertdialog';surface:ReturnType<typeof useModalSurface<HTMLDivElement>>;
 onBackdrop:()=>void;outerClass:string;backdropClass:string;panelClass:string;children:React.ReactNode;
};
// The caller owns focus, Escape/Back, dirty/busy guards and every action.
// This frame owns only visual retention/scrubbing, not their timing.
export function SolisAuxiliaryDialog(props:AuxiliaryProps){
 return <SolisModalVisit>{phase=><Contents {...props} {...phase}/>}</SolisModalVisit>;
}
function Contents({present,onMotionExit,kind,label,role,surface,onBackdrop,outerClass,backdropClass,panelClass,children}:AuxiliaryProps & ModalVisitPhase){
 const pose=useSolisModalMotion(present,onMotionExit,surface.ref);
 return <div data-solis-overlay-present={present} aria-hidden={!present||undefined} {...(!present?{inert:''}:{})} className={outerClass+(!present?' pointer-events-none':'')}>
  <motion.div aria-hidden="true" className={backdropClass} onClick={present?onBackdrop:undefined} initial={pose.reduced?false:{opacity:0}} animate={pose.scrim}/>
  <motion.div {...surface} data-solis-auxiliary-dialog={kind} role={present?role:undefined} aria-modal={present?'true':undefined} aria-label={present?label:undefined} initial={pose.reduced?false:pose.closedPose} animate={pose.panel} style={pose.closedHeight?{height:pose.closedHeight}:undefined} className={panelClass}>
   {present&&children}
  </motion.div>
 </div>;
}
