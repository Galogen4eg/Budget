import React from 'react';
import type {Transaction,Category} from '../types';
import BrandIcon from './BrandIcon';
import {getMerchantBrandKey} from '../utils/categorizer';
import {ArrowLeftRight} from 'lucide-react';
import {formatBudgetMoney,isSavingsAccountTransfer} from '../utils/budgetFinancialMath';

type Props={
 tx:Transaction;category?:Category;title:string;detail:string;rawNote?:string;annotation?:React.ReactNode;future?:boolean;
 comfortable?:boolean;solisPulse?:boolean;onSolisPulseEnd?:(id:string)=>void;hideAccountScope?:boolean;privacy:boolean;onEdit:(tx:Transaction)=>void;variant?:'overview'|'budget'|'drilldown'|'plain';
};

/** One edit action, one amount formatter and one visual anatomy across financial lists.
 * The caller owns transaction scope and descriptive metadata; no financial state is written here.
 */
export function TerraTransactionRow({tx,category,title,detail,rawNote,annotation,future=false,comfortable=false,solisPulse=false,onSolisPulseEnd,hideAccountScope=false,privacy,onEdit,variant='plain'}:Props){
 const overview=variant==='overview',budget=variant==='budget',drilldown=variant==='drilldown';
 const income=tx.type==='income',transfer=isSavingsAccountTransfer(tx);
 const transferDetail=(income?'С накопительного счёта':'На накопительный счёт')+(hideAccountScope?'':tx.savingsAccountScope==='personal'?' · Личный':' · Общий');
 const rowRef=React.useRef<HTMLButtonElement>(null);
 const futureLabelId=React.useId();
 React.useLayoutEffect(()=>{
  const row=rowRef.current;if(!row||!solisPulse||privacy||!onSolisPulseEnd)return;
  const finish=(event:AnimationEvent)=>{if(event.target===row&&event.animationName==='solis-row-ack')onSolisPulseEnd(tx.id);};
  row.addEventListener('animationend',finish);row.addEventListener('animationcancel',finish);
  // The event is authoritative; this per-row safety bound begins only after
  // its confirmed marker is committed, not while the ledger still loads.
  const safety=window.setTimeout(()=>onSolisPulseEnd(tx.id),5000);
  return()=>{window.clearTimeout(safety);row.removeEventListener('animationend',finish);row.removeEventListener('animationcancel',finish);};
 },[solisPulse,privacy,tx.id,onSolisPulseEnd]);
 return <button type="button" onClick={()=>onEdit(tx)} ref={rowRef} aria-label={`Редактировать операцию: ${title}`} aria-describedby={future?futureLabelId:undefined}
  data-terra-transaction-row={tx.id} data-budget-future={future?"true":undefined} data-solis-row-pulse={!privacy&&solisPulse?"true":undefined} data-overview-history-row={overview?'':undefined}
  data-history-row={budget?tx.id:undefined} data-history-category={budget?tx.category:undefined} data-history-type={budget?(transfer?'transfer':tx.type):undefined}
  data-drilldown-row={drilldown?tx.id:undefined}
  className={"terra-transaction-row w-full min-w-0 py-2 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] transition-colors motion-reduce:transition-none "+(comfortable?"min-h-[56px]":"min-h-[48px]")}>
  <span data-terra-transaction-icon aria-hidden="true" className="w-9 h-9 shrink-0">{transfer?<span className="w-9 h-9 rounded-xl flex items-center justify-center bg-[var(--terra-soft)] text-[var(--terra-muted)]"><ArrowLeftRight size={18}/></span>:<BrandIcon name={title} brandKey={getMerchantBrandKey(title)} category={category} quiet size="sm" className="w-9 h-9 rounded-xl"/>}</span>
  <span data-terra-transaction-title data-overview-history-title={overview?'':undefined} data-history-title={budget?'':undefined} data-drilldown-title={drilldown?'':undefined}
     className="block text-sm font-semibold text-[var(--terra-ink)] leading-snug [overflow-wrap:anywhere]">{title}</span>
  <span data-terra-transaction-meta className="flex min-w-0 flex-col">
    {(transfer||detail)&&<span data-overview-history-meta={overview?'':undefined} className="block text-xs text-[var(--terra-muted)] leading-snug [overflow-wrap:anywhere]">{transfer?transferDetail:detail}</span>}
    {future&&<span id={futureLabelId} data-budget-future-label className="block text-xs font-medium text-[var(--terra-muted)] leading-snug [overflow-wrap:anywhere]">Будущая запись</span>}
    {!transfer&&annotation}
    {rawNote&&<span className="block text-xs text-[var(--terra-muted)] leading-snug [overflow-wrap:anywhere]">{rawNote}</span>}
  </span>
  <span data-terra-transaction-amount data-overview-history-amount={overview?'':undefined} data-history-amount={budget?'':undefined} data-drilldown-amount={drilldown?'':undefined}
   className={'block text-sm font-semibold tabular-nums min-w-0 text-right leading-snug [overflow-wrap:anywhere] '+(income&&!transfer&&!(future&&privacy)?'text-[var(--terra-primary-text)]':'text-[var(--terra-ink)]')}>{privacy?'•••':(transfer?'':income?'+':'−')+formatBudgetMoney(tx.amount)+'\u00a0₽'}</span>
 </button>;
}
