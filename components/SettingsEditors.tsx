import React,{useEffect,useId,useRef,useState} from 'react';
import {ChevronRight,Pencil,X} from 'lucide-react';
import {parseSettingAmount} from '../utils/settingsValueDraft';
import {budgetTransactionDay,formatBudgetMoney} from '../utils/budgetFinancialMath';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

export const SettingsEditButton=({label,onClick,disabled=false}: {label:string;onClick:()=>void;disabled?:boolean})=><button type="button" className="terra-v62-icon-button" aria-label={label} title={label} disabled={disabled} onClick={onClick}><Pencil size={17} aria-hidden="true"/></button>;
export function SettingsTabs<T extends string>({label,value,items,onChange}:{label:string;value:T;items:readonly {id:T;label:string}[];onChange:(id:T)=>void}){
 return <div role="group" aria-label={label} className="terra-v62-tabs">{items.map(item=><button type="button" key={item.id} aria-pressed={value===item.id} onClick={()=>onChange(item.id)}>{item.label}</button>)}</div>;
}

/** Each draft is local until the existing acknowledged persistence callback resolves. */
export function SettingsValue({label,description,value,suffix='₽',min=-Infinity,max=Infinity,privacy=false,disabled=false,onSave,date,dateLabel,onSaveDate}:{label:string;description?:string;value:number|undefined;suffix?:string;min?:number;max?:number;privacy?:boolean;disabled?:boolean;onSave:(n:number,date?:string)=>Promise<boolean>;date?:string;dateLabel?:string;onSaveDate?:boolean}){
 const [editing,setEditing]=useState(false),[raw,setRaw]=useState(''),[day,setDay]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[base,setBase]=useState<{value:number|undefined;date:string|undefined}>({value,date});
 const pending=useRef(false),input=useRef<HTMLInputElement>(null),trigger=useRef<HTMLButtonElement>(null),wasOpen=useRef(false);
 const id=useId(),today=budgetTransactionDay(new Date().toISOString())??'';
 const stale=editing&&(base.value!==value||base.date!==date);
 const begin=()=>{setBase({value,date});setRaw(value?.toString()??'');setDay(date??today);setError('');setEditing(true);};
 const close=()=>{if(!pending.current){setEditing(false);setError('');}};
 useEffect(()=>{if(editing&&!privacy)input.current?.focus({preventScroll:true});else if(wasOpen.current)trigger.current?.focus({preventScroll:true});wasOpen.current=editing&&!privacy;},[editing,privacy]);
 useEffect(()=>{if(privacy&&!pending.current)setEditing(false);},[privacy,busy]);
 const save=async()=>{
  if(pending.current||disabled||privacy||stale)return;
  const amount=parseSettingAmount(raw,min,max);
  if(amount===null){setError('Проверьте сумму или процент. Допустимо не более двух знаков после запятой.');return;}
  if(onSaveDate&&(!day||budgetTransactionDay(day)!==day||day>today)){setError('Укажите корректную дату не позднее сегодняшней.');return;}
  pending.current=true;setBusy(true);setError('');
  try{if(await onSave(amount,onSaveDate?day:undefined)){setEditing(false);}else setError('Изменение не сохранено. Проверьте подключение.');}
  catch{setError('Изменение не сохранено. Проверьте подключение.');}
  finally{pending.current=false;setBusy(false);}
 };
 return <div className="terra-v62-value" data-setting-value={label}>
  <div className="terra-v62-row">
   <div className="min-w-0 flex-1"><h4>{label}</h4>{description&&<p>{description}</p>}{onSaveDate&&date&&!privacy&&<p>Начальный остаток · {date.split('-').reverse().join('.')}</p>}</div>
   <div className="terra-v62-value-end"><strong className="tabular-nums">{privacy?'••••••':value===undefined?'Не настроен':formatBudgetMoney(value)+(suffix==='%'?' %':' '+suffix)}</strong>
   {!editing&&!privacy&&<button ref={trigger} type="button" className="terra-v62-icon-button" aria-label={'Изменить: '+label} aria-controls={id} aria-expanded={false} onClick={begin} disabled={disabled}><Pencil size={17} aria-hidden="true"/></button>}</div>
  </div>
  {editing&&!privacy&&<form id={id} className="terra-v62-inline-editor" noValidate onSubmit={e=>{e.preventDefault();void save();}} aria-busy={busy} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();close();}}}>
   <label className="terra-v62-field">{label}<input ref={input} aria-label={label} type="text" inputMode="decimal" value={raw} onChange={e=>{setRaw(e.target.value);setError('');}} disabled={busy||disabled} /></label>
   {onSaveDate&&<label className="terra-v62-field">{dateLabel??'Дата начала учёта'}<input type="date" aria-label={dateLabel??'Дата начала учёта'} value={day} max={today} onChange={e=>{setDay(e.target.value);setError('');}} disabled={busy||disabled}/></label>}
   {stale&&!busy&&<p role="alert" className="text-sm text-[var(--terra-offline-text)]">Значение изменилось в другой сессии. Отмените редактирование и откройте его снова.</p>}
   {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
   <div className="terra-v62-actions"><button type="button" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE} onClick={close} disabled={busy}>Отмена</button><button type="submit" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY} disabled={busy||disabled||stale}>{busy?'Сохранение…':'Сохранить'}</button></div>
  </form>}
 </div>;
}

/** Collapsed rows preserve the real editor and its validation; no network action on opening. */
export function SettingsDisclosure({title,description,children,icon,danger=false,disabled=false,testId}:{title:string;description?:React.ReactNode;children:React.ReactNode;icon?:React.ReactNode;danger?:boolean;disabled?:boolean;testId?:string}){
 const [open,setOpen]=useState(false),id=useId(),ref=useRef<HTMLButtonElement>(null);
 return <div className="terra-v62-disclosure" data-testid={testId}>
 <button ref={ref} type="button" className={'terra-v62-row terra-v62-action-row'+(danger?' terra-v62-danger':'')} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)} disabled={disabled}>
  {icon&&<span className="terra-settings-glyph shrink-0" aria-hidden="true">{icon}</span>}<span className="min-w-0 flex-1 text-left"><strong>{title}</strong>{description&&<span className="terra-v62-description">{description}</span>}</span><ChevronRight size={17} className={open?'terra-v62-chevron is-open':'terra-v62-chevron'} aria-hidden="true"/>
 </button>
 <div id={id} hidden={!open} className="terra-v62-disclosure-body">{children}</div>
 </div>;
}
