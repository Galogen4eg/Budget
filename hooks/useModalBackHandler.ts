import { useEffect, useRef } from 'react';
import { modalBackTarget } from '../utils/modalBackTarget';

type Entry={id:string;close:()=>unknown;retainOnVeto:boolean};
const entries:Entry[]=[];
let sequence=0;
function onPopState(event:PopStateEvent){
 const id=modalBackTarget(entries.map(entry=>entry.id),event.state?.modalId);
 if(id===null)return;
 const entry=entries[entries.length-1];
 // Consume exactly one active registration before invoking its callback.
 if(entry?.id===id){
  entries.pop();
  const result=entry.close();
  // Opt-in close guards keep a live history registration after a refused Back.
  // Existing void callbacks retain their original semantics.
  if(entry.retainOnVeto&&result===false){
   try{window.history.pushState({...window.history.state,modalId:id},'');entries.push(entry);}
   catch(error){console.warn('Failed to restore guarded modal history:',error);}
  }
 }
}
export function useModalBackHandler(isOpen:boolean,onClose:()=>unknown,retainOnVeto=false){
 const onCloseRef=useRef(onClose);
 onCloseRef.current=onClose;
 useEffect(()=>{
  if(!isOpen)return;
  const id='terra-modal-'+Date.now()+'-'+(++sequence);
  try{
   window.history.pushState({...window.history.state,modalId:id},'');
  }catch(error){
   console.warn('Failed to push modal history state:',error);
   return;
  }
  const entry:Entry={id,close:()=>onCloseRef.current(),retainOnVeto};
  if(entries.length===0)window.addEventListener('popstate',onPopState);
  entries.push(entry);
  return ()=>{
   const index=entries.indexOf(entry);
   if(index>=0)entries.splice(index,1);
   if(entries.length===0)window.removeEventListener('popstate',onPopState);
   // Do not call history.back() on ordinary close: that could close a parent.
  };
 },[isOpen,retainOnVeto]);
}
export default useModalBackHandler;
