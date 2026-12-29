import React,{useEffect,useId,useRef} from 'react';
import {ChevronDown} from 'lucide-react';
import {motion} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../../hooks/useWarmFeedback';
import {formatBudgetMoney,cents,money} from '../../utils/budgetFinancialMath';
import {overviewLimitState} from '../../utils/overviewLimitState';
import {parseWarmMonthlyTarget} from '../../utils/warmKineticMoney';

export interface WarmLimitDraft {key:string;base:number;raw:string;sliderMax:number}
interface Props {
  confirmed:number;
  spent:number;
  scopeLabel:string;
  draft:WarmLimitDraft|null;
  stale:boolean;
  pending:boolean;
  error:string;
  available:boolean;
  onOpen:()=>void;
  onCancel:()=>void;
  onChange:(raw:string)=>void;
  onApply:()=>void;
}

/** Disclosed local draft. Neither the range nor the text field performs a write. */
export function WarmMonthlyLimitEditor({confirmed,spent,scopeLabel,draft,stale,pending,error,available,onOpen,onCancel,onChange,onApply}:Props){
  const panelId=useId(),fieldId=useId();
  const reducedMotion=useReducedMotion();
  const triggerRef=useRef<HTMLButtonElement>(null);
  const wasFocused=useRef(false);
  useEffect(()=>{
    if(!draft&&wasFocused.current){wasFocused.current=false;triggerRef.current?.focus({preventScroll:true});}
  },[draft]);
  const close=()=>{wasFocused.current=true;onCancel();};
  const parsed=draft?parseWarmMonthlyTarget(draft.raw):null;
  const status=parsed===null?null:overviewLimitState(spent,parsed);
  const sliderMax=draft?Math.max(draft.sliderMax,parsed??0):100000;
  return <div data-warm-monthly-limit className="warm-limit-editor">
    <button type="button" className="warm-limit-trigger terra-press" aria-expanded={Boolean(draft)} aria-controls={draft?panelId:undefined}
      ref={triggerRef} aria-label="Изменить месячный лимит" disabled={pending||(!available&&!draft)} data-testid="warm-limit-toggle"
      onClick={draft?close:onOpen}>
      <span>Месячный лимит</span><strong aria-live="polite" aria-atomic="true">{confirmed>0?formatBudgetMoney(confirmed)+' ₽':'Не задан'}</strong>
      <ChevronDown size={16} aria-hidden="true"/>
    </button>
    <motion.div className="warm-limit-shell" data-open={Boolean(draft)} aria-hidden={!draft}
      initial={false} animate={{height:draft?'auto':0,opacity:draft?1:0}}
      transition={reducedMotion?{duration:0}:{type:'spring',stiffness:360,damping:32}}>
    {draft&&<div id={panelId} className="warm-limit-panel" data-testid="warm-limit-panel" onFocusCapture={()=>{wasFocused.current=true;}}
      onKeyDown={e=>{if(e.key==='Escape'&&!pending){e.stopPropagation();close();}}}>
      <p className="warm-limit-context">{scopeLabel}. Повторяющийся месячный план.</p>
      <label htmlFor={fieldId} className="warm-limit-label">Лимит, ₽</label>
      <input id={fieldId} type="text" inputMode="decimal" value={draft.raw} data-testid="warm-limit-exact" autoComplete="off"
        aria-invalid={parsed===null} disabled={pending||stale} onChange={e=>onChange(e.currentTarget.value)}/>
      <input type="range" min={0} max={sliderMax} step={0.01} value={parsed??draft.base} aria-label="Предпросмотр месячного лимита"
        aria-valuetext={formatBudgetMoney(parsed??draft.base)+' ₽'} data-testid="warm-limit-range" disabled={pending||stale}
        style={{'--warm-range-progress':Math.min(100,(parsed??draft.base)/sliderMax*100)+'%'} as React.CSSProperties}
        onKeyDown={e=>{
          const delta=['ArrowRight','ArrowUp'].includes(e.key)?1:['ArrowLeft','ArrowDown'].includes(e.key)?-1:0;
          if(delta){e.preventDefault();onChange(String(money(Math.max(0,Math.min(cents(sliderMax),cents(parsed??draft.base)+delta*(e.shiftKey?100000:10000))))));}
        }} onChange={e=>onChange(e.currentTarget.value)}/>
      {parsed===null?<p role="status">Введите неотрицательную сумму с точностью до копеек.</p>:<p data-testid="warm-limit-preview" role="status" aria-atomic="true">
        <span>Предпросмотр: </span>{status===null?'Без месячного лимита':status.status==='over'?'Превышение '+formatBudgetMoney(status.difference)+' ₽':
          status.status==='exhausted'?'План исчерпан':'Остаток плана '+formatBudgetMoney(status.difference)+' ₽'}
      </p>}
      <p className="warm-limit-context">Свободная сумма на день не зависит от этого лимита.</p>
      {stale&&<p role="alert">Лимит изменился. Отмените этот черновик и откройте заново.</p>}
      {error&&<p role="alert">{error}</p>}
      {!available&&!pending&&<p role="status">Сохранение недоступно. Проверьте подключение и настройки.</p>}
      <div className="warm-limit-actions">
        <button type="button" className="terra-press" disabled={pending} onClick={close}>Отмена</button>
        <button type="button" className="warm-limit-apply terra-press" disabled={!available||pending||stale||parsed===null}
          onClick={onApply}>{pending?'Сохранение…':'Применить'}</button>
      </div>
    </div>}
    </motion.div>
  </div>;
}
