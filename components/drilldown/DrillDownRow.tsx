import React from 'react';
import type {Transaction, Category, FamilyMember} from '../../types';
import BrandIcon from '../BrandIcon';
import {getMerchantBrandKey} from '../../utils/categorizer';
import {formatBudgetMoney,parseBudgetTransactionDate} from '../../utils/budgetFinancialMath';

interface Props{
 tx:Transaction;
 category?:Category;
 member?:FamilyMember|null;
 privacy:boolean;
 onEdit:(tx:Transaction)=>void;
}
export default function DrillDownRow({tx,category,member,privacy,onEdit}:Props){
 const title=tx.note||tx.payee||tx.rawNote||category?.label||(tx.type==='income'?'Доход':'Расход');
 const income=tx.type==='income';
 const time=tx.date.includes('T')?parseBudgetTransactionDate(tx.date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'';
 const detail=[member?.name||'Семья',category?.label||'Неизвестная категория',time].filter(Boolean).join(' · ');
 const raw=tx.rawNote&&tx.rawNote!==title?tx.rawNote:'';
 return <button type="button" data-drilldown-row={tx.id} onClick={()=>onEdit(tx)} aria-label={`Редактировать операцию: ${title}`}
  className="min-h-[48px] w-full min-w-0 flex items-center justify-between gap-2 py-2 px-1 text-left rounded-lg hover:bg-[var(--terra-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] transition-colors motion-reduce:transition-none">
   <span className="flex items-center gap-2 min-w-0 flex-1">
    <span aria-hidden="true" className="shrink-0"><BrandIcon name={title} brandKey={getMerchantBrandKey(title)} category={category} quiet size="sm" className="w-9 h-9 rounded-xl"/></span>
    <span className="min-w-0 flex-1">
     <span data-drilldown-title className="block text-sm font-semibold text-[var(--terra-ink)] leading-snug [overflow-wrap:anywhere]">{title}</span>
     <span className="block text-xs text-[var(--terra-muted)] leading-snug [overflow-wrap:anywhere]">{detail}</span>
     {raw&&<span className="block text-xs text-[var(--terra-muted)] leading-snug [overflow-wrap:anywhere]">{raw}</span>}
    </span>
   </span>
   <span data-drilldown-amount className={'text-sm font-semibold tabular-nums shrink-0 min-w-0 max-w-[46%] text-right [overflow-wrap:anywhere] '+(income?'text-[var(--terra-primary-text)]':'text-[var(--terra-ink)]')}>{privacy?'•••':(income?'+':'−')+formatBudgetMoney(tx.amount)+'\u00a0₽'}</span>
 </button>;
}
