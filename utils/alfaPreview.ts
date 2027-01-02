import type {Transaction} from '../types';
import {planAlfaDuplicates} from './alfaDuplicates.ts';
import {partitionAlfaFormatConflicts} from './alfaFormatConflicts.ts';
import {planAlfaReview} from './alfaReviewPlan.ts';
import type {AlfaSavingsContext} from './alfaSavingsRule.ts';

export type AlfaPreviewKind='new'|'transfer'|'duplicate'|'review'|'queued';
export type AlfaPreviewRow={row:Transaction;kind:AlfaPreviewKind;label:string};
export function buildAlfaPreview(rows:Transaction[],saved:Transaction[],queued:Transaction[],categories:Parameters<typeof planAlfaReview>[1],memberId:string,autoSavings?:AlfaSavingsContext):AlfaPreviewRow[]{
 if(!rows.length)return [];
 const duplicates=planAlfaDuplicates(rows,saved);
 const savedIds=new Set(saved.map(row=>row.id)),queuedIds=new Set(queued.map(row=>row.id));
 const {blockedIds}=partitionAlfaFormatConflicts(rows,[...saved,...queued]);
 return planAlfaReview(rows,categories,memberId,autoSavings).map(({row,reason})=>{
  if(savedIds.has(row.id))return {row,kind:'duplicate',label:'Уже сохранено'};
  if(queuedIds.has(row.id))return {row,kind:'queued',label:'Уже на разборе'};
  if(blockedIds.has(row.id)||duplicates.ambiguous.has(row.id)||duplicates.legacy.has(row.id))return {row,kind:'review',label:'Возможный дубль — сверить'};
  if(reason)return {row,kind:'review',label:reason==='savings'?'Перевод — уточнить счёт':'Уточнить категорию'};
  if(row.category==='transfer'&&row.savingsAccountScope)return {row,kind:'transfer',label:row.type==='expense'?'На накопительный счёт':'С накопительного счёта'};
  return {row,kind:'new',label:'Новая операция'};
 });
}
