import {TerraSearchField,TerraSelect} from './TerraFields';
import React from 'react';
import {ChevronDown} from 'lucide-react';
import { FILTER_RAIL,FILTER_CHIP,FILTER_CHIP_ACTIVE,FILTER_CHIP_IDLE,TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE } from './filterUiTokens';
import type { HistoryTransactionType } from '../utils/budgetHistory';
interface Props{
 historyScope:'day'|'month';
 setHistoryScope:(scope:'day'|'month')=>void;
 historyType:HistoryTransactionType;
 setHistoryType:(type:HistoryTransactionType)=>void;
 historySearch:string;
 setHistorySearch:(query:string)=>void;
 historyCategory:string|null;
 setHistoryCategory:(id:string|null)=>void;
 categoryOptions:{id:string;label:string}[];
 selectedDay:number;
 selectedDateLabel?:string;
 count:number;
 total:number;
 personalOnly?:boolean;
}
export default function BudgetHistoryControls({historyScope,setHistoryScope,historyType,setHistoryType,historySearch,setHistorySearch,historyCategory,setHistoryCategory,categoryOptions,selectedDay,selectedDateLabel,count,total,personalOnly=false}:Props){
 const [filtersOpen,setFiltersOpen]=React.useState(false);
 const filtersId=React.useId();
 const active=Boolean(historySearch.trim()||historyType!=='all'||historyCategory!==null);
 return <div data-testid="budget-history-controls" className="terra-history-controls space-y-1.5">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="font-headline text-base font-semibold text-[var(--terra-ink)]">История операций</h3>
   <span role="status" className="text-sm tabular-nums text-[var(--terra-muted)]">{total===0?'Нет операций':`${count} из ${total}`}</span>
  </div>
  <div className="terra-history-toolbar"><div role="group" aria-label="Период истории операций" className={FILTER_RAIL+" terra-budget-quiet-rail"}>
   {(['day','month'] as const).map(scope=><button key={scope} type="button" aria-pressed={historyScope===scope} onClick={()=>setHistoryScope(scope)}
    className={FILTER_CHIP+' terra-press '+(historyScope===scope?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>{scope==='day'?'День · '+(selectedDateLabel||selectedDay):'Весь месяц'}</button>)}
  </div>
  <TerraSearchField type="search" label="Поиск по истории операций" value={historySearch} onValueChange={setHistorySearch} placeholder={personalOnly?"Магазин, название":"Магазин, название, участник"} clearLabel="Очистить поиск по истории"/>
  <button type="button" className="terra-editorial-text-action terra-history-filter-toggle" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={()=>setFiltersOpen(open=>!open)}><span>Фильтры{historyType!=='all'||historyCategory!==null?' · '+(Number(historyType!=='all')+Number(historyCategory!==null)):''}</span><ChevronDown size={16} aria-hidden="true" className={filtersOpen?'rotate-180':''}/></button>
  {filtersOpen&&<div id={filtersId} className="terra-history-filters grid grid-cols-2 gap-2 min-w-0">
   <label className="relative min-w-0"><span className="block text-xs text-[var(--terra-muted)] mb-1">Тип операций</span><TerraSelect aria-label="Тип операций в истории" value={historyType} onChange={event=>setHistoryType(event.target.value as HistoryTransactionType)} className="terra-history-select">
    <option value="all">Все типы</option><option value="expense">Расходы</option><option value="income">Доходы</option><option value="transfer">Переводы</option>
   </TerraSelect><ChevronDown size={16} aria-hidden="true" data-budget-select-chevron className="pointer-events-none absolute right-3 bottom-[14px] text-[var(--terra-muted)]"/></label>
   <label className="relative min-w-0"><span className="block text-xs text-[var(--terra-muted)] mb-1">Категория</span><TerraSelect aria-label="Категория операций в истории" value={historyCategory===null?'':'category:'+historyCategory}
    onChange={event=>setHistoryCategory(event.target.value===''?null:event.target.value.slice('category:'.length))} className="terra-history-select">
    <option value="">Все категории</option>
    {categoryOptions.map(option=><option key={option.id} value={'category:'+option.id}>{option.label}</option>)}
   </TerraSelect><ChevronDown size={16} aria-hidden="true" data-budget-select-chevron className="pointer-events-none absolute right-3 bottom-[14px] text-[var(--terra-muted)]"/></label>
  </div>}
  </div>
  {active&&<button type="button" aria-label="Сбросить фильтры истории" onClick={()=>{setHistorySearch('');setHistoryType('all');setHistoryCategory(null);}}
   className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' text-[var(--terra-primary-text)]'}>Сбросить фильтры</button>}
 </div>;
}
