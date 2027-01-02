import type { Category, Transaction } from '../types';
import {budgetTransactionDay,cents} from './budgetFinancialMath.ts';
import {isCategoryForType} from './categoryCatalog.ts';

export const STALE_TRANSACTION_EDIT='Операция изменилась. Откройте её заново.';
export const LEGACY_TRANSACTION_EDIT='Исходные данные операции требуют сверки. Изменения не сохранены.';
export const TRANSACTION_EDIT_SCOPE_CHANGED='Профиль или режим изменился. Откройте операцию заново.';
export const TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE='Изменения сохранены в предыдущем сеансе. Проверьте обновлённую историю.';
export const TRANSACTION_EDIT_OWNER_UNAVAILABLE='Участник операции недоступен. Проверьте состав семьи.';
export type TransactionEditSnapshot={id:string;fingerprint:string};
export type EditCategoryChoice={id:string;label:string;parentId?:string};
export type TransactionEditIntent={expected:TransactionEditSnapshot;subcategoryTouched:boolean;categoryChoice?:EditCategoryChoice};
export type TransactionEditScope={uid:string;actorMemberId:string;policy:'family'|'personal';displayScope:'all'|'own'};
const supportedId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=1500&&!value.includes('/')&&value!=='.'&&value!=='..';
// Object order is immaterial, but all values, types, nulls and unknown fields
// matter. Do not equate special non-JSON values or silently drop unknown data.
function canonical(value:unknown,seen=new Set<object>()):unknown{
 if(value===null)return ['null'];
 if(value===undefined)return ['undefined'];
 if(typeof value==='number')return ['number',Number.isNaN(value)?'NaN':value===Infinity?'Infinity':value===-Infinity?'-Infinity':Object.is(value,-0)?'-0':String(value)];
 if(typeof value==='string'||typeof value==='boolean')return [typeof value,value];
 if(typeof value!=='object'||seen.has(value))throw new Error(LEGACY_TRANSACTION_EDIT);
 seen.add(value);
 try{
  if(Array.isArray(value))return ['array',Array.from(value,item=>canonical(item,seen))];
  if(value instanceof Date)return ['date',String(value.getTime())];
  if(value instanceof Uint8Array)return ['bytes',Array.from(value)];
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null){
   // Firestore SDK scalar values with documented JSON representation (e.g.
   // Timestamp, GeoPoint) are tagged by representation and constructor.
   const toJSON=(value as {toJSON?:()=>unknown}).toJSON;
   if(typeof toJSON!=='function')throw new Error(LEGACY_TRANSACTION_EDIT);
   return ['scalar',prototype.constructor?.name??'',canonical(toJSON.call(value),seen)];
  }
  const object=value as Record<string,unknown>;
  return ['object',Object.keys(object).filter(key=>object[key]!==undefined).sort().map(key=>[key,canonical(object[key],seen)])];
 }finally{seen.delete(value);}
}
const fingerprint=(row:Transaction)=>JSON.stringify(canonical(row));
export function captureTransactionEditSnapshot(row:Transaction):TransactionEditSnapshot{
 if(!supportedId(row.id))throw new Error(LEGACY_TRANSACTION_EDIT);
 return {id:row.id,fingerprint:fingerprint(row)};
}
export function assertTransactionEditUnchanged(expected:TransactionEditSnapshot,current:Transaction){
 if(typeof current.amount!=='number'||!Number.isFinite(current.amount)||current.amount<=0||!Number.isSafeInteger(cents(current.amount))||!['income','expense'].includes(current.type)||typeof current.date!=='string'||!current.date)throw new Error(LEGACY_TRANSACTION_EDIT);
 if(!expected||expected.id!==current.id||expected.fingerprint!==fingerprint(current))throw new Error(STALE_TRANSACTION_EDIT);
}
export function assertValidEditedTransaction(next:Transaction){
 if(typeof next.amount!=='number'||!Number.isFinite(next.amount)||next.amount<=0||cents(next.amount)<1||!Number.isSafeInteger(cents(next.amount))||Math.abs(next.amount*100-cents(next.amount))>0.000001||!['income','expense'].includes(next.type)||!budgetTransactionDay(next.date))throw new Error('Проверьте сумму и дату операции.');
}
/** An explicit catalog choice is the only permission to update subcategory. */
export function planEditedSubcategory(previous:Transaction,next:Transaction,subcategoryTouched:boolean,categories:readonly Category[],choice?:EditCategoryChoice):{kind:'preserve'}|{kind:'set';value:string}|{kind:'delete'}{
 if(!subcategoryTouched){if(previous.category!==next.category)throw new Error('Выберите категорию операции заново.');return {kind:'preserve'};}
 const category=categories.find(item=>item.id===next.category);
 if(!category||!isCategoryForType(next.category,categories,next.type)||category.parentId&&!categories.some(item=>item.id===category.parentId))throw new Error('Категория операции изменилась. Выберите её заново.');
 if(choice&&(choice.id!==category.id||choice.parentId!==(category.parentId||undefined)||choice.label!==category.label))throw new Error('Категория операции изменилась. Выберите её заново.');
 if(next.subcategory!==(category.parentId?category.label:undefined))throw new Error('Категория операции изменилась. Выберите её заново.');
 if(category.parentId)return {kind:'set',value:category.label};
 return {kind:'delete'};
}
export function assertTransactionEditScope(scope:TransactionEditScope,liveUid:string|undefined,family:{members?:unknown;budgetPolicy?:unknown}|undefined,actor:{userId?:unknown}|undefined,previous:Transaction,next:Transaction,ownerProfiles:ReadonlyMap<string,{userId?:unknown}|undefined>){
 if(liveUid!==scope.uid||!supportedId(scope.uid)||!supportedId(scope.actorMemberId)||actor?.userId!==scope.uid||!Array.isArray(family?.members)||!family.members.includes(scope.uid)||!['family','personal'].includes(scope.policy)||(family.budgetPolicy??'family')!==scope.policy||!['all','own'].includes(scope.displayScope)||scope.policy==='personal'&&scope.displayScope!=='own')throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);
 if(scope.displayScope==='own'&&(previous.memberId!==scope.actorMemberId||next.memberId!==scope.actorMemberId))throw new Error('В личном режиме доступны только собственные операции');
 // In joint mode an existing explicit member placeholder is a legitimate
 // assignee; a dangling member ID or linked uid outside the household is not.
 for(const id of [previous.memberId,next.memberId]){
  const profile=ownerProfiles.get(id);
  if(!supportedId(id)||!profile||profile.userId!=null&&(!supportedId(profile.userId)||!family.members.includes(profile.userId)))throw new Error(TRANSACTION_EDIT_OWNER_UNAVAILABLE);
 }
}

/** Keep bank-provided identity and raw text byte-for-byte on unrelated edits.
 * Only actual user draft text changes permit the established rename semantics. */
export function editedTransactionText(original:Transaction,titleInput:string,rawInput:string,displayName:string):Pick<Transaction,'payee'|'rawNote'>{
 return {payee:titleInput===original.note?original.payee:displayName,
  rawNote:rawInput===(original.rawNote||'')?original.rawNote:original.savingsAccountScope&&original.rawNote?original.rawNote:rawInput.trim()||displayName};
}
