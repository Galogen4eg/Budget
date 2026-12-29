import React,{useEffect,useLayoutEffect,useSyncExternalStore,useState} from 'react';
import {MotionConfig} from 'framer-motion';
import {useAuth} from '../contexts/AuthContext';
import {activateWarmAudio,configureWarmFeedback,defaultWarmFeedback,readWarmFeedback,subscribeWarmFeedback,syncWarmFeedback,silenceWarmAudio,warmFeedbackKey} from '../utils/warmFeedback';
export function useWarmFeedback(){return useSyncExternalStore(subscribeWarmFeedback,readWarmFeedback,()=>defaultWarmFeedback);}
export function useWarmReducedMotion(){
 const prefs=useWarmFeedback();const [os,setOs]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 useEffect(()=>{const media=window.matchMedia('(prefers-reduced-motion: reduce)');const sync=()=>setOs(media.matches);sync();media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync);},[]);
 return os||prefs.reduceMotion;
}
export function WarmFeedbackProvider({children}:{children:React.ReactNode}){
 const {user,familyId,isOfflineMode,loading}=useAuth();
 const key=loading?null:warmFeedbackKey(user?.uid||null,familyId,isOfflineMode);const reduced=useWarmReducedMotion();
 useLayoutEffect(()=>{configureWarmFeedback(key);return()=>configureWarmFeedback(null);},[key]);
 useLayoutEffect(()=>{document.documentElement.dataset.warmReducedMotion=String(reduced);return()=>{delete document.documentElement.dataset.warmReducedMotion;};},[reduced]);
 useEffect(()=>{const unlock=(event:Event)=>{if(event.isTrusted)activateWarmAudio();};window.addEventListener('pointerdown',unlock,true);window.addEventListener('keydown',unlock,true);const visibility=()=>{document.documentElement.dataset.warmPageHidden=String(document.hidden);if(document.hidden)silenceWarmAudio();};visibility();document.addEventListener('visibilitychange',visibility);window.addEventListener('storage',syncWarmFeedback);return()=>{window.removeEventListener('pointerdown',unlock,true);window.removeEventListener('keydown',unlock,true);window.removeEventListener('storage',syncWarmFeedback);document.removeEventListener('visibilitychange',visibility);delete document.documentElement.dataset.warmPageHidden;};},[]);
 return <MotionConfig reducedMotion={reduced?'always':'never'}>{children}</MotionConfig>;
}
