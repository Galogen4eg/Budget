import {AnimatePresence} from 'framer-motion';
import {triggerWarmFeedback} from '../utils/warmFeedback';
import {currentWarmFeedbackScope} from '../utils/warmFeedback';
import './overview/heritage.css';
import './overview/warmKinetic.css';
import {SolisActions,SolisAllocation,SolisTrend,type SolisTrendReveal} from './overview/SolisPresentation';
import {solisSavingsLabel} from '../utils/solisPresentationMoney';
import {solisShoppingEstimate} from '../utils/solisHomePresentation';
import {buildMonthlyBudgetReport} from '../utils/budgetMonthlyReport';
import type {SolisRoute} from '../utils/solisNavigation';
import {SolisMonthlyReport,type SolisReportItem} from './overview/SolisMonthlyReport';
import {solisObservedTrend,solisEligibleExpenses} from '../utils/solisTrend';
import {WarmRollingMoney} from './overview/WarmRollingMoney';
import {WarmMonthlyLimitEditor, type WarmLimitDraft} from './overview/WarmMonthlyLimitEditor';
import {parseWarmMonthlyTarget,warmMonthlyTargetPatch} from '../utils/warmKineticMoney';
import {warmFutureDues} from '../utils/warmFiscalWave';
import {hiddenMenuTabs,MENU_TABS} from '../utils/menuNavigation';
import {TerraIconButton} from './TerraIconButton';
import { TerraEmptyState } from './TerraEmptyState';
import {TerraTransactionRow} from './TerraTransactionRow';
import {TerraMobileMonthPicker} from './TerraPeriodControls';
import { overviewCategoryShare, overviewChartGuide, overviewMonthResult, overviewRemainingToday, overviewPeriodComparison, overviewAttention, overviewWidgetOrder, overviewHistoryGroups, overviewEventMembers, overviewNewOperationDate, overviewUpcomingWeek, overviewDailyStatusText, overviewWeekWindow, overviewHistoryDetail, type OverviewWidgetId } from '../utils/overviewPresentation';
import React, { useState, useMemo, useCallback, useLayoutEffect, useEffect, useRef } from 'react';
import { 
  AlertTriangle, TrendingUp, TrendingDown, ArrowDownRight, Lock, 
  Plus, Sparkles, Users, User, Settings, Eye, EyeOff, 
  Check, ChevronRight, ChevronLeft, ArrowRight,
  HelpCircle, ShieldAlert, ChevronDown, ShoppingCart,
  Star, Smartphone, Utensils, Store, Tag, Gift, Activity, Car, CreditCard
} from 'lucide-react';
import { Transaction, AppSettings, Category, FamilyMember, ShoppingItem, MandatoryExpense, FamilyEvent } from '../types';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import useQuickShopping from '../hooks/useQuickShopping';
import QuickShoppingWidget from './QuickShoppingWidget';
import ReserveDetailsModal from './ReserveDetailsModal';
import CategoriesModal from './CategoriesModal';
import DayDetailModal from './DayDetailModal';
import BrandIcon from './BrandIcon';
import TerraMobileHeader from './TerraMobileHeader';
import {SolisChromeContext} from './SolisHeader';
import { FILTER_CHIP_ACTIVE, SURFACE_CARD, SECTION_HEADING, DASHBOARD_CARD, TOOLBAR_ACTION, TOOLBAR_ACTION_IDLE, ICON_ACTION } from './filterUiTokens';
import { OverviewHeaderBar, OverviewDesktopMonthPicker } from './overview/OverviewHeaderBar';
import { OverviewMetricsCards } from './overview/OverviewMetricsCards';
import { OverviewExpenseChart } from './overview/OverviewExpenseChart';
import { OverviewCategoriesModal } from './overview/OverviewCategoriesModal';
import { CategoryShareRail } from './CategoryShareRail';
import { OverviewRecentTransactions } from './overview/OverviewRecentTransactions';
import { getMerchantBrandKey } from '../utils/categorizer';
import { shiftCalendarMonth } from '../utils/calendarMonthNavigation';
import { getIconById } from '../constants';
import { fixPrepositions } from '../utils/typography';
import { budgetDailyLimit, sumMoney, daysUntilNextSalary, formatBudgetMoney, cents, money, parseBudgetTransactionDate, budgetTransactionMonth, budgetTransactionDay,isSavingsAccountTransfer } from '../utils/budgetFinancialMath';
import {projectSavingsAccount} from '../utils/savingsAccount';
import { buildBudgetCategoryBreakdown } from '../utils/budgetCategoryBreakdown';
import {analyticsDateElapsed} from '../utils/analyticsPresentation';
import {buildCategoryBudgetRows,forecastUntilSalary} from '../utils/budgetPlanning';
import {overviewLimitState} from '../utils/overviewLimitState';
import { calculateFamilyBudgetProjection } from '../utils/familyBudgetProjection';
import { planMandatoryDebtChanges, projectResolvedDebtLinks } from '../utils/debtPaymentSync';
import { toast } from 'sonner';

const RESERVE_PAYMENT_ERROR_TOAST = 'overview-reserve-payment-error';

interface TerraOverviewProps {
  onOpenAddModal: () => void;
  onOpenAddModalForDate?:(date:Date)=>void;
  onAddCategory?:(category:Category)=>void|Promise<void>;
  onOpenAIChat: () => void;
  onOpenSettings: () => void;
  onOpenNotifications?: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onNavigateTab: (tabId: string) => void;
  onNavigateSolis?: (route:SolisRoute)=>void;
  onOpenSolisHistory?:()=>void;
  solisActive?:boolean;
  onDrillDown: (categoryId: string) => void;
  onEditMandatoryExpense?: (expense: MandatoryExpense) => void;
  currentMonth?: Date;
  onMonthChange?: (date: Date) => void;
  onOpenAddEventModal?: () => void;
  onEditEvent?: (event: FamilyEvent) => void;
}

const OVERVIEW_CATEGORY_PREVIEW_LIMIT = 6;

