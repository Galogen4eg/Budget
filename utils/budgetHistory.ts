import type { Transaction, Category, FamilyMember } from '../types';
import {parseBudgetTransactionDate,isSavingsAccountTransfer} from './budgetFinancialMath.ts';

export type HistoryTransactionType='all'|'income'|'expense'|'transfer';

/** Filter visible history without mutating the shared financial ledger. */
export function filterBudgetHistory<T extends Pick<Transaction,
  'id'|'date'|'type'|'note'|'rawNote'|'payee'|'category'|'memberId'|'savingsAccountScope'>>(
  source:readonly T[],
  type:HistoryTransactionType,
  query:string,
  categories:readonly Pick<Category,'id'|'label'>[],
  members:readonly Pick<FamilyMember,'id'|'name'>[],
  categoryId:string|null=null
):T[]{
  const needle=query.trim().toLocaleLowerCase('ru-RU');
  const categoryNames=new Map(categories.map(item=>[item.id,item.label]));
  const memberNames=new Map(members.map(item=>[item.id,item.name]));
  return source.filter(tx=>{
    if(type!=='all' && (isSavingsAccountTransfer(tx)?'transfer':tx.type)!==type)return false;
    if(categoryId!==null && tx.category!==categoryId)return false;
    if(!needle)return true;
    return [tx.note,tx.rawNote,tx.payee,categoryNames.get(tx.category),memberNames.get(tx.memberId)]
      .some(part=>part?.toLocaleLowerCase('ru-RU').includes(needle));
  }).sort((left,right)=>{
    const a=parseBudgetTransactionDate(left.date).getTime(), b=parseBudgetTransactionDate(right.date).getTime();
    return (Number.isFinite(b)?b:0)-(Number.isFinite(a)?a:0)||left.id.localeCompare(right.id);
  });
}

/** Capture the ledger criteria, not a financial snapshot: filtering must use live,
 * already-authorized display rows so edits, removals and empty scopes stay truthful. */
export interface LedgerFeedScope {
  memberId:string;
  type:HistoryTransactionType;
  categoryId:string|null;
  query:string;
  selectedDate:Date|null;
}
export function ledgerFeedRows(source:Transaction[],scope:LedgerFeedScope,categories:Category[],members:FamilyMember[]):Transaction[]{
  const rows=scope.memberId==='all'?source:scope.memberId==='solis-unavailable'?[]:source.filter(row=>row.memberId===scope.memberId);
  return filterBudgetHistory(rows,scope.type,scope.query,categories,members,scope.categoryId);
}
export function ledgerFeedFiltered(scope:LedgerFeedScope):boolean{
  return scope.memberId!=='all'||scope.type!=='all'||scope.categoryId!==null||Boolean(scope.query.trim())||scope.selectedDate!==null;
}

/** Presentation-only window, applied after filtering and sorting. */
export const BUDGET_HISTORY_PAGE_SIZE=20;
export function budgetHistoryWindow<T>(rows:readonly T[],limit:number=BUDGET_HISTORY_PAGE_SIZE):T[]{
 return rows.slice(0,Math.max(BUDGET_HISTORY_PAGE_SIZE,Number.isFinite(limit)?Math.floor(limit):BUDGET_HISTORY_PAGE_SIZE));
}
