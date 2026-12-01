import React,{useState} from 'react';
import {ArrowUp,ArrowDown,Lock} from 'lucide-react';
import type {WidgetConfig} from '../types';
import {BUDGET_WIDGET_LABELS,budgetWidgetOrder,budgetWidgetColumn,budgetWidgetVisible,moveBudgetWidget,setBudgetWidgetVisible,setBudgetWidgetColumn,resetBudgetWidgets,type BudgetWidgetLayout,type BudgetWidgetColumn,type BudgetWidgetId} from '../utils/budgetWidgetLayout';
import {FILTER_CHIP,FILTER_CHIP_ACTIVE,FILTER_CHIP_IDLE,FILTER_RAIL} from './filterUiTokens';

interface Props{
 widgets:WidgetConfig[]|undefined;
 disabled:boolean;
 saving:boolean;
 onSave:(widgets:WidgetConfig[])=>Promise<void>;
}
export default function BudgetWidgetSettings({widgets,disabled,saving,onSave}:Props){
 const [layout,setLayout]=useState<BudgetWidgetLayout>('mobile');
 const order=budgetWidgetOrder(widgets,layout);
 const controlsDisabled=disabled||saving;
 const action='h-11 w-11 rounded-lg flex items-center justify-center hover:bg-[var(--terra-soft)] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] terra-press';
 const renderGroup=(ids:BudgetWidgetId[],column?:BudgetWidgetColumn)=><div className="divide-y divide-[var(--terra-border)] min-w-0">
  {column&&<h4 className="py-2 text-sm font-semibold text-[var(--terra-muted)]">{column==='main'?'Основная колонка':'Боковая колонка'}</h4>}
  {ids.map((id,index)=>{
   const label=BUDGET_WIDGET_LABELS[id];
   return <div key={id} data-budget-widget-id={id} className="grid grid-cols-[minmax(0,1fr)_44px_44px] items-center gap-1 py-1 min-w-0">
    <label className="flex items-center gap-2 min-h-[44px] min-w-0 text-sm cursor-pointer">
     <input type="checkbox" checked={budgetWidgetVisible(widgets,id)} disabled={controlsDisabled} onChange={e=>void onSave(setBudgetWidgetVisible(widgets,id,e.target.checked))} className="h-5 w-5 shrink-0 accent-[var(--terra-primary-solid)]"/>
     <span data-budget-widget-label className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
    </label>
    <button type="button" disabled={controlsDisabled||index===0} aria-label={'Выше: '+label} onClick={()=>void onSave(moveBudgetWidget(widgets,id,-1,layout))} className={action}><ArrowUp size={18} aria-hidden="true"/></button>
    <button type="button" disabled={controlsDisabled||index===ids.length-1} aria-label={'Ниже: '+label} onClick={()=>void onSave(moveBudgetWidget(widgets,id,1,layout))} className={action}><ArrowDown size={18} aria-hidden="true"/></button>
    {column&&<select aria-label={'Колонка: '+label} value={budgetWidgetColumn(widgets,id)} disabled={controlsDisabled} onChange={e=>void onSave(setBudgetWidgetColumn(widgets,id,e.target.value as BudgetWidgetColumn))} className="col-span-3 min-h-[44px] w-full rounded-lg border border-[var(--terra-control-border)] px-3 text-sm bg-[var(--terra-surface)] text-[var(--terra-ink)]">
      <option value="main">Основная колонка</option><option value="aside">Боковая колонка</option>
    </select>}
   </div>;
  })}
  {column&&!ids.length&&<p className="py-2 text-sm text-[var(--terra-muted)]">Нет блоков</p>}
 </div>;
 return <section className="terra-settings-group terra-budget-widget-settings" data-testid="budget-widget-settings" aria-busy={saving}>
  <h3 className="text-base font-semibold">Блоки бюджета</h3>
  <p className="text-sm text-[var(--terra-muted)]">Видимость общая для телефона и ПК, порядок — отдельный. Изменения действуют только для вашего аккаунта.</p>
  <div className="min-h-[44px] flex items-center justify-between gap-2 text-sm border-b border-[var(--terra-border)]"><span>Финансовая сводка</span><span className="flex items-center gap-1 text-xs text-[var(--terra-muted)]"><Lock size={14} aria-hidden="true"/>Всегда видна</span></div>
  <div role="group" aria-label="Раскладка бюджета" className={FILTER_RAIL}>
   {(['mobile','desktop'] as const).map(mode=><button type="button" key={mode} aria-pressed={layout===mode} onClick={()=>setLayout(mode)} className={FILTER_CHIP+' terra-press '+(layout===mode?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>{mode==='mobile'?'Телефон':'ПК'}</button>)}
  </div>
  {layout==='mobile'?renderGroup(order):<div className="terra-budget-widget-columns grid gap-3" data-testid="budget-widget-columns">{renderGroup(order.filter(id=>budgetWidgetColumn(widgets,id)==='main'),'main')}{renderGroup(order.filter(id=>budgetWidgetColumn(widgets,id)==='aside'),'aside')}</div>}
  <button type="button" disabled={controlsDisabled} className="min-h-[44px] text-sm font-medium text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" onClick={()=>void onSave(resetBudgetWidgets(widgets))}>Вернуть стандартные блоки</button>
 </section>;
}
