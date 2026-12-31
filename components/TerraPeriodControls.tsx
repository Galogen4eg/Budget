import React from 'react';
import {AnimatePresence} from 'framer-motion';
import SolisPopoverFrame from './SolisPopoverFrame';
import {ChevronLeft,ChevronRight,ChevronDown} from 'lucide-react';
import {TerraIconButton} from './TerraIconButton';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,FILTER_CHIP_ACTIVE} from './filterUiTokens';

export function TerraPeriodStepButton({direction,label,onClick,tone='quiet'}:{direction:-1|1;label?:string;onClick:()=>void;tone?:'quiet'|'idle'}){
 const Icon=direction===-1?ChevronLeft:ChevronRight;
 return <TerraIconButton label={label??(direction===-1?'Предыдущий месяц':'Следующий месяц')} onClick={onClick} tone={tone}><Icon size={18} aria-hidden="true"/></TerraIconButton>;
}

type MonthOption={key:string;label:string;selected:boolean;onSelect:()=>void};
type PickerProps={label:string;testId:string;controlsId:string;open:boolean;setOpen:(open:boolean)=>void;onPrevious:()=>void;onNext:()=>void;onCurrent:()=>void;options?:MonthOption[]};

/** Shared mobile presentation. The section owns its date, options and navigation callbacks. */
export function TerraMobileMonthPicker({label,testId,controlsId,open,setOpen,onPrevious,onNext,onCurrent,options}:PickerProps){
 const trigger=React.useRef<HTMLButtonElement>(null);
 const close=()=>{setOpen(false);trigger.current?.focus({preventScroll:true});};
 const choose=(action:()=>void)=>{action();close();};
 return <div className="terra-editorial-month-selector" data-testid={testId} data-open={open} onKeyDown={e=>{if(e.key==='Escape'&&open){e.stopPropagation();close();}}}>
  <button ref={trigger} type="button" onClick={()=>setOpen(!open)} aria-label={'Выбрать месяц: '+label} aria-expanded={open} aria-controls={controlsId} className={TOOLBAR_ACTION+' terra-editorial-quiet terra-press'}>
   <span className="min-w-0 truncate capitalize">{label}</span><ChevronDown size={16} aria-hidden="true"/>
  </button>
  {open&&<div className="terra-editorial-dismiss" onClick={close} aria-hidden="true"/>}
  <AnimatePresence>{open&&<SolisPopoverFrame key="month-options" id={controlsId} label="Доступные месяцы" className="terra-editorial-month-menu bg-[var(--terra-surface)] border border-[var(--terra-border)] rounded-xl p-2 space-y-2">
    <div className="flex items-center justify-between gap-2">
     <TerraPeriodStepButton direction={-1} onClick={onPrevious} tone="idle"/>
     <span className="min-w-0 text-center text-sm font-semibold text-[var(--terra-ink)] capitalize">{label}</span>
     <TerraPeriodStepButton direction={1} onClick={onNext} tone="idle"/>
    </div>
    {!!options?.length&&<div className="max-h-48 overflow-y-auto overscroll-y-contain">
     {options.map(option=><button key={option.key} type="button" aria-pressed={option.selected} onClick={()=>choose(option.onSelect)} className={TOOLBAR_ACTION+' w-full justify-start '+(option.selected?FILTER_CHIP_ACTIVE:TOOLBAR_ACTION_IDLE)}>{option.label}</button>)}
    </div>}
    <button type="button" onClick={()=>choose(onCurrent)} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' w-full'}>Текущий месяц</button>
   </SolisPopoverFrame>}</AnimatePresence>
 </div>;
}