const TerraOverview: React.FC<TerraOverviewProps> = ({
  onOpenAddModal,
  onOpenAddModalForDate,onAddCategory,
  onOpenAIChat,
  onOpenSettings,
  onOpenNotifications,
  onEditTransaction,
  onNavigateTab,onNavigateSolis,onOpenSolisHistory,solisActive=true,
  onDrillDown,
  onEditMandatoryExpense,
  currentMonth,
  onMonthChange,
  onOpenAddEventModal,
  onEditEvent
}) => {
  const externalChrome=React.useContext(SolisChromeContext);
  const { 
    transactions:allTransactions,
    displayTransactions:transactions,
    setTransactions,
    filteredTransactions, 
    currentMonthSpent, 
    displayGoals:goals, debts,
    financialSettings, displaySettings:settings, householdPersonal, personalDisplayOnly, personalOpeningKnown,familyWorkspace,familyPersonalOpeningKnown,
    updateSettings, updateMandatoryPaymentBundle, settingsReady, financialDataStatus,
    members, displayMembers,
    categories, 
    shoppingItems, shoppingReady,
    setShoppingItems, 
    events,
    budgetMode, 
    setBudgetMode, 
    savingsRate 
  } = useData();
  
  const { user: firebaseUser, familyId } = useAuth();
  const personalOnly=householdPersonal||personalDisplayOnly;
  const canSwitchScope=!personalOnly&&members.length>1;
  const hiddenTabs=hiddenMenuTabs(settings.enabledTabs);
  const hiddenSections=hiddenTabs.length>0?<section aria-label="Другие разделы" data-testid="overview-hidden-sections" className="min-w-0 space-y-1">
    {hiddenTabs.length>1&&<h2 className="text-sm font-semibold text-[var(--terra-ink)]">Другие разделы</h2>}
    <div className="flex flex-wrap gap-2 min-w-0">
      {MENU_TABS.filter(tab=>hiddenTabs.includes(tab.id)).map(tab=><button key={tab.id} type="button" onClick={()=>onNavigateTab(tab.id==='budget'?'budget-dashboard':tab.id)} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' max-w-full'}>{tab.label}<ChevronRight size={14} aria-hidden="true"/></button>)}
    </div>
  </section>:null;
  const showShopping=settings.widgets?.find(w=>w.id==='shopping')?.isVisible!==false;
  const showWeekEvents=settings.widgets?.find(w=>w.id==='week_events')?.isVisible!==false;

  const overviewRef=useRef<HTMLDivElement>(null);
  const desktopSummaryRef=useRef<HTMLElement>(null);
  const [wideDesktop,setWideDesktop]=useState(false);
  useLayoutEffect(()=>{
    const element=desktopSummaryRef.current;
    if(!element)return;
    const update=()=>setWideDesktop(element.getBoundingClientRect().width>=880);
    update();
    const observer=new ResizeObserver(update);
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);

  const [chartScale, setChartScale] = useState<'day' | 'week' | 'month'>('day');
  const [chartWeek,setChartWeek]=useState<{month:string;start:Date}|null>(null);
  const [isReserveModalOpen, setIsReserveModalOpen] = useState(false);
  const [monthReport,setMonthReport]=useState<{scope:string;open:boolean}|null>(null);
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [allCategoriesOpen,setAllCategoriesOpen]=useState(false);
  const [selectedCatModalId, setSelectedCatModalId] = useState<string | null>(null);
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  const [selectedDayDetailDate, setSelectedDayDetailDate] = useState<Date | null>(null);

  // Synchronized or internal month state
  const [internalMonth, setInternalMonth] = useState<Date>(() => new Date());
  const activeMonth = currentMonth || internalMonth;
  const handleMonthChange = useCallback((d: Date) => {
    if (onMonthChange) {
      onMonthChange(d);
    } else {
      setInternalMonth(d);
    }
  }, [onMonthChange]);

  const handleStepMonth = useCallback((step: number) => {
    handleMonthChange(shiftCalendarMonth(activeMonth, step));
  }, [activeMonth, handleMonthChange]);

  const realToday = new Date();
  const now = realToday;
  const openEmptyMonthOperation = () => {
    const date=overviewNewOperationDate(activeMonth,realToday);
    if(date&&onOpenAddModalForDate)onOpenAddModalForDate(date);
    else onOpenAddModal();
  };
  const isCurrentCalendarMonth = 
    activeMonth.getMonth() === realToday.getMonth() && 
    activeMonth.getFullYear() === realToday.getFullYear();
  
  const currentDay = isCurrentCalendarMonth 
    ? realToday.getDate() 
    : (activeMonth < realToday ? new Date(activeMonth.getFullYear(), activeMonth.getMonth() + 1, 0).getDate() : 0);
  
  const currentMonthKey = `${activeMonth.getFullYear()}-${String(activeMonth.getMonth() + 1).padStart(2, '0')}`;
  
  // Russian Month Label (e.g. "Май 2025")
  const currentMonthName = useMemo(() => {
    const raw = activeMonth.toLocaleString('ru-RU', { month: 'long', year: 'numeric' }).replace(/\s+г\.?$/u, '');
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [activeMonth]);

  // Russian Month Prepositional (e.g. "мае", "сентябре")
  const currentMonthNamePrepositional = useMemo(() => {
    const prepositionalMonths = [
      'январе', 'феврале', 'марте', 'апреле', 'мае', 'июне',
      'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'
    ];
    return prepositionalMonths[activeMonth.getMonth()] || activeMonth.toLocaleString('ru-RU', { month: 'long' });
  }, [activeMonth]);

  // Options list for month picker dropdown
  const monthOptions = useMemo(() => {
    const list: { key: string; label: string; date: Date }[] = [];
    const base = new Date();
    for (let offset = -5; offset <= 1; offset++) {
      const d = new Date(base.getFullYear(), base.getMonth() + offset, 1);
      const label = d.toLocaleString('ru-RU', { month: 'long', year: 'numeric' }).replace(/\s+г\.?$/u, '');
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      list.push({ key, label, date: d });
    }
    return list.reverse();
  }, []);

  // Current Member Identification
  const currentMember = useMemo(() => {
    // Never present another family member as the current user.
    return members.find(m => m.userId && m.userId === firebaseUser?.uid)
      || { id: 'unlinked', name: 'Профиль не привязан', color: '#4A7C59' };
  }, [members, firebaseUser]);

  // Quick Shopping Management (Managed via Custom Hook)
  const {
    newShoppingTitle,
    setNewShoppingTitle,
    isAddingShopping,
    pendingShoppingIds,completion:quickShoppingCompletion,presentedShoppingItems,
    liveParsedShopping,
    handleToggleShopping,
    handleAddShoppingInline,
  } = useQuickShopping({
    shoppingItems,
    setShoppingItems,
    familyId,uid:firebaseUser?.uid,
    // Empty means no linked profile; never attribute a purchase to another member.
    currentMemberId: members.find(m => m.userId && m.userId === firebaseUser?.uid)?.id || '',
  });

  const memberInitial = (currentMember.name || 'П').charAt(0).toUpperCase();

  // Salary dates and remaining days
  const salaryDates = settings.salaryDates && settings.salaryDates.length > 0 
    ? settings.salaryDates 
    : [settings.startOfMonthDay || 1];

  const daysRemaining = isCurrentCalendarMonth
    ? daysUntilNextSalary(realToday, salaryDates) : 0;

  // Transactions this month
  const currentMonthTransactions = useMemo(() => {
    return filteredTransactions.filter(t => {
      const d = parseBudgetTransactionDate(t.date);
      return d.getMonth() === activeMonth.getMonth() && d.getFullYear() === activeMonth.getFullYear();
    });
  }, [filteredTransactions, activeMonth]);

  // Family commitments and spendable cash are shared even when personal
  // history is selected. Never apply the family's opening balance to one member.
  const familyMonthTransactions = useMemo(() => transactions.filter(tx => {
    const d = parseBudgetTransactionDate(tx.date);
    return d.getMonth() === activeMonth.getMonth() && d.getFullYear() === activeMonth.getFullYear();
  }), [transactions, activeMonth]);

  const displayMonthSpent = useMemo(() => {
    return sumMoney(currentMonthTransactions.filter(t=>t.type==='expense'&&!isSavingsAccountTransfer(t)).map(t=>t.amount));
  }, [currentMonthTransactions]);

  const displayMonthIncome = useMemo(() => sumMoney(currentMonthTransactions.filter(t=>t.type==='income'&&!isSavingsAccountTransfer(t)).map(t=>t.amount)),[currentMonthTransactions]);

  // Always use the same shared projection as the Budget section.
  const relevantMandatoryExpenses = useMemo(() => settings.mandatoryExpenses || [], [settings.mandatoryExpenses]);
  const familyProjection = useMemo(() => calculateFamilyBudgetProjection({
    transactions,
    monthTransactions: familyMonthTransactions,
    bills: projectResolvedDebtLinks(relevantMandatoryExpenses,debts,financialSettings.mandatoryExpenses),
    categories,
    manuallyPaidIds: settings.manualPaidExpenses?.[currentMonthKey] || [],
    initialBalance: settings.initialBalance,
    initialBalanceDate: settings.initialBalanceDate,
    enableSmartReserve: settings.enableSmartReserve,
    savingsRate: settings.savingsRate ?? savingsRate,
    manualReservedAmount: settings.manualReservedAmount,
    goalSavedAmounts: goals.map(goal => goal.currentAmount || 0),
    paymentContext:personalDisplayOnly?{bills:projectResolvedDebtLinks(financialSettings.mandatoryExpenses,debts),transactions:allTransactions.filter(tx=>budgetTransactionMonth(tx.date)===currentMonthKey),manuallyPaidIds:financialSettings.manualPaidExpenses?.[currentMonthKey]||[]}:undefined
  }), [personalDisplayOnly,financialSettings,allTransactions,transactions, debts, familyMonthTransactions, relevantMandatoryExpenses, categories,
      settings.manualPaidExpenses, currentMonthKey, settings.initialBalance,
      settings.initialBalanceDate, settings.enableSmartReserve,
      settings.savingsRate, savingsRate, settings.manualReservedAmount, goals]);

  const paymentStates = familyProjection.monthlyPaymentStates;
  const unpaidMandatoryTotal = familyProjection.mandatoryReserve;
  const detailedMandatoryExpenses = useMemo(() => {
    const states = new Map(paymentStates.map(state => [state.id, state]));
    const day = isCurrentCalendarMonth ? now.getDate() : 0;
    return relevantMandatoryExpenses.map(expense => {
      const status = states.get(expense.id)!;
      return {
        expense,
        amountNeeded: status.amountNeeded,
        paidAmount: status.paidAmount,
        isPaid: status.isPaid,
        isManuallyPaid: status.isManuallyPaid,
        isOverdue: !status.isPaid && day > 0 && expense.day < day,
        subtitle: `Обязательный регулярный платёж (${expense.day} число)`
      };
    });
  }, [relevantMandatoryExpenses, paymentStates, isCurrentCalendarMonth, now]);

  const handleToggleMandatoryPaid = useCallback(async (expenseId: string, isPaid: boolean) => {
    const existing = financialSettings.manualPaidExpenses?.[currentMonthKey] || [];
    const updated = isPaid
      ? Array.from(new Set([...existing, expenseId]))
      : existing.filter(id => id !== expenseId);
    // Remove only the manual acknowledgment. Recorded operations remain in the ledger.
    if(!isPaid&&!existing.includes(expenseId))return false;
    const bill = relevantMandatoryExpenses.find(expense => expense.id === expenseId);
    if(!bill)return false;
    try {
      const {debtChanges,balanceRestored}=planMandatoryDebtChanges([expenseId],debts,allTransactions,financialSettings,activeMonth,isPaid);
      await updateMandatoryPaymentBundle({
        mandatoryExpenses:financialSettings.mandatoryExpenses,
        manualPaidExpenses:{ [currentMonthKey]:updated }
      }, debtChanges);
      toast.dismiss(RESERVE_PAYMENT_ERROR_TOAST);
      if(balanceRestored===false)toast.info('Отметка снята без изменения остатка. При необходимости уточните остаток в редакторе долга.');
    } catch(error) {
      toast.error(error instanceof Error?error.message:'Не удалось сохранить отметку платежа и связанный долг.',{id:RESERVE_PAYMENT_ERROR_TOAST});
      return false;
    }
    return true;
  }, [financialSettings, currentMonthKey, relevantMandatoryExpenses, debts, allTransactions, activeMonth, updateMandatoryPaymentBundle]);

  const handlePayMandatoryExpenses = useCallback(async (expenseIds: string[]) => {
    const existing = financialSettings.manualPaidExpenses?.[currentMonthKey] || [];
    const updated = Array.from(new Set([...existing,...expenseIds]));
    try {
      const {debtChanges}=planMandatoryDebtChanges(expenseIds,debts,allTransactions,financialSettings,activeMonth,true);
      await updateMandatoryPaymentBundle({
        mandatoryExpenses:financialSettings.mandatoryExpenses,
        manualPaidExpenses:{ [currentMonthKey]:updated }
      }, debtChanges);
      toast.dismiss(RESERVE_PAYMENT_ERROR_TOAST);
    } catch(error) {
      toast.error(error instanceof Error?error.message:'Не удалось записать оплату обязательств и связанных долгов.',{id:RESERVE_PAYMENT_ERROR_TOAST});
      return false;
    }
    return true;
  }, [financialSettings,currentMonthKey,debts,allTransactions,activeMonth,updateMandatoryPaymentBundle]);

  const sharedLedger = familyProjection.ledger;
  const savingsAmount = familyProjection.savingsReserve;
  const manualReserved = familyProjection.manualReserve;
  const reservedAmount = familyProjection.reservedAmount;
  const availableBalance = familyProjection.availableBalance;
  const dailyLimit = personalOpeningKnown ? budgetDailyLimit(sharedLedger, reservedAmount, daysRemaining) : 0;

  // Today's spending
  const todayTransactions = useMemo(() => {
    const todayStr = realToday.toDateString();
    return transactions.filter(t => {
      const d = parseBudgetTransactionDate(t.date);
      return d.toDateString() === todayStr && t.type === 'expense' && !isSavingsAccountTransfer(t);
    });
  }, [transactions, realToday]);

  const spentToday = useMemo(() => {
    return sumMoney(todayTransactions.map(t => t.amount));
  }, [todayTransactions]);

  const isOverDailyLimit = dailyLimit > 0 && spentToday > dailyLimit;
  const overLimitDelta = money(Math.max(0,cents(spentToday)-cents(dailyLimit)));
  const dailyLimitDisplay=overviewLimitState(spentToday,dailyLimit);
  const dailyUsagePercent=dailyLimitDisplay?.barWidth??0;
  const dailyUsageLabel=(dailyLimitDisplay?.percentage??0).toLocaleString("ru-RU",{maximumFractionDigits:1})+"%";

  const periodComparison=useMemo(()=>overviewPeriodComparison(filteredTransactions,activeMonth,realToday),[filteredTransactions,activeMonth,currentDay]);
  const monthResult=overviewMonthResult(displayMonthIncome,displayMonthSpent);
  const remainingToday=overviewRemainingToday(dailyLimit,spentToday,personalOpeningKnown);

  // A family budget target must not be reported as a personal spending target.
  const guideApplicable = budgetMode === 'family' || personalOnly;
  const futureDues=warmFutureDues(detailedMandatoryExpenses,new Date(activeMonth.getFullYear(),activeMonth.getMonth()+1,0).getDate(),currentDay,guideApplicable);
  const chartDailyLimit = overviewChartGuide('day', settings.targetMonthlyBudget, dailyLimit, guideApplicable).value;
  const actualMonthlyLimit=overviewChartGuide('month',settings.targetMonthlyBudget,dailyLimit,guideApplicable).value;
  // The financial draft is month-specific; the visual odometer retains its
  // significance tracks across month changes only within the SAME actor/scope.
  const rollingMoneyScopeKey=[familyId??'demo',firebaseUser?.uid??'local',householdPersonal?'household-personal':personalDisplayOnly?'personal-display':budgetMode].join(':');
  const reportScopeKey=rollingMoneyScopeKey+':'+currentMonthKey;
  const reportPersonal=personalOnly||budgetMode==='personal';
  const reportOwnKnown=familyId?familyWorkspace.policyStatus==='ready'&&familyWorkspace.membersStatus==='ready'&&Boolean(familyWorkspace.ownMemberId):currentMember.id!=='unlinked';
  const reportFlowKnown=!reportPersonal||reportOwnKnown;
  const reportBalanceKnown=isCurrentCalendarMonth&&(personalOnly?reportOwnKnown&&(familyId?familyPersonalOpeningKnown:personalOpeningKnown):budgetMode==='family'&&personalOpeningKnown);
  const reportVisible=solisActive&&financialDataStatus==='ready'&&settingsReady&&monthReport?.scope===reportScopeKey;
  const reportValues=useMemo(()=>reportVisible&&reportFlowKnown?buildMonthlyBudgetReport(filteredTransactions,categories,settings.categoryBudgets??{},activeMonth):null,[reportVisible,reportFlowKnown,filteredTransactions,categories,settings.categoryBudgets,activeMonth]);
  const reportDeposits=reportFlowKnown?sumMoney(currentMonthTransactions.filter(t=>t.type==='expense'&&isSavingsAccountTransfer(t)).map(t=>t.amount)):null;
  const reportRows:readonly SolisReportItem[]=[
    {id:'income',label:'Реальные доходы',value:reportValues?.income??null},
    {id:'expense',label:'Потребительские расходы',value:reportValues?.expense??null},
    {id:'deposits',label:'Переводы в накопления (отдельно)',value:reportDeposits},
    {id:'balance',label:'Текущий учётный остаток',value:reportBalanceKnown?sharedLedger:null},
    {id:'reserve',label:'Общий резерв',value:reportBalanceKnown?reservedAmount:null},
    {id:'available',label:'Доступно к тратам',value:reportBalanceKnown?availableBalance:null}
  ];
  const reportNote=!reportFlowKnown?'Свяжите свой аккаунт с участником семьи, чтобы видеть личные операции.':!reportBalanceKnown?(reportPersonal&&!personalOnly?'Семейный остаток не относится к фильтру личных операций.':!isCurrentCalendarMonth?'Учётный остаток и резерв показаны только для текущего месяца; исторический остаток не рассчитывается.':'Начальный остаток личного бюджета не подтверждён.'):'Резерв не является расходом. Остаток рассчитан по сохранённым операциям, это не банковская выписка.';
  useEffect(()=>{if(!solisActive||financialDataStatus!=='ready'||!settingsReady||monthReport&&monthReport.scope!==reportScopeKey)setMonthReport(null);},[solisActive,financialDataStatus,settingsReady,reportScopeKey,monthReport]);
  const openMonthReport=()=>{if(solisActive&&financialDataStatus==='ready'&&settingsReady)setMonthReport({scope:reportScopeKey,open:true});};
  const closeMonthReport=()=>setMonthReport(previous=>previous?{...previous,open:false}:null);
  const openSolisLimits=()=>onNavigateSolis?onNavigateSolis({hub:'operations',section:'limits',tab:'budget'}):onNavigateTab('budget-dashboard');

  const limitContextKey=[rollingMoneyScopeKey,currentMonthKey].join(':');
  const [limitDraft,setLimitDraft]=useState<WarmLimitDraft|null>(null);
  const [pendingLimit,setPendingLimit]=useState<{key:string;base:number}|null>(null);
  const [limitError,setLimitError]=useState('');
  const pendingLimitRef=useRef(false);
  const canEditMonthlyLimit=guideApplicable&&isCurrentCalendarMonth&&!settings.privacyMode&&settingsReady&&financialDataStatus==='ready'&&(!familyId||Boolean(firebaseUser?.uid&&navigator.onLine));
  const shownLimitDraft=(!settings.privacyMode&&guideApplicable&&isCurrentCalendarMonth&&limitDraft?.key===limitContextKey)?limitDraft:null;
  // updateSettings publishes a pending intent optimistically. Keep the existing
  // confirmed label until the promise acknowledges this exact scoped write.
  const totalMonthlyLimit=pendingLimit?.key===limitContextKey?pendingLimit.base:actualMonthlyLimit;
  const staleLimitDraft=Boolean(shownLimitDraft&&!pendingLimit&&shownLimitDraft.base!==actualMonthlyLimit);
  const parsedPreview=shownLimitDraft&&!staleLimitDraft?parseWarmMonthlyTarget(shownLimitDraft.raw):null;
  const previewMonthlyLimit=parsedPreview??totalMonthlyLimit;
  useEffect(()=>{
    // Rendering already excludes stale or private drafts synchronously.
    if(!shownLimitDraft){setLimitDraft(null);setLimitError('');}
  },[limitContextKey,settings.privacyMode,guideApplicable,isCurrentCalendarMonth]);
  const openMonthlyLimit=()=>{
    if(!canEditMonthlyLimit||pendingLimitRef.current)return;
    const base=actualMonthlyLimit;
    setLimitError('');
    setLimitDraft({key:limitContextKey,base,raw:String(base),sliderMax:Math.max(100000,Math.ceil(Math.max(base,displayMonthSpent)/10000)*10000)});
  };
  const cancelMonthlyLimit=()=>{if(!pendingLimitRef.current){setLimitDraft(null);setLimitError('');}};
  const changeMonthlyLimit=(raw:string)=>{if(!pendingLimitRef.current)setLimitDraft(prev=>prev?.key===limitContextKey?{...prev,raw}:prev);};
  const applyMonthlyLimit=async()=>{
    if(!canEditMonthlyLimit||!shownLimitDraft||staleLimitDraft||pendingLimitRef.current)return;
    const amount=parseWarmMonthlyTarget(shownLimitDraft.raw);
    if(amount===null)return;
    if(amount===shownLimitDraft.base){cancelMonthlyLimit();return;}
    const patch=warmMonthlyTargetPatch(amount,{householdPersonal,personalDisplayOnly,budgetMode});
    if(!patch)return;
    pendingLimitRef.current=true;setPendingLimit({key:limitContextKey,base:shownLimitDraft.base});setLimitError('');
    const submittedKey=limitContextKey,feedbackScope=currentWarmFeedbackScope();
    try{
      await updateSettings(patch);
      if(feedbackScope===currentWarmFeedbackScope())triggerWarmFeedback("success");
      setLimitDraft(prev=>prev?.key===submittedKey?null:prev);
    }catch{
      setLimitError('Не удалось сохранить лимит. Повторите попытку.');
    }finally{
      pendingLimitRef.current=false;setPendingLimit(null);
    }
  };

  const weekWindow=overviewWeekWindow(activeMonth,realToday,chartWeek?.month===currentMonthKey?chartWeek.start:null);
  const selectChartWeek=(start:Date)=>setChartWeek({month:currentMonthKey,start});
  // Chart data: dynamics by day, week, or month
  const dynamicsData = useMemo(() => {
    const year = activeMonth.getFullYear();
    const month = activeMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    if (chartScale === 'day') {
      const dailyExpensesMap: Record<number, number> = {};
      currentMonthTransactions.forEach(t => {
        if (t.type === 'expense' && !isSavingsAccountTransfer(t)) {
          const day = parseBudgetTransactionDate(t.date).getDate();
          dailyExpensesMap[day] = sumMoney([dailyExpensesMap[day] || 0, t.amount]);
        }
      });

      const points: { label: string; fullLabel: string; dateObj: Date; amount: number; futureAmount:number; limit: number; isHigh: boolean; isCurrent: boolean; isFuture: boolean }[] = [];
      let sum = 0;
      let max = 0;
      let compliantDays = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        const amt = dailyExpensesMap[d] || 0;
        if (d <= currentDay) {
          sum = sumMoney([sum,amt]);
          if (amt > max) max = amt;
          if (chartDailyLimit <= 0 || amt <= chartDailyLimit) compliantDays++;
        }
        const fullDateStr = new Date(year, month, d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
        points.push({
          label: `${d}`,
          fullLabel: fullDateStr,
          dateObj: new Date(year, month, d),
          amount: amt,
          futureAmount: d <= currentDay ? 0 : amt,
          limit: chartDailyLimit,
          isHigh: chartDailyLimit > 0 && d <= currentDay ? amt > chartDailyLimit : false,
          isCurrent: isCurrentCalendarMonth && d === currentDay,
          isFuture: d > currentDay
        });
      }

      const avg = currentDay > 0 ? money(Math.round(cents(sum) / currentDay)) : 0;
      const complianceRate = currentDay > 0 ? Math.round((compliantDays / currentDay) * 100) : 100;

      return {
        points,
        avg,
        max,
        elapsedCount:currentDay,
        limit: chartDailyLimit,
        limitLabel: chartDailyLimit > 0 ? `Лимит ${chartDailyLimit.toLocaleString('ru-RU')} ₽` : '',
        subtitle: budgetMode === 'family' ? 'Семейные расходы и дневной ориентир' : personalOnly?'Личные расходы и дневной ориентир':'Личные расходы без семейного лимита',
        complianceRate,
        complianceText: chartDailyLimit > 0 ? `По текущему ориентиру: ${compliantDays} из ${currentDay} дней` : budgetMode === 'personal' && !personalOnly ? 'Семейный лимит не применяется к личному графику' : 'Лимит на день не задан'
      };
    }

    if (chartScale === 'week') {
      // Read-only calendar selection; the aggregation below is unchanged.
      const monday = weekWindow.start;

      const dayNamesShort = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
      const weekDays = dayNamesShort.map((dayName, idx) => {
        const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
        return {
          dayName,
          date: d,
          dateString: d.toDateString(),
          dayNumber: d.getDate(),
          monthShort: d.toLocaleString('ru-RU', { month: 'short' }),
          isCurrent: d.toDateString() === realToday.toDateString(),
          isPassedOrToday: analyticsDateElapsed(d,realToday)
        };
      });

      // Sum expenses for each day of this week
      const dailyExpensesMap: Record<string, number> = {};
      filteredTransactions.forEach(t => {
        if (t.type === 'expense' && !isSavingsAccountTransfer(t)) {
          const tDateString = parseBudgetTransactionDate(t.date).toDateString();
          dailyExpensesMap[tDateString] = sumMoney([dailyExpensesMap[tDateString] || 0, t.amount]);
        }
      });

      let sum = 0;
      let max = 0;
      let passedDaysCount = 0;
      let compliantDays = 0;

      const points = weekDays.map((w) => {
        const amt = dailyExpensesMap[w.dateString] || 0;
        if (w.isPassedOrToday) {
          sum = sumMoney([sum,amt]);
          if (amt > max) max = amt;
          passedDaysCount++;
          if (chartDailyLimit <= 0 || amt <= chartDailyLimit) compliantDays++;
        }

        const fullDateStr = w.date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
        return {
          label: `${w.dayName} ${w.dayNumber}`,
          fullLabel: `${w.dayName}, ${fullDateStr}`,
          dateObj: w.date,
          amount: amt,
          futureAmount: w.isPassedOrToday ? 0 : amt,
          limit: chartDailyLimit,
          isHigh: chartDailyLimit > 0 && w.isPassedOrToday ? amt > chartDailyLimit : false,
          isCurrent: w.isCurrent,
          isFuture: !w.isPassedOrToday
        };
      });

      const avg = passedDaysCount > 0 ? money(Math.round(cents(sum) / passedDaysCount)) : 0;
      const complianceRate = passedDaysCount > 0 ? Math.round((compliantDays / passedDaysCount) * 100) : 100;
      const weekStartLabel = `${weekDays[0].dayNumber} ${weekDays[0].monthShort}`;
      const weekEndLabel = `${weekDays[6].dayNumber} ${weekDays[6].monthShort}`;

      return {
        points,
        avg,
        max,
        elapsedCount:passedDaysCount,
        limit: chartDailyLimit,
        limitLabel: chartDailyLimit > 0 ? `Лимит ${chartDailyLimit.toLocaleString('ru-RU')} ₽` : '',
        subtitle: `Расходы по дням недели (${weekStartLabel} – ${weekEndLabel})`,
        complianceRate,
        complianceText: chartDailyLimit > 0 ? `По текущему ориентиру: ${compliantDays} из ${passedDaysCount} дней недели` : budgetMode === 'personal' && !personalOnly ? 'Семейный лимит не применяется к личному графику' : 'Лимит на день не задан'
      };
    }

    // chartScale === 'month'
    const monthNames = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
    const monthlyExpensesMap: Record<number, number> = {};
    const elapsedMonthlyExpensesMap: Record<number, number> = {};

    filteredTransactions.forEach(t => {
      if (t.type === 'expense' && !isSavingsAccountTransfer(t)) {
        const d = parseBudgetTransactionDate(t.date);
        if (d.getFullYear() === year) {
          const m = d.getMonth();
          monthlyExpensesMap[m] = sumMoney([monthlyExpensesMap[m] || 0, t.amount]);
          if(analyticsDateElapsed(d,realToday))elapsedMonthlyExpensesMap[m]=sumMoney([elapsedMonthlyExpensesMap[m]||0,t.amount]);
        }
      }
    });

    const monthlyLimit = previewMonthlyLimit;
    let sum = 0;
    let max = 0;
    const currentM = activeMonth.getFullYear() === realToday.getFullYear() ? realToday.getMonth() : (activeMonth.getFullYear() < realToday.getFullYear() ? 11 : -1);
    let compliantMonths = 0;

    const points = monthNames.map((mName, idx) => {
      const amt = monthlyExpensesMap[idx] || 0;
      const elapsedAmount=elapsedMonthlyExpensesMap[idx]||0;
      const isPassedOrCurrent = idx <= currentM;
      if (isPassedOrCurrent) {
        sum = sumMoney([sum,elapsedAmount]);
        if (elapsedAmount > max) max = elapsedAmount;
        if (monthlyLimit <= 0 || elapsedAmount <= monthlyLimit) compliantMonths++;
      }
      return {
        label: mName,
        fullLabel: `${mName} ${year}`,
        dateObj: new Date(year, idx, 1),
        amount: amt,
        futureAmount: sumMoney([amt,-elapsedAmount]),
        limit: monthlyLimit,
        isHigh: monthlyLimit > 0 && isPassedOrCurrent ? elapsedAmount > monthlyLimit : false,
        isCurrent: activeMonth.getFullYear() === realToday.getFullYear() && idx === realToday.getMonth(),
        isFuture: !isPassedOrCurrent
      };
    });

    const passedMonthsCount = currentM >= 0 ? currentM + 1 : 0;
    const avg = passedMonthsCount > 0 ? money(Math.round(cents(sum) / passedMonthsCount)) : 0;
    const complianceRate = passedMonthsCount > 0 ? Math.round((compliantMonths / passedMonthsCount) * 100) : 100;

    return {
      points,
      avg,
      max,
      elapsedCount:passedMonthsCount,
      limit: monthlyLimit,
      limitLabel: monthlyLimit > 0 ? `${parsedPreview!==null?'Предпросмотр плана':'План'} ${monthlyLimit.toLocaleString('ru-RU')} ₽` : '',
      subtitle: `Расходы по месяцам ${year} года`,
      complianceRate,
      complianceText: monthlyLimit > 0 ? `${parsedPreview!==null?'Предпросмотр лимита':'По текущему лимиту'}: ${compliantMonths} из ${passedMonthsCount} месяцев` : budgetMode === 'personal' && !personalOnly ? 'Семейный план не применяется к личному графику' : 'Месячный лимит не задан'
    };
  }, [activeMonth, currentDay, currentMonthTransactions, filteredTransactions, chartDailyLimit, totalMonthlyLimit, previewMonthlyLimit, parsedPreview, chartScale, settings.targetMonthlyBudget, budgetMode, personalOnly, realToday, isCurrentCalendarMonth, weekWindow.start]);

  // One common kopeck-accurate root-category allocation for Budget and Overview.
  const categoryBreakdown = useMemo(() => {
    const grouped = buildBudgetCategoryBreakdown(currentMonthTransactions, categories);
    const total = sumMoney(grouped.map(category => category.sum));
    const items = grouped.map(category => {
      const original = categories.find(item=>item.id===category.id);
      const color = category.color || '#4A7C59';
      return {
        id: category.id,
        name: category.label,
        amount: category.sum,
        ...overviewCategoryShare(category.sum,total),
        color,
        icon: original?.icon,
        style: { color, barBg: color }
      };
    });
    return { total, items };
  }, [currentMonthTransactions, categories]);

  // Shopping Items (Active top 4)
  const activeShoppingItems = presentedShoppingItems.filter(i=>!i.completed);

  // Recent Transactions (top 4)
  const recentTransactions = useMemo(() => {
    return [...currentMonthTransactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 4);
  }, [currentMonthTransactions]);

  // Color scheme based on merchant / category for history
  const getTransactionBadge = (tx: Transaction, idx: number) => {
    const title = (tx.note || tx.rawNote || 'Операция').trim();
    const initial = title.charAt(0).toUpperCase() || 'О';
    const styles = [
      { bg: 'bg-[#FAECE7] text-[#B25E41] border-[#EBD2C9]', dot: 'bg-[#B25E41]' },
      { bg: 'bg-[#FCF2E3] text-[#C48C3B] border-[#F2DFC3]', dot: 'bg-[#C48C3B]' },
      { bg: 'bg-[#EDF3F5] text-[#50756C] border-[#D6E3E7]', dot: 'bg-[#50756C]' },
      { bg: 'bg-primary-light text-primary border-[#D2E4D7]', dot: 'bg-primary' },
    ];
    return {
      initial,
      ...styles[idx % styles.length]
    };
  };

  const formatAmount = (num: number) => {
    if (settings.privacyMode) return '••••••';
    return formatBudgetMoney(num);
  };


  // Never substitute invented financial records for an empty account.
  const displayShoppingItems = activeShoppingItems;
  const recentMobileTransactions = recentTransactions.slice(0, 4);

  const mobileCategories = useMemo(() => {
    if (categoryBreakdown.items.length > 0 && categoryBreakdown.total > 0) {
      return categoryBreakdown.items.map((item) => {
        const cat = categories.find(c => c.id === item.id);
        const color = cat?.color || item.color || '#4A7C59';
        const iconName = cat?.icon || item.icon || 'ShoppingBasket';
        return {
          ...item,
          amount: item.amount,
          barColor: color,
          bg: `${color}1A`,
          color: color,
          icon: getIconById(iconName, 13)
        };
      });
    }

    return [];
  }, [categoryBreakdown, categories]);

  // Display only actual chart points: artificial fallback dates mislead the user.

  // Future / upcoming events for the rest of current week
  const {start:weekStart,end:weekEnd,label:weekLabel}=overviewUpcomingWeek(realToday);
  const upcomingWeekEvents = useMemo(() => {
    return (events || [])
      .filter(e => {
        if (!e.date) return false;
        return e.date >= weekStart && e.date <= weekEnd;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return (a.time || '').localeCompare(b.time || '');
      });
  }, [events,weekStart,weekEnd]);

  const savingsProjection=projectSavingsAccount({
    opening:settings.savingsAccountOpening,transactions,
    scope:personalOnly?{kind:'personal',memberId:members.find(m=>m.userId===firebaseUser?.uid)?.id||''}:{kind:'shared'},
    asOf:budgetTransactionDay(realToday.toISOString())??''
  });
  const savingsSummary=settings.savingsAccountOpening!=null?<div data-testid="overview-savings-account" className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-1 text-sm">
    <span className="text-[var(--terra-muted)]">Накопительный счёт</span>
    <strong className="tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{solisSavingsLabel(savingsProjection,Boolean(settings.privacyMode),formatBudgetMoney)}</strong>
    {!settings.privacyMode&&savingsProjection.status==='overdrawn'&&<p className="basis-full text-xs text-[var(--terra-danger-text)]">Проверьте начальный остаток и переводы</p>}
  </div>:<button type="button" data-testid="overview-savings-setup" onClick={onOpenSettings} aria-label="Настроить накопительный счёт" className="terra-overview-savings-setup min-h-[44px] w-full flex flex-wrap items-center justify-between gap-1 text-left rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
    <span className="text-sm text-[var(--terra-muted)]">Накопительный счёт</span><span className="text-sm font-semibold text-[var(--terra-primary-text)] inline-flex items-center gap-1">Настроить<ChevronRight size={14} aria-hidden="true"/></span>
  </button>;
  const wideAccountMoney=!settings.privacyMode&&(formatAmount(reservedAmount).length>12||(savingsProjection.balance!==null&&formatBudgetMoney(savingsProjection.balance).length>12));
  const balanceExplanation = personalOnly
    ? (personalOpeningKnown ? null : 'Начальный остаток не задан. Это итог операций, а не остаток на счетах.')
    : budgetMode==='personal' ? 'Баланс и дневной ориентир остаются семейными.' : null;
  const monthLimit=overviewLimitState(displayMonthSpent,totalMonthlyLimit);
  const limitDetails=!settings.privacyMode&&monthLimit?<div data-testid="overview-month-limit" data-limit-status={monthLimit.status} className="space-y-1.5 min-w-0">
    <div className="flex flex-wrap justify-between items-baseline gap-x-2 gap-y-1 text-xs">
      <span className="text-[var(--terra-muted)]">Месячный лимит</span>
      <span className="font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{formatAmount(totalMonthlyLimit)} ₽</span>
    </div>
    <div className="h-2 rounded-full bg-[var(--terra-soft)] overflow-hidden" role="progressbar" aria-label="Использование месячного лимита" aria-valuemin={0} aria-valuemax={100} aria-valuenow={monthLimit.barWidth} aria-valuetext={monthLimit.percentage.toLocaleString('ru-RU',{maximumFractionDigits:1})+'% использовано'}>
      <div className={'h-full rounded-full terra-progress '+(monthLimit.status==='over'?'bg-[var(--terra-danger-text)]':monthLimit.status==='near'||monthLimit.status==='exhausted'?'bg-[var(--terra-offline-text)]':'bg-[var(--terra-primary-solid)]')} style={{width:monthLimit.barWidth+'%'}}/>
    </div>
    <div className={'flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs tabular-nums '+(monthLimit.status==='over'?'text-[var(--terra-danger-text)]':monthLimit.status==='near'||monthLimit.status==='exhausted'?'text-[var(--terra-offline-text)]':'text-[var(--terra-muted)]')}>
      <span>{monthLimit.status==='over'?'Превышение: '+formatAmount(monthLimit.difference)+' ₽':monthLimit.status==='exhausted'?'Лимит исчерпан':'Осталось: '+formatAmount(monthLimit.difference)+' ₽'}</span>
      <span className="font-semibold">{monthLimit.percentage.toLocaleString('ru-RU',{maximumFractionDigits:1})}%</span>
    </div>
  </div>:null;
  // A selected past month's reserve must not change today's headline.
  const showAvailable = isCurrentCalendarMonth && !settings.privacyMode &&
    personalOpeningKnown && reservedAmount > 0 && sharedLedger >= 0;
  const headlineBalance = showAvailable ? availableBalance : sharedLedger;
  const ledgerDetail = (formatted:string) => showAvailable && <div className="heritage-ledger">
    <span>{personalOnly?'Основной баланс':'Семейный баланс'}</span>
    <strong>{formatted} ₽</strong>
  </div>;
  const wideBalance = !settings.privacyMode && formatAmount(headlineBalance).length > 12;
  const wideMonthlyMoney = !settings.privacyMode && Math.max(formatAmount(displayMonthIncome).length,formatAmount(displayMonthSpent).length)>12;
  const monthMoneyPair = <dl data-overview-month-money data-wide-money={wideMonthlyMoney} className="terra-overview-money-pair grid grid-cols-2 gap-3 tabular-nums">
    <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">{!personalOnly&&budgetMode==='personal'?'Личные доходы':'Доходы за месяц'}</dt><dd className="terra-overview-summary-value text-base leading-snug font-semibold text-[var(--terra-primary-text)] [overflow-wrap:anywhere]">{settings.privacyMode?'••••••':formatAmount(displayMonthIncome)+' ₽'}</dd></div>
    <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">{!personalOnly&&budgetMode==='personal'?'Личные расходы':'Расходы за месяц'}</dt><dd className="terra-overview-summary-value text-base leading-snug font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">{settings.privacyMode?'••••••':formatAmount(displayMonthSpent)+' ₽'}</dd></div>
  </dl>;
  const monthResultRow=<p data-testid="overview-month-result" className="terra-overview-month-result flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs"><span className="text-[var(--terra-muted)]">Результат месяца</span><strong className={'tabular-nums text-sm '+(!settings.privacyMode&&monthResult<0?'text-[var(--terra-danger-text)]':!settings.privacyMode&&monthResult>0?'text-[var(--terra-primary-text)]':'text-[var(--terra-ink)]')}>{settings.privacyMode?'••••••':(monthResult>0?'+':'')+formatAmount(monthResult)+' ₽'}</strong></p>;
  const monthMoneyGroup=<div className="terra-overview-month-group min-w-0" data-wide-money={wideMonthlyMoney||(!settings.privacyMode&&formatAmount(monthResult).length>12)}>{monthMoneyPair}{monthResultRow}</div>;
  const attention=overviewAttention(detailedMandatoryExpenses.map(x=>({id:x.expense.id,name:x.expense.name,day:x.expense.day,amountNeeded:x.amountNeeded,isPaid:x.isPaid})),currentMonthTransactions,categories.map(c=>c.id),realToday,0);
  const categoryBudgetRows=guideApplicable?buildCategoryBudgetRows(currentMonthTransactions,categories,settings.categoryBudgets??{}):[];
  const categoryOverages=categoryBudgetRows.filter(x=>x.overLimit);
  const attentionCount=attention.payments.length+attention.missingIds.length+categoryOverages.length;
  const attentionCard=isCurrentCalendarMonth&&!settings.privacyMode&&attentionCount>0?<details data-testid="overview-attention" className="terra-overview-attention">
    <summary data-overview-attention-toggle aria-label={"Требует внимания "+attentionCount} className="terra-overview-attention-toggle min-h-[44px] rounded-lg cursor-pointer">
      <AlertTriangle size={17} className="shrink-0 text-[var(--terra-offline-text)]" aria-hidden="true"/>
      <span className="min-w-0 flex-1 text-sm font-semibold"><span className="solis-attention-long">Требует внимания </span><span className="solis-attention-short">Внимание </span><span className="terra-attention-count tabular-nums">{attentionCount}</span></span>
      <ChevronDown size={16} className="terra-attention-chevron shrink-0" aria-hidden="true"/>
    </summary>
    <div className="terra-overview-attention-items divide-y divide-[var(--terra-border)]">
      {attention.payments.length>0&&<button type="button" onClick={()=>setIsReserveModalOpen(true)} className="min-h-[44px] w-full flex items-center gap-2 text-left py-1 rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><AlertTriangle size={16} className="shrink-0 text-[var(--terra-offline-text)]" aria-hidden="true"/><span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{attention.payments[0].name} · {attention.payments[0].days<0?'Просрочен':attention.payments[0].days===0?'Сегодня':attention.payments[0].days===1?'Завтра':'Через '+attention.payments[0].days+' дн.'}<span className="block text-xs text-[var(--terra-muted)]">К оплате {formatAmount(attention.payments[0].amountNeeded)} ₽{attention.payments.length>1?' · ещё '+(attention.payments.length-1):''}</span></span><ChevronRight size={14} className="shrink-0" aria-hidden="true"/></button>}
      {categoryOverages.length>0&&<button type="button" onClick={()=>onNavigateTab('budget-dashboard')} className="min-h-[44px] w-full flex items-center gap-2 text-left py-1 rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><AlertTriangle size={16} className="shrink-0 text-[var(--terra-danger-text)]" aria-hidden="true"/><span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">Превышены лимиты категорий: {categoryOverages.length}</span><ChevronRight size={14} className="shrink-0" aria-hidden="true"/></button>}
      {attention.missingIds.length>0&&<button type="button" aria-label="Проверить первую операцию без категории" onClick={()=>{const tx=currentMonthTransactions.find(t=>t.id===attention.missingIds[0]);if(tx)onEditTransaction(tx);}} className="min-h-[44px] w-full flex items-center gap-2 text-left py-1 rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><Tag size={16} className="shrink-0 text-[var(--terra-muted)]" aria-hidden="true"/><span className="min-w-0 flex-1 text-sm">Без категории: {attention.missingIds.length}<span className="block text-xs text-[var(--terra-muted)]">Проверить операцию</span></span><ChevronRight size={14} className="shrink-0" aria-hidden="true"/></button>}
    </div>
  </details>:null;
  const solisLimits=guideApplicable&&!settings.privacyMode?<section className="solis-category-limits" data-testid="solis-category-limits">
    <div className="solis-limits-heading"><h3>Лимиты по категориям</h3><button type="button" className="terra-overview-link min-h-[44px]" onClick={openSolisLimits}>Настроить <ChevronRight size={14} aria-hidden="true"/></button></div>
    {categoryBudgetRows.length===0?<p className="text-sm text-[var(--terra-muted)]">Лимиты по категориям не заданы</p>:categoryBudgetRows.slice(0,6).map(row=><div key={row.categoryId} className="solis-limit-row">
      <div><span>{row.label}</span><strong>{formatAmount(row.spent)} / {formatAmount(row.limit)} ₽</strong></div>
      <div className="solis-limit-rail" role="progressbar" aria-label={'Лимит: '+row.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.percentage} aria-valuetext={formatAmount(row.spent)+' из '+formatAmount(row.limit)+' ₽'}><span data-over-limit={row.overLimit} style={{width:row.percentage+'%'}}/></div>
    </div>)}
    {categoryBudgetRows.length>6&&<button type="button" className="terra-overview-link min-h-[44px]" onClick={openSolisLimits}>Все лимиты</button>}
  </section>:null;
  const dailyStatusText=overviewDailyStatusText(Boolean(settings.privacyMode),personalOpeningKnown,dailyLimit,isOverDailyLimit,overLimitDelta,remainingToday);
  const wideDailyMoney = !settings.privacyMode && Math.max(formatAmount(dailyLimit).length,formatAmount(spentToday).length)>12;
  const monthlyLimitEditor=!settings.privacyMode&&guideApplicable&&isCurrentCalendarMonth&&<WarmMonthlyLimitEditor
        confirmed={totalMonthlyLimit} spent={displayMonthSpent} scopeLabel={personalOnly?'Личный бюджет':'Семейный бюджет'}
        draft={shownLimitDraft} stale={staleLimitDraft} pending={Boolean(pendingLimit)} error={limitError} available={canEditMonthlyLimit}
        onOpen={openMonthlyLimit} onCancel={cancelMonthlyLimit} onChange={changeMonthlyLimit} onApply={applyMonthlyLimit}/>;
  const monthlySummary = !settings.privacyMode && guideApplicable && (
    <section data-heritage-plan aria-label="План месяца">
      <div className="heritage-plan-head">
        <h3 className={SECTION_HEADING}>План месяца</h3>
        <button type="button" className="terra-overview-link" onClick={()=>onNavigateTab('budget-dashboard')}>
          К бюджету <ChevronRight size={15} aria-hidden="true"/>
        </button>
      </div>
      {limitDetails || <p className="text-sm text-[var(--terra-muted)]">Лимит расходов не задан</p>}
      {monthlyLimitEditor}
    </section>
  );
  const dailySummary = (
    <div className="terra-overview-daily-summary grid gap-1.5 min-w-0" data-testid="overview-daily-summary">
      <div className="terra-overview-daily-status flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 data-overview-summary-heading className="text-sm font-semibold text-[var(--terra-ink)]">{!personalOnly&&budgetMode==='personal'?'Сегодня · семья':'Сегодня'}</h3>
        <span role="status" aria-atomic="true" data-testid="overview-daily-live-status" className={dailyStatusText?"text-sm tabular-nums font-semibold "+(isOverDailyLimit?"text-[var(--terra-danger-text)]":"text-[var(--terra-primary-text)]"):"sr-only"}>{dailyStatusText&&<><span className="sr-only">Дневной ориентир: </span>{dailyStatusText}</>}</span>
      </div>
      <dl className="terra-daily-pair" data-wide-money={wideDailyMoney}>
        <div className={!settings.privacyMode&&personalOpeningKnown&&dailyLimit>0&&spentToday===0?"sr-only":"min-w-0"}><dt className="text-xs text-[var(--terra-muted)]">Ориентир на день</dt><dd className="terra-overview-summary-value text-base leading-snug font-semibold tabular-nums [overflow-wrap:anywhere]">{settings.privacyMode?'••••••':personalOpeningKnown?formatAmount(dailyLimit)+' ₽':'—'}</dd></div>
        <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Потрачено</dt><dd className={`terra-overview-summary-value text-base leading-snug font-semibold tabular-nums [overflow-wrap:anywhere] ${!settings.privacyMode&&isOverDailyLimit?'text-[var(--terra-danger-text)]':'text-[var(--terra-ink)]'}`}>{formatAmount(spentToday)}{!settings.privacyMode&&' ₽'}</dd></div>
      </dl>
      {!settings.privacyMode&&personalOpeningKnown&&dailyLimit>0&&<div className="space-y-1.5">
        <div role="progressbar" aria-label="Использование дневного ориентира" aria-valuemin={0} aria-valuemax={100} aria-valuenow={dailyUsagePercent} aria-valuetext={dailyUsageLabel+" использовано"} className="h-2 bg-[var(--terra-soft)] rounded-full overflow-hidden">
          <div className={`h-full rounded-full terra-progress ${isOverDailyLimit?'bg-[var(--terra-danger-text)]':'bg-[var(--terra-primary-solid)]'}`} style={{width:dailyUsagePercent+'%'}}/>
        </div>
      </div>}
      {!personalOpeningKnown&&<p className="text-xs text-[var(--terra-muted)]">Укажите начальный остаток для расчёта ориентира.</p>}
      {!settings.privacyMode&&personalOpeningKnown&&dailyLimit<=0&&<p className="text-xs text-[var(--terra-muted)]">{availableBalance<=0?'Нет свободных средств после резерва.':'Дневной ориентир сейчас равен нулю.'}</p>}
      {!settings.privacyMode&&personalOpeningKnown&&isOverDailyLimit&&dailyLimit>0&&<button type="button" onClick={onOpenSettings} className="terra-overview-daily-settings min-h-[44px] justify-self-start text-sm font-semibold text-[var(--terra-primary-text)] rounded-lg hover:underline">Настройки бюджета</button>}
    </div>
  );

  const renderHistoryRows=(rows:Transaction[])=>overviewHistoryGroups(rows).map(group=><div key={group.key} data-overview-history-group className="terra-overview-history-group"><h4 className="px-1 pt-1.5 pb-1 text-xs font-medium text-[var(--terra-muted)]">{group.key==="unknown"?"Дата не указана":new Date(group.key+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"})}</h4>{group.rows.map((tx,idx)=>{
    const cat=categories.find(c=>c.id===tx.category);
    const catLabel=cat?.label||'Без категории';
    const title=tx.note||tx.rawNote||catLabel;
    const member=members.find(m=>m.id===tx.memberId)?.name||'Участник';
    return <TerraTransactionRow key={tx.id||idx} tx={tx} category={cat} title={title}
      detail={overviewHistoryDetail(title,catLabel,!personalOnly&&budgetMode==='family'?member:undefined)} privacy={Boolean(settings.privacyMode)} hideAccountScope={personalOnly}
      onEdit={onEditTransaction} variant="overview"/>;
  })}</div>);
  const renderCategoryRows=()=>mobileCategories.slice(0,OVERVIEW_CATEGORY_PREVIEW_LIMIT).map((cat,idx)=><button type="button" key={cat.id||idx} onClick={()=>onDrillDown(cat.id||'all')}
    aria-label={`Аналитика категории: ${cat.name}`} data-overview-category-row
    className="min-h-[56px] w-full text-left px-2 py-1.5 rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] space-y-1">
    <span className="terra-overview-category-row">
      <span className="terra-category-color w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style={{'--terra-category-tint':/^#[\da-f]{3}([\da-f]{3})?$/i.test(cat.color)?cat.color:'#858078'} as React.CSSProperties} aria-hidden="true">{cat.icon}</span>
      <span data-overview-category-title className="text-sm font-medium text-[var(--terra-ink)] min-w-0 [overflow-wrap:anywhere]">{cat.name}</span>
      <span className="terra-overview-category-values min-w-0 text-right flex flex-col gap-0.5">
        <span data-overview-category-amount className="text-sm font-semibold text-[var(--terra-ink)] tabular-nums [overflow-wrap:anywhere]">{formatAmount(cat.amount)}{!settings.privacyMode&&" ₽"}</span>
      </span>
    </span>
    {!settings.privacyMode&&<CategoryShareRail percent={cat.percent} label={cat.label} tint={cat.barColor} overview/>}
  </button>);

  const widgetOrder=overviewWidgetOrder(settings.widgets);
  const widgetVisible=(id:OverviewWidgetId)=>settings.widgets?.find(w=>w.id===id)?.isVisible!==false;
  const solisReferenceOrder=!settings.widgets?.some(w=>Number.isInteger(w.overviewOrder));
  const solisDefaultLowerOrder=['recent_transactions','category_analysis','month_chart','shopping','week_events'] as const;
  const mobileWidgets:Record<OverviewWidgetId,React.ReactNode>={
    recent_transactions: (<section data-testid="overview-history-mobile" className={`${SURFACE_CARD} terra-layout-surface terra-overview-list-card space-y-2`}>
            <div data-overview-section-head className="terra-overview-section-head flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className={SECTION_HEADING}>
                  История операций
                </h3>
              </div>
              <button
                type="button"
                onClick={onOpenSolisHistory??(()=>onDrillDown('all'))}
                data-testid="overview-history-all-mobile" aria-label="Все операции" className="terra-overview-link min-h-[44px] px-2 flex items-center gap-1 text-sm font-semibold text-[var(--terra-primary-text)] transition-colors rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
              >
                <span>Все</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-[var(--terra-border)]">
              {recentMobileTransactions.length === 0 && (
                <TerraEmptyState compact message="Операций за выбранный период нет.">
                  <button type="button" onClick={openEmptyMonthOperation} className="min-h-[44px] text-sm font-semibold text-[var(--terra-primary-text)] hover:underline">
                    Добавить первую операцию
                  </button>
                </TerraEmptyState>
              )}
              {renderHistoryRows(recentMobileTransactions)}
            </div>
          </section>),
    month_chart: (<section data-testid="overview-chart-mobile" className={`${DASHBOARD_CARD} terra-layout-surface terra-overview-chart-card space-y-2`}>
              <OverviewExpenseChart
                mobile scale={chartScale} setScale={setChartScale} points={dynamicsData.points}
                subtitle={personalOnly?'':chartScale==='week'?(budgetMode==='family'?'Семейные расходы':personalOnly?'Личные расходы':'Личные расходы без семейного лимита'):dynamicsData.subtitle} average={dynamicsData.avg} maximum={dynamicsData.max} elapsedCount={dynamicsData.elapsedCount}
                periodLabel={chartScale==='day'&&!personalOnly?'По дням · '+currentMonthName:''}
                weekWindow={weekWindow} onWeekSelect={selectChartWeek}
                limit={dynamicsData.limit} limitLabel={dynamicsData.limitLabel} limitPreview={chartScale==='month'&&parsedPreview!==null} futureDues={chartScale==='day'?futureDues:[]} onOpenDues={()=>setIsReserveModalOpen(true)} complianceText={dynamicsData.complianceText} comparison={chartScale==='day'?periodComparison:null}
                monthExpenseTotal={displayMonthSpent} privacyMode={settings.privacyMode===true} formatAmount={formatAmount}
                onPointSelect={point=>{if(chartScale==='month')handleMonthChange(new Date(point.dateObj));else setSelectedDayDetailDate(new Date(point.dateObj));}}
                onOpenBudget={()=>onNavigateTab('budget-dashboard')}
              />
          </section>),
    category_analysis: (<section data-testid="overview-categories-mobile" className={`${SURFACE_CARD} terra-layout-surface terra-overview-list-card space-y-2`}>
            {solisLimits}
            <div data-overview-section-head className="terra-overview-section-head terra-overview-category-header flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className={SECTION_HEADING}>
                  Категории
                </h3>
                <p className="text-xs text-graphite-muted dark:text-gray-400 mt-0.5">
                  Всего: {formatAmount(categoryBreakdown.total)}{!settings.privacyMode&&" ₽"}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onDrillDown('all')}
                  className="terra-overview-link min-h-[44px] flex items-center gap-1 text-sm font-semibold text-[var(--terra-primary-text)] transition-colors cursor-pointer px-2 rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                  title="Открыть аналитику всех категорий" aria-label="Аналитика всех категорий"
                >
                  <span>Аналитика</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCatModalId(null);
                    setIsCatModalOpen(true);
                  }}
                  title="Создать новую категорию или настроить"
                  aria-label="Управление категориями" className={`${ICON_ACTION} ${TOOLBAR_ACTION_IDLE} cursor-pointer`}
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

                        <div className="divide-y divide-[var(--terra-border)]">
              {mobileCategories.length === 0 && (
                <TerraEmptyState compact message="За выбранный период пока нет расходов по категориям."/>
              )}
              {renderCategoryRows()}
            </div>
            {mobileCategories.length>OVERVIEW_CATEGORY_PREVIEW_LIMIT&&<div className="flex items-center justify-between flex-wrap gap-1 border-t border-[var(--terra-border)] pt-1">
                <p data-testid="overview-category-preview-count" className="text-xs text-[var(--terra-muted)]">Показано {OVERVIEW_CATEGORY_PREVIEW_LIMIT} из {mobileCategories.length}</p>
                <button type="button" onClick={()=>setAllCategoriesOpen(true)} className="min-h-[44px] px-2 text-sm font-semibold text-[var(--terra-primary-text)] rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" aria-label="Все категории расходов">Все категории <ChevronRight size={14} className="inline" aria-hidden="true"/></button>
              </div>}
          </section>),
    shopping: (showShopping && <QuickShoppingWidget
            activeShoppingItems={activeShoppingItems}
            displayShoppingItems={displayShoppingItems}
            newShoppingTitle={newShoppingTitle}
            setNewShoppingTitle={setNewShoppingTitle}
            isAddingShopping={isAddingShopping}
              pendingShoppingIds={pendingShoppingIds} completion={quickShoppingCompletion}
            handleToggleShopping={handleToggleShopping}
            handleAddShoppingInline={handleAddShoppingInline}
            onNavigateTab={onNavigateTab}
            liveParsedShopping={liveParsedShopping}
          />),
    week_events: (showWeekEvents && upcomingWeekEvents.length > 0 && (
            <section data-testid="overview-events-mobile" className={`${SURFACE_CARD} terra-layout-surface space-y-2`}>
              <div data-overview-section-head className="terra-overview-section-head terra-overview-event-head flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className={SECTION_HEADING}>События недели</h3>
                  <p data-testid="overview-events-period" className="text-xs text-[var(--terra-muted)]">Текущий период: {weekLabel}</p>
                </div>
                <div className="flex items-center gap-2">
                  {onOpenAddEventModal && (
                    <button
                      type="button"
                      onClick={onOpenAddEventModal}
                      title="Запланировать событие"
                      aria-label="Создать событие"
                      className={`${TOOLBAR_ACTION} ${TOOLBAR_ACTION_IDLE} cursor-pointer`}
                    >
                      <Plus size={15} strokeWidth={2.4} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigateTab('plans')}
                    className="terra-overview-link min-h-[44px] px-2 rounded-lg flex items-center gap-1 text-sm font-semibold text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] cursor-pointer"
                  >
                    <span>Все</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[var(--terra-border)]">
                {upcomingWeekEvents.slice(0,3).map((ev, idx) => {
                  const evDate = new Date(/^\d{4}-\d{2}-\d{2}$/.test(ev.date)?ev.date+'T12:00:00':ev.date);
                  const dayOfWeekNames = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
                  const dayLabel = dayOfWeekNames[evDate.getDay()];
                  const dayNum = evDate.getDate();

                  const memberLabel = overviewEventMembers(ev.memberIds,members);
                  

                  return (
                    <button type="button"
                      key={ev.id ? `mob-ev-${ev.id}` : `mob-ev-idx-${idx}`}
                      onClick={() => onEditEvent ? onEditEvent(ev) : onNavigateTab('plans')}
                      aria-label={`Открыть событие: ${ev.title}`}
                      className="min-h-[48px] w-full text-left px-1 py-2 rounded-lg terra-overview-event-row flex items-center justify-between gap-3 hover:bg-[var(--terra-soft)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-[var(--terra-soft)] flex flex-col items-center justify-center shrink-0">
                          <span className="text-xs font-medium text-[var(--terra-muted)] leading-none">
                            {dayLabel}
                          </span>
                          <span className="text-base font-semibold tabular-nums text-[var(--terra-ink)] leading-none mt-0.5">
                            {dayNum}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">
                            {ev.title}
                          </p>
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-[var(--terra-muted)] mt-0.5">
                            <span className="font-medium text-[var(--terra-ink)]">{ev.time}</span>
                            <span className="font-medium text-[var(--terra-muted)]">
                              {memberLabel}
                            </span>
                          </div>
                        </div>
                      </div>

                      <ChevronRight size={16} className="text-graphite-muted dark:text-gray-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
          ))
  };
  const desktopWidgets:Record<OverviewWidgetId,React.ReactNode>={
    month_chart: (<div data-testid="overview-chart-desktop" className={DASHBOARD_CARD+' terra-layout-surface terra-overview-chart-card space-y-2 min-[1440px]:space-y-1'}>
              <OverviewExpenseChart
                scale={chartScale} setScale={setChartScale} points={dynamicsData.points}
                subtitle={personalOnly?'':chartScale==='week'?(budgetMode==='family'?'Семейные расходы':personalOnly?'Личные расходы':'Личные расходы без семейного лимита'):dynamicsData.subtitle} average={dynamicsData.avg} maximum={dynamicsData.max} elapsedCount={dynamicsData.elapsedCount}
                periodLabel={chartScale==='day'&&!personalOnly?'По дням · '+currentMonthName:''}
                weekWindow={weekWindow} onWeekSelect={selectChartWeek}
                limit={dynamicsData.limit} limitLabel={dynamicsData.limitLabel} limitPreview={chartScale==='month'&&parsedPreview!==null} futureDues={chartScale==='day'?futureDues:[]} onOpenDues={()=>setIsReserveModalOpen(true)} complianceText={dynamicsData.complianceText} comparison={chartScale==='day'?periodComparison:null}
                monthExpenseTotal={displayMonthSpent} privacyMode={settings.privacyMode===true} formatAmount={formatAmount}
                onPointSelect={point=>{if(chartScale==='month')handleMonthChange(new Date(point.dateObj));else setSelectedDayDetailDate(new Date(point.dateObj));}}
                onOpenBudget={()=>onNavigateTab('budget-dashboard')}
              />
            </div>),
    category_analysis: (<div data-testid="overview-categories-desktop" className={`${DASHBOARD_CARD} terra-layout-surface flex flex-col gap-2`}>
              {solisLimits}
              <div data-overview-section-head className="terra-overview-section-head terra-overview-category-header flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className={SECTION_HEADING}>Категории расходов</h3>
                  <p className="text-xs text-[var(--terra-muted)] mt-0.5">Всего: {formatAmount(categoryBreakdown.total)}{!settings.privacyMode&&" ₽"}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={()=>onDrillDown('all')} aria-label="Аналитика всех категорий" className="terra-overview-link min-h-[44px] px-2 text-sm font-semibold text-[var(--terra-primary-text)] flex items-center gap-1 rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">Аналитика <ChevronRight size={14} aria-hidden="true"/></button>
                  <button type="button" onClick={()=>{setSelectedCatModalId(null);setIsCatModalOpen(true);}} title="Управление категориями" aria-label="Управление категориями" className={ICON_ACTION+' '+TOOLBAR_ACTION_IDLE}><Plus size={16} aria-hidden="true"/></button>
                </div>
              </div>

                            <div className="terra-overview-category-grid divide-y divide-[var(--terra-border)]">
                {mobileCategories.length===0&&<TerraEmptyState compact message="За выбранный период пока нет расходов по категориям."/>}
                {renderCategoryRows()}
              </div>
              {categoryBreakdown.items.length>OVERVIEW_CATEGORY_PREVIEW_LIMIT&&<div className="flex items-center justify-between flex-wrap gap-1 border-t border-[var(--terra-border)] pt-1">
                <p data-testid="overview-category-preview-count" className="text-xs text-[var(--terra-muted)]">Показано {OVERVIEW_CATEGORY_PREVIEW_LIMIT} из {categoryBreakdown.items.length}</p>
                <button type="button" onClick={()=>setAllCategoriesOpen(true)} className="min-h-[44px] px-2 text-sm font-semibold text-[var(--terra-primary-text)] rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" aria-label="Все категории расходов">Все категории <ChevronRight size={14} className="inline" aria-hidden="true"/></button>
              </div>}
            </div>),
    recent_transactions: (<div data-testid="overview-history-desktop" className={`${DASHBOARD_CARD} terra-layout-surface flex flex-col gap-2 justify-start`}>
              <div data-overview-section-head className="terra-overview-section-head flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className={SECTION_HEADING}>
                    История операций
                  </h3>
                </div>
                <button 
                  type="button"
                  onClick={onOpenSolisHistory??(()=>onDrillDown('all'))}
                  data-testid="overview-history-all-desktop" aria-label="Все операции" className="terra-overview-link min-h-[44px] px-2 rounded-lg text-sm text-[var(--terra-primary-text)] transition-colors flex items-center gap-1 font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                >
                  Все
                  <ChevronRight size={14} />
                </button>
              </div>

              <div className="divide-y divide-[var(--terra-border)] flex flex-col justify-start">
                {recentTransactions.length === 0 ? (
                  <TerraEmptyState compact message="Операций за выбранный период нет.">
                    <button type="button" onClick={openEmptyMonthOperation} className="min-h-[44px] text-sm font-semibold text-[var(--terra-primary-text)] hover:underline">Добавить первую операцию</button>
                  </TerraEmptyState>
                ) : (
                  renderHistoryRows(recentTransactions)
                )}
              </div>
            </div>),
    shopping: (showShopping && <QuickShoppingWidget
              activeShoppingItems={activeShoppingItems}
              displayShoppingItems={displayShoppingItems}
              newShoppingTitle={newShoppingTitle}
              setNewShoppingTitle={setNewShoppingTitle}
              isAddingShopping={isAddingShopping}
              pendingShoppingIds={pendingShoppingIds} completion={quickShoppingCompletion}
              handleToggleShopping={handleToggleShopping}
              handleAddShoppingInline={handleAddShoppingInline}
              onNavigateTab={onNavigateTab}
              liveParsedShopping={liveParsedShopping}
              desktop
            />),
    week_events: (showWeekEvents && upcomingWeekEvents.length > 0 && (
              <div data-testid="overview-events-desktop" className={DASHBOARD_CARD+" terra-layout-surface space-y-2"}>
                <div data-overview-section-head className="terra-overview-section-head terra-overview-event-head flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className={SECTION_HEADING}>События недели</h3>
                    <p data-testid="overview-events-period" className="text-xs text-[var(--terra-muted)]">Текущий период: {weekLabel}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {onOpenAddEventModal && (
                      <button
                        type="button"
                        onClick={onOpenAddEventModal}
                        title="Запланировать событие"
                        aria-label="Создать событие"
                        className={ICON_ACTION+" "+TOOLBAR_ACTION_IDLE+" min-h-[44px] min-w-[44px]"}
                      >
                        <Plus size={14} strokeWidth={2.4} />
                      </button>
                    )}
                    <button 
                      type="button"
                      onClick={() => onNavigateTab('plans')}
                      className="terra-overview-link min-h-[44px] px-2 rounded-lg flex items-center gap-1 text-sm font-semibold text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] cursor-pointer"
                    >
                      Все
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[var(--terra-border)] mt-1">
                  {upcomingWeekEvents.slice(0, 3).map((ev, idx) => {
                    const evDate = new Date(/^\d{4}-\d{2}-\d{2}$/.test(ev.date)?ev.date+'T12:00:00':ev.date);
                    const dayOfWeekNames = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
                    const dayLabel = dayOfWeekNames[evDate.getDay()];
                    const dayNum = evDate.getDate();

                    const memberLabel = overviewEventMembers(ev.memberIds,members);
                    

                    return (
                      <button type="button"
                        key={ev.id ? `desk-ev-${ev.id}` : `desk-ev-idx-${idx}`}
                        onClick={() => onEditEvent ? onEditEvent(ev) : onNavigateTab('plans')}
                        aria-label={`Открыть событие: ${ev.title}`}
                        className="min-h-[48px] w-full text-left px-1 py-2 rounded-lg terra-overview-event-row flex items-center justify-between gap-3 hover:bg-[var(--terra-soft)] transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-[var(--terra-soft)] flex flex-col items-center justify-center shrink-0">
                            <span className="text-xs font-medium text-[var(--terra-muted)] leading-none">
                              {dayLabel}
                            </span>
                            <span className="text-base font-semibold tabular-nums text-[var(--terra-ink)] leading-none mt-0.5">
                              {dayNum}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">
                              {ev.title}
                            </p>
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-[var(--terra-muted)] mt-0.5">
                              <span className="font-medium text-[var(--terra-ink)]">{ev.time}</span>
                              <span className="font-medium text-[var(--terra-muted)]">
                                {memberLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        <ChevronRight size={14} className="text-graphite-muted dark:text-gray-400 group-hover:text-primary transition shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
  };
  const firstAsideWidget=widgetOrder.find(id=>widgetVisible(id));
  const chartInSummary=firstAsideWidget==='month_chart';
  const solisPreviewPoints=solisObservedTrend(filteredTransactions,activeMonth,realToday);
  // The canonical pace estimator is read-only. Month-end horizon is explicit,
  // and a private history cannot be projected against the shared cash balance.
  const periodEstimate=!settings.privacyMode&&isCurrentCalendarMonth&&personalOpeningKnown&&(personalOnly||budgetMode==='family')&&solisEligibleExpenses(filteredTransactions,realToday).length>=2
    ?forecastUntilSalary({transactions:solisEligibleExpenses(filteredTransactions,realToday),now:realToday,daysRemaining:new Date(activeMonth.getFullYear(),activeMonth.getMonth()+1,0).getDate()-currentDay+1,totalBalance:sharedLedger,reservedAmount}):null;
  const [solisTrendReveal,setSolisTrendReveal]=useState<SolisTrendReveal>({token:'',owner:null,phase:'waiting'});
  const solisTrend=(owner:'mobile'|'desktop')=><SolisTrend owner={owner} reveal={solisTrendReveal} setReveal={setSolisTrendReveal} points={solisPreviewPoints} average={solisPreviewPoints.length?money(Math.round(cents(sumMoney(solisPreviewPoints.map(p=>p.amount)))/solisPreviewPoints.length)):0} guide={chartDailyLimit} estimate={periodEstimate?.hasHistory&&periodEstimate.projectedFreeBalance!==null&&periodEstimate.projectedSpending!==null?{balance:money(cents(sharedLedger)-cents(reservedAmount)-cents(periodEstimate.projectedSpending)),spending:periodEstimate.projectedSpending}:undefined} privateMode={Boolean(settings.privacyMode)} format={formatAmount} periodKey={rollingMoneyScopeKey+':'+currentMonthKey}/>;
  const mobileChartLeads=widgetOrder.find(id=>widgetVisible(id))==='month_chart';

  const stackWidgets=widgetOrder;
  const renderWidgets=(widgets:Record<OverviewWidgetId,React.ReactNode>,column?:readonly OverviewWidgetId[],order=widgetOrder)=>order
    .filter(id=>widgetVisible(id)&&(!column||column.includes(id)))
    .map(id=><React.Fragment key={id}>{widgets[id]}</React.Fragment>);
  const mobileAccountDetails = (<div className="terra-overview-funds-accounts" data-wide-money={wideAccountMoney}>
            {ledgerDetail(formatAmount(sharedLedger))}
            <button type="button" onClick={() => personalOpeningKnown?setIsReserveModalOpen(true):onOpenSettings()} aria-label={personalOnly?'Открыть подробности резерва':'Открыть подробности семейного резерва'} aria-description={currentMonthName} className="terra-overview-reserve-link min-h-[44px] w-full flex flex-wrap items-center justify-between gap-2 text-left border-t border-[var(--terra-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
              <span className="text-sm text-[var(--terra-muted)]">{personalOnly?'Резерв':'Семейный резерв'}<span className="terra-overview-reserve-period"> · {currentMonthName}</span></span><span className="flex items-center gap-1 text-sm font-semibold tabular-nums text-[var(--terra-ink)] min-w-0 [overflow-wrap:anywhere]">{formatAmount(reservedAmount)}{!settings.privacyMode&&" ₽"}<ChevronRight size={16} aria-hidden="true"/></span>
            </button>
            {savingsSummary}
            </div>);
  const solisParts=[
    {label:'Доступно',amount:availableBalance,kind:'free' as const},
    {label:'Обязательные',amount:unpaidMandatoryTotal,kind:'mandatory' as const},
    {label:'Накопления',amount:savingsAmount,kind:'saving' as const},
    {label:'Ручной резерв',amount:manualReserved,kind:'manual' as const}
  ];
  const canShowAllocation=!settings.privacyMode&&personalOpeningKnown&&isCurrentCalendarMonth&&sharedLedger>0
    &&solisParts.every(part=>Number.isFinite(part.amount)&&part.amount>=0)
    &&solisParts.reduce((total,part)=>total+cents(part.amount),0)===cents(sharedLedger);
  const solisAllocation=canShowAllocation?<SolisAllocation parts={solisParts.map(part=>({
    label:part.label,kind:part.kind,format:formatAmount(part.amount)+' ₽',weight:100*cents(part.amount)/cents(sharedLedger)
  }))}/>:null;
  const hiddenValue='••••••';
  const displayMoney=(amount:number)=>settings.privacyMode?hiddenValue:formatAmount(amount)+' ₽';
  const shoppingEstimate=solisShoppingEstimate(presentedShoppingItems);
  const shoppingDetail=!shoppingReady?'Список пока не подтверждён':settings.privacyMode?'Оценка скрыта':shoppingEstimate.known?(shoppingEstimate.unknown?'От ':'Оценка: ')+formatBudgetMoney(money(shoppingEstimate.totalCents))+' ₽'+(shoppingEstimate.unknown?' · без цены '+shoppingEstimate.unknown:''):shoppingEstimate.unknown?'Нет цен':'Оценка: 0 ₽';
  const solisActions=<SolisActions
    mandatory={{label:'Обязательные',value:displayMoney(sumMoney(detailedMandatoryExpenses.filter(item=>!item.isPaid).map(item=>item.amountNeeded))),detail:settings.privacyMode?'Открыть платежи':detailedMandatoryExpenses.filter(item=>!item.isPaid).length+' не оплачено',onClick:()=>onNavigateSolis?onNavigateSolis({hub:'finance',section:'payments',tab:'budget'}):personalOpeningKnown?setIsReserveModalOpen(true):onOpenSettings()}}
    savings={{label:'Накопления',value:solisSavingsLabel(savingsProjection,Boolean(settings.privacyMode),formatBudgetMoney),detail:'Открыть счёт',onClick:()=>onNavigateSolis?onNavigateSolis({hub:'finance',section:'savings',tab:'budget'}):onOpenSettings()}}
    shopping={showShopping?{label:'Список покупок',value:shoppingReady?activeShoppingItems.length+' поз.':'—',detail:shoppingDetail,onClick:()=>onNavigateTab('shopping')}:undefined}
    calendar={showWeekEvents?{label:'Семейный календарь',value:upcomingWeekEvents[0]?.title||'Нет событий',detail:upcomingWeekEvents[0]?.date?new Date(/^\d{4}-\d{2}-\d{2}$/.test(upcomingWeekEvents[0].date)?upcomingWeekEvents[0].date+'T12:00:00':upcomingWeekEvents[0].date).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'Открыть планы',onClick:()=>onNavigateTab('plans')}:undefined}/>
  return (
    <div ref={overviewRef} data-solis-overview data-warm-kinetic="foundation" data-warm-private={Boolean(settings.privacyMode)} data-warm-aura={settings.privacyMode ? "neutral" : isCurrentCalendarMonth && personalOpeningKnown && isOverDailyLimit && dailyLimit > 0 ? "overspend" : !personalOnly && budgetMode === "family" ? "family" : "neutral"} data-heritage="overview" data-testid="overview-scroll-container" data-finance-view={personalOnly?'personal-only':'shared-available'} data-terra-editorial="overview" data-overview-composition="b-plus-r2" data-overview-revision="r3" className="flex-1 min-h-0 flex flex-col min-w-0 bg-[var(--terra-canvas)] overflow-y-auto overscroll-y-contain no-scrollbar pb-4 md:pb-8 text-[var(--terra-ink)]">
      {/* ========================================================= */}
      {/* MOBILE VIEW (strictly matches screenshot image.png on < md) */}
      {/* ========================================================= */}
      <div className="terra-layout-context md:hidden flex flex-col min-w-0 w-full" data-terra-layout="mobile">
        {/* Shared app header; date selection is a secondary control, not competing navigation. */}
        {!externalChrome&&<TerraMobileHeader
          title="Обзор" brand={<span className="solis-brand solis-mobile-brand"><span className="solis-brand-emblem" aria-hidden="true"/>SOLIS</span>} soundToggle
          onOpenSettings={onOpenSettings}
          onOpenNotifications={onOpenNotifications}
          rightExtra={
            <TerraIconButton label="AI Ассистент" onClick={onOpenAIChat} tone="idle"><Sparkles size={18} aria-hidden="true"/></TerraIconButton>
          }
        />}
        {/* Mobile Dashboard Cards Stream */}
        <div data-terra-grid="mobile" className="terra-layout-grid terra-layout-inset terra-overview-stream pt-2 pb-2">
          <div className="solis-mobile-intro"><h1>{personalOnly?'Личные финансы':'Финансовое состояние семьи'}</h1><p>Баланс, резервы и динамика расходов</p><div className="solis-overview-actions"><button type="button" className="solis-action-primary" onClick={onOpenAddModal}><Plus size={16}/>Операция</button><button type="button" className="solis-action-quiet" onClick={openMonthReport}>Отчёт месяца</button>{attentionCard}</div></div>
          {/* Financial anchor; preserve the existing widget order below the summary. */}
          <section data-testid="overview-balance-mobile" className={`${DASHBOARD_CARD} terra-layout-surface terra-overview-balance-card`} data-current-period={isCurrentCalendarMonth} data-overview-financial-summary>
            {!externalChrome&&<div className="terra-overview-month-mobile warm-month-context solis-mobile-period" data-overview-summary-zone="period">
              <div className="terra-overview-period-heading terra-overview-mobile-controls" data-overview-period-heading data-overview-mobile-controls>
                <h3 data-overview-summary-heading className="text-sm font-semibold text-[var(--terra-ink)]">За месяц</h3>
                <TerraMobileMonthPicker label={currentMonthName} testId="overview-month-selector" controlsId="overview-month-controls-mobile"
 open={isMonthPickerOpen} setOpen={setIsMonthPickerOpen} onPrevious={()=>handleStepMonth(-1)} onNext={()=>handleStepMonth(1)} onCurrent={()=>handleMonthChange(new Date())}
 options={monthOptions.map(item=>({key:item.key,label:item.label,selected:item.date.getMonth()===activeMonth.getMonth()&&item.date.getFullYear()===activeMonth.getFullYear(),onSelect:()=>handleMonthChange(item.date)}))}/>
                {canSwitchScope&&<div className="min-w-0 w-full" data-testid="overview-scope-mobile">
          <div role="group" aria-label="Область бюджета" className="terra-overview-scope w-full bg-[var(--terra-soft)] rounded-xl grid grid-cols-2 gap-0.5">
            <button
              type="button"
              onClick={() => {if(budgetMode!=='family'){setBudgetMode('family');triggerWarmFeedback('switch');}}}
              aria-pressed={budgetMode === 'family'}
              className={`h-11 min-w-0 px-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-sm font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                budgetMode === 'family'
                  ? 'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]'
                  : 'text-[var(--terra-ink)] hover:bg-[var(--terra-surface)]'
              }`}
            >
              <span>Семейный</span>
            </button>
            <button
              type="button"
              onClick={() => {if(budgetMode!=='personal'){setBudgetMode('personal');triggerWarmFeedback('switch');}}}
              aria-pressed={budgetMode === 'personal'}
              className={`h-11 min-w-0 px-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-sm font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                budgetMode === 'personal'
                  ? 'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]'
                  : 'text-[var(--terra-ink)] hover:bg-[var(--terra-surface)]'
              }`}
            >
              <span>Личный</span>
            </button>
          </div>
        </div>}
              </div>
            </div>}
            <div className="terra-overview-summary-main terra-overview-summary-zone min-w-0 solis-surface solis-hero" data-solis-spot data-overview-summary-zone="balance">
            <div className="terra-overview-funds-core"><div className="terra-overview-funds-identity terra-overview-balance-accent">
            <div className="terra-editorial-balance-heading"><h2 data-overview-summary-heading className="text-sm font-semibold text-[var(--terra-ink)]">
                  {showAvailable?(personalOnly?'Доступно после резерва':'Семье доступно после резерва'):personalOnly?(personalOpeningKnown?'Баланс':'Итог личных операций'):'Семейный баланс'}
                </h2>

        </div>
<div className="terra-editorial-balance-value"><div data-testid="overview-balance-value-mobile" data-wide-money={wideBalance} className="mt-0.5 terra-overview-main-amount text-[30px] leading-tight font-headline font-bold text-[var(--terra-ink)] tabular-nums [overflow-wrap:anywhere]" data-negative={!settings.privacyMode&&sharedLedger<0}>
                  <WarmRollingMoney key={rollingMoneyScopeKey} formatted={formatAmount(headlineBalance)} privacy={Boolean(settings.privacyMode)}/>
                </div>
{!externalChrome&&<button type="button" aria-label={settings.privacyMode?'Показать суммы':'Скрыть суммы'} aria-pressed={settings.privacyMode===true}
                onClick={()=>updateSettings({privacyMode:!settings.privacyMode})} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' terra-press'}>
                {settings.privacyMode?<EyeOff size={18}/>:<Eye size={18}/>}
              </button>}</div>
            {balanceExplanation&&<p data-testid="overview-balance-explanation" className="text-xs text-[var(--terra-muted)]">{balanceExplanation}</p>}
            </div>
            {mobileAccountDetails}
            {isCurrentCalendarMonth&&<div className="terra-overview-summary-today min-w-0" data-testid="overview-daily-mobile">{dailySummary}</div>}
            {solisAllocation}
            </div>
            </div>
          </section>
          {/* The chart moves ahead of secondary totals only when it already leads
              the configured widget order. Hidden and reordered widgets stay respected. */}
          {mobileChartLeads&&<div className="solis-surface solis-mobile-trend">{solisTrend('mobile')}</div>}
          {solisActions}
          {solisReferenceOrder&&renderWidgets(mobileWidgets,['recent_transactions','category_analysis'],[...solisDefaultLowerOrder])}
          <section aria-label="Итоги месяца" data-warm-month-totals>{monthMoneyGroup}</section>
          {monthlySummary}
          {renderWidgets(mobileWidgets,solisReferenceOrder?['month_chart','shopping','week_events']:undefined,solisReferenceOrder?[...solisDefaultLowerOrder]:widgetOrder)}
          {hiddenSections}


        </div>
      </div>

      {/* ========================================================= */}
      {/* DESKTOP VIEW (Visible on md and up)                       */}
      {/* ========================================================= */}
      <div className="hidden md:flex flex-col min-w-0 w-full">
        {/* Main Dashboard Container */}
        <div data-terra-layout="desktop" className="terra-layout-context terra-overview-layout terra-layout-page max-w-[1600px] mx-auto w-full">
          {/* Top Navigation Bar (Extracted Subcomponent) */}
          <OverviewHeaderBar externalChrome={externalChrome}
            settings={settings}
            updateSettings={updateSettings}
            currentMemberName={currentMember.name || 'Пользователь'}
            memberInitial={memberInitial}
            attention={attentionCard}
            title={personalOnly?'Личные финансы':'Финансовое состояние семьи'}
            onOpenAddModal={onOpenAddModal}
            onOpenBudgetReport={openMonthReport}
          />
        {/* Family/account funds and selected-period statistics */}
        <section data-testid="overview-metrics-desktop" className={DASHBOARD_CARD+' terra-layout-grid terra-overview-metrics terra-overview-summary terra-layout-surface'} data-terra-grid="summary" data-current-period={isCurrentCalendarMonth} data-overview-layout={wideDesktop?'split-a-plus':'stack-a-plus'} data-chart-in-summary={chartInSummary} data-overview-financial-summary ref={desktopSummaryRef}>
          {(()=>{
          const funds=(<div className="terra-overview-summary-main terra-overview-summary-zone min-w-0 solis-surface solis-hero" data-solis-spot data-overview-summary-zone="balance">
            <div className="terra-overview-funds-core">
            <div className="terra-overview-funds-identity terra-overview-balance-accent">
            <h2 data-overview-summary-heading className="text-sm font-semibold text-[var(--terra-ink)]">{showAvailable?(personalOnly?'Доступно после резерва':'Семье доступно после резерва'):personalOnly?(personalOpeningKnown?'Баланс':'Итог личных операций'):'Семейный баланс'}</h2>
            <div data-wide-money={wideBalance} className="terra-overview-balance terra-overview-main-amount font-headline font-bold text-[var(--terra-ink)] tracking-tight tabular-nums [overflow-wrap:anywhere] min-w-0" data-negative={!settings.privacyMode&&sharedLedger<0}><WarmRollingMoney key={rollingMoneyScopeKey} formatted={formatAmount(headlineBalance)} privacy={Boolean(settings.privacyMode)}/></div>
            {balanceExplanation&&<p className="text-xs text-[var(--terra-muted)]">{balanceExplanation}</p>}
            {isCurrentCalendarMonth&&<div className="terra-overview-summary-today min-w-0" data-testid="overview-daily-reserve-desktop">
              <div data-testid="overview-daily-desktop">{dailySummary}</div>
            </div>}
            </div>
            <div className="terra-overview-funds-accounts" data-wide-money={wideAccountMoney}>
            {ledgerDetail(formatAmount(sharedLedger))}
            <button type="button" onClick={() => personalOpeningKnown?setIsReserveModalOpen(true):onOpenSettings()} aria-label={personalOnly?'Открыть подробности резерва':'Открыть подробности семейного резерва'}
              className="terra-overview-reserve-link min-h-[44px] w-full text-left flex flex-wrap items-center justify-between gap-1 border-t border-[var(--terra-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] hover:bg-[var(--terra-soft)]">
              <span className="text-xs text-[var(--terra-muted)] inline-flex items-center gap-1"><Lock size={14} aria-hidden="true"/>{personalOnly?'Резерв':'Семейный резерв'}<span className="terra-overview-reserve-period"> · {currentMonthName}</span></span>
              <span className="text-sm font-semibold text-[var(--terra-ink)] tabular-nums flex items-center gap-1 [overflow-wrap:anywhere]">{formatAmount(reservedAmount)}{!settings.privacyMode&&" ₽"}<ChevronRight size={16} aria-hidden="true"/></span>
            </button>
            {savingsSummary}
            </div>
            {solisAllocation}
            </div>
            
          </div>);
          const context=(<div className="solis-desktop-context terra-overview-period-heading" data-overview-period-heading data-overview-summary-zone="period">
            <h3 data-overview-summary-heading className="sr-only">Операции за месяц</h3>
      {canSwitchScope&&<div data-testid="overview-scope-desktop" role="group" aria-label="Область бюджета" className="terra-overview-scope grid grid-cols-2 items-center gap-0.5 bg-[var(--terra-soft)] rounded-xl min-w-0">
        <button
          type="button"
          onClick={() => {if(budgetMode!=='family'){setBudgetMode('family');triggerWarmFeedback('switch');}}}
          aria-pressed={budgetMode === 'family'}
          className={`h-11 min-w-0 flex items-center justify-center gap-1.5 px-3 rounded-xl text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] cursor-pointer ${
            budgetMode === 'family'
              ? 'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]'
              : 'text-[var(--terra-ink)] hover:bg-[var(--terra-surface)]'
          }`}
        >
          <span>Семейный</span>
        </button>
        <button
          type="button"
          onClick={() => {if(budgetMode!=='personal'){setBudgetMode('personal');triggerWarmFeedback('switch');}}}
          aria-pressed={budgetMode === 'personal'}
          className={`h-11 min-w-0 flex items-center justify-center gap-1.5 px-3 rounded-xl text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] cursor-pointer ${
            budgetMode === 'personal'
              ? 'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]'
              : 'text-[var(--terra-ink)] hover:bg-[var(--terra-surface)]'
          }`}
        >
          <span>Личный</span>

        </button>
      </div>}


            <OverviewDesktopMonthPicker
              currentMonthName={currentMonthName}
              isMonthPickerOpen={isMonthPickerOpen}
              setIsMonthPickerOpen={setIsMonthPickerOpen}
              monthOptions={monthOptions}
              activeMonth={activeMonth}
              onMonthChange={handleMonthChange}
              onStepMonth={handleStepMonth}
            />
          </div>);
          const period=(<div className="solis-surface solis-period" data-solis-spot>
            {chartInSummary?solisTrend('desktop'):<><h3 className="font-semibold text-sm">Итоги месяца</h3>{monthMoneyGroup}</>}
          </div>);
          return <>
            {!externalChrome&&context}
            <div className="solis-lead-grid">{funds}{period}</div>
            {solisActions}
            {solisReferenceOrder?<div className="solis-dashboard-lower">
              <div className="solis-lower-pair" data-testid="solis-lower-pair" data-single-widget={!widgetVisible('recent_transactions')||!widgetVisible('category_analysis')}>
                {renderWidgets(desktopWidgets,['recent_transactions','category_analysis'],[...solisDefaultLowerOrder])}
              </div>
              {chartInSummary&&<section aria-label="Итоги месяца" data-warm-month-totals className="solis-desktop-totals">{monthMoneyGroup}</section>}
              {monthlySummary}
              <div className="solis-lower-other">{renderWidgets(desktopWidgets,['month_chart','shopping','week_events'],[...solisDefaultLowerOrder])}</div>
            </div>:<>
              {chartInSummary&&<section aria-label="Итоги месяца" data-warm-month-totals className="solis-desktop-totals">{monthMoneyGroup}</section>}
              {monthlySummary}
              <div data-overview-lane="stack" className="terra-overview-lane">{renderWidgets(desktopWidgets,stackWidgets)}</div>
            </>}
          </>;
          })()}
        </section>
        {hiddenSections}
      </div>
    </div>

      {/* Reserve Details Modal */}
      <AnimatePresence>{isReserveModalOpen && (
        <ReserveDetailsModal 
          isOpen={isReserveModalOpen}
          onClose={() => setIsReserveModalOpen(false)}
          totalBalance={sharedLedger}
          reservedAmount={reservedAmount}
          availableBalance={availableBalance}
          dailyBudget={dailyLimit}
          daysRemaining={daysRemaining}
          savingsAmount={savingsAmount}
          savingsRate={settings.savingsRate}
          unpaidMandatoryTotal={unpaidMandatoryTotal}
          futureExpenses={detailedMandatoryExpenses}
          manualReserved={manualReserved}
          onUpdateManualSavings={async (amt) => {
            await updateSettings(personalOnly ? { personalManualReservedAmount: amt } : { manualReservedAmount: amt });
          }}
          onTogglePaid={handleToggleMandatoryPaid}
          onPayExpenses={handlePayMandatoryExpenses}
          onEditExpense={onEditMandatoryExpense}
          privacyMode={settings.privacyMode}
          currency="₽" period={currentMonthName}
        />
      )}</AnimatePresence>

      {reportVisible&&monthReport&&<SolisMonthlyReport open={monthReport.open} period={currentMonthName} scope={reportPersonal?'Личные операции':'Семейный бюджет'} rows={reportRows} privacy={Boolean(settings.privacyMode)} note={reportNote} onClose={closeMonthReport} onExited={()=>setMonthReport(previous=>previous&&!previous.open?null:previous)} onOpenBudget={()=>{setMonthReport(null);onNavigateTab('budget-dashboard');}}/>}
      <AnimatePresence>{allCategoriesOpen&&<OverviewCategoriesModal items={categoryBreakdown.items} total={categoryBreakdown.total} period={currentMonthName} privacyMode={settings.privacyMode===true}
        onClose={()=>setAllCategoriesOpen(false)} onSelect={id=>{setAllCategoriesOpen(false);onDrillDown(id);}}/>}</AnimatePresence>
      {/* Expense Categories Breakdown Modal */}
        <CategoriesModal
          isOpen={isCatModalOpen}
          onClose={() => {
            setIsCatModalOpen(false);
            setSelectedCatModalId(null);
          }}
          categories={categories}
          transactions={transactions}
          currentMonth={activeMonth}
          settings={settings}
          initialCategoryId={selectedCatModalId}
          onAddCategory={onAddCategory}
          onSelectCategory={(catId) => {
            setIsCatModalOpen(false);
            onDrillDown(catId);
          }}
        />

      {/* Day Detail Interactive Modal from Chart Click */}
      <AnimatePresence>{selectedDayDetailDate && (
        <DayDetailModal key="overview-day" owner="parent"
          isOpen={!!selectedDayDetailDate}
          onClose={() => setSelectedDayDetailDate(null)}
          date={selectedDayDetailDate}
          transactions={filteredTransactions}
          categories={categories}
          members={displayMembers}
          onEditTransaction={onEditTransaction}
          onAddTransactionForDay={() => {
            if(onOpenAddModalForDate)onOpenAddModalForDate(selectedDayDetailDate);
            else {setSelectedDayDetailDate(null);onOpenAddModal();}
          }}
          dailySafeLimit={chartDailyLimit}
          privacyMode={settings.privacyMode}
        />
      )}</AnimatePresence>
    </div>
  );
};

export default TerraOverview;
