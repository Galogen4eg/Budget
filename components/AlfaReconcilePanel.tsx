import React,{useState,useRef} from 'react';
import {formatBudgetMoney} from '../utils/budgetFinancialMath';
import {RECONCILE_MAX_PAIRS,reconcileDelta,type AlfaReconcileReport,type AlfaReconcileChoice} from '../utils/alfaStatementReconcile';
import type {Category,Transaction} from '../types';
type Props={categories:Category[];onRead:(file:File)=>Promise<AlfaReconcileReport>;onApply:(choices:AlfaReconcileChoice[])=>Promise<number>;onBusy:(busy:boolean)=>void};
const button='min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border border-[var(--terra-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50';
const money=(n:number)=>formatBudgetMoney(n)+' ₽';
export default function AlfaReconcilePanel({categories,onRead,onApply,onBusy}:Props){
 const [report,setReport]=useState<AlfaReconcileReport|null>(null);
 const [choices,setChoices]=useState<Record<string,'retain'|'duplicate'>>({});
 const [complete,setComplete]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [done,setDone]=useState('');
 const lock=useRef(false);
 const selected=(report?.pairs??[]).flatMap(pair=>choices[pair.duplicate.id]?[{pair,metadata:choices[pair.duplicate.id]}]:[]);
 const category=(id?:string)=>categories.find(c=>c.id===id)?.label??id??'—';
 const describe=(r:Transaction)=>[r.note,category(r.category),r.subcategory,r.payee].filter(Boolean).join(' · ');
 const load=async(file:File)=>{
  if(lock.current)return;lock.current=true;setBusy(true);onBusy(true);setError('');setDone('');setReport(null);setChoices({});setComplete(false);setConfirm(false);
  try{setReport(await onRead(file));}catch(e){setError(e instanceof Error?e.message:'Не удалось сверить выписку.');}
  finally{lock.current=false;setBusy(false);onBusy(false);}
 };
 const select=(id:string,metadata:''|'retain'|'duplicate')=>{
  setConfirm(false);
  setChoices(prev=>{const next={...prev};if(!metadata)delete next[id];else next[id]=metadata;return next;});
 };
 const apply=async()=>{
  if(lock.current||!complete||!selected.length||selected.length>RECONCILE_MAX_PAIRS)return;
  if(!confirm){setConfirm(true);return;}
  lock.current=true;setBusy(true);onBusy(true);setError('');
  try{const count=await onApply(selected);setDone('Сервер подтвердил очистку: '+count+' записей. Для новой проверки загрузите выписку.');}
  catch(e){setError(e instanceof Error?e.message:'Результат записи неизвестен. Проверьте историю.');}
  finally{setReport(null);setChoices({});setComplete(false);setConfirm(false);lock.current=false;setBusy(false);onBusy(false);}
 };
 return <section className="space-y-3 min-w-0" aria-label="Сверка с банковской выпиской">
  <h4 className="font-semibold">Сверка и очистка по выписке Альфа-Банка</h4>
  <p className="text-sm text-[var(--terra-muted)]">Загрузите свежую полную XLSX-выписку по всем учитываемым счетам. Это проверка истории, а не импорт. Пары предлагаются только при точном совпадении одного банковского ID и единственной лишней версии описания.</p>
  <label className="block text-sm font-medium">Банковская выписка XLSX
   <input type="file" accept=".xlsx" disabled={busy} className="block w-full min-h-[44px] mt-1 text-sm" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void load(file);}}/>
  </label>
  {busy&&<p role="status">Проверка данных на сервере…</p>}
  {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)] break-words">{error}</p>}
  {done&&<p role="status" className="text-sm break-words">{done}</p>}
  {report&&<>
   <div className="rounded-xl border border-[var(--terra-border)] p-3 text-sm space-y-1">
    <p>Операций в выписке: {report.statementCount}</p><p>Точных совпадений: {report.exactCount}</p>
    <p>Нет точного ID в истории: {report.missingCount} (не импортируются)</p>
    <p>Пар для сверки: {report.pairs.length} · Неоднозначных записей: {report.ambiguousCount}</p>
   </div>
   {!report.pairs.length?<p role="status" className="text-sm">Нет однозначных пар для очистки.</p>:<>
    <label className="flex items-start gap-2 min-h-[44px] text-sm"><input type="checkbox" checked={complete} disabled={busy} onChange={e=>{setComplete(e.target.checked);setConfirm(false);}}/><span>Подтверждаю, что выписка полная по всем моим учитываемым счетам за даты выбранных операций.</span></label>
    <button type="button" className={button} disabled={busy||!complete} onClick={()=>{setConfirm(false);setChoices(Object.fromEntries(report.pairs.filter(p=>!p.metadataDiff).slice(0,RECONCILE_MAX_PAIRS).map(p=>[p.duplicate.id,'retain'])));}}>Выбрать пары без различий в пользовательских данных</button>
    <div className="space-y-2">{report.pairs.map(pair=><article key={pair.duplicate.id} className="rounded-xl border border-[var(--terra-border)] p-3 space-y-2 break-words [overflow-wrap:anywhere]">
      <p className="text-sm font-semibold">{new Date(pair.retain.date).toLocaleDateString('ru-RU')} · {money(pair.retain.amount)} · {pair.retain.type==='expense'?'Расход':'Доход'}</p>
      <p className="text-xs">Останется (ID из XLSX): {pair.retain.rawNote}<br/>{pair.retain.id}<br/>{describe(pair.retain)}</p>
      <p className="text-xs">К удалению: {pair.duplicate.rawNote}<br/>{pair.duplicate.id}<br/>{describe(pair.duplicate)}</p>
      {pair.metadataDiff&&<p className="text-xs text-[var(--terra-offline-text)]">Пользовательские данные различаются. Выберите, какие оставить.</p>}
      <label className="block text-sm">Действие<select aria-label={'Действие для '+pair.duplicate.id} className="block w-full min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-[var(--terra-surface)] text-sm" value={choices[pair.duplicate.id]??''} disabled={busy||!complete} onChange={e=>select(pair.duplicate.id,e.target.value as ''|'retain'|'duplicate')}>
       <option value="">Не удалять</option><option value="retain">Удалить лишнюю, оставить данные записи из XLSX</option>{pair.metadataDiff&&<option value="duplicate">Удалить лишнюю, перенести её категорию, название, получателя</option>}
      </select></label>
    </article>)}</div>
    <p role="status" className="text-sm font-semibold">Выбрано: {selected.length} · Изменение общего итога операций: {money(reconcileDelta(selected))} (до учёта даты начального остатка)</p>
    {selected.length>RECONCILE_MAX_PAIRS&&<p role="alert">За один раз можно очистить не более {RECONCILE_MAX_PAIRS} пар.</p>}
    {confirm&&<p role="alert" className="text-sm">Будут удалены только выбранные записи. Сохраняемые ID и выбранные пользовательские данные останутся. Отменить удаление нельзя.</p>}
    {confirm&&<button type="button" disabled={busy} className={button} onClick={()=>setConfirm(false)}>Отмена</button>}
    <button type="button" disabled={busy||!complete||!selected.length||selected.length>RECONCILE_MAX_PAIRS} onClick={()=>void apply()} className={button+' w-full bg-[var(--terra-danger-solid)] text-[var(--terra-on-danger)]'}>{confirm?'Подтвердить очистку':'Проверить выбранные записи перед удалением'}</button>
   </>}
  </>}
 </section>;
}
