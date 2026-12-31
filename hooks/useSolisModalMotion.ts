import {useEffect,useLayoutEffect,useRef,type RefObject} from 'react';
import {useAnimationControls} from 'framer-motion';
import {useWarmReducedMotion} from './useWarmFeedback';

// CSS 'ease' is not Framer's easeOut. Reference: overlay 260ms ease,
// transform 360ms spring, independent opacity 220ms ease. The longest
// property, not the shorter fade, owns exit completion.
const ease:[number,number,number,number]=[.25,.1,.25,1];
const spring:[number,number,number,number]=[.22,1.32,.36,1];
export const solisDialogScrimTransition={duration:.26,ease};
export const solisDialogPanelTransition={duration:.36,ease:spring,opacity:{duration:.22,ease}};

/** Presentation-only, explicitly controlled owner. The caller owns logical
 * visibility and scrubs content immediately. No stale AnimatePresence removal. */
export function useSolisModalMotion(open:boolean,onExited?:()=>void,panelRef?:RefObject<HTMLElement>){
 const reduced=Boolean(useWarmReducedMotion());
 const scrim=useAnimationControls(),panel=useAnimationControls();
 const generation=useRef(0),exit=useRef(onExited),lastHeight=useRef<number>();exit.current=onExited;
 useLayoutEffect(()=>{const node=panelRef?.current;if(!open||!node)return;const sync=()=>{if(node.offsetHeight>0)lastHeight.current=node.offsetHeight;};sync();const observer=new ResizeObserver(sync);observer.observe(node);return()=>observer.disconnect();},[open,panelRef]);
 const openPose={opacity:1,scale:1,y:0},closedPose={opacity:0,scale:.94,y:14};
 useLayoutEffect(()=>{generation.current++;return()=>{generation.current++;};},[open,reduced]);
 useEffect(()=>{
  const token=generation.current;let active=true,done=false;
  const finish=()=>{if(!active||done||open||token!==generation.current)return;done=true;exit.current?.();};
  const fade={opacity:open?1:0},pose=open?openPose:closedPose;
  if(reduced){if(open){scrim.set(fade);panel.set(pose);}else finish();return()=>{active=false;};}
  const fallback=open?undefined:window.setTimeout(finish,2000);
  void Promise.all([scrim.start(fade,solisDialogScrimTransition),panel.start(pose,solisDialogPanelTransition)]).then(finish,()=>{});
  return()=>{active=false;if(fallback!==undefined)window.clearTimeout(fallback);};
 },[open,reduced,scrim,panel]);
 return {reduced,scrim,panel,closedPose,closedHeight:!open?lastHeight.current:undefined};
}
