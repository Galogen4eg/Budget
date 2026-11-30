import { DASHBOARD_CARD, SECTION_HEADING, TOOLBAR_ACTION, TOOLBAR_ACTION_IDLE, TOOLBAR_ACTION_PRIMARY } from './filterUiTokens';
import DrillDownRow from './drilldown/DrillDownRow';
import DrillDownEmpty from './drilldown/DrillDownEmpty';
import DrillDownFilters from './drilldown/DrillDownFilters';
import DrillDownAnalyticsChart from './drilldown/DrillDownAnalyticsChart';
import type {AnalyticsPoint,AnalyticsSeriesFilter} from '../utils/analyticsPresentation';
import { chartBarPercent } from '../utils/analyticsPresentation';
import { formatBudgetMoney, sumMoney, formatSignedBudgetMoney } from '../utils/budgetFinancialMath';
import { useModalSurface } from '../hooks/useDialogFocus';
import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { 
  ArrowLeft, Search, SlidersHorizontal, ArrowUpRight, ArrowDownLeft,
  Users, ArrowDown, ArrowUp, BarChart3, Calendar, ArrowRight,
  PlusCircle, Sparkles, Lightbulb, Repeat, PiggyBank, List, X
} from 'lucide-react';
import { Transaction, FamilyMember, Category } from '../types';
import BrandIcon from './BrandIcon';
import { getMerchantBrandKey } from '../utils/categorizer';

interface DrillDownMobileProps {
  privacyMode:boolean;
  payeeFilter:string|null;
  payeeOptions:string[];
  setPayeeFilter:(value:string|null)=>void;
  categoryTitle: string;
  categoryIcon: React.ReactNode;
  currentMonthFormatted: string;
  prevMonthShort: string;
  totalExpense: number;
  totalIncome: number;
  netBalance: number;
  expenseCount: number;
  incomeCount: number;
  trendPercent: number;
  categoryLimit: number | null;
  avgDaily: number;
  memberBreakdown: {
    member: FamilyMember | null;
    expense: number;
    income: number;
    count: number;
    volume: number;
    share: number;
  }[];
  groupedTransactionsByDay: {
    label: string;
    dateObj: Date;
    dayTotal: number;
    txs: Transaction[];
  }[];
  familyTransactionsCount: number;
  filteredTransactionsCount: number;
  typeFilter: 'all' | 'expense' | 'income';
  setTypeFilter: (t: 'all' | 'expense' | 'income') => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  sortOrder: 'newest' | 'oldest';
  setSortOrder: (s: 'newest' | 'oldest') => void;
  onClose: () => void;
  onEditTransaction: (tx: Transaction) => void;
  viewMode: 'inspector' | 'analytics';
  setViewMode: (v: 'inspector' | 'analytics') => void;
  chartGranularity: 'daily' | 'weekly';
  setChartGranularity: (g: 'daily' | 'weekly') => void;
  chartData:AnalyticsPoint[];
  chartSeriesFilter:AnalyticsSeriesFilter;
  setChartSeriesFilter:(value:AnalyticsSeriesFilter)=>void;
  familyTransactions:Transaction[];
  monthLabel:string;
  currentMember?: FamilyMember | null;
  categories?: Category[];
  members: FamilyMember[];
}

