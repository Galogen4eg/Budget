import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {motion,PresenceContext,useAnimationControls} from 'framer-motion';
import {useWarmReducedMotion} from '../hooks/useWarmFeedback';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import {useModalSurface} from '../hooks/useDialogFocus';
import {useMobileViewport} from '../hooks/useMobileViewport';

/** Visual-only modal owner. Callers keep the actual add/edit workflow and
 * the pending-write close guard. Scrub children before any closing animation. */
export default function SolisShoppingEditorFrame({children,label,mobile,open,onClose,allowBackdropClose=false}:{children:React.ReactNode;label:string;mobile:boolean;open:boolean;onClose:()=>void;allowBackdropClose?:boolean}){
 const present=open,reduced=Boolean(useWarmReducedMotion());
 // The logical state is decisive. Only a normal-motion visual shell may be
 // retained; reduced close unmounts immediately without AnimatePresence's
 // stale removal callback. A new open always overrides an old shell cleanup.
 const [retained,setRetained]=useState(open);
 const rendered=present||(!reduced&&retained);
 const scrim=useAnimationControls(),panel=useAnimationControls();
 const viewport=useMobileViewport();
 const generation=useRef(0);
 const openPose={opacity:1,scale:1,y:0};
 const closePose=mobile?{opacity:0,scale:1,y:20}:{opacity:0,scale:.94,y:14};
 useBodyScrollLock(present);
 const surface=useModalSurface(onClose,{enabled:present,initialSelector:'[data-solis-shopping-name]'});
 useLayoutEffect(()=>{
  generation.current++;
  if(present)setRetained(true);else if(reduced)setRetained(false);
  return()=>{generation.current++;};
 },[present,reduced,mobile]);
 useEffect(()=>{
  if(!rendered)return;
  const token=generation.current;let active=true,done=false;
  const complete=()=>{if(!active||done||present||token!==generation.current)return;done=true;setRetained(false);};
  const fade={opacity:present?1:0},pose=present?openPose:closePose;
  if(reduced){scrim.set(fade);panel.set(pose);return()=>{active=false;};}
  const fallback=present?undefined:window.setTimeout(complete,2000);
  void Promise.all([scrim.start(fade,{duration:.26,ease:'easeOut'}),panel.start(pose,{duration:.36,ease:[.22,1.32,.36,1]})]).then(complete,()=>{});
  return()=>{active=false;if(fallback!==undefined)window.clearTimeout(fallback);};
 },[present,reduced,mobile,rendered,scrim,panel]);
 if(!rendered)return null;
 return createPortal(<PresenceContext.Provider value={null}>
  <div data-solis-shopping-editor-overlay data-solis-portal="true" data-solis-overlay-present={present} data-solis-shopping-keyboard={viewport.keyboardOpen} style={viewport.height===null?undefined:{height:viewport.height,bottom:'auto'}} className={'solis-shopping-editor-overlay fixed inset-0 z-[2500] flex justify-center '+(mobile?'items-end sm:items-center p-0 sm:p-4':'items-center p-4')}>
   <motion.div aria-hidden="true" initial={reduced?false:{opacity:0}} animate={scrim} onClick={present&&allowBackdropClose?onClose:undefined} className="solis-overlay-scrim absolute inset-0"/>
   <motion.div {...surface} initial={reduced?false:closePose} animate={panel}
    role={present?'dialog':undefined} aria-modal={present?'true':undefined} aria-label={present?label:undefined} aria-hidden={!present||undefined}
    data-testid={present?'terra-shopping-editor':undefined} data-solis-shopping-editor-exit={!present?true:undefined}
    className={'solis-shopping-editor relative w-full min-h-0 overflow-hidden flex flex-col '+(mobile?'max-w-md rounded-t-2xl sm:rounded-2xl h-auto max-h-[90dvh] pt-[env(safe-area-inset-top,0px)] sm:pt-0':'max-w-xl rounded-2xl max-h-[calc(100dvh-2rem)]')}>
    {present&&children}
   </motion.div>
  </div>
 </PresenceContext.Provider>,document.body);
}
