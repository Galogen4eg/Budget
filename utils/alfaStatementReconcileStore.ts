import {collection,doc,query,where,getDocsFromServer,getDocFromServer,runTransaction,deleteField} from 'firebase/firestore';
import {auth,db} from '../firebase';
import type {Transaction} from '../types';
import {planAlfaStatementReconcile,validateReconcileChoices,sameReconcileSnapshot,reconcileMetadata,type AlfaReconcileChoice} from './alfaStatementReconcile';

const rowsRef=(fid:string)=>collection(db,'families',fid,'transactions');
async function assertMember(fid:string,uid:string,memberId:string){
 if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился.');
 const profile=await getDocFromServer(doc(db,'families',fid,'members',memberId));
 if(!profile.exists()||profile.data().userId!==uid)throw new Error('Профиль выписки изменился.');
}
export async function readAlfaReconcileRows(fid:string,uid:string,memberId:string,assertScope:()=>void){
 assertScope();await assertMember(fid,uid,memberId);
 const snap=await getDocsFromServer(query(rowsRef(fid),where('memberId','==',memberId)));
 assertScope();
 return snap.docs.map(d=>({...d.data(),id:d.id} as Transaction));
}
export async function commitAlfaReconcile(fid:string,uid:string,memberId:string,statement:readonly Transaction[],choices:readonly AlfaReconcileChoice[],assertScope:()=>void){
 const current=await readAlfaReconcileRows(fid,uid,memberId,assertScope);
 validateReconcileChoices(choices,planAlfaStatementReconcile(statement,current,memberId));
 // Every pair is re-read and compared before ANY write, in one atomic transaction.
 await runTransaction(db,async tx=>{
  assertScope();if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился.');
  const profile=await tx.get(doc(db,'families',fid,'members',memberId));
  if(!profile.exists()||profile.data().userId!==uid)throw new Error('Профиль выписки изменился.');
  const records=await Promise.all(choices.map(async choice=>{
   const keepRef=doc(rowsRef(fid),choice.pair.retain.id),removeRef=doc(rowsRef(fid),choice.pair.duplicate.id);
   const [keep,remove]=await Promise.all([tx.get(keepRef),tx.get(removeRef)]);
   if(!keep.exists()||!remove.exists()||
      !sameReconcileSnapshot({...keep.data(),id:keep.id} as Transaction,choice.pair.retain)||
      !sameReconcileSnapshot({...remove.data(),id:remove.id} as Transaction,choice.pair.duplicate))throw new Error('Операции изменились. Выполните сверку заново.');
   return {choice,keepRef,removeRef};
  }));
  assertScope();
  for(const {choice,keepRef,removeRef} of records){
   const patch=Object.fromEntries(Object.entries(reconcileMetadata(choice)).map(([k,v])=>[k,v===null?deleteField():v]));
   if(Object.keys(patch).length)tx.update(keepRef,patch);
   tx.delete(removeRef);
  }
 });
 // Confirm actual server state, not just local state or a success toast.
 const verified=await readAlfaReconcileRows(fid,uid,memberId,assertScope);
 const byId=new Map(verified.map(r=>[r.id,r]));
 for(const choice of choices){
  const keep=byId.get(choice.pair.retain.id);
  if(!keep||byId.has(choice.pair.duplicate.id))throw new Error('Результат не подтверждён сервером. Загрузите выписку заново, не повторяйте удаление вслепую.');
  const expected={...choice.pair.retain};
  for(const [k,v] of Object.entries(reconcileMetadata(choice))){if(v===null)delete (expected as any)[k];else (expected as any)[k]=v;}
  if(!sameReconcileSnapshot(keep,expected))throw new Error('Сохранённые данные изменились. Проверьте историю.');
 }
 return choices.length;
}
