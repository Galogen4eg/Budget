import {WarmSoundToggle} from './components/WarmSoundToggle';
import './components/warmFinal.css';
import { PendingReviewCountContext } from './contexts/PendingReviewCountContext';
import { useMobileViewport } from './hooks/useMobileViewport';
import { FinancialDataState } from './components/FinancialDataState';

import TerraSplash from './components/TerraSplash';
import { Capacitor } from '@capacitor/core';
import { isInstalledApp } from './utils/launchMode';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, LayoutGrid, ShoppingBag, PieChart, Calendar, AppWindow, Users, User, Settings2, Bot, Plus, Users2, BrainCircuit, WifiOff, Wifi, LayoutDashboard, Leaf, Wallet, Sparkles, MessageSquare, ChevronLeft, ChevronRight } from 'lucide-react';
import { 
  Transaction, SavingsGoal, ShoppingItem, FamilyMember, PantryItem, MandatoryExpense, Debt, Category, LearnedRule, WidgetConfig, AppNotification, FamilyEvent
} from './types';
import { toast } from 'sonner';
import { TerraToaster } from './components/TerraToaster';


import FamilyPlans from './components/FamilyPlans';
import TransactionHistory from './components/TransactionHistory';
import SpendingCalendar from './components/SpendingCalendar';
import MandatoryExpensesList from './components/MandatoryExpensesList';
import CategoryProgress from './components/CategoryProgress';
import LoginScreen from './components/LoginScreen';

import TerraOverview from './components/TerraOverview';

import AddTransactionModal from './components/AddTransactionModal';
import EventModal from './components/EventModal';
import {capturePlanEdit,type PlanEditSnapshot} from './utils/warmPlanSnapshot';
import DrillDownModal from './components/DrillDownModal';
import ImportModal from './components/ImportModal';
import SettingsModal from './components/SettingsModal';
import DuplicatesModal from './components/DuplicatesModal';
import {planAlfaStatementReconcile,type AlfaReconcileChoice} from './utils/alfaStatementReconcile';
import {readAlfaReconcileRows,commitAlfaReconcile} from './utils/alfaStatementReconcileStore';
import AIChatModal from './components/AIChatModal';
import GoalModal from './components/GoalModal';
import MandatoryExpenseModal from './components/MandatoryExpenseModal';

import { MemberMarker } from './constants';
import { sendTelegramMessage as dispatchTelegramMessage } from './utils/telegram';
import { alfaImportNotificationHtml } from './lib/telegramNotificationCopy.js';
import { syncShoppingTelegram } from './utils/shoppingTelegramSync';
import { enqueueTelegramMessage, initTelegramQueueSync } from './utils/telegramQueue';

const TerraBudget = React.lazy(() => import('./components/TerraBudget'));
const ShoppingList = React.lazy(() => import('./components/ShoppingList'));
const FamilyChat = React.lazy(() => import('./components/FamilyChat'));
const ServicesHub = React.lazy(() => import('./components/ServicesHub'));

const OnboardingModal = React.lazy(() => import('./components/OnboardingModal'));
const PinScreen = React.lazy(() => import('./components/PinScreen'));
const NotificationsModal = React.lazy(() => import('./components/NotificationsModal'));

import { confirmAlfaFile } from './utils/alfaFileConfirmation';
import { createAlfaDuplicateLookup } from './utils/alfaDuplicates';
import {assertAlfaFileSize} from './utils/alfaImportLimits';
import { planAlfaReview, assertAlfaReviewResult, type AlfaReviewEntry } from './utils/alfaReviewPlan';
import {readAlfaBankAccountSettings} from './utils/alfaSavingsRuleStore';
import {isAlfaSavingsEnabled} from './utils/alfaSavingsRule';
import {assertNoAlfaFormatConflicts,AlfaFormatConflictError,partitionAlfaFormatConflicts,findAlfaFormatConflicts} from './utils/alfaFormatConflicts';
import { subscribeAlfaReview, stageAlfaReview, verifyAlfaReview, removeSavedAlfaReview, readAlfaReviewCount } from './utils/alfaReviewStore';
import { AlfaStatementRowsError, type AlfaParseReport } from './utils/alfaRowValidation';
import { isCategoryForType } from './utils/categoryCatalog';
import { planLinkedDebtPaymentChange, planMandatoryDebtChanges, resolveExpenseDebtLink, resolveDebtExpenseLink, projectResolvedDebtLinks } from './utils/debtPaymentSync';
import { assertDebtLinkHistorySafe, assertMandatoryPaymentUnchanged, type MandatoryPaymentSnapshot, type DebtPaymentWrite } from './utils/debtEdit';
import { auth } from './firebase';
import { isSavingsTransfer, applySavingsTransferToGoals } from './utils/savingsSync';
import {reconcileConfirmedTransaction,transactionDeleteError} from './utils/transactionMutation';
import { assertBulkDeleteSafe, isGoalSavingsTransfer, savingsContributionKopecks, assertGoalDeletionSafe } from './utils/transactionSavingsConsistency';
import { learnedRuleChangesSavings } from './utils/importSafety';
import { resolveImportMemberId, assertImportRowsBelongToMember } from './utils/importMemberIdentity';
import { assertImportBatchReady, assertImportSavingsReady } from './utils/importSafety';
import { 
  addItem, updateItem, deleteItem, saveTransactionWithGoal, deleteTransactionWithGoal, undoConfirmedManualOperation, 
  addItemsBatch, addAlfaItemsIdempotent, addImportedSavingsItemIdempotent, deleteUnlinkedSavingsGoal, updateSavingsGoalDetails, areAlfaItemsSavedOnServer, updateItemsBatch, deleteItemsBatch, joinFamily, moveShoppingToPantry, generateUniqueId,
  saveFamilyPlanEvent, deleteFamilyPlanEvent, saveFamilyPlanOccurrence, subscribeToWorkspaceCollection 
} from './utils/db';

import { useAuth } from './contexts/AuthContext';
import { useData, DEFAULT_SETTINGS } from './contexts/DataContext';

import { visibleMenuTabs, resolvedStartTab } from './utils/menuNavigation';
import { ICON_ACTION, TOOLBAR_ACTION_QUIET } from './components/filterUiTokens';
import {useWarmIslandStatus} from './hooks/useWarmIslandStatus';
import {warmRepeatEligible} from './utils/warmFeed';
import {warmOrdinaryOwnTransaction,warmOrdinaryCategory,matchesWarmObligation,sameWarmRow} from './utils/warmIslandUndo';
import {WarmIslandNavigation,type IslandOrigin} from './components/WarmIslandNavigation';
import {TerraNotificationButton,TerraSettingsButton} from './components/TerraIconButton';

// Defer the spreadsheet engine until a statement is actually parsed. Both
// the upload preview and its confirmation still use the same parser.
const parseAlfaStatement: typeof import('./utils/alfaParser').parseAlfaStatement =
  async (...args) => (await import('./utils/alfaParser')).parseAlfaStatement(...args);


