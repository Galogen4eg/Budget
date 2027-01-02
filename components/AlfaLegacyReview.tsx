import React,{useState} from 'react';
import {formatBudgetMoney} from '../utils/budgetFinancialMath';
import type {AlfaLegacyReviewRow} from '../utils/alfaRowValidation';
/** Read-only: approximate legacy evidence never creates, rewrites or removes a payment. */
export function AlfaLegacyReview({rows,privacy}:{rows:readonly AlfaLegacyReviewRow[];privacy:boolean}){
 const [page,setPage]=useState(0);
 const perPage=20,start=Math.min(page,Math.max(0,Math.ceil(rows.length/perPage)-1))*perPage;
 if(!rows.length)return null;
 return <section aria-label="Сверка с историей" className="rounded-xl border border-[var(--terra-border)] p-3 space-y-2 text-sm">
  <h3 className="font-semibold">Сверить с историей: {rows.length}</h3>
  <p>Эти строки похожи на прежние записи без банковского ID. Они не включены в импорт и не считаются подтверждёнными дублями. Сравните их с историей операций; исходный XLSX остаётся у вас.</p>
  <ul>{rows.slice(start,start+perPage).map((r,i)=><li key={r.id} className="py-1 [overflow-wrap:anywhere]">
   {start+i+1}. {new Date(r.date).toLocaleString('ru-RU')} · {r.note} · {privacy?'•••':(r.type==='expense'?'−':'+')+formatBudgetMoney(r.amount)+' ₽'} · {r.ambiguous?'Неоднозначное совпадение':'Возможное совпадение'}
  </li>)}</ul>
  {rows.length>perPage&&<div className="flex items-center gap-2"><button type="button" className="min-h-[44px] px-3" disabled={!start} onClick={()=>setPage(v=>v-1)}>Назад</button><span>{start+1}–{Math.min(start+perPage,rows.length)} из {rows.length}</span><button type="button" className="min-h-[44px] px-3" disabled={start+perPage>=rows.length} onClick={()=>setPage(v=>v+1)}>Дальше</button></div>}
 </section>;
}
