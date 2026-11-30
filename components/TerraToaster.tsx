import {useLayoutEffect,useRef} from 'react';
import {Toaster,toast} from 'sonner';
import {passiveSuccessIds} from '../utils/terraToastScope';

const dialogSelector='[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]';
function visibleDialogs(){
 return new Set(Array.from(document.querySelectorAll<HTMLElement>(dialogSelector)).filter(node=>node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden'&&!node.hidden));
}
function containsDialog(node:Node){
 return node instanceof Element&&(node.matches(dialogSelector)||!!node.querySelector(dialogSelector));
}
export function TerraToaster({scope,theme}:{scope:string;theme:'light'|'dark'}){
 const previousScope=useRef(scope);
 const retire=()=>{
  // Read Sonner's live store at the navigation boundary, not a React render snapshot.
  for(const id of passiveSuccessIds(toast.getToasts()))toast.dismiss(id);
 };
 useLayoutEffect(()=>{
  if(previousScope.current!==scope){
   previousScope.current=scope;
   retire();
  }
 },[scope]);
 useLayoutEffect(()=>{
  let previous=visibleDialogs();
  const observer=new MutationObserver(records=>{
   const relevant=records.some(record=>record.type==='attributes'
    ?containsDialog(record.target)||previous.has(record.target as HTMLElement)
    :Array.from(record.addedNodes).some(containsDialog)||Array.from(record.removedNodes).some(containsDialog));
   if(!relevant)return;
   const next=visibleDialogs();
   // Only entering a new dialog retires existing feedback. Closing a save
   // form must still allow its fresh confirmation to reach the parent screen.
   if(Array.from(next).some(node=>!previous.has(node)))retire();
   previous=next;
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['role','aria-modal','hidden','class','style']});
  return()=>observer.disconnect();
 },[]);
 return <Toaster position="top-center" richColors theme={theme}/>;
}
