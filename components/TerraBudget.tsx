import {isFuturePaymentMonth,FUTURE_MANUAL_PAYMENT} from '../utils/manualPaymentPeriod';
import {paymentDueDay,localPaymentMonth} from '../utils/paymentDueCalendar';
import {AnimatePresence} from 'framer-motion';
import {NoOrphanMoney} from './NoOrphanMoney';
import { TerraEmptyState } from './TerraEmptyState';
import {TerraTransactionRow} from './TerraTransactionRow';
import {TerraMobileMonthPicker,TerraPeriodStepButton} from './TerraPeriodControls';
import React, { useState, useMemo, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { 
  ChevronLeft, ChevronRight, Users, Plus, BrainCircuit, Upload, 
  PieChart, DollarSign, Check, History, Sparkles, Filter, ChevronDown, 
  ChevronUp, CheckCircle2, ArrowRight, ArrowDown, ArrowUp, 
  User, Repeat, Calendar as CalendarIcon, Store, ShoppingCart, Train, 
  Wifi, Home, CreditCard, Building, ShieldCheck, List
} from 'lucide-react';
import { 
  Transaction, AppSettings, Category, FamilyMember, MandatoryExpense 
} from '../types';
import { getMerchantBrandKey } from '../utils/categorizer';
import BrandIcon from './BrandIcon';
import CategoriesModal from './CategoriesModal';
import DayDetailModal from './DayDetailModal';
import TerraMobileHeader from './TerraMobileHeader';
import {SolisChromeContext} from './SolisHeader';
import {financeMoney,SolisFinanceHeading,SolisFinanceMetric,SolisFinancePage,SolisSavingsWorkspace} from './SolisFinanceWorkspace';
import {useWarmReducedMotion} from '../hooks/useWarmFeedback';
import {AlfaSyncDialog} from './AlfaSyncDialog';
import {TerraIconButton} from './TerraIconButton';
import {RefreshCw} from 'lucide-react';
import BudgetHistoryControls from './BudgetHistoryControls';
import { FILTER_RAIL, FILTER_CHIP, FILTER_CHIP_ACTIVE, FILTER_CHIP_IDLE, SURFACE_CARD, PAGE_HEADING, ICON_ACTION, TOOLBAR_ACTION, TOOLBAR_ACTION_IDLE, TOOLBAR_ACTION_PRIMARY } from './filterUiTokens';
import BudgetPlanningPanel from './BudgetPlanningPanel';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { clampBudgetDay, budgetHistoryDayBounds, budgetHistoryDayChoice, formatBudgetMonthLabel, formatBudgetCalendarNetBadge, groupBudgetTransactions, budgetSpendForDay } from '../utils/budgetUi';
import { shiftCalendarMonth } from '../utils/calendarMonthNavigation';
import { buildBudgetCategoryBreakdown } from '../utils/budgetCategoryBreakdown';
import { overviewCategoryShare } from '../utils/overviewPresentation';
import { formatBudgetMoney,mandatoryPaymentTotals,validMandatoryPaymentAmount,isMandatoryScheduleUnknown } from '../utils/budgetFinancialMath';
import { monthlyMoneyTotals, sumMoney, daysUntilNextSalary, parseBudgetTransactionDate, budgetTransactionMonth,budgetTransactionDay,isFutureBudgetTransaction,actualTransactionsThrough,isSavingsAccountTransfer } from '../utils/budgetFinancialMath';
import { calculateFamilyBudgetProjection } from '../utils/familyBudgetProjection';
import { projectResolvedDebtLinks,hasHiddenLinkedDebt } from '../utils/debtPaymentSync';
import { filterBudgetHistory, budgetHistoryWindow, BUDGET_HISTORY_PAGE_SIZE, type LedgerFeedScope } from '../utils/budgetHistory';
import { OverviewCategoriesModal } from './overview/OverviewCategoriesModal';
import { CategoryShareRail } from './CategoryShareRail';
import {warmCategoryComparisons} from '../utils/warmFlows';
import './drilldown/warmFlows.css';
import { buildBudgetDayMoney } from '../utils/budgetDayMoney';
import { budgetWidgetOrder,budgetWidgetColumn,budgetWidgetVisible,type BudgetWidgetLayout,type BudgetWidgetId } from '../utils/budgetWidgetLayout';
import type {SolisLedgerIntent} from '../utils/solisNavigation';

interface TerraBudgetProps {
  transactions: Transaction[];
  categories: Category[];
  members: FamilyMember[];
  mandatoryExpenses: MandatoryExpense[];
  settings: AppSettings;
  currentMonth: Date;
  onMonthChange: (date: Date) => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenAddModal: () => void;
  solisLedger?:boolean;
  solisFinance?:'payments'|'savings';
  solisLimits?:boolean;onCloseSolisLimits?:()=>void;
  solisLedgerIntent?:SolisLedgerIntent;onSolisLedgerIntentConsumed?:(id:number)=>void;
  onOpenSavingsAccounts?:()=>void;
  onOpenSavingsPlan?:()=>void;
  onOpenSavingsTransfer?:(direction:'expense'|'income')=>void;
  onEditSavingsGoal?:(goal:import('../types').SavingsGoal|null)=>void;
  solisConfirmedPulse?:{id:number;rows:readonly string[]}|null;
  onSolisPulseConsumed?:(id:number)=>void;
  onOpenFeed?:(scope:LedgerFeedScope)=>void;
  onOpenAddModalForDate?: (date:Date) => void;
  onOpenCategoriesModal?: () => void;
  onAddCategory?: (category:Category)=>void|Promise<void>;
  onAddCategoryBundle?:(categories:readonly Category[])=>Promise<void>;
  onOpenTrainModal?: () => void;
  onImportClick?: () => void;
  onPreviewAlfaFile: (file:File)=>Promise<import('../utils/alfaPreview').AlfaPreviewRow[]>;
  onToggleMandatoryPaid?: (expenseId: string) => void;
  onQuickAddTransaction?: (title: string, amount: number, date: Date, memberId: string, categoryId: string) => Promise<boolean>;
  onEditMandatoryExpense?: (expense: MandatoryExpense) => void;
  onAddMandatoryExpense?: () => void;
  onSelectCategory?: (categoryId: string, memberId?: string) => void;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
}

/**
 * TerraBudget: Dedicated full-fidelity page for the Budget tab,
 * matching the user's provided HTML/CSS mockups and Terra design system.
 */
const TerraBudget: React.FC<TerraBudgetProps> = ({
  transactions,
  categories,
  members,
  mandatoryExpenses,
  settings,
  currentMonth,
  onMonthChange,
  onEditTransaction,
  onOpenAddModal, solisLedger=false,solisFinance,solisLimits=false,onCloseSolisLimits,solisLedgerIntent,onSolisLedgerIntentConsumed,solisConfirmedPulse,onSolisPulseConsumed,onOpenFeed,
  onOpenSavingsAccounts,onOpenSavingsPlan,onOpenSavingsTransfer,onEditSavingsGoal,
  onOpenAddModalForDate,
  onOpenCategoriesModal,
  onAddCategory,onAddCategoryBundle,
  onOpenTrainModal,
  onImportClick,
  onPreviewAlfaFile,
  onToggleMandatoryPaid,
  onQuickAddTransaction,
  onEditMandatoryExpense,
  onAddMandatoryExpense,
  onSelectCategory,
  onOpenSettings,
  onOpenNotifications
}) => {
  const externalChrome=React.useContext(SolisChromeContext);
  const [solisCompact,setSolisCompact]=useState(()=>window.matchMedia('(max-width:767px)').matches);
  useEffect(()=>{const q=window.matchMedia('(max-width:767px)'),sync=()=>setSolisCompact(q.matches);q.addEventListener('change',sync);return()=>q.removeEventListener('change',sync);},[]);
  const { displayGoals:goals, debts,displayDebts, householdPersonal, personalDisplayOnly, personalOpeningKnown:profileOpeningKnown,catalogReady,budgetToday, financialSettings, transactions:allTransactions,financialDataStatus,settingsReady,updateSettings,familyWorkspace } = useData();
  const personalOnly=householdPersonal||personalDisplayOnly;
  const reducedMotion=useWarmReducedMotion();
  const consumedLedgerPulse=useRef<number|null>(null);
  const [ledgerPulse,setLedgerPulse]=useState<ReadonlySet<string>>(new Set());
  const { user,familyId,isOfflineMode } = useAuth();
  const [alfaSyncOpen,setAlfaSyncOpen]=useState(false);
  // Member filter: 'all' or memberId
  const [requestedMember, setSelectedMember] = useState<string>('all');
  const [strictLedgerMember,setStrictLedgerMember]=useState(false);
  const incomingLedgerIntent=solisLedger?solisLedgerIntent:undefined;
  const requestedLedgerMember=incomingLedgerIntent?.memberId??requestedMember;
  const strictMemberFilter=solisLedger&&(incomingLedgerIntent?incomingLedgerIntent.memberId!=='all':strictLedgerMember);
  const strictMemberKnown=!strictMemberFilter||(isOfflineMode?members.some(member=>Boolean(user?.uid)&&member.userId===user?.uid&&member.id===requestedLedgerMember):familyWorkspace.policyStatus==='ready'&&familyWorkspace.membersStatus==='ready'&&familyWorkspace.ownMemberId===requestedLedgerMember);
  const canSelectMember=!personalOnly&&members.length>1;
  const selectedMember=!personalOnly&&(canSelectMember||strictMemberFilter)&&strictMemberKnown&&members.some(member=>member.id===requestedLedgerMember)?requestedLedgerMember:!personalOnly&&strictMemberFilter&&requestedLedgerMember!=='all'?'solis-unavailable':'all';
  
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  const [historyScope, setHistoryScope] = useState<'day' | 'month'>('month');
  const [historyType, setHistoryType] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategory,setHistoryCategory]=useState<string|null>(null);
  const [historyLimit,setHistoryLimit]=useState(BUDGET_HISTORY_PAGE_SIZE);
  const [allCategoriesOpen,setAllCategoriesOpen]=useState(false);
  useLayoutEffect(()=>{
    if(!incomingLedgerIntent)return;
    setSelectedMember(incomingLedgerIntent.memberId);setStrictLedgerMember(incomingLedgerIntent.memberId!=='all');setHistoryScope('month');setHistoryType('all');setHistorySearch('');setHistoryCategory(null);setHistoryLimit(BUDGET_HISTORY_PAGE_SIZE);
    onSolisLedgerIntentConsumed?.(incomingLedgerIntent.id);
  },[incomingLedgerIntent?.id]);

  // Selected day for interactive calendar detail (defaults to today in current month or 1st)
  const [requestedDay, setSelectedDay] = useState<number>(() => {
    const today = new Date(budgetToday+'T12:00:00');
    if (today.getMonth() === currentMonth.getMonth() && today.getFullYear() === currentMonth.getFullYear()) {
      return today.getDate();
    }
    return 1;
  });

  // Keep the selected day valid when switching from a 31-day month to February.
  const selectedDay = clampBudgetDay(currentMonth, requestedDay);
  const historyDateControl={...budgetHistoryDayBounds(currentMonth,requestedDay),onChange:(value:string)=>{
    const day=budgetHistoryDayChoice(currentMonth,value);
    if(day===null)return;
    setSelectedDay(day);
    setHistoryLimit(BUDGET_HISTORY_PAGE_SIZE);
  }};
  // History may be above the calendar and change height when its date changes.
  // Preserve the actual clicked date's viewport position across that React commit.
  const calendarAnchor=useRef<{cell:HTMLButtonElement;scroller:HTMLElement;top:number}|null>(null);
  const selectCalendarDay=(day:number,cell:HTMLButtonElement)=>{
    if(day===selectedDay&&historyScope==='day')return;
    const scroller=cell.closest<HTMLElement>('[data-terra-layout]');
    if(scroller)calendarAnchor.current={cell,scroller,top:cell.getBoundingClientRect().top};
    setSelectedDay(day);
    setHistoryScope('day');
    setHistoryLimit(BUDGET_HISTORY_PAGE_SIZE);
  };
  useLayoutEffect(()=>{
    const anchor=calendarAnchor.current;
    calendarAnchor.current=null;
    if(!anchor||!anchor.cell.isConnected||!anchor.scroller.isConnected)return;
    const delta=anchor.cell.getBoundingClientRect().top-anchor.top;
    if(Math.abs(delta)>0.5)anchor.scroller.scrollTop+=delta;
  },[selectedDay,historyScope,historyLimit]);

  // Modals state
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [isDayModalOpen, setIsDayModalOpen] = useState(false);

  // Quick transaction input
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickAddedSuccess, setQuickAddedSuccess] = useState(false);
  const [isQuickSaving, setIsQuickSaving] = useState(false);
  const [quickAddError, setQuickAddError] = useState('');
  const [quickMemberId, setQuickMemberId] = useState('');
  const [quickCategoryId, setQuickCategoryId] = useState('other');

  // Filter transactions by selected family member
  const memberFilteredTransactions = useMemo(() => {
    if (selectedMember === 'all') return transactions;
    if(selectedMember==='solis-unavailable')return [];
    return transactions.filter(t => t.memberId === selectedMember);
  }, [transactions, selectedMember]);

  // Category limits are shared family-wide, regardless of member filter.
  const familyMonthTransactions = useMemo(() => transactions.filter(t => {
    const date = parseBudgetTransactionDate(t.date);
    return date.getMonth() === currentMonth.getMonth()
      && date.getFullYear() === currentMonth.getFullYear();
  }), [transactions, currentMonth]);

  // Current month transactions - sorted chronologically descending (from current/newest to past)
  const monthTransactions = useMemo(() => {
    return memberFilteredTransactions
      .filter(t => {
        const d = parseBudgetTransactionDate(t.date);
        return d.getMonth() === currentMonth.getMonth() && d.getFullYear() === currentMonth.getFullYear();
      })
      .sort((a, b) => parseBudgetTransactionDate(b.date).getTime() - parseBudgetTransactionDate(a.date).getTime());
  }, [memberFilteredTransactions, currentMonth]);

  const actualMonthTransactions=useMemo(()=>actualTransactionsThrough(monthTransactions,budgetToday),[monthTransactions,budgetToday]);
  const actualFamilyMonthTransactions=useMemo(()=>actualTransactionsThrough(familyMonthTransactions,budgetToday),[familyMonthTransactions,budgetToday]);
  const futureMonthTransactions=monthTransactions.filter(tx=>isFutureBudgetTransaction(tx.date,budgetToday));
  const futureMonthTotals=monthlyMoneyTotals(futureMonthTransactions);
  const futureDeposits=sumMoney(futureMonthTransactions.filter(tx=>tx.type==='expense'&&isSavingsAccountTransfer(tx)).map(tx=>tx.amount));
  const futureWithdrawals=sumMoney(futureMonthTransactions.filter(tx=>tx.type==='income'&&isSavingsAccountTransfer(tx)).map(tx=>tx.amount));
  // Money is summed in integer kopecks; full ledger balance carries income
  // and expenses from preceding months rather than resetting on the 1st.
  const {income: monthIncome, expense: monthExpense, net: monthBalance} =
    useMemo(() => monthlyMoneyTotals(actualMonthTransactions), [actualMonthTransactions]);

  const totalDaysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
  const today = new Date(budgetToday+'T12:00:00');
  const isCurrentMonthView = today.getMonth() === currentMonth.getMonth() && today.getFullYear() === currentMonth.getFullYear();
  const currentDayNum = isCurrentMonthView ? today.getDate() : 1;
  const configuredSalaryDays = settings.salaryDates?.length
    ? settings.salaryDates : [settings.startOfMonthDay || 1];
  const remainingDays = isCurrentMonthView
    ? daysUntilNextSalary(today, configuredSalaryDays) : 0;

  // Shared family cash and commitments must not change when the user filters
  // the transaction history to a single family member.
  const familyProjection = useMemo(() => calculateFamilyBudgetProjection({
    transactions: transactions,
    asOfDay:budgetToday,monthKey:localPaymentMonth(currentMonth),dailyGuideDays:remainingDays,
    debts,
    monthTransactions: familyMonthTransactions,
    bills: projectResolvedDebtLinks(mandatoryExpenses,debts,financialSettings.mandatoryExpenses),
    categories,
    manuallyPaidIds: settings.manualPaidExpenses?.[`${currentMonth.getFullYear()}-${String(currentMonth.getMonth()+1).padStart(2,'0')}`] || [],
    initialBalance: settings.initialBalance,openingKnown:profileOpeningKnown,
    initialBalanceDate: settings.initialBalanceDate,
    enableSmartReserve: settings.enableSmartReserve,
    savingsRate: settings.savingsRate || 0,
    manualReservedAmount: settings.manualReservedAmount,
    goalSavedAmounts: goals.map(goal=>goal.currentAmount||0),
    paymentContext:personalDisplayOnly?{bills:projectResolvedDebtLinks(financialSettings.mandatoryExpenses,debts),transactions:allTransactions.filter(tx=>budgetTransactionMonth(tx.date)===`${currentMonth.getFullYear()}-${String(currentMonth.getMonth()+1).padStart(2,'0')}`),manuallyPaidIds:financialSettings.manualPaidExpenses?.[`${currentMonth.getFullYear()}-${String(currentMonth.getMonth()+1).padStart(2,'0')}`]||[]}:undefined,
  }), [budgetToday,remainingDays,personalDisplayOnly,financialSettings,allTransactions,transactions, debts, familyMonthTransactions, mandatoryExpenses, categories,
       settings.manualPaidExpenses, currentMonth, settings.initialBalance,profileOpeningKnown,
       settings.initialBalanceDate, settings.enableSmartReserve,
       settings.savingsRate, settings.manualReservedAmount, goals]);
  const { monthlyPaymentStates, mandatoryReserve, monthlySalary, savingsReserve,
    manualReserve, reservedAmount, ledger, availableBalance } = familyProjection;
  const restrictedPaymentIds=useMemo(()=>new Set(personalDisplayOnly?mandatoryExpenses.filter(bill=>hasHiddenLinkedDebt(bill,debts,displayDebts)).map(bill=>bill.id):[]),[personalDisplayOnly,mandatoryExpenses,debts,displayDebts]);
  const reserveRestricted=restrictedPaymentIds.size>0;
  const reserveUnreliable=settings.enableSmartReserve!==false&&monthlyPaymentStates.some(isMandatoryScheduleUnknown);
  const personalOpeningKnown=profileOpeningKnown&&familyProjection.ledgerKnown&&!reserveRestricted&&catalogReady;
  const dailyGuide=familyProjection.dailyGuide;
  const guideKnown=isCurrentMonthView&&personalOpeningKnown&&!reserveUnreliable&&dailyGuide?.allowance!=null;
  const safeDailyLimit=guideKnown?dailyGuide!.allowance!:0;
  const todaySpent=dailyGuide?.actualSpent??0;
  const guideSpent=guideKnown?dailyGuide!.outsideReserveSpent:0;
  const backedToday=guideKnown?dailyGuide!.reserveBackedSpent:0;

  // Use the entire displayed ledger so yesterday remains correct on the first day of a month.
  const yesterdaySpent = useMemo(() => isCurrentMonthView ? budgetSpendForDay(transactions,new Date(currentMonth.getFullYear(),currentMonth.getMonth(),currentDayNum),-1) : 0,
    [transactions,currentMonth,currentDayNum,isCurrentMonthView]);

  const todayReserve = guideKnown?(dailyGuide!.remaining??0)-(dailyGuide!.overage??0):0;

  // Selected date object
  const activeSelectedDate = useMemo(() => {
    return new Date(currentMonth.getFullYear(), currentMonth.getMonth(), selectedDay);
  }, [currentMonth, selectedDay]);

  // Selected day's transactions
  const selectedDayTransactions = useMemo(() => {
    return monthTransactions.filter(t => {
      const d = parseBudgetTransactionDate(t.date);
      return d.getDate() === selectedDay;
    });
  }, [monthTransactions, selectedDay]);

  // History is a view of the current member/month selection; it never
  // changes the family-wide projected balance or the transaction ledger.
  const visibleHistory = useMemo(() => filterBudgetHistory(
    historyScope === 'day' ? selectedDayTransactions : monthTransactions,
    historyType, historySearch, categories, members,historyCategory
  ), [historyScope, historyType, historySearch, historyCategory, selectedDayTransactions, monthTransactions, categories, members]);
  useEffect(()=>{setHistoryLimit(BUDGET_HISTORY_PAGE_SIZE);},[currentMonth.getFullYear(),currentMonth.getMonth(),selectedMember,historyScope,historyScope==='day'?selectedDay:0,historyType,historySearch,historyCategory]);
  const historyWindow=useMemo(()=>budgetHistoryWindow(visibleHistory,historyLimit),[visibleHistory,historyLimit]);
  const historyGroups=useMemo(()=>groupBudgetTransactions(historyWindow),[historyWindow]);
  const historyMore=historyWindow.length<visibleHistory.length;
  useEffect(()=>{
    if(!solisLedger||settings.privacyMode||reducedMotion){
      setLedgerPulse(previous=>previous.size?new Set():previous);return;
    }
    if(!solisConfirmedPulse||consumedLedgerPulse.current===solisConfirmedPulse.id)return;
    consumedLedgerPulse.current=solisConfirmedPulse.id;
    const visibleIds=new Set(historyWindow.map(tx=>tx.id));
    const added=solisConfirmedPulse.rows.filter(id=>visibleIds.has(id));
    if(added.length)setLedgerPulse(previous=>new Set([...previous,...added]));
    onSolisPulseConsumed?.(solisConfirmedPulse.id);
  },[solisConfirmedPulse,solisLedger,settings.privacyMode,reducedMotion,historyWindow,onSolisPulseConsumed]);
  const finishLedgerPulse=useCallback((id:string)=>setLedgerPulse(previous=>{
    if(!previous.has(id))return previous;
    const next=new Set(previous);next.delete(id);return next;
  }),[]);
  const ledgerPulseContext=JSON.stringify([currentMonth.getFullYear(),currentMonth.getMonth(),selectedMember,historyScope,historyScope==='day'?selectedDay:0,historyType,historySearch,historyCategory]);
  const previousLedgerPulseContext=useRef(ledgerPulseContext);
  useLayoutEffect(()=>{
    if(previousLedgerPulseContext.current===ledgerPulseContext)return;
    previousLedgerPulseContext.current=ledgerPulseContext;
    setLedgerPulse(previous=>previous.size?new Set():previous);
  },[ledgerPulseContext]);
  // A row which leaves the actual visible window must not replay its old
  // marker if pagination or new confirmed records make it visible again.
  useLayoutEffect(()=>{
    const visibleIds=new Set(historyWindow.map(tx=>tx.id));
    setLedgerPulse(previous=>{
      const remaining=new Set([...previous].filter(id=>visibleIds.has(id)));
      return remaining.size===previous.size?previous:remaining;
    });
  },[historyWindow]);

  const historyCategoryOptions=useMemo(()=>{
    const ids=new Set(monthTransactions.map(tx=>tx.category));
    if(historyCategory!==null)ids.add(historyCategory);
    return Array.from(ids,id=>{
      const category=categories.find(c=>c.id===id);
      const parent=category?.parentId?categories.find(c=>c.id===category.parentId):undefined;
      const label=category?(parent?parent.label+' / '+category.label:category.label):'Неизвестная категория'+(id?' · '+id:'');
      return {id,label};
    }).sort((a,b)=>a.label.localeCompare(b.label,'ru'));
  },[monthTransactions,categories,historyCategory]);
  const hasHistoryFilters=Boolean(historySearch.trim()||historyType!=='all'||historyCategory!==null);
  const historyEmptyText=selectedMember==='solis-unavailable'?'Выбранный личный профиль недоступен. Проверьте привязку участника.':hasHistoryFilters?'По заданным фильтрам операций нет.':
    monthTransactions.length===0?'В этом месяце операций нет.':
    historyScope==='day'?'В выбранный день операций нет. Переключитесь на «Весь месяц».':'В этом месяце операций нет.';

  const selectedDayFuture=isFutureBudgetTransaction(activeSelectedDate.toISOString(),budgetToday);
  const selectedDayNet = useMemo(() => {
    return monthlyMoneyTotals(selectedDayTransactions).net;
  }, [selectedDayTransactions]);

  // Category donut chart computation
  const warmComparisons=useMemo(()=>warmCategoryComparisons(memberFilteredTransactions,categories,currentMonth,new Date()),[memberFilteredTransactions,categories,currentMonth]);
  const categoryBreakdown = useMemo(() =>
    buildBudgetCategoryBreakdown(actualMonthTransactions, categories),
    [actualMonthTransactions, categories]
  );

  // Month navigation handlers
  const handlePrevMonth = useCallback(() => {
    onMonthChange(shiftCalendarMonth(currentMonth, -1));
  }, [currentMonth, onMonthChange]);

  const handleNextMonth = useCallback(() => {
    onMonthChange(shiftCalendarMonth(currentMonth, 1));
  }, [currentMonth, onMonthChange]);

  // Only clear the form and show success after the save is confirmed.
  const handleQuickAdd = useCallback(async () => {
    if (isQuickSaving || !onQuickAddTransaction) return;
    setQuickAddError('');
    const title = quickTitle.trim();
    const normalized=quickAmount.trim().replace(/\s/g, '').replace(',', '.');
    const amount=Number(normalized);
    if (!title || !normalized || !/^\d+(?:\.\d{1,2})?$/.test(normalized) ||
        !Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(Math.round(amount*100))) {
      setQuickAddError('Введите название и сумму больше нуля с точностью до копейки.');
      return;
    }
    // In family view, never silently assign the expense to the first member.
    const ownMember = members.find(member => member.userId && member.userId === user?.uid);
    const memberId = selectedMember !== 'all' ? selectedMember : (personalOnly?ownMember?.id:quickMemberId || ownMember?.id);
    if (!memberId || !members.some(member => member.id === memberId)) {
      setQuickAddError('Выберите участника бюджета для этой операции.');
      return;
    }
    setIsQuickSaving(true);
    try {
      const saved = await onQuickAddTransaction(title, amount, activeSelectedDate, memberId, quickCategoryId);
      if (!saved) {
        setQuickAddError('Не удалось записать операцию. Повторите попытку.');
        return;
      }
      setQuickTitle('');
      setQuickAmount('');
      setQuickAddedSuccess(true);
      setTimeout(() => setQuickAddedSuccess(false), 2000);
    } catch {
      setQuickAddError('Ошибка сохранения операции. Проверьте соединение.');
    } finally {
      setIsQuickSaving(false);
    }
  }, [quickTitle, quickAmount, quickCategoryId, onQuickAddTransaction, selectedMember, quickMemberId, members, user?.uid, activeSelectedDate, isQuickSaving, personalOnly]);

  // Calendar grid calculations
  const firstDayOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).getDay();
  // Monday = 0, Sunday = 6
  const paddingDays = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
  const daysArray = Array.from({ length: totalDaysInMonth }, (_, i) => i + 1);

  // Month label
  const monthTitle = formatBudgetMonthLabel(currentMonth).toUpperCase();

  // Day statistics map for the calendar
  const dayStatsMap = useMemo(() => {
    const financialDays=buildBudgetDayMoney(monthTransactions,currentMonth);
    const map:Record<number,{income:number;expense:number;net:number;count:number;hasMandatory:boolean}>={};
    for(let day=1;day<=totalDaysInMonth;day++){
      map[day]={
        ...financialDays[day],
        hasMandatory:mandatoryExpenses.some(bill=>paymentDueDay(localPaymentMonth(currentMonth),bill.day??(bill as any).dayOfMonth)===day&&!monthlyPaymentStates.find(state=>state.id===bill.id)?.noScheduledPayment&&!restrictedPaymentIds.has(bill.id))
      };
    }
    return map;
  }, [monthTransactions,currentMonth,totalDaysInMonth,mandatoryExpenses,monthlyPaymentStates,restrictedPaymentIds]);

  // Current month key and manual paid IDs
  const currentMonthKey = useMemo(() => {
    return `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`;
  }, [currentMonth]);

  const manuallyPaidIds = useMemo(() => {
    return settings.manualPaidExpenses?.[currentMonthKey] || [];
  }, [settings.manualPaidExpenses, currentMonthKey]);

  const futureManualBlocked=isFuturePaymentMonth(currentMonthKey,budgetToday);
  // Helper to check if a mandatory expense is paid
  const checkMandatoryPaid = (exp: MandatoryExpense): boolean =>
    !restrictedPaymentIds.has(exp.id)&&!monthlyPaymentStates.find(state=>state.id===exp.id)?.scheduleAmountUnknown&&(monthlyPaymentStates.find(state=>state.id===exp.id)?.isPaid ?? false);

  // Previous month trailing days
  const prevMonthDaysCount = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 0).getDate();
  const trailingPrevDays = useMemo(() => {
    const list: number[] = [];
    for (let i = paddingDays - 1; i >= 0; i--) {
      list.push(prevMonthDaysCount - i);
    }
    return list;
  }, [paddingDays, prevMonthDaysCount]);

  // Next month trailing days to complete 35 or 42 slots
  const trailingNextDays = useMemo(() => {
    const totalSlots = paddingDays + totalDaysInMonth;
    const target = totalSlots <= 35 ? 35 : 42;
    const count = Math.max(0, target - totalSlots);
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [paddingDays, totalDaysInMonth]);

  // Display mandatory expenses
  const displayMandatoryExpenses = [...mandatoryExpenses].sort((a,b)=>
    Number(checkMandatoryPaid(a))-Number(checkMandatoryPaid(b))||
    (a.day??(a as any).dayOfMonth??1)-(b.day??(b as any).dayOfMonth??1));

  // Top spending categories
  const displayTopCategories = useMemo(() => {
    const list = categoryBreakdown.slice(0, 6).map(cat => ({
      ...cat,
      share: overviewCategoryShare(cat.sum,monthExpense)
    }));
    return list;
  }, [categoryBreakdown, monthExpense]);

  const fullCategoryItems=useMemo(()=>categoryBreakdown.map(cat=>({id:cat.id,name:cat.label,amount:cat.sum,percent:overviewCategoryShare(cat.sum,monthExpense).percent,color:cat.color||'#4A7C59'})),[categoryBreakdown,monthExpense]);
  const openCategory=(id:string)=>onSelectCategory?.(id,selectedMember==='all'?undefined:selectedMember);
  const renderCategoryHeading=()=>(
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="font-headline text-base font-semibold text-[var(--terra-ink)]">Категории расходов</h3>
      <span className="text-sm font-semibold tabular-nums terra-budget-money">{settings.privacyMode?'•••':formatBudgetMoney(monthExpense)+' ₽'}</span>
    </div>
  );
  const renderCategoryActions=()=>(
    <div className="terra-budget-category-actions flex flex-wrap gap-2 pt-2 border-t border-[var(--terra-border)]">
      <button type="button" onClick={()=>openCategory('all')} disabled={!onSelectCategory}
        className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' terra-press'}>
        <PieChart size={14} aria-hidden="true"/><span>Аналитика трат</span>
      </button>
      <button type="button" onClick={()=>onOpenCategoriesModal?onOpenCategoriesModal():setIsCatModalOpen(true)}
        className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' terra-press'}>
        <Plus size={14} aria-hidden="true"/><span>Категории</span>
      </button>
    </div>
  );
  const renderBudgetCategories=()=>(
    <div className="space-y-1 min-w-0" data-testid="budget-category-rows">
      {displayTopCategories.length===0&&<TerraEmptyState compact message="За этот месяц ещё нет расходов по категориям."/>}
      {displayTopCategories.map((cat,index)=><button type="button" key={cat.id} data-budget-category-row={cat.id}
        disabled={!onSelectCategory} aria-label={'Аналитика категории: '+cat.label} onClick={()=>openCategory(cat.id)}
        className="min-h-[44px] w-full min-w-0 text-left space-y-1.5 px-1 py-2 rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] transition-colors motion-reduce:transition-none">
        <span className="terra-budget-category-line flex flex-wrap items-start gap-2 min-w-0 text-sm">
          <span className="flex items-start gap-1.5 flex-1 min-w-0">
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full shrink-0 mt-1.5" style={{backgroundColor: /^#[\\da-f]{3}([\\da-f]{3})?$/i.test(cat.color||'') ? `color-mix(in srgb, ${cat.color} 65%, var(--terra-ink))` : 'var(--terra-primary-text)'}}/>
            <span data-budget-category-name className="font-semibold text-[var(--terra-ink)] min-w-0 [overflow-wrap:anywhere]">{cat.label}</span>
          </span>
          <span data-budget-category-money className="terra-budget-category-value shrink-0 min-w-0 text-right tabular-nums">
            <span className="block font-semibold text-[var(--terra-ink)]">{settings.privacyMode?'•••':formatBudgetMoney(cat.sum)+' ₽'}</span>
          </span>
        </span>
        {!settings.privacyMode&&<CategoryShareRail percent={cat.share.percent} label={cat.share.label} tint={cat.color} warm warmIndex={index} warmComparison={warmComparisons[cat.id]}/>}
      </button>)}
    </div>
  );
  // Helper for mandatory payment icon
  const getMandatoryIcon = (title?: string) => {
    const t = (title || '').toLowerCase();
    if (t.includes('интернет') || t.includes('wifi') || t.includes('связь')) return <Wifi size={18} />;
    if (t.includes('ипотек') || t.includes('аренд') || t.includes('дом') || t.includes('квартир')) return <Home size={18} />;
    if (t.includes('кредит') || t.includes('карт')) return <CreditCard size={18} />;
    return <Building size={18} />;
  };

  // Mobile formatted labels
  const rawMobileMonth = formatBudgetMonthLabel(currentMonth);
  const mobileMonthName = rawMobileMonth.charAt(0).toUpperCase() + rawMobileMonth.slice(1);
  const rawDayDate = activeSelectedDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' });
  const selectedDayDateFormatted = rawDayDate.charAt(0).toUpperCase() + rawDayDate.slice(1);
  const isSelectedDayToday = isCurrentMonthView && selectedDay === today.getDate();

  const renderBudgetHistoryRows=()=>historyGroups.map(group=><div key={group.date} data-budget-history-group={group.date} className="terra-budget-history-group">
    {historyScope==='month'&&<h4 className="text-xs font-medium text-[var(--terra-muted)] py-1.5" data-budget-history-date>{new Date(group.date+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}</h4>}
    {group.transactions.map(tx=>{
      const member=members.find(m=>m.id===tx.memberId);
      const category=categories.find(c=>c.id===tx.category);
      const title=tx.note||tx.payee||category?.label||(tx.type==='income'?'Доход':'Расход');
      return <TerraTransactionRow key={tx.id} tx={tx} category={category} title={title}
        detail={(!personalOnly&&selectedMember==='all'?(member?.name||'Семья')+' · ':'')+(category?.label||'Неизвестная категория')}
        future={isFutureBudgetTransaction(tx.date,budgetToday)} privacy={Boolean(settings.privacyMode)} hideAccountScope={personalOnly} onEdit={onEditTransaction} variant="budget" solisPulse={solisLedger&&!settings.privacyMode&&!reducedMotion&&ledgerPulse.has(tx.id)} onSolisPulseEnd={finishLedgerPulse}/>;
    })}
  </div>);

  const renderMandatoryPayments=(layout:'mobile'|'desktop')=><section id={'budget-payments-'+layout} tabIndex={-1} data-testid={'budget-payments-'+layout} data-budget-block="budget_payments" className={SURFACE_CARD+' terra-layout-surface min-w-0 space-y-3'}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h3 className="font-headline text-base font-semibold text-[var(--terra-ink)]">{solisFinance==='payments'?'Ежемесячные обязательства':'Обязательные платежи'}</h3>
        {solisFinance!=='payments'&&<p className="text-xs text-[var(--terra-muted)]">{mobileMonthName}{personalOnly?'':' · Общие платежи семьи'}</p>}
      </div>
      {onAddMandatoryExpense&&<button type="button" onClick={onAddMandatoryExpense} aria-label="Добавить обязательный платёж" className="min-h-[44px] px-3 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">Добавить</button>}
    </header>
    {futureManualBlocked&&displayMandatoryExpenses.length>0&&<p className="text-xs text-[var(--terra-muted)]">{FUTURE_MANUAL_PAYMENT}</p>}
    <div className="divide-y divide-[var(--terra-border)]">
      {displayMandatoryExpenses.length===0&&<TerraEmptyState compact message="Обязательных платежей пока нет."/>}
      {displayMandatoryExpenses.map(exp=>{
        const title=exp.name||(exp as any).title||'Обязательный платёж';
        const day=paymentDueDay(localPaymentMonth(currentMonth),exp.day??(exp as any).dayOfMonth??1);
        const state=monthlyPaymentStates.find(item=>item.id===exp.id);
        const restrictedLink=restrictedPaymentIds.has(exp.id);
        const paid=!restrictedLink&&!state?.scheduleAmountUnknown&&(state?.isPaid??false);
        const noScheduledPayment=!restrictedLink&&Boolean(state?.noScheduledPayment);
        const debt=exp.expenseType==='debt'||Boolean(exp.linkedDebtId);
        const validStoredAmount=validMandatoryPaymentAmount(exp.amount);
        return <div key={exp.id} data-budget-payment-row={exp.id} className="terra-budget-payment-row grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-start gap-x-3 gap-y-1 py-2">
          <button type="button" disabled={!onEditMandatoryExpense} onClick={()=>onEditMandatoryExpense?.(exp)} aria-label={'Редактировать обязательный платёж: '+title} className="min-h-[44px] min-w-0 flex items-start gap-2 text-left rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
            <span className="shrink-0 w-8 h-8 rounded-lg bg-[var(--terra-soft)] text-[var(--terra-muted)] flex items-center justify-center" aria-hidden="true">{getMandatoryIcon(title)}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">{title}</span>
              <span className="block text-xs text-[var(--terra-muted)]">{restrictedLink?'Дата взноса не подтверждена':noScheduledPayment?'Взнос не предусмотрен':day===null?'Дата не указана':`До ${day}-го числа`}{debt?' · Кредит':''}{!restrictedLink&&!noScheduledPayment&&exp.remind?' · Напоминание':''}</span>
            </span>
          </button>
          <div className="min-w-0 text-right">
            {!restrictedLink&&!settings.privacyMode&&state?.amountMismatch&&!noScheduledPayment&&<span className="block text-xs text-[var(--terra-muted)]">По записи</span>}
            <span className="block text-sm font-semibold tabular-nums [overflow-wrap:anywhere]" data-payment-amount>{settings.privacyMode?'•••':noScheduledPayment?'—':!validStoredAmount?'Сумма не указана':solisFinance==='payments'?<NoOrphanMoney formatted={formatBudgetMoney(exp.amount)}/>:formatBudgetMoney(exp.amount)+' ₽'}</span>
            {!restrictedLink&&state&&!settings.privacyMode&&state.paidAmount>0&&<span data-payment-actual className="block text-xs text-[var(--terra-muted)]">Операциями: {formatBudgetMoney(state.paidAmount)} ₽</span>}
            {!restrictedLink&&!noScheduledPayment&&!paid&&state&&!state.scheduleAmountUnknown&&!state.amountMismatch&&state.paidAmount>0&&<span className="block text-xs text-[var(--terra-muted)]">{settings.privacyMode?'Частичная оплата':'Осталось '+formatBudgetMoney(state.amountNeeded)+' ₽'}</span>}
          </div>
          <span data-budget-payment-status className={'col-span-2 text-xs font-medium '+(paid?'text-[var(--terra-primary-text)]':'text-[var(--terra-muted)]')}>{settings.privacyMode?'Состояние скрыто':restrictedLink?'Связанный долг недоступен в личном режиме':noScheduledPayment?'Долг закрыт':state?.scheduleAmountUnknown?'Сумма требует проверки':state?.amountMismatch?'Требуется сверка суммы':state?.isManuallyPaid?'Отмечено вручную':paid?'Оплачено операцией':state&&state.paidAmount>0?'Частичная оплата':'Не оплачено'}</span>
          {!settings.privacyMode&&!restrictedLink&&!noScheduledPayment&&state?.scheduleAmountUnknown&&<p className="col-span-2 text-xs text-[var(--terra-offline-text)]">Корректная сумма не определена. Укажите её в редакторе платежа.</p>}
          {!settings.privacyMode&&!restrictedLink&&!noScheduledPayment&&state?.amountMismatch&&<p className="col-span-2 text-xs text-[var(--terra-offline-text)]">Суммы платежа и взноса не совпадают. Согласуйте их в разделе «Долги». {!settings.privacyMode&&<>{state.requiredAmount>0?<span data-payment-estimate>Оценка плана: {formatBudgetMoney(state.requiredAmount)} ₽. Оценка остатка: {formatBudgetMoney(state.amountNeeded)} ₽.</span>:<span data-payment-estimate>Корректная сумма не определена.</span>}</>}</p>}
          {!restrictedLink&&!noScheduledPayment&&state?.isManuallyPaid&&!state.amountMismatch&&<p className="col-span-2 text-xs text-[var(--terra-muted)]">Ручная отметка не является расходной операцией.</p>}
          {!restrictedLink&&!noScheduledPayment&&state?.matchingIssue&&<p className="col-span-2 text-xs text-[var(--terra-offline-text)]">Проверьте назначение или связь операции.</p>}
          {solisFinance==='payments'&&!settings.privacyMode&&state&&!restrictedLink&&!noScheduledPayment&&!state.amountMismatch&&!state.scheduleAmountUnknown&&state.requiredAmount>0&&<div className="solis-finance-rail col-span-2" role="progressbar" aria-label={'Оплата операциями: '+title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0,Math.min(100,state.paidAmount/state.requiredAmount*100))}><span data-solis-finance-progress style={{width:Math.max(0,Math.min(100,state.paidAmount/state.requiredAmount*100))+'%'}}/></div>}
          {!restrictedLink&&(!state?.amountMismatch||(futureManualBlocked&&state?.isManuallyPaid))&&((!futureManualBlocked&&!noScheduledPayment&&!paid&&!state?.scheduleAmountUnknown)||state?.isManuallyPaid)&&onToggleMandatoryPaid&&<button type="button" onClick={()=>void onToggleMandatoryPaid(exp.id)} aria-label={state?.isManuallyPaid?'Снять ручную отметку оплаты':'Отметить платёж оплаченным вручную'} className={TOOLBAR_ACTION+" "+TOOLBAR_ACTION_IDLE+" terra-press col-span-2 justify-self-end"}>{state?.isManuallyPaid?'Снять отметку':'Отметить вручную'}</button>}
        </div>;
      })}
    </div>
  </section>;

  const selectedMemberName=members.find(member=>member.id===selectedMember)?.name;
  const monthScopeLabel=selectedMember==='all'
    ? (personalOnly?'Личные операции':'Все участники')
    : (selectedMember==='solis-unavailable'?'Профиль недоступен':selectedMemberName||'Выбранный участник');
  const renderMemberFilter=()=>canSelectMember?<label className="terra-budget-member-filter terra-editorial-member"><span className={solisLedger?"sr-only":"text-xs text-[var(--terra-muted)]"}>Участник бюджета</span><select aria-label="Участник бюджета" value={selectedMember} onChange={event=>{setStrictLedgerMember(false);setSelectedMember(event.target.value);}} className="min-h-[44px] min-w-[44px] text-sm text-[var(--terra-ink)] bg-transparent focus-visible:outline focus-visible:outline-[var(--terra-focus)] motion-reduce:transition-none"><option value="all">Все участники</option>{selectedMember==='solis-unavailable'&&<option value="solis-unavailable" disabled>Профиль недоступен</option>}{members.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select></label>:null;

  const renderTodayMetrics=(embedded:boolean)=><>{isCurrentMonthView && (
        <div data-testid="budget-today-metrics" className={embedded?'terra-budget-today-compact flex min-w-0 flex-col gap-1 pt-1.5 border-t border-[var(--terra-border)]':SURFACE_CARD+' terra-layout-surface flex min-w-0 flex-col justify-start gap-2'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-graphite-muted dark:text-gray-400">
              {personalOnly?'Расходы':'Траты семьи'} сегодня ({currentDayNum} {currentMonth.toLocaleDateString('ru-RU', { month: 'short' })})
            </span>
            {(!embedded||(!settings.privacyMode&&guideKnown))&&<span className={`text-xs font-bold px-1.5 py-0.5 rounded-md ${
              (settings.privacyMode || !guideKnown) ? 'bg-[var(--terra-soft)] text-[var(--terra-muted)]' : todayReserve >= 0
                ? 'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]' 
                : 'bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)]'
            }`}>
              {settings.privacyMode ? 'Суммы скрыты' : !guideKnown ? 'Ориентир не рассчитан' : todayReserve >= 0 ? 'Вне резерва: в пределах' : 'Вне резерва: превышение'}
            </span>}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap justify-between items-baseline gap-2">
              <div className="text-2xl font-semibold font-headline text-[var(--terra-ink)] tabular-nums terra-budget-money">
                {settings.privacyMode ? '•••' : `${formatBudgetMoney(todaySpent)} ₽`}
              </div>
              {!settings.privacyMode&&guideKnown&&<div className={`text-xs font-bold ${todayReserve >= 0 ? 'text-[var(--terra-primary-text)]' : 'text-[var(--terra-danger-text)]'}`}>
                {!guideKnown || settings.privacyMode ? '' : todayReserve >= 0 ? `До ориентира: ${formatBudgetMoney(todayReserve)} ₽` : `Выше ориентира на ${formatBudgetMoney(Math.abs(todayReserve))} ₽`}
              </div>}
            </div>

            {!settings.privacyMode&&guideKnown&&<p data-testid="budget-today-guide-spent" className="text-xs text-[var(--terra-muted)]">Вне резерва: {formatBudgetMoney(guideSpent)} ₽{backedToday>0?<> · из резерва {formatBudgetMoney(backedToday)} ₽</>:null}</p>}
            {!settings.privacyMode&&guideKnown&&<p data-testid="budget-guide-basis" className="text-xs text-[var(--terra-muted)]" title="Ориентир не хранится как отдельный утренний снимок; изменение настроек резерва пересчитывает его.">Расчёт на начало дня по текущим настройкам.</p>}
            {!settings.privacyMode&&guideKnown&&safeDailyLimit>0&&<div className="w-full bg-[var(--terra-soft)] h-1.5 rounded-full overflow-hidden">
              <div 
                className={`h-full rounded-full terra-progress ${todayReserve >= 0 ? 'bg-[var(--terra-income-chart)]' : 'bg-[var(--terra-danger-solid)]'}`}
                style={{ width: `${!settings.privacyMode && safeDailyLimit > 0 ? Math.min(100, (guideSpent / safeDailyLimit) * 100) : 0}%` }}
              />
            </div>}
          </div>

          <div className="pt-1.5 border-t border-surface-border/70 dark:border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--terra-muted)]">
            <span>{personalOnly?'Вчера':'Вчера (семья)'}: {settings.privacyMode?'•••':formatBudgetMoney(yesterdaySpent)+' ₽'}</span>
          </div>
        </div>
        )}</>;
  const renderMonthTotals=(embedded:boolean)=>(<div data-testid="budget-month-totals" className={embedded?'flex min-w-0 flex-col gap-1 pt-1.5 border-t border-[var(--terra-border)]':SURFACE_CARD+' terra-layout-surface flex min-w-0 flex-col justify-start gap-2'}>
          <div className="terra-budget-month-heading flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-graphite-muted dark:text-gray-400">
              {isCurrentMonthView?'Итоги месяца':'Итоги выбранного месяца'}
            </span>
            <span data-testid="budget-month-scope" className="terra-budget-month-scope min-w-0 text-xs text-[var(--terra-muted)]">{monthScopeLabel}</span>
            <span className="ml-auto shrink-0 text-xs font-bold px-1.5 py-0.5 rounded-md bg-[var(--terra-soft)] dark:bg-white/5 text-graphite dark:text-white">
              {isCurrentMonthView?`${currentDayNum} из ${totalDaysInMonth} дней`:currentMonth>today?'Будущий период':'Архив'}
            </span>
          </div>
          <dl className="terra-month-totals divide-y divide-[var(--terra-border)]">
            <div><dt>Доходы</dt><dd className="text-[var(--terra-primary-text)]">{settings.privacyMode ? '•••' : <NoOrphanMoney formatted={formatBudgetMoney(monthIncome)}/>}</dd></div>
            <div><dt>Расходы</dt><dd className="text-[var(--terra-ink)]">{settings.privacyMode ? '•••' : <NoOrphanMoney formatted={formatBudgetMoney(monthExpense)}/>}</dd></div>
            <div><dt title="Доходы − расходы" aria-label="Результат месяца: доходы минус расходы">Результат месяца</dt><dd className={!settings.privacyMode&&monthBalance<0?'text-[var(--terra-danger-text)]':'text-[var(--terra-ink)]'}>{settings.privacyMode ? '•••' : <NoOrphanMoney formatted={(monthBalance>0?'+':'')+formatBudgetMoney(monthBalance)}/>}</dd></div>
          </dl>
          {futureMonthTransactions.length>0&&<p data-testid="budget-future-booked" className="text-xs text-[var(--terra-muted)]">Будущие записи не входят в факт{settings.privacyMode?'.':<>: доходы {formatBudgetMoney(futureMonthTotals.income)} ₽, расходы {formatBudgetMoney(futureMonthTotals.expense)} ₽{futureDeposits||futureWithdrawals?<> · в накопления {formatBudgetMoney(futureDeposits)} ₽, из накоплений {formatBudgetMoney(futureWithdrawals)} ₽</>:null}</>}</p>}

          <div className="pt-1.5 border-t border-surface-border/70 dark:border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-graphite-muted dark:text-gray-400">Расходы к доходам:</span>
            <span className="font-bold text-graphite dark:text-white">
              {settings.privacyMode ? "•••" : monthIncome > 0 ? `${Math.round((monthExpense / monthIncome) * 100)}%` : '—'}
            </span>
          </div>
        </div>);

  const budgetBlocksVisible=(id:BudgetWidgetId)=>budgetWidgetVisible(settings.widgets,id);
  const mobileBlockOrder=budgetWidgetOrder(settings.widgets,'mobile').filter(budgetBlocksVisible);
  const desktopBlockOrder=budgetWidgetOrder(settings.widgets,'desktop').filter(budgetBlocksVisible);
  const desktopMain=desktopBlockOrder.filter(id=>budgetWidgetColumn(settings.widgets,id)==='main');
  const desktopAside=desktopBlockOrder.filter(id=>budgetWidgetColumn(settings.widgets,id)==='aside');
  const emptyBudgetBlocks=<section className={SURFACE_CARD+' terra-layout-surface space-y-2'} data-testid="budget-hidden-blocks">
    <p className="text-sm text-[var(--terra-muted)]">Все дополнительные блоки скрыты.</p>
    <button type="button" onClick={onOpenSettings} className={FILTER_CHIP+' '+FILTER_CHIP_IDLE}>Настроить блоки</button>
  </section>;
  // Reorder keyed existing cards in DOM order; no CSS-only visual reordering or hidden financial mutations.
  const renderBudgetBlocks=(layout:BudgetWidgetLayout,content:React.ReactElement<{children:React.ReactNode}>)=>{
    const blocks=new Map<string,React.ReactElement>();
    React.Children.forEach(content.props.children,child=>{
      if(React.isValidElement<{'data-budget-block'?:string}>(child)){
        const id=child.props['data-budget-block'];if(id)blocks.set(id,child);
      }
    });
    const render=(ids:readonly BudgetWidgetId[])=>ids.map(id=><React.Fragment key={id}>{blocks.get(id)}</React.Fragment>);
    if(layout==='mobile')return mobileBlockOrder.length?render(mobileBlockOrder):emptyBudgetBlocks;
    return desktopBlockOrder.length?<>{desktopMain.length>0&&<div className="terra-layout-stack min-w-0" data-terra-stack="main">{render(desktopMain)}</div>}{desktopAside.length>0&&<div className="terra-layout-stack min-w-0" data-terra-stack="aside">{render(desktopAside)}</div>}</>:emptyBudgetBlocks;
  };

  // Dedicated Operations ledger reuses the same month/member/filters/groups
  // and mutation callbacks. The original dashboard remains available under
  // Finance and retains its saved widget order; this is not a second ledger.
  if(solisFinance==='payments'){
    const {planned,actualPaid:fact,coveredByOperations,coveredByManual,outstanding,outsidePlan,mismatchCount:mismatches,unknownEstimateCount}=mandatoryPaymentTotals(monthlyPaymentStates);
    const privacy=Boolean(settings.privacyMode);
    const amount=(value:number)=>financeMoney(value,privacy);
    const incomplete=unknownEstimateCount>0,hasKnownPlan=planned>0;
    const confidentialDetail=reserveRestricted?'Связанные обязательства недоступны в личном режиме':privacy?'Суммы скрыты':undefined;
    return <SolisFinancePage view="payments"><SolisFinanceHeading title="Обязательные платежи" description={mobileMonthName+' · '+(personalOnly?'Личные обязательства':'Общие обязательства семьи')}/>
      <div className="solis-finance-kpis">
        <SolisFinanceMetric label={!confidentialDetail&&incomplete?'План · неполная оценка':!confidentialDetail&&mismatches>0?'План обязательств · оценка':'План обязательств'} id="solis-payments-planned" value={reserveRestricted?'Недоступно':!privacy&&incomplete&&!hasKnownPlan?'Не рассчитано':amount(planned)} detail={confidentialDetail??(unknownEstimateCount>0?'Есть платежи без корректной суммы':mismatches>0?'До сверки — по большей корректной сумме':undefined)}/>
        <SolisFinanceMetric label="Фактически оплачено" id="solis-payments-paid" value={reserveRestricted?'Недоступно':amount(fact)} detail={confidentialDetail??('В счёт плана: '+amount(coveredByOperations)+(outsidePlan>0?' · не зачтено: '+amount(outsidePlan):''))} tone="positive"/>
        <SolisFinanceMetric label={!confidentialDetail&&incomplete?'Осталось · неполная оценка':!confidentialDetail&&mismatches>0?'Осталось · оценка':'Осталось по обязательствам'} id="solis-payments-outstanding" value={reserveRestricted?'Недоступно':!privacy&&incomplete&&!hasKnownPlan?'Не рассчитано':amount(outstanding)} detail={confidentialDetail??(settings.enableSmartReserve===false?'Умный резерв отключён':reserveUnreliable||incomplete&&!hasKnownPlan?'Резерв требует проверки':(mismatches>0||incomplete?'Оценка резерва: ':'В резерве: ')+amount(mandatoryReserve))} tone="primary"/>
      </div>
      {!confidentialDetail&&coveredByManual>0&&<p data-testid="solis-payments-manual-coverage" className="text-sm text-[var(--terra-muted)]">Закрыто ручными отметками: {amount(coveredByManual)}. Это не расходные операции.</p>}
      {!confidentialDetail&&(mismatches>0||incomplete)&&<p className="text-sm text-[var(--terra-offline-text)]">{mismatches>0?`Требуют сверки: ${mismatches}. Оценка по большей корректной сумме за вычетом операций. `:''}{incomplete?`Платежи без корректной суммы (${unknownEstimateCount}) не учтены; итог неполный.`:''}</p>}
      {renderMandatoryPayments(solisCompact?'mobile':'desktop')}
    </SolisFinancePage>;
  }
  if(solisFinance==='savings'&&onOpenSavingsAccounts&&onOpenSavingsPlan&&onOpenSavingsTransfer&&onEditSavingsGoal){
    const ownMemberId=members.find(member=>Boolean(user?.uid)&&member.userId===user?.uid)?.id;
    return <SolisSavingsWorkspace settings={settings} transactions={transactions} members={members} goals={goals} month={currentMonth} personalOnly={personalOnly} ownMemberId={ownMemberId}
      canMutate={Boolean(familyId&&user&&!isOfflineMode&&navigator.onLine&&ownMemberId&&settingsReady&&financialDataStatus==='ready')}
      monthlySalary={monthlySalary} savingsReserve={savingsReserve} manualReserve={manualReserve} onOpenAccounts={onOpenSavingsAccounts} onOpenPlan={onOpenSavingsPlan} onTransfer={onOpenSavingsTransfer} onEditGoal={onEditSavingsGoal}
      onSaveRate={async rate=>{await updateSettings(personalOnly?{personalSavingsRate:rate}:{savingsRate:rate});return true;}}
      onSaveManual={async amount=>{await updateSettings(personalOnly?{personalManualReservedAmount:amount}:{manualReservedAmount:amount});return true;}}/>;
  }

  if(solisLimits)return <div data-solis-operations-view="limits" data-testid="solis-limits-workspace" className="solis-operations-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"><div className="solis-operations-page">
    <header className="solis-operations-heading"><div><h1 tabIndex={-1} data-ledger-limits-heading>Лимиты бюджета</h1><p>{mobileMonthName} · {personalOnly?'Личный бюджет':'Общие семейные лимиты'}</p></div><button type="button" className="solis-action-quiet" onClick={onCloseSolisLimits}>Категории и правила</button></header>
    <BudgetPlanningPanel limitsOnly settings={settings} categories={categories} transactions={transactions} monthTransactions={actualFamilyMonthTransactions} currentMonth={currentMonth} isCurrentMonth={isCurrentMonthView} totalBalance={ledger} actualCashKnown={personalOpeningKnown&&!reserveUnreliable} reservedAmount={reservedAmount} daysToSalary={remainingDays}/>
    </div></div>;
  if(solisLedger)return <div data-warm-budget="true" data-solis-operations-view="txs" data-terra-editorial="budget" data-editorial-private={Boolean(settings.privacyMode)}
     data-testid="budget-scroll-container" data-terra-layout={solisCompact?'mobile':'desktop'} className="solis-operations-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
    <div className="solis-operations-page">
      <header className="solis-operations-heading solis-ledger-heading"><div><h1>Операции и учёт</h1><p>Доходы, расходы и переводы</p></div>
        {onOpenFeed&&<button type="button" aria-label="Расширенная лента" title="Расширенная лента" className="solis-action-quiet solis-feed-link" onClick={()=>onOpenFeed({memberId:selectedMember,type:historyType,categoryId:historyCategory,query:historySearch,selectedDate:historyScope==='day'?activeSelectedDate:null})}><span className="solis-feed-full">Расширенная лента</span><span className="solis-feed-short" aria-hidden="true">Действия</span></button>}</header>
      <section className="solis-surface solis-ledger-filter-card">
        <BudgetHistoryControls solis onAdd={historyScope==='day'?(onOpenAddModalForDate?()=>onOpenAddModalForDate(activeSelectedDate):undefined):onOpenAddModal} context={renderMemberFilter()} historyScope={historyScope} setHistoryScope={setHistoryScope}
          historyType={historyType} setHistoryType={setHistoryType} historySearch={historySearch} setHistorySearch={setHistorySearch}
          historyCategory={historyCategory} setHistoryCategory={setHistoryCategory} categoryOptions={historyCategoryOptions} personalOnly={!canSelectMember}
          selectedDay={selectedDay} dateControl={historyDateControl} selectedDateLabel={activeSelectedDate.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})} count={visibleHistory.length} total={historyScope==='day'?selectedDayTransactions.length:monthTransactions.length}/>
      </section>
      <section id={solisCompact?'budget-history-mobile':'budget-history-desktop'} aria-label="История операций бюджета" data-testid={solisCompact?'budget-history-mobile':'budget-history-desktop'} data-budget-block="budget_history" className="solis-surface solis-ledger-list">
        <div className="terra-budget-history-list min-w-0">
          {visibleHistory.length===0&&<TerraEmptyState compact message={historyEmptyText}/>}
          {renderBudgetHistoryRows()}
        </div>
        <footer className="solis-ledger-footer"><p role="status">Показано {historyWindow.length} из {visibleHistory.length}</p>
          {historyMore&&<button type="button" onClick={()=>setHistoryLimit(limit=>limit+BUDGET_HISTORY_PAGE_SIZE)} className="solis-action-quiet">Показать ещё</button>}</footer>
      </section>
    </div>
  </div>;
  return (
    <div data-warm-budget="true" data-solis-legacy-budget="true" data-terra-editorial="budget" data-budget-revision="b1" data-editorial-private={Boolean(settings.privacyMode)} className="flex flex-col min-h-0 min-w-0 w-full h-full flex-1 overflow-hidden">
      {/* ========================================================= */}
      {/* MOBILE VIEW (Strictly matching user HTML mockup on < md)  */}
      {/* ========================================================= */}
      <div data-testid="budget-scroll-container" data-terra-layout="mobile" className="terra-layout-context md:hidden flex flex-col min-w-0 min-h-0 w-full flex-1 overflow-y-auto overscroll-y-contain no-scrollbar bg-[var(--terra-canvas)] dark:bg-[var(--terra-canvas)] text-[var(--terra-ink)] dark:text-gray-100 selection:bg-primary/20">
        {/* Unified Mobile Header */}
        <TerraMobileHeader
          title="Бюджет"
          onImport={onImportClick}
          importTitle="Импорт выписки"
          rightExtra={user&&!isOfflineMode&&onImportClick?<TerraIconButton label="Синхронизация Альфа-Банка" onClick={()=>setAlfaSyncOpen(true)}><RefreshCw size={18} aria-hidden="true"/></TerraIconButton>:undefined}
          onOpenSettings={onOpenSettings}
          onOpenNotifications={onOpenNotifications}
        />
        {/* Mobile Page Content */}
        <div data-terra-grid="mobile" className="terra-layout-grid terra-layout-inset w-full pb-4 pt-2 max-w-3xl mx-auto">
          {/* KPI & Family Overview Card */}
          <section data-testid="budget-metrics-mobile" className={`${SURFACE_CARD} terra-layout-surface terra-budget-summary-compact flex flex-col gap-1`}>
            <div className="terra-editorial-budget-heading"><span className="text-sm font-semibold">Финансовая сводка</span>{!externalChrome&&<TerraMobileMonthPicker label={mobileMonthName} testId="budget-month-selector" controlsId="budget-month-controls"
 open={isMonthPickerOpen} setOpen={setIsMonthPickerOpen} onPrevious={handlePrevMonth} onNext={handleNextMonth} onCurrent={()=>onMonthChange(new Date())}/>}

        </div>
            {renderMemberFilter()}
            {/* Top Row: Daily Safe Limit & Pace Badge */}
            {isCurrentMonthView&&<div className="flex flex-wrap items-start justify-between gap-2">
              <div className="terra-budget-daily-compact flex flex-col min-w-0 w-full">
                <span className="text-xs font-semibold text-[var(--terra-muted)] dark:text-gray-400 terra-budget-daily-label">{isCurrentMonthView ? (personalOnly?'Утренний ориентир':'Семейный утренний ориентир') : 'История бюджета'}</span>
                <div className="terra-budget-daily-value flex flex-wrap items-baseline gap-1.5">
                  <span data-testid="family-daily-limit-mobile" className="text-xl font-headline font-semibold text-[var(--terra-ink)] dark:text-white tabular-nums terra-budget-money min-w-0">
                    {settings.privacyMode ? '•••' : !guideKnown?'—': <NoOrphanMoney formatted={formatBudgetMoney(safeDailyLimit)}/>}
                  </span>
                  
                </div>
                {!settings.privacyMode&&isCurrentMonthView&&personalOpeningKnown&&!reserveUnreliable&&<span className="terra-budget-daily-available text-xs text-[var(--terra-muted)]">
                  {personalOnly?'Доступно сейчас после резерва':'Семье доступно сейчас после резерва'} ({remainingDays} дн.): <strong className="text-[var(--terra-ink)] font-semibold">{settings.privacyMode ? '•••' : <NoOrphanMoney formatted={formatBudgetMoney(availableBalance)}/>}</strong>
                </span>}
              </div>
              {!settings.privacyMode&&!guideKnown && (
                <span className="text-xs text-[var(--terra-muted)] dark:text-gray-400">
                  {reserveRestricted?'Расчёт недоступен в личном режиме':reserveUnreliable?'Проверьте суммы обязательных платежей':!catalogReady?'Ожидаем категории':'Укажите остаток'}
                </span>
              )}
            </div>}

            {renderTodayMetrics(true)}
            {renderMonthTotals(true)}

          </section>

          {renderBudgetBlocks('mobile',<>
          {/* Shared history controls retain day/member context */}
          <section id="budget-history-mobile" tabIndex={-1} aria-label="История операций бюджета" data-testid="budget-history-mobile" data-budget-block="budget_history" className={SURFACE_CARD+' terra-layout-surface space-y-2'}>
            <BudgetHistoryControls historyScope={historyScope} setHistoryScope={setHistoryScope}
              historyType={historyType} setHistoryType={setHistoryType} historySearch={historySearch} setHistorySearch={setHistorySearch}
              historyCategory={historyCategory} setHistoryCategory={setHistoryCategory} categoryOptions={historyCategoryOptions} personalOnly={!canSelectMember}
              selectedDay={selectedDay} dateControl={historyDateControl} selectedDateLabel={activeSelectedDate.toLocaleDateString("ru-RU",{day:"numeric",month:"short"})} count={visibleHistory.length} total={historyScope==='day'?selectedDayTransactions.length:monthTransactions.length}/>
            {/* Transactions List */}
            <div className="terra-budget-history-list min-w-0">
              {visibleHistory.length===0&&<TerraEmptyState compact message={historyEmptyText}/>}
              {renderBudgetHistoryRows()}
            </div>
            {historyMore&&<div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--terra-border)]">
              <p role="status" className="text-xs tabular-nums text-[var(--terra-muted)]">Показано {historyWindow.length} из {visibleHistory.length}</p>
              <button type="button" onClick={()=>setHistoryLimit(limit=>limit+BUDGET_HISTORY_PAGE_SIZE)} className="min-h-[44px] px-3 rounded-lg text-sm font-semibold text-[var(--terra-primary-text)] hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">Показать ещё {Math.min(BUDGET_HISTORY_PAGE_SIZE,visibleHistory.length-historyWindow.length)}</button>
            </div>}
          </section>


          {/* Financial Calendar Section */}
          <section id="budget-calendar-mobile" tabIndex={-1} data-testid="budget-calendar-mobile" data-budget-block="budget_calendar" className={`${SURFACE_CARD} terra-layout-surface flex flex-col min-w-0 gap-2.5`}>
            {/* Header with full-width controls */}
            <div className="w-full flex items-center justify-between gap-1">
              <TerraPeriodStepButton direction={-1} label="Предыдущий месяц в календаре" onClick={handlePrevMonth}/>

              <span className="text-sm font-headline font-bold text-[var(--terra-ink)] dark:text-white px-2 capitalize">
                {mobileMonthName}
              </span>

              <TerraPeriodStepButton direction={1} label="Следующий месяц в календаре" onClick={handleNextMonth}/>
            </div>

            <p className="terra-budget-calendar-scroll-hint text-xs text-[var(--terra-muted)]">Прокрутите календарь по горизонтали</p>
            <div className="terra-budget-mobile-grid min-w-0 overflow-x-auto overscroll-x-contain focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" role="region" aria-label="Сетка календаря расходов" tabIndex={0} data-testid="budget-calendar-grid-scroll">
              <div className="terra-budget-calendar-grid w-full min-w-[332px]">
            {/* Weekday Labels */}
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-[var(--terra-muted)] dark:text-gray-400 uppercase tracking-wider py-1">
              <span>Пн</span>
              <span>Вт</span>
              <span>Ср</span>
              <span>Чт</span>
              <span>Пт</span>
              <span className="text-[var(--terra-ink)]">Сб</span>
              <span className="text-[var(--terra-ink)]">Вс</span>
            </div>

            {/* Calendar Grid */}
            
              <div className="grid grid-cols-7 gap-1">
                {/* Previous month trailing days */}
                {trailingPrevDays.map(prevDay => (
                  <div key={`prev-${prevDay}`} className="h-12 p-1 flex flex-col justify-between select-none">
                    <span className="text-[10px] font-semibold text-[var(--terra-muted)]">{prevDay}</span>
                    <span className="text-[9px] text-center text-[var(--terra-muted)] truncate">—</span>
                  </div>
                ))}

                {/* Days of current month */}
                {daysArray.map(dayNum => {
                  const stat = dayStatsMap[dayNum] || { income: 0, expense: 0, net: 0, count: 0, hasMandatory: false };
                  const isToday = isCurrentMonthView && dayNum === today.getDate();
                  const isSelected = dayNum === selectedDay;
                  const dayDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), dayNum);
                  const futureBooked=stat.count>0&&isFutureBudgetTransaction(dayDate.toISOString(),budgetToday);
                  const isWeekend = dayDate.getDay() === 0 || dayDate.getDay() === 6;
                  const badgeText = formatBudgetCalendarNetBadge(stat.net, stat.count);

                  return (
                    <button type="button" data-budget-date-button
                      key={`day-${dayNum}`} data-budget-date-count={stat.count}
                      onClick={event=>selectCalendarDay(dayNum,event.currentTarget)}
                      aria-pressed={isSelected}
                      aria-label={`Выбрать ${dayNum} ${mobileMonthName}${futureBooked?' · Будущие записи, не входят в факт':''}`} aria-current={isToday?"date":undefined}
                      title={settings.privacyMode ? (futureBooked?'Будущие записи не входят в факт':undefined) : `${futureBooked?'Будущие записи, не входят в факт · Внесённые доходы':'Доходы'}: ${formatBudgetMoney(stat.income)} ₽, ${futureBooked?'внесённые расходы':'расходы'}: ${formatBudgetMoney(stat.expense)} ₽, ${futureBooked?'внесённый итог':'итог'}: ${formatBudgetMoney(stat.net)} ₽`}
                      className={`terra-budget-calendar-cell min-h-[48px] rounded-lg p-1 flex flex-col justify-between relative cursor-pointer transition-colors motion-reduce:transition-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] ${
                        isSelected ? 'ring-2 ring-inset ring-[var(--terra-focus)]' : ''
                      } ${isToday?'bg-[var(--terra-primary-soft)]':'bg-transparent'}`}
                    >
                      <span className="flex items-center justify-between">
                        <span className={`text-xs ${
                          isToday ? 'font-bold text-[var(--terra-primary-text)]' : isWeekend ? 'font-semibold text-[var(--terra-offline-text)]' : 'font-bold text-[var(--terra-ink)] dark:text-white'
                        }`}>
                          {dayNum}
                        </span>
                        {stat.hasMandatory && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--terra-offline-text)] shrink-0" title="Срок обязательного платежа" />
                        )}
                      </span>

                      {futureBooked&&<span data-budget-calendar-future className="block text-[8px] leading-none text-center font-medium text-[var(--terra-muted)]">Буд.</span>}
                      <span data-budget-calendar-amount className={`terra-budget-calendar-amount rounded text-center leading-tight ${
                        futureBooked&&settings.privacyMode ? 'text-[var(--terra-muted)] dark:text-gray-400' : stat.net < 0
                          ? 'text-[var(--terra-danger-text)] bg-[var(--terra-danger-soft)]'
                          : stat.net > 0
                          ? 'text-[var(--terra-primary-text)] bg-[var(--terra-primary-soft)]'
                          : 'text-[var(--terra-muted)] dark:text-gray-400'
                      }`}>
                        {settings.privacyMode ? '•••' : badgeText}
                      </span>
                    </button>
                  );
                })}

                {/* Trailing next days */}
                {trailingNextDays.map(nextDay => (
                  <div key={`next-${nextDay}`} className="h-12 p-1 flex flex-col justify-between select-none">
                    <span className="text-[10px] font-semibold text-[var(--terra-muted)]">{nextDay}</span>
                    <span className="text-[8px] text-center text-[var(--terra-muted)] truncate">—</span>
                  </div>
                ))}
              </div>
            

              </div>
            </div>
            <p className="text-xs text-[var(--terra-muted)]">Итог дня, ₽: доходы − расходы. Буд. — будущие записи, не входят в факт.</p>
            {/* Calendar Legend */}
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-1.5 text-xs text-[var(--terra-muted)] dark:text-gray-400">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--terra-primary-text)]"></span>
                <span>Итог +</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--terra-danger-text)]"></span>
                <span>Итог −</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--terra-offline-text)]"></span>
                <span>Срок платежа</span>
              </div>
            </div>
          </section>

          {/* Selected Day Details & Transactions */}
          <section data-budget-block="budget_day" className={`${SURFACE_CARD} terra-layout-surface flex flex-col gap-3`}>
            {/* Selected Day Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-headline font-bold text-[var(--terra-ink)] dark:text-white">
                    {selectedDayDateFormatted}
                  </span>
                  {isSelectedDayToday && (
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-[#4A7C59]/10 text-[var(--terra-primary)] dark:bg-green-950/40 dark:text-green-400 px-2 py-0.5 rounded-full">
                      Сегодня
                    </span>
                  )}
                </div>
                <span className="text-xs text-[var(--terra-muted)] dark:text-gray-400 mt-0.5">
                  {(!selectedDayFuture||selectedDayTransactions.length>0)&&<>{selectedDayFuture?'Внесённый итог дня:':'Результат дня:'} <strong className="text-[var(--terra-ink)] dark:text-white font-semibold">{settings.privacyMode ? '•••' : `${selectedDayNet > 0 ? '+' : ''}${formatBudgetMoney(selectedDayNet)} ₽`}</strong> • </>}{personalOnly?'Личные операции':selectedMember === 'all' ? 'Все участники' : 'Выбранный участник'}
                </span>
                {selectedDayFuture&&<span data-budget-selected-future className="text-xs text-[var(--terra-muted)]">{selectedDayTransactions.length?'Будущие записи не входят в факт.':'Будущий день · записей нет.'}</span>}
              </div>
              <button 
                type="button"
                onClick={() => setIsDayModalOpen(true)}
                aria-label="Операции за выбранный день"
                className="min-h-[44px] text-xs font-semibold text-[var(--terra-primary)] dark:text-green-400 flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                <span>Операции за день</span>
                <ChevronRight size={16} />
              </button>
            </div>

          </section>

          {/* Scheduled Monthly Mandatory Payments */}
          {renderMandatoryPayments('mobile')}

          {/* Top Spending Categories Section */}
          <section data-budget-block="budget_categories" className={`${SURFACE_CARD} terra-layout-surface flex flex-col min-w-0 gap-3`}>
            {renderCategoryHeading()}

            {renderBudgetCategories()}

            {categoryBreakdown.length>6&&<div className="flex flex-wrap justify-between items-center gap-1 border-t border-[var(--terra-border)] pt-1">
              <span className="text-xs text-[var(--terra-muted)]">Показано 6 из {categoryBreakdown.length}</span>
              <button type="button" onClick={()=>setAllCategoriesOpen(true)} className="min-h-[44px] px-2 text-sm font-semibold text-[var(--terra-primary-text)] rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" aria-label="Все категории расходов">Все категории <ChevronRight size={14} className="inline" aria-hidden="true"/></button>
            </div>}
            {renderCategoryActions()}
          </section>
          <div id="budget-limits-mobile" tabIndex={-1} data-budget-block="budget_limits"><BudgetPlanningPanel settings={settings} categories={categories}
            transactions={transactions} monthTransactions={actualFamilyMonthTransactions} showScopeTotals={canSelectMember&&selectedMember!=='all'}
            currentMonth={currentMonth} isCurrentMonth={isCurrentMonthView}
            totalBalance={ledger} actualCashKnown={personalOpeningKnown&&!reserveUnreliable} reservedAmount={reservedAmount} daysToSalary={remainingDays}/></div>
          </>)}
        </div>
      </div>

      {/* ========================================================= */}
      {/* DESKTOP VIEW (Visible on md and up)                       */}
      {/* ========================================================= */}
      <div data-terra-layout="desktop" className="terra-layout-context terra-layout-inset terra-budget-layout hidden md:flex flex-col min-w-0 min-h-0 flex-1 overflow-y-auto no-scrollbar w-full max-w-[1600px] mx-auto text-[var(--terra-ink)]">
        {/* 1. TOP HEADER: Title, Month, Family Filters, Actions */}
        <header data-testid="budget-desktop-toolbar" className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-surface-border/70 dark:border-white/10">
        <div className="flex flex-wrap items-center gap-3 md:gap-4 min-w-0 flex-1">
          <h1 className={PAGE_HEADING}>
            Бюджет
          </h1>

          {/* Month Selector */}
          {!externalChrome&&<><div className="flex items-center bg-white dark:bg-[var(--terra-surface)] border border-surface-border dark:border-white/10 rounded-xl px-2.5 py-1.5 gap-2">
            <TerraPeriodStepButton direction={-1} label="Предыдущий месяц" onClick={handlePrevMonth}/>
            <div className="flex items-center text-xs font-bold text-graphite dark:text-white font-headline px-1 select-none">
              <span>{mobileMonthName}</span>
            </div>
            <TerraPeriodStepButton direction={1} label="Следующий месяц" onClick={handleNextMonth}/>
          </div>

          {!isCurrentMonthView&&<button type="button" onClick={()=>onMonthChange(new Date())} className={FILTER_CHIP+' '+FILTER_CHIP_IDLE}>Текущий месяц</button>}</>}

          </div>

                {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
          <button 
            onClick={()=>openCategory('all')}
            className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' terra-press'}
            type="button"
            title="Открыть список всех операций за выбранный месяц"
          >
            <List size={15} className="text-[var(--terra-primary)]" />
            <span className="whitespace-nowrap">Все операции ({monthTransactions.length})</span>
          </button>

          {user&&!isOfflineMode&&onImportClick&&<button type="button" onClick={()=>setAlfaSyncOpen(true)} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' terra-press'} aria-label="Синхронизация Альфа-Банка"><RefreshCw size={16} aria-hidden="true"/><span>Синхронизация</span></button>}
          {onImportClick && (
            <button 
              onClick={onImportClick}
              className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' terra-press'}
              type="button"
            >
              <Upload size={15} className="text-graphite-muted dark:text-gray-400" />
              <span>Импорт</span>
            </button>
          )}


        </div>
      </header>
      {renderMemberFilter()}

      {/* 2. TOP KPI CARDS: «Темп расходов и дневной лимит» */}
      <section data-testid="budget-metrics-desktop" className="terra-layout-grid terra-budget-metrics" data-terra-grid="summary" data-current-period={isCurrentMonthView}>
        {/* Card 1: Дневной безопасный лимит */}
        {isCurrentMonthView&&<div data-budget-daily-zone className="terra-budget-daily-zone min-w-0"><div className={`${SURFACE_CARD} terra-layout-surface flex min-w-0 flex-col justify-start gap-1.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center">
              <span className="text-sm font-semibold text-[var(--terra-muted)]">
                {personalOnly?'Утренний ориентир':'Семейный утренний ориентир'}
              </span>
            </div>
            <span className="text-xs font-bold px-1.5 py-0.5 rounded-md bg-primary-light text-primary dark:bg-green-950/40 dark:text-green-400 border border-primary-border/60">
              {isCurrentMonthView ? `${remainingDays} дн. до зарплаты` : 'Архив'}
            </span>
          </div>

          <div className="py-1">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span data-testid="family-daily-limit-desktop" className="text-2xl lg:text-3xl font-semibold font-headline text-[var(--terra-ink)] tracking-tight tabular-nums terra-budget-money min-w-0">
                {settings.privacyMode ? '•••' : !guideKnown?'—': <NoOrphanMoney formatted={formatBudgetMoney(safeDailyLimit)}/>}
              </span>
              <span className="text-xs font-semibold text-graphite-muted dark:text-gray-400">/ день</span>
            </div>
            {!settings.privacyMode&&isCurrentMonthView&&personalOpeningKnown&&!reserveUnreliable&&<p className="text-xs text-[var(--terra-muted)] mt-0.5">
              Доступно сейчас после резерва: {settings.privacyMode ? '•••' : <NoOrphanMoney formatted={formatBudgetMoney(availableBalance)}/>}
            </p>}
          </div>

          {!settings.privacyMode&&(!guideKnown || safeDailyLimit <= 0) && (
            <p className="text-xs text-graphite-muted dark:text-gray-400">
              {!isCurrentMonthView ? 'Лимит не рассчитывается' : !guideKnown ? (reserveRestricted?'Расчёт недоступен в личном режиме':reserveUnreliable?'Проверьте суммы обязательных платежей':!catalogReady?'Ожидаем категории':'Укажите начальный остаток') : 'Утренний ориентир равен нулю'}
            </p>
          )}
        </div>
        {renderTodayMetrics(false)}</div>}
        {renderMonthTotals(false)}
      </section>

      {/* 3. MAIN WORKSPACE: 7-col Interactive Calendar + 5-col Analytics Sidebar */}
      <div className="terra-layout-grid terra-budget-columns" data-terra-grid="workspace" data-single-column={!desktopMain.length||!desktopAside.length}>
        {renderBudgetBlocks('desktop',<>
          {/* 3. Family Operations Feed: explicit day/month scope, never a silent fallback. */}
          <section className={`${SURFACE_CARD} terra-layout-surface min-w-0 flex flex-col gap-2`}
            aria-label="История операций бюджета" data-testid="budget-history-desktop" data-budget-block="budget_history">
            <BudgetHistoryControls historyScope={historyScope} setHistoryScope={setHistoryScope}
              historyType={historyType} setHistoryType={setHistoryType} historySearch={historySearch} setHistorySearch={setHistorySearch}
              historyCategory={historyCategory} setHistoryCategory={setHistoryCategory} categoryOptions={historyCategoryOptions} personalOnly={!canSelectMember}
              selectedDay={selectedDay} dateControl={historyDateControl} selectedDateLabel={activeSelectedDate.toLocaleDateString("ru-RU",{day:"numeric",month:"short"})} count={visibleHistory.length} total={historyScope==='day'?selectedDayTransactions.length:monthTransactions.length}/>
            <div className="terra-budget-history-list min-w-0 max-h-[420px] overflow-y-auto overscroll-contain">
              {visibleHistory.length===0&&<TerraEmptyState compact message={historyEmptyText}/>}
              {renderBudgetHistoryRows()}
            </div>
            {historyMore&&<div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--terra-border)]">
              <p role="status" className="text-xs tabular-nums text-[var(--terra-muted)]">Показано {historyWindow.length} из {visibleHistory.length}</p>
              <button type="button" onClick={()=>setHistoryLimit(limit=>limit+BUDGET_HISTORY_PAGE_SIZE)} className="min-h-[44px] px-3 rounded-lg text-sm font-semibold text-[var(--terra-primary-text)] hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">Показать ещё {Math.min(BUDGET_HISTORY_PAGE_SIZE,visibleHistory.length-historyWindow.length)}</button>
            </div>}
          </section>
          {/* Full Interactive Calendar Card */}
          <div data-testid="budget-calendar-desktop" data-budget-block="budget_calendar" className={`${SURFACE_CARD} terra-layout-surface min-w-0`}>
            {/* Calendar Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-surface-border/70 dark:border-white/10">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-primary-light text-primary dark:bg-green-950/40 dark:text-green-400 flex items-center justify-center font-bold">
                  <PieChart size={16} />
                </div>
                <div>
                  <h3 className="text-base font-semibold font-headline text-graphite dark:text-white">
                    Календарь расходов
                  </h3>
                  <p className="text-[11px] text-graphite-muted dark:text-gray-400">
                    {monthTitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-graphite-muted dark:text-gray-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[var(--terra-income-chart)]" /> Доход
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[var(--terra-expense-chart)]" /> Траты
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[var(--terra-offline-text)]" /> Срок платежа
                </span>
              </div>
            </div>

            <p className="text-xs text-[var(--terra-muted)] mb-1">Итог дня, ₽: доходы − расходы. Буд. — будущие записи, не входят в факт.</p>
            <p className="terra-budget-calendar-scroll-hint text-xs text-[var(--terra-muted)]">Прокрутите календарь по горизонтали</p>
            <div className="min-w-0 overflow-x-auto overscroll-x-contain focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" role="region" aria-label="Сетка календаря расходов" tabIndex={0} data-testid="budget-calendar-grid-scroll-desktop">
              <div className="terra-budget-calendar-grid min-w-[346px]">
            {/* Calendar Weekday Headers (Пн - Вс) */}
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-graphite-muted dark:text-gray-400 uppercase tracking-wider py-1 border-b border-surface-border/50 dark:border-white/5">
              <div>Пн</div>
              <div>Вт</div>
              <div>Ср</div>
              <div>Чт</div>
              <div>Пт</div>
              <div className="text-[var(--terra-ink)]">Сб</div>
              <div className="text-[var(--terra-ink)]">Вс</div>
            </div>

            {/* Calendar Interactive Grid */}
            <div className="grid grid-cols-7 gap-1.5 pt-2">
              {/* Padding offset before month start */}
              {Array.from({ length: paddingDays }).map((_, i) => (
                <div key={`pad-${i}`} className="h-16 rounded-xl bg-[#FAF6F0]/40 dark:bg-white/[0.02] border border-dashed border-surface-border/40 dark:border-white/5" />
              ))}

              {/* Day cells */}
              {daysArray.map(dayNum => {
                const {income:dayIncome,expense:dayExpense,net:dayNet,count:dayCount}=dayStatsMap[dayNum];

                // Mandatory payment on this day - only mark after fact of payment
                const dueMandatory = mandatoryExpenses.filter(e => !restrictedPaymentIds.has(e.id)&&!monthlyPaymentStates.find(state=>state.id===e.id)?.noScheduledPayment&&paymentDueDay(localPaymentMonth(currentMonth),e.day ?? (e as any).dayOfMonth) === dayNum);
                const hasPaidMandatory=dueMandatory.some(checkMandatoryPaid);

                const isSelected = selectedDay === dayNum;
                const isCurrentToday = isCurrentMonthView && today.getDate() === dayNum;
                const futureBooked=dayCount>0&&isFutureBudgetTransaction(new Date(currentMonth.getFullYear(),currentMonth.getMonth(),dayNum).toISOString(),budgetToday);


                const dayBgClass=isCurrentToday?'bg-[var(--terra-primary-soft)]':'bg-[var(--terra-surface)] hover:bg-[var(--terra-soft)]';
                const dayBorderClass=isCurrentToday?'border-[var(--terra-primary-text)]':'border-[var(--terra-border)]';
                const daySelectionClass=isSelected?'ring-2 ring-inset ring-[var(--terra-focus)]':'';

                return (
                  <button type="button" data-budget-date-button
                    key={dayNum} data-budget-date-count={dayCount}
                    onClick={event=>selectCalendarDay(dayNum,event.currentTarget)}
                    aria-pressed={isSelected}
                    aria-label={`Выбрать ${dayNum} ${monthTitle}${futureBooked?' · Будущие записи, не входят в факт':''}`}
                    aria-current={isCurrentToday ? "date" : undefined}
                    title={settings.privacyMode ? (futureBooked?'Будущие записи не входят в факт':undefined) : `${futureBooked?'Будущие записи, не входят в факт · Внесённые доходы':'Доходы'}: ${formatBudgetMoney(dayIncome)} ₽, ${futureBooked?'внесённые расходы':'расходы'}: ${formatBudgetMoney(dayExpense)} ₽, ${futureBooked?'внесённый итог':'итог'}: ${formatBudgetMoney(dayNet)} ₽`}
                    className={`terra-budget-calendar-cell min-h-[56px] sm:min-h-[64px] p-1 sm:p-1.5 rounded-xl border transition-colors flex flex-col justify-between cursor-pointer select-none relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] motion-reduce:transition-none ${dayBgClass} ${dayBorderClass} ${daySelectionClass}`}
                  >
                    <span className="flex justify-between items-start min-w-0">
                      <span className="flex items-center gap-0.5 sm:gap-1 min-w-0">
                        <span className={`text-[10px] sm:text-xs ${isSelected ? 'font-bold text-[var(--terra-primary-text)]' : 'font-semibold text-[var(--terra-ink)]'}`}>
                          {dayNum}
                        </span>

                      </span>

                      <span className="flex items-center gap-0.5 shrink-0">
                        {dueMandatory.length>0 && (
                          <span className="w-1 sm:w-1.5 h-1 sm:h-1.5 rounded-full bg-[var(--terra-offline-text)]" title={hasPaidMandatory?"Срок обязательного платежа; есть отметка об оплате":"Срок обязательного платежа"} />
                        )}
                        {!settings.privacyMode&&dayIncome > 0 && (
                          <span className="w-1 sm:w-1.5 h-1 sm:h-1.5 rounded-full bg-[var(--terra-income-chart)]" title={futureBooked?"Внесённый будущий доход":"Доход"} />
                        )}
                        {!settings.privacyMode&&dayExpense > 0 && (
                          <span className="w-1 sm:w-1.5 h-1 sm:h-1.5 rounded-full bg-[var(--terra-expense-chart)]" title={futureBooked?"Внесённый будущий расход":"Траты"} />
                        )}
                      </span>
                    </span>

                    {futureBooked&&<span data-budget-calendar-future className="block text-[9px] leading-none text-right font-medium text-[var(--terra-muted)]">Буд.</span>}
                    {/* The number is the ledger net, never the scheduled or manually marked amount. */}
                    <span data-budget-calendar-amount className={'terra-budget-calendar-amount rounded text-right leading-tight '+(futureBooked&&settings.privacyMode?'text-[var(--terra-muted)]':dayNet>0?'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]':dayNet<0?'bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)]':'text-[var(--terra-muted)]')}>
                      {settings.privacyMode?'•••':formatBudgetCalendarNetBadge(dayNet,dayCount)}
                    </span>
                  </button>
                );
              })}
            </div>
              </div>
            </div>
          </div>

          {/* Selected Day Detail Box + Quick Add Form (выровнен по нижнему краю с правой колонкой) */}
          <div data-budget-block="budget_day" className={`${SURFACE_CARD} terra-layout-surface min-w-0 flex flex-col gap-2`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-surface-border/70 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-primary text-white text-xs font-bold flex items-center justify-center font-headline shadow-xs">
                  {selectedDay}
                </span>
                <div>
                  <h4 className="text-sm font-semibold text-graphite dark:text-white capitalize">
                    {activeSelectedDate.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
                  </h4>
                  <p className="text-[11px] text-graphite-muted dark:text-gray-400">
                    Операций: {selectedDayTransactions.length}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(!selectedDayFuture||selectedDayTransactions.length>0)&&<><span className={`text-xs font-bold font-headline ${
                  selectedDayFuture&&settings.privacyMode ? 'text-graphite-muted' : selectedDayNet > 0 ? 'text-primary dark:text-green-400' : selectedDayNet < 0 ? 'text-[#D95C48]' : 'text-graphite-muted'
                }`}>
                  {settings.privacyMode ? '•••' : `${selectedDayNet > 0 ? '+' : ''}${formatBudgetMoney(selectedDayNet)} ₽`}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary-light dark:bg-green-950/40 text-primary dark:text-green-400">
                  {selectedDayFuture?'Внесённый итог дня':'Результат выбранного дня'}
                </span></>}
                <button 
                  onClick={() => setIsDayModalOpen(true)}
                  className="inline-flex min-h-[44px] items-center px-2 text-xs font-bold text-primary hover:underline ml-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Операции за день
                </button>
              </div>
            </div>

            {selectedDayFuture&&<p data-budget-selected-future className="text-xs text-[var(--terra-muted)]">{selectedDayTransactions.length?'Будущие записи не входят в факт.':'Будущий день · записей нет.'}</p>}
            {/* List of day's operations */}
            <div className="py-1 divide-y divide-[var(--terra-border)]" data-budget-day-preview>
              {historyScope==='day'&&budgetBlocksVisible('budget_history')&&!historySearch.trim()&&historyType==='all'&&historyCategory===null ? (
                <p className="text-xs text-[var(--terra-muted)]">Операции этого дня показаны в истории.</p>
              ) : selectedDayTransactions.length === 0 ? (
                <TerraEmptyState align="center" message="В этот день операций не найдено"/>
              ) : (
                selectedDayTransactions.map(tx => {
                  const category = categories.find(c => c.id === tx.category);
                  const member = members.find(m => m.id === tx.memberId);
                  const displayTitle = tx.note || category?.label || 'Операция';
                  return <TerraTransactionRow key={tx.id} tx={tx} category={category} title={displayTitle}
                    detail={[!personalOnly?member?.name:undefined,category?.label,tx.type==='income'?'Доход':'Расход'].filter(Boolean).join(' · ')}
                    future={isFutureBudgetTransaction(tx.date,budgetToday)} privacy={Boolean(settings.privacyMode)} hideAccountScope={personalOnly} onEdit={onEditTransaction}/>;
                })
              )}
            </div>

            {/* Quick Add Form on Selected Day */}
            <div className="pt-2 mt-auto border-t border-surface-border/70 dark:border-white/10 shrink-0">
              <div className="text-sm font-semibold text-graphite-muted dark:text-gray-400 mb-2">
                Добавить расход за {selectedDay} {currentMonth.toLocaleDateString('ru-RU', { month: 'short' })}:
              </div>
              {canSelectMember&&selectedMember === 'all' && (
                <div className="mb-2">
                  <label htmlFor="budget-quick-member" className="block mb-1 text-[11px] font-semibold text-graphite-muted dark:text-gray-400">
                    Кто совершил покупку?
                  </label>
                  <select id="budget-quick-member" value={quickMemberId || members.find(member=>member.userId && member.userId===user?.uid)?.id || ''}
                    onChange={event=>{setQuickMemberId(event.target.value);setQuickAddError('');}}
                    className="min-h-[44px] w-full rounded-xl border border-surface-border bg-white dark:bg-[var(--terra-soft)] px-3 text-xs text-graphite dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    <option value="">Выберите участника</option>
                    {members.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}
                  </select>
                </div>
              )}
              <div className="mb-2">
                <label htmlFor="budget-quick-category" className="block mb-1 text-[11px] font-semibold text-graphite-muted dark:text-gray-400">
                  Категория расхода
                </label>
                <select id="budget-quick-category" value={quickCategoryId}
                  onChange={event=>{setQuickCategoryId(event.target.value);setQuickAddError('');}}
                  className="min-h-[44px] w-full rounded-xl border border-surface-border bg-white dark:bg-[var(--terra-soft)] px-3 text-xs text-graphite dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <option value="other">Другое — разобрать позже</option>
                  {categories.filter(cat=>cat.id!=='other' && cat.transactionType!=='income').map(cat=>(
                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <input 
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleQuickAdd(); }}
                  aria-label="Название быстрой операции"
                  className="min-h-[44px] w-full lg:flex-1 lg:w-auto bg-white dark:bg-[var(--terra-soft)] border border-surface-border dark:border-white/10 rounded-xl px-3 py-1.5 text-xs text-graphite dark:text-white placeholder-graphite-muted dark:placeholder-white/40 focus:ring-1 focus:ring-primary focus:border-primary" 
                  placeholder="Название расхода" 
                  type="text"
                />
                <input 
                  value={quickAmount}
                  onChange={(e) => setQuickAmount(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleQuickAdd(); }}
                  aria-label="Сумма быстрой операции"
                  inputMode="decimal"
                  className="min-h-[44px] w-full lg:w-28 bg-white dark:bg-[var(--terra-soft)] border border-surface-border dark:border-white/10 rounded-xl px-3 py-1.5 text-xs text-graphite dark:text-white font-semibold placeholder-graphite-muted dark:placeholder-white/40 focus:ring-1 focus:ring-primary focus:border-primary" 
                  placeholder="Сумма ₽" 
                  type="text"
                />
                <button 
                  onClick={handleQuickAdd}
                  disabled={isQuickSaving}
                  className={`min-h-[44px] w-full sm:w-auto px-4 py-1.5 text-xs font-bold text-white rounded-xl whitespace-nowrap cursor-pointer transition-colors ${
                    quickAddedSuccess ? 'bg-emerald-700' : 'bg-primary hover:bg-primary-dark'
                  }`}
                  type="button"
                >
                  {isQuickSaving ? 'Сохранение…' : quickAddedSuccess ? '✓ Записано' : '+ Записать'}
                </button>
              </div>
              {quickAddError && (
                <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{quickAddError}</p>
              )}
            </div>
          </div>

        {/* RIGHT: Analytics Sidebar (5 cols) */}
          {/* 1. Category Breakdown Card */}
          <div data-budget-block="budget_categories" className={`${SURFACE_CARD} terra-layout-surface min-w-0`}>
            {renderCategoryHeading()}

            {renderBudgetCategories()}

            {categoryBreakdown.length>6&&<div className="flex flex-wrap justify-between items-center gap-1 border-t border-[var(--terra-border)] pt-1">
              <span className="text-xs text-[var(--terra-muted)]">Показано 6 из {categoryBreakdown.length}</span>
              <button type="button" onClick={()=>setAllCategoriesOpen(true)} className="min-h-[44px] px-2 text-sm font-semibold text-[var(--terra-primary-text)] rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" aria-label="Все категории расходов">Все категории <ChevronRight size={14} className="inline" aria-hidden="true"/></button>
            </div>}
            {renderCategoryActions()}
          </div>

          <div data-budget-block="budget_limits"><BudgetPlanningPanel settings={settings} categories={categories}
            transactions={transactions} monthTransactions={actualFamilyMonthTransactions} showScopeTotals={canSelectMember&&selectedMember!=='all'}
            currentMonth={currentMonth} isCurrentMonth={isCurrentMonthView}
            totalBalance={ledger} actualCashKnown={personalOpeningKnown&&!reserveUnreliable} reservedAmount={reservedAmount} daysToSalary={remainingDays}/></div>
          
                    {/* 2. Mandatory Payments Card */}
          {renderMandatoryPayments('desktop')}
        </>)}
      </div>
      </div>

      {/* Modals */}
      {user&&familyId&&!isOfflineMode&&<AnimatePresence key={user.uid+':'+familyId}>{alfaSyncOpen&&<AlfaSyncDialog uid={user.uid} familyId={familyId} privacyMode={Boolean(settings.privacyMode)} onPreviewFile={onPreviewAlfaFile} onClose={()=>setAlfaSyncOpen(false)}/>}</AnimatePresence>}
      <AnimatePresence>{allCategoriesOpen&&<OverviewCategoriesModal items={fullCategoryItems} total={sumMoney(categoryBreakdown.map(cat=>cat.sum))} period={mobileMonthName} privacyMode={settings.privacyMode===true} testId="budget-all-categories" onClose={()=>setAllCategoriesOpen(false)} onSelect={id=>{setAllCategoriesOpen(false);openCategory(id);}}/>}</AnimatePresence>
      <CategoriesModal 
        isOpen={isCatModalOpen}
        onClose={() => setIsCatModalOpen(false)}
        categories={categories}
        transactions={transactions}
        currentMonth={currentMonth}
        settings={settings}
        onSelectCategory={openCategory}
        onAddCategory={onAddCategory} onAddCategoryBundle={onAddCategoryBundle}
      />

      <DayDetailModal 
        isOpen={isDayModalOpen}
        onClose={() => setIsDayModalOpen(false)}
        date={activeSelectedDate}
        asOfDay={budgetToday}
        transactions={monthTransactions}
        categories={categories}
        members={members}
        onEditTransaction={onEditTransaction}
        onAddTransactionForDay={()=>{if(onOpenAddModalForDate)onOpenAddModalForDate(activeSelectedDate);else{setIsDayModalOpen(false);onOpenAddModal();}}}
        dailySafeLimit={selectedMember==='all'&&guideKnown&&currentDayNum===activeSelectedDate.getDate()?safeDailyLimit:undefined}
        privacyMode={settings.privacyMode}
      />
    </div>
  );
};

export default TerraBudget;
