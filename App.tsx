import {ledgerFeedRows,ledgerFeedFiltered,type LedgerFeedScope} from './utils/budgetHistory';
import {validMandatoryPaymentAmount,INVALID_MANDATORY_PAYMENT_AMOUNT} from './utils/budgetFinancialMath';
import {assertNoNewFutureManualMarks} from './utils/manualPaymentPeriod';
import {planExplicitPaymentLinkEdit,assertOrdinaryEditKeepsExplicitLinks,assertExplicitLinkSourceUnchanged,type ExplicitPaymentLinkReview} from './utils/explicitPaymentLinkEdit';
import {commitExplicitPaymentLinkEdit,deleteCategoryWithoutLimits,saveOrdinaryTransactionEdit,saveOrdinaryTransactionAdd} from './utils/db';
import {captureTransactionEditSnapshot,LEGACY_TRANSACTION_EDIT,TRANSACTION_EDIT_SCOPE_CHANGED,TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE,STALE_TRANSACTION_EDIT,type TransactionEditSnapshot,type TransactionEditScope,type EditCategoryChoice} from './utils/transactionEditMutation';
import {linkedPaymentAmountState} from './utils/budgetFinancialMath';
import {planPeriodDeletion,planDuplicateDeletion,duplicateReviewRows,BULK_DELETE_SCOPE,type BulkDeleteReview,type BulkDeletePlan,type BulkDeleteScope} from './utils/bulkTransactionDelete';
import {commitBulkTransactionDeletion} from './utils/db';
import {WarmSoundToggle} from './components/WarmSoundToggle';
import './components/warmFinal.css';
import './components/overview/solis.css';
import {SolisAtmosphere} from './components/overview/SolisPresentation';
import {SolisHeader,SolisChromeContext} from './components/SolisHeader';
import {SolisFinanceAnalytics,SolisSubscriptionsGap} from './components/SolisFinanceWorkspace';
import './components/solisFinance.css';
import {solisCanonical,solisHubDefault,solisService,type SolisRoute,type SolisHub,type SolisLedgerIntent} from './utils/solisNavigation';
import './components/solisShell.css';
import './components/solisOperations.css';
import './components/solisFoundation.css';
import {useWarmReducedMotion} from './hooks/useWarmFeedback';
import { PendingReviewCountContext } from './contexts/PendingReviewCountContext';
import { useMobileViewport } from './hooks/useMobileViewport';
import { FinancialDataState } from './components/FinancialDataState';

import TerraSplash from './components/TerraSplash';
import { Capacitor } from '@capacitor/core';
import { isInstalledApp } from './utils/launchMode';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {flushSync} from 'react-dom';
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

import { MemberMarker,INITIAL_CATEGORIES } from './constants';
import { sendTelegramMessage as dispatchTelegramMessage } from './utils/telegram';
import { alfaImportNotificationHtml } from './lib/telegramNotificationCopy.js';
import { syncShoppingTelegram } from './utils/shoppingTelegramSync';
import { enqueueTelegramMessage, initTelegramQueueSync } from './utils/telegramQueue';

const SolisImportWorkspace = React.lazy(()=>import('./components/SolisImportWorkspace'));
const SolisCategories = React.lazy(()=>import('./components/CategoriesSettings'));
const TerraBudget = React.lazy(() => import('./components/TerraBudget'));
const ShoppingList = React.lazy(() => import('./components/ShoppingList'));
const FamilyChat = React.lazy(() => import('./components/FamilyChat'));
import {SolisFamilyWorkspace} from './components/SolisFamilyWorkspace';
import {useSolisFamilyParentEntry,useSolisRouteEntry} from './hooks/useSolisFamilyEntry';
const ServicesHub = React.lazy(() => import('./components/ServicesHub'));

const OnboardingModal = React.lazy(() => import('./components/OnboardingModal'));
const PinScreen = React.lazy(() => import('./components/PinScreen'));
const NotificationsModal = React.lazy(() => import('./components/NotificationsModal'));

