import {doc,getDocFromServer,runTransaction,deleteField} from 'firebase/firestore';
import {auth,db} from '../firebase';
import type {SavingsAccountScope} from '../types';
import {alfaMainAccountHash,parseAlfaSavingsRule,sameAlfaSavingsRule,type AlfaSavingsRule,type AlfaSavingsContext} from './alfaSavingsRule';
import {assertSavingsAccountOpening,savingsAccountOpeningKey} from './savingsAccount';
import {budgetTransactionDay} from './budgetFinancialMath';
function assertAuth(uid:string){if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился.');}
export async function readAlfaSavingsRule(fid:string,uid:string):Promise<AlfaSavingsContext|undefined>{
 assertAuth(uid);
 const snap=await getDocFromServer(doc(db,'users',uid));
 assertAuth(uid);
 if(!snap.exists()||snap.data().familyId!==fid)throw new Error('Семья изменилась.');
 const rule=parseAlfaSavingsRule(snap.data().alfaSavingsRule,fid);
 return rule?{uid,rule}:undefined;
}
export async function saveAlfaSavingsRule(fid:string,uid:string,expected:AlfaSavingsRule|null,account:string|null,scope:SavingsAccountScope){
 assertAuth(uid);
 const number=account?.replace(/\s/g,'')??null;
 const next=number===null?null:{familyId:fid,accountHash:await alfaMainAccountHash(uid,number),accountSuffix:number.slice(-4),scope};
 const userRef=doc(db,'users',uid);
 await runTransaction(db,async tx=>{
  assertAuth(uid);
  const [user,family]=await Promise.all([tx.get(userRef),tx.get(doc(db,'families',fid))]);
  if(!user.exists()||user.data().familyId!==fid||!family.data()?.members?.includes(uid))throw new Error('Семья изменилась.');
  if(!sameAlfaSavingsRule(parseAlfaSavingsRule(user.data().alfaSavingsRule,fid),expected))throw new Error('Правило изменилось. Откройте настройки заново.');
  if(next){
   if(scope==='shared'&&family.data()?.budgetPolicy==='personal')throw new Error('Общий накопительный счёт недоступен.');
   const config=await tx.get(scope==='personal'?doc(db,'families',fid,'members',uid,'config','settings'):doc(db,'families',fid,'config','settings'));
   const opening=config.data()?.[savingsAccountOpeningKey(scope)];
   if(!opening)throw new Error('Сначала задайте начальный остаток выбранного накопительного счёта.');
   assertSavingsAccountOpening(opening,budgetTransactionDay(new Date().toISOString())??'');
  }
  assertAuth(uid);
  tx.update(userRef,{alfaSavingsRule:next??deleteField()});
 });
 assertAuth(uid);
 return next;
}
