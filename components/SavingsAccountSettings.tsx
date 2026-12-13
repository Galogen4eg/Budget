import React,{useEffect,useId,useRef,useState} from 'react';
import type {SavingsAccountOpening,SavingsAccountScope} from '../types';
import {assertSavingsAccountOpening,parseSavingsAccountOpening,sameSavingsAccountOpening} from '../utils/savingsAccount';
import {budgetTransactionDay,formatBudgetMoney} from '../utils/budgetFinancialMath';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_PRIMARY,TOOLBAR_ACTION_IDLE} from './filterUiTokens';

type Props={
 scope:SavingsAccountScope;
 opening:SavingsAccountOpening|null|undefined;
 disabled:boolean;
 privacy:boolean;
 onSave:(expected:SavingsAccountOpening|null|undefined,next:SavingsAccountOpening)=>Promise<void>;
};

export default function SavingsAccountSettings({scope,opening,disabled,privacy,onSave}:Props){
 const today=budgetTransactionDay(new Date().toISOString())??'';
 const [base,setBase]=useState(opening);
 const [amount,setAmount]=useState(opening?.amount.toString()??'');
 const [date,setDate]=useState(opening?.date??today);
 const [dirty,setDirty]=useState(false);
 const [editing,setEditing]=useState(false);
 const formId=useId();
 const amountRef=useRef<HTMLInputElement>(null);
 const editRef=useRef<HTMLButtonElement>(null);
 const wasEditing=useRef(false);
 const [busy,setBusy]=useState(false);
 const pending=useRef(false);
 const [error,setError]=useState('');
 const [status,setStatus]=useState('');
 const reload=()=>{setBase(opening);setAmount(opening?.amount.toString()??'');setDate(opening?.date??today);setDirty(false);setError('');setStatus('');};
 useEffect(()=>{
  if(!dirty&&!busy){setBase(opening);setAmount(opening?.amount.toString()??'');setDate(opening?.date??today);}
 },[opening?.amount,opening?.date,today,dirty,busy]);
 useEffect(()=>{
  if(privacy){wasEditing.current=false;return;}
  if(editing&&!disabled&&!wasEditing.current)amountRef.current?.focus({preventScroll:true});
  if(!editing&&wasEditing.current)editRef.current?.focus({preventScroll:true});
  wasEditing.current=editing;
 },[editing,privacy,disabled]);
 const stale=dirty&&!sameSavingsAccountOpening(base,opening);
 const parsed=parseSavingsAccountOpening(amount,date);
 const changed=dirty&&(!parsed||!sameSavingsAccountOpening(base,parsed));
 const save=async()=>{
  if(pending.current||disabled||privacy||stale||!changed)return;
  const next=parseSavingsAccountOpening(amount,date);
  try{
   if(!next)throw new Error('Введите неотрицательную сумму с точностью до копейки и дату.');
   assertSavingsAccountOpening(next,today);
  }catch(e){setError(e instanceof Error?e.message:'Проверьте значения');return;}
  pending.current=true;setBusy(true);setError('');setStatus('');
  try{
   await onSave(base,next!);
   setBase(next);setDirty(false);setEditing(false);setStatus('Начальный остаток сохранён.');
  }catch(e){
   setError(e instanceof Error?e.message:'Не удалось сохранить остаток. Повторите попытку.');
  }finally{pending.current=false;setBusy(false);}
 };
 const edit=()=>{setDirty(true);setError('');setStatus('');};
 const title=scope==='personal'?'Личный накопительный счёт':'Общий накопительный счёт';
 const dateLabel=opening?.date?.split('-').reverse().join('.');
 const begin=()=>{reload();setEditing(true);};
 const cancel=()=>{reload();setEditing(false);};
 return <div data-testid="savings-account-settings" data-account-scope={scope} role="group" aria-label={title} className="terra-savings-account min-w-0">
  <div className="terra-savings-summary">
   <div className="min-w-0">
    <h4 className="text-sm font-semibold text-[var(--terra-ink)] break-words">{title}</h4>
    <p className="text-xs text-[var(--terra-muted)]">{privacy?'Суммы скрыты':opening?'Начальный остаток · '+dateLabel:'Начальный остаток не задан'}</p>
   </div>
   <div className="terra-savings-value min-w-0">
    <span data-testid="savings-account-opening-summary" className="font-headline text-base font-semibold tabular-nums [overflow-wrap:anywhere]">{privacy?'••••••':opening?formatBudgetMoney(opening.amount)+' ₽':'Не настроен'}</span>
    {!privacy&&!editing&&!disabled&&<button ref={editRef} type="button" data-testid="savings-account-edit" aria-controls={formId} aria-expanded={false} onClick={begin} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>{opening?'Изменить':'Настроить'}</button>}
   </div>
  </div>
  {status&&!privacy&&<p role="status" className="text-sm text-[var(--terra-primary-text)]">{status}</p>}
  <div id={formId} hidden={!editing||privacy}>
   {editing&&!privacy&&<form noValidate onKeyDown={event=>{
     if(event.key!=='Escape'||event.nativeEvent.isComposing)return;
     event.preventDefault();event.stopPropagation();
     if(!busy&&!pending.current)cancel();
    }} onSubmit={event=>{event.preventDefault();void save();}} className="terra-savings-editor" aria-busy={busy}>
    <div className="terra-settings-field-grid grid">
     <label className="block min-w-0 space-y-1 text-sm font-medium">
      <span>Начальный остаток, ₽</span>
      <input ref={amountRef} aria-label="Начальный остаток накопительного счёта" aria-invalid={Boolean(error)||undefined} aria-describedby={formId+'-hint'} type="text" inputMode="decimal" autoComplete="off" disabled={disabled||busy} value={amount} placeholder="0,00" onChange={e=>{setAmount(e.target.value);edit();}}
       className="block w-full min-w-0 min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-transparent px-3 text-sm tabular-nums focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"/>
     </label>
     <label className="block min-w-0 space-y-1 text-sm font-medium">
      <span>Дата начального остатка</span>
      <input lang="ru" aria-label="Дата начального остатка накопительного счёта" aria-invalid={Boolean(error)||undefined} aria-describedby={formId+'-hint'} type="date" disabled={disabled||busy} max={today} value={date} onChange={e=>{setDate(e.target.value);edit();}}
       className="block w-full min-w-0 min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-transparent px-3 text-sm focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"/>
     </label>
    </div>
    <p id={formId+'-hint'} className="text-xs text-[var(--terra-muted)]">Сумма на начало выбранного дня, до переводов за этот день. Более ранние операции уже входят в остаток.</p>
    {stale&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">Остаток изменён в другой сессии. Загрузите сохранённые значения.</p>}
    {!stale&&error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
    <div className="terra-savings-actions">
     <button type="submit" disabled={disabled||busy||stale||!changed} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}>{busy?'Сохранение…':'Сохранить остаток'}</button>
     {stale?<button type="button" disabled={busy} onClick={reload} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>Загрузить сохранённое</button>:null}
     <button type="button" disabled={busy} onClick={cancel} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>Отмена</button>
    </div>
   </form>}
  </div>
 </div>;
}
