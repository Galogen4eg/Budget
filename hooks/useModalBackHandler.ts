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
export function useModalBackHandler(isOpen:boolean,onClose:()=>unknown,retainOnVeto=false,{releaseRootOnClose=false}={}){
 const ownedRoot=useRef<{id:string;href:string}|null>(null);
 const onCloseRef=useRef(onClose);
 onCloseRef.current=onClose;
 useEffect(()=>{
  if(!isOpen){
   // Opt-in only: release our own root entry after X/Escape/save, never on unmount.
   // Browser Back already consumed it; a different URL, modal or parent is not ours.
   const root=ownedRoot.current;
   ownedRoot.current=null;
   if(root&&entries.length===0&&window.location.href===root.href&&window.history.state?.modalId===root.id){
    try{window.history.back();}catch(error){console.warn('Failed to release modal history:',error);}
   }
   return;
  }
  const id='terra-modal-'+Date.now()+'-'+(++sequence);
  try{
   window.history.pushState({...window.history.state,modalId:id},'');
  }catch(error){
   console.warn('Failed to push modal history state:',error);
   return;
  }
  if(releaseRootOnClose&&entries.length===0)ownedRoot.current={id,href:window.location.href};
  const entry:Entry={id,close:()=>onCloseRef.current(),retainOnVeto};
  if(entries.length===0)window.addEventListener('popstate',onPopState);
  entries.push(entry);
  return ()=>{
   const index=entries.indexOf(entry);
   if(index>=0)entries.splice(index,1);
   if(entries.length===0)window.removeEventListener('popstate',onPopState);
   // Cleanup also runs on unmount. It must not navigate or dismiss a parent.
  };
 },[isOpen,retainOnVeto,releaseRootOnClose]);
}
export default useModalBackHandler;
