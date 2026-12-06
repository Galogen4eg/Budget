import React from 'react';
import type {Transaction,Category} from '../types';
import BrandIcon from './BrandIcon';
import {getMerchantBrandKey} from '../utils/categorizer';
import {formatBudgetMoney} from '../utils/budgetFinancialMath';

type Props={
 tx:Transaction;category?:Category;title:string;detail:string;rawNote?:string;annotation?:React.ReactNode;
 comfortable?:boolean;privacy:boolean;onEdit:(tx:Transaction)=>void;variant?:'overview'|'budget'|'drilldown'|'plain';
};

/** One edit action, one amount formatter and one visual anatomy across financial lists.
 * The caller owns transaction scope and descriptive metadata; no financial state is written here.
 */
export function TerraTransactionRow({tx,category,title,detail,rawNote,annotation,comfortable=false,privacy,onEdit,variant='plain'}:Props){
 const overview=variant==='overview',budget=variant==='budget',drilldown=variant==='drilldown';
 const income=tx.type==='income';
 return <button type="button" onClick={()=>onEdit(tx)} aria-label={`Редактировать операцию: ${title}`}
  data-terra-transaction-row={tx.id} data-overview-history-row={overview?'':undefined}
  data-history-row={budget?tx.id:undefined} data-history-category={budget?tx.category:undefined} data-history-type={budget?tx.type:undefined}
  data-drilldown-row={drilldown?tx.id:undefined}
  className={"terra-transaction-row w-full min-w-0 px-1 py-2 rounded-lg text-left hover:bg-[var(--terra-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] transition-colors motion-reduce:transition-none "+(comfortable?"min-h-[56px]":"min-h-[48px]")}>
  <span className="flex items-center gap-2 min-w-0">
   <span data-terra-transaction-icon aria-hidden="true" className="w-9 h-9 shrink-0"><BrandIcon name={title} brandKey={getMerchantBrandKey(title)} category={category} quiet size="sm" className="w-9 h-9 rounded-xl"/></span>
   <span className="flex flex-col min-w-0 flex-1">
    <span data-terra-transaction-title data-overview-history-title={overview?'':undefined} data-history-title={budget?'':undefined} data-drilldown-title={drilldown?'':undefined}
     className="block text-sm font-semibold text-[var(--terra-ink)] leading-snug [overflow-wrap:anywhere]">{title}</span>
    {detail&&<span data-overview-history-meta={overview?'':undefined} className="block text-xs text-[var(--terra-muted)] leading-snug [overflow-wrap:anywhere]">{detail}</span>}
    {annotation}
    {rawNote&&<span className="block text-xs text-[var(--terra-muted)] leading-snug [overflow-wrap:anywhere]">{rawNote}</span>}
   </span>
  </span>
  <span data-terra-transaction-amount data-overview-history-amount={overview?'':undefined} data-history-amount={budget?'':undefined} data-drilldown-amount={drilldown?'':undefined}
   className={'block text-sm font-semibold tabular-nums min-w-0 text-right leading-snug [overflow-wrap:anywhere] '+(income?'text-[var(--terra-primary-text)]':'text-[var(--terra-ink)]')}>{privacy?'•••':(income?'+':'−')+formatBudgetMoney(tx.amount)+'\u00a0₽'}</span>
 </button>;
}
