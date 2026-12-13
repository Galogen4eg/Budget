import { useMoneyDraftGuard } from '../hooks/useMoneyDraftGuard';
import React,{useEffect,useId,useRef,useState} from 'react';
import {ChevronRight,Pencil,X} from 'lucide-react';
import {createPortal} from 'react-dom';
import {motion,useReducedMotion} from 'framer-motion';
import {useModalSurface} from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {TerraDialogHeader,TerraDialogBody} from './TerraDialogParts';
import {parseSettingAmount} from '../utils/settingsValueDraft';
import {budgetTransactionDay,formatBudgetMoney} from '../utils/budgetFinancialMath';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

// React context crosses portals, CSS inheritance does not.
export const SettingsMoneyTheme=React.createContext<'light'|'dark'|undefined>(undefined);

export type SettingsExit=(after?:()=>void)=>void;
export const SettingsDraftExit=React.createContext<React.MutableRefObject<SettingsExit|null>|null>(null);

export const SettingsEditButton=({label,onClick,disabled=false}: {label:string;onClick:()=>void;disabled?:boolean})=><button type="button" className="terra-v62-icon-button" aria-label={label} title={label} disabled={disabled} onClick={onClick}><Pencil size={17} aria-hidden="true"/></button>;
export function SettingsTabs<T extends string>({label,value,items,onChange}:{label:string;value:T;items:readonly {id:NoInfer<T>;label:string}[];onChange:(id:NoInfer<T>)=>void}){
 return <div role="group" aria-label={label} className="terra-v62-tabs">{items.map(item=><button type="button" key={item.id} aria-pressed={value===item.id} onClick={()=>onChange(item.id)}>{item.label}</button>)}</div>;
}

/** Each draft is local until the existing acknowledged persistence callback resolves. */
export function SettingsValue({label,description,value,suffix='₽',min=-Infinity,max=Infinity,privacy=false,disabled=false,onSave,date,dateLabel,onSaveDate,protectDraft=false}:{protectDraft?:boolean;label:string;description?:string;value:number|undefined;suffix?:string;min?:number;max?:number;privacy?:boolean;disabled?:boolean;onSave:(n:number,date?:string)=>Promise<boolean>;date?:string;dateLabel?:string;onSaveDate?:boolean}){
 const [editing,setEditing]=useState(false),[raw,setRaw]=useState(''),[day,setDay]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[base,setBase]=useState<{value:number|undefined;date:string|undefined}>({value,date});
 const pending=useRef(false),input=useRef<HTMLInputElement>(null),trigger=useRef<HTMLButtonElement>(null),wasOpen=useRef(false);
 const id=useId(),today=budgetTransactionDay(new Date().toISOString())??'';
 const stale=editing&&(base.value!==value||base.date!==date);
 const begin=()=>{setBase({value,date});setRaw(value?.toString()??'');setDay(date??today);setError('');setEditing(true);};
 const close=()=>{if(!pending.current){setEditing(false);setError('');}};
 const moneyTheme=React.useContext(SettingsMoneyTheme);
 const exit=React.useContext(SettingsDraftExit);
 const guarded=Boolean(moneyTheme&&protectDraft&&editing&&!privacy);
 const {requestClose,tryLeave,prompt}=useMoneyDraftGuard({
  active:guarded,title:'Не сохранять начальный баланс?',
  snapshot:()=>[raw.replace(',','.'),day],busy:()=>pending.current,onClose:close,
  onResume:()=>input.current?.focus({preventScroll:true})
 });
 // This inline editor has no modal backdrop. Protect the surrounding section controls as well.
 React.useLayoutEffect(()=>{
  if(!guarded||!exit)return;
  const leave:SettingsExit=after=>tryLeave(()=>{close();after?.();});
  exit.current=leave;
  return ()=>{if(exit.current===leave)exit.current=null;};
 });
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
  {editing&&!privacy&&<form id={id} className="terra-v62-inline-editor" noValidate onSubmit={e=>{e.preventDefault();void save();}} aria-busy={busy} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();requestClose();}}}>
   <label className="terra-v62-field">{label}<input ref={input} aria-label={label} type="text" inputMode="decimal" value={raw} onChange={e=>{setRaw(e.target.value);setError('');}} disabled={busy||disabled} /></label>
   {onSaveDate&&<label className="terra-v62-field">{dateLabel??'Дата начала учёта'}<input type="date" aria-label={dateLabel??'Дата начала учёта'} value={day} max={today} onChange={e=>{setDay(e.target.value);setError('');}} disabled={busy||disabled}/></label>}
   {stale&&!busy&&<p role="alert" className="text-sm text-[var(--terra-offline-text)]">Значение изменилось в другой сессии. Отмените редактирование и откройте его снова.</p>}
   {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
   <div className="terra-v62-actions"><button type="button" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE} onClick={requestClose} disabled={busy}>Отмена</button><button type="submit" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY} disabled={busy||disabled||stale}>{busy?'Сохранение…':'Сохранить'}</button></div>
  </form>}
  {prompt}
 </div>;
}

