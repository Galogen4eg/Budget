import React,{useLayoutEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {usePresence} from 'framer-motion';
import {useWarmReducedMotion} from '../hooks/useWarmFeedback';

const spring='cubic-bezier(.22,1.32,.36,1)';
const closed='translateY(14px) scale(.94)';
type Snapshot={left:number;top:number;width:number;height:number;radius:string;paint:string;shadow:string;border:string;transform:string;alpha:string;scrimAlpha:string};
type Render=(holder:React.RefObject<HTMLDivElement>)=>React.ReactElement;

/** Keep all financial controls within the original live component. Only empty
 * decorative surfaces and numeric geometry exist after logical dismissal;
 * a quick reopen mounts a new live preview, never the previous file's state. */
export function SolisImportReviewMotion({children}:{children:Render}){
 const [present,safe]=usePresence(),reduced=useWarmReducedMotion();
 const root=useRef<HTMLDivElement>(null),empty=useRef<HTMLDivElement>(null),last=useRef<Snapshot|null>(null);
 const active=useRef<Animation[]>([]),resume=useRef(false),done=useRef(safe);done.current=safe;
 useLayoutEffect(()=>{
  if(!present)return;
  const layer=root.current;
  const panel=layer?.querySelector<HTMLElement>('.terra-import-dialog');
  if(!layer||!panel)return;
  const capture=()=>{
   if(!layer.isConnected||!panel.isConnected)return;
   const box=layer.getBoundingClientRect(),s=getComputedStyle(panel);
   last.current={left:box.left+panel.offsetLeft,top:box.top+panel.offsetTop,width:panel.offsetWidth,height:panel.offsetHeight,radius:s.borderRadius,paint:s.backgroundColor,shadow:s.boxShadow,border:s.border,transform:s.transform,alpha:s.opacity,scrimAlpha:getComputedStyle(layer).opacity};
  };
  if(!reduced&&!document.hidden){
   active.current=[layer.animate([{opacity:0},{opacity:1}],{duration:260,easing:'ease'}),panel.animate([{transform:closed},{transform:'none'}],{duration:360,easing:spring}),panel.animate([{opacity:0},{opacity:1}],{duration:220,easing:'ease'})];
  }
  // A presence owner may detach the live subtree before this parent's
  // cleanup. Sample only the short entry, including its settled frame, so
  // a close (including a mid-entry close) starts at the displayed pose.
  let frame=0;const sample=()=>{capture();if(active.current.some(a=>a.playState==='running'||a.pending))frame=requestAnimationFrame(sample);};
  sample();const obs=new ResizeObserver(capture);obs.observe(panel);obs.observe(layer);
  const visibility=()=>{if(document.hidden)active.current.forEach(a=>a.cancel());};
  document.addEventListener('visibilitychange',visibility);
  return()=>{cancelAnimationFrame(frame);capture();obs.disconnect();document.removeEventListener('visibilitychange',visibility);active.current.forEach(a=>a.cancel());active.current=[];};
 // Consume the opening. Preference changes cancel existing motion, never replay.
 },[present]);
 useLayoutEffect(()=>{if(reduced)active.current.forEach(a=>a.cancel());},[reduced]);
 useLayoutEffect(()=>{
  if(present){resume.current=false;return;}
  const layer=empty.current,snap=last.current,surface=layer?.firstElementChild as HTMLElement|null;
  if(!snap||!surface||!layer||reduced||document.hidden){const task=window.setTimeout(()=>done.current?.(),0);return()=>window.clearTimeout(task);}
  let current=true;
  const end=()=>{if(current&&!resume.current){resume.current=true;done.current?.();}};
  Object.assign(surface.style,{left:snap.left+'px',top:snap.top+'px',width:snap.width+'px',height:snap.height+'px',borderRadius:snap.radius,background:snap.paint,boxShadow:snap.shadow,border:snap.border});
  const animations=[layer.animate([{opacity:snap.scrimAlpha},{opacity:0}],{duration:260,easing:'ease',fill:'forwards'}),surface.animate([{transform:snap.transform},{transform:closed}],{duration:360,easing:spring,fill:'forwards'}),surface.animate([{opacity:snap.alpha},{opacity:0}],{duration:220,easing:'ease',fill:'forwards'})];
  const visibility=()=>{if(document.hidden)end();};document.addEventListener('visibilitychange',visibility);
  void Promise.all(animations.map(a=>a.finished)).then(end,()=>{});
  return()=>{current=false;document.removeEventListener('visibilitychange',visibility);animations.forEach(a=>a.cancel());};
 },[present,reduced]);
 return present?children(root):reduced?null:createPortal(<div ref={empty} data-solis-portal="true" data-solis-import-ghost="" aria-hidden="true" className="fixed inset-0 z-50 pointer-events-none bg-black/45"><div className="fixed pointer-events-none"/></div>,document.body);
}
