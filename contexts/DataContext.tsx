import {assertNoNewFutureManualMarks,currentManualPaymentDay} from '../utils/manualPaymentPeriod';
import {manualReserveKey,manualReserveExpected,validManualReserveWrite,assertManualReserveUnchanged,type ManualReserveSnapshot} from '../utils/manualReserveMutation';
import {categoryLimitKey,assertCategoryLimitUnchanged,replaceCategoryLimit,validCategoryLimitWrite,type CategoryLimitEntry} from '../utils/categoryLimitMutation';


import React, { createContext, useContext, useEffect, useState, useMemo, useRef } from 'react';
import { 
  Transaction, AppSettings, FamilyMember, ShoppingItem, FamilyEvent, 
  Debt, PantryItem, 
  LoyaltyCard, SavingsGoal, LearnedRule, Category, AppNotification, AIKnowledgeItem
} from '../types';
import { 
  FAMILY_MEMBERS, INITIAL_CATEGORIES, DEFAULT_RULES, DEMO_TRANSACTIONS,
  DEMO_SHOPPING_ITEMS, DEMO_EVENTS, DEMO_GOALS, DEMO_DEBTS, DEMO_LOYALTY_CARDS, DEMO_MANDATORY_EXPENSES
} from '../constants';
import { 
  subscribeToCollection, subscribeToWorkspaceCollection, subscribeToGlobalRules,
  addItemsBatch, deleteItemsBatch, addItem, deleteItem, createCategoriesIfMissing, saveAppSettingsPatch, saveCategoryLimit, saveManualReserve, commitMandatoryPaymentBundle, commitPersonalMandatoryPaymentBundle, commitDebtEdit, subscribeToAppSettings, subscribeToHouseholdBudgetPolicy, subscribeToScopedFinancialCollection, subscribeToPersonalCollection, savePersonalItems, deletePersonalItem
} from '../utils/db';
import { useAuth } from './AuthContext';
import {auth} from '../firebase';
import {maintenanceRowsForScope,reconcileLocalMaintenanceRows,type MaintenanceTransaction} from '../utils/transactionMaintenanceSource';
import {hasLegacyAmountIssue} from '../utils/legacyAmountDiagnostics';
import { toast } from 'sonner';
import { missingMerchantCategories } from '../utils/merchantCategoryCatalog';
import { missingIncomeCategories } from '../utils/categoryCatalog';
import { displayBudgetMode, budgetDisplayPreferenceKey, projectPersonalDisplayFinance, projectPersonalFinance, visibleBudgetRecords, toPersonalSettingsPatch } from '../utils/familyBudgetPolicy';
import { diffSettings, personalTransactions, projectPendingSettings } from '../utils/budgetConsistency';
import { ledgerBalance, ledgerBalanceAsOf, actualTransactionsThrough, budgetTransactionMonth, sumMoney,isSavingsAccountTransfer } from '../utils/budgetFinancialMath';
import { planDebtExpenseLink, assertDebtEditUnchanged, assertMandatoryPaymentUnchanged, type MandatoryPaymentSnapshot, type DebtPaymentWrite,assertLinkedAmountRepairConfirmed,assertLinkedAmountBundleSafe,assertFutureManualRemovalSafe } from '../utils/debtEdit';
import { initialWorkspaceRead, updateWorkspaceRead, workspaceStatus, workspaceSnapshotStatus,workspaceHasConfirmed,hasPendingWorkspaceRead,beginWorkspaceMutation,advanceWorkspaceVisit,type WorkspaceVisit,type WorkspaceMutationSection,type WorkspaceMutationState, type WorkspaceCollection, type WorkspaceStatus } from '../utils/workspaceReadState';
import {selectFamilyWorkspace,hasConfirmedPersonalOpening,hasDisplayCashOpening,hasConfirmedPersonalHistory,type FamilyPolicyRead,type FamilyMemberRead,type FamilyWorkspaceView} from '../utils/solisFamilyScope';
import { initialFinancialRead, updateFinancialRead, financialReadStatus,confirmedFinancialReadStatus,financialSettingsReadStatus,requiresConfirmedFinancialSettingsWrite, financialSnapshotStatus, financialWaitStage, hasPendingFinancialReads, FINANCIAL_SLOW_READ_MS, type FinancialWaitStage, type FinancialCollection, type FinancialReadStatus } from '../utils/financialReadState';
import { reconnectReadPlan } from '../utils/reconnectReadPlan';
import { useLocalNotifications } from '../hooks/useLocalNotifications';
import {useBudgetToday} from '../hooks/useBudgetToday';

