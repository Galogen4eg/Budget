import React,{useLayoutEffect,useRef} from 'react';
import {motion,useIsPresent} from 'framer-motion';
import {useWarmReducedMotion} from '../hooks/useWarmFeedback';
/** Presentation-only presence owner. Logical menu actions and focus are owned
 * by the existing caller. Exiting shell has no stale buttons or data. */
export default function SolisPopoverFrame({id,label,className,children}:{id:string;label:string;className:string;children:React.ReactNode}){
 const present=useIsPresent(),reduced=Boolean(useWarmReducedMotion()),ref=useRef<HTMLDivElement>(null),height=useRef(0);
 useLayoutEffect(()=>{const node=ref.current;if(!present||!node)return;const sync=()=>{height.current=node.offsetHeight;};sync();const observer=new ResizeObserver(sync);observer.observe(node);return()=>observer.disconnect();},[present]);
 const pose={opacity:1,y:0,scale:1},off={opacity:0,y:-8,scale:.96};
 return <motion.div ref={ref} id={present?id:undefined} role={present?'group':undefined} aria-label={present?label:undefined} aria-hidden={!present||undefined} data-solis-popover={present?'open':'exit'} className={className}
  initial={reduced?false:off} animate={pose} exit={reduced?{opacity:0}:off}
  transition={reduced?{duration:0}:{duration:.30,ease:[.22,1.32,.36,1],opacity:{duration:.20,ease:[.25,.1,.25,1]}}}
  style={!present?{height:height.current,pointerEvents:'none',transformOrigin:'top right'}:{transformOrigin:'top right'}}>{present?children:null}</motion.div>;
}
