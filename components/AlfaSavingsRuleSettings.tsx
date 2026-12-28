import React,{useEffect,useRef,useState} from 'react';
import {Wallet,PiggyBank,Plus,Trash2} from 'lucide-react';
import {readAlfaBankAccountSettings,saveAlfaBankAccountSettings} from '../utils/alfaSavingsRuleStore';
import {alfaAccountIdentity,isAlfaSavingsEnabled,MAX_ALFA_SAVINGS_ACCOUNTS,type AlfaBankAccountIdentity,type AlfaSavingsRule} from '../utils/alfaSavingsRule';
import type {SavingsAccountScope} from '../types';
import {useSettingsEditorFocus} from '../hooks/useSettingsEditorFocus';

const button='min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border border-[var(--terra-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50';
const field='block w-full min-w-0 min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-[var(--terra-surface)] px-3';
const validNumber=(value:string)=>/^\d{20}$/.test(value.replace(/\s/g,''));
const mask=(account:AlfaBankAccountIdentity)=>'•••• '+account.accountSuffix;
export function AlfaSavingsRuleSettings({uid,familyId,sharedAllowed,disabled=false}:{uid:string;familyId:string;sharedAllowed:boolean;disabled?:boolean}){
 const [rule,setRule]=useState<AlfaSavingsRule|null>(null),[ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [editing,setEditing]=useState(false),[main,setMain]=useState(''),[newAccount,setNewAccount]=useState(''),[addOpen,setAddOpen]=useState(false);
 const [savings,setSavings]=useState<AlfaBankAccountIdentity[]>([]),[scope,setScope]=useState<SavingsAccountScope>('personal'),[enabled,setEnabled]=useState(false),[confirmed,setConfirmed]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false),active=useRef(false);
 const mainFocus=useSettingsEditorFocus<HTMLInputElement>(editing);
 const addFocus=useSettingsEditorFocus<HTMLInputElement>(editing&&addOpen);
 const errorId=React.useId();
 useEffect(()=>{
  if(error&&addOpen&&!busy)addFocus.field.current?.focus();
 },[error,addOpen,busy,addFocus.field]);
 const cancelAdd=()=>{setAddOpen(false);setNewAccount('');setError('');};
 const cancelEdit=()=>{setEditing(false);setMain('');setNewAccount('');setConfirmed(false);setError('');};
 useEffect(()=>{
  active.current=true;let current=true;setReady(false);setError('');setEditing(false);setRule(null);
  readAlfaBankAccountSettings(familyId,uid).then(value=>{if(current){setRule(value?.rule??null);setReady(true);}}).catch(()=>{if(current)setError('Не удалось загрузить банковские счета. Откройте раздел заново.');});
  return()=>{current=false;active.current=false;};
 },[uid,familyId]);
 const begin=()=>{
  setMain('');setNewAccount('');setAddOpen(false);setSavings(rule?.savingsAccounts??[]);
  setScope(sharedAllowed?(rule?.scope??'personal'):'personal');setEnabled(rule?isAlfaSavingsEnabled(rule):true);setConfirmed(false);setEditing(true);setMessage('');setError('');
 };
 const add=async()=>{
  if(lock.current||disabled||!editing||!validNumber(newAccount)||savings.length>=MAX_ALFA_SAVINGS_ACCOUNTS)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const identity=await alfaAccountIdentity(uid,newAccount);
   const primary=main?await alfaAccountIdentity(uid,main):rule;
   if(identity.accountHash===primary?.accountHash||savings.some(a=>a.accountHash===identity.accountHash))throw new Error('Этот счёт уже добавлен.');
   if(active.current){setSavings(prev=>[...prev,identity]);setNewAccount('');setAddOpen(false);setConfirmed(false);}
  }catch(e){if(active.current)setError(e instanceof Error?e.message:'Не удалось добавить счёт.');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 };
 const save=async()=>{
  if(lock.current||disabled||!ready||!editing||(!rule&&!validNumber(main))||main&&!validNumber(main)||enabled&&(!confirmed||savings.length===0)||addOpen||!sharedAllowed&&scope==='shared')return;
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{
   const primary=main?await alfaAccountIdentity(uid,main):rule;
   if(!primary)throw new Error('Укажите основной счёт.');
   if(savings.some(a=>a.accountHash===primary.accountHash))throw new Error('Основной счёт не может быть накопительным.');
   const next=await saveAlfaBankAccountSettings(familyId,uid,rule,{familyId,accountHash:primary.accountHash,accountSuffix:primary.accountSuffix,scope,enabled,savingsAccounts:savings});
   if(active.current){setRule(next);setMain('');setNewAccount('');setEditing(false);setConfirmed(false);setMessage('Банковские счета сохранены. История и остатки не изменены.');}
  }catch(e){if(active.current)setError(e instanceof Error?e.message:'Не удалось сохранить банковские счета.');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 };
 const editable=ready&&!disabled&&!busy;
 const canSave=editable&&(Boolean(rule)||validNumber(main))&&(!main||validNumber(main))&&(!enabled||confirmed&&savings.length>0)&&!addOpen;
 const legacy=rule&&rule.savingsAccounts===undefined;
 return <div className="terra-settings-stack" data-testid="alfa-bank-accounts">
  <p className="terra-v62-lead">Один основной счёт и несколько накопительных. Все накопительные счета учитываются в одном остатке Budget.</p>
  {!ready&&!error&&<p role="status" className="text-sm text-[var(--terra-muted)]">Загрузка банковских счетов…</p>}
  {disabled&&<p role="status" className="text-sm text-[var(--terra-muted)]">Дождитесь загрузки бюджета и подключения к сети. Для настройки отключите приватность.</p>}
  {ready&&!editing&&<>
   <section aria-label="Список банковских счетов" className="terra-settings-group">
    <h3>Альфа-Банк</h3>
    {rule?<div className="divide-y divide-[var(--terra-border)]">
     <div className="flex items-center gap-3 min-h-[56px] py-2"><Wallet size={21} className="shrink-0 text-[var(--terra-muted)]" aria-hidden="true"/><div className="min-w-0 flex-1"><p className="font-semibold">Основной счёт</p><p className="text-sm text-[var(--terra-muted)]">{mask(rule)} · доступный баланс</p></div></div>
     {(rule.savingsAccounts??[]).map((a,i)=><div key={a.accountHash} className="flex items-center gap-3 min-h-[56px] py-2"><PiggyBank size={21} className="shrink-0 text-[var(--terra-muted)]" aria-hidden="true"/><div className="min-w-0"><p className="font-semibold">Накопительный счёт {i+1}</p><p className="text-sm text-[var(--terra-muted)]">{mask(a)} · общие накопления</p></div></div>)}
     {legacy&&<p className="py-3 text-sm text-[var(--terra-muted)]">Действует прежнее правило. Добавьте номера накопительных счетов, чтобы защитить импорт от повторного учёта второй стороны перевода.</p>}
     {!legacy&&!rule.savingsAccounts?.length&&<p className="py-3 text-sm text-[var(--terra-muted)]">Накопительные счета не добавлены.</p>}
    </div>:<p className="text-sm text-[var(--terra-muted)]">Банковские счета ещё не настроены.</p>}
    <button type="button" disabled={!editable} className={button+' self-start'} ref={mainFocus.trigger} onClick={begin}>{rule?'Изменить счета и правило':'Настроить банковские счета'}</button>
   </section>
   <section className="terra-settings-group"><h3>Автоматический учёт внутренних переводов</h3><p className="font-medium">{rule&&isAlfaSavingsEnabled(rule)?'Включён':'Выключен'}</p>{rule&&<p className="text-sm text-[var(--terra-muted)]">Накопления: {rule.scope==='personal'?'личный остаток':'семейный остаток'}.</p>}</section>
  </>}
  {ready&&editing&&<form className="terra-settings-stack" onKeyDown={event=>{
   if(event.key!=='Escape'||event.nativeEvent.isComposing)return;
   event.preventDefault(); event.stopPropagation();
   if(!busy&&!lock.current){if(addOpen)cancelAdd();else cancelEdit();}
  }} onSubmit={e=>{e.preventDefault();void save();}}>
   <section className="terra-settings-group" aria-label="Основной счёт">
    <h3>Основной счёт</h3>
    {rule&&<p className="text-sm text-[var(--terra-muted)]">Сохранённый номер: {mask(rule)}. Оставьте поле пустым, чтобы сохранить его.</p>}
    <label className="block space-y-1 text-sm">Номер основного банковского счёта (20 цифр)<input ref={mainFocus.field} type="text" inputMode="numeric" autoComplete="off" maxLength={26} className={field} value={main} onChange={e=>{setMain(e.target.value);setConfirmed(false);}} disabled={!editable}/></label>
   </section>
   <section className="terra-settings-group" aria-label="Накопительные счета">
    <h3>Накопительные счета</h3>
    {savings.map((a,i)=><div key={a.accountHash} className="flex items-center justify-between gap-2 min-h-[48px]"><div className="flex min-w-0 items-center gap-2"><PiggyBank size={20} className="shrink-0" aria-hidden="true"/><span className="text-sm">Накопительный {i+1} · {mask(a)}</span></div><button type="button" aria-label={'Убрать накопительный счёт '+(i+1)} disabled={!editable} className={button+' shrink-0 min-w-[44px]'} onClick={()=>{setSavings(prev=>prev.filter(x=>x.accountHash!==a.accountHash));setConfirmed(false);}}><Trash2 size={16} aria-hidden="true"/></button></div>)}
    {!addOpen&&<button ref={addFocus.trigger} type="button" disabled={!editable||savings.length>=MAX_ALFA_SAVINGS_ACCOUNTS} className={button+' flex items-center justify-center gap-2'} onClick={()=>{setAddOpen(true);setError('');}}><Plus size={17} aria-hidden="true"/>Добавить накопительный счёт</button>}
    {addOpen&&<div className="space-y-2">
     <label className="block space-y-1 text-sm">Номер накопительного счёта (20 цифр)<input ref={addFocus.field} aria-invalid={Boolean(error)||undefined} aria-describedby={error?errorId:undefined} className={field} type="text" inputMode="numeric" maxLength={26} autoComplete="off" value={newAccount} disabled={!editable} onChange={e=>{setNewAccount(e.target.value);setError('');}}/></label>
     {error&&<p id={errorId} role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
     <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={!editable||!validNumber(newAccount)} onClick={()=>void add()}>Добавить счёт</button><button type="button" className={button} disabled={!editable} onClick={cancelAdd}>Отмена добавления</button></div>
    </div>}
    <p className="text-xs text-[var(--terra-muted)]">Сохраняются хеши номеров и последние четыре цифры, не полные номера счетов. Остатки отдельных счетов не ведутся.</p>
   </section>
   <section className="terra-settings-group">
    <h3>Учёт внутренних переводов</h3>
    <label className="flex gap-3 items-start min-h-[44px] text-sm"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={enabled} disabled={!editable} onChange={e=>{setEnabled(e.target.checked);setConfirmed(false);}}/><span className="font-medium">Автоматически учитывать переводы между своими счетами</span></label>
    <label className="block space-y-1 text-sm">Общий остаток накоплений<select aria-label="Общий остаток накоплений" value={scope} className={field} disabled={!editable} onChange={e=>{setScope(e.target.value as SavingsAccountScope);setConfirmed(false);}}><option value="personal">Личный</option>{sharedAllowed&&<option value="shared">Семейный</option>}</select></label>
    {enabled&&<label className="flex gap-3 items-start min-h-[44px] text-sm"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={confirmed} disabled={!editable} onChange={e=>setConfirmed(e.target.checked)}/><span>Подтверждаю, что все операции «Между своими счетами» в выписке основного счёта относятся только к перечисленным накопительным счетам.</span></label>}
    <p className="text-sm text-[var(--terra-muted)]">Банк не показывает второй счёт. Если есть другие собственные счета, выключите автоматический учёт. Импортируйте выписку только основного счёта: выписки зарегистрированных накопительных счетов блокируются, чтобы не записывать переводы дважды. Переводы внутри накоплений не меняют общий остаток. Проценты на накопления автоматически не импортируются с этих счетов.</p>
    {enabled&&savings.length===0&&<p className="text-sm text-[var(--terra-muted)]">Добавьте хотя бы один накопительный счёт.</p>}
    <div className="flex flex-wrap gap-2"><button type="submit" className={button+' bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]'} disabled={!canSave}>Сохранить банковские счета</button><button type="button" className={button} disabled={busy} onClick={cancelEdit}>Отмена</button></div>
   </section>
  </form>}
  {error&&!(editing&&addOpen)&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
  {message&&<p role="status" className="text-sm">{message}</p>}
  <p className="text-sm text-[var(--terra-muted)]">Начальный остаток всех накоплений настраивается в разделе «Счета и остатки». Сохранение списка не пересчитывает историю операций.</p>
 </div>;
}
