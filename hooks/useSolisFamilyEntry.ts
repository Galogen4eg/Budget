import {useLayoutEffect,useRef,useState} from 'react';
import {useWarmReducedMotion} from './useWarmFeedback';

const motionBlocked=()=>typeof document!=='undefined'&&(document.hidden||document.documentElement.dataset.warmReducedMotion==='true'||window.matchMedia('(prefers-reduced-motion: reduce)').matches);
type Entry={key:string;section:boolean;stagger:boolean};

/** Each committed Family subroute owns one optional section reveal and the
 * space page owns its three actual stagger rows. Readiness is never a key.
 * Cancelled navigation, hidden views and live reduced motion cannot replay it. */
export function useSolisFamilyEntry(key:string,active:boolean,section:boolean,stagger:boolean){
 const reduced=useWarmReducedMotion();
 const root=useRef<HTMLDivElement>(null),entryKey=useRef(key),latest=useRef({key,active});latest.current={key,active};
 const initial=()=>({key,section:active&&!reduced&&!motionBlocked()&&section,stagger:active&&!reduced&&!motionBlocked()&&stagger});
 const [entry,setEntry]=useState<Entry>(initial);
 const began=useRef({key,section:false,stagger:false});
 const stop=()=>setEntry(current=>current.section||current.stagger?{...current,section:false,stagger:false}:current);
 useLayoutEffect(()=>{
  if(entryKey.current!==key){entryKey.current=key;began.current={key,section:false,stagger:false};setEntry(initial());}
  else if(!active||reduced||motionBlocked())stop();
 },[key,active,reduced,section,stagger]);
 useLayoutEffect(()=>{
  const node=root.current;if(!node)return;
  const relevant=(event:AnimationEvent)=>event.animationName==='solis-sub-in'&&event.target===node?'section':event.animationName==='solis-family-stagger-in'&&event.target instanceof HTMLElement&&event.target.hasAttribute('data-family-last-stagger')?'stagger':null;
  const start=(event:AnimationEvent)=>{const kind=relevant(event);if(kind&&began.current.key===latest.current.key)began.current[kind]=true;};
  const end=(event:AnimationEvent)=>{const kind=relevant(event);if(!kind||began.current.key!==latest.current.key||!began.current[kind])return;const key=latest.current.key;setEntry(value=>value.key===key&&value[kind]?{...value,[kind]:false}:value);};
  const cancel=()=>{if(!latest.current.active||motionBlocked())stop();};
  const visibility=()=>{if(document.hidden)stop();};
  node.addEventListener('animationstart',start);node.addEventListener('animationend',end);node.addEventListener('animationcancel',cancel);document.addEventListener('visibilitychange',visibility);
  return()=>{node.removeEventListener('animationstart',start);node.removeEventListener('animationend',end);node.removeEventListener('animationcancel',cancel);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 const allowed=entry.key===key&&active&&!reduced&&!motionBlocked();
 return {ref:root,sectionEnter:allowed&&entry.section,staggerEnter:allowed&&entry.stagger};
}

/** The canonical Family panel is persistent, unlike the space children. Its
 * actual .46s hub entrance belongs to a single committed actor/route entry,
 * not to a later change of the application's motion preference. */
export function useSolisFamilyParentEntry(key:string,active:boolean,requested:boolean){
 const reduced=useWarmReducedMotion();
 const ref=useRef<HTMLDivElement>(null),entryKey=useRef(key),latest=useRef({key,active});latest.current={key,active};
 const [entry,setEntry]=useState(()=>({key,enter:active&&requested&&!reduced&&!motionBlocked()}));
 const began=useRef<string|null>(null);
 const stop=()=>setEntry(current=>current.enter?{...current,enter:false}:current);
 useLayoutEffect(()=>{
  if(entryKey.current!==key){entryKey.current=key;began.current=null;setEntry({key,enter:active&&requested&&!reduced&&!motionBlocked()});}
  else if(!active||!requested||reduced||motionBlocked())stop();
 },[key,active,requested,reduced]);
 useLayoutEffect(()=>{
  const node=ref.current;if(!node)return;
  const relevant=(event:AnimationEvent)=>event.target===node&&event.animationName==='solis-view-in';
  const start=(event:AnimationEvent)=>{if(relevant(event)&&latest.current.active&&node.dataset.familyParentEnter==='true')began.current=latest.current.key;};
  const end=(event:AnimationEvent)=>{
   if(!relevant(event)||began.current!==latest.current.key)return;
   if(node.getAnimations().some(animation=>animation instanceof CSSAnimation&&animation.animationName==='solis-view-in'&&animation.playState==='running'))return;
   const finished=latest.current.key;setEntry(current=>current.key===finished&&current.enter?{...current,enter:false}:current);
  };
  const cancel=(event:AnimationEvent)=>{if(relevant(event)&&(!latest.current.active||motionBlocked()))stop();};
  const visibility=()=>{if(document.hidden)stop();};
  node.addEventListener('animationstart',start);node.addEventListener('animationend',end);node.addEventListener('animationcancel',cancel);document.addEventListener('visibilitychange',visibility);
  return()=>{node.removeEventListener('animationstart',start);node.removeEventListener('animationend',end);node.removeEventListener('animationcancel',cancel);document.removeEventListener('visibilitychange',visibility);};
 },[key,active]);
 return {ref,parentEnter:entry.key===key&&entry.enter&&active&&requested&&!reduced&&!motionBlocked()};
}

type RouteMotionKind='parent'|'section'|'stagger';
type RouteMotionState={key:string;parent:boolean;section:boolean;stagger:boolean};
const routeAnimation:Record<RouteMotionKind,string>={parent:'solis-view-in',section:'solis-sub-in',stagger:'solis-card-in'};

/** The other canonical panels use the same committed-entry ownership as
 * Family. Parent, subsection and already-existing stagger phases complete
 * independently; the .46 parent cannot truncate the .52 delayed cards.
 * Preference/visibility/cancellation consumes an entry, never replays it. */
export function useSolisRouteEntry(key:string,active:boolean,parent:boolean,section:boolean,stagger:boolean){
 const reduced=useWarmReducedMotion();
 const ref=useRef<HTMLDivElement>(null),entryKey=useRef(key),latest=useRef({key,active});latest.current={key,active};
 const initial=():RouteMotionState=>{const allowed=active&&!reduced&&!motionBlocked();return {key,parent:allowed&&parent,section:allowed&&section,stagger:allowed&&stagger};};
 const [entry,setEntry]=useState<RouteMotionState>(initial),began=useRef<{key:string;parent:boolean;section:boolean;stagger:boolean}>({key,parent:false,section:false,stagger:false});
 const stop=()=>setEntry(current=>current.parent||current.section||current.stagger?{...current,parent:false,section:false,stagger:false}:current);
 useLayoutEffect(()=>{
  if(entryKey.current!==key){
   entryKey.current=key;began.current={key,parent:false,section:false,stagger:false};
   // The committed new route has no active marker in this render. Flush that
   // state before arming, including a real rapid same-canonical hub reentry.
   if(ref.current)void ref.current.offsetWidth;
   setEntry(initial());
  }else if(!active||reduced||motionBlocked())stop();
 },[key,active,parent,section,stagger,reduced]);
 useLayoutEffect(()=>{
  const node=ref.current;if(!node)return;
  const kind=(event:AnimationEvent):RouteMotionKind|null=>{
   const target=event.target;
   if(event.animationName===routeAnimation.parent&&target===node)return 'parent';
   if(!(target instanceof Element)||!node.contains(target))return null;
   if(event.animationName===routeAnimation.section&&target.matches('[data-solis-operations-view],[data-solis-finance-view],[data-solis-home-view]'))return 'section';
   if(event.animationName===routeAnimation.stagger&&target.matches('.solis-hero,.solis-period,.solis-actions,.solis-lower-pair,.solis-operations-heading,.solis-mobile-intro,[data-overview-toolbar],.solis-finance-scroll .solis-finance-heading,[data-solis-finance-view=debts]>header'))return 'stagger';
   return null;
  };
  const enabled=(phase:RouteMotionKind)=>node.getAttribute('data-solis-'+phase+'-enter')==='true';
  const start=(event:AnimationEvent)=>{const phase=kind(event);if(phase&&enabled(phase)&&latest.current.active&&began.current.key===latest.current.key)began.current[phase]=true;};
  let frame=0;
  const pendingPhases=new Set<RouteMotionKind>();
  const finish=()=>{
   frame=0;
   const current=latest.current.key;
   for(const phase of pendingPhases){
    pendingPhases.delete(phase);
    if(began.current.key!==current||!began.current[phase])continue;
    if(node.getAnimations({subtree:true}).some(a=>a instanceof CSSAnimation&&a.animationName===routeAnimation[phase]&&(a.playState==='running'||a.pending)))continue;
    setEntry(value=>value.key===current&&value[phase]?{...value,[phase]:false}:value);
   }
  };
  const end=(event:AnimationEvent)=>{const phase=kind(event);if(!phase||began.current.key!==latest.current.key||!began.current[phase])return;pendingPhases.add(phase);if(!frame)frame=requestAnimationFrame(finish);};
  const cancel=(event:AnimationEvent)=>{if(!latest.current.active||motionBlocked())stop();else end(event);};
  const visibility=()=>{if(document.hidden)stop();};
  node.addEventListener('animationstart',start);node.addEventListener('animationend',end);node.addEventListener('animationcancel',cancel);document.addEventListener('visibilitychange',visibility);
  return()=>{if(frame)cancelAnimationFrame(frame);node.removeEventListener('animationstart',start);node.removeEventListener('animationend',end);node.removeEventListener('animationcancel',cancel);document.removeEventListener('visibilitychange',visibility);};
 },[key,active]);
 const allowed=entry.key===key&&active&&!reduced&&!motionBlocked();
 return {ref,parentEnter:allowed&&entry.parent,sectionEnter:allowed&&entry.section,staggerEnter:allowed&&entry.stagger};
}
