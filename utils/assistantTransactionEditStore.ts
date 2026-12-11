import {doc,runTransaction,getDocFromServer,deleteField} from 'firebase/firestore';
import {auth,db} from '../firebase';
import type {Transaction,Category} from '../types';
import {validateAssistantEdit,assertAssistantEditUnchanged,type EditProposal} from './assistantTransactionEdit';
export async function commitAssistantEdit(fid:string,uid:string,ownerId:string,proposal:EditProposal,assertScope:()=>void){
 assertScope();
 if(auth.currentUser?.uid!==uid||!fid||!ownerId)throw new Error('Аккаунт изменился.');
 const ref=doc(db,'families',fid,'transactions',proposal.before.id);
 const member=doc(db,'families',fid,'members',ownerId);
 const expected=await runTransaction(db,async tx=>{
  assertScope();
  const [profile,snapshot]=await Promise.all([tx.get(member),tx.get(ref)]);
  if(!profile.exists()||profile.data().userId!==uid||!snapshot.exists())throw new Error('Операция недоступна.');
  const current={...snapshot.data(),id:snapshot.id} as Transaction;
  assertAssistantEditUnchanged(proposal.before,current);
  const categories:Category[]=[];
  if(proposal.patch.category!==undefined){
   let categoryId:string|undefined=proposal.patch.category;
   const seen=new Set<string>();
   while(categoryId){
    if(seen.has(categoryId)||seen.size>=16)throw new Error('Некорректная иерархия категорий.');
    seen.add(categoryId);
    const cat=await tx.get(doc(db,'families',fid,'categories',categoryId));
    if(!cat.exists())throw new Error('Категория изменилась.');
    const category={...cat.data(),id:cat.id} as Category;
    categories.push(category);categoryId=category.parentId;
   }
  }
  const after=validateAssistantEdit(current,proposal.patch,categories,ownerId);
  assertScope();if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился.');
  tx.update(ref,{...proposal.patch,...(proposal.patch.category!==undefined&&proposal.patch.category!==current.category?{subcategory:after.subcategory??deleteField()}:{})});
  return after;
 });
 assertScope();
 const verified=await getDocFromServer(ref);
 assertScope();
 if(!verified.exists())throw new Error('Не удалось подтвердить результат на сервере.');
 assertAssistantEditUnchanged(expected,{...verified.data(),id:verified.id} as Transaction);
}
