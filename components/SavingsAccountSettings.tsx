import React,{useEffect,useRef,useState} from 'react';
import type {SavingsAccountOpening,SavingsAccountScope} from '../types';
import {assertSavingsAccountOpening,parseSavingsAccountOpening,sameSavingsAccountOpening} from '../utils/savingsAccount';
import {budgetTransactionDay} from '../utils/budgetFinancialMath';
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
 const [busy,setBusy]=useState(false);
 const pending=useRef(false);
 const [error,setError]=useState('');
 const [status,setStatus]=useState('');
 const reload=()=>{setBase(opening);setAmount(opening?.amount.toString()??'');setDate(opening?.date??today);setDirty(false);setError('');setStatus('');};
 useEffect(()=>{
  if(!dirty&&!busy){setBase(opening);setAmount(opening?.amount.toString()??'');setDate(opening?.date??today);}
 },[opening?.amount,opening?.date,today,dirty,busy]);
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
   setBase(next);setDirty(false);setStatus('Начальный остаток сохранён.');
  }catch(e){
   setError(e instanceof Error?e.message:'Не удалось сохранить остаток. Повторите попытку.');
  }finally{pending.current=false;setBusy(false);}
 };
 const edit=()=>{setDirty(true);setError('');setStatus('');};
 return <section data-testid="savings-account-settings" data-account-scope={scope} aria-label="Накопительный счёт" className="terra-settings-group space-y-3">
  <div>
   <h3 className="text-base font-semibold">Накопительный счёт</h3>
   <p className="text-sm text-[var(--terra-muted)]">{scope==='personal'?'Личные накопления без обязательной цели.':'Общие накопления без обязательной цели.'}</p>
  </div>
  {privacy?<p className="text-sm text-[var(--terra-muted)]" role="status">Суммы скрыты. Чтобы изменить остаток, отключите приватность.</p>:<>
   <div className="terra-settings-field-grid grid gap-2">
    <label className="block min-w-0 space-y-1 text-sm font-medium">
     <span>Начальный остаток, ₽</span>
     <input aria-label="Начальный остаток накопительного счёта" aria-invalid={Boolean(error)||undefined} type="text" inputMode="decimal" autoComplete="off" disabled={disabled||busy} value={amount} placeholder="Не задан" onChange={e=>{setAmount(e.target.value);edit();}}
      className="block w-full min-w-0 min-h-[44px] rounded-xl border border-[var(--terra-border)] bg-transparent px-3 text-sm tabular-nums focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"/>
    </label>
    <label className="block min-w-0 space-y-1 text-sm font-medium">
     <span>Дата начального остатка</span>
     <input aria-label="Дата начального остатка накопительного счёта" aria-invalid={Boolean(error)||undefined} type="date" disabled={disabled||busy} max={today} value={date} onChange={e=>{setDate(e.target.value);edit();}}
      className="block w-full min-w-0 min-h-[44px] rounded-xl border border-[var(--terra-border)] bg-transparent px-3 text-sm focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"/>
    </label>
   </div>
   <p className="text-xs text-[var(--terra-muted)]">Укажите сумму на начало выбранного дня, до переводов за этот день. Операции до указанной даты уже входят в остаток.</p>
   {disabled&&<p role="status" className="text-sm text-[var(--terra-muted)]">Дождитесь подключения и загрузки бюджета.</p>}
   {stale&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">Остаток изменён в другой сессии. Загрузите сохранённые значения.</p>}
   {!stale&&error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
   {status&&<p role="status" className="text-sm text-[var(--terra-primary-text)]">{status}</p>}
   <div className="flex flex-wrap items-center gap-2">
    <button type="button" disabled={disabled||busy||stale||!changed} onClick={()=>void save()} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}>{busy?'Сохранение…':'Сохранить остаток'}</button>
    {dirty&&<button type="button" disabled={busy} onClick={reload} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>{stale?'Загрузить сохранённое':'Отменить изменения'}</button>}
   </div>
  </>}
 </section>;
}
