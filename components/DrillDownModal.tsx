import type {WarmFeedActions} from './drilldown/WarmFeedRow';
import './drilldown/warmFeed.css';
import './drilldown/warmFlows.css';
import {WarmFlowPeriod} from './drilldown/WarmFlowPeriod';
import {warmFinancialRows,warmTransferRows,warmCategoryComparisons} from '../utils/warmFlows';
import { buildAnalyticsSeries, chartBarPercent, analyticsPayeeName, scopeAnalyticsPayee, formatAnalyticsShare } from '../utils/analyticsPresentation';
import {budgetCategoryDescendantIds,isUncategorizedBudgetExpense} from '../utils/budgetCategoryBreakdown';
import { formatBudgetMoney, monthlyMoneyTotals, sumMoney, parseBudgetTransactionDate,actualTransactionsThrough } from '../utils/budgetFinancialMath';
import { groupBudgetTransactions } from '../utils/budgetUi';
import {resolveAnalyticsCategoryLimit} from '../utils/analyticsCategoryLimit';
import {overviewPeriodComparison,formatPeriodComparisonLabel} from '../utils/overviewPresentation';
import { DASHBOARD_CARD, SECTION_HEADING, FILTER_RAIL, FILTER_CHIP, FILTER_CHIP_ACTIVE, FILTER_CHIP_IDLE } from './filterUiTokens';
import { useModalSurface } from '../hooks/useDialogFocus';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {motion} from 'framer-motion';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import { 
  X, Search, Calendar as CalendarIcon, BarChart3, List, ArrowUpRight, ArrowDownRight, 
  Users, TrendingDown, Zap, Scale, CheckCircle2, ChevronLeft, ChevronRight,
  Layers, ArrowUpDown, ArrowLeft, PieChart
} from 'lucide-react';
import { Transaction, AppSettings, FamilyMember, LearnedRule, Category } from '../types';
import { getIconById } from '../constants';
import { auth } from '../firebase';
import DrillDownMobile from './DrillDownMobile';
import BrandIcon from './BrandIcon';
import { getMerchantBrandKey } from '../utils/categorizer';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import useModalBackHandler from '../hooks/useModalBackHandler';
import DrillDownTransactionList from './drilldown/DrillDownTransactionList';
import DrillDownFilters from './drilldown/DrillDownFilters';
import DrillDownAnalyticsChart from './drilldown/DrillDownAnalyticsChart';
import DrillDownAnalyticsSummary from './drilldown/DrillDownAnalyticsSummary';

interface DrillDownModalProps {
  initialView?:'inspector'|'analytics';
  feedActions?:WarmFeedActions;
  categoryId?: string;
  merchantName?: string;
  onClose: () => void;
  transactions: Transaction[];
  setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
  settings: AppSettings;
  members: FamilyMember[];
  categories: Category[];
  onLearnRule: (rule: LearnedRule) => void;
  onApplyRuleToExisting?: (rule: LearnedRule) => void;
  onEditTransaction: (tx: Transaction) => void;
  currentMonth?: Date;
  onPeriodChange?:(date:Date)=>void;
  selectedDate?: Date | null;
  categoryBudgetScopeMatches:boolean;
  actualAsOfDay?:string;
  ledgerFiltered?:boolean;
}

