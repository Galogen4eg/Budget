import {doc,getDocFromServer,runTransaction,deleteField} from 'firebase/firestore';
import {auth,db} from '../firebase';
import {parseAlfaSavingsRule,storedAlfaBankAccountRule,sameAlfaSavingsRule,isAlfaSavingsEnabled,type AlfaSavingsRule,type AlfaSavingsContext} from './alfaSavingsRule';
import {assertSavingsAccountOpening,savingsAccountOpeningKey} from './savingsAccount';
import {budgetTransactionDay} from './budgetFinancialMath';
function assertAuth(uid:string){if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился.');}
export async function readAlfaBankAccountSettings(fid:string,uid:string):Promise<AlfaSavingsContext|undefined>{
 assertAuth(uid);
 const snap=await getDocFromServer(doc(db,'users',uid));
 assertAuth(uid);
 if(!snap.exists()||snap.data().familyId!==fid)throw new Error('Семья изменилась.');
 const rule=storedAlfaBankAccountRule(snap.data(),fid);
 return rule?{uid,rule}:undefined;
}
export async function readAlfaSavingsRule(fid:string,uid:string):Promise<AlfaSavingsContext|undefined>{
 const value=await readAlfaBankAccountSettings(fid,uid);
 return value&&isAlfaSavingsEnabled(value.rule)?value:undefined;
}
export async function saveAlfaBankAccountSettings(fid:string,uid:string,expected:AlfaSavingsRule|null,requested:AlfaSavingsRule){
 assertAuth(uid);
 const next=parseAlfaSavingsRule(requested,fid);
 if(!next||typeof next.enabled!=='boolean'||!next.savingsAccounts)throw new Error('Проверьте список банковских счетов.');
 const scope=next.scope;
 const userRef=doc(db,'users',uid);
 await runTransaction(db,async tx=>{
  assertAuth(uid);
  const [user,family]=await Promise.all([tx.get(userRef),tx.get(doc(db,'families',fid))]);
  if(!user.exists()||user.data().familyId!==fid||!family.data()?.members?.includes(uid))throw new Error('Семья изменилась.');
  if(!sameAlfaSavingsRule(storedAlfaBankAccountRule(user.data(),fid),expected))throw new Error('Правило изменилось. Откройте настройки заново.');
  if(isAlfaSavingsEnabled(next)){
   if(scope==='shared'&&family.data()?.budgetPolicy==='personal')throw new Error('Общий накопительный счёт недоступен.');
   const config=await tx.get(scope==='personal'?doc(db,'families',fid,'members',uid,'config','settings'):doc(db,'families',fid,'config','settings'));
   const opening=config.data()?.[savingsAccountOpeningKey(scope)];
   if(!opening)throw new Error('Сначала задайте начальный остаток выбранного накопительного счёта.');
   assertSavingsAccountOpening(opening,budgetTransactionDay(new Date().toISOString())??'');
  }
  assertAuth(uid);
  tx.update(userRef,{alfaBankAccounts:next,alfaSavingsRule:deleteField()});
 });
 assertAuth(uid);
 return next;
}
