import {Capacitor} from '@capacitor/core';
import {Haptics,NotificationType,ImpactStyle} from '@capacitor/haptics';
export type WarmFeedbackPreferences={soundEnabled:boolean;volume:number;hapticsEnabled:boolean;reduceMotion:boolean};
export const defaultWarmFeedback:WarmFeedbackPreferences=Object.freeze({soundEnabled:false,volume:.5,hapticsEnabled:false,reduceMotion:false});
export function normalizeWarmFeedback(value:unknown):WarmFeedbackPreferences{
 const input=(value&&typeof value==='object'?value:{}) as Partial<WarmFeedbackPreferences>;
 return {soundEnabled:input.soundEnabled===true,volume:typeof input.volume==='number'&&Number.isFinite(input.volume)?Math.max(0,Math.min(1,input.volume)):.5,hapticsEnabled:input.hapticsEnabled===true,reduceMotion:input.reduceMotion===true};
}
export function warmFeedbackKey(uid:string|null,familyId:string|null,demo:boolean){return demo?'budget:warm-feedback:demo':uid?'budget:warm-feedback:'+JSON.stringify([uid,familyId]):null;}
let key:string|null=null, prefs=defaultWarmFeedback, context:AudioContext|null=null,lastSound=0;
const listeners=new Set<()=>void>();
const sounding=new Set<OscillatorNode>();
export function silenceWarmAudio(){for(const osc of sounding){try{osc.stop();}catch{} }sounding.clear();}
export const subscribeWarmFeedback=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);}};
export const readWarmFeedback=()=>prefs;
export const currentWarmFeedbackScope=()=>key;
const notify=()=>listeners.forEach(listener=>listener());
export function configureWarmFeedback(next:string|null){
 if(next===key)return;
 silenceWarmAudio();key=next;const old=context;context=null;lastSound=0;void old?.close().catch(()=>{});
 try{prefs=key?normalizeWarmFeedback(JSON.parse(localStorage.getItem(key)||'null')):defaultWarmFeedback;}catch{prefs=defaultWarmFeedback;}notify();
}
export function updateWarmFeedback(patch:Partial<WarmFeedbackPreferences>):boolean{
 if(!key)return false;const next=normalizeWarmFeedback({...prefs,...patch});
 try{localStorage.setItem(key,JSON.stringify(next));}catch{return false;}
 if(!next.soundEnabled||next.volume===0)silenceWarmAudio();prefs=next;notify();return true;
}
export function syncWarmFeedback(event:StorageEvent){if(key&&event.key===key){try{prefs=normalizeWarmFeedback(JSON.parse(event.newValue||'null'));}catch{prefs=defaultWarmFeedback;}if(!prefs.soundEnabled||!prefs.volume)silenceWarmAudio();notify();}}
export function warmFeedbackAvailable(){return typeof window!=='undefined'&&typeof window.AudioContext==='function';}
function nativeHapticsAvailable(){return Capacitor.isNativePlatform()&&Capacitor.isPluginAvailable('Haptics');}
export function warmHapticsAvailable(){return nativeHapticsAvailable()||(typeof navigator!=='undefined'&&typeof navigator.vibrate==='function');}
export function effectiveWarmReduce(){return prefs.reduceMotion||(typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);}
export function activateWarmAudio(){
 if(!key||!prefs.soundEnabled||!warmFeedbackAvailable()||document.hidden||navigator.userActivation?.isActive===false)return;
 try{context??=new AudioContext();if(context.state==='suspended')void context.resume().catch(()=>{});}catch{/* unavailable */}
}
export type WarmSound='tick'|'switch'|'success'|'remove';
export function playWarmSound(kind:WarmSound){
 if(!key||!prefs.soundEnabled||!prefs.volume||document.hidden||context?.state!=='running')return;
 const now=performance.now();if(now-lastSound<70)return;lastSound=now;
 const ctx=context;
 const tone=(frequency:number,end:number,duration:number,level:number,type:OscillatorType,offset=0)=>{
  const t=ctx.currentTime+offset,osc=ctx.createOscillator(),gain=ctx.createGain();osc.type=type;
  osc.frequency.setValueAtTime(frequency,t);osc.frequency.exponentialRampToValueAtTime(end,t+duration);
  gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(level*prefs.volume,t+.003);gain.gain.linearRampToValueAtTime(0,t+duration);
  osc.connect(gain);gain.connect(ctx.destination);osc.onended=()=>{sounding.delete(osc);osc.disconnect();gain.disconnect();};sounding.add(osc);osc.start(t);osc.stop(t+duration+.001);
 };
 try{if(kind==='tick')tone(900,420,.014,.025,'sine');else if(kind==='switch')tone(520,680,.022,.03,'triangle');else if(kind==='remove')tone(240,120,.035,.04,'sine');else{tone(587,587,.045,.035,'sine');tone(880,880,.045,.035,'sine',.1);}}catch{/* silent fallback */}
}
export function vibrateWarm(pattern:number|number[]){if(!key||!prefs.hapticsEnabled||effectiveWarmReduce()||typeof document==='undefined'||document.hidden||!warmHapticsAvailable())return;try{if(nativeHapticsAvailable()){if(Array.isArray(pattern)&&pattern.join(',')==='10,30,15')void Haptics.notification({type:NotificationType.Success}).catch(()=>{});else void Haptics.vibrate({duration:Array.isArray(pattern)?Math.min(200,pattern[0]??8):pattern}).catch(()=>{});}else navigator.vibrate(pattern);}catch{/* unsupported */}}
export function triggerWarmFeedback(kind:WarmSound){
 playWarmSound(kind);
 if(nativeHapticsAvailable()&&key&&prefs.hapticsEnabled&&!effectiveWarmReduce()&&!document.hidden){
  if(kind==='tick')void Haptics.selectionChanged().catch(()=>{});
  else if(kind==='success')void Haptics.notification({type:NotificationType.Success}).catch(()=>{});
  else void Haptics.impact({style:kind==='remove'?ImpactStyle.Medium:ImpactStyle.Light}).catch(()=>{});
  return;
 }
 vibrateWarm(kind==='success'?[10,30,15]:kind==='remove'?15:8);
}
