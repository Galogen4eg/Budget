import type {Transaction} from '../types.ts';
import {isSavingsTransfer} from './savingsSync.ts';
const keys=new Set(['id','amount','type','category','subcategory','payee','memberId','userId','note','date','rawNote']);
const transferCategory=(id:string)=>/^(?:transfer|savings|debt|loan|credit)(?:_|$)/i.test(id);
const riskyLabel=(text:string)=>/(?:перевод|накоплен|сбережен|копилк|кредит|ипотек|долг|займ|заём|рассрочк)/iu.test(text);
export function warmOrdinaryCategory(id:string,categories:readonly {id:string;parentId?:string;label?:string}[]){const seen=new Set<string>();let next:string|undefined=id;while(next){if(seen.has(next)||seen.size>=8||transferCategory(next))return false;seen.add(next);const category=categories.find(c=>c.id===next);if(!category||riskyLabel(category.label??''))return false;next=category.parentId;}return true;}
export const WARM_STATUS_MS=5000;
export const WARM_UNDO_MAX_MS=30000;
export type WarmUndoToken={scope:string;familyId:string;uid:string;memberId:string;personalPolicy:boolean;snapshot:Transaction;createdAt:number};
export function warmOrdinaryOwnTransaction(row:Transaction,uid:string,memberId:string){
 if(!row||!uid||!memberId||row.userId!==uid||row.memberId!==memberId||typeof row.id!=='string'||!row.id||/^alfa_/i.test(row.id)||!['income','expense'].includes(row.type)||typeof row.amount!=='number'||row.amount<=0||!Number.isSafeInteger(Math.round(row.amount*100))||Math.abs(row.amount*100-Math.round(row.amount*100))>0.000001||!row.category||transferCategory(row.category)||isSavingsTransfer(row)||riskyLabel(`${row.note??''} ${row.rawNote??''} ${row.payee??''}`))return false;
 return Object.entries(row).every(([key,value])=>value===undefined||keys.has(key)&&(typeof value==='string'||typeof value==='number'));
}
export function canonicalWarmRow(row:Record<string,unknown>){return JSON.stringify(Object.fromEntries(Object.entries(row).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b))));}
export function sameWarmRow(expected:Transaction,current:Transaction){return canonicalWarmRow(expected as unknown as Record<string,unknown>)===canonicalWarmRow(current as unknown as Record<string,unknown>);}
// Even a new inferred obligation could make a previously ordinary transaction unsafe.
export function matchesWarmObligation(row:Transaction,expenses:unknown){
 if(!Array.isArray(expenses))return false;
 const content=`${row.note??''} ${row.rawNote??''} ${row.payee??''}`.toLocaleLowerCase('ru-RU');
 return expenses.some(e=>{if(!e||typeof e!=='object')return false;const candidate=e as {name?:unknown;keywords?:unknown};return [candidate.name,...(Array.isArray(candidate.keywords)?candidate.keywords:[])].some(value=>typeof value==='string'&&value.trim().length>=3&&content.includes(value.trim().toLocaleLowerCase('ru-RU')));});
}
export function warmUndoActive(token:WarmUndoToken,scope:string,now:number,remaining:number){return token.scope===scope&&remaining>0&&now>=token.createdAt&&now-token.createdAt<WARM_UNDO_MAX_MS;}
