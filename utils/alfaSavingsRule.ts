import type {SavingsAccountScope,Transaction} from '../types';
export type AlfaSavingsRule={familyId:string;accountHash:string;accountSuffix:string;scope:SavingsAccountScope};
export type AlfaSavingsContext={uid:string;rule:AlfaSavingsRule};
const norm=(s:unknown)=>typeof s==='string'?s.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU').replace(/ё/g,'е'):'';
export const isAlfaOwnAccountText=(s:unknown)=>norm(s)==='между своими счетами';
export function parseAlfaSavingsRule(raw:unknown,familyId:string):AlfaSavingsRule|null{
 if(!raw||typeof raw!=='object')return null;
 const r=raw as AlfaSavingsRule;
 if(r.familyId!==familyId||!familyId||typeof r.accountHash!=='string'||!/^[a-f0-9]{64}$/.test(r.accountHash)||typeof r.accountSuffix!=='string'||!/^\d{4}$/.test(r.accountSuffix)||!['shared','personal'].includes(r.scope))return null;
 return {familyId:r.familyId,accountHash:r.accountHash,accountSuffix:r.accountSuffix,scope:r.scope};
}
export function sameAlfaSavingsRule(a:AlfaSavingsRule|null,b:AlfaSavingsRule|null){
 return a===null||b===null?a===b:a.familyId===b.familyId&&a.accountHash===b.accountHash&&a.accountSuffix===b.accountSuffix&&a.scope===b.scope;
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
 if(!context||invalidAccount||accounts.size!==1)return false;
 const account=[...accounts][0];
 if(!/^\d{20}$/.test(account)||account.slice(-4)!==context.rule.accountSuffix)return false;
 return await alfaMainAccountHash(context.uid,account)===context.rule.accountHash;
}
