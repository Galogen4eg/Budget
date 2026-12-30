import React,{useLayoutEffect,useRef,useState} from 'react';
import {useAuth} from '../contexts/AuthContext';
import {ArrowUp,ArrowDown,Lock} from 'lucide-react';
import type {WidgetConfig} from '../types';
import {BUDGET_WIDGET_LABELS,budgetWidgetOrder,budgetWidgetColumn,budgetWidgetVisible,moveBudgetWidget,setBudgetWidgetVisible,setBudgetWidgetColumn,resetBudgetWidgets,type BudgetWidgetLayout,type BudgetWidgetColumn,type BudgetWidgetId} from '../utils/budgetWidgetLayout';
import {SettingsTabs} from './SettingsEditors';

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
 const {user,familyId,isOfflineMode}=useAuth();
 const focusScope=JSON.stringify([user?.uid??null,familyId,isOfflineMode]);
 const checkboxFocus=useRef<{scope:string;root:HTMLElement;checkbox:HTMLInputElement}|null>(null);
 const holdCheckboxFocus=(checkbox:HTMLInputElement)=>{
  checkboxFocus.current=null;
  const root=checkbox.closest<HTMLElement>('[role=dialog][aria-modal=true][aria-label="Настройки"]');
  if(!root?.isConnected||root.closest('[inert]')||!root.getClientRects().length||document.activeElement!==checkbox)return;
  // Native disabled checkbox loses focus during the actual acknowledged save.
  // The dialog stays the Escape/Tab owner while the preference is pending.
  root.focus({preventScroll:true});checkboxFocus.current={scope:focusScope,root,checkbox};
 };
 useLayoutEffect(()=>{
  if(controlsDisabled)return;
  const hold=checkboxFocus.current;checkboxFocus.current=null;
  if(!hold||hold.scope!==focusScope||!hold.root.isConnected||!hold.root.matches('[role=dialog][aria-modal=true][aria-label="Настройки"]')||hold.root.closest('[inert]')||!hold.root.getClientRects().length)return;
  if(document.activeElement!==hold.root&&document.activeElement!==document.body)return;
  const checkbox=hold.checkbox;
  if(checkbox.isConnected&&hold.root.contains(checkbox)&&!checkbox.disabled&&!checkbox.closest('[inert]')&&checkbox.getClientRects().length&&getComputedStyle(checkbox).visibility!=='hidden')checkbox.focus({preventScroll:true});
  else hold.root.focus({preventScroll:true});
 });
 const action='h-11 w-11 rounded-lg flex items-center justify-center hover:bg-[var(--terra-soft)] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] terra-press';
 const renderGroup=(ids:BudgetWidgetId[],column?:BudgetWidgetColumn)=><div className="divide-y divide-[var(--terra-border)] min-w-0">
  {column&&<h4 className="py-2 text-sm font-semibold text-[var(--terra-muted)]">{column==='main'?'Основная колонка':'Боковая колонка'}</h4>}
  {ids.map((id,index)=>{
   const label=BUDGET_WIDGET_LABELS[id];
   return <div key={id} data-budget-widget-id={id} className="grid grid-cols-[minmax(0,1fr)_44px_44px] items-center gap-1 py-1 min-w-0">
    <label className="flex items-center gap-2 min-h-[44px] min-w-0 text-sm cursor-pointer">
     <input type="checkbox" checked={budgetWidgetVisible(widgets,id)} disabled={controlsDisabled} onChange={e=>{holdCheckboxFocus(e.currentTarget);void onSave(setBudgetWidgetVisible(widgets,id,e.target.checked));}} className="terra-checkbox"/>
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
  <SettingsTabs<BudgetWidgetLayout> label="Раскладка бюджета" value={layout} items={[{id:'mobile',label:'Телефон'},{id:'desktop',label:'ПК'}]} onChange={setLayout}/>
  {layout==='mobile'?renderGroup(order):<div className="terra-budget-widget-columns grid gap-3" data-testid="budget-widget-columns">{renderGroup(order.filter(id=>budgetWidgetColumn(widgets,id)==='main'),'main')}{renderGroup(order.filter(id=>budgetWidgetColumn(widgets,id)==='aside'),'aside')}</div>}
  <button type="button" disabled={controlsDisabled} className="min-h-[44px] text-sm font-medium text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" onClick={()=>void onSave(resetBudgetWidgets(widgets))}>Вернуть стандартные блоки</button>
 </section>;
}
