import {WarmFlowPeriod} from './drilldown/WarmFlowPeriod';
import type {WarmCategoryComparison} from '../utils/warmFlows';
import {WarmFeedGroups} from './drilldown/WarmFeedGroups';
import type {WarmFeedActions} from './drilldown/WarmFeedRow';
import { DASHBOARD_CARD, SECTION_HEADING, TOOLBAR_ACTION, TOOLBAR_ACTION_IDLE, TOOLBAR_ACTION_PRIMARY } from './filterUiTokens';
import DrillDownRow from './drilldown/DrillDownRow';
import DrillDownEmpty from './drilldown/DrillDownEmpty';
import DrillDownFilters from './drilldown/DrillDownFilters';
import DrillDownAnalyticsChart from './drilldown/DrillDownAnalyticsChart';
import DrillDownAnalyticsSummary from './drilldown/DrillDownAnalyticsSummary';
import type {AnalyticsPoint,AnalyticsSeriesFilter} from '../utils/analyticsPresentation';
import { chartBarPercent, formatAnalyticsShare } from '../utils/analyticsPresentation';
import { formatBudgetMoney, sumMoney, formatSignedBudgetMoney } from '../utils/budgetFinancialMath';
import { useModalSurface } from '../hooks/useDialogFocus';
import React, { useState, useLayoutEffect,useRef } from 'react';
import {motion} from 'framer-motion';
import type {ModalVisitPhase} from './SolisModalVisit';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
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
  ledgerFiltered?:boolean;
  categoryTitle: string;
  currentMonthFormatted: string;
  totalExpense: number;
  totalIncome: number;
  netBalance: number;
  expenseCount: number;
  incomeCount: number;
  comparisonLabel: string | null;
  categoryLimit: number | null;
  categoryLimitApplicable:boolean;
  avgDaily: number;
  averageDays?:number;
  hasFutureAmounts?:boolean;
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
  directAnalytics?:boolean;phase:ModalVisitPhase;
  feedActions?:WarmFeedActions;
  onEditTransaction: (tx: Transaction) => void;
  viewMode: 'inspector' | 'analytics';
  setViewMode: (v: 'inspector' | 'analytics') => void;
  chartGranularity: 'daily' | 'weekly';
  setChartGranularity: (g: 'daily' | 'weekly') => void;
  chartData:AnalyticsPoint[];
  chartSeriesFilter:AnalyticsSeriesFilter;
  setChartSeriesFilter:(value:AnalyticsSeriesFilter)=>void;
  familyTransactions:Transaction[];
  categoryScopeOptions?:{id:string;label:string}[];activeCategoryId?:string|null;onCategoryScopeChange?:(id:string|null)=>void;
  flowRows?:Transaction[];transferRows?:Transaction[];categoryComparisons?:Record<string,WarmCategoryComparison>;flowPeriod?:Date;onPeriodChange?:(date:Date)=>void;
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
  ledgerFiltered=false,
  categoryTitle,
  currentMonthFormatted,
  totalExpense,
  totalIncome,
  netBalance,
  expenseCount,
  incomeCount,
  comparisonLabel,
  categoryLimit,
  categoryLimitApplicable,
  avgDaily,
  averageDays=1,
  hasFutureAmounts=false,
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
  directAnalytics=false,phase,feedActions,
  onEditTransaction,
  viewMode,
  setViewMode,
  chartGranularity,
  setChartGranularity,
  chartData,
  chartSeriesFilter,
  setChartSeriesFilter,
  familyTransactions,flowRows,transferRows,categoryComparisons,flowPeriod,onPeriodChange,categoryScopeOptions,activeCategoryId,onCategoryScopeChange,
  monthLabel,
  currentMember,
  categories = [],
  members
}) => {
  const closing=!phase.present,pose=useSolisModalMotion(phase.present,phase.onMotionExit);
  const formatAmount=(value:number)=>privacyMode?'•••':formatBudgetMoney(value);
  const [showFilterOptions, setShowFilterOptions] = useState(false);
  const surface=useModalSurface(()=>{if(viewMode==='analytics'&&!directAnalytics)setViewMode('inspector');else onClose();},{enabled:!closing,initialSelector:'[aria-label="Закрыть или вернуться назад"]'});

  // Switching the inspector/analytics header removes its focused action. Keep
  // Escape on the live screen, without stealing focus from nested dialogs.
  const previousView=useRef(viewMode);
  useLayoutEffect(()=>{
    const changed=previousView.current!==viewMode;previousView.current=viewMode;
    if(!changed||closing||document.activeElement!==document.body)return;
    const target=surface.ref.current?.querySelector<HTMLButtonElement>('header button');
    target?.focus({preventScroll:true});
  },[viewMode,closing,surface.ref]);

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
    <div data-solis-portal="true" data-solis-drill-present={String(!closing)} aria-hidden={closing||undefined} style={{pointerEvents:closing?'none':undefined}} className="fixed inset-0 z-[2000]">
      <motion.div initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} aria-hidden="true" className="absolute inset-0 bg-black/40" />
      <motion.div {...(closing?{}:surface)} role={closing?undefined:'dialog'} aria-modal={closing?undefined:true} aria-label={closing?undefined:'Аналитика операций'} data-testid={closing?undefined:'transaction-drilldown'} data-view={closing?undefined:viewMode} data-warm-feed={!closing&&feedActions&&viewMode==='inspector'?'true':undefined} data-warm-flow={!closing&&viewMode==='analytics'?'true':undefined}
        initial={pose.reduced?false:pose.closedPose} animate={pose.panel}
        className="absolute inset-0 bg-[var(--terra-canvas)] text-[var(--terra-ink)] flex flex-col font-body overflow-hidden">
        {!closing&&<>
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
                {ledgerFiltered?'По фильтрам ленты':categoryTitle?.toLowerCase().includes('все операции') || categoryTitle?.toLowerCase().includes('все категории') || categoryTitle === 'Все' ? 'Список операций' : `Категория: ${categoryTitle}`}
              </h1>
              <div 
                className="w-8 h-8 rounded-full bg-[#4A7C59] text-white flex items-center justify-center text-xs font-bold shadow-2xs shrink-0"
              >
                {memberInitial}
              </div>
            </>
          ) : (
            <>
              <div data-testid="drilldown-analytics-heading" className="flex items-center gap-2 min-w-0 flex-1">
                <button type="button" onClick={directAnalytics?onClose:()=>setViewMode('inspector')} aria-label={directAnalytics?'Закрыть потоки':'Назад к операциям'}
                  className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-[var(--terra-ink)] hover:bg-[var(--terra-soft)] transition-colors">
                  <ArrowLeft size={22} aria-hidden="true"/>
                </button>
                <div className="flex-1 min-w-0 py-1">
                  <h1 className="text-base font-headline font-semibold text-[var(--terra-ink)] leading-tight [overflow-wrap:anywhere]">{categoryTitle==='Все операции за месяц'?(directAnalytics?'Потоки':'Аналитика операций'):categoryTitle}</h1>
                  <p className="text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">{!onPeriodChange&&currentMonthFormatted+' · '}{flowRows?.length??familyTransactionsCount} оп. без переводов</p>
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
                <span className="basis-full text-xs text-[var(--terra-muted)]">Без внутренних переводов</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xl font-headline font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{formatSignedBudgetMoney(netBalance,privacyMode,true)}</span>
                {!privacyMode&&comparisonLabel&&<p data-testid="drilldown-period-comparison" className="basis-full text-xs text-[var(--terra-muted)]">{comparisonLabel}</p>}
              </div>
              <dl className="grid grid-cols-2 gap-3 border-t border-[var(--terra-border)] pt-2">
                <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Доходы · {incomeCount}</dt><dd className="text-sm font-semibold tabular-nums text-[var(--terra-primary-text)] [overflow-wrap:anywhere]">{formatSignedBudgetMoney(totalIncome,privacyMode,true)}</dd></div>
                <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Расходы · {expenseCount}</dt><dd className="text-sm font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{formatSignedBudgetMoney(-totalExpense,privacyMode)}</dd></div>
              </dl>
              {members.length>1&&!privacyMode&&memberBreakdown.length>0&&<div className="border-t border-[var(--terra-border)] pt-2 space-y-1.5">
                <h3 className="text-xs font-medium text-[var(--terra-muted)]">Участники · доля оборота</h3>
                {memberBreakdown.map((item,idx)=><div key={item.member?.id||idx} className="min-w-0 space-y-1">
                 <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="text-[var(--terra-ink)] font-medium min-w-0 [overflow-wrap:anywhere]">{item.member?.name||'Общие'} <span className="text-[var(--terra-muted)] font-normal">· {item.count} оп.</span></span>
                  <span className="text-[var(--terra-ink)] tabular-nums font-medium [overflow-wrap:anywhere]">{formatAmount(item.volume)} ₽ · {formatAnalyticsShare(item.share)}</span>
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
              {feedActions?<WarmFeedGroups groups={groupedTransactionsByDay.map(g=>({dateKey:g.dateObj.toLocaleDateString('sv-SE'),net:g.dayTotal,txs:g.txs}))} categories={categories} members={members} privacy={privacyMode} actions={feedActions} onEdit={onEditTransaction}/>:groupedTransactionsByDay.length === 0 ? (
                <DrillDownEmpty/>
              ) : (
                groupedTransactionsByDay.map(group => (
                  <div key={group.dateObj.getTime()} data-drilldown-day={group.dateObj.toLocaleDateString('sv-SE')} className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 py-1 text-xs text-[var(--terra-muted)]">
                      <span>{group.label}</span>
                      <span className="tabular-nums font-medium text-[var(--terra-ink)] [overflow-wrap:anywhere]">{privacyMode?'•••':`Итого: ${formatSignedBudgetMoney(group.dayTotal,false,true)}`}</span>
                    </div>
                    <div className="divide-y divide-[var(--terra-border)]">
                     {group.txs.map(tx=><DrillDownRow key={tx.id} tx={tx} category={categories.find(c=>c.id===tx.category)} member={members.find(m=>m.id===tx.memberId)} showMember={members.length>1} privacy={privacyMode} onEdit={onEditTransaction}/>)}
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
            
            <div className="warm-flow-mobile-filters">
             {onCategoryScopeChange&&<label className="flex flex-col gap-1 min-w-0"><span className="text-xs font-medium text-[var(--terra-muted)]">Категория</span><select aria-label="Категория потоков" value={activeCategoryId??''} onChange={e=>onCategoryScopeChange(e.target.value||null)} className="w-full min-w-0 min-h-[44px] rounded-xl px-2 bg-[var(--terra-surface)] border border-[var(--terra-control-border)] text-sm text-[var(--terra-ink)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><option value="">Все категории</option>{categoryScopeOptions?.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}{activeCategoryId&&!categoryScopeOptions?.some(c=>c.id===activeCategoryId)&&<option value={activeCategoryId}>{categories?.find(c=>c.id===activeCategoryId)?.label??'Категория'} · нет расходов</option>}</select></label>}
             {payeePicker}
            </div>
            {/* Key KPI Metrics Grid */}
            <WarmFlowPeriod period={flowPeriod} onChange={onPeriodChange}/>
            <DrillDownAnalyticsSummary
              mobile privacyMode={privacyMode} totalExpense={totalExpense} totalIncome={totalIncome}
              netBalance={netBalance} avgDaily={avgDaily} averageDays={averageDays}
              comparisonLabel={comparisonLabel} categoryLimit={categoryLimit} categoryLimitApplicable={categoryLimitApplicable} payeeFilter={payeeFilter}
            />

            {/* Shared chart and merchant details */}
            {privacyMode?<p role="status" className="p-4 rounded-xl bg-[var(--terra-surface)] text-sm text-[var(--terra-muted)]">График скрыт в режиме приватности</p>:<DrillDownAnalyticsChart
              familyTransactions={flowRows??familyTransactions} transferRows={transferRows} comparisons={categoryComparisons} members={members} onEditTransaction={onEditTransaction} period={flowPeriod} onPeriodChange={onPeriodChange} chartData={chartData} hasFutureAmounts={hasFutureAmounts}
              chartGranularity={chartGranularity} setChartGranularity={setChartGranularity}
              chartSeriesFilter={chartSeriesFilter} setChartSeriesFilter={setChartSeriesFilter}
              monthLabel={monthLabel} categories={categories} mobile
            />}

            {/* Family Breakdown */}
            {members.length>1&&!privacyMode&&memberBreakdown.length > 0 && (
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
                              style={{ backgroundColor: `color-mix(in srgb,${item.member?.color||'#4A7C59'} 55%,var(--accent-sage))` }}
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
                              ({formatAnalyticsShare(item.share)} оборота)
                            </span>
                          </div>
                        </div>

                        <div className="w-full bg-[#EAE6DE] dark:bg-white/10 rounded-full h-2 overflow-hidden">
                          <div 
                            className="h-full rounded-full terra-progress"
                            style={{ 
                              width: `${chartBarPercent(item.share,100)}%`,
                              backgroundColor: `color-mix(in srgb,${item.member?.color||(idx===0?'#4A7C59':'#C4A66A')} 55%,var(--accent-sage))`
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          </div>
        )}

      </main>
       </>}
      </motion.div>
    </div>
  );
};

export default DrillDownMobile;