// A form with a draft guard already owns one Back entry.
function SettingsEditorHistory({close}:{close:()=>void}){
 useModalBackHandler(true,close);
 return null;
}

/** Existing focus stack and mobile Back handling, independent of the settings scroll area. */
export function SettingsEditorDialog({title,children,onClose,busy=false,managedBack=false}:{managedBack?:boolean;title:string;children:React.ReactNode;onClose:()=>void;busy?:boolean}){
 const close=()=>{if(!busy)onClose();};
 const moneyTheme=React.useContext(SettingsMoneyTheme);
 const surface=useModalSurface(close);
 const reduced=Boolean(useReducedMotion());
 return createPortal(<div data-terra-settings="editor" data-settings-design="v6.2" className="terra-v62-editor-overlay">
 {!managedBack&&<SettingsEditorHistory close={close}/>}
 <div aria-hidden="true" className="terra-v62-editor-backdrop" onClick={close}/>
 <motion.div {...surface} data-money-settings-dialog={moneyTheme?true:undefined} data-money-theme={moneyTheme} role="dialog" aria-modal="true" aria-label={title} aria-busy={busy} className="terra-v62-editor-dialog" initial={reduced?false:{opacity:0}} animate={{opacity:1}} transition={{duration:reduced?0:0.16,ease:'easeOut'}}>
  <TerraDialogHeader><h3 className="font-headline text-lg font-semibold min-w-0 break-words">{title}</h3><button type="button" className="terra-v62-icon-button" aria-label="Закрыть форму" onClick={close} disabled={busy}><X size={20}/></button></TerraDialogHeader>
  <TerraDialogBody className="terra-settings-editorial terra-v62-dialog-body">{children}</TerraDialogBody>
 </motion.div></div>,document.body);
}
export function SettingsDisclosure({title,description,children,icon,danger=false,disabled=false,busy=false,testId,onClose}:{title:string;description?:React.ReactNode;children:React.ReactNode;icon?:React.ReactNode;danger?:boolean;disabled?:boolean;busy?:boolean;testId?:string;onClose?:()=>void}){
 const [open,setOpen]=useState(false);
 const close=()=>{if(!busy){setOpen(false);onClose?.();}};
 return <div className="terra-v62-disclosure" data-testid={testId}>
 <button type="button" className={'terra-v62-row terra-v62-action-row'+(danger?' terra-v62-danger':'')} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)} disabled={disabled}>
  {icon&&<span className="terra-settings-glyph shrink-0" aria-hidden="true">{icon}</span>}<span className="min-w-0 flex-1 text-left"><strong>{title}</strong>{description&&<span className="terra-v62-description">{description}</span>}</span><ChevronRight size={17} className="terra-v62-chevron" aria-hidden="true"/>
 </button>
 {open&&<SettingsEditorDialog title={title} busy={busy} onClose={close}>{children}</SettingsEditorDialog>}
 </div>;
}