const DEFAULT_WIDGET_CONFIGS: WidgetConfig[] = [
    { id: 'balance', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 2, rowSpan: 1 } },
    { id: 'month_chart', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
    { id: 'recent_transactions', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } }, 
    { id: 'category_analysis', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
    { id: 'shopping', isVisible: true, mobile: { colSpan: 1, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
    { id: 'wallet', isVisible: true, mobile: { colSpan: 1, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
    { id: 'goals', isVisible: false, mobile: { colSpan: 1, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
];

import { rememberTabVisit, shouldMountTab } from './utils/tabLifecycle';

const TabLoading=()=>(
  <div role="status" className="flex flex-1 min-h-0 items-center justify-center text-sm text-graphite-muted" aria-live="polite">Загрузка раздела…</div>
);

const pageVariants = {
  initial: { opacity: 0 },
  in: { opacity: 1, transition: { duration: 0.12, ease: 'easeOut' } },
  out: { opacity: 0, transition: { duration: 0.08, ease: 'easeIn' } }
};

export default function App() {
  const mobileViewport=useMobileViewport();
  const { user, familyId, loading: isAuthLoading, isOfflineMode, logout } = useAuth();
  const installedApp=isInstalledApp(Capacitor.isNativePlatform());
  const [showSlowLoadFallback, setShowSlowLoadFallback] = useState(false);
  const importFileDigestRef = useRef<string | null>(null);
  const importFileRef = useRef<File | null>(null);

  useEffect(() => {
    if(!isAuthLoading){
      setShowSlowLoadFallback(false);
      return;
    }
    const timer = setTimeout(() => {setShowSlowLoadFallback(true);}, 1500);
    return () => clearTimeout(timer);
  }, [isAuthLoading]);
  const { 
    transactions, setTransactions,
    shoppingItems, setShoppingItems,
    loyaltyCards,
    setPantry,
    events, setEvents,
    goals, debts,
    members, setMembers,
    categories, setCategories,
    importSourcesReady, settingsReady, financialDataStatus,retryFinancialData,workspaceStatuses,retryWorkspace,
    settings, financialSettings, householdPersonal, personalDisplayOnly, displaySettings, displayTransactions, displayMembers, displayDebts, updateSettings, updateMandatoryPaymentBundle,
    setLearnedRules, learnedRules,
    filteredTransactions,
    totalBalance,
    currentMonthSpent,
    savingsRate, setSavingsRate,
    budgetMode, setBudgetMode,
    notifications
  } = useData();

  // Local Playwright automation may run only against this explicitly compatible,
  // authenticated version of Budget. Older deployed builds lack this marker.
  useEffect(() => {
    if (familyId && members.length > 0 && !isAuthLoading && importSourcesReady) {
      (window as any).__budgetAlfaSyncProtocol = 2;
    } else {
      delete (window as any).__budgetAlfaSyncProtocol;
    }
    return () => { delete (window as any).__budgetAlfaSyncProtocol; };
  }, [familyId, members.length, isAuthLoading, importSourcesReady]);

  const [activeTab, setActiveTab] = useState('overview');
  const tabScope=JSON.stringify([user?.uid??null,familyId??null]);
  const warmScope=JSON.stringify([tabScope,householdPersonal,personalDisplayOnly,budgetMode]);const warmScopeRef=useRef(warmScope);warmScopeRef.current=warmScope;const warmStatus=useWarmIslandStatus(warmScope);const undoPendingRef=useRef(false);const [undoBusy,setUndoBusy]=useState(false);
  const [islandAiMode,setIslandAiMode]=useState<'smart'|'voice'|null>(null);
  const alfaScopeRef=useRef(tabScope);alfaScopeRef.current=tabScope;
  const [alfaReviewState,setAlfaReviewState]=useState<{scope:string;status:'ready'|'error';rows:AlfaReviewEntry[]}|null>(null);
  const alfaReviewReady=alfaReviewState?.scope===tabScope&&alfaReviewState.status==='ready';
  const alfaReviewEntries=alfaReviewReady?alfaReviewState.rows:[];
  const pendingAlfaReview=useMemo(()=>{
    const saved=new Set(transactions.map(t=>t.id));
    return alfaReviewEntries.filter(entry=>!saved.has(entry.id));
  },[alfaReviewEntries,transactions]);
  useEffect(()=>{
    if(!familyId||!user?.uid||isAuthLoading)return;
    let active=true;
    const unsubscribe=subscribeAlfaReview(familyId,user.uid,
      rows=>{if(active)setAlfaReviewState({scope:tabScope,status:'ready',rows});},
      ()=>{if(active)setAlfaReviewState({scope:tabScope,status:'error',rows:[]});});
    return ()=>{active=false;unsubscribe();};
  },[tabScope,familyId,user?.uid,isAuthLoading]);
  // Protocol 2 stays compatible with the existing importer. The new capability
  // is advertised only after a confirmed server read under the deployed rules.
  useEffect(()=>{
    if(alfaReviewReady&&familyId&&user?.uid&&!isAuthLoading&&importSourcesReady){
      (window as any).__budgetAlfaReviewProtocol=1;
      (window as any).__budgetAlfaReviewScope=tabScope;
    }else {delete (window as any).__budgetAlfaReviewProtocol;delete (window as any).__budgetAlfaReviewScope;}
    return ()=>{delete (window as any).__budgetAlfaReviewProtocol;delete (window as any).__budgetAlfaReviewScope;};
  },[tabScope,alfaReviewReady,familyId,user?.uid,isAuthLoading,importSourcesReady]);
  useEffect(()=>{
    if(!alfaReviewReady||!familyId||!user?.uid||!importSourcesReady||!settingsReady)return;
    const uid=user.uid,scope=tabScope;
    let sent=false;
    const finish=async(summary:{created:number;existing:number;unverified:number;deferred:number})=>{
      if(sent)return {status:'already-called'};
      if(alfaScopeRef.current!==scope||auth.currentUser?.uid!==uid||(window as any).__budgetAlfaReviewRun!==true)throw new Error('ALFA_REVIEW_AUTH');
      if(!summary||![summary.created,summary.existing,summary.unverified,summary.deferred].every(n=>Number.isSafeInteger(n)&&n>=0))throw new Error('ALFA_REVIEW_SUMMARY');
      sent=true;
      const pending=await readAlfaReviewCount(familyId,uid,resolveImportMemberId(members,uid));
      if(alfaScopeRef.current!==scope||auth.currentUser?.uid!==uid)throw new Error('ALFA_REVIEW_AUTH');
      if(!pending&&!summary.unverified&&!summary.deferred)return {status:'not-needed',pending};
      const text=alfaImportNotificationHtml(summary,pending);
      const result=await dispatchTelegramMessage({config:{botToken:settings.telegramBotToken,chatId:settings.telegramChatId,apiUrl:settings.telegramApiUrl},text,parseMode:'HTML'});
      return {status:result.success?'sent':'failed',pending};
    };
    (window as any).__budgetAlfaReviewFinish=finish;
    return ()=>{if((window as any).__budgetAlfaReviewFinish===finish)delete (window as any).__budgetAlfaReviewFinish;};
  },[tabScope,alfaReviewReady,familyId,user?.uid,importSourcesReady,settingsReady,settings.telegramBotToken,settings.telegramChatId,settings.telegramApiUrl,members]);
  const [tabVisits,setTabVisits]=useState<import('./utils/tabLifecycle').TabVisits>(()=>({scope:tabScope,tabs:['overview']}));
  useEffect(()=>{
    if(!isAuthLoading&&user)setTabVisits(previous=>rememberTabVisit(previous,tabScope,activeTab));
  },[tabScope,activeTab,isAuthLoading,user?.uid]);
  const mountTab=(tab:string)=>shouldMountTab(tabVisits,tabScope,activeTab,tab);
  const [installPrompt,setInstallPrompt]=useState<(Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>})|null>(null);
  useEffect(()=>{
    const capture=(event:Event)=>{
      event.preventDefault();
      setInstallPrompt(event as Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>});
    };
    const clear=()=>setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt',capture);
    window.addEventListener('appinstalled',clear);
    return ()=>{window.removeEventListener('beforeinstallprompt',capture);window.removeEventListener('appinstalled',clear);};
  },[]);

  const [systemDark,setSystemDark]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-color-scheme: dark)');
    const update=()=>setSystemDark(media.matches);
    update();media.addEventListener('change',update);
    return ()=>media.removeEventListener('change',update);
  },[]);
  const savedBootTheme=typeof document!=='undefined'?document.documentElement.dataset.bootTheme:undefined;
  const startupTheme=savedBootTheme==='dark'||savedBootTheme==='light'||savedBootTheme==='system'?savedBootTheme:'system';
  const themePreference=isAuthLoading||!user||(familyId&&!settingsReady)?startupTheme:settings.theme;
  const resolvedTheme=themePreference==='system'?(systemDark?'dark':'light'):themePreference;
  const visibleTabIds=visibleMenuTabs(settings.enabledTabs);
  const visibleTabs=visibleTabIds.map(id=>({id}));
  const initialTabApplied=useRef<string|null>(null);
  useEffect(()=>{
    if(isAuthLoading)return;
    if(!user){initialTabApplied.current=null;return;}
    const key=user.uid+':'+(familyId??'local');
    if(initialTabApplied.current===key)return;
    if(familyId&&!settingsReady)return;
    initialTabApplied.current=key;
    // Offline demo settings hydrate in a parent effect after the first child paint.
    // Use that same persisted local preference once, never an authenticated family's cache.
    if(isOfflineMode&&!familyId){
      try{const saved=JSON.parse(localStorage.getItem('local_settings')||'null');if(saved&&typeof saved==='object'){setActiveTab(resolvedStartTab(Array.isArray(saved.enabledTabs)?saved.enabledTabs:settings.enabledTabs,typeof saved.startTab==='string'?saved.startTab:settings.startTab));return;}}catch{/* malformed local settings use safe default */}
    }
    setActiveTab(resolvedStartTab(settings.enabledTabs,settings.startTab));
  },[isAuthLoading,user?.uid,familyId,isOfflineMode,settingsReady,settings.startTab,settings.enabledTabs]);
  // Hidden menu entries remain reachable through explicit overview shortcuts.
  // Visibility preferences do not control authorization.
  const [targetService, setTargetService] = useState<string | null>(null);
  const navigateMenu=(id:string)=>{if(id==='services')setTargetService('menu');setActiveTab(id);};
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [islandOrigin,setIslandOrigin]=useState<IslandOrigin|null>(null);
  const [newTransactionDate,setNewTransactionDate]=useState<Date|null>(null);
  const [isAddEventModalOpen, setIsAddEventModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<FamilyEvent | null>(null);
  const eventEditSnapshot=useRef<PlanEditSnapshot|null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAIChatOpen, setIsAIChatOpen] = useState(false);
  const [isMandatoryModalOpen, setIsMandatoryModalOpen] = useState(false);
  const [selectedMandatoryExpense, setSelectedMandatoryExpense] = useState<MandatoryExpense | null>(null);
  const mandatoryEditSnapshot=useRef<{settings:MandatoryPaymentSnapshot;debts:Debt[]}|null>(null);
  const mandatoryEditorExpense=useMemo(()=>{
    const snapshot=mandatoryEditSnapshot.current;
    return selectedMandatoryExpense&&snapshot?projectResolvedDebtLinks([selectedMandatoryExpense],snapshot.debts,snapshot.settings.mandatoryExpenses)[0]:selectedMandatoryExpense;
  },[selectedMandatoryExpense]);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal|null>(null);
  const [isDuplicatesOpen, setIsDuplicatesOpen] = useState(false);
  const [assistantReconciliation,setAssistantReconciliation]=useState(false);
  const reconcileStatementRef=useRef<{scope:string;fid:string;uid:string;memberId:string;rows:Transaction[]}|null>(null);
  const [importPreview, setImportPreview] = useState<Omit<Transaction, 'id'>[] | null>(null);
  const [alfaReviewOpen,setAlfaReviewOpen]=useState(false);
  const openAlfaReview=()=>{
    if(!alfaReviewReady||!importSourcesReady||importingRef.current||importPreview||!pendingAlfaReview.length)return;
    try{
      const memberId=resolveImportMemberId(members,user?.uid);
      if(pendingAlfaReview.some(entry=>entry.row.memberId!==memberId))throw new Error('Владелец операции изменился. Требуется проверка профиля.');
      importFileRef.current=null;importFileDigestRef.current=null;
      setImportReport(null);setImportIssue(null);setAlfaReviewOpen(true);
      setImportPreview(pendingAlfaReview.map(entry=>entry.row));
    }catch(error){toast.error(error instanceof Error?error.message:'Не удалось открыть очередь разбора');}
  };
  const [isImporting, setIsImporting] = useState(false);
  const [importReport,setImportReport]=useState<AlfaParseReport|null>(null);
  const [importIssue,setImportIssue]=useState<AlfaParseReport|null>(null);
  const importingRef=useRef(false); 
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [repeatSource,setRepeatSource]=useState<Transaction|null>(null);
  const [feedDeleteSource,setFeedDeleteSource]=useState<Transaction|null>(null);
  const [confirmedFeedDeletes,setConfirmedFeedDeletes]=useState<string[]>([]);
  const [pendingFeedDelete,setPendingFeedDelete]=useState<Transaction|null>(null);
  const [pinMode, setPinMode] = useState<'unlock' | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationFocusEvent,setNotificationFocusEvent]=useState<{id:string;date:string;request:number}|null>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [drillDownState, setDrillDownState] = useState<{categoryId: string, merchantName?: string, budgetMemberId?:string, budgetMonthScope?:boolean,initialView?:'inspector'|'analytics'} | null>(null);
  const [memberFilter, setMemberFilter] = useState<string | 'all'>('all');
  useEffect(()=>{
    setMemberFilter('all');setIsAddEventModalOpen(false);setSelectedEvent(null);eventEditSnapshot.current=null;setRepeatSource(null);setFeedDeleteSource(null);setConfirmedFeedDeletes([]);setPendingFeedDelete(null);setSelectedTx(null);setNewTransactionDate(null);setIslandOrigin(null);setIsAddModalOpen(false);setSelectedMandatoryExpense(null);setIsMandatoryModalOpen(false);setEditingGoal(null);setIsGoalModalOpen(false);setImportPreview(null);setAlfaReviewOpen(false);setImportIssue(null);setImportReport(null);setDrillDownState(null);setIsDuplicatesOpen(false);setAssistantReconciliation(false);
  },[familyId,user?.uid,householdPersonal]);
  useEffect(()=>{setRepeatSource(null);setFeedDeleteSource(null);setConfirmedFeedDeletes([]);setPendingFeedDelete(null);if(repeatSource||feedDeleteSource)setIsAddModalOpen(false);},[warmScope]);
  useEffect(()=>{if(settings.privacyMode&&(repeatSource||feedDeleteSource)){setIsAddModalOpen(false);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);}},[settings.privacyMode,repeatSource,feedDeleteSource]);
  
  // Offline / Network Status
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);




  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);

    };
    const handleOffline = () => {
      setIsOnline(false);

    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Each screen owns native scrolling; no simulated outer pull-to-refresh.
  const mainRef = useRef<HTMLDivElement>(null);

  // Scroll to top when tab changes
  useEffect(() => {
      mainRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  // Filter transactions for Budget tab widgets
  const budgetTransactions = useMemo(() => {
      let txs = filteredTransactions;
      if (memberFilter !== 'all') txs = txs.filter(t => t.memberId === memberFilter);
      return txs;
  }, [filteredTransactions, memberFilter]);

  const budgetStats = useMemo(() => {
      let txs = budgetTransactions.filter(t => {
          const d = new Date(t.date);
          if (selectedDate) {
              return d.toDateString() === selectedDate.toDateString();
          }
          return d.getMonth() === currentMonth.getMonth() && d.getFullYear() === currentMonth.getFullYear();
      });
      
      let income = 0;
      let expense = 0;
      txs.forEach(t => {
          if (t.type === 'income') income += t.amount;
          else expense += t.amount;
      });
      return { income, expense, balance: income - expense };
  }, [budgetTransactions, selectedDate, currentMonth]);

  // Filter Mandatory Expenses based on Member Filter & Budget Mode
  const filteredMandatoryExpenses = useMemo(() => {
      const allExpenses = financialSettings.mandatoryExpenses || [];
      const safeMembers = members || [];
      
      // 1. Strict Member Filter from UI (Higher priority)
      if (memberFilter !== 'all') {
          // STRICT MODE: Only show items explicitly assigned to this member.
          // Shared items (where memberId is undefined/null) are hidden to reduce noise.
          return allExpenses.filter(e => e.memberId === memberFilter);
      }

      // 2. Budget Mode Logic (Fallback when 'All' is selected in filter)
      if (budgetMode === 'family') {
          // Show all expenses in Family mode when filter is 'All'
          return allExpenses;
      } else {
          // Personal mode: show expenses assigned to current user OR unassigned (legacy/shared)
          const myMemberId = safeMembers.find(m => m.userId === user?.uid)?.id;
          if (!myMemberId) return []; // Unlinked profile must not inherit another member's payments.
          return allExpenses.filter(e => !e.memberId || e.memberId === myMemberId);
      }
  }, [financialSettings.mandatoryExpenses, budgetMode, members, user?.uid, memberFilter]);

  useEffect(() => {
    if (user?.uid && (!settings.widgets || settings.widgets.length === 0)) {
        const updatedSettings = { ...settings, widgets: DEFAULT_WIDGET_CONFIGS };
        updateSettings(updatedSettings);
    }
  }, [user?.uid]);

  useLayoutEffect(() => {
    const root=document.documentElement;
    root.classList.toggle('dark',resolvedTheme==='dark');
    root.style.colorScheme=resolvedTheme;
    root.style.backgroundColor=resolvedTheme==='dark'?'#121214':'#EBEFF5';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',resolvedTheme==='dark'?'#121214':'#EBEFF5');
    if(!isAuthLoading&&user&&(!familyId||settingsReady)){
      root.dataset.bootTheme=themePreference;
      try{localStorage.setItem('theme',themePreference);}catch{}
    }
  },[resolvedTheme,themePreference,isAuthLoading,user?.uid,familyId,settingsReady]);

  // Synchronize offline Telegram message queue when internet connection restores
  useEffect(() => {
    const unsubscribeSync = initTelegramQueueSync((result) => {
      if (result.processedCount > 0) {
        toast.success(`Офлайн-очередь Telegram: отправлено сообщений (${result.processedCount})`);
      }
    });
    return () => unsubscribeSync();
  }, []);

  const handleAddCategory = async (newCategory: Category) => {
    // Never claim that a newly created category exists until Firestore accepted it.
    // The picker awaits this promise before assigning the operation to the new ID.
    if (familyId) {
      await addItem(familyId, 'categories', newCategory);
    }
    setCategories(prev => {
      const index = prev.findIndex(c => c.id === newCategory.id);
      if (index === -1) return [...prev, newCategory];
      // Also support moving an existing subcategory to another parent.
      return prev.map(c => c.id === newCategory.id ? newCategory : c);
    });
  };

  const handleTransactionSubmit = async (txData: Omit<Transaction, 'id'>, manualOptions?:{allowUndo:boolean}) => {
    const initiatingScope=warmScopeRef.current;
    const editing = selectedTx;
    if(repeatSource){const current=transactions.find(t=>t.id===repeatSource.id);if(!current||!sameWarmRow(repeatSource,current)||!canFeedRepeat(current))throw new Error('Исходная операция изменилась. Откройте её заново.');}
    if (householdPersonal) {
      const owner = members.find(m => m.userId && m.userId === user?.uid)?.id;
      if (!owner || (editing && editing.memberId !== owner) || txData.memberId !== owner)
        throw new Error('В личном режиме доступны только собственные операции');
    }
    const transaction: Transaction = editing
      ? { ...txData, id: editing.id, userId: editing.userId }
      : { ...txData, id: Date.now().toString() + Math.random().toString(36).slice(2, 7) };

    // The transaction form does not expose goal metadata. Preserve a reviewed external transfer on edit.
    if(editing?.externalSavingsConfirmed===true&&!editing.linkedGoalId&&!transaction.linkedGoalId&&isSavingsTransfer(transaction))transaction.externalSavingsConfirmed=true;
    // Persist the goal link so future edits/deletions cannot select a different account.
    const before=editing&&isGoalSavingsTransfer(editing)?(editing.type==='expense'?editing.amount:-editing.amount):0;
    const after=isGoalSavingsTransfer(transaction)?(transaction.type==='expense'?transaction.amount:-transaction.amount):0;
    let affectedGoal: SavingsGoal|undefined;
    if(householdPersonal&&before!==0&&!editing?.linkedGoalId)throw new Error('Старый перевод не привязан к личной цели');
    if(after!==0||before!==0){
      const requestedGoal=transaction.linkedGoalId||editing?.linkedGoalId;
      if(requestedGoal&&!goals.some(g=>g.id===requestedGoal))throw new Error('Накопительная цель недоступна');
      if(!requestedGoal&&before!==0&&goals.length===0)throw new Error('Накопительная цель предыдущего перевода не найдена');
      const candidate=applySavingsTransferToGoals(goals,Math.abs(after||before),after>0,requestedGoal).affectedGoal;
      affectedGoal=goals.some(g=>g.id===candidate.id)?candidate:{...candidate,memberId:transaction.memberId};
      if(householdPersonal&&affectedGoal.memberId!==transaction.memberId)throw new Error('Цель принадлежит другому участнику');
      if(after!==0)transaction.linkedGoalId=affectedGoal.id;
      else delete transaction.linkedGoalId;
    }

    // Never report a saved operation without an acknowledged family write.
    if (!familyId) throw new Error('Семейное пространство не загружено. Операция не сохранена.');
    if(warmScopeRef.current===initiatingScope)warmStatus.publish('pending','Сохраняем операцию…');
    try{await saveTransactionWithGoal(familyId, transaction, Boolean(editing), affectedGoal);}catch(error){if(warmScopeRef.current===initiatingScope)warmStatus.publish('error',String((error as {code?:string})?.code).includes('permission-denied')?'Операция не сохранена':'Сохранение не подтверждено');throw error;}
    if(warmScopeRef.current===initiatingScope){const uid=user?.uid,own=members.find(m=>m.userId===uid)?.id;
      const undo=!editing&&manualOptions?.allowUndo&&uid&&own&&warmOrdinaryOwnTransaction(transaction,uid,own)&&warmOrdinaryCategory(transaction.category,categories)&&!matchesWarmObligation(transaction,financialSettings.mandatoryExpenses)&&!matchesWarmObligation(transaction,financialSettings.personalMandatoryExpenses)?{scope:initiatingScope,familyId,uid,memberId:own,personalPolicy:householdPersonal,snapshot:transaction,createdAt:Date.now()}:undefined;
      warmStatus.publish('success',editing?'Изменения сохранены':repeatSource?'Повторная операция сохранена':'Операция сохранена',undo);
    }

    if(warmScopeRef.current!==initiatingScope)return; // A confirmed old-scope write must not patch the new view.
    // Firestore goal snapshots now carry authoritative balances after an atomic write.
    if (editing) {
      setTransactions(prev => prev.map(t => t.id === editing.id ? transaction : t));
      setSelectedTx(null);
    } else {
      setTransactions(prev => reconcileConfirmedTransaction(prev,transaction));
    }
  };

  const handleWarmUndo=async()=>{
    const offer=warmStatus.getUndo();if(!offer||undoPendingRef.current||!isOnline||financialDataStatus!=='ready')return;const {token,remaining}=offer;
    undoPendingRef.current=true;setUndoBusy(true);const scope=warmScopeRef.current;const current=()=>{if(warmScopeRef.current!==scope||scope!==token.scope||Date.now()-token.createdAt>=30000)throw new Error('Возможность отмены истекла');};
    warmStatus.publish('pending','Отменяем запись…',token,remaining);
    try{const outcome=await undoConfirmedManualOperation(token,current);if(warmScopeRef.current!==scope)return;
      if(outcome==='deleted'){setTransactions(prev=>prev.filter(t=>t.id!==token.snapshot.id));warmStatus.publish('success','Запись отменена',undefined,undefined,'remove');}
      else if(outcome==='missing')warmStatus.publish('cancel','Запись уже отсутствует');else warmStatus.publish('error','Запись изменилась. Отмена недоступна');
    }catch(error){if(warmScopeRef.current===scope)warmStatus.publish('error',String((error as {code?:string})?.code).includes('permission-denied')?'Отмена отклонена':'Отмена не подтверждена',Date.now()-token.createdAt<30000?token:undefined,remaining);}
    finally{undoPendingRef.current=false;setUndoBusy(false);}
  };

  const handleLearnRule = async (rule: LearnedRule) => {
    try {
      if (!familyId) throw new Error('Семья ещё не готова');
      if (!rule.keyword?.trim()) throw new Error('Нельзя сохранить пустое правило');
      // Do not report a learned rule as saved when Firestore rejected it.
      await setLearnedRules(prev => prev.some(r => r.id === rule.id) ? prev : [...prev, rule]);

      const keyword = rule.keyword.trim().toLowerCase();
      let needsIndividualReview = 0;
      const changed: Transaction[] = [];
      for (const original of transactions) {
        const raw = (original.rawNote || original.note || '').toLowerCase();
        if (!raw.includes(keyword) || !isCategoryForType(rule.categoryId, categories, original.type)) continue;
        const updated = {...original,category:rule.categoryId,note:rule.cleanName || original.note};
        if (updated.category === original.category && updated.note === original.note) continue;
        // Reclassification must never secretly create, move or reverse a savings
        // transfer. Individual editing uses Firestore transaction+goal handling.
        if (isSavingsTransfer(original) || isSavingsTransfer(updated) ||
            learnedRuleChangesSavings(original, updated)) {
          needsIndividualReview++;
          continue;
        }
        changed.push(updated);
      }
      if (changed.length) {
        await updateItemsBatch(familyId, 'transactions', changed);
        const ids = new Map(changed.map(tx=>[tx.id,tx]));
        setTransactions(prev=>prev.map(tx=>ids.get(tx.id)||tx));
      }
      if (needsIndividualReview) toast.warning(
        `Правило сохранено. ${needsIndividualReview} переводов в накопления оставлены для отдельного редактирования.`
      );
      toast.success(`Правило сохранено. Обновлено обычных операций: ${changed.length}`);
    } catch (error) {
      console.error('Failed to learn bank category rule',error);
      toast.error('Правило не сохранено полностью. Проверьте соединение и повторите.');
    }
  };

  const feedOwner=members.find(m=>m.userId===user?.uid)?.id;
  const canFeedRepeat=(row:Transaction)=>Boolean(familyId&&user?.uid&&feedOwner&&financialDataStatus==='ready'&&navigator.onLine&&!settings.privacyMode&&warmRepeatEligible(row,user.uid,feedOwner,categories,financialSettings.mandatoryExpenses,financialSettings.personalMandatoryExpenses));
  const canFeedDelete=(row:Transaction)=>Boolean(canFeedRepeat(row)&&user?.uid&&feedOwner&&warmOrdinaryOwnTransaction(row,user.uid,feedOwner));
  const openFeedAction=(row:Transaction,kind:'repeat'|'delete')=>{
    const current=transactions.find(t=>t.id===row.id);
    if(!current||!sameWarmRow(row,current)||!(kind==='repeat'?canFeedRepeat(current):canFeedDelete(current))){toast.error('Операция недоступна или изменилась');return;}
    setIslandOrigin(null);setNewTransactionDate(kind==='repeat'?new Date():null);
    setRepeatSource(kind==='repeat'?current:null);setFeedDeleteSource(kind==='delete'?current:null);
    setSelectedTx(kind==='delete'?current:null);setIsAddModalOpen(true);
  };
  const handleEditTransaction = (tx: Transaction) => { setRepeatSource(null);setFeedDeleteSource(null);setIslandOrigin(null);setNewTransactionDate(null);setSelectedTx(tx); setIsAddModalOpen(true); };

  const pendingMandatoryPaid=useRef(new Set<string>());
  const handleToggleMandatoryPaid = async (expenseId: string) => {
    const initiatingScope=warmScopeRef.current;
    if(pendingMandatoryPaid.current.has(expenseId))return;
    const monthKey = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`;
    const monthIds = financialSettings.manualPaidExpenses?.[monthKey] || [];
    const paid = !monthIds.includes(expenseId);
    const nextMonthIds = paid ? [...monthIds, expenseId] : monthIds.filter(id => id !== expenseId);
    const bill = (financialSettings.mandatoryExpenses || []).find(item => item.id === expenseId);
    if(!bill){toast.error('Платёж недоступен');return;}
    pendingMandatoryPaid.current.add(expenseId);
    try {
      const {debtChanges,balanceRestored}=planMandatoryDebtChanges([expenseId],debts,transactions,financialSettings,currentMonth,paid);
      await updateMandatoryPaymentBundle({
        mandatoryExpenses: financialSettings.mandatoryExpenses || [],
        manualPaidExpenses: {[monthKey]: nextMonthIds}
      },debtChanges);
      if(balanceRestored===false)toast.info('Отметка снята без изменения остатка. При необходимости уточните остаток в редакторе долга.');
      if(warmScopeRef.current===initiatingScope)warmStatus.publish('success',paid?'Отметка оплаты сохранена':'Отметка оплаты снята');
    } catch (error) {
      toast.error(error instanceof Error?error.message:'Не удалось изменить отметку оплаты. Данные не сохранены.');
    } finally {pendingMandatoryPaid.current.delete(expenseId);}
  };

  const handleResetSettings = async () => {
    if(householdPersonal){
      await updateSettings({theme:DEFAULT_SETTINGS.theme,privacyMode:DEFAULT_SETTINGS.privacyMode,widgets:DEFAULT_SETTINGS.widgets,enabledTabs:DEFAULT_SETTINGS.enabledTabs,startTab:'overview'});
    }else await updateSettings(DEFAULT_SETTINGS);
    toast.success(householdPersonal?'Оформление и навигация сброшены':'Настройки сброшены к значениям по умолчанию');
  };

  const handleDeleteEvent = async (id: string, scope: 'single'|'series' = 'series') => {
      const initiatingScope=warmScopeRef.current;
      if (!familyId) throw new Error('Family is not ready: event was not deleted');
      const snapshot=selectedEvent?eventEditSnapshot.current:capturePlanEdit(events.find(ev=>ev.id===id),events);
      const source = snapshot?.source;
      const baseId = source?.seriesId || source?.id || id;
      if(scope==='single' && source && (source.seriesId || source.recurrence && source.recurrence!=='none')){
          const parent=snapshot?.record;
          if(!parent||parent.id!==baseId) throw new Error('Серия уже удалена');
          await saveFamilyPlanOccurrence(familyId,parent,source.occurrenceDate||source.date,null);
      } else {
          const old=snapshot?.record;
          if(!old||old.id!==baseId) throw new Error('Событие уже удалено');
          await deleteFamilyPlanEvent(familyId,old.id,old);
      }
      if(warmScopeRef.current===initiatingScope)warmStatus.publish('success','Событие удалено',undefined,undefined,'remove');
  };

  // Separate read-only path: never call the import handler, stage writes or send an ACK.
  const previewAlfaFile = async (file: File) => {
    if(!familyId||!user?.uid||!importSourcesReady||!settingsReady||!alfaReviewReady||!navigator.onLine||importingRef.current||importPreview)throw new Error('Дождитесь загрузки Budget и завершения текущего импорта.');
    const uid=user.uid,scope=tabScope;
    const assertScope=()=>{if(alfaScopeRef.current!==scope||auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился. Откройте просмотр заново.');};
    const memberId=resolveImportMemberId(members,uid);
    const bankAccounts=await readAlfaBankAccountSettings(familyId,uid);
    const autoSavings=bankAccounts&&isAlfaSavingsEnabled(bankAccounts.rule)?bankAccounts:undefined;
    assertScope();
    const parsed=await parseAlfaStatement(file,settings.alfaMapping,memberId,learnedRules,categories,[],undefined,true,autoSavings,bankAccounts);
    assertScope();
    const {buildAlfaPreview}=await import('./utils/alfaPreview');
    assertScope();
    return buildAlfaPreview(parsed,transactions,alfaReviewEntries.map(entry=>entry.row),categories,memberId,autoSavings);
  };

  const handleImport = async (file: File) => {
    if(importingRef.current||importPreview)return;
    setImportReport(null);setImportIssue(null);setAlfaReviewOpen(false);
    // Consume a one-file opt-in before any await. A stale browser session must not auto-confirm a later manual upload.
    const reviewRequest=(window as any).__budgetAlfaReviewRequest;
    delete (window as any).__budgetAlfaReviewRequest;
    let reviewWriteStarted=false;
    const importScope=tabScope;const initiatingWarmScope=warmScopeRef.current;
    const scopeStillCurrent=()=>alfaScopeRef.current===importScope&&auth.currentUser?.uid===user?.uid;
    const reportIfCurrent=(report:AlfaParseReport)=>{if(scopeStillCurrent())setImportReport(report);};
    importingRef.current=true;
    setIsImporting(true);
    importFileDigestRef.current = null;
    importFileRef.current = file;
    try {
        assertAlfaFileSize(file.size);
        const memberId = resolveImportMemberId(members, user?.uid);
        if(reviewRequest!==undefined){
          if(!alfaReviewReady||!importSourcesReady||!familyId||!user?.uid)throw new Error('ALFA_REVIEW_NOT_READY');
          const uid=user.uid,scope=tabScope;
          const assertScope=()=>{if(alfaScopeRef.current!==scope||auth.currentUser?.uid!==uid)throw new Error('ALFA_REVIEW_AUTH');};
          const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
          const fileSha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
          if((window as any).__budgetAlfaReviewRun!==true||reviewRequest?.fileSha256!==fileSha256||reviewRequest?.scope!==scope)throw new Error('ALFA_REVIEW_FILE_MISMATCH');
          const bankAccounts=await readAlfaBankAccountSettings(familyId,uid);
          const autoSavings=bankAccounts&&isAlfaSavingsEnabled(bankAccounts.rule)?bankAccounts:undefined;
          assertScope();
          const allRows=await parseAlfaStatement(file,settings.alfaMapping,memberId,learnedRules,categories,[],reportIfCurrent,reviewRequest.acceptEmpty===true,autoSavings,bankAccounts);
          if(allRows.length===0){
            assertScope();
            const result={fileSha256,requested:0,created:0,existing:0,queued:0,unverified:0,emptyVerified:true as const};
            assertAlfaReviewResult(result,fileSha256);
            window.dispatchEvent(new CustomEvent('budget:import-review-result',{detail:result}));
            return;
          }
          // Isolate ambiguous rows before writes. Do not block unrelated new
          // operations, and do not acknowledge the original XLSX as complete.
          const {allowed,blockedIds}=partitionAlfaFormatConflicts(allRows,[...transactions,...alfaReviewEntries.map(entry=>entry.row)]);
          const plan=planAlfaReview(allRows,categories,memberId,autoSavings);
          assertScope();
          // Preserve legacy duplicate detection. Do not turn approximate matches into
          // confirmed server IDs or create replacements merely to acknowledge a file.
          const duplicate=createAlfaDuplicateLookup(transactions);
          const candidates=plan.filter(({row})=>!blockedIds.has(row.id)&&!duplicate(row));
          reviewWriteStarted=true;
          const created=await stageAlfaReview(familyId,uid,memberId,candidates,assertScope,autoSavings);
          assertScope();
          const verified=await verifyAlfaReview(familyId,uid,memberId,allowed.map(row=>row.id),new Set(created.map(row=>row.id)),assertScope);
          const result={...verified,requested:allRows.length,unverified:verified.unverified+blockedIds.size,fileSha256};
          if(blockedIds.size)toast.warning('Возможные повторы: '+blockedIds.size+'. Эти операции не записаны, XLSX оставлен для сверки.');
          assertScope();assertAlfaReviewResult(result,fileSha256);
          setTransactions(prev=>[...created.filter(row=>!prev.some(saved=>saved.id===row.id)),...prev]);
          window.dispatchEvent(new CustomEvent('budget:import-review-result',{detail:result}));
          // The old cleanup ACK is still reserved for fully saved statements.
          if(!result.queued&&!result.unverified)window.dispatchEvent(new CustomEvent('budget:import-committed',{detail:{count:result.created,requested:result.requested,fileSha256}}));
          return;
        }
        const bankAccounts=familyId&&user?.uid?await readAlfaBankAccountSettings(familyId,user.uid):undefined;
        if(!scopeStillCurrent())return;
        const data = await parseAlfaStatement(file, settings.alfaMapping, memberId, learnedRules, categories, transactions,reportIfCurrent,false,undefined,bankAccounts);
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        if(!scopeStillCurrent())return;
        importFileDigestRef.current = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        setImportPreview(data);
    } catch (err: any) {
        if(!scopeStillCurrent())return;
        if(reviewRequest!==undefined){
          const message=err instanceof Error?err.message:'';
          const code=reviewWriteStarted?'WRITE_UNVERIFIED':err instanceof AlfaStatementRowsError?'PARSE_ROWS':message==='Новых уникальных операций не найдено.'?'EMPTY_STATEMENT':message.startsWith('Неизвестное или неоднозначное значение столбца')||message.startsWith('Не удалось определить направление операции')?'DIRECTION':message==='Не удалось прочитать файл'?'READ_ERROR':'IMPORT_BLOCKED';
          window.dispatchEvent(new CustomEvent('budget:import-review-error',{detail:{fileSha256:reviewRequest?.fileSha256,code}}));
          if(err instanceof AlfaStatementRowsError)setImportIssue(err.report);
          else toast.error('Автоимпорт остановлен. XLSX сохранён. '+(err instanceof AlfaFormatConflictError?err.message:code));
          return;
        }
        if(err instanceof AlfaStatementRowsError){setImportIssue(err.report);return;}
        if (err?.message === 'Новых уникальных операций не найдено.' && familyId) {
          try {
            const memberId = resolveImportMemberId(members, user?.uid);
            const allRows = await parseAlfaStatement(file, settings.alfaMapping, memberId, learnedRules, categories, []);
            if (await areAlfaItemsSavedOnServer(familyId, allRows.map(row => row.id), memberId)) {
              const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
              const fileSha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
              if(!scopeStillCurrent())return;
              window.dispatchEvent(new CustomEvent('budget:import-committed', {
                detail: { count: 0, requested: allRows.length, fileSha256 }
              }));
              toast.info('Все операции этой выписки уже сохранены');
              return;
            }
          } catch (verificationError) {
            console.error('Alfa statement verification failed:', verificationError);
          }
        }
        toast.error(err.message || "Ошибка чтения");
    } finally { importingRef.current=false;setIsImporting(false); }
  };

  const handleMoveToPantry = async (item: ShoppingItem) => {
      if (!familyId) throw new Error('Family is not ready: item was not moved');
      const pantryItem: PantryItem = { id: generateUniqueId(), title: item.title, amount: item.amount || '1', unit: item.unit, category: item.category, addedDate: new Date().toISOString() };
      await moveShoppingToPantry(familyId, item.id, pantryItem);
      setShoppingItems(prev => prev.filter(i => i.id !== item.id));
      // Pantry is updated through the Firestore subscription after the batch commits.
  };

  // Robust Telegram Sender with Offline Queueing support
  const sendTelegramMessage = async (
    text: string, 
    messageIdToEdit?: number, 
    tag?: 'shopping' | 'event' | 'transaction'
  ) => {
    const config = {
      botToken: settings.telegramBotToken,
      chatId: settings.telegramChatId,
      apiUrl: settings.telegramApiUrl,
    };

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (isOffline) {
      if (config.botToken && config.chatId) {
        await enqueueTelegramMessage({ config, text, messageIdToEdit, tag, parseMode: 'Markdown' });
        toast.info('Нет сети. Сообщение добавлено в очередь и будет отправлено при подключении.');
      }
      return { success: false, code: 'NETWORK_BLOCKED' as const, error: 'Офлайн: сохранено в очередь' };
    }

    const result = await dispatchTelegramMessage({
      config,
      text,
      messageIdToEdit,
      parseMode: 'Markdown',
    });

    if ('code' in result && (result.code === 'NETWORK_TIMEOUT' || result.code === 'NETWORK_BLOCKED')) {
      if (config.botToken && config.chatId) {
        await enqueueTelegramMessage({ config, text, messageIdToEdit, tag, parseMode: 'Markdown' });
        toast.info('Сбой сети. Сообщение добавлено в очередь и будет отправлено при появлении связи.');
      }
    }

    return result;
  };

  const shoppingTelegramConfig=useMemo(()=>({botToken:settings.telegramBotToken,chatId:settings.telegramChatId,apiUrl:settings.telegramApiUrl}),[settings.telegramBotToken,settings.telegramChatId,settings.telegramApiUrl]);
  const shoppingTelegramReady=Boolean(familyId&&user?.uid&&!isAuthLoading&&settingsReady&&workspaceStatuses.shopping==='ready');
  const shoppingTelegramBinding=settings.telegramState?.binding;
  const shoppingTelegramId=settings.telegramState?.lastShoppingMessageId;
  const handleSendShoppingToTelegram = async (_itemsListToUse?: ShoppingItem[]) => {
    const initiatingScope=warmScopeRef.current;
    if(!shoppingTelegramReady||!familyId||!user?.uid){toast.error('Дождитесь загрузки списка и настроек Telegram.');return false;}
    const loading=toast.loading('Синхронизация списка с Telegram…');
    const result=await syncShoppingTelegram(familyId,user.uid,shoppingTelegramConfig,true).catch(()=>({status:'failed' as const,error:'Не удалось синхронизировать список'}));
    toast.dismiss(loading);
    if(result.status==='sent'||result.status==='edited'){
      toast.success(result.status==='sent'?'Список отправлен. Автообновление включено.':'Список в Telegram обновлён.');
      if(warmScopeRef.current===initiatingScope)warmStatus.publish('success',result.status==='sent'?'Список отправлен в Telegram':'Список обновлён в Telegram');
      return true;
    }
    toast.error(result.error||(result.status==='offline'?'Нет интернета. Повторите первую отправку после подключения.':result.status==='busy'?'Список уже синхронизируется. Повторите чуть позже.':'Настройте Telegram и повторите отправку.'));
    return false;
  };
  useEffect(()=>{
    if(!shoppingTelegramReady||!familyId||!user?.uid||!shoppingTelegramBinding||!shoppingTelegramId)return;
    const uid=user.uid, fid=familyId;
    let disposed=false, timer:ReturnType<typeof setTimeout>|undefined, retries=0;
    const schedule=(delay=1200)=>{if(timer)clearTimeout(timer);timer=setTimeout(run,delay);};
    const run=async()=>{
      if(disposed||!navigator.onLine)return;
      const result=await syncShoppingTelegram(fid,uid,shoppingTelegramConfig,false).catch(()=>({status:'failed' as const}));
      if(disposed)return;
      if(result.status==='busy'&&retries<6)schedule(2000*2**retries++);
      if(result.status==='failed')toast.error('Не удалось обновить список в Telegram. Для повторной попытки нажмите кнопку отправки.');
    };
    const online=()=>{retries=0;schedule();};
    let signature:string|undefined;
    const stop=subscribeToWorkspaceCollection(fid,'shopping',(items,metadata)=>{
      if(disposed||metadata.fromCache||metadata.hasPendingWrites)return;
      const next=JSON.stringify(items.map(i=>[i.id,i.title,i.amount,i.unit,Boolean(i.completed)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
      if(next===signature)return;
      signature=next;retries=0;schedule();
    },()=>{});
    window.addEventListener('online',online);
    return ()=>{disposed=true;stop();if(timer)clearTimeout(timer);window.removeEventListener('online',online);};
  },[shoppingTelegramReady,familyId,user?.uid,shoppingTelegramConfig,shoppingTelegramBinding,shoppingTelegramId,settings.shoppingTemplate]);

  const handleSendEventToTelegram = async (event: FamilyEvent) => {
      // Use richer default template and include {description} for flexibility
      const template = settings.eventTemplate || `📅 *{title}*\n\n🕒 {date} {time}\n📝 {description}\n\n👥 Участники: {members}\n📋 Чек-лист: {checklist}`;
      
      const memberNames = (event.memberIds || [])
          .map(id => members.find(m => m.id === id)?.name)
          .filter(Boolean)
          .join(', ');
          
      const checklistStr = (event.checklist || [])
          .filter(i => i.text && i.text.trim() !== '')
          .map(i => `• ${i.text} ${i.completed ? '✅' : ''}`)
          .join('\n');

      const dateStr = new Date(event.date).toLocaleDateString('ru-RU');

      const formatReminderMinutes = (m: number) => {
        if (m < 60) return `${m} мин`;
        if (m % 1440 === 0) {
          const d = m / 1440;
          return d === 1 ? '1 день' : d >= 2 && d <= 4 ? `${d} дня` : `${d} дн.`;
        }
        if (m % 60 === 0) {
          const h = m / 60;
          return h === 1 ? '1 час' : h >= 2 && h <= 4 ? `${h} часа` : `${h} ч`;
        }
        return `${Math.floor(m / 60)} ч ${m % 60} мин`;
      };

      const remindersStr = (event.reminders && event.reminders.length > 0)
        ? event.reminders.map(r => `за ${formatReminderMinutes(r)}`).join(', ')
        : '';

      // Comprehensive Data Map
      const dataMap: Record<string, string> = {
          '{title}': event.title,
          '{date}': dateStr,
          '{time}': event.time,
          '{duration}': (event.duration || 1).toString(),
          '{desc}': event.description || '', // Legacy support
          '{description}': event.description || '', // Robust support
          '{members}': memberNames, 
          '{checklist}': checklistStr,
          '{reminders}': remindersStr
      };

      let text = template;

      // 1. Line Removal Logic for empty optional fields
      // Fields that, if empty, should cause their line to be removed
      const optionalFields = ['{desc}', '{description}', '{members}', '{checklist}', '{reminders}'];

      optionalFields.forEach(field => {
          const val = dataMap[field];
          // Aggressive check for empty content (null, undefined, whitespace)
          if (!val || String(val).trim() === '') {
              // Remove the entire line containing this field
              // Escape curly braces for RegExp
              const safeField = field.replace('{', '\\{').replace('}', '\\}');
              // Matches the whole line including the placeholder
              const lineRegex = new RegExp(`^.*${safeField}.*(\\r?\\n|$)`, 'gm');
              text = text.replace(lineRegex, '');
          }
      });

      // 2. Standard Replacement
      Object.entries(dataMap).forEach(([key, value]) => {
          // Replace all occurrences
          text = text.split(key).join(value);
      });

      // 3. Cleanup extra newlines
      text = text.replace(/\n{3,}/g, '\n\n').trim();

      const loadingToast = toast.loading('Отправка события...');
      const result = await sendTelegramMessage(text, undefined, 'event');
      toast.dismiss(loadingToast);

      if (result.success) {
          toast.success("Событие отправлено в Telegram!");
          return true;
      } else {
          toast.error(('error' in result ? result.error : null) || "Не удалось отправить событие в Telegram.");
          return false;
      }
  };

  const handleSaveEvent = async (e: FamilyEvent) => {
      const initiatingScope=warmScopeRef.current;
      if (!familyId) throw new Error('Family is not ready: event was not saved');
      const expected=eventEditSnapshot.current?.record??null;
      if(e.seriesId){
          const parent=expected;
          if(!parent||parent.id!==e.seriesId)throw new Error('Серия удалена');
          await saveFamilyPlanOccurrence(familyId,parent,e.occurrenceDate||e.date,e);
      }else{
          if(expected&&expected.id!==e.id)throw new Error('Выбранная запись изменилась');
          await saveFamilyPlanEvent(familyId,e,expected);
      }
      // Firestore subscription updates the list only after server acknowledgement.
      if(warmScopeRef.current!==initiatingScope)return;
      setIsAddEventModalOpen(false);
      if (settings.autoSendEventsToTelegram) void handleSendEventToTelegram(e);
      toast.success('Событие сохранено');if(warmScopeRef.current===initiatingScope)warmStatus.publish('success','Событие сохранено');
  };

  const handleDeleteTransactionsByPeriod = async (startDate: string, endDate: string) => {
      if (!startDate || !endDate || startDate>endDate) throw new Error('Некорректный период');
      const start = new Date(startDate+'T00:00:00');
      const end = new Date(endDate+'T23:59:59.999');
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw new Error('Некорректные даты');
      
      const startTime = start.getTime();
      const endTime = end.getTime();
      
      const toDelete = transactions.filter(t => {
          const tDate = new Date(t.date).getTime();
          return tDate >= startTime && tDate <= endTime;
      });

      if (toDelete.length === 0) {
          toast.info("Нет операций за этот период");
          return;
      }

      const ids = toDelete.map(t => t.id);
      if (!familyId) throw new Error('Family is not ready: transactions were not deleted');
      // Deleting a savings transfer without adjusting its goal would corrupt balances.
      assertBulkDeleteSafe(transactions,ids);
      await deleteItemsBatch(familyId, 'transactions', ids);
      setTransactions(prev => prev.filter(t => !ids.includes(t.id)));
      toast.success(`Удалено ${ids.length} операций`);
  };

  const readReconciliation=async(file:File)=>{
      reconcileStatementRef.current=null;
      if(!familyId||!user?.uid||!importSourcesReady||!alfaReviewReady||importingRef.current||importPreview||!navigator.onLine)throw new Error('Дождитесь синхронизации и завершения импорта.');
      if(!/\.xlsx$/i.test(file.name))throw new Error('Нужна выписка XLSX.');
      assertAlfaFileSize(file.size);
      const scope=tabScope,fid=familyId,uid=user.uid,memberId=resolveImportMemberId(members,uid);
      const assertScope=()=>{if(alfaScopeRef.current!==scope||auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился.');};
      const rows=await parseAlfaStatement(file,settings.alfaMapping,memberId,learnedRules,categories,[]);
      const saved=await readAlfaReconcileRows(fid,uid,memberId,assertScope);
      const report=planAlfaStatementReconcile(rows,saved,memberId);
      assertScope();reconcileStatementRef.current={scope,fid,uid,memberId,rows};
      return report;
  };
  const applyReconciliation=async(choices:AlfaReconcileChoice[])=>{
      const session=reconcileStatementRef.current;
      reconcileStatementRef.current=null;
      if(!session||!familyId||!user?.uid||!importSourcesReady||!alfaReviewReady||importingRef.current||importPreview||!navigator.onLine||session.fid!==familyId||session.uid!==user.uid||session.memberId!==resolveImportMemberId(members,user.uid))throw new Error('Состояние изменилось. Загрузите выписку заново.');
      const assertScope=()=>{if(alfaScopeRef.current!==session.scope||auth.currentUser?.uid!==session.uid)throw new Error('Аккаунт изменился.');};
      // Prevent a concurrent importer from the same tab during the cleanup.
      importingRef.current=true;
      try{
        const count=await commitAlfaReconcile(session.fid,session.uid,session.memberId,session.rows,choices,assertScope);
        assertScope();
        // The server-confirmed subscription updates history; no optimistic deletes.
        return count;
      }finally{importingRef.current=false;}
  };
  const handleBatchDelete = async (ids: string[]): Promise<boolean> => {
      if (!familyId) {
        toast.error('Семья ещё не подключена');
        return false;
      }
      try {
        if (ids.some(id=>!transactions.some(t=>t.id===id))) throw new Error('Операция недоступна');
        assertBulkDeleteSafe(transactions,ids);
        await deleteItemsBatch(familyId, 'transactions', ids);
        setTransactions(prev => prev.filter(t => !ids.includes(t.id)));
        toast.success(`Удалено ${ids.length} записей`);
        return true;
      } catch(error) {
        toast.error(transactionDeleteError(error));
        return false;
      }
  };

  const handleGoalSave = async (goal: SavingsGoal) => {
      if(!familyId||!user?.uid||!navigator.onLine||financialDataStatus!=='ready')throw new Error('Дождитесь подключения и синхронизации бюджета');
      const owner = members.find(m => m.userId && m.userId === user?.uid)?.id;
      if (!owner || (householdPersonal && editingGoal && editingGoal.memberId !== owner))
          throw new Error('В личном режиме доступны только собственные цели');
      if (editingGoal) {
          await updateSavingsGoalDetails(familyId,user.uid,editingGoal,goal,householdPersonal?owner:undefined);
      } else {
          await addItem(familyId, 'goals', {...goal,memberId:owner});
      }
      // The confirmed subscription, not a local stale draft, owns goal balances.
      setIsGoalModalOpen(false);
      setEditingGoal(null);
  };

  const handleGoalDelete = async (id: string) => {
      if (!goals.some(g=>g.id===id)) throw new Error('Цель недоступна');
      if(!familyId||!user?.uid||!navigator.onLine||financialDataStatus!=='ready')throw new Error('Дождитесь подключения и синхронизации бюджета');
      assertGoalDeletionSafe(id,transactions);
      const own=members.find(m=>m.userId&&m.userId===user?.uid)?.id;
      if(householdPersonal&&!own)throw new Error('Личный профиль не подтверждён');
      await deleteUnlinkedSavingsGoal(familyId,id,householdPersonal?own:undefined);
      setIsGoalModalOpen(false);
      setEditingGoal(null);
      toast.success('Цель удалена');
  };

  const pendingReviewCount = pendingAlfaReview.length;
  const reviewCanOpen = alfaReviewReady && importSourcesReady && !isImporting && !importPreview;

  const activeShoppingCount = useMemo(() => {
    return (shoppingItems || []).filter(i => !i.completed).length;
  }, [shoppingItems]);

  if (isAuthLoading) return <TerraSplash slow={showSlowLoadFallback} />;
  if(user&&!familyId&&!isOfflineMode)return <TerraSplash failed onLogout={()=>void logout()} />;
  if (!user) return <LoginScreen installedApp={installedApp} />;
  if (pinMode === 'unlock') return <Suspense fallback={null}><PinScreen mode="unlock" savedPin={settings.pinCode} onSuccess={() => setPinMode(null)} onForgot={() => logout()} /></Suspense>;

  return (
    <PendingReviewCountContext.Provider value={pendingReviewCount}>
    <div data-terra-shell data-keyboard-open={mobileViewport.keyboardOpen?'true':'false'} style={mobileViewport.height===null?undefined:{height:mobileViewport.height}} className="terra-shell h-[100dvh] w-full bg-[var(--terra-canvas)] text-[var(--terra-ink)] flex flex-col overflow-hidden font-sans relative selection:bg-primary/20 selection:text-primary-dark">
      <TerraToaster scope={JSON.stringify([tabScope,activeTab])} theme={resolvedTheme === 'dark' ? 'dark' : 'light'} />

      <header className="warm-desktop-utility" aria-label="Контекст приложения"><span>Terra</span><div><WarmSoundToggle/>
        <button type="button" onClick={()=>setIsAIChatOpen(true)} title="AI Ассистент" aria-label="AI Ассистент" className={ICON_ACTION+' '+TOOLBAR_ACTION_QUIET}><Sparkles size={18} aria-hidden="true"/></button>
        <TerraNotificationButton onClick={()=>setShowNotifications(true)} descriptionId="terra-desktop-unread-count"/>
        <TerraSettingsButton onClick={()=>setIsSettingsOpen(true)} desktop/>
      </div></header>

      {/* Main Content Area */}
      <main 
        ref={mainRef} 
        className="flex-1 min-h-0 flex flex-col min-w-0 bg-[var(--terra-canvas)] overflow-hidden relative"
      >
        {/* Offline Alert Banner */}
        {!isOnline && (
          <div className="bg-[var(--terra-offline-soft)] text-[var(--terra-offline-text)] text-sm font-semibold px-4 py-2 flex items-center justify-center gap-2 shrink-0 z-30">
            <WifiOff size={15} />
            <span>Нет сети. Сохранение изменений на сервере не подтверждено</span>
          </div>
        )}

        {importIssue&&<section role="alert" className="shrink-0 max-h-[35dvh] overflow-y-auto px-4 py-3 bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)] text-sm">
          <div className="flex items-center justify-between gap-3"><strong>Импорт не начат: ошибки в выписке</strong><button type="button" className="min-h-[44px] px-3 rounded-xl bg-[var(--terra-surface)]" onClick={()=>setImportIssue(null)}>Закрыть</button></div>
          <p>Строк операций: {importIssue.operationRows}. Ошибок: {importIssue.errors.length}. Исправьте файл и загрузите снова. Исходная выписка не подтверждена для удаления.</p>
          <ul className="mt-2 list-disc pl-5">{importIssue.errors.map((issue,index)=><li key={index}>{issue.sheet}, строка {issue.row}: {issue.reason}</li>)}</ul>
        </section>}
        {(activeTab==='overview'||activeTab==='budget')&&pendingAlfaReview.length>0&&<section className="shrink-0 px-4 py-2 border-b border-[var(--terra-border)] bg-[var(--terra-surface)]" aria-label="Операции на разбор"><button type="button" data-testid="alfa-review-open" disabled={!importSourcesReady||isImporting||!!importPreview} onClick={openAlfaReview} className="inline-flex max-w-full min-h-[44px] items-center justify-between gap-3 px-3 rounded-xl bg-[var(--terra-pending-soft)] text-[var(--terra-pending-text)] text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><span>На разбор: {pendingAlfaReview.length}</span><span aria-hidden="true">›</span></button></section>}
        {isImporting&&<div role="status" className="shrink-0 px-4 py-2 text-sm bg-[var(--terra-pending-soft)] text-[var(--terra-pending-text)]">Чтение выписки…</div>}
        <div className="w-full flex-1 min-h-0 flex flex-col overflow-hidden">
            <div key={tabScope+'-overview'} data-tab-panel="overview" className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'overview' ? 'flex' : 'hidden'}`}>
                {financialDataStatus!=='ready'?<FinancialDataState status={financialDataStatus} onRetry={retryFinancialData} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>:<TerraOverview 
                    onOpenNotifications={()=>setShowNotifications(true)}
                    onOpenAddModal={()=>{setIslandOrigin(null);setNewTransactionDate(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
                    onOpenAddModalForDate={date=>{setIslandOrigin(null);setNewTransactionDate(date);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
                    onAddCategory={handleAddCategory}
                    onOpenAIChat={() => setIsAIChatOpen(true)}
                    onOpenSettings={() => setIsSettingsOpen(true)}
                    onEditTransaction={handleEditTransaction}
                    onNavigateTab={navigateMenu}
                    onDrillDown={(catId) => setDrillDownState({ categoryId: catId })}
                    onEditMandatoryExpense={(expense) => {
                        mandatoryEditSnapshot.current={settings:financialSettings,debts};
                        setSelectedMandatoryExpense(financialSettings.mandatoryExpenses.find(item=>item.id===expense.id)??expense);
                        setIsMandatoryModalOpen(true);
                    }}
                    currentMonth={currentMonth}
                    onMonthChange={setCurrentMonth}
                    onOpenAddEventModal={() => {
                        eventEditSnapshot.current=capturePlanEdit(null,events);setSelectedEvent(null);
                        setIsAddEventModalOpen(true);
                    }}
                    onEditEvent={(ev) => {
                        try{eventEditSnapshot.current=capturePlanEdit(ev,events);setSelectedEvent(ev);setIsAddEventModalOpen(true);}catch(error){toast.error(error instanceof Error?error.message:'Событие недоступно');}
                    }}
                />}
            </div>
            
            <div key={tabScope+'-budget'} data-tab-panel="budget" className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'budget' ? 'flex' : 'hidden'}`}>
                {mountTab('budget') && <Suspense fallback={<TabLoading/>}>
                  {financialDataStatus!=='ready'?<FinancialDataState status={financialDataStatus} onRetry={retryFinancialData} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>:<TerraBudget
                    onOpenNotifications={()=>setShowNotifications(true)}
                    key={householdPersonal?'private-budget':personalDisplayOnly?'personal-display':'joint-budget'}
                    transactions={displayTransactions}
                    categories={categories}
                    members={displayMembers}
                    mandatoryExpenses={displaySettings.mandatoryExpenses || []}
                    settings={displaySettings}
                    currentMonth={currentMonth}
                    onMonthChange={setCurrentMonth}
                    onEditTransaction={handleEditTransaction}
                    onOpenAddModal={()=>{setIslandOrigin(null);setNewTransactionDate(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
                    onOpenAddModalForDate={date=>{setIslandOrigin(null);setNewTransactionDate(date);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
                    onOpenSettings={() => setIsSettingsOpen(true)}
                    onAddCategory={handleAddCategory}
                    onOpenTrainModal={() => setDrillDownState({ categoryId: 'other' })}
                    onImportClick={() => {if(!importingRef.current)document.getElementById('import-input')?.click();}}
                    onPreviewAlfaFile={previewAlfaFile}
                    onToggleMandatoryPaid={handleToggleMandatoryPaid}
                    onSelectCategory={(catId,memberId) => setDrillDownState({ categoryId: catId, budgetMemberId:memberId,budgetMonthScope:true })}
                    onAddMandatoryExpense={() => {
                        mandatoryEditSnapshot.current={settings:financialSettings,debts};
                        setSelectedMandatoryExpense(null);
                        setIsMandatoryModalOpen(true);
                    }}
                    onEditMandatoryExpense={(expense) => {
                        mandatoryEditSnapshot.current={settings:financialSettings,debts};
                        setSelectedMandatoryExpense(financialSettings.mandatoryExpenses.find(item=>item.id===expense.id)??expense);
                        setIsMandatoryModalOpen(true);
                    }}
                    onQuickAddTransaction={async (title, amount, date, memberId, categoryId) => {
                        const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                        try {
                            const selectedCategory = categories.find(category => category.id === categoryId);
                            if (categoryId !== 'other' && (!selectedCategory || selectedCategory.transactionType === 'income')) {
                                throw new Error('Выбранная категория недоступна для расходов');
                            }
                            await handleTransactionSubmit({
                                amount,
                                type: 'expense',
                                category: categoryId,
                                memberId,
                                note: title,
                                date: dateStr
                            });
                            toast.success(`Операция "${title}" добавлена на ${amount.toLocaleString('ru-RU')} ₽`);
                            return true;
                        } catch (error) {
                            console.error('Quick transaction save failed:', error);
                            toast.error('Не удалось сохранить операцию');
                            return false;
                        }
                    }}
                />}
                </Suspense>}

            </div>
            
            <div key={tabScope+'-plans'} data-tab-panel="plans" className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'plans' ? 'flex' : 'hidden'}`}>
              {workspaceStatuses.plans!=='ready'?<FinancialDataState status={workspaceStatuses.plans} section="планы" onRetry={retryWorkspace} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>:<FamilyPlans 
                events={events} 
                focusEvent={notificationFocusEvent}
                setEvents={setEvents} 
                settings={settings} 
                members={members} 
                onSendToTelegram={handleSendEventToTelegram} 
                onDeleteEvent={handleDeleteEvent}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onOpenNotifications={() => setShowNotifications(true)}
                onOpenBudget={() => setActiveTab('budget')}
              />}
            </div>

            <div key={tabScope+'-shopping'} data-tab-panel="shopping" className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'shopping' ? 'flex' : 'hidden'}`}>
              {mountTab('shopping') && <Suspense fallback={<TabLoading/>}>
                  {workspaceStatuses.shopping!=='ready'?<FinancialDataState status={workspaceStatuses.shopping} section="покупки" onRetry={retryWorkspace} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>:<ShoppingList 
                items={shoppingItems} 
                setItems={setShoppingItems} 
                settings={settings} 
                members={members} 
                onMoveToPantry={handleMoveToPantry} 
                onSendToTelegram={handleSendShoppingToTelegram}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onOpenNotifications={()=>setShowNotifications(true)}
              />}
                </Suspense>}

            </div>

            <div key={tabScope+'-chat'} data-tab-panel="chat" className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'chat' ? 'flex' : 'hidden'}`}>
              {mountTab('chat') && <Suspense fallback={<TabLoading/>}>
                  <FamilyChat active={activeTab==='chat'} onOpenSettings={()=>setIsSettingsOpen(true)} onOpenNotifications={()=>setShowNotifications(true)} />
                </Suspense>}

            </div>

            <div key={tabScope+'-services'} data-tab-panel="services" className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'services' ? 'flex' : 'hidden'}`}>
              {mountTab('services') && <Suspense fallback={<TabLoading/>}>
                  <ServicesHub 
                onOpenNotifications={()=>setShowNotifications(true)}
                initialService={targetService}
                onDebtPaymentConfirmed={paid=>{if(warmScopeRef.current===warmScope)warmStatus.publish("success",paid?"Отметка оплаты долга сохранена":"Отметка оплаты снята");}}
                onClearService={() => setTargetService(null)} 
                onNavigateHome={() => setActiveTab('overview')}
                onOpenSettings={() => setIsSettingsOpen(true)}
              />
                </Suspense>}

            </div>
        </div>
      </main>

      <WarmIslandNavigation visibleTabs={visibleTabIds} activeTab={activeTab} shoppingCount={activeShoppingCount} keyboardOpen={mobileViewport.keyboardOpen} operationOpen={isAddModalOpen&&islandOrigin!==null} onNavigate={navigateMenu}
        onAdd={origin=>{warmStatus.clear();setIslandOrigin(origin);setNewTransactionDate(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
        status={warmStatus.status} onPauseStatus={warmStatus.setPaused} onDismissStatus={warmStatus.clear} onUndo={handleWarmUndo} undoEnabled={Boolean(warmStatus.status?.undo)&&!undoBusy&&isOnline&&financialDataStatus==='ready'}
        onSmart={()=>{warmStatus.clear();setIslandAiMode('smart');setIsAIChatOpen(true);}} onVoice={()=>{warmStatus.clear();setIslandAiMode('voice');setIsAIChatOpen(true);}} voiceAvailable={Boolean((window as any).SpeechRecognition||(window as any).webkitSpeechRecognition)}
        onReceipt={()=>{warmStatus.clear();setTargetService('receipts');setActiveTab('services');}} onBarcode={()=>{warmStatus.clear();setTargetService('wallet');setActiveTab('services');}} onEvent={()=>{warmStatus.clear();eventEditSnapshot.current=capturePlanEdit(null,events);setSelectedEvent(null);setIsAddEventModalOpen(true);}} onImport={()=>{warmStatus.clear();if(!importingRef.current)document.getElementById('import-input')?.click();}}
        financeReady={financialDataStatus==='ready'}
        onFeed={()=>setDrillDownState({categoryId:'all',initialView:'inspector'})}
        onFlows={()=>setDrillDownState({categoryId:'all',initialView:'analytics'})}/>

      <Suspense fallback={null}>
        <AnimatePresence>
            {isAddModalOpen && !(settings.privacyMode&&(repeatSource||feedDeleteSource)) && <AddTransactionModal
                key={repeatSource?`repeat-tx-${repeatSource.id}`:selectedTx ? `edit-tx-${selectedTx.id}` : 'add-tx-modal'}
                islandOrigin={islandOrigin??undefined}
                onDiscard={()=>warmStatus.publish('cancel','Ввод отменён')}
                onClose={() => { const wasIsland=Boolean(islandOrigin);setIsAddModalOpen(false); setIslandOrigin(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setNewTransactionDate(null);if(wasIsland)requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('[data-testid=warm-island-add]')?.focus({preventScroll:true})); }}
                onSubmit={handleTransactionSubmit} 
                settings={personalDisplayOnly?{...financialSettings,mandatoryExpenses:displaySettings.mandatoryExpenses}:financialSettings}
                savingsScope={financialDataStatus==='ready'&&displaySettings.savingsAccountOpening?(householdPersonal||personalDisplayOnly?'personal':'shared'):undefined}
                members={householdPersonal||personalDisplayOnly?displayMembers:members} 
                categories={categories} 
                learnedRules={learnedRules}
                initialTransaction={selectedTx} repeatSource={repeatSource} initialDeleteRequested={Boolean(feedDeleteSource)} initialDate={newTransactionDate??undefined}
                onLearnRule={handleLearnRule} 
                onAddCategory={handleAddCategory} 
                transactions={personalDisplayOnly?displayTransactions:transactions} 
                onDelete={async (id) => { 
                  const initiatingScope=warmScopeRef.current;
                  if (!familyId) throw new Error('Семейное пространство не загружено. Удаление не выполнено.');
                  // A second family device may have already removed the selected row.
                  // The selected editor is reset on a family/account/policy change.
                  const transactionToDelete = transactions.find(t => t.id === id) || (selectedTx?.id===id?selectedTx:null);
                  if (!transactionToDelete) throw new Error('Операция недоступна');
                  let updatedSavings: ReturnType<typeof applySavingsTransferToGoals> | null = null;
                  if (transactionToDelete && isGoalSavingsTransfer(transactionToDelete) && goals.length > 0) {
                    updatedSavings = applySavingsTransferToGoals(
                      goals,
                      transactionToDelete.amount,
                      transactionToDelete.type !== 'expense',
                      transactionToDelete.linkedGoalId
                    );
                  }
                  let deleted:boolean;
                  if(feedDeleteSource){
                    const snapshot=feedDeleteSource,uid=user?.uid,memberId=feedOwner;
                    if(id!==snapshot.id||!uid||!memberId||!canFeedDelete(snapshot))throw new Error('Операция недоступна');
                    const assertCurrent=()=>{if(warmScopeRef.current!==initiatingScope||auth.currentUser?.uid!==uid||!navigator.onLine)throw new Error('Аккаунт или режим изменился');};
                    setPendingFeedDelete(snapshot);
                    let outcome:'deleted'|'missing'|'conflict';
                    try{outcome=await undoConfirmedManualOperation({scope:initiatingScope,familyId,uid,memberId,personalPolicy:householdPersonal,snapshot,createdAt:Date.now()},assertCurrent);}catch(error){setPendingFeedDelete(null);throw error;}
                    if(outcome==='conflict'){setPendingFeedDelete(null);throw new Error('Операция изменилась. Откройте её заново.');}
                    deleted=outcome==='deleted';
                    if(deleted&&warmScopeRef.current===initiatingScope)setConfirmedFeedDeletes(prev=>[...prev,id].slice(-30));
                  }else deleted=await deleteTransactionWithGoal(familyId, id, updatedSavings?.affectedGoal);
                  if(warmScopeRef.current!==initiatingScope)return;
                  setPendingFeedDelete(null);setFeedDeleteSource(null);setRepeatSource(null);
                  // Firestore snapshots reconcile goals after the delete.
                  setTransactions(prev => prev.filter(t => t.id !== id));
                  setIsAddModalOpen(false);
                  setSelectedTx(null);
                  toast.success(deleted?'Операция удалена':'Операция уже удалена');
                  if(warmScopeRef.current===initiatingScope)warmStatus.publish(deleted?'success':'cancel',deleted?'Операция удалена':'Запись уже отсутствует',undefined,undefined,'remove');
                }} 
            />}
            {isAIChatOpen && (
              <AIChatModal 
                key={'ai-chat-modal-'+(user?.uid??'demo')+'-'+(familyId??'local')+'-'+(householdPersonal?'personal':personalDisplayOnly?'personal-display':'family')} 
                entryMode={islandAiMode??undefined} onConfirmedAction={()=>warmStatus.publish('success','Действие подтверждено и сохранено')} onClose={() => {setIsAIChatOpen(false);setIslandAiMode(null);}}  
                onOpenReconciliation={()=>{setIsAIChatOpen(false);setIslandAiMode(null);setAssistantReconciliation(true);setIsDuplicatesOpen(true);}}
                onOpenSettings={() => {
                  setIsAIChatOpen(false);setIslandAiMode(null);
                  setIsSettingsOpen(true);
                }}
              />
            )}
            {importPreview && (
              <ImportModal 
                key="import-modal"
                preview={importPreview} report={importReport} reviewMode={alfaReviewOpen}
                internalSavings={financialDataStatus==='ready'&&displaySettings.savingsAccountOpening?{scope:householdPersonal||personalDisplayOnly?'personal':'shared',opening:displaySettings.savingsAccountOpening}:undefined}
                onCancel={() => {setImportPreview(null);setAlfaReviewOpen(false);}} 
                onConfirm={async (finalItems) => {
                  const originalFile=importFileRef.current;
                  const originalDigest=importFileDigestRef.current;
                  const importScope=tabScope;const initiatingWarmScope=warmScopeRef.current;
                  const importUid=user?.uid;
                  const scopeStillCurrent=()=>Boolean(importUid)&&alfaScopeRef.current===importScope&&auth.currentUser?.uid===importUid;
                  const fileStillCurrent=()=>scopeStillCurrent()&&importFileRef.current===originalFile&&importFileDigestRef.current===originalDigest;
                  try {
                    if(!scopeStillCurrent())return false;
                    const itemsToImport = finalItems || importPreview;
                    if (!itemsToImport || itemsToImport.length === 0) {
                      setImportPreview(null);
                      toast.info("Импорт отменен (нет операций)");
                      return false;
                    }
                    // Profile bindings can change while the import preview is open.
                    const importMemberId = resolveImportMemberId(members, user?.uid);
                    assertImportRowsBelongToMember(itemsToImport, importMemberId);
                    assertImportBatchReady(itemsToImport, categories, importMemberId);
                    if(alfaReviewOpen){
                      if(!alfaReviewReady||!user?.uid||itemsToImport.some(item=>!pendingAlfaReview.some(entry=>entry.id===(item as Transaction).id)))throw new Error('Очередь изменилась. Откройте её заново.');
                    }
                    const prepared: Transaction[] = itemsToImport.map(item => {
                      const { tempId, isVerified, rememberRule, mcc, accountMask, ...clean } = item as any;
                      const rawNum = Number(clean.amount);
                      const safeAmount = Number.isFinite(rawNum) ? Math.abs(rawNum) : 0;
                      return {
                        ...clean,
                        amount: safeAmount,
                        date: clean.date || new Date().toISOString(),
                        type: clean.type === 'income' ? 'income' : 'expense',
                        id: clean.id || (Date.now().toString() + Math.random().toString(36).substring(2, 7))
                      };
                    });

                    // Savings transfers have side effects on goals; never process them unattended.
                    const unattended = !alfaReviewOpen && window.sessionStorage.getItem('alfaSyncUnattended') === '1';
                    if (unattended && prepared.some(t => isSavingsTransfer(t))) {
                      throw new Error('Найдены переводы в накопления: требуется ручная проверка.');
                    }
                    if (unattended && prepared.some(t =>
                      !t.category || t.category === 'other' ||
                      !isCategoryForType(t.category, categories, t.type)
                    )) {
                      throw new Error('В выписке остались операции без надёжной категории. Импорт отложен для ручной проверки, XLSX сохранён.');
                    }
                    // A bank transfer and its savings account must commit together.
                    // Known Alfa IDs are idempotent on retry; no speculative local
                    // goal balance updates and no extra post-import Firestore write.
                    if (!familyId) throw new Error('Семья не подключена. Импорт не выполнен.');
                    // Recheck original bank identities before confirming a preview.
                    // Edited display names/categories are not bank identity evidence.
                    if(!importSourcesReady)throw new Error('Дождитесь синхронизации истории перед импортом.');
                    if(alfaReviewOpen){
                      const selectedIds=new Set(prepared.map(row=>row.id));
                      assertNoAlfaFormatConflicts(alfaReviewEntries.filter(entry=>selectedIds.has(entry.id)).map(entry=>entry.row),transactions);
                    }else if(originalFile&&originalDigest){
                      const originalRows=await parseAlfaStatement(originalFile,settings.alfaMapping,importMemberId,learnedRules,categories,[]);
                      if(!fileStillCurrent())return false;
                      const selectedIds=new Set(prepared.map(row=>row.id));
                      const conflicts=findAlfaFormatConflicts(originalRows,[...transactions,...alfaReviewEntries.map(entry=>entry.row)]).filter(c=>selectedIds.has(c.incomingId));
                      if(conflicts.length)throw new AlfaFormatConflictError(conflicts.length);
                    }
                    // Resolve every savings disposition before committing even ordinary rows.
                    const internalSavings=financialDataStatus==='ready'&&displaySettings.savingsAccountOpening?{scope:(householdPersonal||personalDisplayOnly?'personal':'shared') as 'personal'|'shared',opening:displaySettings.savingsAccountOpening}:undefined;
                    assertImportSavingsReady(prepared,goals,importMemberId,internalSavings);
                    const internalRows=prepared.filter(t=>t.savingsAccountScope!==undefined);
                    const normalRows = prepared.filter(t=>!t.savingsAccountScope&&!isGoalSavingsTransfer(t));
                    const savingsRows = prepared.filter(t=>isGoalSavingsTransfer(t));
                    const created: Transaction[] = [];
                    if(normalRows.length) {
                      const ordinary = normalRows.every(t=>/^alfa_[a-f0-9]{40}$/.test(t.id))
                        ? await addAlfaItemsIdempotent(familyId,normalRows)
                        : await addItemsBatch(familyId,'transactions',normalRows);
                      created.push(...ordinary);
                    }
                    for(const row of internalRows){
                      if(!scopeStillCurrent())return false;
                      if(await saveTransactionWithGoal(familyId,row,false,undefined,true))created.push(row);
                    }
                    for (const row of savingsRows) {
                      if(!scopeStillCurrent())return false;
                      const goal=goals.find(g=>g.id===row.linkedGoalId&&g.memberId===importMemberId);
                      if(!goal)throw new Error('Накопительная цель недоступна. Повторите проверку выписки.');
                      if(await addImportedSavingsItemIdempotent(familyId,row,goal))created.push(row);
                    }
                    if(!scopeStillCurrent())return false;
                    const totalImportedSavings=created.reduce((sum,t)=>sum+savingsContributionKopecks(t),0)/100;
                    // A cleanup failure never rolls back or repeats a successful financial write.
                    const queuedIds=new Set(alfaReviewEntries.map(entry=>entry.id));
                    const resolved=prepared.filter(row=>queuedIds.has(row.id)).map(row=>row.id);
                    if(resolved.length&&user?.uid){
                      try{await removeSavedAlfaReview(familyId,user.uid,importMemberId,resolved);}
                      catch{toast.warning('Операции сохранены; не удалось обновить очередь разбора.');}
                    }
                    if(!scopeStillCurrent())return false;
                    setAlfaReviewOpen(false);setImportPreview(null);
                    setTransactions(prev=>[...created.filter(t=>!prev.some(ex=>ex.id===t.id)),...prev]);
                    if (created.length === 0) toast.info('Все операции уже сохранены');
                    else if (totalImportedSavings !== 0) toast.success(
                      `Импортировано ${created.length} операций, изменение накоплений: ${totalImportedSavings.toLocaleString('ru-RU')} ₽`
                    );
                    else toast.success(`Импортировано ${created.length} операций`);
                    if(warmScopeRef.current===initiatingWarmScope)warmStatus.publish(created.length?'success':'cancel',created.length?'Выписка импортирована':'Операции уже сохранены');

                    // Never acknowledge deletion until every operation in the
                    // original XLSX exists on the Firestore server. The preview
                    // can omit legacy duplicates, so checking only prepared is unsafe.
                    if (originalFile && originalDigest) {
                      const confirmation=await confirmAlfaFile(
                        originalDigest,
                        async()=> (await parseAlfaStatement(
                          originalFile, settings.alfaMapping, importMemberId,
                          learnedRules, categories, []
                        )).map(row=>row.id),
                        ids=>areAlfaItemsSavedOnServer(familyId,ids,importMemberId),
                        fileStillCurrent
                      );
                      // Never emit an acknowledgment for an obsolete file or account.
                      if(fileStillCurrent()){
                        if(confirmation.status==='confirmed'){
                          window.dispatchEvent(new CustomEvent('budget:import-committed',{
                            detail:{count:created.length,requested:confirmation.requested,fileSha256:confirmation.fileSha256}
                          }));
                        }else if(confirmation.status==='incomplete'||confirmation.status==='unverified'){
                          toast.warning('Операции сохранены, но не вся выписка подтверждена на сервере. XLSX оставлен для проверки.');
                        }
                      }
                    }
                    if(!scopeStillCurrent())return false;
                    return true;
                  } catch (err: any) {
                    console.error("Import error:", err);
                    toast.error(err instanceof AlfaFormatConflictError?err.message:"Сохранение не подтверждено. Проверьте историю операций перед повтором.");
                    return false;
                  }
                }}
                settings={settings} 
                categories={categories} 
                onUpdateItem={(idx, updates) => { 
                  const updated = [...importPreview!]; 
                  updated[idx] = { ...updated[idx], ...updates }; 
                  setImportPreview(updated); 
                }} 
                onUpdateAll={(items) => setImportPreview(items)} 
                onLearnRule={handleLearnRule} 
                learnedRules={learnedRules}
                onAddCategory={handleAddCategory} 
                transactions={transactions}
                members={members}
                goals={goals}
              />
            )}
            {showNotifications && <NotificationsModal key="notifications-modal" onClose={() => setShowNotifications(false)} pendingReviewCount={pendingReviewCount} reviewAvailable={reviewCanOpen} onOpenReview={() => { if (!reviewCanOpen) return; setShowNotifications(false); openAlfaReview(); }} onOpenEvent={(id,date)=>{ if(!events.some(event=>event.id===id||event.seriesId===id)){toast.error("Событие больше недоступно");return;} if(!visibleTabs.some(tab=>tab.id==="plans")){toast.error("Раздел «Планы» недоступен");return;} setNotificationFocusEvent({id,date,request:Date.now()});setActiveTab("plans");setShowNotifications(false); }} />}
            
            {isMandatoryModalOpen && <MandatoryExpenseModal
                key={selectedMandatoryExpense ? `edit-exp-${selectedMandatoryExpense.id}` : 'mandatory-exp-modal'}
                expense={mandatoryEditorExpense}
                onClose={() => { setIsMandatoryModalOpen(false); setSelectedMandatoryExpense(null); }}
                settings={financialSettings}
                selectedMonth={currentMonth}
                members={householdPersonal||personalDisplayOnly?displayMembers:members}
                onSave={async (e, manuallyPaid) => {
                  if(personalDisplayOnly&&!displayMembers.some(member=>member.id===e.memberId))throw new Error('Не удалось определить владельца платежа. Проверьте профиль.');
                  const snapshot=mandatoryEditSnapshot.current;
                  if(!snapshot)throw new Error('Откройте редактор заново.');
                  const bills=financialSettings.mandatoryExpenses??[];
                  assertMandatoryPaymentUnchanged(snapshot.settings,bills,financialSettings.manualPaidExpenses);
                  const existingId=selectedMandatoryExpense?.id;
                  const previous=existingId?bills.find(item=>item.id===existingId):undefined;
                  if(existingId&&!previous)throw new Error('Платёж недоступен');
                  const oldLink=previous?resolveExpenseDebtLink(previous,snapshot.debts,bills):{debt:undefined,conflict:false};
                  if(oldLink.conflict)throw new Error('Связь платежа с долгом неоднозначна. Проверьте связи.');
                  if(personalDisplayOnly&&[oldLink.debt?.id,e.linkedDebtId].some(id=>id&&!displayDebts.some(debt=>debt.id===id)))throw new Error('Связанный долг недоступен в личном режиме.');
                  const oldDebtId=oldLink.debt?.id;
                  const savedExpense=previous&&oldDebtId&&oldDebtId===e.linkedDebtId&&!previous.linkedDebtId?{...e,linkedDebtId:previous.linkedDebtId??null}:e;
                  const updated=existingId?bills.map(item=>item.id===existingId?{...savedExpense,id:existingId}:item):[...bills,savedExpense];
                  const monthKey=`${currentMonth.getFullYear()}-${String(currentMonth.getMonth()+1).padStart(2,'0')}`;
                  const monthIds=financialSettings.manualPaidExpenses?.[monthKey]||[];
                  const nextMonthIds=manuallyPaid?Array.from(new Set([...monthIds,e.id])):monthIds.filter(id=>id!==e.id);
                  const debtChanges:DebtPaymentWrite[]=[];
                  const historyBefore=projectResolvedDebtLinks(bills,snapshot.debts);
                  const historyAfter=updated.map(item=>item.id===e.id?{...item,linkedDebtId:e.linkedDebtId??null}:historyBefore.find(old=>old.id===item.id)??item);
                  assertDebtLinkHistorySafe(historyBefore,historyAfter,financialSettings.manualPaidExpenses,transactions,{[monthKey]:nextMonthIds});
                  if(oldLink.debt&&oldDebtId!==e.linkedDebtId)debtChanges.push({id:oldLink.debt.id,changes:{linkedExpenseId:null},expected:oldLink.debt});
                  let balanceRestored:boolean|null=null;
                  if(e.linkedDebtId){
                    const target=snapshot.debts.find(item=>item.id===e.linkedDebtId);
                    if(!target)throw new Error('Связанный долг недоступен. Откройте редактор заново.');
                    const link=resolveDebtExpenseLink(target,bills,snapshot.debts);
                    if(link.conflict||(link.expense&&link.expense.id!==e.id))throw new Error('Долг уже связан с другим платежом.');
                    const result=planLinkedDebtPaymentChange({...target,linkedExpenseId:e.id},e,transactions,financialSettings,currentMonth,manuallyPaid);
                    debtChanges.push({id:target.id,changes:{linkedExpenseId:e.id,...result.changes},expected:target});
                    balanceRestored=result.balanceRestored;
                  }
                  await updateMandatoryPaymentBundle({mandatoryExpenses:updated,manualPaidExpenses:{[monthKey]:nextMonthIds}},debtChanges,snapshot.settings);
                  if(balanceRestored===false)toast.info('Отметка снята без изменения остатка. При необходимости уточните остаток в редакторе долга.');
                  setIsMandatoryModalOpen(false);
                  setSelectedMandatoryExpense(null);
                }}
                onDelete={async (id) => {
                  const snapshot=mandatoryEditSnapshot.current;
                  if(!snapshot)throw new Error('Откройте редактор заново.');
                  const bills=financialSettings.mandatoryExpenses??[];
                  assertMandatoryPaymentUnchanged(snapshot.settings,bills,financialSettings.manualPaidExpenses);
                  const bill=bills.find(item=>item.id===id);
                  if(!bill||(personalDisplayOnly&&!displayMembers.some(member=>member.id===bill.memberId)))throw new Error('Платёж недоступен');
                  const link=resolveExpenseDebtLink(bill,snapshot.debts,bills);
                  if(personalDisplayOnly&&link.debt&&!displayDebts.some(debt=>debt.id===link.debt?.id))throw new Error('Связанный долг недоступен в личном режиме.');
                  if(link.conflict)throw new Error('Связь платежа с долгом неоднозначна. Проверьте связи.');
                  const updated=bills.filter(item=>item.id!==id);
                  const historyBefore=projectResolvedDebtLinks(bills,snapshot.debts);
                  assertDebtLinkHistorySafe(historyBefore,historyBefore.filter(item=>item.id!==id),financialSettings.manualPaidExpenses,transactions);
                  const manualPaid=Object.fromEntries(Object.entries(financialSettings.manualPaidExpenses||{}).map(([month,ids])=>[month,ids.filter(paidId=>paidId!==id)]));
                  const debtChanges:DebtPaymentWrite[]=link.debt?[{id:link.debt.id,changes:{linkedExpenseId:null},expected:link.debt}]:[];
                  await updateMandatoryPaymentBundle({mandatoryExpenses:updated,manualPaidExpenses:manualPaid},debtChanges,snapshot.settings);
                  setIsMandatoryModalOpen(false);
                  setSelectedMandatoryExpense(null);
                }}
            />}

            {isDuplicatesOpen && <DuplicatesModal key={assistantReconciliation?'assistant-reconcile':'duplicates-modal'} reconciliationOnly={assistantReconciliation} transactions={assistantReconciliation?[]:transactions} onClose={() => {reconcileStatementRef.current=null;setIsDuplicatesOpen(false);setAssistantReconciliation(false);}} reconciliation={{categories,onRead:readReconciliation,onApply:applyReconciliation}} onDelete={handleBatchDelete} onIgnore={async (pairs) => { const ignored = [...(settings.ignoredDuplicatePairs || []), ...pairs]; await updateSettings({ ignoredDuplicatePairs: ignored }); }} ignoredPairs={settings.ignoredDuplicatePairs} />}
            {isGoalModalOpen && <GoalModal key={editingGoal ? `edit-goal-${editingGoal.id}` : 'goal-modal'} goal={editingGoal} onClose={() => { setIsGoalModalOpen(false); setEditingGoal(null); }} onSave={handleGoalSave} onDelete={editingGoal ? () => handleGoalDelete(editingGoal.id) : undefined} settings={settings} />}
            {isAddEventModalOpen && (
                <EventModal 
                    key={selectedEvent ? `edit-event-${selectedEvent.id}` : 'add-event-modal'}
                    event={selectedEvent}
                    members={members}
                    settings={settings}
                    templates={events.filter(e => e.isTemplate)}
                    allEvents={events}
                    onClose={() => {
                        setIsAddEventModalOpen(false);
                        setSelectedEvent(null);
                    }}
                    onSave={async (e) => {
                        await handleSaveEvent(e);
                        setSelectedEvent(null);
                    }}
                    onDelete={async (id, scope) => {
                        await handleDeleteEvent(id,scope);
                        setIsAddEventModalOpen(false);
                        setSelectedEvent(null);
                    }}
                    onSendToTelegram={handleSendEventToTelegram}
                />
            )}
        </AnimatePresence>
        {/* Settings owns its actual portal/focus lifecycle; outer exit presence must not retain it after scope changes. */}
            {isSettingsOpen && <SettingsModal
                installPrompt={installPrompt}
                onInstallPromptConsumed={()=>setInstallPrompt(null)} 
                key="settings-modal"
                settings={settings} 
                onClose={() => setIsSettingsOpen(false)} 
                onUpdate={async (s) => await updateSettings(s)} 
                onReset={handleResetSettings} 
                savingsRate={savingsRate} 
                setSavingsRate={setSavingsRate} 
                members={members} 
                onUpdateMembers={async (m) => {
                  // Do not acknowledge a family profile change until Firestore
                  // has accepted it; a stale local overwrite misattributes purchases.
                  if (familyId) {
                    await updateItemsBatch(familyId, 'members', m);
                  }
                  setMembers(m);
                  try {
                    localStorage.setItem('local_members', JSON.stringify(m));
                  } catch (storageErr) {
                    console.warn('Failed to save members to localStorage:', storageErr);
                  }
                }}
                categories={categories} 
                onUpdateCategories={async (c) => { if (familyId) await updateItemsBatch(familyId, 'categories', c); }} 
                onDeleteCategory={async id => { if (familyId) await deleteItem(familyId, 'categories', id); }} 
                learnedRules={learnedRules} 
                onUpdateRules={setLearnedRules} 
                currentFamilyId={familyId} 
                onJoinFamily={async (id) => { if(auth.currentUser) { await joinFamily(auth.currentUser, id); window.location.reload(); } }} 
                onLogout={logout} 
                transactions={transactions} 
                onUpdateTransactions={async (updatedTxs) => { 
                    setTransactions(updatedTxs); // Update local state immediately!
                    if (familyId) await updateItemsBatch(familyId, 'transactions', updatedTxs); 
                }} 
                onDeleteTransactionsByPeriod={handleDeleteTransactionsByPeriod} 
                onOpenDuplicates={() => {setAssistantReconciliation(false);setIsDuplicatesOpen(true);}}
                onEditGoal={goal=>{setEditingGoal(goal);setIsGoalModalOpen(true);}} 
            />}
        {/* Drilldown manages its own bounded close fade; nested chart layout must not hold portal focus. */}
            {drillDownState && <DrillDownModal
                key="drilldown-modal"
                categoryId={drillDownState.categoryId} initialView={drillDownState.initialView}
                feedActions={drillDownState.categoryId==='all'&&!drillDownState.merchantName?{canRepeat:canFeedRepeat,canDelete:canFeedDelete,onRepeat:row=>openFeedAction(row,'repeat'),onDelete:row=>openFeedAction(row,'delete'),confirmedDeletes:confirmedFeedDeletes}:undefined}
                merchantName={drillDownState.merchantName}
                onClose={() => setDrillDownState(null)}
                transactions={drillDownState.budgetMonthScope?displayTransactions.filter(tx=>!drillDownState.budgetMemberId||tx.memberId===drillDownState.budgetMemberId):(pendingFeedDelete&&!filteredTransactions.some(t=>t.id===pendingFeedDelete.id)?[...filteredTransactions,pendingFeedDelete]:filteredTransactions)}
                setTransactions={setTransactions}
                settings={personalDisplayOnly?displaySettings:financialSettings}
                categoryBudgetScopeMatches={!drillDownState.budgetMemberId&&(householdPersonal||personalDisplayOnly||drillDownState.budgetMonthScope===true||budgetMode==='family')}
                members={householdPersonal||personalDisplayOnly?displayMembers:members}
                categories={categories}
                onLearnRule={handleLearnRule}
                onEditTransaction={handleEditTransaction}
                currentMonth={currentMonth} onPeriodChange={setCurrentMonth}
                selectedDate={drillDownState.budgetMonthScope?null:selectedDate}
            />}

        {/* Hidden input for importing statements */}
        <input 
          id="import-input" 
          type="file" 
          accept=".xlsx,.xls,.csv,.txt" 
          className="hidden" 
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              handleImport(file);
              e.target.value = '';
            }
          }} 
        />
      </Suspense>
    </div>
    </PendingReviewCountContext.Provider>
  );
}