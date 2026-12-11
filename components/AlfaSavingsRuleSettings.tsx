import React,{useEffect,useRef,useState} from 'react';
import {readAlfaSavingsRule,saveAlfaSavingsRule} from '../utils/alfaSavingsRuleStore';
import type {AlfaSavingsRule} from '../utils/alfaSavingsRule';
import type {SavingsAccountScope} from '../types';
const button='min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border border-[var(--terra-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50';
export function AlfaSavingsRuleSettings({uid,familyId}:{uid:string;familyId:string}){
 const [rule,setRule]=useState<AlfaSavingsRule|null>(null),[ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [account,setAccount]=useState(''),[scope,setScope]=useState<SavingsAccountScope>('personal'),[confirmed,setConfirmed]=useState(false),[editing,setEditing]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false),active=useRef(false);
 useEffect(()=>{
  active.current=true;setReady(false);
  readAlfaSavingsRule(familyId,uid).then(value=>{if(active.current){setRule(value?.rule??null);setScope(value?.rule.scope??'personal');setReady(true);}}).catch(()=>{if(active.current)setError('Не удалось загрузить настройку переводов.');});
  return()=>{active.current=false;};
 },[uid,familyId]);
 const save=async(remove=false)=>{
  if(lock.current||!ready||!remove&&(!confirmed||!/^\d{20}$/.test(account.replace(/\s/g,''))))return;
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{
   const next=await saveAlfaSavingsRule(familyId,uid,rule,remove?null:account,scope);
   if(active.current){setRule(next);setAccount('');setEditing(false);setConfirmed(false);setMessage(next?'Правило сохранено. Будущие подходящие операции будут учитываться автоматически.':'Автоматический учёт отключён.');}
  }catch(e){if(active.current)setError(e instanceof Error?e.message:'Не удалось сохранить правило.');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 };
 return <details className="rounded-xl border border-[var(--terra-border)] p-3 space-y-3 text-sm">
  <summary className="cursor-pointer min-h-[44px] font-semibold">Переводы на накопительный счёт {ready?(rule?'· настроено':'· не настроено'):''}</summary>
  <p>Альфа-Банк указывает «Между своими счетами», но не сообщает второй счёт. Правило применяется только к новой полной выписке с одного подтверждённого основного счёта. Оно не меняет ранее сохранённую историю.</p>
  {rule&&<p>Основной счёт •••• {rule.accountSuffix} → {rule.scope==='personal'?'личный':'общий'} накопительный. Оба направления учитываются как внутренний перевод.</p>}
  {ready&&!editing&&<div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>{setEditing(true);setConfirmed(false);setMessage('');}}>{rule?'Изменить правило':'Настроить автоматический учёт'}</button>{rule&&<button type="button" className={button} disabled={busy} onClick={()=>void save(true)}>Отключить правило</button>}</div>}
  {editing&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();void save();}}>
   <label className="block space-y-1">Номер основного банковского счёта (20 цифр)<input type="text" inputMode="numeric" autoComplete="off" maxLength={26} className="block w-full min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-transparent px-3" value={account} onChange={e=>{setAccount(e.target.value);setConfirmed(false);}} disabled={busy}/></label>
   <p className="text-xs text-[var(--terra-muted)]">Сохраняются только хеш номера и последние четыре цифры. Номер карты не подходит.</p>
   <label className="block space-y-1">Накопительный счёт<select aria-label="Накопительный счёт" value={scope} onChange={e=>{setScope(e.target.value as SavingsAccountScope);setConfirmed(false);}} disabled={busy} className="block w-full min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-[var(--terra-surface)] px-3"><option value="personal">Личный</option><option value="shared">Общий</option></select></label>
   <label className="flex gap-2 items-start min-h-[44px]"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>Подтверждаю, что все операции «Между своими счетами» по этому основному счёту относятся только к выбранному накопительному счёту. Если использую другие собственные счета, оставлю ручную сверку.</span></label>
   <div className="flex flex-wrap gap-2"><button type="submit" className={button+' bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]'} disabled={busy||!confirmed||!/^\d{20}$/.test(account.replace(/\s/g,''))}>Сохранить правило</button><button type="button" className={button} disabled={busy} onClick={()=>{setEditing(false);setAccount('');setConfirmed(false);}}>Отмена</button></div>
  </form>}
  {error&&<p role="alert" className="text-[var(--terra-danger-text)]">{error}</p>}
  {message&&<p role="status">{message}</p>}
 </details>;
}
