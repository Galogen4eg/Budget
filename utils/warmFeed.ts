import type {Transaction,Category} from '../types.ts';
import {warmOrdinaryOwnTransaction,warmOrdinaryCategory,matchesWarmObligation} from './warmIslandUndo.ts';
import {budgetTransactionDay,parseBudgetTransactionDate} from './budgetFinancialMath.ts';
export const FEED_REVEAL_PX=104,FEED_TRIGGER_PX=64;
export type FeedSide='repeat'|'delete';
export function warmRepeatEligible(row:Transaction,actorUid:string,memberId:string,categories:readonly Category[],bills:unknown,personalBills:unknown){
 // Repeating a visible own-member legacy ordinary row creates a new manual draft,
 // never modifies the old record. An explicit different author is not eligible.
 if(row.userId&&row.userId!==actorUid)return false;
 return warmOrdinaryOwnTransaction({...row,userId:actorUid},actorUid,memberId)&&warmOrdinaryCategory(row.category,categories)&&!matchesWarmObligation(row,bills)&&!matchesWarmObligation(row,personalBills);
}
export function warmFeedDayLabel(date:string,now=new Date()){
 const parsed=parseBudgetTransactionDate(date),today=budgetTransactionDay(now.toISOString());const yesterday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1,12),prev=budgetTransactionDay(yesterday.toISOString());
 const full=parsed.toLocaleDateString('ru-RU',{weekday:'short',day:'numeric',month:'long'});
 return date===today?`Сегодня · ${parsed.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}`:date===prev?`Вчера · ${parsed.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}`:full.charAt(0).toUpperCase()+full.slice(1);
}
export function warmFeedTime(date:string){if(/^\d{4}-\d{2}-\d{2}$/.test(date))return null;const parsed=parseBudgetTransactionDate(date);return Number.isFinite(parsed.getTime())?parsed.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):null;}
export function warmFeedGesture(dx:number,dy:number,origin:'pending'|'horizontal'|'vertical',canRepeat:boolean,canDelete:boolean){
 const axis:'pending'|'horizontal'|'vertical'=origin==='pending'?(Math.max(Math.abs(dx),Math.abs(dy))<8?'pending':Math.abs(dx)>Math.abs(dy)*1.3?'horizontal':'vertical'):origin;
 if(axis!=='horizontal'||dx>0&&!canRepeat||dx<0&&!canDelete)return {axis,x:0,side:null as FeedSide|null};
 const x=Math.sign(dx)*Math.min(FEED_REVEAL_PX,Math.abs(dx)*(1-.18)+Math.min(Math.abs(dx),FEED_TRIGGER_PX)*.18);
 return {axis,x,side:Math.abs(dx)>=FEED_TRIGGER_PX?(dx>0?'repeat':'delete') as FeedSide:null};
}
