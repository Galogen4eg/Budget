import React,{useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import { categoriesForType } from '../utils/categoryCatalog';
import { SURFACE_CARD, TOOLBAR_ACTION, TOOLBAR_ACTION_IDLE, TOOLBAR_ACTION_PRIMARY, SECTION_HEADING } from './filterUiTokens';
import { toast } from 'sonner';
import type { AppSettings, Category, Transaction } from '../types';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { buildCategoryBudgetRows, forecastUntilSalary, parseCategoryBudgetInput } from '../utils/budgetPlanning';
import { formatBudgetMoney } from '../utils/budgetFinancialMath';
import { overviewLimitState } from '../utils/overviewLimitState';
import { CategoryShareRail } from './CategoryShareRail';
import { formatBudgetMonthLabel } from '../utils/budgetUi';
import { buildMonthlyBudgetReport } from '../utils/budgetMonthlyReport';

interface Props {
 settings:AppSettings;categories:Category[];transactions:Transaction[];
 monthTransactions:Transaction[];currentMonth:Date;isCurrentMonth:boolean;
 totalBalance:number;reservedAmount:number;daysToSalary:number;
 showScopeTotals?:boolean;limitsOnly?:boolean;
}

/** Shared mobile/desktop category budget and non-guaranteed forecast widget. */
export default function BudgetPlanningPanel({
 settings,categories,transactions,monthTransactions,currentMonth,isCurrentMonth,
 totalBalance,reservedAmount,daysToSalary,showScopeTotals=true,limitsOnly=false
}:Props){
 const {updateSettings,householdPersonal,personalDisplayOnly,personalOpeningKnown,settingsReady}=useData();
 const privateLimits=limitsOnly&&Boolean(settings.privacyMode||!settingsReady);
 const personalOnly=householdPersonal||personalDisplayOnly;
 const [categoryId,setCategoryId]=useState('');
 const [amount,setAmount]=useState('');
 const [saving,setSaving]=useState(false);
 const [editing,setEditing]=useState(false);
 const formId=useId(),categoryInputId=useId(),amountId=useId(),errorId=useId();
 const categoryInput=useRef<HTMLSelectElement>(null),amountInput=useRef<HTMLInputElement>(null);
 const focusRequest=useRef<'category'|'amount'|null>(null);
 useEffect(()=>{
  if(!editing||!focusRequest.current)return;
  const target=focusRequest.current==='amount'?amountInput.current:categoryInput.current;
  focusRequest.current=null;
  target?.focus();
 },[editing,categoryId]);
 const mutationPending=useRef(false);
 useEffect(()=>{if(privateLimits&&!mutationPending.current){setEditing(false);setAmount('');}},[privateLimits,saving]);
 const [error,setError]=useState('');
 const {user,familyId,isOfflineMode}=useAuth();
 const limitFocusScope=JSON.stringify([user?.uid??null,familyId,isOfflineMode,personalOnly,currentMonth.getFullYear(),currentMonth.getMonth()]);
 const limitsRoot=useRef<HTMLElement>(null),newLimitButton=useRef<HTMLButtonElement>(null);
 const limitFocus=useRef<{scope:string;root:HTMLElement;categoryId:string}|null>(null);
 const liveLimitControl=(node:HTMLElement|null|undefined,root:HTMLElement):node is HTMLElement=>Boolean(node?.isConnected&&root.contains(node)&&!node.closest('[inert],[hidden],[aria-hidden=true]')&&!node.matches(':disabled')&&node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden');
 // The new standalone editor keeps keyboard ownership while its actual save
 // control is disabled. Neither the old dashboard nor another active control
 // participates in that focus handoff.
 const holdLimitFocus=(event:React.MouseEvent<HTMLButtonElement>)=>{
  limitFocus.current=null;
  const root=limitsRoot.current;
  if(!limitsOnly||!root||event.detail!==0||document.activeElement!==event.currentTarget||!liveLimitControl(event.currentTarget,root))return;
  root.focus({preventScroll:true});
  if(document.activeElement===root)limitFocus.current={scope:limitFocusScope,root,categoryId};
 };
 useLayoutEffect(()=>{
  const hold=limitFocus.current;
  if(!hold)return;
  if(privateLimits||!limitsOnly||hold.scope!==limitFocusScope||hold.root!==limitsRoot.current||!hold.root.isConnected||!hold.root.getClientRects().length||hold.root.closest('[inert],[hidden],[aria-hidden=true]')||document.activeElement!==hold.root){limitFocus.current=null;return;}
  if(saving)return;
  limitFocus.current=null;
  const row=Array.from(hold.root.querySelectorAll<HTMLButtonElement>('[data-limit-category]')).find(button=>button.dataset.limitCategory===hold.categoryId);
  const target=editing?amountInput.current:liveLimitControl(row,hold.root)?row:newLimitButton.current;
  if(liveLimitControl(target,hold.root))target.focus();
 });
 const expenseCategories=useMemo(()=>categoriesForType(categories,'expense'),[categories]);
 const categoryNames=useMemo(()=>new Map(categories.map(c=>[c.id,c.label])),[categories]);
 const limits=settings.categoryBudgets||{};
 const rows=useMemo(()=>buildCategoryBudgetRows(monthTransactions,categories,limits),
  [monthTransactions,categories,limits]);
 const monthlyReport=useMemo(()=>buildMonthlyBudgetReport(transactions,categories,limits,currentMonth),
  [transactions,categories,limits,currentMonth]);
 const forecast=useMemo(()=>forecastUntilSalary({
   transactions,now:new Date(),daysRemaining:daysToSalary,totalBalance,reservedAmount
 }),[transactions,daysToSalary,totalBalance,reservedAmount]);
 const currency=(value:number)=>settings.privacyMode?'•••':formatBudgetMoney(value)+' ₽';
 const openLimit=(id:string,focusForm=true)=>{
  if(mutationPending.current||privateLimits)return;
  if(focusForm){
   if(editing&&categoryId===id)(id?amountInput.current:categoryInput.current)?.focus();
   else focusRequest.current=id?'amount':'category';
  }
  setCategoryId(id);setAmount(id&&limits[id]?String(limits[id]):'');setError('');setEditing(true);
 };
 const save=async(event:React.MouseEvent<HTMLButtonElement>)=>{
   if(mutationPending.current||!categoryId||privateLimits)return;
   setError('');
   const limit=amount.trim()?parseCategoryBudgetInput(amount):null;
   if(amount.trim()&&limit===null){
     setError('Укажите положительный лимит с точностью до копейки.');
     return;
   }
   holdLimitFocus(event);
   mutationPending.current=true;
   setSaving(true);
   try{
     const next={...limits};
     if(limit===null)delete next[categoryId]; else next[categoryId]=limit;
     await updateSettings(personalDisplayOnly?{personalCategoryBudgets:next}:{categoryBudgets:next});
     setEditing(false);
     setAmount('');
     toast.success(limit===null?'Лимит удалён':'Лимит сохранён');
   }catch{setError('Не удалось сохранить лимит. Введённые данные сохранены в форме.');}
   finally{mutationPending.current=false;setSaving(false);}
 };
 return (
  <section ref={limitsOnly?limitsRoot:undefined} tabIndex={limitsOnly?-1:undefined} onBlur={limitsOnly?event=>{if(event.target===event.currentTarget)limitFocus.current=null;}:undefined} aria-label={limitsOnly?"Лимиты по категориям":undefined} data-testid="budget-planning" className={(limitsOnly?'solis-surface p-4':SURFACE_CARD+" terra-layout-surface")+" space-y-4 min-w-0"}>
   <div className="flex flex-wrap justify-between items-start gap-2">
     <div>
       <h3 className={SECTION_HEADING}>Лимиты по категориям</h3>
       <p className="text-xs text-graphite-muted dark:text-gray-400">{personalOnly?'На календарный месяц':'Общие семейные лимиты на календарный месяц'}</p>
     </div>
     <button ref={limitsOnly?newLimitButton:undefined} type="button" onClick={()=>editing?(setEditing(false),setError('')):openLimit('')}
       aria-expanded={editing}
       disabled={saving||privateLimits}
       aria-controls={formId}
       className={TOOLBAR_ACTION+" "+(editing?TOOLBAR_ACTION_IDLE:TOOLBAR_ACTION_PRIMARY)+" terra-press"}>
       {editing?'Закрыть':'+ Лимит'}
     </button>
   </div>
   {editing&&!privateLimits&&(
    <div id={formId} className="flex flex-col gap-2 rounded-xl bg-[var(--terra-soft)] p-3">
      <label htmlFor={categoryInputId} className="text-xs font-semibold">Категория</label>
      <select ref={categoryInput} id={categoryInputId} value={categoryId} disabled={saving} onChange={e=>{
       const id=e.target.value;openLimit(id,false);
      }} className="min-h-[44px] min-w-0 w-full rounded-lg border border-[var(--terra-control-border)] bg-[var(--terra-surface)] text-[var(--terra-ink)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] px-2 text-sm">
       <option value="">Выберите категорию</option>
       {expenseCategories.map(cat=><option key={cat.id} value={cat.id}>{cat.parentId ? `${categoryNames.get(cat.parentId) || 'Категория'} / ${cat.label}` : cat.label}</option>)}
      </select>
      <label htmlFor={amountId} className="text-xs font-semibold">Лимит в месяц, ₽ (пустое поле — удалить)</label>
      <p className="text-xs text-[var(--terra-muted)]">{personalOnly?'Устанавливается для личного бюджета.':'Устанавливается для всей семьи.'} Можно задать лимит и для подкатегории; в общем плане она не дублируется.</p>
      <input ref={amountInput} id={amountId} type="text" inputMode="decimal" disabled={saving} value={amount}
        aria-invalid={Boolean(error&&amount.trim()&&parseCategoryBudgetInput(amount)===null)} aria-describedby={error?errorId:undefined}
        placeholder="Например, 30000,50" onChange={e=>{setAmount(e.target.value);setError('');}}
        className="min-h-[44px] min-w-0 w-full rounded-lg border border-[var(--terra-control-border)] bg-[var(--terra-surface)] text-[var(--terra-ink)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] px-3 text-sm"/>
      <button type="button" onClick={save} disabled={saving||!categoryId||(!amount.trim()&&!limits[categoryId])} aria-busy={saving}
       className={TOOLBAR_ACTION+" "+TOOLBAR_ACTION_PRIMARY}>
       {saving?'Сохранение…':amount.trim()?'Сохранить лимит':'Удалить лимит'}
      </button>
      {error&&<p id={errorId} role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
    </div>
   )}
   {rows.length===0?<p className="text-sm text-graphite-muted dark:text-gray-400">Лимитов пока нет. Добавьте первый, чтобы отслеживать расходы.</p>:
    <div className="space-y-3">
     {rows.map(row=>{
      const state=overviewLimitState(row.spent,row.limit);
      if(!state)return null;
      const percent=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(state.percentage);
      const warning=state.status==='near'||state.status==='exhausted';
      const statusText=state.status==='over'?'Лимит превышен на '+currency(state.difference):state.status==='exhausted'?'Лимит исчерпан':'Осталось '+currency(state.difference);
      return <div key={row.categoryId} className="terra-budget-limit-row space-y-1.5 min-w-0">
       <div className="terra-budget-limit-heading flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm">
        <button type="button" disabled={saving||privateLimits} onClick={()=>openLimit(row.categoryId)} data-limit-category={row.categoryId} aria-label={"Изменить лимит: "+row.label} className="min-h-[44px] min-w-0 text-left font-semibold text-[var(--terra-ink)] rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] [overflow-wrap:anywhere]">{row.label}</button>
        <span className={"terra-budget-limit-money min-w-0 text-right tabular-nums "+(!settings.privacyMode&&state.status==='over'?'font-semibold text-[var(--terra-danger-text)]':'text-[var(--terra-muted)]')}>
         {currency(row.spent)} / {currency(row.limit)}
        </span>
       </div>
       {!settings.privacyMode&&<CategoryShareRail percent={state.barWidth} label={percent+'%'} limit={{
        accessibleName:'Использование лимита: '+row.label,valueText:percent+'%. '+statusText,
        fillClass:state.status==='over'?'bg-[var(--terra-danger-text)]':warning?'bg-[var(--terra-offline-text)]':'bg-[var(--terra-primary-solid)]'
       }}/>} 
       <p className="text-xs text-[var(--terra-muted)]">
        {settings.privacyMode?'Суммы скрыты':statusText}
       </p>
      </div>;
     })}
    </div>
   }
   {!limitsOnly&&<div className="border-t border-surface-border dark:border-white/10 pt-3 space-y-2" aria-label="Месячный отчёт бюджета">
     <h3 className="text-sm font-bold text-graphite dark:text-white">План и факт за месяц</h3>
     <p className="text-xs text-graphite-muted dark:text-gray-400">
       {formatBudgetMonthLabel(currentMonth)}{!personalOnly&&showScopeTotals?' · Вся семья, независимо от фильтра участника':''}
     </p>
     {showScopeTotals&&<dl className="terra-month-totals divide-y divide-[var(--terra-border)]">
       <div><dt>Доходы</dt><dd className="text-[var(--terra-primary-text)]">{currency(monthlyReport.income)}</dd></div>
       <div><dt>Расходы</dt><dd>{currency(monthlyReport.expense)}</dd></div>
       <div><dt>Итог месяца</dt><dd>{currency(monthlyReport.net)}</dd></div>
     </dl>}
     {monthlyReport.planned > 0 ? (<>
       <div className="flex flex-wrap justify-between gap-2 text-sm">
         <span>План по категориям</span>
         <b className="tabular-nums">{currency(monthlyReport.planned)}</b>
       </div>
       <div className="flex flex-wrap justify-between gap-2 text-sm">
         <span>Факт по категориям с лимитом</span>
         <b className="tabular-nums">{currency(monthlyReport.plannedSpent)}</b>
       </div>
       <div className="flex justify-between gap-2 text-xs text-graphite-muted dark:text-gray-400">
         <span>Осталось по лимитам</span>
         <span>{currency(monthlyReport.plannedRemaining)}</span>
       </div>
       {!settings.privacyMode&&monthlyReport.overBudget > 0 && (
         <p className="text-xs font-semibold text-[var(--terra-danger-text)]">
           Превышение отдельных лимитов: {currency(monthlyReport.overBudget)}
         </p>
       )}
       {monthlyReport.overlappingLimitIds.length>0 && (
         <p className="text-xs text-graphite-muted dark:text-gray-400">
           В общем плане не дублируются вложенные лимиты: {monthlyReport.overlappingLimitIds.length}.
         </p>
       )}
     </>) : (
       <p className="text-xs text-graphite-muted dark:text-gray-400">
         Для сравнения плана с фактом добавьте лимит хотя бы одной категории.
       </p>
     )}
     {!settings.privacyMode&&monthlyReport.unplannedSpent>0 && (
       <p className="text-xs text-graphite-muted dark:text-gray-400">
         Расходы вне категорий с лимитами: {currency(monthlyReport.unplannedSpent)}
       </p>
     )}
     <div className="border-t border-surface-border dark:border-white/10 pt-2">
       <p className="text-xs text-graphite-muted dark:text-gray-400">
         Прошлый месяц: {currency(monthlyReport.previousMonthExpense)} расходов.
         {settings.privacyMode?'':monthlyReport.expenseChangePercent===null
           ? ' Нет базы для процентного сравнения.'
           : ` Изменение: ${monthlyReport.expenseChangePercent>0?'+':''}${monthlyReport.expenseChangePercent}%.`}
       </p>
     </div>
   </div>}
   {!limitsOnly&&isCurrentMonth&&personalOpeningKnown&&(
    <div className="border-t border-surface-border dark:border-white/10 pt-3 space-y-1.5">
     <h3 className="text-sm font-bold text-graphite dark:text-white">Прогноз до зарплаты</h3>
     <p className="text-xs text-graphite-muted dark:text-gray-400">Через {daysToSalary} дн. · средний расход за последние 14 дней</p>
     {!forecast.hasHistory?<p className="text-sm text-graphite-muted dark:text-gray-400">Недостаточно расходов для прогноза.</p>:(
      <>
       <div className="flex flex-wrap justify-between gap-2 text-sm"><span>Средний расход за день</span><b>{currency(forecast.averageDaily)}</b></div>
       <div className="flex flex-wrap justify-between gap-2 text-sm"><span>Ожидаемые расходы</span><b>{currency(forecast.projectedSpending!)}</b></div>
       <div className="flex flex-wrap justify-between gap-2 text-sm"><span>Прогноз свободного остатка</span><b>{currency(forecast.projectedFreeBalance!)}</b></div>
       <p className="text-xs text-[var(--terra-muted)]">
         Оценка по прошлым тратам без будущих доходов. Уже учтённые резервы не вычитаются повторно.
       </p>
      </>
     )}
    </div>
   )}
  </section>
 );
}