export const DrillDownMobile: React.FC<DrillDownMobileProps> = ({
  privacyMode,
  payeeFilter,
  payeeOptions,
  setPayeeFilter,
  categoryTitle,
  categoryIcon,
  currentMonthFormatted,
  prevMonthShort,
  totalExpense,
  totalIncome,
  netBalance,
  expenseCount,
  incomeCount,
  trendPercent,
  categoryLimit,
  avgDaily,
  memberBreakdown,
  groupedTransactionsByDay,
  familyTransactionsCount,
  filteredTransactionsCount,
  typeFilter,
  setTypeFilter,
  searchQuery,
  setSearchQuery,
  sortOrder,
  setSortOrder,
  onClose,
  onEditTransaction,
  viewMode,
  setViewMode,
  chartGranularity,
  setChartGranularity,
  chartData,
  chartSeriesFilter,
  setChartSeriesFilter,
  familyTransactions,
  monthLabel,
  currentMember,
  categories = [],
  members
}) => {
  const formatAmount=(value:number)=>privacyMode?'•••':formatBudgetMoney(value);
  const [showFilterOptions, setShowFilterOptions] = useState(false);
  const surface=useModalSurface(()=>{if(viewMode==='analytics')setViewMode('inspector');else onClose();},{initialSelector:'[aria-label="Закрыть или вернуться назад"]'});

  // Progress towards monthly limit
  const limitProgress = useMemo(() => {
    if (!categoryLimit || categoryLimit <= 0) return 0;
    return Math.min(100, Math.round((totalExpense / categoryLimit) * 100));
  }, [totalExpense, categoryLimit]);

  const memberInitial = (currentMember?.name || 'П').charAt(0).toUpperCase();
  const payeePicker=(payeeOptions.length>0||payeeFilter!==null)&&(
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-xs font-medium text-[var(--terra-muted)]">Получатель</span>
      <select aria-label="Получатель" value={payeeFilter??''} onChange={event=>setPayeeFilter(event.target.value||null)} className="w-full min-w-0 min-h-[44px] rounded-xl px-3 bg-[var(--terra-surface)] border border-[var(--terra-control-border)] text-sm text-[var(--terra-ink)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
        <option value="">Все получатели</option>
        {payeeOptions.map(name=><option key={name} value={name}>{name}</option>)}
        {payeeFilter!==null&&!payeeOptions.includes(payeeFilter)&&<option value={payeeFilter}>{payeeFilter} · нет расходов</option>}
      </select>
    </label>
  );

  return (
    <motion.div {...surface} role="dialog" aria-modal="true" aria-label="Аналитика операций" data-testid="transaction-drilldown" data-view={viewMode}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
      className="fixed inset-0 z-[2000] bg-[var(--terra-canvas)] text-[var(--terra-ink)] flex flex-col font-body overflow-hidden"
    >
      
      {/* ========================================================================= */}
      {/* 1. HEADER (Fixed top with blur and safe area)                            */}
      {/* ========================================================================= */}
      <header className="shrink-0 z-50 pt-[env(safe-area-inset-top,0px)] bg-[var(--terra-canvas)] border-b border-[var(--terra-border)]">
        <div className="min-h-14 px-3 py-1 flex flex-wrap items-center justify-between gap-2">
          {viewMode === 'inspector' ? (
            <>
              <button 
                type="button"
                onClick={onClose}
                aria-label="Закрыть или вернуться назад"
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-[#4A4E4A] dark:text-stone-300 hover:bg-[#F0ECE4] dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ArrowLeft size={22} />
              </button>
              <h1 className="text-base font-headline font-semibold text-[#2E3230] dark:text-white truncate text-center flex-1 px-2">
                {categoryTitle?.toLowerCase().includes('все операции') || categoryTitle?.toLowerCase().includes('все категории') || categoryTitle === 'Все' ? 'Список операций' : `Категория: ${categoryTitle}`}
              </h1>
              <div 
                className="w-8 h-8 rounded-full bg-[#4A7C59] text-white flex items-center justify-center text-xs font-bold shadow-2xs shrink-0"
              >
                {memberInitial}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 min-w-0">
                <button 
                  type="button"
                  onClick={() => setViewMode('inspector')}
                  aria-label="Назад к операциям"
                  className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-[#2E3230] dark:text-white hover:bg-[#F0ECE4] dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ArrowLeft size={22} />
                </button>
                <h1 className="text-base font-headline font-semibold text-[#2E3230] dark:text-white truncate">
                  Аналитика: {categoryTitle}
                </h1>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="h-9 px-3 flex items-center gap-1.5 rounded-full bg-[#F0ECE4] dark:bg-white/10 text-xs font-semibold text-[#2E3230] dark:text-white">
                  <Calendar size={14} className="text-[#4A7C59]" />
                  <span>{currentMonthFormatted}</span>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#4A7C59] text-white flex items-center justify-center text-xs font-bold shadow-2xs shrink-0">
                  {memberInitial}
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      {/* ========================================================================= */}
      {/* 2. MAIN SCROLLABLE CONTAINER                                              */}
      {/* ========================================================================= */}
      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] px-4">
        
        {viewMode === 'inspector' ? (
          /* ===================================================================== */
          /* SCREEN 1: КАРТОЧКА КАТЕГОРИИ (РЕЕСТР И САЛЬДО)                        */
          /* ===================================================================== */
          <div className="flex flex-col space-y-3 pt-1">
            
            {payeeFilter!==null&&payeePicker}
            <DrillDownFilters searchQuery={searchQuery} setSearchQuery={setSearchQuery} typeFilter={typeFilter} setTypeFilter={setTypeFilter} count={familyTransactionsCount} privacy={privacyMode}/>
            <section data-testid="drilldown-summary" className="rounded-2xl border border-[var(--terra-border)] bg-[var(--terra-surface)] p-3 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 className="text-sm font-semibold text-[var(--terra-ink)]">Итого за период</h2>
                <span className="text-xs text-[var(--terra-muted)]">{currentMonthFormatted}</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xl font-headline font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{formatSignedBudgetMoney(netBalance,privacyMode,true)}</span>
                {!privacyMode&&trendPercent!==0&&<span className="text-xs text-[var(--terra-muted)]">{trendPercent>0?'+':''}{trendPercent}% расходов к {prevMonthShort}</span>}
              </div>
              <dl className="grid grid-cols-2 gap-3 border-t border-[var(--terra-border)] pt-2">
                <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Доходы · {incomeCount}</dt><dd className="text-sm font-semibold tabular-nums text-[var(--terra-primary-text)] [overflow-wrap:anywhere]">{formatSignedBudgetMoney(totalIncome,privacyMode,true)}</dd></div>
                <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Расходы · {expenseCount}</dt><dd className="text-sm font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{formatSignedBudgetMoney(-totalExpense,privacyMode)}</dd></div>
              </dl>
              {!privacyMode&&memberBreakdown.length>0&&<div className="border-t border-[var(--terra-border)] pt-2 space-y-1.5">
                <h3 className="text-xs font-medium text-[var(--terra-muted)]">Участники · доля оборота</h3>
                {memberBreakdown.map((item,idx)=><div key={item.member?.id||idx} className="min-w-0 space-y-1">
                 <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="text-[var(--terra-ink)] font-medium min-w-0 [overflow-wrap:anywhere]">{item.member?.name||'Общие'} <span className="text-[var(--terra-muted)] font-normal">· {item.count} оп.</span></span>
                  <span className="text-[var(--terra-ink)] tabular-nums font-medium [overflow-wrap:anywhere]">{formatAmount(item.volume)} ₽ · {item.share}%</span>
                 </div>
                 <div className="h-1 rounded-full bg-[var(--terra-soft)] overflow-hidden"><div className="h-full rounded-full bg-[var(--terra-primary-solid)] terra-progress" style={{width:`${chartBarPercent(item.share,100)}%`}}/></div>
                </div>)}
              </div>}
            </section>
            <button type="button" onClick={()=>setViewMode('analytics')} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY+' w-full'}>
              <BarChart3 size={16} aria-hidden="true"/>Аналитика и график трат
            </button>

            {/* Transactions Section */}
            <div className="flex flex-col space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-headline font-semibold text-base text-[var(--terra-ink)]">История операций <span role="status" className="text-xs font-normal text-[var(--terra-muted)]">{filteredTransactionsCount} из {familyTransactionsCount}</span></h3>
                <button type="button" onClick={()=>setSortOrder(sortOrder==='newest'?'oldest':'newest')} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>
                  {sortOrder==='newest'?'Сначала новые':'Сначала старые'}{sortOrder==='newest'?<ArrowDown size={14} aria-hidden="true"/>:<ArrowUp size={14} aria-hidden="true"/>}
                </button>
              </div>

              {/* Grouped Day Feeds */}
              {groupedTransactionsByDay.length === 0 ? (
                <DrillDownEmpty/>
              ) : (
                groupedTransactionsByDay.map(group => (
                  <div key={group.dateObj.getTime()} data-drilldown-day={group.dateObj.toLocaleDateString('sv-SE')} className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 py-1 text-xs text-[var(--terra-muted)]">
                      <span>{group.label}</span>
                      <span className="tabular-nums font-medium text-[var(--terra-ink)] [overflow-wrap:anywhere]">{privacyMode?'•••':`Итого: ${formatSignedBudgetMoney(group.dayTotal,false,true)}`}</span>
                    </div>
                    <div className="divide-y divide-[var(--terra-border)]">
                     {group.txs.map(tx=><DrillDownRow key={tx.id} tx={tx} category={categories.find(c=>c.id===tx.category)} member={members.find(m=>m.id===tx.memberId)} privacy={privacyMode} onEdit={onEditTransaction}/>)}
                    </div>
                  </div>
                ))
              )}
            </div>

          </div>
        ) : (
          /* ===================================================================== */
          /* SCREEN 2: АНАЛИТИКА КАТЕГОРИИ (KPI, ГРАФИК, ВЫВОДЫ)                   */
          /* ===================================================================== */
          <div className="flex flex-col space-y-4 pt-2">
            
            {/* Header Info / Category Card */}
            <div className="bg-[#F0ECE4] dark:bg-[#1C1C1E] rounded-2xl p-4 flex items-center justify-between shadow-sm border border-[#E4E0D8]/70 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-[#C8E8D0] dark:bg-emerald-950/40 flex items-center justify-center text-[#4A7C59] dark:text-emerald-400 shrink-0 shadow-2xs">
                  {categoryIcon}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-lg font-headline font-bold text-[#2E3230] dark:text-white">
                      {categoryTitle}
                    </h2>
                    <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#4A7C59]/10 text-[#4A7C59] dark:text-green-300 rounded-full">
                      Семья
                    </span>
                  </div>
                  <p className="text-xs text-[#4A4E4A] dark:text-stone-400 font-medium">
                    {currentMonthFormatted} • {familyTransactionsCount} операций
                  </p>
                </div>
              </div>

              <button 
                type="button"
                onClick={() => setViewMode('inspector')}
                className="px-3.5 py-2 rounded-xl bg-[#EAE6DE] dark:bg-white/10 hover:bg-[#E4E0D8] text-[#2E3230] dark:text-white text-xs font-semibold flex items-center gap-1 transition-all active:scale-95 shadow-2xs cursor-pointer"
              >
                <span>Операции</span>
                <ArrowRight size={16} className="text-[#4A7C59] dark:text-green-400" />
              </button>
            </div>

            {payeePicker}
            {/* Key KPI Metrics Grid */}
            <div className="grid grid-cols-2 gap-3">
              {/* Card 1: Расходы (Span 2) */}
              <div className={DASHBOARD_CARD+" col-span-2 flex flex-col justify-between"}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-[var(--terra-muted)]">
                    Расходы
                  </span>
                  {!privacyMode&&trendPercent !== 0 && (
                    <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs font-bold ${
                      trendPercent <= 0
                        ? 'bg-[#C8E8D0] dark:bg-emerald-950/40 text-[#2A6038] dark:text-emerald-300'
                        : 'bg-[#FFDAD8] dark:bg-rose-950/40 text-[#690005] dark:text-rose-300'
                    }`}>
                      {trendPercent > 0 ? '+' : ''}{trendPercent}% к {prevMonthShort}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-2 mt-1">
                  <div data-testid="drilldown-expense-total" className="text-2xl font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">
                    {formatAmount(totalExpense)} <span className="text-lg font-normal text-[#4A4E4A] dark:text-stone-400">₽</span>
                  </div>
                  <div className="flex items-center text-xs text-[#4A4E4A] dark:text-stone-400 font-medium">
                    {privacyMode?'Лимит скрыт':payeeFilter!==null?'По получателю':categoryLimit ? `Лимит: ${formatAmount(categoryLimit)} ₽` : 'Без лимита'}
                  </div>
                </div>

                {!privacyMode&&categoryLimit && categoryLimit > 0 && (
                  <div className="w-full bg-[#E4E0D8] dark:bg-white/10 rounded-full h-1.5 mt-3 overflow-hidden">
                    <div 
                      className={`h-full rounded-full terra-progress ${
                        limitProgress > 90 ? 'bg-[#B83230]' : 'bg-[#4A7C59]'
                      }`}
                      style={{ width: `${limitProgress}%` }}
                    />
                  </div>
                )}
              </div>

              {/* Card 2: Среднее в день */}
              <div className={DASHBOARD_CARD+" flex flex-col justify-between"}>
                <div className="flex items-center gap-1.5 text-[#4A4E4A] dark:text-stone-400 mb-2">
                  <Calendar size={16} className="text-[#6B6358] dark:text-stone-300" />
                  <span className="text-xs font-medium">Среднее в день</span>
                </div>
                <div>
                  <div className="text-xl font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">
                    {formatAmount(avgDaily)} <span className="text-xs font-normal text-[#4A4E4A]">₽</span>
                  </div>

                </div>
              </div>

              {/* Card 3: Доходы & Баланс */}
              <div className={DASHBOARD_CARD+" flex flex-col justify-between"}>
                <div className="flex items-center gap-1.5 text-[#4A4E4A] dark:text-stone-400 mb-2">
                  <PlusCircle size={16} className="text-[#4A7C59] dark:text-green-400" />
                  <span className="text-xs font-medium">Пополнения</span>
                </div>
                <div>
                  <div className="text-xl font-semibold tabular-nums text-[var(--terra-primary-text)] [overflow-wrap:anywhere]">
                    +{formatAmount(totalIncome)} <span className="text-xs font-normal">₽</span>
                  </div>
                  <p className="text-[11px] text-[#4A4E4A] dark:text-stone-400 font-medium mt-0.5">
                    Баланс: {!privacyMode && netBalance > 0 ? '+' : ''}{formatAmount(netBalance)} ₽
                  </p>
                </div>
              </div>
            </div>

            {/* Shared chart and merchant details */}
            {privacyMode?<p role="status" className="p-4 rounded-xl bg-[var(--terra-surface)] text-sm text-[var(--terra-muted)]">График скрыт в режиме приватности</p>:<DrillDownAnalyticsChart
              familyTransactions={familyTransactions} chartData={chartData}
              chartGranularity={chartGranularity} setChartGranularity={setChartGranularity}
              chartSeriesFilter={chartSeriesFilter} setChartSeriesFilter={setChartSeriesFilter}
              monthLabel={monthLabel} categories={categories} mobile
            />}

            {/* Family Breakdown */}
            {!privacyMode&&memberBreakdown.length > 0 && (
              <div className={DASHBOARD_CARD+" space-y-3"}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users size={18} className="text-[#705C30] dark:text-amber-400" />
                    <h3 className={SECTION_HEADING}>
                      Участники семьи
                    </h3>
                  </div>
                  <span className="text-xs text-[#4A4E4A] dark:text-stone-400 font-medium">
                    {memberBreakdown.length} {memberBreakdown.length === 1 ? 'участник' : 'участника'}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {memberBreakdown.map((item, idx) => {
                    const name = item.member?.name || 'Общие расходы';
                    const initial = name.charAt(0).toUpperCase();

                    return (
                      <div key={item.member?.id || idx} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <div 
                              className="w-7 h-7 rounded-full text-white flex items-center justify-center font-bold text-xs shadow-2xs"
                              style={{ backgroundColor: item.member?.color || '#4A7C59' }}
                            >
                              {initial}
                            </div>
                            <span className="font-semibold text-[#2E3230] dark:text-white">{name}</span>
                          </div>

                          <div className="text-right">
                            <span className="font-bold text-[#2E3230] dark:text-white">
                              {formatAmount(sumMoney([item.expense,item.income]))} ₽
                            </span>
                            <span className="text-[#4A4E4A] dark:text-stone-400 text-[11px] ml-1">
                              ({item.share}% оборота)
                            </span>
                          </div>
                        </div>

                        <div className="w-full bg-[#EAE6DE] dark:bg-white/10 rounded-full h-2 overflow-hidden">
                          <div 
                            className="h-full rounded-full terra-progress"
                            style={{ 
                              width: `${chartBarPercent(item.share,100)}%`,
                              backgroundColor: item.member?.color || (idx === 0 ? '#4A7C59' : '#C4A66A')
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Primary Bottom Action */}
            <div className="pt-2 pb-2">
              <button 
                type="button"
                onClick={() => setViewMode('inspector')}
                className="w-full py-3.5 px-4 bg-[#4A7C59] hover:bg-[#3D684A] text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98] cursor-pointer"
              >
                <List size={18} />
                <span>К списку операций</span>
              </button>
            </div>

          </div>
        )}

      </main>
    </motion.div>
  );
};

export default DrillDownMobile;