// Default Settings
export const DEFAULT_SETTINGS: AppSettings = {
  familyName: 'Семья',
  currency: '₽',
  startOfMonthDay: 1,
  privacyMode: false,
  theme: 'light', // Default theme
  savingsRate: 10, // Default savings rate
  geminiApiKey: '', // Default empty key
  widgets: [
    { id: 'balance', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 2, rowSpan: 1 } },
    { id: 'month_chart', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 2, rowSpan: 1 } },
    { id: 'recent_transactions', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 2 } },
    { id: 'category_analysis', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 2 } },
    { id: 'shopping', isVisible: true, mobile: { colSpan: 1, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
    { id: 'week_events', isVisible: true, mobile: { colSpan: 2, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
    { id: 'wallet', isVisible: true, mobile: { colSpan: 1, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
    { id: 'goals', isVisible: false, mobile: { colSpan: 1, rowSpan: 1 }, desktop: { colSpan: 1, rowSpan: 1 } },
  ],
  isPinEnabled: false,
  enabledTabs: ['overview', 'budget', 'plans', 'shopping', 'chat', 'services'],
  enabledServices: ['wallet', 'debts'], 
  defaultBudgetMode: 'personal',
  autoSendEventsToTelegram: false,
  pushEnabled: false,
  dayStartHour: 8,
  dayEndHour: 23,
  initialBalance: 0,
  salaryDates: [10, 25],
  mandatoryExpenses: [],
  enableSmartReserve: true,
  manualReservedAmount: 0,
  manualPaidExpenses: {},
  ignoredDuplicatePairs: [],
  showFeedbackTool: false, // Default hidden
  alfaMapping: { date: 'дата', time: '', amount: 'сумма', category: '', note: 'описание' },
  eventTemplate: `📅 *{title}*\n\n🕒 {date} в {time} (на {duration}ч)\n📝 {desc}\n\n👥 Участники: {members}\n📋 Чек-лист: {checklist}`,
  shoppingTemplate: `🛒 *Список покупок* ({total} поз.)\n📅 {date}\n\n{items}\n\nКупите по дороге домой! 🏠`,
};

interface DataContextType {
  transactions: Transaction[];
  maintenanceTransactions:MaintenanceTransaction[];
  maintenanceReady:boolean;
  maintenanceGeneration:string;
  setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
  shoppingItems: ShoppingItem[];
  setShoppingItems: React.Dispatch<React.SetStateAction<ShoppingItem[]>>;
  pantry: PantryItem[];
  setPantry: (dataOrFn: PantryItem[] | ((prev: PantryItem[]) => PantryItem[])) => Promise<void>;
  events: FamilyEvent[];
  setEvents: React.Dispatch<React.SetStateAction<FamilyEvent[]>>;
  goals: SavingsGoal[];
  setGoals: React.Dispatch<React.SetStateAction<SavingsGoal[]>>;
  members: FamilyMember[];
  setMembers: React.Dispatch<React.SetStateAction<FamilyMember[]>>;
  categories: Category[];
  catalogReady:boolean;
  catalogStatus:WorkspaceStatus;
  beginCatalogMutation:()=>()=>boolean;
  beginMemberMutation:()=>()=>boolean;
  legacyAmountIssueCount:number;
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>;
  importSourcesReady: boolean;
  financialDataStatus: FinancialReadStatus;
  financialReadDelayed: boolean;
  financialReadStage: FinancialWaitStage;
  financialReadRetryAllowed: boolean;
  financialProfileMissing: boolean;
  retryFinancialData: () => void;
  workspaceStatuses: {plans:WorkspaceStatus;shopping:WorkspaceStatus;wallet:WorkspaceStatus};
  retryWorkspace:()=>void;
  workspaceConfirmed:{plans:boolean;shopping:boolean};
  beginWorkspaceMutation:(section:WorkspaceMutationSection)=>()=>boolean;
  settingsReady: boolean;
  familyCalendarReady: boolean;
  familyWorkspace: FamilyWorkspaceView;
  familySettingsStatus: 'loading'|'ready'|'pending'|'stale'|'error'|'local';
  familyPersonalOpeningKnown: boolean;
  shoppingReady: boolean;
  learnedRules: LearnedRule[];
  setLearnedRules: React.Dispatch<React.SetStateAction<LearnedRule[]>>;
  localRuleIds: readonly string[];
  deleteLearnedRule:(id:string)=>Promise<void>;
  aiKnowledge: AIKnowledgeItem[];
  addAIKnowledge: (text: string) => Promise<void>;
  deleteAIKnowledge: (id: string) => Promise<void>;
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  manualReserveSnapshot:ManualReserveSnapshot;
  updateManualReserve:(expected:ManualReserveSnapshot,next:number)=>Promise<void>;
  updateCategoryLimit:(id:string,expected:CategoryLimitEntry,next:number|null)=>Promise<void>;
  updateSettings: (newSettings: Partial<AppSettings>) => Promise<void>; // Patch only modified fields
  updateMandatoryPaymentBundle: (
    changes: Pick<AppSettings, 'mandatoryExpenses' | 'manualPaidExpenses'>,
    debtChanges: ReadonlyArray<DebtPaymentWrite>,
    expected?:MandatoryPaymentSnapshot
  ) => Promise<void>;
  saveDebtEdit: (debt:Debt,creating:boolean,expected:Debt|null,expectedSettings?:MandatoryPaymentSnapshot,confirmAmountRepair?:boolean)=>Promise<void>;
  debts: Debt[];
  setDebts: React.Dispatch<React.SetStateAction<Debt[]>>;
  loyaltyCards: LoyaltyCard[];
  setLoyaltyCards: React.Dispatch<React.SetStateAction<LoyaltyCard[]>>;
  notifications: AppNotification[];
  setNotifications: React.Dispatch<React.SetStateAction<AppNotification[]>>;
  addReminder: (text: string, delayMs: number) => void;
  
  // Notification Management
  dismissedNotificationIds: string[];
  dismissNotification: (id: string) => void;

  // Derived Stats
  filteredTransactions: Transaction[];
  personalHistoryKnown: boolean;
  totalBalance: number|null;
  actualBalance: number|null;
  budgetToday: string;
  currentMonthSpent: number;
  savingsRate: number;
  setSavingsRate: (rate: number) => void;
  householdPersonal: boolean;
  financialSettings: AppSettings;
  hideSharedBudget: boolean;
  setHideSharedBudget: (hide:boolean)=>void;
  personalDisplayOnly: boolean;
  personalOpeningKnown: boolean;
  displaySettings: AppSettings;
  displayTransactions: Transaction[];
  displayGoals: SavingsGoal[];
  displayDebts: Debt[];
  displayMembers: FamilyMember[];
  budgetMode: 'personal' | 'family';
  setBudgetMode: React.Dispatch<React.SetStateAction<'personal' | 'family'>>;
}

const DataContext = createContext<DataContextType>({} as DataContextType);

export const useData = () => useContext(DataContext);

/**
 * Валидатор и санитайзер транзакций для гарантии числового формата суммы и корректных дат
 */
export const sanitizeTransaction = (raw: any): Transaction => {
  const num = Number(raw?.amount);
  const amount = Number.isFinite(num) ? Math.abs(num) : 0;
  return {
    ...raw,
    id: raw?.id || String(Date.now()),
    amount,
    date: raw?.date || new Date().toISOString(),
    type: raw?.type === 'income' ? 'income' : 'expense'
  };
};

// Helper to merge widgets
const mergeWidgets = (currentWidgets: any[] = []) => {
    const defaultWidgets = DEFAULT_SETTINGS.widgets || [];
    const currentIds = new Set(currentWidgets.map(w => w.id));
    const missing = defaultWidgets.filter(w => !currentIds.has(w.id));
    if (missing.length > 0) {
        return [...currentWidgets, ...missing];
    }
    return currentWidgets;
};

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { familyId, user, loading: authLoading, isOfflineMode } = useAuth();

  // --- Data State ---
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [confirmedMaintenance,setConfirmedMaintenance]=useState<{scope:string;rows:MaintenanceTransaction[]}|null>(null);
  const [localMaintenance,setLocalMaintenance]=useState<{scope:string;rows:MaintenanceTransaction[];normalized:Transaction[]}|null>(null);
  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([]);
  const [pantry, setPantryState] = useState<PantryItem[]>([]);
  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]); 
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  // Dedicated demo catalog, never initialized from a live family snapshot.
  const [demoCategories,setDemoCategories]=useState<Category[]>(INITIAL_CATEGORIES);
  const [demoMembers,setDemoMembers]=useState<FamilyMember[]>(FAMILY_MEMBERS);
  const [transactionsReady, setTransactionsReady] = useState(false);
  const [financialRead,setFinancialRead]=useState(()=>initialFinancialRead(null));
  const [financialRetry,setFinancialRetry]=useState(0);
  const [workspaceRead,setWorkspaceRead]=useState(()=>initialWorkspaceRead(null));
  const workspaceReadRef=useRef(workspaceRead);
  const [workspaceRetry,setWorkspaceRetry]=useState(0);
  const retryWorkspace=()=>{
    if(hasPendingWorkspaceRead(workspaceRead,workspaceScope)||catalogReadRef.current.scope===workspaceScope&&catalogReadRef.current.pendingWrites){toast.info('Ожидаем подтверждение сервера. Не повторяйте изменения.');return;}
    if(!navigator.onLine){toast.info('Нет подключения к сети.');return;}
    if(Date.now()<financialRetryAfter.current){toast.info('Повторная проверка временно недоступна. Попробуйте позже.');return;}
    financialRetryAfter.current=Date.now()+10000;
    workspaceReadRef.current=initialWorkspaceRead(null);setWorkspaceRead(workspaceReadRef.current);setWorkspaceRetry(n=>n+1);
  };
  const [policyReadError,setPolicyReadError]=useState(false);
  const [policyReadPending,setPolicyReadPending]=useState(false);
  const [delayedReadKey,setDelayedReadKey]=useState<string|null>(null);
  const [settingsReadError,setSettingsReadError]=useState(false);
  const financialRetryAfter=useRef(0);
  const rememberReadFailure=(error:Error)=>{
    if(/resource.exhausted|quota|429/i.test(String((error as Error & {code?:string}).code||'')+' '+error.message))
      financialRetryAfter.current=Math.max(financialRetryAfter.current,Date.now()+300_000);
  };
  const retryFinancialData=()=>{
    if(!financialReadRetryAllowed||pendingSettings.current?.scope===settingsScope&&pendingSettings.current.patches.size){toast.info('Ожидаем подтверждение сервера. Не повторяйте изменения.');return;}
    if(!navigator.onLine){toast.info('Нет подключения к сети.');return;}
    if(Date.now()<financialRetryAfter.current){toast.info('Повторная проверка временно недоступна. Попробуйте позже.');return;}
    financialRetryAfter.current=Date.now()+10_000;
    setTransactionsReady(false);
    setFinancialRead(initialFinancialRead(null));
    setPolicyReadError(false);setSettingsReadError(false);
    setFinancialRetry(n=>n+1);
    if(policyReady&&personalScope&&(familyWorkspace.membersStatus!=='ready'||!confirmedOwnMemberId)){workspaceReadRef.current=initialWorkspaceRead(null);setWorkspaceRead(workspaceReadRef.current);setWorkspaceRetry(n=>n+1);}
  };
  const [catalogRead,setCatalogRead]=useState<{scope:string|null;status:WorkspaceStatus;confirmed:boolean;complete:boolean;pendingWrites:boolean}>({scope:null,status:'loading',confirmed:false,complete:false,pendingWrites:false});
  const catalogReadRef=useRef(catalogRead);
  const [legacyAmountIssueCount,setLegacyAmountIssueCount]=useState(0);
  const [localRules, setLocalRules] = useState<LearnedRule[]>([]);
  const [globalRules, setGlobalRules] = useState<LearnedRule[]>([]);
  const { notifications,setNotifications,dismissedNotificationIds,dismissNotification,addReminder }=useLocalNotifications({familyId,uid:user?.uid,authLoading,isOfflineMode});
  const [aiKnowledge, setAiKnowledge] = useState<AIKnowledgeItem[]>([]);
  
  const learnedRules = useMemo(() => {
      const ruleMap = new Map<string, LearnedRule>();
      
      const addRuleToMap = (r: LearnedRule) => {
        const kw = (r.keyword || (r.keywords && r.keywords[0]) || '').toLowerCase().trim();
        if (!kw) return;
        const normalized: LearnedRule = {
          ...r,
          keyword: kw,
          keywords: r.keywords && r.keywords.length > 0 ? Array.from(new Set(r.keywords.map(k => k.toLowerCase().trim()))) : [kw]
        };
        ruleMap.set(kw, normalized);
      };

      // 1. Apply Default Rules (Lowest Priority)
      DEFAULT_RULES.forEach(addRuleToMap);
      
      // 2. Apply Global Database Rules (Medium Priority)
      globalRules.forEach(addRuleToMap);
      
      // 3. Apply Local Family Rules (Highest Priority - Overrides others)
      localRules.forEach(addRuleToMap);
      
      return Array.from(ruleMap.values());
  }, [localRules, globalRules]);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loadedSettingsScope,setLoadedSettingsScope]=useState<string|null>(null);
  const [loadedMembersScope,setLoadedMembersScope]=useState<string|null>(null);
  const [loadedEventsScope,setLoadedEventsScope]=useState<string|null>(null);
  const [loadedShoppingScope,setLoadedShoppingScope]=useState<string|null>(null);
  const memberScope=familyId&&user?.uid?familyId+':'+user.uid:null;
  const settingsRef = useRef(settings);
  useEffect(() => { settingsRef.current = settings; }, [settings]);
  
  const [debts, setDebts] = useState<Debt[]>([]);
  const [loyaltyCards, setLoyaltyCards] = useState<LoyaltyCard[]>([]);

  // Removed isolated savingsRate state
  const [preferredBudgetMode, setBudgetMode] = useState<'personal' | 'family'>('personal');
  const [householdPolicy,setHouseholdPolicy]=useState<FamilyPolicyRead|null>(null);
  const [familyMemberView,setFamilyMemberView]=useState<FamilyMemberRead|null>(null);
  const [familySettingsRead,setFamilySettingsRead]=useState<{scope:string;status:FinancialReadStatus;pendingWrites?:boolean}|null>(null);
  const policyReady=!familyId||(householdPolicy?.familyId===familyId&&householdPolicy?.actorUid===user?.uid);
  const householdPersonal=Boolean(familyId&&(!policyReady||householdPolicy?.policy==='personal'));
  // Local device preference scoped to the signed-in account and household.
  const displayKey=budgetDisplayPreferenceKey(familyId,user?.uid);
  const [displayPreference,setDisplayPreference]=useState<{key:string;hide:boolean}|null>(null);
  const storedHide=useMemo(()=>{try{return localStorage.getItem(displayKey)==='1';}catch{return false;}},[displayKey]);
  const hideSharedBudget=displayPreference?.key===displayKey?displayPreference.hide:storedHide;
  const setHideSharedBudget=(hide:boolean)=>{
    setDisplayPreference({key:displayKey,hide});
    try{localStorage.setItem(displayKey,hide?'1':'0');}catch{}
  };
  // Keep the account-scoped display choice consistent across tabs of this browser.
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{
      if(event.storageArea===localStorage&&(event.key===displayKey||event.key===null)){
        setDisplayPreference({key:displayKey,hide:localStorage.getItem(displayKey)==='1'});
      }
    };
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[displayKey]);
  const personalDisplayOnly=hideSharedBudget&&!householdPersonal;
  const budgetMode=displayBudgetMode(householdPersonal?'personal':'family',preferredBudgetMode,hideSharedBudget);
  const linkedMemberId=(!familyId?demoMembers:loadedMembersScope===memberScope?members:[]).find(m=>m.userId&&m.userId===user?.uid)?.id;
  const settingsScope=memberScope&&policyReady?memberScope+':'+(householdPersonal?'personal':'family'):null;
  const settingsReady=!familyId||Boolean(settingsScope&&loadedSettingsScope===settingsScope);
  const settingsViewScope=settingsScope?JSON.stringify([settingsScope,financialRetry]):null;
  const settingsScopeRef=useRef(settingsScope);settingsScopeRef.current=settingsScope;
  const pendingSettings=useRef<{scope:string;base:AppSettings;confirmed:AppSettings|null;readStatus:FinancialReadStatus;patches:Map<number,Partial<AppSettings>>}|null>(null);
  const settingsWriteSequence=useRef(0);
  const publishSettings=(entry:NonNullable<typeof pendingSettings.current>)=>{
    if(pendingSettings.current!==entry||settingsScopeRef.current!==entry.scope)return;
    const next=projectPendingSettings(entry.base,entry.patches.values());
    settingsRef.current=next;setSettings(next);
  };
  const workspaceVisitRef=useRef<WorkspaceVisit|null>(null);
  const workspaceVisit=advanceWorkspaceVisit(workspaceVisitRef.current,JSON.stringify([familyId,user?.uid??null,isOfflineMode]));
  workspaceVisitRef.current=workspaceVisit;
  const workspaceScope=familyId?JSON.stringify([memberScope,workspaceVisit.generation,workspaceRetry]):null;
  const workspaceScopeRef=useRef(workspaceScope);workspaceScopeRef.current=workspaceScope;
  const catalogStatus:WorkspaceStatus=!familyId?'ready':catalogRead.scope===workspaceScope?catalogRead.status:'loading';
  const catalogReady=!familyId||catalogRead.scope===workspaceScope&&catalogRead.status==='ready'&&catalogRead.complete;
  const visibleCategories=!familyId?(isOfflineMode?demoCategories:[]):catalogRead.scope===workspaceScope&&catalogRead.confirmed?categories:[];
  const workspaceStatuses={plans:workspaceStatus(workspaceRead,workspaceScope,['events','members']),shopping:workspaceStatus(workspaceRead,workspaceScope,['shopping','pantry','members']),wallet:workspaceStatus(workspaceRead,workspaceScope,['loyalty'])};
  const familyWorkspace=selectFamilyWorkspace({familyId,actorUid:user?.uid,memberScope,workspaceScope,loadedMembersScope,readScope:workspaceRead.scope,policy:householdPolicy,policyError:policyReadError,members:familyMemberView});
  const shoppingReady=!familyId||Boolean(memberScope&&loadedShoppingScope===memberScope&&workspaceStatuses.shopping==='ready');
  const familyCalendarReady=!familyId||Boolean(memberScope&&loadedEventsScope===memberScope&&loadedMembersScope===memberScope&&settingsReady&&workspaceStatuses.plans==='ready');
  const workspaceConfirmed={plans:workspaceHasConfirmed(workspaceRead,workspaceScope,['events','members']),shopping:workspaceHasConfirmed(workspaceRead,workspaceScope,['shopping','pantry','members'])};
  const workspaceMutationState=useRef<WorkspaceMutationState>({scope:null,actorUid:null,liveUid:null,shopping:false,plans:false});
  workspaceMutationState.current={scope:workspaceScope,actorUid:user?.uid??null,liveUid:auth.currentUser?.uid??null,shopping:Boolean(familyId&&shoppingReady&&familyWorkspace.ownMemberId),plans:Boolean(familyId&&familyCalendarReady&&familyWorkspace.ownMemberId)};
  const startMemberMutation=()=>{
    const visit=workspaceVisit.generation,uid=user?.uid,scope=workspaceScope;
    const current=()=>workspaceVisitRef.current?.generation===visit&&workspaceScopeRef.current===scope&&(!familyId||Boolean(uid&&auth.currentUser?.uid===uid));
    if(!current()||familyId&&(!navigator.onLine||workspaceReadRef.current.scope!==scope||workspaceReadRef.current.states.members!=='ready'))throw new Error('Дождитесь подтверждения состава семьи.');
    return current;
  };
  const startCatalogMutation=()=>{
    const visit=workspaceVisit.generation,uid=user?.uid,scope=workspaceScope;
    const current=()=>workspaceVisitRef.current?.generation===visit&&workspaceScopeRef.current===scope&&(!familyId||Boolean(uid&&auth.currentUser?.uid===uid));
    if(!current()||familyId&&(!navigator.onLine||!familyWorkspace.ownMemberId||workspaceReadRef.current.states.members!=='ready'||catalogReadRef.current.scope!==scope||catalogReadRef.current.status!=='ready'||!catalogReadRef.current.complete))throw new Error('Дождитесь подтверждения каталога категорий и личного профиля.');
    return current;
  };
  const startWorkspaceMutation=(section:WorkspaceMutationSection)=>beginWorkspaceMutation(workspaceScope,section,()=>{const current=workspaceMutationState.current,read=workspaceReadRef.current;return {...current,liveUid:auth.currentUser?.uid??null,scope:read.scope===current.scope?current.scope:null,shopping:navigator.onLine&&current.shopping&&workspaceStatus(read,current.scope,['shopping','pantry','members'])==='ready',plans:navigator.onLine&&current.plans&&workspaceStatus(read,current.scope,['events','members'])==='ready'};});
  const baseSettings=settingsReady?settings:DEFAULT_SETTINGS;
  // Confirmed financial settings; presentation-only local changes cannot invalidate an unchanged known ledger.
  const familySettingsStatus:DataContextType['familySettingsStatus']=!familyId?'local':policyReadError||settingsReadError?'error':!policyReady||!settingsReady||!familySettingsRead||familySettingsRead.scope!==settingsViewScope?'loading':familySettingsRead.status!=='ready'?familySettingsRead.status:pendingSettings.current&&pendingSettings.current.scope===settingsScope&&pendingSettings.current.patches.size?'pending':'ready';
  const currentSettingsEntry=pendingSettings.current?.scope===settingsScope?pendingSettings.current:null;
  const financeSettingsStatus=financialSettingsReadStatus(familySettingsStatus,currentSettingsEntry?.confirmed??null,baseSettings,currentSettingsEntry?.patches.values()??[]);
  const familyPersonalOpeningKnown=hasConfirmedPersonalOpening(financeSettingsStatus,familyWorkspace.ownMemberId,linkedMemberId,baseSettings.personalInitialBalance);
  const confirmedOwnMemberId=familyId?familyWorkspace.ownMemberId??undefined:linkedMemberId;
  const personalScope=householdPersonal||personalDisplayOnly;
  const personalHistoryKnown=hasConfirmedPersonalHistory({familyId,mode:budgetMode,ownMemberId:confirmedOwnMemberId??null,membersStatus:familyWorkspace.membersStatus});
  useEffect(()=>{
    if(!familyId||!user?.uid)return;
    setHouseholdPolicy(null);setPolicyReadError(false);setPolicyReadPending(false);
    let active=true;
    const stop=subscribeToHouseholdBudgetPolicy(familyId,
      value=>{if(active){setPolicyReadError(false);setHouseholdPolicy({familyId,actorUid:user.uid,policy:value.policy,ownerUid:value.ownerUid});}},
      error=>{if(active){rememberReadFailure(error);setPolicyReadError(true);setHouseholdPolicy(null);}},
      pending=>{if(active)setPolicyReadPending(pending);});
    return ()=>{active=false;stop();};
  },[familyId,user?.uid,financialRetry]);
  const financialSettings=useMemo(()=>householdPersonal?projectPersonalFinance(baseSettings,policyReady&&settingsReady?confirmedOwnMemberId:undefined):baseSettings,[householdPersonal,baseSettings,confirmedOwnMemberId,policyReady,settingsReady]);
  useEffect(()=>{
    if(!familyId||!user?.uid||!settingsScope||!settingsViewScope)return;
    setLoadedSettingsScope(null);setSettingsReadError(false);setFamilySettingsRead({scope:settingsViewScope,status:'loading'});
    let active=true;
    const entry:NonNullable<typeof pendingSettings.current>={scope:settingsScope,base:DEFAULT_SETTINGS,confirmed:null,readStatus:'loading',patches:new Map<number,Partial<AppSettings>>()};
    pendingSettings.current=entry;
    const stop=subscribeToAppSettings(familyId,user.uid,data=>{
      if(!active||settingsScopeRef.current!==settingsScope)return;
      entry.base={...DEFAULT_SETTINGS,...data,widgets:mergeWidgets(data.widgets)};
      if(entry.readStatus==='ready')entry.confirmed=entry.base;
      publishSettings(entry);setSettingsReadError(false);
      setLoadedSettingsScope(settingsScope);
    },error=>{if(active){rememberReadFailure(error);setSettingsReadError(true);setLoadedSettingsScope(null);}},(status,pendingWrites)=>{if(active&&settingsScopeRef.current===settingsScope){entry.readStatus=status;setFamilySettingsRead({scope:settingsViewScope,status,pendingWrites});}});
    return ()=>{active=false;if(pendingSettings.current===entry)pendingSettings.current=null;stop();};
  },[familyId,user?.uid,settingsScope,financialRetry]);
  // A settings snapshot for an unrelated field must not reset the current mode.
  useEffect(()=>{if(settingsReady)setBudgetMode(baseSettings.defaultBudgetMode||'personal');},[settingsScope,settingsReady,baseSettings.defaultBudgetMode]);
  // Each account, family and ledger policy owns an independent snapshot scope.
  const financialQueryMemberId=householdPersonal?confirmedOwnMemberId:undefined;
  const financialScope=familyId?JSON.stringify([familyId,user?.uid??null,policyReady,householdPersonal,financialQueryMemberId??null,financialRetry]):null;
  const maintenanceScope=JSON.stringify([workspaceVisit.generation,financialScope,isOfflineMode]);
  const financialScopeMatches=!familyId||financialRead.scope===financialScope;
  const recordsStatus=financialReadStatus(financialRead,financialScope,settingsReady&&policyReady);
  const financialDataStatus:FinancialReadStatus=confirmedFinancialReadStatus({local:!familyId,records:recordsStatus,settings:financeSettingsStatus,policyReady,policyPending:policyReadPending,personalScope,membersStatus:familyWorkspace.membersStatus,ownerConfirmed:Boolean(confirmedOwnMemberId)});
  const financialReadStage=financialWaitStage(policyReady,settingsReady&&financeSettingsStatus==='ready',personalScope&&!confirmedOwnMemberId);
  const financialProfileMissing=Boolean(familyId&&policyReady&&personalScope&&familyWorkspace.membersStatus==='ready'&&!confirmedOwnMemberId);
  const initialReadKey=memberScope?JSON.stringify([memberScope,financialRetry]):null;
  const financialReadLoading=financialDataStatus==='loading'&&Boolean(initialReadKey);
  const financialReadDelayed=financialReadLoading&&delayedReadKey===initialReadKey;
  useEffect(()=>{
    setDelayedReadKey(null);
    if(!financialReadLoading||!initialReadKey)return;
    const timer=setTimeout(()=>setDelayedReadKey(initialReadKey),FINANCIAL_SLOW_READ_MS);
    return ()=>clearTimeout(timer);
  },[initialReadKey,financialReadLoading]);
  const financialReadRetryAllowed=Boolean(familyId&&!policyReadPending&&!hasPendingFinancialReads(financialRead,financialScope)&&
    !(familySettingsRead?.scope===settingsViewScope&&(familySettingsRead.status==='pending'||familySettingsRead.pendingWrites))&&
    !(pendingSettings.current?.scope===settingsScope&&pendingSettings.current.patches.size)&&
    !(personalScope&&familyWorkspace.membersStatus==='pending'));

  // Cached snapshots recover through Firestore itself. Only restart terminal
  // subscriptions on a real offline -> online transition, respecting quota backoff.
  const reconnectState=useRef({familyId,uid:user?.uid,financialError:false,workspaceError:false});
  reconnectState.current={familyId,uid:user?.uid,
    financialError:financialReadRetryAllowed&&Boolean(policyReadError||settingsReadError||financialRead.scope===financialScope&&Object.values(financialRead.collections).includes('error')),
    workspaceError:workspaceRead.scope===workspaceScope&&Object.values(workspaceRead.states).includes('error')||catalogRead.scope===workspaceScope&&catalogRead.status==='error'};
  useEffect(()=>{
    let wasOffline=!navigator.onLine;
    const offline=()=>{wasOffline=true;};
    const online=()=>{
      if(!wasOffline)return;
      wasOffline=false;
      const state=reconnectState.current;
      const plan=reconnectReadPlan({authenticated:Boolean(state.familyId&&state.uid),financialError:state.financialError&&!pendingSettings.current?.patches.size,workspaceError:state.workspaceError&&!hasPendingWorkspaceRead(workspaceReadRef.current,workspaceReadRef.current.scope)&&!catalogReadRef.current.pendingWrites,now:Date.now(),retryAfter:financialRetryAfter.current});
      if(!plan.financial&&!plan.workspace)return;
      financialRetryAfter.current=Date.now()+10_000;
      if(plan.financial){
        setTransactionsReady(false);setFinancialRead(initialFinancialRead(null));
        setPolicyReadError(false);setSettingsReadError(false);setFinancialRetry(n=>n+1);
      }
      if(plan.workspace){workspaceReadRef.current=initialWorkspaceRead(null);setWorkspaceRead(workspaceReadRef.current);setWorkspaceRetry(n=>n+1);}
    };
    window.addEventListener('offline',offline);window.addEventListener('online',online);
    return ()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online);};
  },[]);

  const visibleTransactions=useMemo(()=>!financialScopeMatches?[]:householdPersonal?visibleBudgetRecords(transactions,'personal',policyReady?confirmedOwnMemberId:undefined):transactions,[financialScopeMatches,householdPersonal,transactions,confirmedOwnMemberId,policyReady]);
  const visibleGoals=useMemo(()=>!financialScopeMatches?[]:householdPersonal?visibleBudgetRecords(goals,'personal',policyReady?confirmedOwnMemberId:undefined):goals,[financialScopeMatches,householdPersonal,goals,confirmedOwnMemberId,policyReady]);
  const visibleDebts=useMemo(()=>!financialScopeMatches?[]:householdPersonal?visibleBudgetRecords(debts,'personal',policyReady?confirmedOwnMemberId:undefined):debts,[financialScopeMatches,householdPersonal,debts,confirmedOwnMemberId,policyReady]);


  const localMaintenanceRows=useMemo(()=>!familyId&&isOfflineMode&&localMaintenance?.scope===maintenanceScope?reconcileLocalMaintenanceRows(localMaintenance,transactions):null,[familyId,isOfflineMode,localMaintenance,maintenanceScope,transactions]);
  const maintenance=useMemo(()=>maintenanceRowsForScope({scope:maintenanceScope,
   snapshot:familyId?confirmedMaintenance:localMaintenanceRows?{scope:maintenanceScope,rows:localMaintenanceRows}:null,
   confirmed:familyId?Boolean(financialScopeMatches&&transactionsReady&&financialDataStatus==='ready'&&user?.uid&&auth.currentUser?.uid===user.uid):isOfflineMode&&!authLoading,
   personal:personalScope,ownerId:confirmedOwnMemberId}),[maintenanceScope,familyId,confirmedMaintenance,localMaintenanceRows,financialScopeMatches,transactionsReady,financialDataStatus,user?.uid,isOfflineMode,authLoading,personalScope,confirmedOwnMemberId]);

  const displaySettings=useMemo(()=>personalDisplayOnly?projectPersonalDisplayFinance(financialSettings,confirmedOwnMemberId):financialSettings,[personalDisplayOnly,financialSettings,confirmedOwnMemberId]);
  const displayTransactions=useMemo(()=>personalDisplayOnly?visibleBudgetRecords(visibleTransactions,'personal',confirmedOwnMemberId):visibleTransactions,[personalDisplayOnly,visibleTransactions,confirmedOwnMemberId]);
  const displayGoals=useMemo(()=>personalDisplayOnly?visibleBudgetRecords(visibleGoals,'personal',confirmedOwnMemberId):visibleGoals,[personalDisplayOnly,visibleGoals,confirmedOwnMemberId]);
  const displayDebts=useMemo(()=>personalDisplayOnly?visibleBudgetRecords(visibleDebts,'personal',confirmedOwnMemberId):visibleDebts,[personalDisplayOnly,visibleDebts,confirmedOwnMemberId]);
  const visibleMembers=familyId?familyWorkspace.members:isOfflineMode?demoMembers:[];
  const displayMembers=useMemo(()=>personalScope?visibleMembers.filter(m=>m.id===confirmedOwnMemberId):visibleMembers,[personalScope,visibleMembers,confirmedOwnMemberId]);
  const personalOpeningKnown=hasDisplayCashOpening({familyId,personalScope,settingsConfirmed:financeSettingsStatus==='ready',personalOpeningConfirmed:familyPersonalOpeningKnown,ownMemberId:confirmedOwnMemberId??null,localPersonalOpening:financialSettings.personalInitialBalance});

  useEffect(()=>{
    if(!familyId||!financialScope)return;
    const scope=financialScope;
    setFinancialRead(initialFinancialRead(scope));
    setTransactions([]);setConfirmedMaintenance(null);setLegacyAmountIssueCount(0);setGoals([]);setDebts([]);setTransactionsReady(false);
    if(!policyReady||(householdPersonal&&!financialQueryMemberId))return;
    let active=true;
    const mode=householdPersonal?'personal':'family';
    const receive=(kind:FinancialCollection,apply:(items:any[])=>void)=>(items:any[],metadata:{fromCache:boolean;hasPendingWrites:boolean})=>{
      if(!active)return;
      apply(items);
      setFinancialRead(previous=>updateFinancialRead(previous,scope,kind,financialSnapshotStatus(metadata),metadata.hasPendingWrites));
      if(kind==='transactions'){
       const confirmed=!metadata.fromCache&&!metadata.hasPendingWrites;
       setConfirmedMaintenance(confirmed?{scope:maintenanceScope,rows:items as MaintenanceTransaction[]}:null);
       setTransactionsReady(confirmed);
      }
    };
    const fail=(kind:FinancialCollection)=>(error:Error)=>{
      if(!active)return;
      rememberReadFailure(error);
      setFinancialRead(previous=>updateFinancialRead(previous,scope,kind,'error'));
      if(kind==='transactions'){setConfirmedMaintenance(null);setTransactionsReady(false);}
      console.error('Financial subscription failed',kind,error);
    };
    const unsubs=[
      subscribeToScopedFinancialCollection(familyId,'transactions',mode,financialQueryMemberId,receive('transactions',items=>{setLegacyAmountIssueCount(items.filter(hasLegacyAmountIssue).length);setTransactions(items.map(sanitizeTransaction));}),fail('transactions')),
      subscribeToScopedFinancialCollection(familyId,'goals',mode,financialQueryMemberId,receive('goals',items=>setGoals(items as SavingsGoal[])),fail('goals')),
      subscribeToScopedFinancialCollection(familyId,'debts',mode,financialQueryMemberId,receive('debts',items=>setDebts(items as Debt[])),fail('debts'))
    ];
    return ()=>{active=false;unsubs.forEach(unsub=>unsub());};
  },[familyId,financialScope,policyReady,householdPersonal,financialQueryMemberId]);

  const isInitialLoad = useRef(true);
  const merchantCatalogSyncAttempted = useRef(new Set<string>());

  // Wrapper for savings rate to maintain API compatibility but store in settings
  const updateSavingsRate = async (rate: number) => {
      if(familyId&&!policyReady)throw new Error('Режим бюджета ещё не подтверждён');
      await updateSettings(householdPersonal?{personalSavingsRate:rate}:{savingsRate:rate});
  };

  // Persist only modified keys; a stale client must not rewrite unrelated
  // family fields belonging to another person's settings change.
  const updateSettings = async (newSettings: Partial<AppSettings>) => {
      const current = settingsRef.current;
      if(familyId&&(!user?.uid||!navigator.onLine||!policyReady||!settingsReady))throw new Error('Дождитесь подключения и загрузки настроек бюджета');
      const changes=diffSettings(householdPersonal?projectPersonalFinance(current,confirmedOwnMemberId):current,newSettings);
      const patch=householdPersonal?toPersonalSettingsPatch<AppSettings>(changes):changes;
      if (!Object.keys(patch).length) return;
      if(patch.manualPaidExpenses!==undefined||patch.personalManualPaidExpenses!==undefined){
        const asOfDay=currentManualPaymentDay();
        assertNoNewFutureManualMarks(current.manualPaidExpenses,patch.manualPaidExpenses,asOfDay);
        assertNoNewFutureManualMarks(current.personalManualPaidExpenses,patch.personalManualPaidExpenses,asOfDay);
        assertFutureManualRemovalSafe(current.mandatoryExpenses??[],patch.mandatoryExpenses??current.mandatoryExpenses??[],current.manualPaidExpenses,patch.manualPaidExpenses,[],asOfDay,Boolean(familyId));
        assertFutureManualRemovalSafe(current.personalMandatoryExpenses??[],patch.personalMandatoryExpenses??current.personalMandatoryExpenses??[],current.personalManualPaidExpenses,patch.personalManualPaidExpenses,[],asOfDay,true);
      }
      if(familyId&&requiresConfirmedFinancialSettingsWrite(patch)&&(financialDataStatus!=='ready'||!confirmedOwnMemberId))throw new Error('Дождитесь подтверждения финансовых данных и личного профиля.');
      if (familyId && user) {
          const entry=pendingSettings.current;
          if(!entry||entry.scope!==settingsScope||settingsScopeRef.current!==entry.scope)throw new Error('Настройки ещё синхронизируются');
          const writeId=++settingsWriteSequence.current;
          entry.patches.set(writeId,patch);
          // React controlled inputs need the new value during the input event.
          publishSettings(entry);
          try{await saveAppSettingsPatch(familyId, user.uid, patch);}
          finally{
            // The subscription supplies server/local snapshots and SDK rollback.
            // Remove only this intent, never restore an entire older object.
            entry.patches.delete(writeId);
            publishSettings(entry);
          }
          return;
      }
      const merged = { ...current, ...patch,
          ...(patch.manualPaidExpenses ? { manualPaidExpenses: {
              ...(current.manualPaidExpenses || {}), ...patch.manualPaidExpenses
          }} : {})
      };
      settingsRef.current = merged;
      setSettings(merged);
  };

  const limitScopeRef=useRef('');limitScopeRef.current=JSON.stringify([workspaceVisit.generation,householdPersonal,personalDisplayOnly]);
  const updateCategoryLimit=async(id:string,expected:CategoryLimitEntry,next:number|null)=>{
    if(next!==null&&!validCategoryLimitWrite(next))throw new Error('Лимит должен быть положительным с точностью до копейки.');
    const stillCurrent=startCatalogMutation(),scope=householdPersonal||personalDisplayOnly?'personal':'shared';
    const key=categoryLimitKey(scope),scopeToken=limitScopeRef.current;
    if(familyId){
      if(!user?.uid||!confirmedOwnMemberId||financialDataStatus!=='ready'||familySettingsStatus!=='ready'||!policyReady)throw new Error('Дождитесь подтверждения настроек и финансовых данных.');
      await saveCategoryLimit(familyId,user.uid,confirmedOwnMemberId,householdPersonal?'personal':'family',scope,id,expected,next);
      if(!stillCurrent()||limitScopeRef.current!==scopeToken)throw new Error('Область бюджета изменилась. Проверьте сохранённый лимит.');
      return;
    }
    const current=settingsRef.current;
    assertCategoryLimitUnchanged(current[key],id,expected);
    const merged={...current,[key]:replaceCategoryLimit(current[key],id,next)};
    settingsRef.current=merged;setSettings(merged);
  };

  const manualReserveScope=householdPersonal||personalDisplayOnly?'personal':'shared';
  const manualReserveField=manualReserveKey(manualReserveScope);
  const manualReserveToken=JSON.stringify([workspaceVisit.generation,workspaceScope,settingsViewScope,manualReserveScope]);
  const manualReserveScopeRef=useRef(manualReserveToken);manualReserveScopeRef.current=manualReserveToken;
  const manualReserveSnapshot:ManualReserveSnapshot={token:manualReserveToken,scope:manualReserveScope,expected:manualReserveExpected(baseSettings[manualReserveField])};
  const updateManualReserve=async(expected:ManualReserveSnapshot,next:number)=>{
    const stillCurrent=startCatalogMutation();
    if(!validManualReserveWrite(next)||expected.token!==manualReserveScopeRef.current||expected.scope!==manualReserveScope)throw new Error('Область бюджета или сумма изменилась.');
    if(familyId){
      if(!user?.uid||!confirmedOwnMemberId||financialDataStatus!=='ready'||familySettingsStatus!=='ready'||!policyReady||!currentSettingsEntry?.confirmed)throw new Error('Дождитесь подтверждения настроек и финансовых данных.');
      assertManualReserveUnchanged(currentSettingsEntry.confirmed[manualReserveField],expected.expected);
      // Firestore transaction commits without an optimistic settings intent.
      await saveManualReserve(familyId,user.uid,confirmedOwnMemberId,householdPersonal?'personal':'family',manualReserveScope,expected.expected,next);
      if(!stillCurrent()||manualReserveScopeRef.current!==expected.token)throw new Error('Область бюджета изменилась. Проверьте сохранённый резерв.');
      return;
    }
    assertManualReserveUnchanged(settingsRef.current[manualReserveField],expected.expected);
    await updateSettings({[manualReserveField]:next});
  };

  // One atomic commit across family obligations and linked debts.
  // Optimistic state is intentionally avoided: errors leave the UI editable.
  const updateMandatoryPaymentBundle = async (
    changes: Pick<AppSettings, 'mandatoryExpenses' | 'manualPaidExpenses'>,
    debtChanges: ReadonlyArray<DebtPaymentWrite>,
    expected:MandatoryPaymentSnapshot=financialSettings
  ) => {
    if(familyId&&financialDataStatus!=='ready')throw new Error('Дождитесь подтверждения финансовых данных.');
    if(familyId&&householdPersonal){
      if(!policyReady||!settingsReady||!user?.uid||!confirmedOwnMemberId)throw new Error('Личный профиль не подтверждён');
      const personalChanges={...changes,mandatoryExpenses:changes.mandatoryExpenses.map(e=>({...e,memberId:e.memberId??confirmedOwnMemberId}))};
      await commitPersonalMandatoryPaymentBundle(familyId,user.uid,confirmedOwnMemberId,personalChanges,debtChanges,expected);
      // Authoritative snapshots update private settings and debts after commit.
      return;
    }
    if (familyId && user) {
      await commitMandatoryPaymentBundle(familyId, user.uid, changes, debtChanges,expected);
      return; // Authoritative listeners publish saved settings and debts.
    }
    const current = settingsRef.current;
    assertMandatoryPaymentUnchanged(expected,current.mandatoryExpenses??[],current.manualPaidExpenses);
    const asOfDay=currentManualPaymentDay();
    assertNoNewFutureManualMarks(current.manualPaidExpenses,changes.manualPaidExpenses,asOfDay);
    assertFutureManualRemovalSafe(current.mandatoryExpenses??[],changes.mandatoryExpenses,current.manualPaidExpenses,changes.manualPaidExpenses,debts.filter(d=>debtChanges.some(c=>c.id===d.id)).map(stored=>({stored,changes:debtChanges.find(c=>c.id===stored.id)!.changes})),asOfDay);
    for(const item of debtChanges){const saved=debts.find(d=>d.id===item.id);if(!saved)throw new Error('Связанный долг удалён.');assertDebtEditUnchanged(item.expected,saved);assertLinkedAmountBundleSafe(current.mandatoryExpenses??[],changes.mandatoryExpenses,current.manualPaidExpenses,changes.manualPaidExpenses,saved,item.changes,asOfDay);}
    const merged = {...current, ...changes,
      manualPaidExpenses: {...(current.manualPaidExpenses || {}), ...(changes.manualPaidExpenses || {})}
    };
    settingsRef.current=merged;
    setSettings(merged);
    if (debtChanges.length) {
      const byId = new Map<string,Partial<Debt>>(debtChanges.map(item=>[item.id,item.changes] as const));
      setDebts(previous=>previous.map(debt=>byId.has(debt.id)
        ? {...debt,...byId.get(debt.id)} : debt));
    }
  };

  const saveDebtEdit=async(debt:Debt,creating:boolean,expected:Debt|null,expectedSettings?:MandatoryPaymentSnapshot,confirmAmountRepair=false)=>{
    if(familyId){
      if(financialDataStatus!=='ready'||!user?.uid||(householdPersonal&&!confirmedOwnMemberId))throw new Error('Дождитесь подтверждения финансовых данных.');
      await commitDebtEdit(familyId,user.uid,householdPersonal?confirmedOwnMemberId:undefined,debt,creating,expected,expectedSettings,confirmAmountRepair);
      return; // Authoritative listeners publish both saved documents.
    }
    const current=settingsRef.current;
    if(!creating){
      const saved=debts.find(item=>item.id===debt.id);
      if(!saved)throw new Error('Долг удалён. Обновите список.');
      assertDebtEditUnchanged(expected,saved);
    }
    if(expectedSettings)assertMandatoryPaymentUnchanged(expectedSettings,current.mandatoryExpenses??[],current.manualPaidExpenses);
    assertLinkedAmountRepairConfirmed(current.mandatoryExpenses??[],expected,debt,confirmAmountRepair);
    const mandatoryExpenses=planDebtExpenseLink(current.mandatoryExpenses??[],debt);
    const next={...current,mandatoryExpenses};
    settingsRef.current=next;setSettings(next);
    setDebts(previous=>creating?[...previous,debt]:previous.map(item=>item.id===debt.id?debt:item));
  };

  // Shared and private learned rules never reuse another scope's storage.
  const updateRules = async (rulesOrFn: LearnedRule[] | ((prev: LearnedRule[]) => LearnedRule[])) => {
      const updated = typeof rulesOrFn === 'function' ? rulesOrFn(localRules) : rulesOrFn;
      if(familyId){
        if(!policyReady||!user?.uid)throw new Error('Режим бюджета не подтверждён');
        if(householdPersonal)await savePersonalItems(familyId,user.uid,'rules',updated);
        else await addItemsBatch(familyId,'rules',updated);
      }else{
        localStorage.setItem('local_rules',JSON.stringify(updated));
      }
      setLocalRules(updated);
  };
  const deleteLearnedRule=async(id:string)=>{
    if(!localRules.some(rule=>rule.id===id))throw new Error('Встроенное правило нельзя удалить');
    if(familyId){
      if(!policyReady||!user?.uid)throw new Error('Режим бюджета не подтверждён');
      if(householdPersonal)await deletePersonalItem(familyId,user.uid,'rules',id);
      else await deleteItem(familyId,'rules',id);
      return; // the scoped server listener publishes the deletion
    }else{
      localStorage.setItem('local_rules',JSON.stringify(localRules.filter(rule=>rule.id!==id)));
    }
    setLocalRules(previous=>previous.filter(rule=>rule.id!==id));
  };

  useEffect(()=>{
    if(!familyId||!user?.uid)return;
    setLocalRules([]);setAiKnowledge([]);
    if(!policyReady)return;
    const subscribe=(kind:'rules'|'knowledge',callback:(rows:any[])=>void)=>householdPersonal
      ?subscribeToPersonalCollection(familyId,user.uid,kind,callback)
      :subscribeToCollection(familyId,kind,callback);
    const stopRules=subscribe('rules',rows=>setLocalRules(rows as LearnedRule[]));
    const stopKnowledge=subscribe('knowledge',rows=>setAiKnowledge(rows as AIKnowledgeItem[]));
    return ()=>{stopRules();stopKnowledge();};
  },[familyId,user?.uid,policyReady,householdPersonal]);

  // --- Subscriptions ---
  useEffect(() => {
    setLoadedEventsScope(null);setLoadedShoppingScope(null);
    // Always load locally cached rules as baseline to prevent rules disappearance on reload
    const cachedRules = !familyId&&isOfflineMode ? localStorage.getItem('local_rules') : null;
    if (cachedRules) {
        try {
            const parsed = JSON.parse(cachedRules);
            if (Array.isArray(parsed) && parsed.length > 0) {
                setLocalRules(parsed);
            }
        } catch (e) {
            console.warn("Could not parse cached local_rules", e);
        }
    }

    setGlobalRules([]);
    const unsubGlobal = familyId && user?.uid ? subscribeToGlobalRules(setGlobalRules) : () => {};

    if (!familyId) {
        if(!isOfflineMode)return unsubGlobal;
        const loadLocal = (key: string, setter: (val: any) => void, fallback?: any) => {
            const stored = localStorage.getItem(`local_${key}`);
            if (stored) {
                try {
                    const parsed = JSON.parse(stored);
                    if (isOfflineMode && Array.isArray(parsed) && parsed.length === 0 && fallback && Array.isArray(fallback) && fallback.length > 0) {
                        setter(fallback);
                        return;
                    }
                    setter(parsed);
                } catch (e) {
                    console.error(`Failed to parse local_${key}`, e);
                    if (fallback) setter(fallback);
                }
            } else if (fallback) {
                setter(fallback);
            }
        };

        const demoTransactions = isOfflineMode ? DEMO_TRANSACTIONS : [];
        const demoShopping = isOfflineMode ? DEMO_SHOPPING_ITEMS : [];
        const demoEvents = isOfflineMode ? DEMO_EVENTS : [];
        const demoGoals = isOfflineMode ? DEMO_GOALS : [];
        const demoDebts = isOfflineMode ? DEMO_DEBTS : [];
        const demoMembers = isOfflineMode ? FAMILY_MEMBERS : [];
        const demoCards = isOfflineMode ? DEMO_LOYALTY_CARDS : [];

        loadLocal('transactions', (items: any[]) => {
            setLegacyAmountIssueCount(Array.isArray(items)?items.filter(hasLegacyAmountIssue).length:0);
            const list = Array.isArray(items) ? items.map(sanitizeTransaction) : [];
            setTransactions(list);
            setLocalMaintenance({scope:maintenanceScope,rows:Array.isArray(items)?items as MaintenanceTransaction[]:[],normalized:list});
        }, demoTransactions);
        loadLocal('shopping', setShoppingItems, demoShopping);
        loadLocal('events', setEvents, demoEvents);
        loadLocal('goals', setGoals, demoGoals);
        loadLocal('debts', setDebts, demoDebts);
        loadLocal('pantry', setPantryState, []);
        loadLocal('loyalty', setLoyaltyCards, demoCards);
        loadLocal('knowledge', setAiKnowledge, []);
        // RESTORED: Loading local rules for offline mode
        loadLocal('rules', setLocalRules, []);
        
        // Load settings and ensure defaults are applied and widgets merged
        loadLocal('settings', (s: AppSettings) => {
            const mergedSettings = {
                ...s, 
                savingsRate: s.savingsRate ?? 10,
                // Only merge demo expenses if offline and array is empty
                mandatoryExpenses: (isOfflineMode && (!s.mandatoryExpenses || s.mandatoryExpenses.length === 0)) ? DEMO_MANDATORY_EXPENSES : s.mandatoryExpenses || [],
                widgets: mergeWidgets(s.widgets)
            };
            setSettings(prev => ({...prev, ...mergedSettings}));
        }, DEFAULT_SETTINGS);
        
        loadLocal('members',setDemoMembers,demoMembers);
        loadLocal('demo_categories',setDemoCategories,INITIAL_CATEGORIES);

        isInitialLoad.current = false;
        return unsubGlobal;
    }

    let active=true;
    const scope=workspaceScope!;
    catalogReadRef.current={scope,status:'loading',confirmed:false,complete:false,pendingWrites:false};setCatalogRead(catalogReadRef.current);
    workspaceReadRef.current=initialWorkspaceRead(scope);setWorkspaceRead(workspaceReadRef.current);
    const listen=(kind:WorkspaceCollection,apply:(data:any[])=>void)=>subscribeToWorkspaceCollection(familyId,kind,(data,metadata)=>{
      if(!active||workspaceScopeRef.current!==scope)return;
      // Wallet has its own optimistic editor contract; this audit changes only shared plans/shopping/member readiness.
      const snapshotStatus=kind==='loyalty'?(metadata.fromCache?'stale':'ready'):workspaceSnapshotStatus(metadata);
      workspaceReadRef.current=updateWorkspaceRead(workspaceReadRef.current,scope,kind,snapshotStatus,metadata.hasPendingWrites);
      setWorkspaceRead(workspaceReadRef.current);
      // New family summary consumes only authoritative member snapshots, never
      // latency-compensated/profile drafts. Existing workspace listeners retain their behavior.
      if(kind==='members'){const status=metadata.fromCache?'stale':metadata.hasPendingWrites?'pending':'ready';setFamilyMemberView({scope,status,rows:status==='ready'?data as FamilyMember[]:[]});}
      // Unconfirmed cache must not masquerade as a confirmed empty collection.
      if(snapshotStatus==='ready')apply(data);
    },error=>{
      if(!active||workspaceScopeRef.current!==scope)return;
      rememberReadFailure(error);workspaceReadRef.current=updateWorkspaceRead(workspaceReadRef.current,scope,kind,'error');setWorkspaceRead(workspaceReadRef.current);
      if(kind==='members')setFamilyMemberView({scope,status:'error',rows:[]});
      console.error('Workspace subscription failed',kind,error);
    });
    const unsubs = [
      unsubGlobal,
      listen('shopping', (data) => {
        const uniqueMap = new Map<string, ShoppingItem>();
        (data as ShoppingItem[]).forEach(item => {
          if (item && item.id) uniqueMap.set(item.id, item);
        });
        setShoppingItems(Array.from(uniqueMap.values()));setLoadedShoppingScope(memberScope);
      }),
      listen('pantry', (data) => setPantryState(data as PantryItem[])),
      listen('events', (data) => {setEvents(data as FamilyEvent[]);setLoadedEventsScope(memberScope);}),
      listen('members', (data) => {
          setMembers(data as FamilyMember[]);
          setLoadedMembersScope(memberScope);
      }),
      subscribeToWorkspaceCollection(familyId,'categories',(data,metadata)=>{
          if(!active||workspaceScopeRef.current!==scope)return;
          const status=workspaceSnapshotStatus(metadata);
          if(status!=='ready'){
            catalogReadRef.current={...catalogReadRef.current,scope,status,pendingWrites:metadata.hasPendingWrites};setCatalogRead(catalogReadRef.current);return;
          }
          const saved=data as Category[];
          // A confirmed empty catalog is empty, never a previous family's names.
          setCategories(saved);
          const missing=saved.length===0?INITIAL_CATEGORIES:[...missingMerchantCategories(INITIAL_CATEGORIES,saved),...missingIncomeCategories(INITIAL_CATEGORIES,saved)];
          catalogReadRef.current={scope,status,confirmed:true,complete:missing.length===0,pendingWrites:false};setCatalogRead(catalogReadRef.current);
          // Preserve existing essential-category repair only after server confirmation.
          if(missing.length>0&&!merchantCatalogSyncAttempted.current.has(familyId)){
            merchantCatalogSyncAttempted.current.add(familyId);
            void createCategoriesIfMissing(familyId,missing).catch(error=>{
              merchantCatalogSyncAttempted.current.delete(familyId);
              if(active&&workspaceScopeRef.current===scope){console.error('Could not restore bank categories:',error);toast.error('Не удалось синхронизировать категории с Firebase. Автоимпорт приостановлен.');}
            });
          }
      },error=>{
        if(!active||workspaceScopeRef.current!==scope)return;
        rememberReadFailure(error);catalogReadRef.current={...catalogReadRef.current,scope,status:'error'};setCatalogRead(catalogReadRef.current);
      }),
      listen('loyalty', (data) => setLoyaltyCards(data as LoyaltyCard[])),

    ];
    

    isInitialLoad.current = false;
    return () => {active=false;unsubs.forEach(u => u());};
  }, [familyId, isOfflineMode, user?.uid, workspaceScope]);

  // --- Local Storage Sync ---
  useEffect(() => {
      // Always keep local rules backed up on device
      if(!familyId&&isOfflineMode)try { localStorage.setItem('local_rules', JSON.stringify(localRules)); } catch {}

      if (!authLoading && !isInitialLoad.current && !familyId && isOfflineMode) {
          if(localMaintenanceRows!==null)localStorage.setItem('local_transactions', JSON.stringify(localMaintenanceRows));
          localStorage.setItem('local_shopping', JSON.stringify(shoppingItems));
          localStorage.setItem('local_events', JSON.stringify(events));
          localStorage.setItem('local_pantry', JSON.stringify(pantry));
          localStorage.setItem('local_goals', JSON.stringify(goals));
          localStorage.setItem('local_debts', JSON.stringify(debts));
          localStorage.setItem('local_loyalty', JSON.stringify(loyaltyCards));
          localStorage.setItem('local_settings', JSON.stringify(settings));
          localStorage.setItem('local_members', JSON.stringify(demoMembers));
          localStorage.setItem('local_demo_categories', JSON.stringify(demoCategories));
          localStorage.setItem('local_knowledge', JSON.stringify(aiKnowledge));
      }
  }, [
      authLoading, familyId, isOfflineMode, transactions, localMaintenanceRows, shoppingItems, events, pantry,
      goals, debts, loyaltyCards, settings, demoMembers, demoCategories,
      aiKnowledge, localRules
  ]);

  const addAIKnowledge = async (text: string) => {
      const newItem: AIKnowledgeItem = {
          id: Date.now().toString(),
          text,
          addedDate: new Date().toISOString()
      };
      if(familyId){
        if(!policyReady||!user?.uid)throw new Error('Режим бюджета не подтверждён');
        if(householdPersonal)await savePersonalItems(familyId,user.uid,'knowledge',[newItem]);
        else await addItem(familyId,'knowledge',newItem);
      }
      setAiKnowledge(prev => [...prev.filter(item=>item.id!==newItem.id),newItem]);
  };

  const deleteAIKnowledge = async (id: string) => {
      if(familyId){
        if(!policyReady||!user?.uid)throw new Error('Режим бюджета не подтверждён');
        if(householdPersonal)await deletePersonalItem(familyId,user.uid,'knowledge',id);
        else await deleteItem(familyId,'knowledge',id);
      }
      setAiKnowledge(prev => prev.filter(k => k.id !== id));
  };

  useEffect(() => {
      if(!familyId&&demoCategories.length===0)setDemoCategories(INITIAL_CATEGORIES);
  }, [demoCategories, familyId]);

  const handlePantryUpdate = async (dataOrFn: PantryItem[] | ((prev: PantryItem[]) => PantryItem[])) => {
      const stillCurrent=familyId?startWorkspaceMutation('shopping'):()=>workspaceVisitRef.current?.generation===workspaceVisit.generation&&workspaceMutationState.current.scope===workspaceScope;
      const newData = typeof dataOrFn === 'function' ? dataOrFn(pantry) : dataOrFn;
      
      if (familyId) {
          const addedItems = newData.filter(newItem => !pantry.some(oldItem => oldItem.id === newItem.id));
          if (addedItems.length > 0) await addItemsBatch(familyId, 'pantry', addedItems);
          if(!stillCurrent())return;

          const removedIds = pantry.filter(oldItem => !newData.some(newItem => newItem.id === oldItem.id)).map(i => i.id);
          if (removedIds.length > 0) await deleteItemsBatch(familyId, 'pantry', removedIds);
      }
      if(stillCurrent())setPantryState(newData);
  };

  const filteredTransactions = useMemo(() => {
      return personalTransactions(displayTransactions, budgetMode, confirmedOwnMemberId);
  }, [displayTransactions, budgetMode, confirmedOwnMemberId]);

  const budgetToday=useBudgetToday();
  // Preserve the full recorded ledger for historical/search consumers. Only
  // actual cash and current spending use the local day cut-off.
  const totalBalance=useMemo(()=>personalOpeningKnown&&financialDataStatus==='ready'?ledgerBalance(displayTransactions,displaySettings.initialBalance,displaySettings.initialBalanceDate):null,[displayTransactions,displaySettings.initialBalance,displaySettings.initialBalanceDate,personalOpeningKnown,financialDataStatus]);
  const actualBalance=useMemo(()=>personalOpeningKnown&&financialDataStatus==='ready'?ledgerBalanceAsOf(displayTransactions,displaySettings.initialBalance,displaySettings.initialBalanceDate,budgetToday):null,[displayTransactions,displaySettings.initialBalance,displaySettings.initialBalanceDate,budgetToday,personalOpeningKnown,financialDataStatus]);
  const currentMonthSpent=useMemo(()=>sumMoney(actualTransactionsThrough(filteredTransactions,budgetToday).filter(t=>t.type==='expense'&&!isSavingsAccountTransfer(t)&&budgetTransactionMonth(t.date)===budgetToday.slice(0,7)).map(t=>t.amount)),[filteredTransactions,budgetToday]);

  const sameWorkspaceVisit=()=>workspaceVisitRef.current?.generation===workspaceVisit.generation&&workspaceMutationState.current.scope===workspaceScope&&(!familyId||workspaceReadRef.current.scope===workspaceScope&&auth.currentUser?.uid===user?.uid);
  const scopedShoppingSetter:DataContextType['setShoppingItems']=value=>{if(sameWorkspaceVisit())setShoppingItems(previous=>sameWorkspaceVisit()?(typeof value==='function'?value(previous):value):previous);};
  const scopedEventsSetter:DataContextType['setEvents']=value=>{if(sameWorkspaceVisit())setEvents(previous=>sameWorkspaceVisit()?(typeof value==='function'?value(previous):value):previous);};
  const scopedMembersSetter:DataContextType['setMembers']=value=>{if(sameWorkspaceVisit())(familyId?setMembers:setDemoMembers)(previous=>sameWorkspaceVisit()?(typeof value==='function'?value(previous):value):previous);};
  const scopedCategoriesSetter:DataContextType['setCategories']=value=>{if(sameWorkspaceVisit())(familyId?setCategories:setDemoCategories)(previous=>sameWorkspaceVisit()?(typeof value==='function'?value(previous):value):previous);};
  const value = {
    householdPersonal, financialSettings, hideSharedBudget, setHideSharedBudget, personalDisplayOnly, personalOpeningKnown, displaySettings, displayTransactions, displayGoals, displayDebts, displayMembers,
    transactions: visibleTransactions, maintenanceTransactions:maintenance.rows,maintenanceReady:maintenance.ready,maintenanceGeneration:maintenanceScope,setTransactions,
    shoppingItems:!familyId||workspaceRead.scope===workspaceScope&&loadedShoppingScope===memberScope?shoppingItems:[], setShoppingItems:scopedShoppingSetter,
    pantry:!familyId||workspaceRead.scope===workspaceScope&&workspaceRead.confirmed.pantry?pantry:[], setPantry: handlePantryUpdate,
    events:!familyId||workspaceRead.scope===workspaceScope&&loadedEventsScope===memberScope?events:[], setEvents:scopedEventsSetter,
    goals: visibleGoals, setGoals,
    members:visibleMembers, setMembers:scopedMembersSetter,
    categories:visibleCategories, setCategories:scopedCategoriesSetter,catalogReady,catalogStatus,beginCatalogMutation:startCatalogMutation,beginMemberMutation:startMemberMutation,legacyAmountIssueCount:!familyId||financialScopeMatches?legacyAmountIssueCount:0,
    importSourcesReady: transactionsReady && catalogReady && settingsReady && financialDataStatus==='ready',
    financialDataStatus,financialReadDelayed,financialReadStage,financialReadRetryAllowed,financialProfileMissing,retryFinancialData,workspaceStatuses,retryWorkspace,workspaceConfirmed,beginWorkspaceMutation:startWorkspaceMutation,
    settingsReady, familyCalendarReady, shoppingReady, familyWorkspace, familySettingsStatus, familyPersonalOpeningKnown,
    learnedRules, setLearnedRules: updateRules, localRuleIds:localRules.map(rule=>rule.id), deleteLearnedRule,
    aiKnowledge, addAIKnowledge, deleteAIKnowledge,
    settings:financialSettings, setSettings, updateSettings, updateCategoryLimit, manualReserveSnapshot,updateManualReserve, updateMandatoryPaymentBundle, saveDebtEdit, // Expose scoped settings
    debts: visibleDebts, setDebts,
    loyaltyCards:!familyId||workspaceRead.scope===workspaceScope&&workspaceRead.states.loyalty==='ready'?loyaltyCards:[], setLoyaltyCards,
    notifications, setNotifications,
    addReminder,
    dismissedNotificationIds,
    dismissNotification,
    
    filteredTransactions,personalHistoryKnown,
    totalBalance, actualBalance, budgetToday,
    currentMonthSpent,
    savingsRate: financialSettings.savingsRate ?? 10,
    setSavingsRate: updateSavingsRate,
    budgetMode, setBudgetMode
  };

  return (
    <DataContext.Provider value={value}>
      {children}
    </DataContext.Provider>
  );
};