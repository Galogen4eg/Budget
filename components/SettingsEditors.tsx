import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import {NoOrphanMoney} from './NoOrphanMoney';
import React,{useEffect,useId,useRef,useState} from 'react';
import {ChevronRight,Pencil,X} from 'lucide-react';
import {createPortal} from 'react-dom';
import {motion,AnimatePresence} from 'framer-motion';

import {useModalSurface} from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {TerraDialogHeader,TerraDialogBody} from './TerraDialogParts';
import {parseSettingAmount} from '../utils/settingsValueDraft';
import {budgetTransactionDay,formatBudgetMoney} from '../utils/budgetFinancialMath';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

export const SettingsEditButton=({label,onClick,disabled=false}: {label:string;onClick:()=>void;disabled?:boolean})=><button type="button" className="terra-v62-icon-button" aria-label={label} title={label} disabled={disabled} onClick={onClick}><Pencil size={17} aria-hidden="true"/></button>;
export function SettingsTabs<T extends string>({label,value,items,onChange}:{label:string;value:T;items:readonly {id:NoInfer<T>;label:string}[];onChange:(id:NoInfer<T>)=>void}){
 return <div role="group" aria-label={label} className="terra-v62-tabs">{items.map(item=><button type="button" key={item.id} aria-pressed={value===item.id} onClick={()=>onChange(item.id)}>{item.label}</button>)}</div>;
}

/** Each draft is local until the existing acknowledged persistence callback resolves. */
export function SettingsValue({label,description,value,suffix='₽',min=-Infinity,max=Infinity,privacy=false,disabled=false,onSave,date,dateLabel,onSaveDate,valueTestId}:{label:string;description?:string;value:number|undefined;valueTestId?:string;suffix?:string;min?:number;max?:number;privacy?:boolean;disabled?:boolean;onSave:(n:number,date?:string)=>Promise<boolean>;date?:string;dateLabel?:string;onSaveDate?:boolean}){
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
   <div className="terra-v62-value-end"><strong className="tabular-nums" data-testid={valueTestId}>{privacy?'••••••':value===undefined?'Не настроен':valueTestId&&suffix==='₽'?<NoOrphanMoney formatted={formatBudgetMoney(value)}/>:formatBudgetMoney(value)+(suffix==='%'?' %':' '+suffix)}</strong>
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

/** Existing focus stack and mobile Back handling, independent of the settings scroll area. */
type SettingsEditorProps={title:string;children:React.ReactNode;onClose:()=>void;busy?:boolean;solis?:boolean};
export function SettingsEditorDialog(props:SettingsEditorProps){
 return <SolisModalVisit>{phase=><SettingsEditorContents {...props} {...phase}/>}</SolisModalVisit>;
}
function SettingsEditorContents({title,children,onClose,busy=false,present,onMotionExit}:SettingsEditorProps & ModalVisitPhase){
 const close=()=>{if(!busy)onClose();};
 const surface=useModalSurface(close,{enabled:present});
 useModalBackHandler(present,close);
 const pose=useSolisModalMotion(present,onMotionExit,surface.ref);
 return createPortal(<div data-solis-portal="true" data-solis-overlay-present={present} aria-hidden={!present||undefined} {...(!present?{inert:''}:{})} data-terra-settings="editor" data-warm-settings="true" data-settings-design="v6.2" className={'terra-v62-editor-overlay'+(!present?' pointer-events-none':'')}>
 <motion.div aria-hidden="true" className="terra-v62-editor-backdrop" initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={present?close:undefined}/>
 <motion.div {...surface} role={present?'dialog':undefined} aria-modal={present?'true':undefined} aria-label={present?title:undefined} aria-busy={present?busy:undefined} data-solis-modal-surface="settings-editor" className="terra-v62-editor-dialog" initial={pose.reduced?false:pose.closedPose} animate={pose.panel} style={pose.closedHeight?{height:pose.closedHeight}:undefined}>
  {present&&<><TerraDialogHeader><h3 className="font-headline text-lg font-semibold min-w-0 break-words">{title}</h3><button type="button" className="terra-v62-icon-button" aria-label="Закрыть форму" onClick={close} disabled={busy}><X size={20}/></button></TerraDialogHeader>
  <TerraDialogBody className="terra-settings-editorial terra-v62-dialog-body">{children}</TerraDialogBody></>}
 </motion.div></div>,document.body);
}
export function SettingsDisclosure({title,description,children,icon,danger=false,disabled=false,busy=false,testId,onClose}:{title:string;description?:React.ReactNode;children:React.ReactNode;icon?:React.ReactNode;danger?:boolean;disabled?:boolean;busy?:boolean;testId?:string;onClose?:()=>void}){
 const [open,setOpen]=useState(false);
 const close=()=>{if(!busy){setOpen(false);onClose?.();}};
 return <div className="terra-v62-disclosure" data-testid={testId}>
 <button type="button" className={'terra-v62-row terra-v62-action-row'+(danger?' terra-v62-danger':'')} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)} disabled={disabled}>
  {icon&&<span className="terra-settings-glyph shrink-0" aria-hidden="true">{icon}</span>}<span className="min-w-0 flex-1 text-left"><strong>{title}</strong>{description&&<span className="terra-v62-description">{description}</span>}</span><ChevronRight size={17} className="terra-v62-chevron" aria-hidden="true"/>
 </button>
 <AnimatePresence>{open&&<SettingsEditorDialog title={title} busy={busy} onClose={close}>{children}</SettingsEditorDialog>}</AnimatePresence>
 </div>;
}