// A breakpoint crossing remounts the visual surface, not the live filters.
function DesktopDrillMotion({phase,children}:{phase:ModalVisitPhase;children:(pose:ReturnType<typeof useSolisModalMotion>)=>React.ReactNode}){
 const pose=useSolisModalMotion(phase.present,phase.onMotionExit);return <>{children(pose)}</>;
}
const DrillDownVisit: React.FC<DrillDownModalProps & {phase:ModalVisitPhase}> = ({phase,
  categoryId, merchantName, onClose, initialView, feedActions,
  transactions, setTransactions, settings, members, categories, 
  onLearnRule, onApplyRuleToExisting, onEditTransaction,
  currentMonth, selectedDate, categoryBudgetScopeMatches,onPeriodChange,actualAsOfDay,ledgerFiltered=false
}) => {
  const open=phase.present;
  const formatAmount=(value:number)=>settings.privacyMode?'•••':formatBudgetMoney(value);
  const requestClose=()=>{if(open)onClose();};
  useModalBackHandler(open,requestClose);
  const isUncategorized=categoryId==='uncategorized';
  const categoryById=useMemo(()=>new Map(categories.map(category=>[category.id,category])),[categories]);
  const isOtherOrTraining = categoryId === 'other' || isUncategorized;
  const isAllTransactions = categoryId === 'all' || (!categoryId && !merchantName);

  // Active View Mode: 'inspector' (Registry & Split Inspector) vs 'analytics' (Analytics & Chart)
  const [viewMode, setViewMode] = useState<'inspector' | 'analytics'>(initialView??'inspector');

  // Operation Type Filter in Inspector: 'all' | 'expense' | 'income'
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');

  // Search Filter Query
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sort Order in Feed: 'newest' | 'oldest'
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  // Chart Granularity: 'daily' | 'weekly'
  const [chartGranularity, setChartGranularity] = useState<'daily' | 'weekly'>(()=>!selectedDate&&typeof window!=='undefined'&&window.innerWidth<768?'weekly':'daily');

  // Interactive Chart Series Filter: 'all' | 'expense' | 'income'
  const [chartSeriesFilter, setChartSeriesFilter] = useState<'all' | 'expense' | 'income'>('all');

  // Ref for subcategories horizontal scroll ribbon and dynamic overflow state
  const subcatScrollRef = useRef<HTMLDivElement>(null);
  const [scrollOverflow, setScrollOverflow] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false
  });

  const checkScrollOverflow = useCallback(() => {
    const el = subcatScrollRef.current;
    if (!el) {
      setScrollOverflow(prev => (prev.hasOverflow || prev.canScrollLeft || prev.canScrollRight)
        ? { hasOverflow: false, canScrollLeft: false, canScrollRight: false }
        : prev
      );
      return;
    }
    const hasOverflow = el.scrollWidth > el.clientWidth + 4;
    const canScrollLeft = hasOverflow && el.scrollLeft > 4;
    const canScrollRight = hasOverflow && el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
    setScrollOverflow(prev => {
      if (prev.hasOverflow === hasOverflow && prev.canScrollLeft === canScrollLeft && prev.canScrollRight === canScrollRight) {
        return prev;
      }
      return { hasOverflow, canScrollLeft, canScrollRight };
    });
  }, []);

  const scrollSubcategories = (direction: 'left' | 'right') => {
    if (subcatScrollRef.current) {
      const scrollStep = 220;
      const amount = direction === 'left' ? -scrollStep : scrollStep;
      subcatScrollRef.current.scrollBy({ left: amount, behavior: 'smooth' });
      setTimeout(checkScrollOverflow, 300);
    }
  };

  // Find current selected category
  const initialCategory = categories.find(c => c.id === categoryId);
  
  // Find parent category and all subcategories
  const parentCategory = useMemo(() => {
    if (!initialCategory) return null;
    if (initialCategory.parentId) {
      return categories.find(c => c.id === initialCategory.parentId) || initialCategory;
    }
    return initialCategory;
  }, [initialCategory, categories]);

  const subcategories = useMemo(() => {
    if (!parentCategory) return [];
    return categories.filter(c => c.parentId === parentCategory.id);
  }, [parentCategory, categories]);

  // Active subcategory filter state (null = "Все подкатегории")
  const [activeSubcategoryId, setActiveSubcategoryId] = useState<string | null>(() => {
    if (initialCategory?.parentId) return initialCategory.id;
    return null;
  });

  // Active payee filter state
  const [payeeFilter, setPayeeFilter] = useState<string | null>(null);

  // Active parent category filter when in "All categories" mode
  const [activeAllCatId, setActiveAllCatId] = useState<string | null>(null);

  // Calculate family category IDs
  const familyCategoryIds = useMemo(() => {
    if (isAllTransactions) return [];
    if (!parentCategory) return categoryId ? [categoryId] : [];
    return budgetCategoryDescendantIds(parentCategory.id,categories);
  }, [parentCategory, categories, categoryId, isAllTransactions]);

  // Keep the initial category/merchant scope across both compared months.
  const allScopeTransactions=useMemo(()=>(actualAsOfDay?actualTransactionsThrough(transactions,actualAsOfDay):transactions).filter(t=>{
    if(isAllTransactions)return true;
    if(merchantName){
      const query=merchantName.toLowerCase();
      return (t.note||'').toLowerCase().includes(query)||(t.rawNote||'').toLowerCase().includes(query);
    }
    if(isUncategorized)return isUncategorizedBudgetExpense(t,categoryById);
    return familyCategoryIds.includes(t.category);
  }),[transactions,actualAsOfDay,isAllTransactions,merchantName,isUncategorized,categoryById,familyCategoryIds]);
  const withinPeriod=useCallback((t:Transaction)=>{
    const date=parseBudgetTransactionDate(t.date);
    if(!Number.isFinite(date.getTime()))return false;
    if(selectedDate)return date.toDateString()===selectedDate.toDateString();
    return !currentMonth||(date.getMonth()===currentMonth.getMonth()&&date.getFullYear()===currentMonth.getFullYear());
  },[selectedDate,currentMonth]);
  const allFamilyTransactions=useMemo(()=>allScopeTransactions.filter(withinPeriod),[allScopeTransactions,withinPeriod]);

  // Top level categories for ribbon when viewing "All"
  const topParentCategoriesStats = useMemo(() => {
    if (!isAllTransactions) return [];
    const parentCats = categories.filter(c => !c.parentId && c.id !== 'other');
    return parentCats.map(cat => {
      const catFamily=budgetCategoryDescendantIds(cat.id,categories);
      const spent=sumMoney((viewMode==='analytics'?warmFinancialRows(allFamilyTransactions):allFamilyTransactions).filter(t=>catFamily.includes(t.category)&&t.type==='expense').map(t=>t.amount));
      return {cat,spent,familyIds:catFamily};
    }).filter(item => item.spent > 0).sort((a, b) => b.spent - a.spent);
  }, [isAllTransactions, categories, allFamilyTransactions,viewMode]);

  // Sorted subcategory statistics by amount descending (only subcategories with active spending in period)
  const sortedSubcategoriesStats = useMemo(() => {
    return subcategories
      .map(sub => {
        const ids=budgetCategoryDescendantIds(sub.id,categories);
        const spent=sumMoney((viewMode==='analytics'?warmFinancialRows(allFamilyTransactions):allFamilyTransactions).filter(t=>ids.includes(t.category)&&t.type==='expense').map(t=>t.amount));
        return {sub,spent};
      })
      .filter(item => item.spent > 0)
      .sort((a, b) => b.spent - a.spent);
  }, [subcategories, allFamilyTransactions, categories,viewMode]);

  // Resolve the active category once, before applying the date filter.
  const categoryScopeTransactions=useMemo(()=>{
    if(isAllTransactions){
      if(!activeAllCatId)return allScopeTransactions;
      const ids=budgetCategoryDescendantIds(activeAllCatId,categories);
      return allScopeTransactions.filter(t=>ids.includes(t.category));
    }
    if(!activeSubcategoryId)return allScopeTransactions;
    const ids=budgetCategoryDescendantIds(activeSubcategoryId,categories);
    return allScopeTransactions.filter(t=>ids.includes(t.category));
  },[allScopeTransactions,isAllTransactions,activeAllCatId,activeSubcategoryId,categories]);
  const categoryTransactions=useMemo(()=>categoryScopeTransactions.filter(withinPeriod),[categoryScopeTransactions,withinPeriod]);

  // Recipient scope is shared by the registry, KPIs, chart, merchant breakdown and comparison.
  const familyTransactions=useMemo(()=>scopeAnalyticsPayee(categoryTransactions,payeeFilter),[categoryTransactions,payeeFilter]);
  const flowRows=useMemo(()=>warmFinancialRows(familyTransactions),[familyTransactions]);
  const transferRows=useMemo(()=>warmTransferRows(familyTransactions),[familyTransactions]);
  const analyticsScope=useMemo(()=>scopeAnalyticsPayee(categoryScopeTransactions,payeeFilter),[categoryScopeTransactions,payeeFilter]);
  const categoryComparisons=useMemo(()=>warmCategoryComparisons(analyticsScope,categories,currentMonth||new Date(),new Date(),selectedDate),[analyticsScope,categories,currentMonth,selectedDate]);


  // Check scroll overflow on render, resize and subcategory list change
  useEffect(() => {
    checkScrollOverflow();
    const el = subcatScrollRef.current;
    if (!el) return;

    const handleScroll = () => checkScrollOverflow();
    el.addEventListener('scroll', handleScroll, { passive: true });

    const resizeObserver = new ResizeObserver(() => checkScrollOverflow());
    resizeObserver.observe(el);
    window.addEventListener('resize', checkScrollOverflow);

    return () => {
      el.removeEventListener('scroll', handleScroll);
      resizeObserver.disconnect();
      window.removeEventListener('resize', checkScrollOverflow);
    };
  }, [checkScrollOverflow, sortedSubcategoriesStats]);

  // Keep the choices based on the category, not the selected recipient.
  const payeesStats = useMemo(() => {
    const map = new Map<string, { payee: string; count: number; spent: number }>();
    (viewMode==='analytics'?warmFinancialRows(categoryTransactions):categoryTransactions).forEach(t => {
      const p = analyticsPayeeName(t);
      if (!p) return;
      const existing = map.get(p) || { payee: p, count: 0, spent: 0 };
      existing.count += 1;
      if (t.type === 'expense') existing.spent=sumMoney([existing.spent,t.amount]);
      map.set(p, existing);
    });
    return Array.from(map.values()).filter(i => i.spent > 0).sort((a, b) => b.spent - a.spent);
  }, [categoryTransactions,viewMode]);

  // Search and operation type are registry-only filters.
  const filteredTransactions = useMemo(() => {
    return familyTransactions.filter(t => {
      if (typeFilter === 'expense' && t.type !== 'expense') return false;
      if (typeFilter === 'income' && t.type !== 'income') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const payeeMatch = (t.payee || '').toLowerCase().includes(q);
        const subcatMatch = (t.subcategory || '').toLowerCase().includes(q);
        const noteMatch = (t.note || '').toLowerCase().includes(q);
        const rawNoteMatch = (t.rawNote || '').toLowerCase().includes(q);
        const amountMatch = !settings.privacyMode&&String(t.amount).includes(q);
        const member = members.find(m => m.id === t.memberId);
        const memberMatch = member ? member.name.toLowerCase().includes(q) : false;
        return payeeMatch || subcatMatch || noteMatch || rawNoteMatch || amountMatch || memberMatch;
      }

      return true;
    }).sort((a, b) => {
      const timeA = parseBudgetTransactionDate(a.date).getTime();
      const timeB = parseBudgetTransactionDate(b.date).getTime();
      return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
    });
  }, [familyTransactions, typeFilter, searchQuery, sortOrder, members,settings.privacyMode]);

  // Calculate Financial KPIs
  const {expense:totalExpense,income:totalIncome,net:netBalance}=useMemo(()=>monthlyMoneyTotals(familyTransactions),[familyTransactions]);

  const expenseCount = flowRows.filter(t => t.type === 'expense').length;
  const incomeCount = flowRows.filter(t => t.type === 'income').length;

  // Compare identical calendar days, with the same category and recipient scope as the registry.
  // Keep full-month registry totals independent from this comparable-day trend.
  const comparisonDay=new Date().toDateString();
  const periodComparison=useMemo(()=>selectedDate?null:overviewPeriodComparison(
    scopeAnalyticsPayee(categoryScopeTransactions,payeeFilter),currentMonth||new Date(),new Date()
  ),[categoryScopeTransactions,payeeFilter,currentMonth,selectedDate,comparisonDay]);
  const comparisonLabel=periodComparison?formatPeriodComparisonLabel(periodComparison):null;

  // Family members breakdown & percentage volume share
  const memberBreakdown = useMemo(() => {
    const map = new Map<string, { member: FamilyMember | null; expense: number; income: number; count: number }>();

    flowRows.forEach(t => {
      const key = t.memberId || 'unassigned';
      const existing = map.get(key) || {
        member: members.find(m => m.id === t.memberId) || null,
        expense: 0,
        income: 0,
        count: 0
      };

      if (t.type === 'expense') existing.expense = sumMoney([existing.expense,t.amount]);
      if (t.type === 'income') existing.income = sumMoney([existing.income,t.amount]);
      existing.count += 1;

      map.set(key, existing);
    });

    const totalVolume = sumMoney([totalExpense,totalIncome]) || 1;

    return Array.from(map.values())
      .map(item => {
        const volume = sumMoney([item.expense,item.income]);
        const share = chartBarPercent(volume,totalVolume);
        return { ...item, volume, share };
      })
      .sort((a, b) => b.volume - a.volume);
  }, [flowRows, members, totalExpense, totalIncome]);

  // Dynamic Aggregated Chart Data (Daily / Weekly & Peak Day)
  const aggregatedChartData=useMemo(()=>buildAnalyticsSeries(flowRows,currentMonth||new Date(),chartGranularity,selectedDate),[flowRows,currentMonth,chartGranularity,selectedDate,comparisonDay]);

  // Current Category Display info
  const currentActiveCategory = useMemo(() => {
    if (isAllTransactions && activeAllCatId) {
      return categories.find(c => c.id === activeAllCatId) || initialCategory;
    }
    if (activeSubcategoryId) {
      return categories.find(c => c.id === activeSubcategoryId) || initialCategory;
    }
    return parentCategory || initialCategory;
  }, [isAllTransactions, activeAllCatId, activeSubcategoryId, categories, parentCategory, initialCategory]);

  const title = isAllTransactions 
    ? (activeAllCatId ? (categories.find(c => c.id === activeAllCatId)?.label || 'Категория') : viewMode==='inspector'?'Лента':'Потоки')
    : (merchantName || (isUncategorized?'Без категории':currentActiveCategory?.label) || 'Реестр операций');

  // Lock body scroll with scrollbar compensation to eliminate layout shift/flicker
  useBodyScrollLock(open);

  const monthLabel = selectedDate?selectedDate.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):currentMonth 
    ? currentMonth.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })
    : 'Текущий месяц';

  const [isMobile, setIsMobile] = useState<boolean>(() => typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  const surface=useModalSurface(requestClose,{enabled:open&&!isMobile,initialSelector:'[aria-label="Закрыть"]'});

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const currentMonthFormatted = useMemo(() => {
    const d = selectedDate || currentMonth || new Date();
    const raw = d.toLocaleString('ru-RU', selectedDate?{day:'numeric',month:'long',year:'numeric'}:{month:'long',year:'numeric'}).replace(/\s+г\.?$/i, '');
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [currentMonth,selectedDate]);

  const selectedLimitCategoryId=isUncategorized?null:isAllTransactions?activeAllCatId:(activeSubcategoryId??parentCategory?.id??null);
  const {limit:categoryLimit,applicable:categoryLimitApplicable}=useMemo(()=>resolveAnalyticsCategoryLimit({
    categoryId:selectedLimitCategoryId,categories,budgets:settings.categoryBudgets,month:currentMonth,selectedDate,merchantName,payeeFilter,matchesBudgetScope:categoryBudgetScopeMatches
  }),[selectedLimitCategoryId,categories,settings.categoryBudgets,currentMonth,selectedDate,merchantName,payeeFilter,categoryBudgetScopeMatches]);

  const groupedTransactionsByDay = useMemo(() => groupBudgetTransactions(filteredTransactions,sortOrder).map(group=>{
    const d=parseBudgetTransactionDate(group.date);
    const weekday=d.toLocaleString('ru-RU',{weekday:'short'});
    const dayMonth=d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
    return {
      label:weekday.charAt(0).toUpperCase()+weekday.slice(1)+', '+dayMonth,
      dateObj:d,
      dayTotal:group.net,
      txs:group.transactions
    };
  }),[filteredTransactions,sortOrder]);

  const categoryTitle = isAllTransactions 
    ? 'Все операции за месяц' 
    : (isUncategorized?'Без категории':parentCategory?.label || initialCategory?.label || merchantName || 'Категория');
    
  const currentMember = useMemo(() => {
    return members.find(m => m.userId === auth.currentUser?.uid) || members[0] || null;
  }, [members]);

  if (isMobile) {
    return createPortal(
      <DrillDownMobile
        privacyMode={settings.privacyMode===true}
        payeeFilter={payeeFilter}
        payeeOptions={payeesStats.map(item=>item.payee)}
        setPayeeFilter={setPayeeFilter}
        ledgerFiltered={ledgerFiltered}
        categoryTitle={categoryTitle}
        currentMonthFormatted={currentMonthFormatted}
        totalExpense={totalExpense}
        totalIncome={totalIncome}
        netBalance={netBalance}
        expenseCount={expenseCount}
        incomeCount={incomeCount}
        comparisonLabel={comparisonLabel}
        categoryLimit={categoryLimit}
        categoryLimitApplicable={categoryLimitApplicable}
        avgDaily={aggregatedChartData.avgDaily}
        averageDays={aggregatedChartData.days}
        hasFutureAmounts={aggregatedChartData.hasFutureAmounts}
        memberBreakdown={memberBreakdown}
        groupedTransactionsByDay={groupedTransactionsByDay}
        familyTransactionsCount={familyTransactions.length}
        filteredTransactionsCount={filteredTransactions.length}
        typeFilter={typeFilter}
        setTypeFilter={setTypeFilter}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        sortOrder={sortOrder}
        setSortOrder={setSortOrder}
        onClose={requestClose} phase={phase}
        directAnalytics={initialView==='analytics'} feedActions={feedActions} categoryScopeOptions={isAllTransactions?topParentCategoriesStats.map(({cat})=>({id:cat.id,label:cat.label})):undefined} activeCategoryId={activeAllCatId} onCategoryScopeChange={isAllTransactions?(id=>{setPayeeFilter(null);setActiveAllCatId(id);}):undefined} flowRows={flowRows} transferRows={transferRows} categoryComparisons={categoryComparisons} flowPeriod={currentMonth} onPeriodChange={selectedDate?undefined:onPeriodChange}
        onEditTransaction={onEditTransaction}
        viewMode={viewMode}
        setViewMode={setViewMode}
        chartGranularity={chartGranularity}
        setChartGranularity={setChartGranularity}
        chartData={aggregatedChartData.list}
        chartSeriesFilter={chartSeriesFilter}
        setChartSeriesFilter={setChartSeriesFilter}
        familyTransactions={familyTransactions}
        monthLabel={monthLabel}
        currentMember={currentMember}
        categories={categories}
        members={members}
      />,
      document.body
    );
  }

  return createPortal(
    <DesktopDrillMotion phase={phase}>{pose=><div data-solis-portal="true" data-solis-drill-present={String(open)} aria-hidden={open?undefined:true} style={{pointerEvents:open?undefined:'none'}} className="fixed inset-0 z-[2000] flex items-center justify-center p-2 sm:p-4 md:p-6 select-none">
      {/* Glass Backdrop */}
      <motion.div 
        initial={pose.reduced?false:{opacity:0}} animate={pose.scrim}
        onClick={requestClose}
        className="absolute inset-0 bg-[#2E3230]/50 backdrop-blur-md" 
      />
      
      {/* Main Modal Inspector Card with LOCKED CONSTANT HEIGHT to prevent size jumping */}
      <motion.div {...(open?surface:{})} role={open?'dialog':undefined} aria-modal={open||undefined} aria-label={open?'Аналитика операций':undefined} data-testid={open?'transaction-drilldown':undefined} data-view={open?viewMode:undefined} data-warm-feed={open&&feedActions&&viewMode==='inspector'?'true':undefined} data-warm-flow={open&&viewMode==='analytics'?'true':undefined}
        initial={pose.reduced?false:pose.closedPose} animate={pose.panel}
        className="terra-editor-shell relative bg-[var(--terra-surface)] text-[var(--terra-ink)] w-full max-w-[1200px] rounded-2xl shadow-lg overflow-hidden flex flex-col h-[90dvh] max-h-[880px] min-h-0 border border-[var(--terra-border)]"
      >
        {open&&<>
        {/* 1. Unified Top Modal Header */}
        <div className="terra-editor-header bg-[var(--terra-surface)] border-b border-[var(--terra-border)] flex flex-wrap items-center justify-between px-3 sm:px-4 py-2 gap-3 shrink-0">
          
          {/* Category Branding & Title */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div 
              className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-xs shrink-0"
              style={{ backgroundColor: currentActiveCategory?.color || '#4A7C59' }}
            >
              {getIconById(currentActiveCategory?.icon || 'ShoppingBag', 22)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EAF2EC] dark:bg-green-950/40 text-[#2A4C34] dark:text-green-300 tracking-wide uppercase">
                  {ledgerFiltered?'По фильтрам ленты':actualAsOfDay?'Фактические операции':viewMode === 'inspector' ? 'История операций' : 'Аналитика трат'}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-headline font-semibold text-[#2E3230] dark:text-white tracking-tight leading-snug truncate mt-0.5">
                {initialView==='analytics'&&viewMode==='analytics'&&isAllTransactions&&!activeAllCatId?'Потоки':title}
              </h2>
            </div>
          </div>

          {/* Header Controls: Period Picker, Mode Switcher & Close Button */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Period Selector Button */}
            {(viewMode==='inspector'||!onPeriodChange||selectedDate)&&<div className="h-9 px-3 rounded-xl bg-[#F5F1EA] dark:bg-[#2C2C2E] text-xs font-semibold text-[#2E3230] dark:text-white flex items-center gap-2 border border-[#E4E0D8]/50 dark:border-white/10 shadow-2xs">
              <CalendarIcon className="w-3.5 h-3.5 text-[#4A7C59] dark:text-green-400" />
              <span className="capitalize">{monthLabel}</span>
            </div>}

            {/* Mode Switcher: Inspector vs Analytics */}
            <div className="flex items-center bg-[#F5F1EA] dark:bg-[#2C2C2E] p-1 rounded-xl border border-[#E4E0D8]/50 dark:border-white/10">
              <button 
                type="button"
                onClick={() => setViewMode('inspector')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'inspector'
                    ? 'bg-[var(--terra-surface)] text-[#2E3230] dark:text-white shadow-xs'
                    : 'text-[#68726B] dark:text-stone-400 hover:text-[#2E3230] dark:hover:text-white'
                }`}
                title="Реестр операций" aria-label="Реестр операций" aria-pressed={viewMode==='inspector'}
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Реестр</span>
              </button>
              <button 
                type="button"
                onClick={() => setViewMode('analytics')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'analytics'
                    ? 'bg-[#4A7C59] text-white shadow-xs'
                    : 'text-[#68726B] dark:text-stone-400 hover:text-[#2E3230] dark:hover:text-white'
                }`}
                title="Аналитика и графики трат" aria-label="Аналитика и графики трат" aria-pressed={viewMode==='analytics'}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Аналитика</span>
              </button>
            </div>

            <div className="h-5 w-px bg-[#E4E0D8] dark:bg-white/10 mx-0.5 hidden sm:block" />

            {/* Close Modal Button */}
            <button 
              type="button"
              onClick={requestClose}
              className="w-11 h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] flex items-center justify-center text-[#68726B] dark:text-stone-300 hover:bg-[#EAE6DE] dark:hover:bg-[#2C2C2E] transition-colors shrink-0 cursor-pointer"
              title="Закрыть" aria-label="Закрыть"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

        </div>

        {/* Categories or Subcategories Horizontal Ribbon with Smart Overflow Buttons */}
        {((sortedSubcategoriesStats.length > 0 && !isOtherOrTraining) || (isAllTransactions && topParentCategoriesStats.length > 0) || activeAllCatId!==null || activeSubcategoryId!==null) && (
          <div className="bg-[#FAF6F0] dark:bg-[#1C1C1E] px-4 sm:px-6 py-2.5 border-b border-[#E4E0D8] dark:border-white/10 shrink-0 flex items-center gap-2">
            {scrollOverflow.hasOverflow && scrollOverflow.canScrollLeft && (
              <button
                type="button"
                onClick={() => scrollSubcategories('left')}
                className="w-7 h-7 rounded-lg bg-[#F5F1EA] dark:bg-[#2C2C2E] text-[#2E3230] dark:text-stone-300 border border-[#E4E0D8]/60 dark:border-white/10 flex items-center justify-center shrink-0 hover:bg-[#4A7C59] hover:text-white transition cursor-pointer z-10"
                title="Прокрутить влево"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}

            <div 
              ref={subcatScrollRef}
              className="flex items-center gap-2 overflow-x-auto scroll-smooth no-scrollbar flex-1 py-0.5"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              <span className="text-[11px] font-bold text-[#68726B] dark:text-stone-400 uppercase tracking-wider shrink-0 mr-1">
                {isAllTransactions ? 'Категории:' : 'Подкатегории:'}
              </span>
              <button
                type="button"
                onClick={() => {setPayeeFilter(null);if(isAllTransactions)setActiveAllCatId(null);else setActiveSubcategoryId(null);}} aria-pressed={isAllTransactions?activeAllCatId===null:activeSubcategoryId===null}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  (isAllTransactions ? activeAllCatId === null : activeSubcategoryId === null)
                    ? 'bg-[#4A7C59] text-white shadow-xs'
                    : 'bg-[#F5F1EA] dark:bg-[#2C2C2E] text-[#2E3230] dark:text-stone-300 hover:bg-[#EAE6DE]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Все</span>
              </button>

              {/* Render items: either top categories or subcategories */}
              {isAllTransactions ? (
                topParentCategoriesStats.map(({ cat, spent }) => {
                  const isActive = activeAllCatId === cat.id;

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {setPayeeFilter(null);setActiveAllCatId(isActive ? null : cat.id);}} aria-pressed={isActive}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                        isActive
                          ? 'bg-[#4A7C59] text-white shadow-xs'
                          : 'bg-[#F5F1EA] dark:bg-[#2C2C2E] text-[#2E3230] dark:text-stone-300 hover:bg-[#EAE6DE]'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                      <span>{cat.label}</span>
                      <span className={`text-[10px] ${isActive ? 'opacity-90' : 'text-[var(--terra-muted)]'}`}>
                        ({formatAmount(spent)} ₽)
                      </span>
                    </button>
                  );
                })
              ) : (
                sortedSubcategoriesStats.map(({ sub, spent }) => {
                  const isActive = activeSubcategoryId === sub.id;

                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {setPayeeFilter(null);setActiveSubcategoryId(isActive ? null : sub.id);}} aria-pressed={isActive}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                        isActive
                          ? 'bg-[#4A7C59] text-white shadow-xs'
                          : 'bg-[#F5F1EA] dark:bg-[#2C2C2E] text-[#2E3230] dark:text-stone-300 hover:bg-[#EAE6DE]'
                      }`}
                    >
                      <span>{sub.label}</span>
                      <span className={`text-[10px] ${isActive ? 'opacity-90' : 'text-[var(--terra-muted)]'}`}>
                        ({formatAmount(spent)} ₽)
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {scrollOverflow.hasOverflow && scrollOverflow.canScrollRight && (
              <button
                type="button"
                onClick={() => scrollSubcategories('right')}
                className="w-7 h-7 rounded-lg bg-[#F5F1EA] dark:bg-[#2C2C2E] text-[#2E3230] dark:text-stone-300 border border-[#E4E0D8]/60 dark:border-white/10 flex items-center justify-center shrink-0 hover:bg-[#4A7C59] hover:text-white transition cursor-pointer z-10"
                title="Прокрутить вправо"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* The selection scopes both views and remains reversible even if its data disappears. */}
        {(payeesStats.length>0||payeeFilter!==null)&&(
          <div className="min-w-0 shrink-0 px-4 sm:px-6 border-b border-[var(--terra-border)] bg-[var(--terra-surface)]">
            <div role="group" aria-label="Получатель" className={FILTER_RAIL}>
              <span className="text-xs text-[var(--terra-muted)] shrink-0">Получатель</span>
              <button type="button" aria-pressed={payeeFilter===null} aria-label="Все получатели" onClick={()=>setPayeeFilter(null)} className={FILTER_CHIP+' '+(payeeFilter===null?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>Все ({viewMode==='analytics'?warmFinancialRows(categoryTransactions).length:categoryTransactions.length})</button>
              {payeesStats.map(({payee,spent})=>(
                <button type="button" key={payee} data-drilldown-payee={payee} aria-label={payee} aria-pressed={payeeFilter===payee} onClick={()=>setPayeeFilter(payeeFilter===payee?null:payee)} className={FILTER_CHIP+' '+(payeeFilter===payee?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>
                  {payee}{!settings.privacyMode&&<span className="text-xs">· {formatAmount(spent)} ₽</span>}
                </button>
              ))}
              {payeeFilter!==null&&!payeesStats.some(item=>item.payee===payeeFilter)&&(
                <button type="button" aria-pressed="true" aria-label={payeeFilter} onClick={()=>setPayeeFilter(null)} className={FILTER_CHIP+' '+FILTER_CHIP_ACTIVE}>{payeeFilter} · нет расходов</button>
              )}
            </div>
          </div>
        )}

        {/* 2. BODY CONTENT (Strict Fixed-Height Container) */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {viewMode === 'inspector' ? (
            /* ========================================================= */
            /* VIEW 1: MASTER-DETAIL SPLIT INSPECTOR                     */
            /* ========================================================= */
            <div className="grid grid-cols-1 lg:grid-cols-12 h-full min-h-0">
              
              {/* LEFT COLUMN: Interactive Analytics & Breakdown (5 cols) */}
              <aside data-warm-feed-summary className="lg:col-span-5 bg-[#F5F1EA]/70 dark:bg-[#18181A] border-r border-[#E4E0D8] dark:border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-4 h-full min-h-0 overflow-y-auto no-scrollbar">
                <div className="space-y-4">
                  
                  <DrillDownFilters searchQuery={searchQuery} setSearchQuery={setSearchQuery} typeFilter={typeFilter} setTypeFilter={setTypeFilter} count={familyTransactions.length} privacy={settings.privacyMode===true}/>

                  {/* Financial KPIs Stacked Cards */}
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#68726B] dark:text-stone-400">
                      Сводка за период
                      <div className="normal-case tracking-normal font-medium">Без внутренних переводов</div>
                    </div>

                    {/* Big Balance Card */}
                    <div className="warm-feed-kpi p-3.5 rounded-2xl bg-white dark:bg-[#242428] border border-[#E4E0D8]/60 dark:border-white/10 shadow-2xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#68726B] dark:text-stone-400 flex items-center gap-1">
                          <Scale className="w-3.5 h-3.5" />
                          <span>Итого</span>
                        </span>
                        <div className="mt-1 text-xl font-headline font-extrabold text-[#2E3230] dark:text-white">
                          {settings.privacyMode ? '••••••' : `${formatAmount(netBalance)} ₽`}
                        </div>
                      </div>
                      {!settings.privacyMode&&comparisonLabel&&<p data-testid="drilldown-period-comparison" className="min-w-0 max-w-[60%] text-right text-xs text-[var(--terra-muted)]">{comparisonLabel}</p>}
                    </div>

                    {/* Compact Income & Expense Dual Grid */}
                    <div className="grid grid-cols-2 gap-2.5">
                      {/* Income */}
                      <div className="warm-feed-kpi p-3 rounded-xl bg-white dark:bg-[#242428] border border-[#E4E0D8]/60 dark:border-white/10 shadow-2xs">
                        <div className="flex items-center gap-1 text-[#4A7C59] dark:text-green-400 text-[10px] font-bold uppercase tracking-wider">
                          <ArrowDownRight className="w-3.5 h-3.5" />
                          <span>Доход</span>
                        </div>
                        <div className="mt-1 text-base font-headline font-bold text-[#4A7C59] dark:text-green-400">
                          +{settings.privacyMode ? '•••' : `${formatAmount(totalIncome)} ₽`}
                        </div>
                        <span className="block text-[10px] text-[#68726B] dark:text-stone-400 mt-0.5">
                          {incomeCount} пополнений
                        </span>
                      </div>

                      {/* Expense */}
                      <div className="warm-feed-kpi p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/50 dark:border-rose-900/30 shadow-2xs">
                        <div className="flex items-center gap-1 text-rose-600 dark:text-rose-400 text-[10px] font-bold uppercase tracking-wider">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>Расход</span>
                        </div>
                        <div className="mt-1 text-base font-headline font-bold text-rose-600 dark:text-rose-400">
                          -{settings.privacyMode ? '•••' : `${formatAmount(totalExpense)} ₽`}
                        </div>
                        <span className="block text-[10px] text-[#68726B] dark:text-stone-400 mt-0.5">
                          {expenseCount} списаний
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Family Members Breakdown */}
                  {members.length>1&&<div className="warm-feed-kpi p-3.5 rounded-2xl bg-white dark:bg-[#242428] border border-[#E4E0D8]/60 dark:border-white/10 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#68726B] dark:text-stone-400">
                        Участники семьи
                      </span>
                      <span className="text-[11px] text-[#68726B] dark:text-stone-400">Доля оборота</span>
                    </div>

                    {settings.privacyMode?<p className="text-sm text-[var(--terra-muted)]">Суммы и доли скрыты</p>:memberBreakdown.map(({ member, expense, income, count, share }, index) => {
                      const name = member ? member.name : 'Без автора';
                      const initial = name.charAt(0).toUpperCase();

                      return (
                        <div key={index} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2">
                              <div 
                                className="w-5 h-5 rounded-full text-white font-bold text-[10px] flex items-center justify-center shrink-0"
                                style={{ backgroundColor: `color-mix(in srgb,${member?.color||'#4A7C59'} 55%,var(--accent-sage))` }}
                              >
                                {initial}
                              </div>
                              <span className="font-bold text-[#2E3230] dark:text-white">{name}</span>
                              <span className="text-[10px] text-[#68726B] dark:text-stone-400">
                                ({count} операций)
                              </span>
                            </div>
                            <span className="font-headline font-semibold text-xs text-[#2E3230] dark:text-white">
                              {formatAmount(sumMoney([expense,income]))} ₽ · {formatAnalyticsShare(share)}
                            </span>
                          </div>
                          <div className="w-full bg-[#EAE6DE] dark:bg-stone-800 h-1.5 rounded-full overflow-hidden">
                            <div 
                              className="h-full rounded-full terra-progress" 
                              style={{ width: `${chartBarPercent(share,100)}%`, backgroundColor: `color-mix(in srgb,${member?.color||'#4A7C59'} 55%,var(--accent-sage))` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>}

                </div>
              </aside>

              {/* RIGHT COLUMN: Streamlined Transaction Timeline Stream (7 cols) */}
              <DrillDownTransactionList
                transactions={filteredTransactions}
                categories={categories}
                members={members}
                settings={settings}
                sortOrder={sortOrder}
                onToggleSortOrder={() => setSortOrder(prev => prev === 'newest' ? 'oldest' : 'newest')}
                onEditTransaction={onEditTransaction}
                allTransactionsCount={familyTransactions.length} feedActions={feedActions}
              />

            </div>
          ) : (
            /* ========================================================= */
            /* VIEW 2: CATEGORY ANALYTICS & CHARTS                       */
            /* ========================================================= */
            <div className="p-3 sm:p-6 space-y-4 h-full min-w-0 overflow-y-auto overscroll-y-contain">
              
              <WarmFlowPeriod period={currentMonth} onChange={selectedDate?undefined:onPeriodChange}/>
              <DrillDownAnalyticsSummary
                privacyMode={settings.privacyMode===true} totalExpense={totalExpense} totalIncome={totalIncome}
                netBalance={netBalance} avgDaily={aggregatedChartData.avgDaily} averageDays={aggregatedChartData.days}
                comparisonLabel={comparisonLabel} categoryLimit={categoryLimit} categoryLimitApplicable={categoryLimitApplicable} payeeFilter={payeeFilter}
              />

              {/* 2. Interactive SVG Chart Section (CLIPPED TO PREVENT LINES LEAKING OUTSIDE) */}
              {settings.privacyMode?<p role="status" className="rounded-xl bg-[var(--terra-surface)] p-4 text-sm text-[var(--terra-muted)]">График скрыт в режиме приватности</p>:<DrillDownAnalyticsChart
                familyTransactions={flowRows} transferRows={transferRows} comparisons={categoryComparisons} members={members} onEditTransaction={onEditTransaction} period={currentMonth} onPeriodChange={selectedDate?undefined:onPeriodChange}
                chartData={aggregatedChartData.list}
                hasFutureAmounts={aggregatedChartData.hasFutureAmounts}
                chartGranularity={chartGranularity}
                setChartGranularity={setChartGranularity}
                chartSeriesFilter={chartSeriesFilter}
                setChartSeriesFilter={setChartSeriesFilter}
                monthLabel={monthLabel}
                categories={categories}
              />}

              {/* Actual distribution by member */}
              {members.length>1&&<div className="grid grid-cols-1 gap-5">
                
                {/* Left Column: Family Distribution */}
                <div className={DASHBOARD_CARD+" space-y-3"}>
                  <div className="flex items-center justify-between pb-2 border-b border-[#E4E0D8] dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#4A7C59]" />
                      <h4 className={SECTION_HEADING}>
                        Распределение по участникам семьи
                      </h4>
                    </div>
                    <span className="text-[11px] text-[var(--terra-muted)]">Доля оборота</span>
                  </div>

                  <div className="space-y-3.5">
                    {settings.privacyMode?<p className="text-sm text-[var(--terra-muted)]">Суммы и доли скрыты</p>:memberBreakdown.map(({ member, expense, income, count, share }, index) => {
                      const name = member ? member.name : 'Семья';
                      const initial = name.charAt(0).toUpperCase();

                      return (
                        <div key={index} className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <div className="flex items-center gap-2">
                              <div 
                                className="w-6 h-6 rounded-full text-white font-bold text-[11px] flex items-center justify-center shrink-0"
                                style={{ backgroundColor: `color-mix(in srgb,${member?.color||'#4A7C59'} 55%,var(--accent-sage))` }}
                              >
                                {initial}
                              </div>
                              <span className="font-bold text-[#2E3230] dark:text-white">{name}</span>
                              <span className="text-[11px] text-[var(--terra-muted)]">({count} операций)</span>
                            </div>
                            <span className="font-headline font-bold text-[#2E3230] dark:text-white text-sm">
                              {formatAmount(sumMoney([expense,income]))} ₽ <span className="text-xs font-normal text-[var(--terra-muted)]">({formatAnalyticsShare(share)} оборота)</span>
                            </span>
                          </div>
                          <div className="w-full bg-[#EAE6DE] dark:bg-stone-800 h-2.5 rounded-full overflow-hidden">
                            <div 
                              className="h-full rounded-full terra-progress" 
                              style={{ width: `${chartBarPercent(share,100)}%`, backgroundColor: `color-mix(in srgb,${member?.color||'#4A7C59'} 55%,var(--accent-sage))` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>


                </div>

              </div>}

              {/* Modal Footer in Analytics */}
              <div className="pt-4 border-t border-[#E4E0D8] dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-[#68726B] dark:text-stone-400">
                  Аналитика построена на основе <strong className="text-[#2E3230] dark:text-white">{flowRows.length}</strong> операций за период без внутренних переводов
                </div>

                <button 
                  type="button"
                  onClick={() => setViewMode('inspector')}
                  className="h-9 px-4 rounded-xl bg-[#F5F1EA] hover:bg-[#EAE6DE] dark:bg-[#2C2C2E] text-xs font-bold text-[#2E3230] dark:text-white flex items-center gap-1.5 transition border border-[#E4E0D8]/60 dark:border-white/10 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-[#4A7C59]" />
                  <span>Назад к реестру операций</span>
                </button>
              </div>

            </div>
          )}
        </div>

        </>}
      </motion.div>
    </div>}</DesktopDrillMotion>,
    document.body
  );
};

export default function DrillDownModal(props:DrillDownModalProps){return <SolisModalVisit>{phase=><DrillDownVisit {...props} phase={phase}/>}</SolisModalVisit>;}
