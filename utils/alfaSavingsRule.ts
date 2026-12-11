import type {SavingsAccountScope,Transaction} from '../types';
export type AlfaBankAccountIdentity={accountHash:string;accountSuffix:string};
// Legacy rule: absent enabled and savingsAccounts means explicitly confirmed single aggregate mapping.
// New rule: account list and automatic mode are saved together, without any opening balance mutation.
export type AlfaSavingsRule=AlfaBankAccountIdentity&{familyId:string;scope:SavingsAccountScope;enabled?:boolean;savingsAccounts?:AlfaBankAccountIdentity[]};
export const MAX_ALFA_SAVINGS_ACCOUNTS=20;
const validIdentity=(v:unknown):v is AlfaBankAccountIdentity=>{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const a=v as AlfaBankAccountIdentity;
 return typeof a.accountHash==='string'&&/^[a-f0-9]{64}$/.test(a.accountHash)&&typeof a.accountSuffix==='string'&&/^\d{4}$/.test(a.accountSuffix);
};
export function isAlfaSavingsEnabled(rule:AlfaSavingsRule){return rule.enabled!==false;}

export type AlfaSavingsContext={uid:string;rule:AlfaSavingsRule};
const norm=(s:unknown)=>typeof s==='string'?s.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU').replace(/ё/g,'е'):'';
export const isAlfaOwnAccountText=(s:unknown)=>norm(s)==='между своими счетами';
export function parseAlfaSavingsRule(raw:unknown,familyId:string):AlfaSavingsRule|null{
 if(!raw||typeof raw!=='object')return null;
 const r=raw as AlfaSavingsRule;
 if(r.familyId!==familyId||!familyId||!validIdentity(r)||!['shared','personal'].includes(r.scope))return null;
 const base={familyId:r.familyId,accountHash:r.accountHash,accountSuffix:r.accountSuffix,scope:r.scope};
 if(r.enabled===undefined&&r.savingsAccounts===undefined)return base;
 if(typeof r.enabled!=='boolean'||!Array.isArray(r.savingsAccounts)||r.savingsAccounts.length>MAX_ALFA_SAVINGS_ACCOUNTS||r.enabled&&r.savingsAccounts.length===0||!r.savingsAccounts.every(validIdentity))return null;
 const hashes=new Set([r.accountHash,...r.savingsAccounts.map(a=>a.accountHash)]);
 if(hashes.size!==r.savingsAccounts.length+1)return null;
 return {...base,enabled:r.enabled,savingsAccounts:r.savingsAccounts.map(a=>({accountHash:a.accountHash,accountSuffix:a.accountSuffix}))};
}
// Old cached clients only understand alfaSavingsRule. Once a new account registry
// is explicitly saved, retire that field so old clients cannot auto-map disabled rules.
export function storedAlfaBankAccountRule(data:unknown,familyId:string):AlfaSavingsRule|null{
 if(!data||typeof data!=='object')return null;
 const raw=data as {alfaBankAccounts?:unknown;alfaSavingsRule?:unknown};
 if(raw.alfaBankAccounts!==undefined){
  const rule=parseAlfaSavingsRule(raw.alfaBankAccounts,familyId);
  if(rule&&typeof rule.enabled==='boolean'&&Array.isArray(rule.savingsAccounts))return rule;
  return null;
 }
 return parseAlfaSavingsRule(raw.alfaSavingsRule,familyId);
}
export function sameAlfaSavingsRule(a:AlfaSavingsRule|null,b:AlfaSavingsRule|null){
 return a===null||b===null?a===b:JSON.stringify(parseAlfaSavingsRule(a,a.familyId))===JSON.stringify(parseAlfaSavingsRule(b,b.familyId));
}

export async function alfaMainAccountHash(uid:string,number:string){
 if(!uid||!/^\d{20}$/.test(number))throw new Error('Укажите полный 20-значный номер основного банковского счёта.');
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('budget/alfa/main/v1\0'+uid+'\0'+number));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export function isExactAlfaOwnTransfer(input:{note:unknown;bankCategory:unknown;bankType:unknown;currency:unknown;card:unknown;mcc:unknown;type:Transaction['type']}){
 return isAlfaOwnAccountText(input.note)&&isAlfaOwnAccountText(input.bankCategory)&&
  (input.type==='income'?norm(input.bankType)==='пополнение':norm(input.bankType)==='списание')&&
  ['rub','rur'].includes(norm(input.currency))&&String(input.card??'').trim()===''&&String(input.mcc??'').trim()==='';
}
/** A single main-account export is required. Never add both sides of a transfer. */
export async function matchesAlfaMainStatement(accounts:ReadonlySet<string>,invalidAccount:boolean,context:AlfaSavingsContext|undefined){
 if(!context||!isAlfaSavingsEnabled(context.rule)||invalidAccount||accounts.size!==1)return false;
 const account=[...accounts][0];
 if(!/^\d{20}$/.test(account)||account.slice(-4)!==context.rule.accountSuffix)return false;
 return await alfaMainAccountHash(context.uid,account)===context.rule.accountHash;
}

export async function alfaAccountIdentity(uid:string,number:string):Promise<AlfaBankAccountIdentity>{
 const normalized=number.replace(/\s/g,'');
 return {accountHash:await alfaMainAccountHash(uid,normalized),accountSuffix:normalized.slice(-4)};
}
/** No automatic or manual main-ledger import from a registered savings account.
 * The bank does not reveal the counterparty. Do not silently discard the file or acknowledge it.
 */
export async function assertAlfaStatementSource(accounts:ReadonlySet<string>,context?:AlfaSavingsContext){
 const registered=context?.rule.savingsAccounts;
 if(!context||!registered?.length)return;
 const suffixes=new Set(registered.map(a=>a.accountSuffix));
 const hashes=new Set(registered.map(a=>a.accountHash));
 for(const account of accounts){
  if(/^\d{20}$/.test(account)&&suffixes.has(account.slice(-4))&&hashes.has(await alfaMainAccountHash(context.uid,account))){
   throw new Error('Выписка содержит накопительный счёт. Для учёта переводов без дублей загрузите выписку только основного счёта.');
  }
 }
}