import { confirmAlfaFile } from './utils/alfaFileConfirmation';
import { planAlfaDuplicates, admitAlfaReviewRows, AlfaLegacyReviewError } from './utils/alfaDuplicates';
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
import {categoryMutationKey,beginCategoryWrite} from './utils/categoryMutationGuard';
import { isSavingsTransfer, applySavingsTransferToGoals } from './utils/savingsSync';
import {reconcileConfirmedTransaction,transactionDeleteError} from './utils/transactionMutation';
import { isGoalSavingsTransfer, savingsContributionKopecks, assertGoalDeletionSafe } from './utils/transactionSavingsConsistency';
import {learnedRuleCandidateIds,type LearnedRuleScope} from './utils/learnedRuleMutation';
import {appendLearnedRule,applyLearnedRuleToExistingTransactions} from './utils/learnedRuleStore';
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
  const { user, familyId, loading: isAuthLoading, isOfflineMode, logout, retryMembership } = useAuth();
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
    transactions, setTransactions,maintenanceTransactions,maintenanceReady,maintenanceGeneration,
    shoppingItems, setShoppingItems,
    loyaltyCards,
    setPantry,
    events, setEvents,
    goals, debts,
    members, setMembers,
    categories, setCategories,catalogReady,catalogStatus,beginCatalogMutation,beginMemberMutation,
    importSourcesReady, settingsReady, financialDataStatus,financialReadDelayed,financialReadStage,financialReadRetryAllowed,financialProfileMissing,retryFinancialData,workspaceStatuses,retryWorkspace,familyWorkspace,workspaceConfirmed,beginWorkspaceMutation,shoppingReady,familyCalendarReady,
    settings, financialSettings, householdPersonal, personalDisplayOnly, displaySettings, displayTransactions, displayMembers, displayDebts, updateSettings, updateMandatoryPaymentBundle,
    setLearnedRules, learnedRules, localRuleIds, deleteLearnedRule,
    filteredTransactions,personalHistoryKnown,
    totalBalance, budgetToday,
    currentMonthSpent,
    savingsRate, setSavingsRate,
    budgetMode, setBudgetMode,
    notifications
  } = useData();
  const updateCategoriesFromSettings=async(c:Category[])=>{if(!familyId)throw new Error('Войдите в семейное пространство для сохранения категорий.');const stillCurrent=beginCatalogMutation();const previous=new Map(categories.map(item=>[item.id,item]));const changed=c.filter(item=>JSON.stringify(previous.get(item.id))!==JSON.stringify(item));if(changed.length)await updateItemsBatch(familyId,'categories',changed);if(!stillCurrent())throw new Error('Семейное пространство изменилось. Проверьте обновлённый каталог.');};
  const deleteCategoryFromSettings=async(id:string)=>{if(!familyId)throw new Error('Войдите в семейное пространство для удаления категории.');const stillCurrent=beginCatalogMutation();if(financialDataStatus!=='ready'||!importSourcesReady)throw new Error('Дождитесь подтверждения операций и категорий.');if(householdPersonal||personalDisplayOnly||!familyWorkspace.isOwner||familyWorkspace.members.length!==1)throw new Error('Удаление общей категории недоступно, если нельзя проверить все личные лимиты участников.');if(Object.prototype.hasOwnProperty.call(financialSettings.categoryBudgets??{},id)||Object.prototype.hasOwnProperty.call(financialSettings.personalCategoryBudgets??{},id))throw new Error('Сначала удалите лимит этой категории.');const cat=categories.find(item=>item.id===id);if(!cat||INITIAL_CATEGORIES.some(item=>item.id===id)||transactions.some(tx=>tx.category===id||tx.subcategory===id||tx.subcategory===cat.label)||categories.some(item=>item.parentId===id)||learnedRules.some(rule=>rule.categoryId===id||rule.subCategoryId===id))throw new Error('Категория используется или недоступна для удаления.');if(!user?.uid||!familyWorkspace.ownMemberId)throw new Error('Личный профиль не подтверждён.');await deleteCategoryWithoutLimits(familyId,user.uid,familyWorkspace.ownMemberId,cat);if(!stillCurrent())throw new Error('Семейное пространство изменилось. Проверьте обновлённый каталог.');};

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

  const solisReduced=useWarmReducedMotion();
  const outgoing=useRef<{animation:Animation;node:HTMLElement;route:SolisRoute;identity:string;watchdog:number}|null>(null);
  const intendedHub=useRef<SolisHub>('overview');
  const [pendingHub,setPendingHub]=useState<SolisHub|null>(null);
  const cancelOutgoing=()=>{const old=outgoing.current;outgoing.current=null;if(old){window.clearTimeout(old.watchdog);old.animation.cancel();old.node.inert=false;old.node.removeAttribute('aria-hidden');}intendedHub.current=solisRoute.hub;setPendingHub(null);};
  const [solisRoute,setSolisRoute]=useState<SolisRoute>(()=>solisCanonical('overview'));
  const activeTab=solisRoute.tab;
  const setActiveTab=(tab:string)=>goSolis(solisCanonical(tab));
  const tabScope=JSON.stringify([user?.uid??null,familyId??null]);
  const familyMotionKey=JSON.stringify([tabScope,solisRoute.hub,solisRoute.section,activeTab]);
  const committedFamilyEntry=useRef({key:familyMotionKey,scope:tabScope,tab:activeTab,hub:solisRoute.hub,sequence:0,sectionMotion:false,parentMotion:true});
  const formerFamilyEntry=committedFamilyEntry.current;
  const familyMotionEntry=formerFamilyEntry.key===familyMotionKey?formerFamilyEntry:{key:familyMotionKey,scope:tabScope,tab:activeTab,hub:solisRoute.hub,sequence:formerFamilyEntry.sequence+1,sectionMotion:formerFamilyEntry.scope===tabScope&&formerFamilyEntry.tab==='chat'&&activeTab==='chat',parentMotion:formerFamilyEntry.scope!==tabScope||formerFamilyEntry.hub!==solisRoute.hub};
  useLayoutEffect(()=>{committedFamilyEntry.current=familyMotionEntry;},[familyMotionKey]);
  const familyEntryKey=JSON.stringify([tabScope,familyMotionEntry.sequence]);
  const familySectionMotion=familyMotionEntry.sectionMotion;
  const familyParentEntry=useSolisFamilyParentEntry(familyEntryKey,activeTab==='chat'&&!pendingHub&&!isAuthLoading&&Boolean(user||isOfflineMode),!familySectionMotion);
  const routeEntry=useSolisRouteEntry(familyEntryKey,activeTab!=='chat'&&!pendingHub&&!isAuthLoading&&Boolean(user||isOfflineMode),familyMotionEntry.parentMotion,activeTab!=='overview',activeTab==='overview'||((solisRoute.hub==='operations'||(solisRoute.hub==='finance'&&solisRoute.section!=='dashboard'))&&familyMotionEntry.parentMotion));
  const routeMotionAttrs=(tab:string)=>activeTab===tab?{ref:routeEntry.ref,'data-solis-parent-enter':routeEntry.parentEnter?'true':'false','data-solis-section-enter':routeEntry.sectionEnter?'true':'false','data-solis-stagger-enter':routeEntry.staggerEnter?'true':'false'}:{};

  const tabScopeRef=useRef(tabScope);tabScopeRef.current=tabScope;
  const warmScope=JSON.stringify([tabScope,householdPersonal,personalDisplayOnly,budgetMode]);const warmScopeRef=useRef(warmScope);warmScopeRef.current=warmScope;const warmStatus=useWarmIslandStatus(warmScope);const undoPendingRef=useRef(false);const [undoBusy,setUndoBusy]=useState(false);
  // Pulse only new records in authoritative confirmed snapshots, never
  // latency-compensated writes, first hydration, or a previous scope. This
  // lives above the ledger because pending financial readiness can unmount it.
  const solisConfirmedSeen=useRef<{scope:string;ids:Set<string>}|null>(null),solisPulseSequence=useRef(0);
  const [solisConfirmedPulse,setSolisConfirmedPulse]=useState<{id:number;rows:string[]}|null>(null);
  useEffect(()=>{
    const enabled=Boolean(familyId&&!isOfflineMode&&solisRoute.hub==='operations'&&solisRoute.section==='txs'&&!settings.privacyMode&&!solisReduced);
    if(financialDataStatus!=='ready'){setSolisConfirmedPulse(previous=>previous?null:previous);return;}
    const baseline=solisConfirmedSeen.current;
    if(!baseline||baseline.scope!==warmScope){solisConfirmedSeen.current={scope:warmScope,ids:new Set(transactions.map(tx=>tx.id))};setSolisConfirmedPulse(previous=>previous?null:previous);return;}
    const added=transactions.filter(tx=>!baseline.ids.has(tx.id)).map(tx=>tx.id);
    transactions.forEach(tx=>baseline.ids.add(tx.id));
    if(!enabled){setSolisConfirmedPulse(previous=>previous?null:previous);return;}
    if(added.length)setSolisConfirmedPulse({id:++solisPulseSequence.current,rows:added});
  },[financialDataStatus,transactions,warmScope,solisRoute.hub,solisRoute.section,settings.privacyMode,solisReduced,familyId,isOfflineMode]);
  // Acknowledge receipt by the live ledger, rather than starting an expiry
  // before React has rendered the confirmed row after a pending snapshot.
  const consumeSolisConfirmedPulse=React.useCallback((id:number)=>setSolisConfirmedPulse(previous=>previous?.id===id?null:previous),[]);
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
  const commitSolis=(route:SolisRoute)=>{
    intendedHub.current=route.hub;
    if(route.tab==='services')setTargetService(route.section==='debts'?'debts':route.section==='receipts'?'receipts':route.section==='wallet'?'wallet':'menu');
    setSolisRoute(route);
  };
  const claimNavigation=()=>{if(user&&!isAuthLoading)initialTabApplied.current=user.uid+':'+(familyId??'local');};
  const goSolis=(route:SolisRoute)=>{claimNavigation();cancelOutgoing();commitSolis(route);};

  const navigateMenu=(id:string)=>goSolis(id==='budget-dashboard'?{hub:'finance',section:'dashboard',tab:'budget'}:solisCanonical(id));
  const navigateHub=(hub:SolisHub)=>{
    const route=solisHubDefault(hub,visibleTabIds);
    if(!route){cancelOutgoing();return;}
    // Explicit navigation outranks late settings hydration for this identity.
    claimNavigation();
    if(hub===solisRoute.hub){
      // A→B→A in one React batch must explicitly overwrite the queued B;
      // a stale rendered route is not proof that the latest intent was applied.
      if(intendedHub.current!==hub)goSolis(solisRoute);else cancelOutgoing();
      return;
    }
    intendedHub.current=hub;
    const node=document.querySelector<HTMLElement>('[data-tab-panel].flex');
    // Route motion follows the public hub, not its backing data panel. Two
    // different hubs can share one panel; keep the same inert/finish guards.
    if(!node||!node.animate||document.documentElement.dataset.warmReducedMotion==='true'||window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.hidden){goSolis(route);return;}
    // Latest intent is immediately reflected by the persistent lens. Only the
    // old canonical view exits; it stays inert until the new one is committed.
    const style=getComputedStyle(node),start={opacity:style.opacity,transform:style.transform==='none'?'translateY(0) scale(1)':style.transform,filter:style.filter==='none'?'blur(0)':style.filter};
    const former=outgoing.current;outgoing.current=null;if(former){window.clearTimeout(former.watchdog);former.animation.cancel();}
    if(former&&former.node!==node){former.node.inert=false;former.node.removeAttribute('aria-hidden');}
    node.inert=true;node.setAttribute('aria-hidden','true');setPendingHub(hub);
    const animation=node.animate([start,{opacity:0,transform:'translateY(-6px) scale(.992)',filter:'blur(5px)'}],{duration:140,easing:'ease',fill:'forwards'});
    const complete=()=>{
      const latest=outgoing.current;if(latest?.animation!==animation)return;
      if(latest.identity!==tabScopeRef.current){cancelOutgoing();return;}
      // Preserve current identity and scope. Commit while the former view is
      // still inert/transparent, then clear the motion only after React hid it.
      flushSync(()=>{commitSolis(latest.route);setPendingHub(null);});
      if(outgoing.current?.animation===animation){outgoing.current=null;window.clearTimeout(latest.watchdog);animation.cancel();node.inert=false;node.removeAttribute('aria-hidden');}
    };
    // A real finish is the normal path. A cancelled/detached WAAPI animation
    // must not eat the latest still-authorized navigation intent. Protect
    // against browser suspension without adding any artificial normal delay.
    const watchdog=window.setTimeout(complete,750);
    outgoing.current={animation,node,route,identity:tabScope,watchdog};
    animation.finished.then(complete).catch(complete);
  };
  useLayoutEffect(()=>{
    // Scope-only hydration or privacy changes must end the old visual state
    // immediately but must not silently lose a click in this same identity.
    // User/family identity changes instead discard previous pending intent.
    const pending=outgoing.current;
    const preserve=pending&&pending.identity===tabScope?pending.route:null;
    cancelOutgoing();
    if(preserve)commitSolis(preserve);
  },[warmScope,settings.privacyMode]);
  useEffect(()=>()=>{const pending=outgoing.current;outgoing.current=null;if(pending){window.clearTimeout(pending.watchdog);pending.animation.cancel();pending.node.inert=false;pending.node.removeAttribute('aria-hidden');}},[]);
  useEffect(()=>{if(solisReduced&&outgoing.current)outgoing.current.animation.finish();},[solisReduced]);
  useLayoutEffect(()=>{
    const rail=document.querySelector<HTMLElement>('[data-testid="solis-section-strip"]');
    const active=rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if(!rail||!active)return;
    const r=rail.getBoundingClientRect(),a=active.getBoundingClientRect();
    const delta=a.left<r.left?a.left-r.left:a.right>r.right?a.right-r.right:0;
    if(Math.abs(delta)>1)rail.scrollBy({left:delta,behavior:solisReduced?'auto':'smooth'});
  },[solisRoute.hub,solisRoute.section,solisReduced]);

  const goService=(id:'menu'|'wallet'|'receipts'|'debts')=>goSolis(solisService(id));
  const [isAddModalOpen,setAddOpen]=useState(false);
  const [editorEpoch,setEditorEpoch]=useState(0);
  const [initialSavingsDirection,setInitialSavingsDirection]=useState<'expense'|'income'|undefined>();
  const editorOpen=useRef(false),editorScope=useRef(''),editorEpochRef=useRef(0);
  const transactionEditSnapshot=useRef<TransactionEditSnapshot|null>(null);
  const setIsAddModalOpen=(open:boolean,savingsDirection?:'expense'|'income')=>{
    if(open&&!editorOpen.current){editorScope.current=warmScopeRef.current;setEditorEpoch(++editorEpochRef.current);setInitialSavingsDirection(savingsDirection);}
    if(!open){setInitialSavingsDirection(undefined);transactionEditSnapshot.current=null;}
    editorOpen.current=open;setAddOpen(open);
  };
  useLayoutEffect(()=>{if(editorOpen.current&&editorScope.current!==warmScope)setIsAddModalOpen(false);},[warmScope]);
  const [islandOrigin,setIslandOrigin]=useState<IslandOrigin|null>(null);
  const [newTransactionDate,setNewTransactionDate]=useState<Date|null>(null);
  const [isAddEventModalOpen, setIsAddEventModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<FamilyEvent | null>(null);
  const eventEditSnapshot=useRef<PlanEditSnapshot|null>(null);
  const [isSettingsOpen,setSettingsOpen]=useState(false);
  const [settingsStart,setSettingsStart]=useState<'accounts'|'budget'|'goals'|'categories'|'navigation'|'account'|'family'|'integrations'|'diagnostics'|undefined>();
  const openSolisSettings=(section?:typeof settingsStart)=>{setSettingsStart(section);setSettingsOpen(true);};
  const setIsSettingsOpen=(open:boolean)=>{if(open)openSolisSettings();else setSettingsOpen(false);};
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
  const duplicateMaintenanceRows=useMemo(()=>!settings.privacyMode&&!personalDisplayOnly&&maintenanceReady?duplicateReviewRows(maintenanceTransactions):[],[maintenanceTransactions,settings.privacyMode,personalDisplayOnly,maintenanceReady]);
  const [assistantReconciliation,setAssistantReconciliation]=useState(false);
  const reconcileStatementRef=useRef<{scope:string;fid:string;uid:string;memberId:string;rows:Transaction[]}|null>(null);
  const duplicateVisitKey=JSON.stringify([warmScope,maintenanceGeneration,Boolean(settings.privacyMode)]);
  const duplicateVisitRef=useRef<string|null>(null);
  const duplicateVisitEpoch=useRef(0);
  const duplicateCurrentKey=useRef(duplicateVisitKey);duplicateCurrentKey.current=duplicateVisitKey;
  const duplicateRenderEpoch=duplicateVisitEpoch.current;
  const duplicateVisitCurrent=()=>duplicateVisitEpoch.current===duplicateRenderEpoch&&duplicateVisitRef.current===duplicateVisitKey&&duplicateCurrentKey.current===duplicateVisitKey&&(!familyId||auth.currentUser?.uid===user?.uid);
  const duplicateReviewVisible=isDuplicatesOpen&&duplicateVisitRef.current===duplicateVisitKey&&!settings.privacyMode&&(assistantReconciliation||!personalDisplayOnly);
  const closeDuplicateReview=()=>{duplicateVisitEpoch.current++;duplicateVisitRef.current=null;reconcileStatementRef.current=null;setIsDuplicatesOpen(false);setAssistantReconciliation(false);};
  useLayoutEffect(()=>{
    if(isDuplicatesOpen&&!duplicateReviewVisible)closeDuplicateReview();
  },[isDuplicatesOpen,duplicateReviewVisible]);
  const openDuplicateReview=(reconciliationOnly:boolean)=>{
    if(settings.privacyMode||(!reconciliationOnly&&(personalDisplayOnly||!maintenanceReady)))return;
    duplicateVisitEpoch.current++;duplicateVisitRef.current=duplicateVisitKey;
    setAssistantReconciliation(reconciliationOnly);setIsDuplicatesOpen(true);
  };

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
  const [drillDownState, setDrillDownState] = useState<{categoryId: string, merchantName?: string, budgetMemberId?:string, budgetMonthScope?:boolean,actualOnly?:boolean,ledger?:{scope:LedgerFeedScope,visit:string,month:Date},initialView?:'inspector'|'analytics'} | null>(null);
  useEffect(()=>{if(!personalHistoryKnown)setDrillDownState(null);},[personalHistoryKnown]);
  // The catalog and its limits editor are one short round trip. Put focus
  // on the destination, not on BODY/the unrelated global navigation.
  const catalogVisit=useRef<{scope:string,section:string}|null>(null);
  useLayoutEffect(()=>{
    const section=solisRoute.hub==='operations'?solisRoute.section:'';
    const previous=catalogVisit.current;
    catalogVisit.current={scope:warmScope,section};
    if(previous?.scope!==warmScope||financialDataStatus!=='ready')return;
    if(previous.section==='categories'&&section==='limits')document.querySelector<HTMLElement>('[data-ledger-limits-heading]')?.focus();
    if(previous.section==='limits'&&section==='categories')document.querySelector<HTMLButtonElement>('[data-open-ledger-limits]')?.focus();
  },[solisRoute.hub,solisRoute.section,warmScope,financialDataStatus]);
  const feedLedger=drillDownState?.ledger;
  const ledgerVisit=JSON.stringify([warmScope,Boolean(settings.privacyMode)]);
  const ledgerOpen=Boolean(feedLedger&&feedLedger.visit===ledgerVisit&&financialDataStatus==='ready'&&personalHistoryKnown);
  useEffect(()=>{
    if(feedLedger&&!ledgerOpen)setDrillDownState(null);
  },[feedLedger,ledgerOpen]);
  const ledgerRows=useMemo(()=>{
    if(!feedLedger||!ledgerOpen)return [];
    // Preserve the existing pending-delete/undo visual until its own confirmation.
    const rows=pendingFeedDelete&&!displayTransactions.some(t=>t.id===pendingFeedDelete.id)?[...displayTransactions,pendingFeedDelete]:displayTransactions;
    return ledgerFeedRows(rows,feedLedger.scope,categories,displayMembers);
  },[feedLedger,ledgerOpen,pendingFeedDelete,displayTransactions,categories,displayMembers]);

  const [memberFilter, setMemberFilter] = useState<string | 'all'>('all');
  useLayoutEffect(()=>{
    setMemberFilter('all');setIsAddEventModalOpen(false);setSelectedEvent(null);eventEditSnapshot.current=null;setRepeatSource(null);setFeedDeleteSource(null);setConfirmedFeedDeletes([]);setPendingFeedDelete(null);setSelectedTx(null);setNewTransactionDate(null);setIslandOrigin(null);setIsAddModalOpen(false);setSelectedMandatoryExpense(null);mandatoryEditSnapshot.current=null;setIsMandatoryModalOpen(false);setEditingGoal(null);setIsGoalModalOpen(false);setImportPreview(null);setAlfaReviewOpen(false);setImportIssue(null);setImportReport(null);setDrillDownState(null);setIsDuplicatesOpen(false);setAssistantReconciliation(false);
  },[familyId,user?.uid,householdPersonal]);
  const transientIdentity=useRef(tabScope);
  useLayoutEffect(()=>{
    // App survives sign-out/sign-in. Dialog-open booleans are transient UI,
    // never transfer them or a notification target to another account/family.
    // Same-identity budget-mode and privacy changes retain the user's settings.
    if(transientIdentity.current===tabScope)return;
    transientIdentity.current=tabScope;
    setSettingsOpen(false);setSettingsStart(undefined);
    setIsAIChatOpen(false);setIslandAiMode(null);
    setShowNotifications(false);setNotificationFocusEvent(null);
    setSelectedDate(null);setPinMode(null);setTargetService(null);
  },[tabScope]);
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

  const categoryWrites=useRef(new Set<string>());
  const categoryAck=useRef(new Map<string,{id:string;seen:boolean}>());
  useEffect(()=>{if(!catalogReady)return;for(const [key,ack] of categoryAck.current){if(categories.some(item=>item.id===ack.id))ack.seen=true;else if(ack.seen)categoryAck.current.delete(key);}},[catalogReady,categories]);
  const handleAddCategoryBundle=async(rows:readonly Category[])=>{
    if(!rows.length)return;
    if(rows.length>100)throw new Error('Создавайте не более 100 категорий за один раз.');
    if(new Set(rows.map(row=>row.id)).size!==rows.length||rows.some(row=>!row.id||!row.label.trim()))throw new Error('Проверьте названия и идентификаторы категорий.');
    const stillCurrent=beginCatalogMutation();
    if(familyId&&financialDataStatus!=='ready')throw new Error('Дождитесь подтверждения финансовых данных.');
    const releases:Array<()=>void>=[];
    try{
      for(const row of rows){
        const key=categoryMutationKey(familyId,user?.uid,row);
        const existing=categories.find(item=>item.id!==row.id&&categoryMutationKey(familyId,user?.uid,item)===key);
        releases.push(beginCategoryWrite(categoryWrites.current,key,row.id,existing?.id??categoryAck.current.get(key)?.id));
      }
      if(familyId){if(rows.length===1)await addItem(familyId,'categories',rows[0]);else await addItemsBatch(familyId,'categories',[...rows]);}
      if(!stillCurrent())throw new Error('Семейное пространство изменилось. Проверьте обновлённый каталог.');
      for(const row of rows)categoryAck.current.set(categoryMutationKey(familyId,user?.uid,row),{id:row.id,seen:false});
      setCategories(prev=>{const next=new Map(prev.map(c=>[c.id,c]));for(const row of rows)next.set(row.id,row);return [...next.values()];});
    }finally{for(const release of releases)release();}
  };
  const handleAddCategory=async(newCategory:Category)=>handleAddCategoryBundle([newCategory]);

  const handleTransactionSubmit = async (txData: Omit<Transaction, 'id'>, manualOptions?:{allowUndo:boolean;subcategoryTouched?:boolean;categoryChoice?:EditCategoryChoice}) => {
    const initiatingScope=warmScopeRef.current;
    const editing = selectedTx;
    const expectedEdit=transactionEditSnapshot.current;
    const editUid=user?.uid,editMember=familyWorkspace.ownMemberId;
    if(!familyId||!editUid||!editMember)throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);
    const drawerAction=Boolean(editing||manualOptions);
    const editorIsCurrent=()=>editorEpochRef.current===editorEpoch&&editorOpen.current&&editorScope.current===initiatingScope;
    if(drawerAction&&!editorIsCurrent()||editing&&(!expectedEdit||expectedEdit.id!==editing.id))throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);
    const stillCurrent=beginCatalogMutation();
    const editScope:TransactionEditScope={uid:editUid,actorMemberId:editMember,policy:householdPersonal?'personal':'family',displayScope:householdPersonal||personalDisplayOnly?'own':'all'};
    const editCurrent=()=>stillCurrent()&&warmScopeRef.current===initiatingScope&&auth.currentUser?.uid===editUid&&(!drawerAction||editorIsCurrent());
    if(familyId&&financialDataStatus!=='ready')throw new Error('Дождитесь подтверждения финансовых данных.');
    if(repeatSource){const current=transactions.find(t=>t.id===repeatSource.id);if(!current||!sameWarmRow(repeatSource,current)||!canFeedRepeat(current))throw new Error('Исходная операция изменилась. Откройте её заново.');}
    if (householdPersonal) {
      const owner = familyWorkspace.ownMemberId;
      if (!owner || (editing && editing.memberId !== owner) || txData.memberId !== owner)
        throw new Error('В личном режиме доступны только собственные операции');
    }
    const transaction: Transaction = editing
      ? { ...txData, id: editing.id, userId: editing.userId }
      : { ...txData, id: Date.now().toString() + Math.random().toString(36).slice(2, 7) };

    if(editing)assertOrdinaryEditKeepsExplicitLinks(editing,transaction);
    // The transaction form does not expose goal metadata. Preserve a reviewed external transfer on edit.
    if(editing?.externalSavingsConfirmed===true&&!editing.linkedGoalId&&!transaction.linkedGoalId&&isSavingsTransfer(transaction))transaction.externalSavingsConfirmed=true;
    // Persist the goal link so future edits/deletions cannot select a different account.
    const before=editing&&isGoalSavingsTransfer(editing)?(editing.type==='expense'?editing.amount:-editing.amount):0;
    const after=isGoalSavingsTransfer(transaction)?(transaction.type==='expense'?transaction.amount:-transaction.amount):0;
    let affectedGoal: SavingsGoal|undefined,allowNewGoal=false;
    if(editing&&isGoalSavingsTransfer(editing)&&!editing.linkedGoalId)
      throw new Error('Перевод не привязан к накопительной цели. Сначала выполните сверку.');
    if(after!==0||before!==0){
      const requestedGoal=transaction.linkedGoalId||editing?.linkedGoalId;
      const availableGoals=editScope.displayScope==='own'?goals.filter(g=>g.memberId===editMember):goals;
      if(requestedGoal&&!availableGoals.some(g=>g.id===requestedGoal))throw new Error('Накопительная цель недоступна');
      const candidate=applySavingsTransferToGoals(availableGoals,Math.abs(after||before),after>0,requestedGoal).affectedGoal;
      allowNewGoal=!availableGoals.some(g=>g.id===candidate.id);
      affectedGoal=allowNewGoal?{...candidate,memberId:transaction.memberId}:candidate;
      if(editScope.displayScope==='own'&&affectedGoal.memberId!==editMember)throw new Error('Цель принадлежит другому участнику');
      if(after!==0)transaction.linkedGoalId=affectedGoal.id;
      else delete transaction.linkedGoalId;
    }

    // Never report a saved operation without an acknowledged family write.
    if (!familyId) throw new Error('Семейное пространство не загружено. Операция не сохранена.');
    if(warmScopeRef.current===initiatingScope)warmStatus.publish('pending','Сохраняем операцию…');
    try{
      const assertCurrent=()=>{if(!editCurrent())throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);};
      if(editing&&expectedEdit){
        await saveOrdinaryTransactionEdit(familyId,transaction,{expected:expectedEdit,subcategoryTouched:Boolean(manualOptions?.subcategoryTouched),categoryChoice:manualOptions?.categoryChoice},editScope,assertCurrent,affectedGoal,allowNewGoal);
      }else await saveOrdinaryTransactionAdd(familyId,transaction,editScope,assertCurrent,affectedGoal,allowNewGoal);
    }catch(error){if(warmScopeRef.current===initiatingScope&&(!editing||editCurrent()))warmStatus.publish('error',error instanceof Error&&error.message===STALE_TRANSACTION_EDIT?STALE_TRANSACTION_EDIT:String((error as {code?:string})?.code).includes('permission-denied')?'Операция не сохранена':'Сохранение не подтверждено');throw error;}
    if(!editCurrent())throw new Error(TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE);
    if(warmScopeRef.current===initiatingScope){const uid=user?.uid,own=members.find(m=>m.userId===uid)?.id;
      const undo=!editing&&manualOptions?.allowUndo&&uid&&own&&warmOrdinaryOwnTransaction(transaction,uid,own)&&warmOrdinaryCategory(transaction.category,categories)&&!matchesWarmObligation(transaction,financialSettings.mandatoryExpenses)&&!matchesWarmObligation(transaction,financialSettings.personalMandatoryExpenses)?{scope:initiatingScope,familyId,uid,memberId:own,personalPolicy:householdPersonal,snapshot:transaction,createdAt:Date.now()}:undefined;
      warmStatus.publish('success',editing?'Изменения сохранены':repeatSource?'Повторная операция сохранена':'Операция сохранена',undo);
    }

    if(warmScopeRef.current!==initiatingScope)return; // A confirmed old-scope write must not patch the new view.
    // A confirmed edit must not overwrite a newer listener snapshot or drop
    // preserved server metadata. The scoped Firestore listener publishes it.
    if(!editing)setTransactions(prev=>reconcileConfirmedTransaction(prev,transaction));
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

  const learnedRuleScopeKey=JSON.stringify([warmScope,Boolean(settings.privacyMode)]);
  const learnedRuleVisitRef=useRef({key:learnedRuleScopeKey,generation:0});
  if(learnedRuleVisitRef.current.key!==learnedRuleScopeKey)learnedRuleVisitRef.current={key:learnedRuleScopeKey,generation:learnedRuleVisitRef.current.generation+1};
  const learnedRuleVisit=learnedRuleVisitRef.current.generation;
  const ruleHistoryRef=useRef<{visit:number;rows:Transaction[]}|null>(null);
  const ruleOwnOnly=householdPersonal||personalDisplayOnly||budgetMode==='personal';
  // Hold only last confirmed candidate references within the same visit. The
  // just-saved editor may be pending on the listener; the server rechecks all
  // current rows before any updates, and the previous visit is never reused.
  if(ruleHistoryRef.current?.visit!==learnedRuleVisit)ruleHistoryRef.current=null;
  if(financialDataStatus==='ready'&&catalogReady&&familyWorkspace.ownMemberId)ruleHistoryRef.current={visit:learnedRuleVisit,rows:ruleOwnOnly?displayTransactions.filter(row=>row.memberId===familyWorkspace.ownMemberId):displayTransactions};
  const handleLearnRule = async (rule: LearnedRule) => {
    let ruleSaved=false;
    const uid=user?.uid,memberId=familyWorkspace.ownMemberId;
    let current=()=>learnedRuleVisitRef.current.generation===learnedRuleVisit&&Boolean(uid&&auth.currentUser?.uid===uid);
    try {
      if(!familyId||!uid||!memberId||!ruleHistoryRef.current||ruleHistoryRef.current.visit!==learnedRuleVisit)throw new Error('Дождитесь подтверждения операций и профиля.');
      const stillCurrent=beginCatalogMutation();const visitCurrent=current;current=()=>visitCurrent()&&stillCurrent();
      const assertCurrent=()=>{if(!current()||!navigator.onLine)throw new Error('Область бюджета изменилась.');};
      const scope:LearnedRuleScope={familyId,uid,memberId,policy:householdPersonal?'personal':'family',displayScope:ruleOwnOnly?'own':'all'};
      assertCurrent();
      const candidateIds=learnedRuleCandidateIds(ruleHistoryRef.current.rows,rule,scope);
      await appendLearnedRule(scope,rule,assertCurrent);
      ruleSaved=true;assertCurrent();
      const result=await applyLearnedRuleToExistingTransactions({...scope,rule,candidateIds},assertCurrent);
      if(!current())return;
      const summary=`Правило сохранено. Обновлено обычных операций: ${result.changed}.`;
      // Do not patch stale full transaction records here: the confirmed scoped
      // listener remains the authority, including concurrent edits/deletions.
      if(result.denied||result.unprocessed)toast.warning(`${summary} Не подтверждено: ${result.denied}; не обработано: ${result.unprocessed}. Проверьте историю.`);
      else if(result.skipped||result.missing)toast.warning(`${summary} Для отдельной проверки: ${result.skipped}; уже отсутствуют: ${result.missing}.`);
      else toast.success(summary);
    } catch (error) {
      if(!current())return;
      console.error('Failed to learn bank category rule',error);
      toast.error(ruleSaved?'Правило сохранено; обновление истории не подтверждено. Проверьте историю операций.':'Сохранение правила не подтверждено. Проверьте соединение и список правил.');
    }
  };

  const feedOwner=familyId?familyWorkspace.ownMemberId??undefined:members.find(m=>m.userId===user?.uid)?.id;
  const canEditExplicitPaymentLink=Boolean(selectedTx&&familyId&&user?.uid&&feedOwner&&selectedTx.memberId===feedOwner&&selectedTx.type==='expense'&&!isOfflineMode&&isOnline&&!settings.privacyMode&&!personalDisplayOnly&&financialDataStatus==='ready'&&settingsReady&&familyWorkspace.membersStatus==='ready'&&familyWorkspace.ownMemberId===feedOwner);
  const explicitLinkUnavailableReason=canEditExplicitPaymentLink?undefined:personalDisplayOnly||settings.privacyMode?'Явная связь редактируется в открытом общем бюджете.':!familyId||!user?.uid||isOfflineMode?'Для изменения явной связи нужен подключённый профиль.':!isOnline||!settingsReady||financialDataStatus!=='ready'?'Дождитесь подключения и подтверждения финансовых данных.':selectedTx?.type!=='expense'?'Явная связь доступна только для расходов.':'Изменять связь можно только для собственной операции в подтверждённом профиле.';
  const prepareExplicitPaymentLink=(targetBillId:string|null):ExplicitPaymentLinkReview=>{
    if(!canEditExplicitPaymentLink||!selectedTx||!feedOwner)throw new Error('Изменение связи недоступно в текущем режиме.');
    const current=transactions.find(row=>row.id===selectedTx.id);
    if(!current)throw new Error('Операция недоступна.');
    assertExplicitLinkSourceUnchanged(selectedTx,current);
    const snapshot=structuredClone({source:current,expectedSettings:{mandatoryExpenses:financialSettings.mandatoryExpenses??[],manualPaidExpenses:financialSettings.manualPaidExpenses},expectedDebts:debts});
    const plan=planExplicitPaymentLinkEdit({source:snapshot.source,targetBillId,bills:snapshot.expectedSettings.mandatoryExpenses,debts:snapshot.expectedDebts,manualPaidExpenses:snapshot.expectedSettings.manualPaidExpenses,ownerId:feedOwner,asOfDay:budgetToday});
    return {...snapshot,plan};
  };
  const submitExplicitPaymentLink=async(review:ExplicitPaymentLinkReview)=>{
    if(!canEditExplicitPaymentLink||!selectedTx||selectedTx.id!==review.source.id||!familyId||!user?.uid||!feedOwner)throw new Error('Изменение связи недоступно в текущем режиме.');
    const initiatingScope=warmScopeRef.current,uid=user.uid;
    const assertScope=()=>{if(warmScopeRef.current!==initiatingScope||auth.currentUser?.uid!==uid||!editorOpen.current)throw new Error('Профиль изменился. Откройте операцию заново.');};
    await commitExplicitPaymentLinkEdit({familyId,uid,ownerId:feedOwner,householdPersonal,...review},assertScope);
    assertScope();warmStatus.publish('success','Связь операции сохранена');
  };

  const overviewLedgerSequence=useRef(0),[overviewLedgerIntent,setOverviewLedgerIntent]=useState<SolisLedgerIntent|null>(null);
  const openOverviewLedger=()=>{
    if(financialDataStatus!=='ready')return;
    const personalFilter=!(householdPersonal||personalDisplayOnly)&&budgetMode==='personal';
    const own=personalFilter?(isOfflineMode?feedOwner:familyWorkspace.membersStatus==='ready'?familyWorkspace.ownMemberId:null):null;
    if(personalFilter&&!own){toast.error('Личный профиль не привязан. Настройте участника семьи.');return;}
    setOverviewLedgerIntent({id:++overviewLedgerSequence.current,scope:warmScope,memberId:own??'all'});
    goSolis(solisCanonical('budget'));
  };
  useEffect(()=>{if(overviewLedgerIntent&&(overviewLedgerIntent.scope!==warmScope||solisRoute.hub!=='operations'||solisRoute.section!=='txs'))setOverviewLedgerIntent(null);},[overviewLedgerIntent,warmScope,solisRoute.hub,solisRoute.section]);
  const canFeedRepeat=(row:Transaction)=>Boolean(familyId&&user?.uid&&feedOwner&&financialDataStatus==='ready'&&navigator.onLine&&!settings.privacyMode&&warmRepeatEligible(row,user.uid,feedOwner,categories,financialSettings.mandatoryExpenses,financialSettings.personalMandatoryExpenses));
  const canFeedDelete=(row:Transaction)=>Boolean(canFeedRepeat(row)&&user?.uid&&feedOwner&&warmOrdinaryOwnTransaction(row,user.uid,feedOwner));
  const openFeedAction=(row:Transaction,kind:'repeat'|'delete')=>{
    const current=transactions.find(t=>t.id===row.id);
    if(!current||!sameWarmRow(row,current)||!(kind==='repeat'?canFeedRepeat(current):canFeedDelete(current))){toast.error('Операция недоступна или изменилась');return;}
    setIslandOrigin(null);setNewTransactionDate(kind==='repeat'?new Date():null);
    setRepeatSource(kind==='repeat'?current:null);setFeedDeleteSource(kind==='delete'?current:null);
    setSelectedTx(kind==='delete'?current:null);setIsAddModalOpen(true);
  };
  const handleEditTransaction = (tx: Transaction) => {
    try{transactionEditSnapshot.current=captureTransactionEditSnapshot(tx);}catch{toast.error(LEGACY_TRANSACTION_EDIT);return;}
    setRepeatSource(null);setFeedDeleteSource(null);setIslandOrigin(null);setNewTransactionDate(null);setSelectedTx({...tx});setIsAddModalOpen(true);
  };

  const pendingMandatoryPaid=useRef(new Set<string>());
  const handleToggleMandatoryPaid = async (expenseId: string) => {
    const initiatingScope=warmScopeRef.current;
    if(pendingMandatoryPaid.current.has(expenseId))return;
    const monthKey = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`;
    const monthIds = financialSettings.manualPaidExpenses?.[monthKey] || [];
    const paid = !monthIds.includes(expenseId);
    const nextMonthIds = paid ? [...monthIds, expenseId] : monthIds.filter(id => id !== expenseId);
    const bill = (financialSettings.mandatoryExpenses || []).find(item => item.id === expenseId);
    if(!bill||personalDisplayOnly&&!displaySettings.mandatoryExpenses?.some(item=>item.id===expenseId)){toast.error('Платёж недоступен');return;}
    pendingMandatoryPaid.current.add(expenseId);
    try {
      const {debtChanges,balanceRestored}=planMandatoryDebtChanges([expenseId],debts,transactions,financialSettings,currentMonth,paid,budgetToday);
      if(personalDisplayOnly&&debtChanges.some(change=>!displayDebts.some(debt=>debt.id===change.id)))throw new Error('Связанный долг недоступен в личном режиме.');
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
      const currentWorkspace=beginWorkspaceMutation('plans');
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
      if(!currentWorkspace())throw new Error('Сеанс календаря изменился. Удаление подтверждено в предыдущем сеансе. Проверьте обновлённый календарь.');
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
          const format=partitionAlfaFormatConflicts(allRows,[...transactions,...alfaReviewEntries.map(entry=>entry.row)]);
          const plan=planAlfaReview(allRows,categories,memberId,autoSavings);
          assertScope();
          // Preserve legacy duplicate detection. Do not turn approximate matches into
          // confirmed server IDs or create replacements merely to acknowledge a file.
          const {candidates,allowed,blockedIds}=admitAlfaReviewRows(allRows,transactions,plan,format.blockedIds);
          reviewWriteStarted=true;
          const created=await stageAlfaReview(familyId,uid,memberId,candidates,assertScope,autoSavings);
          assertScope();
          const verified=await verifyAlfaReview(familyId,uid,memberId,allowed.map(row=>row.id),new Set(created.map(row=>row.id)),assertScope);
          const result={...verified,requested:allRows.length,unverified:verified.unverified+blockedIds.size,fileSha256};
          if(blockedIds.size)toast.warning('Возможные повторы: '+blockedIds.size+'. Эти операции не записаны. Откройте XLSX вручную для сверки.');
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
      const currentWorkspace=beginWorkspaceMutation('shopping');
      const pantryItem: PantryItem = { id: generateUniqueId(), title: item.title, amount: item.amount || '1', unit: item.unit, category: item.category, addedDate: new Date().toISOString() };
      await moveShoppingToPantry(familyId, item.id, pantryItem);
      if(!currentWorkspace())return;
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
  const shoppingTelegramSubscriptionReady=Boolean(familyId&&user?.uid&&!isAuthLoading&&settingsReady&&workspaceConfirmed.shopping);
  const shoppingTelegramBinding=settings.telegramState?.binding;
  const shoppingTelegramId=settings.telegramState?.lastShoppingMessageId;
  const handleSendShoppingToTelegram = async (_itemsListToUse?: ShoppingItem[]) => {
    const initiatingScope=warmScopeRef.current;
    if(!shoppingTelegramReady||!familyId||!user?.uid){toast.error('Дождитесь загрузки списка и настроек Telegram.');return false;}
    let stillCurrent:()=>boolean;try{stillCurrent=beginWorkspaceMutation('shopping');}catch(error){toast.error(error instanceof Error?error.message:'Список покупок не подтверждён');return false;}
    const loading=toast.loading('Синхронизация списка с Telegram…');
    const result=await syncShoppingTelegram(familyId,user.uid,shoppingTelegramConfig,true).catch(()=>({status:'failed' as const,error:'Не удалось синхронизировать список'}));
    toast.dismiss(loading);
    if(!stillCurrent())return false;
    if(result.status==='sent'||result.status==='edited'){
      toast.success(result.status==='sent'?'Список отправлен. Автообновление включено.':'Список в Telegram обновлён.');
      if(warmScopeRef.current===initiatingScope)warmStatus.publish('success',result.status==='sent'?'Список отправлен в Telegram':'Список обновлён в Telegram');
      return true;
    }
    toast.error(result.error||(result.status==='offline'?'Нет интернета. Повторите первую отправку после подключения.':result.status==='busy'?'Список уже синхронизируется. Повторите чуть позже.':'Настройте Telegram и повторите отправку.'));
    return false;
  };
  useEffect(()=>{
    if(!shoppingTelegramSubscriptionReady||!familyId||!user?.uid||!shoppingTelegramBinding||!shoppingTelegramId)return;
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
  },[shoppingTelegramSubscriptionReady,familyId,user?.uid,shoppingTelegramConfig,shoppingTelegramBinding,shoppingTelegramId,settings.shoppingTemplate]);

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
      const currentWorkspace=beginWorkspaceMutation('plans');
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
      if(!currentWorkspace())throw new Error('Сеанс календаря изменился. Сохранение подтверждено в предыдущем сеансе. Проверьте обновлённый календарь.');
      if(warmScopeRef.current!==initiatingScope)return;
      setIsAddEventModalOpen(false);
      if (settings.autoSendEventsToTelegram) void handleSendEventToTelegram(e);
      toast.success('Событие сохранено');if(warmScopeRef.current===initiatingScope)warmStatus.publish('success','Событие сохранено');
  };

  const bulkScope=(mode:'period'|'duplicates'):BulkDeleteScope=>{
    if(!maintenanceReady||personalDisplayOnly||settings.privacyMode||mode==='period'&&householdPersonal)throw Error(BULK_DELETE_SCOPE);
    const demo=!familyId&&isOfflineMode;
    const owner=familyWorkspace.ownMemberId??(demo?members.find(m=>m.userId===user?.uid)?.id:undefined);
    if(!user?.uid||!owner||(!demo&&(!familyId||!navigator.onLine||auth.currentUser?.uid!==user.uid)))throw Error(BULK_DELETE_SCOPE);
    return {familyId:familyId??'demo',uid:user.uid,actorMemberId:owner,policy:householdPersonal?'personal':'family',displayScope:householdPersonal?'own':'all'};
  };
  const bulkScopeKey=JSON.stringify([warmScope,maintenanceGeneration,Boolean(settings.privacyMode)]);
  const bulkReviewScope=useRef({key:bulkScopeKey,epoch:0});
  if(bulkReviewScope.current.key!==bulkScopeKey)bulkReviewScope.current={key:bulkScopeKey,epoch:bulkReviewScope.current.epoch+1};
  const maintenanceReadyRef=useRef({ready:maintenanceReady,epoch:0});
  if(maintenanceReadyRef.current.ready!==maintenanceReady)maintenanceReadyRef.current={ready:maintenanceReady,epoch:maintenanceReadyRef.current.epoch+(maintenanceReady?0:1)};
  const reviewBulkDeletion=(plan:BulkDeletePlan):BulkDeleteReview=>{
    const epoch=bulkReviewScope.current.epoch,readEpoch=maintenanceReadyRef.current.epoch;
    if(!familyId)return {count:plan.selected.length,canCommit:false,isScopeCurrent:()=>bulkReviewScope.current.epoch===epoch,isCurrent:()=>bulkReviewScope.current.epoch===epoch&&maintenanceReadyRef.current.epoch===readEpoch,commit:async()=>{throw Error('Семейное пространство не загружено. Удаление не выполнено.');}};
    const fid=familyId,uid=plan.scope.uid,scope=warmScopeRef.current,visit=beginMemberMutation();
    let running=false,finished=false;
    const current=()=>visit()&&warmScopeRef.current===scope&&auth.currentUser?.uid===uid&&bulkReviewScope.current.epoch===epoch;
    const reviewCurrent=()=>current()&&(running||finished||maintenanceReadyRef.current.epoch===readEpoch);
    const assertCurrent=()=>{if(!current()||!navigator.onLine)throw Error(BULK_DELETE_SCOPE);};
    return {count:plan.selected.length,canCommit:true,isScopeCurrent:current,isCurrent:reviewCurrent,commit:async()=>{
      if(running||finished)throw Error(BULK_DELETE_SCOPE);
      if(!current())return 'superseded';
      if(!maintenanceReadyRef.current.ready||maintenanceReadyRef.current.epoch!==readEpoch)throw Error('Дождитесь подтверждения истории операций.');
      running=true;
      try{
        const count=await commitBulkTransactionDeletion(fid,plan,assertCurrent);
        finished=true;
        if(!current())return 'superseded';
        toast.success(`Удалено ${count} операций`);
        return 'committed';
      }catch(error){if(!current())return 'superseded';throw Error(transactionDeleteError(error));}
      finally{running=false;}
    }};
  };
  const preparePeriodDeletion=(startDate:string,endDate:string)=>reviewBulkDeletion(planPeriodDeletion(maintenanceTransactions,startDate,endDate,bulkScope('period')));
  const prepareDuplicateDeletion=(ids:string[],groups:readonly {key:string;items:readonly {id:string}[]}[],ignored:readonly string[])=>reviewBulkDeletion(planDuplicateDeletion(maintenanceTransactions,groups,ids,bulkScope('duplicates'),ignored));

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
  if(user&&!familyId&&!isOfflineMode)return <TerraSplash failed onRetry={retryMembership} onLogout={()=>void logout()} />;
  if (!user) return <LoginScreen installedApp={installedApp} />;
  if (pinMode === 'unlock') return <Suspense fallback={null}><PinScreen mode="unlock" savedPin={settings.pinCode} onSuccess={() => setPinMode(null)} onForgot={() => logout()} /></Suspense>;

  return (
    <PendingReviewCountContext.Provider value={pendingReviewCount}><SolisChromeContext.Provider value={true}>
    <div data-terra-shell data-solis-shell="solis" data-solis-active-tab={activeTab} data-solis-hub={solisRoute.hub} data-solis-section={solisRoute.section} data-solis-privacy={Boolean(settings.privacyMode)} data-keyboard-open={mobileViewport.keyboardOpen?'true':'false'} style={mobileViewport.height===null?undefined:{height:mobileViewport.height}} className="terra-shell h-[100dvh] w-full bg-[var(--terra-canvas)] text-[var(--terra-ink)] flex flex-col overflow-hidden font-sans relative selection:bg-primary/20 selection:text-primary-dark">
      <SolisAtmosphere/>
      <TerraToaster scope={JSON.stringify([tabScope,activeTab])} theme={resolvedTheme === 'dark' ? 'dark' : 'light'} />

      <SolisHeader route={solisRoute} month={currentMonth} onMonthChange={setCurrentMonth}
        showScope={(activeTab==='overview'||solisRoute.hub==='finance'&&solisRoute.section==='analytics')&&!householdPersonal&&!personalDisplayOnly&&members.length>1&&settingsReady&&financialDataStatus==='ready'}
        mode={budgetMode} onModeChange={setBudgetMode} privacy={Boolean(settings.privacyMode)} onPrivacy={()=>updateSettings({privacyMode:!settings.privacyMode})}
        theme={resolvedTheme} onTheme={()=>updateSettings({theme:resolvedTheme==='dark'?'light':'dark'})}
        onOpenAI={()=>setIsAIChatOpen(true)} onNotifications={()=>setShowNotifications(true)} onSettings={()=>openSolisSettings()}/>
      {solisRoute.hub!=='overview'&&<div className="solis-section-strip" data-testid="solis-section-strip" aria-label="Разделы текущей области">
        {solisRoute.hub==='operations'&&<>
          {(visibleTabIds.includes('budget')||activeTab==='budget')&&<>
            <button type="button" data-solis-section-button="txs" aria-current={solisRoute.section==='txs'?'page':undefined} onClick={()=>goSolis(solisCanonical('budget'))}>Лента</button>
            <button type="button" data-solis-section-button="categories" aria-current={['categories','limits'].includes(solisRoute.section)?'page':undefined} onClick={()=>goSolis({hub:'operations',section:'categories',tab:'budget'})}>Категории и правила</button>
            <button type="button" data-solis-section-button="import" aria-current={solisRoute.section==='import'?'page':undefined} onClick={()=>goSolis({hub:'operations',section:'import',tab:'budget'})}>Импорт Альфа</button>
          </>}
          {(visibleTabIds.includes('services')||activeTab==='services')&&<button type="button" data-solis-section-button="receipts" aria-current={solisRoute.section==='receipts'?'page':undefined} onClick={()=>goService('receipts')}>Чек / QR</button>}
        </>}
        {solisRoute.hub==='finance'&&<>
          {(visibleTabIds.includes('budget')||activeTab==='budget')&&<>
            <button type="button" data-solis-section-button="payments" aria-current={solisRoute.section==='payments'?'page':undefined} onClick={()=>goSolis({hub:'finance',section:'payments',tab:'budget'})}>Обязательные</button>
            <button type="button" data-solis-section-button="savings" aria-current={solisRoute.section==='savings'?'page':undefined} onClick={()=>goSolis({hub:'finance',section:'savings',tab:'budget'})}>Накопления</button>
          </>}
          {(visibleTabIds.includes('services')||activeTab==='services')&&<button type="button" data-solis-section-button="debts" aria-current={solisRoute.section==='debts'?'page':undefined} onClick={()=>goService('debts')}>Долги</button>}
          {(visibleTabIds.includes('budget')||activeTab==='budget')&&<>
            <button type="button" data-solis-section-button="subscriptions" aria-current={solisRoute.section==='subscriptions'?'page':undefined} onClick={()=>goSolis({hub:'finance',section:'subscriptions',tab:'budget'})}>Подписки</button>
            <button type="button" data-solis-section-button="analytics" aria-current={solisRoute.section==='analytics'?'page':undefined} onClick={()=>goSolis({hub:'finance',section:'analytics',tab:'budget'})}>Аналитика</button>
            <button type="button" data-solis-section-button="dashboard" aria-current={solisRoute.section==='dashboard'?'page':undefined} onClick={()=>navigateMenu('budget-dashboard')}>Бюджет</button>
          </>}
        </>}
        {solisRoute.hub==='home'&&<>
          {(visibleTabIds.includes('shopping')||activeTab==='shopping')&&<><button type="button" data-solis-section-button="shopping" aria-current={solisRoute.section==='shopping'?'page':undefined} onClick={()=>goSolis(solisCanonical('shopping'))}>Покупки</button><button type="button" data-solis-section-button="pantry" aria-current={solisRoute.section==='pantry'?'page':undefined} onClick={()=>goSolis({hub:'home',section:'pantry',tab:'shopping'})}>Запасы</button></>}
          {(visibleTabIds.includes('plans')||activeTab==='plans')&&<button type="button" data-solis-section-button="calendar" aria-current={solisRoute.section==='calendar'?'page':undefined} onClick={()=>goSolis(solisCanonical('plans'))}>Календарь</button>}
          {(visibleTabIds.includes('services')||activeTab==='services')&&<><button type="button" data-solis-section-button="services" aria-current={solisRoute.section==='services'?'page':undefined} onClick={()=>goService('menu')}>Сервисы</button><button type="button" data-solis-section-button="wallet" aria-current={solisRoute.section==='wallet'?'page':undefined} onClick={()=>goService('wallet')}>Карты</button></>}
        </>}
        {solisRoute.hub==='family'&&<>
          {(visibleTabIds.includes('chat')||activeTab==='chat')&&<><button type="button" data-solis-section-button="space" aria-current={solisRoute.section==='space'?'page':undefined} onClick={()=>goSolis({hub:'family',section:'space',tab:'chat'})}>Семья</button><button type="button" data-solis-section-button="chat" aria-current={solisRoute.section==='chat'?'page':undefined} onClick={()=>goSolis(solisCanonical('chat'))}>Чат</button></>}
          <button type="button" onClick={()=>openSolisSettings('account')}>Профиль</button>
        </>}
      </div>}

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
            <div key={tabScope+'-overview'} data-tab-panel="overview" {...routeMotionAttrs('overview')} className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'overview' ? 'flex' : 'hidden'}`}>
                {financialDataStatus!=='ready'?<FinancialDataState status={financialDataStatus} slow={financialReadDelayed} stage={financialReadStage} retryAllowed={financialReadRetryAllowed} profileMissing={financialProfileMissing} onRetry={retryFinancialData} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>:<TerraOverview
                    onOpenNotifications={()=>setShowNotifications(true)}
                    onOpenAddModal={()=>{setIslandOrigin(null);setNewTransactionDate(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
                    onOpenAddModalForDate={date=>{setIslandOrigin(null);setNewTransactionDate(date);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
                    onAddCategory={handleAddCategory} onAddCategoryBundle={handleAddCategoryBundle}
                    onOpenAIChat={() => setIsAIChatOpen(true)}
                    onOpenSettings={() => setIsSettingsOpen(true)}
                    onEditTransaction={handleEditTransaction}
                    onNavigateTab={navigateMenu} onNavigateSolis={goSolis} onOpenSolisHistory={openOverviewLedger} solisActive={activeTab==='overview'&&!pendingHub}
                    onDrillDown={(catId) => {if(personalHistoryKnown)setDrillDownState({ categoryId: catId,actualOnly:true });}}
                    onEditMandatoryExpense={(expense) => {
                        mandatoryEditSnapshot.current={settings:financialSettings,debts};
                        setSelectedMandatoryExpense(financialSettings.mandatoryExpenses.find(item=>item.id===expense.id)??expense);
                        setIsMandatoryModalOpen(true);
                    }}
                    currentMonth={currentMonth}
                    onMonthChange={setCurrentMonth}
                    onOpenAddEventModal={() => {
                        if(!familyCalendarReady||familyId&&!familyWorkspace.ownMemberId)return;
                        eventEditSnapshot.current=capturePlanEdit(null,events);setSelectedEvent(null);
                        setIsAddEventModalOpen(true);
                    }}
                    onEditEvent={(ev) => {
                        if(!familyCalendarReady||familyId&&!familyWorkspace.ownMemberId)return;
                        try{eventEditSnapshot.current=capturePlanEdit(ev,events);setSelectedEvent(ev);setIsAddEventModalOpen(true);}catch(error){toast.error(error instanceof Error?error.message:'Событие недоступно');}
                    }}
                />}
            </div>
            
            <div key={tabScope+'-budget'} data-tab-panel="budget" {...routeMotionAttrs('budget')} className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'budget' ? 'flex' : 'hidden'}`}>
                {mountTab('budget') && <Suspense fallback={<TabLoading/>}>
                  {financialDataStatus!=='ready'?(activeTab==='budget'&&solisRoute.hub==='finance'&&solisRoute.section==='subscriptions'?<SolisSubscriptionsGap onPayments={()=>goSolis({hub:'finance',section:'payments',tab:'budget'})}/>:<FinancialDataState status={financialDataStatus} slow={financialReadDelayed} stage={financialReadStage} retryAllowed={financialReadRetryAllowed} profileMissing={financialProfileMissing} onRetry={retryFinancialData} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>):<>
                  <div className={(solisRoute.hub==='operations'&&['categories','import'].includes(solisRoute.section)||solisRoute.hub==='finance'&&['analytics','subscriptions'].includes(solisRoute.section))?'hidden':'flex flex-col min-h-0 min-w-0 flex-1 overflow-hidden'}>
                  <TerraBudget solisFinance={solisRoute.hub==='finance'&&(solisRoute.section==='payments'||solisRoute.section==='savings')?solisRoute.section:undefined}
                    solisLimits={solisRoute.hub==='operations'&&solisRoute.section==='limits'} onCloseSolisLimits={()=>goSolis({hub:'operations',section:'categories',tab:'budget'})}
                    solisLedgerIntent={solisRoute.hub==='operations'&&solisRoute.section==='txs'&&overviewLedgerIntent?.scope===warmScope?overviewLedgerIntent:undefined}
                    onSolisLedgerIntentConsumed={id=>setOverviewLedgerIntent(previous=>previous?.id===id?null:previous)}
                    onOpenSavingsAccounts={()=>openSolisSettings('accounts')}
                    onOpenSavingsPlan={()=>openSolisSettings('budget')}
                    onOpenSavingsTransfer={direction=>{if(financialDataStatus!=='ready'||!displaySettings.savingsAccountOpening||settings.privacyMode||!user||!familyId||!isOnline||!feedOwner||editorOpen.current)return;warmStatus.clear();setIslandOrigin(null);setNewTransactionDate(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true,direction);}}
                    onEditSavingsGoal={goal=>{if(settings.privacyMode||financialDataStatus!=='ready'||!user||!familyId||!isOnline||!feedOwner)return;setEditingGoal(goal);setIsGoalModalOpen(true);}}
                    solisConfirmedPulse={solisConfirmedPulse} onSolisPulseConsumed={consumeSolisConfirmedPulse} solisLedger={solisRoute.hub==='operations'&&solisRoute.section==='txs'} onOpenFeed={scope=>setDrillDownState({categoryId:'all',initialView:'inspector',ledger:{scope,visit:ledgerVisit,month:currentMonth}})}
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
                    onAddCategory={handleAddCategory} onAddCategoryBundle={handleAddCategoryBundle}
                    onOpenTrainModal={() => setDrillDownState({ categoryId: 'other' })}
                    onImportClick={() => {if(!importingRef.current)document.getElementById('import-input')?.click();}}
                    onPreviewAlfaFile={previewAlfaFile}
                    onToggleMandatoryPaid={handleToggleMandatoryPaid}
                    onSelectCategory={(catId,memberId) => setDrillDownState({ categoryId: catId, budgetMemberId:memberId,budgetMonthScope:true,actualOnly:true })}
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
                /></div>
                {activeTab==='budget'&&solisRoute.hub==='operations'&&['categories','limits'].includes(solisRoute.section)&&
                  <div key={warmScope+':catalog:'+Boolean(settings.privacyMode)} hidden={solisRoute.section==='limits'} data-solis-operations-view="categories" className={solisRoute.section==='limits'?'hidden':'solis-operations-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain'}><div className="solis-operations-page">
                    <header className="solis-operations-heading"><div><h1>Категории и правила</h1><p>Справочник операций, лимиты и правила их распознавания</p></div></header>
                    <SolisCategories solis settings={displaySettings} categories={categories}
                      onUpdateCategories={updateCategoriesFromSettings} onDeleteCategory={deleteCategoryFromSettings}
                      learnedRules={learnedRules} onUpdateRules={setLearnedRules} localRuleIds={localRuleIds} onDeleteRule={deleteLearnedRule}
                      canDeleteCategory={catalogReady&&!householdPersonal&&!personalDisplayOnly&&familyWorkspace.isOwner&&familyWorkspace.members.length===1&&financialDataStatus==='ready'&&Boolean(user&&!isOfflineMode&&isOnline)}
                      transactions={transactions} categoryReadOnly={!familyId||isOfflineMode||!isOnline} onOpenLimits={()=>goSolis({hub:'operations',section:'limits',tab:'budget'})}/>
                  </div></div>}
                {activeTab==='budget'&&solisRoute.hub==='operations'&&solisRoute.section==='import'&&
                  <SolisImportWorkspace uid={user?.uid} familyId={familyId} offline={isOfflineMode} privacyMode={Boolean(settings.privacyMode)}
                    canImport={financialDataStatus==='ready'&&!isImporting&&!importPreview} busy={isImporting}
                    pendingCount={pendingReviewCount} reviewAvailable={reviewCanOpen} onReview={openAlfaReview}
                    onChoose={()=>{if(!importingRef.current)document.getElementById('import-input')?.click();}} onFile={file=>void handleImport(file)}
                    onPreviewFile={previewAlfaFile}/>}
                {activeTab==='budget'&&solisRoute.hub==='finance'&&solisRoute.section==='analytics'&&
                  (catalogReady?<SolisFinanceAnalytics key={warmScope} transactions={filteredTransactions} categories={categories}
                    members={householdPersonal||personalDisplayOnly?displayMembers:members} month={currentMonth} budgetToday={budgetToday} privacy={Boolean(settings.privacyMode)}
                    scopeLabel={householdPersonal||personalDisplayOnly||budgetMode==='personal'?'Личные операции':'Все участники'}
                    scopeKnown={personalHistoryKnown}
                    onDetail={categoryId=>{if(!personalHistoryKnown)return;setDrillDownState({categoryId,initialView:'analytics',budgetMonthScope:true,actualOnly:true,budgetMemberId:!householdPersonal&&!personalDisplayOnly&&budgetMode==='personal'?feedOwner:undefined});}}/>:<FinancialDataState status={catalogStatus==='ready'?'loading':catalogStatus} section="категории" onRetry={retryWorkspace} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>)}
                {activeTab==='budget'&&solisRoute.hub==='finance'&&solisRoute.section==='subscriptions'&&<SolisSubscriptionsGap onPayments={()=>goSolis({hub:'finance',section:'payments',tab:'budget'})}/>}
                  </>}
                </Suspense>}

            </div>
            
            <div key={tabScope+'-plans'} data-tab-panel="plans" {...routeMotionAttrs('plans')} className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'plans' ? 'flex' : 'hidden'}`}>
              {workspaceStatuses.plans!=='ready'&&!(workspaceStatuses.plans==='pending'&&workspaceConfirmed.plans)?<FinancialDataState status={workspaceStatuses.plans} section="планы" onRetry={retryWorkspace} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>:<>{workspaceStatuses.plans==='pending'&&<p role="status" className="text-xs text-[var(--terra-muted)] p-2">Календарь синхронизируется. Показаны подтверждённые записи.</p>}<FamilyPlans active={activeTab==='plans'&&!pendingHub}
                events={events} 
                focusEvent={notificationFocusEvent}
                setEvents={setEvents} 
                settings={settings} 
                members={members} 
                onSendToTelegram={handleSendEventToTelegram} 
                onDeleteEvent={handleDeleteEvent}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onOpenNotifications={() => setShowNotifications(true)}
                onOpenBudget={() => navigateMenu('budget-dashboard')}
              /></>}
            </div>

            <div key={tabScope+'-shopping'} data-tab-panel="shopping" {...routeMotionAttrs('shopping')} className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'shopping' ? 'flex' : 'hidden'}`}>
              {mountTab('shopping') && <Suspense fallback={<TabLoading/>}>
                  {workspaceStatuses.shopping!=='ready'&&!(workspaceStatuses.shopping==='pending'&&workspaceConfirmed.shopping)?<FinancialDataState status={workspaceStatuses.shopping} section="покупки" onRetry={retryWorkspace} onSettings={()=>setIsSettingsOpen(true)} onNotifications={()=>setShowNotifications(true)}/>:<>{workspaceStatuses.shopping==='pending'&&<p role="status" className="text-xs text-[var(--terra-muted)] p-2">Покупки синхронизируются. Показаны подтверждённые записи.</p>}<ShoppingList active={activeTab==='shopping'&&!pendingHub} solisPantry={solisRoute.section==='pantry'} onSolisPantryChange={open=>setSolisRoute(previous=>previous.tab==='shopping'?{hub:'home',section:open?'pantry':'shopping',tab:'shopping'}:previous)}
                items={shoppingItems} 
                setItems={setShoppingItems} 
                settings={settings} 
                members={members} 
                onMoveToPantry={handleMoveToPantry} 
                onSendToTelegram={handleSendShoppingToTelegram}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onOpenNotifications={()=>setShowNotifications(true)}
              /></>}
                </Suspense>}

            </div>

            <div key={tabScope+'-chat'} ref={familyParentEntry.ref} data-family-parent-enter={familyParentEntry.parentEnter?'true':'false'} data-tab-panel="chat" className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'chat' ? 'flex' : 'hidden'}`}>
              {activeTab==='chat'&&solisRoute.section==='space'&&<SolisFamilyWorkspace online={isOnline} active={!pendingHub} entryKey={familyEntryKey} sectionMotion={familySectionMotion} onSettings={openSolisSettings} onAI={()=>setIsAIChatOpen(true)} onNotifications={()=>setShowNotifications(true)}/>}
              <div aria-hidden={activeTab!=='chat'||solisRoute.section!=='chat'||undefined} className={activeTab==='chat'&&solisRoute.section==='chat'?'flex flex-col flex-1 min-h-0 overflow-hidden':'hidden'}>
                {mountTab('chat') && <Suspense fallback={activeTab==='chat'&&solisRoute.section==='chat'?<TabLoading/>:null}>
                  <FamilyChat active={activeTab==='chat'&&solisRoute.section==='chat'&&!pendingHub} entryKey={familyEntryKey} sectionMotion={familySectionMotion} onOpenSettings={()=>setIsSettingsOpen(true)} onOpenNotifications={()=>setShowNotifications(true)} />
                </Suspense>}
              </div>

            </div>

            <div key={tabScope+'-services'} data-tab-panel="services" {...routeMotionAttrs('services')} className={`h-full min-h-0 w-full flex-1 flex-col overflow-hidden ${activeTab === 'services' ? 'flex' : 'hidden'}`}>
              {mountTab('services') && <Suspense fallback={<TabLoading/>}>
                  <ServicesHub active={activeTab==='services'&&!pendingHub} solisOperations={solisRoute.hub==='operations'} solisFinance={solisRoute.hub==='finance'}
                onOpenNotifications={()=>setShowNotifications(true)}
                initialService={targetService}
                onServiceChange={service=>{setSolisRoute(previous=>previous.tab==='services'?solisService(service):previous);}}
                onDebtPaymentConfirmed={paid=>{if(warmScopeRef.current===warmScope)warmStatus.publish("success",paid?"Отметка оплаты долга сохранена":"Отметка оплаты снята");}}
                onClearService={() => setTargetService(null)} 
                onNavigateHome={() => setActiveTab('overview')}
                onOpenSettings={() => setIsSettingsOpen(true)}
              />
                </Suspense>}

            </div>
        </div>
      </main>

      <WarmIslandNavigation visibleTabs={visibleTabIds} activeTab={activeTab} solisHub={solisRoute.hub} solisLensHub={pendingHub??solisRoute.hub} onHubNavigate={navigateHub} shoppingCount={activeShoppingCount} keyboardOpen={mobileViewport.keyboardOpen} operationOpen={isAddModalOpen&&islandOrigin!==null} onNavigate={navigateMenu}
        onAdd={origin=>{warmStatus.clear();setIslandOrigin(origin);setNewTransactionDate(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setIsAddModalOpen(true);}}
        status={warmStatus.status} onPauseStatus={warmStatus.setPaused} onDismissStatus={warmStatus.clear} onUndo={handleWarmUndo} undoEnabled={Boolean(warmStatus.status?.undo)&&!undoBusy&&isOnline&&financialDataStatus==='ready'}
        onSmart={()=>{warmStatus.clear();setIslandAiMode('smart');setIsAIChatOpen(true);}} onVoice={()=>{warmStatus.clear();setIslandAiMode('voice');setIsAIChatOpen(true);}} voiceAvailable={Boolean((window as any).SpeechRecognition||(window as any).webkitSpeechRecognition)}
        onReceipt={()=>{warmStatus.clear();goService('receipts');}} onBarcode={()=>{warmStatus.clear();goService('wallet');}} onEvent={()=>{warmStatus.clear();eventEditSnapshot.current=capturePlanEdit(null,events);setSelectedEvent(null);setIsAddEventModalOpen(true);}} onImport={()=>{warmStatus.clear();if(!importingRef.current)document.getElementById('import-input')?.click();}}
        financeReady={financialDataStatus==='ready'}
        onFeed={()=>setDrillDownState({categoryId:'all',initialView:'inspector'})}
        onFlows={()=>setDrillDownState({categoryId:'all',initialView:'analytics'})}/>

      <Suspense fallback={null}>
        <AnimatePresence key={warmScope+':'+Boolean(settings.privacyMode)}>
            {isAddModalOpen && editorScope.current===warmScope && !(settings.privacyMode&&(repeatSource||feedDeleteSource)) && <AddTransactionModal
                solisDrawer key={editorEpoch+':'+(repeatSource?`repeat-tx-${repeatSource.id}`:selectedTx ? `edit-tx-${selectedTx.id}` : 'add-tx-modal')}
                islandOrigin={islandOrigin??undefined}
                onDiscard={()=>warmStatus.publish('cancel','Ввод отменён')}
                onClose={() => { const wasIsland=Boolean(islandOrigin);setIsAddModalOpen(false); setIslandOrigin(null);setSelectedTx(null);setRepeatSource(null);setFeedDeleteSource(null);setNewTransactionDate(null);if(wasIsland)requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('[data-testid=warm-island-add]')?.focus({preventScroll:true})); }}
                onSubmit={handleTransactionSubmit}
                onPrepareExplicitLink={canEditExplicitPaymentLink?prepareExplicitPaymentLink:undefined}
                explicitLinkUnavailableReason={explicitLinkUnavailableReason}
                onCommitExplicitLink={canEditExplicitPaymentLink?submitExplicitPaymentLink:undefined}
                settings={personalDisplayOnly?{...financialSettings,mandatoryExpenses:displaySettings.mandatoryExpenses}:financialSettings}
                initialSavingsDirection={initialSavingsDirection}
                savingsScope={financialDataStatus==='ready'&&displaySettings.savingsAccountOpening?(householdPersonal||personalDisplayOnly?'personal':'shared'):undefined}
                members={householdPersonal||personalDisplayOnly?displayMembers:members} 
                categories={categories} 
                learnedRules={learnedRules}
                initialTransaction={selectedTx} repeatSource={repeatSource} initialDeleteRequested={Boolean(feedDeleteSource)} initialDate={newTransactionDate??undefined}
                onLearnRule={handleLearnRule} 
                onAddCategory={handleAddCategory} onAddCategoryBundle={handleAddCategoryBundle}
                transactions={personalDisplayOnly?displayTransactions:transactions} 
                onDelete={async (id) => { 
                  const initiatingScope=warmScopeRef.current;
                  if (!familyId) throw new Error('Семейное пространство не загружено. Удаление не выполнено.');
                  if(financialDataStatus!=='ready')throw new Error('Дождитесь подтверждения финансовых данных.');
                  // A second family device may have already removed the selected row.
                  // The selected editor is reset on a family/account/policy change.
                  const transactionToDelete = transactions.find(t => t.id === id) || (selectedTx?.id===id?selectedTx:null);
                  if (!transactionToDelete) throw new Error('Операция недоступна');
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
                  }else{
                    const expected=transactionEditSnapshot.current,uid=user?.uid,actorMemberId=familyWorkspace.ownMemberId;
                    if(!expected||expected.id!==id||selectedTx?.id!==id||!uid||!actorMemberId)throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);
                    const currentVisit=beginCatalogMutation();
                    const current=()=>currentVisit()&&warmScopeRef.current===initiatingScope&&auth.currentUser?.uid===uid&&editorOpen.current&&editorEpochRef.current===editorEpoch&&editorScope.current===initiatingScope;
                    const assertCurrent=()=>{if(!current())throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);};
                    const scope:TransactionEditScope={uid,actorMemberId,policy:householdPersonal?'personal':'family',displayScope:householdPersonal||personalDisplayOnly?'own':'all'};
                    deleted=await deleteTransactionWithGoal(familyId,id,undefined,{expected,scope,assertCurrent});
                    // A late resolution must never close or update a reopened editor.
                    if(!current())throw new Error('Сеанс изменился. Проверьте историю операций.');
                  }
                  if(warmScopeRef.current!==initiatingScope)return;
                  setPendingFeedDelete(null);setFeedDeleteSource(null);setRepeatSource(null);
                  // Firestore snapshots reconcile goals after the delete.
                  if(feedDeleteSource)setTransactions(prev => prev.filter(t => t.id !== id));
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
                onOpenReconciliation={()=>{if(settings.privacyMode)return;setIsAIChatOpen(false);setIslandAiMode(null);openDuplicateReview(true);}}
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
                      const queuedMatches=planAlfaDuplicates(alfaReviewEntries.map(entry=>entry.row),transactions);
                      if([...selectedIds].some(id=>queuedMatches.legacy.has(id)||queuedMatches.ambiguous.has(id)))throw new AlfaLegacyReviewError();
                      assertNoAlfaFormatConflicts(alfaReviewEntries.filter(entry=>selectedIds.has(entry.id)).map(entry=>entry.row),transactions);
                    }else if(originalFile&&originalDigest){
                      const originalRows=await parseAlfaStatement(originalFile,settings.alfaMapping,importMemberId,learnedRules,categories,[]);
                      if(!fileStillCurrent())return false;
                      const selectedIds=new Set(prepared.map(row=>row.id));
                      const currentMatches=planAlfaDuplicates(originalRows,transactions);
                      if([...selectedIds].some(id=>currentMatches.ambiguous.has(id)||currentMatches.legacy.has(id)))throw new AlfaLegacyReviewError();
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
                    toast.error((err instanceof AlfaFormatConflictError||err instanceof AlfaLegacyReviewError)?err.message:"Сохранение не подтверждено. Проверьте историю операций перед повтором.");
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
                onAddCategory={handleAddCategory} onAddCategoryBundle={handleAddCategoryBundle}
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
                  if(manuallyPaid&&!monthIds.includes(e.id)&&!validMandatoryPaymentAmount(e.amount))throw new Error(INVALID_MANDATORY_PAYMENT_AMOUNT);
                  assertNoNewFutureManualMarks(financialSettings.manualPaidExpenses,{[monthKey]:nextMonthIds},budgetToday);
                  const debtChanges:DebtPaymentWrite[]=[];
                  const historyBefore=projectResolvedDebtLinks(bills,snapshot.debts);
                  const historyAfter=updated.map(item=>item.id===e.id?{...item,linkedDebtId:e.linkedDebtId??null}:historyBefore.find(old=>old.id===item.id)??item);
                  assertDebtLinkHistorySafe(historyBefore,historyAfter,financialSettings.manualPaidExpenses,transactions,{[monthKey]:nextMonthIds});
                  if(oldLink.debt&&oldDebtId!==e.linkedDebtId)debtChanges.push({id:oldLink.debt.id,changes:{linkedExpenseId:null},expected:oldLink.debt});
                  let balanceRestored:boolean|null=null;
                  if(e.linkedDebtId){
                    const target=snapshot.debts.find(item=>item.id===e.linkedDebtId);
                    if(!target)throw new Error('Связанный долг недоступен. Откройте редактор заново.');
                    if(linkedPaymentAmountState(e.amount,target.monthlyPayment).amountMismatch)throw new Error('Суммы платежа и взноса не совпадают. Согласуйте их в разделе «Долги».');
                    const link=resolveDebtExpenseLink(target,bills,snapshot.debts);
                    if(link.conflict||(link.expense&&link.expense.id!==e.id))throw new Error('Долг уже связан с другим платежом.');
                    const prospectiveDebts=snapshot.debts.map(debt=>debt.id===target.id?{...debt,linkedExpenseId:e.id}:oldLink.debt?.id===debt.id&&oldDebtId!==e.linkedDebtId?{...debt,linkedExpenseId:null}:debt);
                    const result=planLinkedDebtPaymentChange({...target,linkedExpenseId:e.id},e,transactions,financialSettings,currentMonth,manuallyPaid,{bills:updated,debts:prospectiveDebts,asOfDay:budgetToday});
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

            {duplicateReviewVisible && <DuplicatesModal key={assistantReconciliation?'assistant-reconcile':'duplicates-modal'} reconciliationOnly={assistantReconciliation} reviewReady={maintenanceReady} isVisitCurrent={duplicateVisitCurrent} transactions={assistantReconciliation?[]:duplicateMaintenanceRows} onClose={closeDuplicateReview} reconciliation={{categories,onRead:readReconciliation,onApply:applyReconciliation}} onPrepareDelete={prepareDuplicateDeletion} onIgnore={async (pairs) => { const ignored = [...(settings.ignoredDuplicatePairs || []), ...pairs]; await updateSettings({ ignoredDuplicatePairs: ignored }); }} ignoredPairs={settings.ignoredDuplicatePairs} />}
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
        {/* Same-scope close can animate only a scrubbed empty shell. Identity changes dispose it immediately. */}
        <AnimatePresence key={tabScope+':settings'}>{isSettingsOpen && <SettingsModal
                installPrompt={installPrompt}
                onInstallPromptConsumed={()=>setInstallPrompt(null)} 
                key="settings-modal"
                initialSection={settingsStart}
                settings={settings} 
                onClose={() => setIsSettingsOpen(false)} 
                onUpdate={async (s) => await updateSettings(s)} 
                onReset={handleResetSettings} 
                savingsRate={savingsRate} 
                setSavingsRate={setSavingsRate} 
                members={members} 
                onUpdateMembers={async (m) => {
                  const stillCurrent=beginMemberMutation();
                  if(familyId){
                    const previous=new Map(members.map(item=>[item.id,item]));
                    const changed=m.filter(item=>JSON.stringify(previous.get(item.id))!==JSON.stringify(item));
                    if(changed.length)await updateItemsBatch(familyId,'members',changed);
                    if(!stillCurrent())throw new Error('Семейный аккаунт изменился. Проверьте обновлённый профиль.');
                    // Only confirmed subscription data is published for authenticated members.
                    return;
                  }
                  if(!stillCurrent())return;
                  setMembers(m);
                  try{localStorage.setItem('local_members',JSON.stringify(m));}catch(storageErr){console.warn('Failed to save members to localStorage:',storageErr);}
                }}
                categories={categories} 
                onUpdateCategories={updateCategoriesFromSettings}
                onDeleteCategory={deleteCategoryFromSettings}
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
                onPreparePeriodDeletion={householdPersonal||personalDisplayOnly||settings.privacyMode?undefined:preparePeriodDeletion}
                onOpenDuplicates={()=>openDuplicateReview(false)}
                onEditGoal={goal=>{setEditingGoal(goal);setIsGoalModalOpen(true);}} 
            />}</AnimatePresence>
        {/* Scope changes discard retained geometry; closed visits never retain financial content. */}
        <AnimatePresence key={warmScope+':drill:'+Boolean(settings.privacyMode)}>
            {personalHistoryKnown&&drillDownState&&(!feedLedger||ledgerOpen) && <DrillDownModal
                key="drilldown-modal"
                categoryId={drillDownState.categoryId} initialView={drillDownState.initialView}
                feedActions={drillDownState.categoryId==='all'&&!drillDownState.merchantName?{canRepeat:canFeedRepeat,canDelete:canFeedDelete,onRepeat:row=>openFeedAction(row,'repeat'),onDelete:row=>openFeedAction(row,'delete'),confirmedDeletes:confirmedFeedDeletes}:undefined}
                merchantName={drillDownState.merchantName}
                onClose={() => setDrillDownState(null)}
                transactions={feedLedger?ledgerRows:drillDownState.budgetMonthScope?displayTransactions.filter(tx=>!drillDownState.budgetMemberId||tx.memberId===drillDownState.budgetMemberId):(pendingFeedDelete&&!filteredTransactions.some(t=>t.id===pendingFeedDelete.id)?[...filteredTransactions,pendingFeedDelete]:filteredTransactions)}
                setTransactions={setTransactions}
                settings={personalDisplayOnly?displaySettings:financialSettings}
                ledgerFiltered={feedLedger?ledgerFeedFiltered(feedLedger.scope):false}
                categoryBudgetScopeMatches={!drillDownState.budgetMemberId&&(!feedLedger||!ledgerFeedFiltered(feedLedger.scope))&&(householdPersonal||personalDisplayOnly||drillDownState.budgetMonthScope===true||budgetMode==='family')}
                members={householdPersonal||personalDisplayOnly?displayMembers:members}
                categories={categories}
                onLearnRule={handleLearnRule}
                onEditTransaction={handleEditTransaction}
                currentMonth={feedLedger?.month??currentMonth} onPeriodChange={feedLedger?month=>setDrillDownState(previous=>previous?.ledger&&previous.ledger.visit===ledgerVisit?{...previous,ledger:{...previous.ledger,month}}:previous):setCurrentMonth}
                actualAsOfDay={drillDownState.actualOnly?budgetToday:undefined}
                selectedDate={feedLedger?feedLedger.scope.selectedDate:drillDownState.budgetMonthScope||drillDownState.actualOnly?null:selectedDate}
            />}</AnimatePresence>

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
    </SolisChromeContext.Provider></PendingReviewCountContext.Provider>
  );
}