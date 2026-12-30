import useModalBackHandler from '../hooks/useModalBackHandler';
import {WarmFeedbackSettings} from './WarmFeedbackSettings';
import './warmSettings.css';
import {triggerWarmFeedback,currentWarmFeedbackScope} from '../utils/warmFeedback';
import { TerraDialogHeader, TerraDialogBody, TerraDialogFooter } from './TerraDialogParts';
import {TerraSearchField,TerraSelect} from './TerraFields';
import {TerraCloseButton} from './TerraIconButton';
import { useModalSurface } from '../hooks/useDialogFocus';
import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from 'react';
import {accountLoginFromEmail,normalizeAccountLogin} from '../utils/accountIdentity';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_PRIMARY,TOOLBAR_ACTION_IDLE} from './filterUiTokens';
import { createPortal } from 'react-dom';
import {motion,AnimatePresence,PresenceContext,useAnimationControls,usePresence} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import { terraTransition } from '../utils/uiMotion';
import { 
  X, User, Trash2, Plus, Check, Wallet, Tag, Sparkles, Globe, 
  Smartphone, LayoutGrid, Lock, Key, Copy, Users, Share, LogOut, 
  ChevronRight, Calculator, Loader2, Menu, AppWindow, ArrowLeft, 
  Eye, EyeOff, Save, Calendar, AlertOctagon, ShoppingBag, ShieldCheck, 
  BellRing, FolderOpen, ArrowUp, ArrowDown, Gift, Moon, Sun, 
  MessageSquareQuote, Send, Cloud, CloudOff, BrainCircuit, Mail, MessageSquare, 
  RefreshCcw, MoveUpRight, Search, AtSign, Award, Shield, Laptop,
  Database
} from 'lucide-react';
import { AppSettings, FamilyMember, Category, LearnedRule, Transaction, SavingsGoal } from '../types';
import {getIconById} from '../constants';
import { auth } from '../firebase';
import { updatePassword, updateEmail, sendPasswordResetEmail, sendEmailVerification, reauthenticateWithCredential, EmailAuthProvider } from 'firebase/auth';
import { GoogleGenAI } from "@google/genai";
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import {useMobileViewport} from '../hooks/useMobileViewport';
import useAIKnowledgeBase from '../hooks/useAIKnowledgeBase';
import CategoriesSettings from './CategoriesSettings';
import BudgetSettingsSection from './BudgetSettingsSection';
import SavingsAccountSettings from './SavingsAccountSettings';
import {AlfaSavingsRuleSettings} from './AlfaSavingsRuleSettings';
import {SettingsValue,SettingsTabs,SettingsDisclosure} from './SettingsEditors';
import {saveSavingsAccountOpening} from '../utils/db';
import BudgetWidgetSettings from './BudgetWidgetSettings';
import { overviewWidgetOrder, moveOverviewWidget, type OverviewWidgetId } from '../utils/overviewPresentation';
import { MENU_TABS, visibleMenuTabs, menuPreferencePatch, settingsSearchMatches, resolvedStartTab } from '../utils/menuNavigation';
import MembersSettingsSection from './MembersSettingsSection';
import type { BudgetOwnershipIssue, BudgetLinkIssue, SavingsLinkIssue } from '../utils/db';
import { confirmExternalSavingsTransfer, restoreMissingSavingsLink, alignLinkedTransactionOwner, subscribeToHouseholdBudgetPolicy, assignLegacyFinancialOwner, previewHouseholdBudgetPolicy, saveHouseholdBudgetPolicy, subscribeToFamilySyncStatus, syncOwnMemberEmail } from '../utils/db';
import AIKnowledgeTab from './AIKnowledgeTab';
import GrokSettingsSection from './GrokSettingsSection';
import CloudflareAiSettings from './CloudflareAiSettings';
import TelegramInboundSettings from './TelegramInboundSettings';
import { ConfirmationModal } from './ConfirmationModal';
import { toast } from 'sonner';
import { testTelegramBotConnection, sendTelegramMessage, cleanTelegramBotToken, cleanTelegramChatId } from '../utils/telegram';
import { getQueuedTelegramMessages, processTelegramQueue } from '../utils/telegramQueue';

interface SettingsModalProps {
  initialSection?:SectionType;
  settings: AppSettings;
  onClose: () => void;
  onUpdate: (settings: Partial<AppSettings>) => void | Promise<void>;
  onReset: () => void;
  savingsRate: number;
  setSavingsRate: (val: number) => void;
  members: FamilyMember[];
  onUpdateMembers: (members: FamilyMember[]) => void | Promise<void>;
  categories: Category[];
  onUpdateCategories: (categories: Category[]) => void | Promise<void>;
  onDeleteCategory?: (id: string) => void|Promise<void>;
  learnedRules: LearnedRule[];
  onUpdateRules: (rules: LearnedRule[]|((prev:LearnedRule[])=>LearnedRule[])) => void|Promise<void>;
  currentFamilyId: string | null;
  onJoinFamily: (id: string) => void | Promise<void>;
  onLogout: () => void;
  installPrompt?: {prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>} | null;
  onInstallPromptConsumed?:()=>void;
  transactions?: Transaction[];
  onDeleteTransactionsByPeriod?: (startDate: string, endDate: string) => void|Promise<void>;
  onUpdateTransactions?: (transactions: Transaction[]) => void;
  onOpenDuplicates?: () => void;
  onEditGoal?: (goal:SavingsGoal|null)=>void;
}

const OVERVIEW_WIDGET_LABELS:Record<OverviewWidgetId,string>={recent_transactions:'Последние операции',month_chart:'Динамика расходов',category_analysis:'Категории расходов',shopping:'Список покупок',week_events:'События недели'};

type SectionType = 'accounts' | 'bank-accounts' | 'budget' | 'goals' | 'categories' | 'account' | 'family' | 'appearance' | 'navigation' | 'integrations' | 'data' | 'diagnostics';
type SettingsGroup='finance'|'personal'|'tools';

interface SectionConfig {
  id: SectionType;
  label: string;
  subtitle: string;
  keywords: string;
  group: SettingsGroup;
  icon: React.ReactNode;
}

const SETTINGS_GROUPS: {id:SettingsGroup;label:string}[]=[
 {id:'finance',label:'Финансы'},
 {id:'personal',label:'Личное и семья'},
 {id:'tools',label:'Приложение'}
];
const SECTIONS: SectionConfig[] = [
  { id:'accounts', label:'Счета и остатки', subtitle:'Основной и накопительные счета', keywords:'начальный баланс деньги накопительный счёт счет копилка', group:'finance', icon:<Wallet size={18}/> },
  { id:'bank-accounts', label:'Банковские счета', subtitle:'Альфа-Банк, накопления и внутренние переводы', keywords:'альфа банк номера счетов накопительные переводы между своими счетами', group:'finance', icon:<Wallet size={18}/> },
  { id:'budget', label:'Параметры бюджета', subtitle:'Лимиты, резерв, дни зарплаты', keywords:'деньги лимит финансовые личные семейные отчисления резерв', group:'finance', icon:<Calculator size={18}/> },
  { id:'goals', label:'Накопительные цели', subtitle:'Создание и управление целями', keywords:'накопления цель сбережения', group:'finance', icon:<Award size={18}/> },
  { id:'categories', label:'Категории и правила', subtitle:'Категории и автоматическая классификация', keywords:'траты доходы классификация', group:'finance', icon:<Tag size={18}/> },
  { id:'account', label:'Мой профиль', subtitle:'Аккаунт, email, пароль', keywords:'логин вход выход учетная запись безопасность', group:'personal', icon:<User size={18}/> },
  { id:'family', label:'Семья', subtitle:'Участники, приглашения, права', keywords:'id пространство синхронизация владелец доступ set-12', group:'personal', icon:<Users size={18}/> },
  { id:'appearance', label:'Внешний вид', subtitle:'Тема и приватность', keywords:'оформление темная светлая системная совместный личный бюджет видимость скрытие сумм звук вибрация громкость движения анимация', group:'personal', icon:<Sun size={18}/> },
  { id:'navigation', label:'Персонализация', subtitle:'Меню, фокус, блоки бюджета', keywords:'навигация виджеты разделы блоки бюджет порядок покупки планы чат сервисы стартовый экран', group:'personal', icon:<LayoutGrid size={18}/> },
  { id:'integrations', label:'Интеграции', subtitle:'Telegram и ИИ', keywords:'бот чат id ии api ассистент grok xai cloudflare gemini ключ', group:'tools', icon:<Send size={18}/> },
  { id:'data', label:'Управление данными', subtitle:'История, дубли, экспорт, удаление', keywords:'архив очистка аудит транзакции резервная копия выписка', group:'tools', icon:<FolderOpen size={18}/> },
  { id:'diagnostics', label:'Диагностика и установка', subtitle:'Синхронизация, сеть, PWA', keywords:'сервер данные офлайн android ios safari установка', group:'tools', icon:<Database size={18}/> },
];

const ToggleSwitch = ({ checked, onChange, id }: { checked: boolean; onChange: () => void; id?: string }) => (
  <button 
    id={id} 
    type="button"
    onClick={onChange} 
    className={`w-11 h-6 rounded-full p-1 transition-colors relative focus:outline-none cursor-pointer ${
      checked ? 'bg-[#2D5A43] dark:bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'
    }`}
  >
    <div className={`w-4 h-4 bg-white rounded-full shadow-sm transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
  </button>
);



const SettingsModal: React.FC<SettingsModalProps> = ({ 
  settings, onClose, onUpdate, savingsRate, setSavingsRate, 
  members, onUpdateMembers, categories, onUpdateCategories, 
  onDeleteCategory, learnedRules, onUpdateRules, currentFamilyId, 
  onJoinFamily, onLogout, installPrompt, onInstallPromptConsumed, transactions = [], 
  onDeleteTransactionsByPeriod, onUpdateTransactions, onOpenDuplicates, onEditGoal, initialSection
}) => {
  const [activeSection, setActiveSection] = useState<SectionType>(initialSection??'accounts');
  const [financeTab,setFinanceTab]=useState<'shared'|'personal'>('shared');
  const [personalizationTab,setPersonalizationTab]=useState<'menu'|'overview'|'budget'>('menu');
  const [showMobileMenu, setShowMobileMenu] = useState(!initialSection && typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [installBusy,setInstallBusy]=useState(false);
  const [installStatus,setInstallStatus]=useState('');
  const [standalone,setStandalone]=useState(()=>window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?:boolean}).standalone===true);
  useEffect(()=>{
    const media=window.matchMedia('(display-mode: standalone)');
    const update=()=>setStandalone(media.matches || (navigator as Navigator & {standalone?:boolean}).standalone===true);
    window.addEventListener('appinstalled',update);
    media.addEventListener('change',update);
    return ()=>{window.removeEventListener('appinstalled',update);media.removeEventListener('change',update);};
  },[]);
  const handleInstall=async()=>{
    if(installBusy||standalone)return;
    if(!installPrompt){setShowInstallGuide(true);return;}
    setInstallBusy(true);setInstallStatus('');
    try{
      await installPrompt.prompt();
      const choice=await installPrompt.userChoice;
      setInstallStatus(choice.outcome==='accepted'?'Запрос установки принят браузером.':'Установка отменена.');
    }catch{setInstallStatus('Браузер не открыл установку.');setShowInstallGuide(true);}
    finally{setInstallBusy(false);onInstallPromptConsumed?.();}
  };

  const [searchQuery, setSearchQuery] = useState('');
  const { isOfflineMode }=useAuth();
  const [networkOnline,setNetworkOnline]=useState(()=>typeof navigator==='undefined'||navigator.onLine);
  const [syncStatus,setSyncStatus]=useState<{familyId:string;fromCache:boolean;pending:boolean;confirmedAt?:number;error?:string}|null>(null);
  const [settingsWriteFailed,setSettingsWriteFailed]=useState(false);
  const [widgetsSaving,setWidgetsSaving]=useState(false);
  const widgetsWritePending=useRef(false);
  const [syncAttempt,setSyncAttempt]=useState(0);
  useEffect(()=>{
    const update=()=>setNetworkOnline(navigator.onLine);
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  useEffect(()=>{
    setSyncStatus(null);
    if(!currentFamilyId||isOfflineMode||activeSection!=='diagnostics')return;
    return subscribeToFamilySyncStatus(currentFamilyId,status=>setSyncStatus(prev=>({
      ...status,familyId:currentFamilyId,confirmedAt:status.confirmedAt??(prev?.familyId===currentFamilyId?prev.confirmedAt:undefined)
    })));
  },[currentFamilyId,isOfflineMode,activeSection,syncAttempt]);
  const confirmedSync=syncStatus?.familyId===currentFamilyId?syncStatus:null;


  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setShowMobileMenu(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  
  // Data Context Access for AI Knowledge
  const { aiKnowledge: rawAiKnowledge, deleteAIKnowledge, addAIKnowledge } = useData();
  const {
    knowledgeItems: aiKnowledge,
    newFactText: newFact,
    setNewFactText: setNewFact,
    handleAddFact,
    handleDeleteFact
  } = useAIKnowledgeBase({
    aiKnowledge: rawAiKnowledge,
    addAIKnowledge,
    deleteAIKnowledge
  });

  // Family ID Switch State
  const [newFamilyId, setNewFamilyId] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [factIdToDelete, setFactIdToDelete] = useState<string | null>(null);

  // Account & Password Management State
  const currentUser = auth.currentUser;
  const [householdPolicy,setHouseholdPolicy]=useState<{familyId:string;ownerUid:string;policy:'family'|'personal'}|null>(null);
  const [householdPolicyError,setHouseholdPolicyError]=useState(false);
  useEffect(()=>{
    setHouseholdPolicy(null);
    setHouseholdPolicyError(false);
    if(!currentFamilyId||!currentUser?.uid)return;
    return subscribeToHouseholdBudgetPolicy(currentFamilyId,
      value=>{setHouseholdPolicy({...value,familyId:currentFamilyId});setHouseholdPolicyError(false);},
      ()=>{setHouseholdPolicy(null);setHouseholdPolicyError(true);});
  },[currentFamilyId,currentUser?.uid]);
  const currentHouseholdPolicy=householdPolicy?.familyId===currentFamilyId?householdPolicy:null;
  const isHouseholdOwner=Boolean(currentUser?.uid&&currentHouseholdPolicy?.ownerUid===currentUser.uid);
  const [ownershipBusy,setOwnershipBusy]=useState<string|null>(null);
  const [readinessBusy,setReadinessBusy]=useState(false);
  const [readiness,setReadiness]=useState<{familyId:string;issues:string[];warnings?:string[];linkIssues?:BudgetLinkIssue[];savingsLinkIssues?:SavingsLinkIssue[];ownershipIssues?:BudgetOwnershipIssue[];enabled:boolean;target:'family'|'personal'}|null>(null);
  const [readinessError,setReadinessError]=useState<string|null>(null);
  const [policyBusy,setPolicyBusy]=useState(false);
  const checkReadiness=async()=>{
    if(readinessBusy||policyBusy||!isHouseholdOwner||!currentFamilyId||!currentUser?.uid||!currentHouseholdPolicy)return;
    const target=currentHouseholdPolicy.policy==='family'?'personal':'family';
    setReadinessBusy(true);setReadiness(null);setReadinessError(null);
    try{
      const result=await previewHouseholdBudgetPolicy(currentFamilyId,currentUser.uid,target);
      setReadiness({familyId:currentFamilyId,issues:result.issues,warnings:result.warnings,linkIssues:result.linkIssues,savingsLinkIssues:result.savingsLinkIssues,ownershipIssues:result.ownershipIssues,enabled:result.enabled,target});
    }catch(error){setReadinessError(error instanceof Error?error.message:'Проверка не выполнена');}
    finally{setReadinessBusy(false);}
  };
  const changePolicy=async()=>{
    if(policyBusy||!isHouseholdOwner||!currentFamilyId||!currentUser?.uid||!currentHouseholdPolicy||readiness?.familyId!==currentFamilyId||!readiness.enabled||readiness.issues.length||readiness.target===currentHouseholdPolicy.policy)return;
    const target=readiness.target;
    if(!window.confirm(target==='personal'?'Перейти на личные бюджеты? Общие финансовые записи будут разделены по владельцам.':'Вернуться к совместному бюджету? Личные финансовые записи станут доступны обоим участникам.'))return;
    setPolicyBusy(true);setReadinessError(null);
    try{
      await saveHouseholdBudgetPolicy(currentFamilyId,currentUser.uid,target);
      setReadiness(null);
      toast.success('Сервер подтвердил изменение режима бюджета');
    }catch(error){setReadinessError(error instanceof Error?error.message:'Не удалось изменить режим');}
    finally{setPolicyBusy(false);}
  };
  const [ownershipChoices,setOwnershipChoices]=useState<Record<string,string>>({});
  const legacyRecords=readiness?.familyId===currentFamilyId&&readiness.target==='personal'?readiness.ownershipIssues??[]:[];
  const assignOwner=async(record:BudgetOwnershipIssue)=>{
    const {kind,id,owner}=record;
    const key=kind+':'+id;
    if(ownershipBusy||!isHouseholdOwner||!currentFamilyId||!currentUser?.uid||currentHouseholdPolicy?.policy!=='family'||!ownershipChoices[key])return;
    setOwnershipBusy(key);
    try{
      await assignLegacyFinancialOwner(currentFamilyId,currentUser.uid,kind,id,ownershipChoices[key],owner);
      setReadiness(prev=>prev?{...prev,issues:['Повторите проверку после назначения владельцев.'],ownershipIssues:prev.ownershipIssues?.filter(item=>item.kind!==kind||item.id!==id)}:null);
      toast.success('Владелец назначен');
    }catch(error){toast.error(error instanceof Error?error.message:'Не удалось назначить владельца');}
    finally{setOwnershipBusy(null);}
  };


  const currentEmail = currentUser?.email || '';
  const initialUsername=accountLoginFromEmail(currentEmail);
  const ownMember=members.find(m=>Boolean(currentUser?.uid)&&m.userId===currentUser?.uid);
  const profileName=ownMember?.name||currentUser?.displayName||initialUsername||'Пользователь';
  const accountAvailable=Boolean(currentUser&&!isOfflineMode&&networkOnline);
  const accountScope=currentUser?.uid+':'+(currentFamilyId||'');
  const accountScopeRef=useRef(accountScope);accountScopeRef.current=accountScope;
  const accountBusy=useRef(false);
  const [emailSyncError,setEmailSyncError]=useState(false);
  const [isSyncingEmail,setIsSyncingEmail]=useState(false);

  const [accountLogin, setAccountLogin] = useState(initialUsername);
  const [currentPasswordForLogin, setCurrentPasswordForLogin] = useState('');
  const [requiresLoginPassword, setRequiresLoginPassword] = useState(false);
  const [isUpdatingLogin, setIsUpdatingLogin] = useState(false);

  const [currentPasswordForPass, setCurrentPasswordForPass] = useState('');
  const [requiresPassConfirm, setRequiresPassConfirm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [telegramTestResult, setTelegramTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [telegramDeliveryResult, setTelegramDeliveryResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTestingDelivery, setIsTestingDelivery] = useState(false);

  const { householdPersonal, settingsReady, hideSharedBudget, setHideSharedBudget, personalDisplayOnly, displayGoals, displayTransactions, financialDataStatus, localRuleIds, deleteLearnedRule } = useData();
  const personalOnly=householdPersonal||hideSharedBudget;

  const handleTestTelegramConnection = async () => {
    if (isTestingTelegram || isTestingDelivery) return;
    if (!settings.telegramBotToken?.trim()) {
      toast.error('Введите токен бота Telegram');
      return;
    }
    setIsTestingTelegram(true);
    setTelegramTestResult(null);
    try {
      const res = await testTelegramBotConnection({
        botToken: settings.telegramBotToken,
        apiUrl: settings.telegramApiUrl,
      });
      setTelegramTestResult(res);
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Ошибка проверки связи';
      setTelegramTestResult({ ok: false, message: errorMsg });
      toast.error(errorMsg);
    } finally {
      setIsTestingTelegram(false);
    }
  };

  const handleTestTelegramDelivery = async () => {
    if (isTestingTelegram || isTestingDelivery) return;
    if (!settings.telegramBotToken?.trim() || !settings.telegramChatId?.trim()) {
      toast.error('Укажите токен бота и ID семейного чата');
      return;
    }
    setIsTestingDelivery(true);
    setTelegramDeliveryResult(null);
    try {
      const result = await sendTelegramMessage({
        config: {
          botToken: settings.telegramBotToken,
          chatId: settings.telegramChatId,
          apiUrl: settings.telegramApiUrl,
        },
        text: 'Budget: проверка доставки сообщений в семейный чат.',
      });
      if (result.success) {
        setTelegramDeliveryResult({ ok: true, message: 'Проверочное сообщение отправлено в семейный чат.' });
        toast.success('Сообщение доставлено в Telegram API');
      } else {
        const errorMessage = 'error' in result ? result.error : 'Telegram не подтвердил отправку';
        setTelegramDeliveryResult({ ok: false, message: errorMessage });
        toast.error(errorMessage);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось проверить отправку';
      setTelegramDeliveryResult({ ok: false, message });
      toast.error(message);
    } finally {
      setIsTestingDelivery(false);
    }
  };

  const [queuedMessagesCount, setQueuedMessagesCount] = useState(0);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);

  const refreshQueueCount = async () => {
    try {
      const messages = await getQueuedTelegramMessages();
      setQueuedMessagesCount(messages.length);
    } catch {
      setQueuedMessagesCount(0);
    }
  };

  useEffect(() => {
    if (activeSection === 'integrations') {
      refreshQueueCount();
    }
  }, [activeSection]);

  const handleFlushTelegramQueue = async () => {
    setIsProcessingQueue(true);
    try {
      const result = await processTelegramQueue();
      await refreshQueueCount();
      if (result.processedCount > 0) {
        toast.success(`Успешно отправлено из очереди: ${result.processedCount}`);
      } else if (result.failedCount > 0) {
        toast.error(`Не удалось отправить ${result.failedCount} сообщений (проверьте связь)`);
      } else {
        toast.info('Очередь сообщений пуста');
      }
    } finally {
      setIsProcessingQueue(false);
    }
  };

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      await onLogout();
    } catch (e: any) {
      toast.error('Ошибка выхода из профиля');
      setIsLoggingOut(false);
      setShowLogoutConfirm(false);
    }
  };

  useEffect(() => {
    setAccountLogin(initialUsername);
  }, [initialUsername]);
  useEffect(()=>{
    setEmailSyncError(false);setCurrentPasswordForLogin('');setRequiresLoginPassword(false);
    setCurrentPasswordForPass('');setNewPassword('');setConfirmPassword('');setRequiresPassConfirm(false);
    setShowCurrentPass(false);setShowNewPass(false);setShowConfirmPass(false);
  },[accountScope]);
  useEffect(()=>{
    if(activeSection!=='account'||showMobileMenu){
      setCurrentPasswordForLogin('');setCurrentPasswordForPass('');setNewPassword('');setConfirmPassword('');
      setShowCurrentPass(false);setShowNewPass(false);setShowConfirmPass(false);
    }
  },[activeSection,showMobileMenu]);

  const syncProfileEmail=async(email:string)=>{
    if(!currentFamilyId||!ownMember||!currentUser)return;
    await syncOwnMemberEmail(currentFamilyId,ownMember.id,currentUser.uid,email);
  };
  const retryProfileEmail=async()=>{
    if(!accountAvailable||accountBusy.current||!currentUser?.email||!currentFamilyId||!ownMember)return;
    accountBusy.current=true;setIsSyncingEmail(true);
    try{await syncProfileEmail(currentUser.email);setEmailSyncError(false);toast.success('Email семейного профиля обновлён');}
    catch{setEmailSyncError(true);toast.error('Не удалось синхронизировать email профиля');}
    finally{accountBusy.current=false;setIsSyncingEmail(false);}
  };
  const handleUpdateAccountLogin = async () => {
    if(!currentUser||!accountAvailable||accountBusy.current)return;
    const formattedEmail=normalizeAccountLogin(accountLogin);
    if(!formattedEmail){toast.error('Введите корректный email или логин');return;}
    if(currentUser.email===formattedEmail)return;
    accountBusy.current=true;setIsUpdatingLogin(true);setEmailSyncError(false);
    let authChanged=false;
    try{
      if(currentPasswordForLogin&&currentUser.email){
        await reauthenticateWithCredential(currentUser,EmailAuthProvider.credential(currentUser.email,currentPasswordForLogin));
      }
      await updateEmail(currentUser,formattedEmail);
      authChanged=true;
      if(accountScopeRef.current!==accountScope||auth.currentUser?.uid!==currentUser.uid)return;
      setAccountLogin(accountLoginFromEmail(formattedEmail));
      setRequiresLoginPassword(false);setCurrentPasswordForLogin('');
      await syncProfileEmail(formattedEmail);
      toast.success('Логин обновлён');
    }catch(err:any){
      if(authChanged){
        setEmailSyncError(true);
        toast.error('Логин изменён, но email семейного профиля не синхронизирован. Повторите синхронизацию.');
      }else if(err?.code==='auth/requires-recent-login'){
        setRequiresLoginPassword(true);toast.error('Введите текущий пароль для изменения логина');
      }else if(err?.code==='auth/email-already-in-use'){
        toast.error('Этот логин или email уже занят');
      }else if(err?.code==='auth/wrong-password'||err?.code==='auth/invalid-credential'){
        toast.error('Неверный текущий пароль');
      }else{
        toast.error(err?.code==='auth/operation-not-allowed'?'Сервер не разрешил изменение email. Логин не изменён.':'Не удалось изменить логин');
      }
    }finally{accountBusy.current=false;setIsUpdatingLogin(false);}
  };

  const handleUpdatePassword = async () => {
    if(accountBusy.current||!accountAvailable)return;
    if (!currentUser) {
      toast.error('Вы находитесь в локальном демо-режиме');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      toast.error('Пароль должен содержать минимум 6 символов');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Пароли не совпадают');
      return;
    }

    accountBusy.current=true;setIsUpdatingPassword(true);
    try {
      if (currentPasswordForPass && currentUser.email) {
        const credential = EmailAuthProvider.credential(currentUser.email, currentPasswordForPass);
        await reauthenticateWithCredential(currentUser, credential);
      }
      await updatePassword(currentUser, newPassword);
      toast.success('Пароль успешно изменен!');
      setNewPassword('');
      setConfirmPassword('');
      setCurrentPasswordForPass('');
      setRequiresPassConfirm(false);
      setShowCurrentPass(false);setShowNewPass(false);setShowConfirmPass(false);
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        setRequiresPassConfirm(true);
        toast.error('Для изменения пароля введите ваш текущий пароль');
      } else if (err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential') {
        toast.error('Неверный текущий пароль');
      } else {
        toast.error(err?.message || 'Не удалось обновить пароль');
      }
    } finally {
      accountBusy.current=false;setIsUpdatingPassword(false);
    }
  };

  const handleSendResetEmail = async () => {
    if(!accountAvailable||isSendingResetEmail||currentUser?.email?.endsWith('@family.local'))return;
    if (!currentUser?.email) {
      toast.error('Учетная запись не привязана к e-mail');
      return;
    }
    setIsSendingResetEmail(true);
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      toast.success(`Ссылка для сброса отправлена на ${currentUser.email}`);
    } catch (err: any) {
      toast.error(err?.message || 'Ошибка отправки письма');
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  // AI Testing State
  const [aiTestStatus, setAiTestStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const apiKey = settings.geminiApiKey || '';

  useEffect(() => {
    setNewFamilyId('');
  }, [currentFamilyId]);

  const [present,safeToRemove]=usePresence();
  useBodyScrollLock(present);
  const viewport=useMobileViewport();
  const reduced = Boolean(useReducedMotion());
  // One owner for outer Settings presence. Scrubbing nested content on close
  // must not leave the outer AnimatePresence waiting for a removed descendant.
  const backdropMotion=useAnimationControls(),panelMotion=useAnimationControls();
  const removalRef=useRef(safeToRemove),presenceGeneration=useRef(0);
  removalRef.current=safeToRemove;
  // Invalidate before any queued animation callback, including on scope unmount.
  useLayoutEffect(()=>{presenceGeneration.current++;return()=>{presenceGeneration.current++;};},[present,reduced]);
  useEffect(()=>{
    const generation=presenceGeneration.current;
    let live=true,finished=false;
    const complete=()=>{if(!live||finished||present||generation!==presenceGeneration.current)return;finished=true;removalRef.current?.();};
    const backdrop={opacity:present?1:0};
    const panel=present?{scale:1,y:0,opacity:1}:{scale:.94,y:14,opacity:0};
    if(reduced){
      backdropMotion.set(backdrop);panelMotion.set(panel);
      complete();
      return()=>{live=false;};
    }
    const safety=present?undefined:window.setTimeout(complete,2000);
    // Retarget from the current visible pose on rapid reopening; callbacks from
    // either interrupted animation cannot remove a newer open Settings panel.
    void Promise.all([
      backdropMotion.start(backdrop,{duration:.26}),
      panelMotion.start(panel,{duration:.36,ease:[.22,1.32,.36,1]})
    ]).then(complete,()=>{});
    return()=>{live=false;if(safety!==undefined)window.clearTimeout(safety);};
  },[present,reduced,backdropMotion,panelMotion]);
  const pendingWrites=useRef(0);
  const [closeBlocked,setCloseBlocked]=useState(false);
  const [visibleSavingError,setVisibleSavingError]=useState('');
  const [dragY,setDragY]=useState(0);
  const dragStart=useRef<number|null>(null);
  const hasOpenEdit=()=>{
    const root=document.querySelector('[data-terra-settings="true"]');
    return Array.from(root?.querySelectorAll<HTMLElement>('.terra-v62-inline-editor,.terra-savings-editor,[aria-busy="true"]')??[]).some(el=>el.getClientRects().length>0);
  };
  const canLeave=()=>{
    if(pendingWrites.current||hasOpenEdit()||widgetsSaving||policyBusy||readinessBusy||ownershipBusy||isLoggingOut){setCloseBlocked(true);return false;}
    setCloseBlocked(false);return true;
  };
  useEffect(()=>{if(!closeBlocked)return;const root=document.querySelector('[data-terra-settings="true"]');if(!root)return;const check=()=>{if(!pendingWrites.current&&!hasOpenEdit()&&!widgetsSaving&&!policyBusy&&!readinessBusy&&!ownershipBusy&&!isLoggingOut)setCloseBlocked(false);};check();const observer=new MutationObserver(check);observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy','hidden']});return()=>observer.disconnect();},[closeBlocked,widgetsSaving,policyBusy,readinessBusy,ownershipBusy,isLoggingOut]);
  const requestClose=()=>{if(canLeave())onClose();};
  const [backRegister,setBackRegister]=useState(0);
  useModalBackHandler(present,()=>{if(!canLeave()){setBackRegister(v=>v+1);return;}if(window.matchMedia('(max-width:767px)').matches&&!showMobileMenu){setVisibleSavingError('');setSearchQuery('');setShowMobileMenu(true);setBackRegister(v=>v+1);}else onClose();},backRegister);
  const surface=useModalSurface(requestClose,{enabled:present,initialSelector:'[aria-label="Закрыть настройки"]'});
  const guideSurface=useModalSurface(()=>setShowInstallGuide(false),{enabled:present&&showInstallGuide});
  const logoutSurface=useModalSurface(()=>{if(!isLoggingOut)setShowLogoutConfirm(false);},{enabled:present&&showLogoutConfirm,initialSelector:'[aria-label="Отмена выхода"]'});
  const [logoutBackRegister,setLogoutBackRegister]=useState(0);
  useModalBackHandler(present&&showInstallGuide,()=>setShowInstallGuide(false));
  useModalBackHandler(present&&showLogoutConfirm,()=>{if(isLoggingOut)setLogoutBackRegister(v=>v+1);else setShowLogoutConfirm(false);},logoutBackRegister);

  const handleTestKey = async () => {
    if (!apiKey.trim() || aiTestStatus === 'loading') return;
    setAiTestStatus('loading');
    try {
      const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
      await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: "Hello",
      });
      setAiTestStatus('success');

    } catch (e) {
      setAiTestStatus('error');

    }
  };

  // Invoke the optimistic settings update in the input event itself.
  // Deferring it to a microtask lets React restore a controlled select's old value.
  const saveSettingsPatch = useCallback(async (patch: Partial<AppSettings>) => {
    if(Object.entries(patch).every(([key,value])=>JSON.stringify(settings[key as keyof AppSettings])===JSON.stringify(value)))return true;
    const scope=currentWarmFeedbackScope();pendingWrites.current++;setVisibleSavingError('');
    try {
      await onUpdate(patch);
      if(scope!==null&&scope===currentWarmFeedbackScope())triggerWarmFeedback('success');
      setSettingsWriteFailed(false);
      return true;
    } catch (error) {
      setSettingsWriteFailed(true);
      console.error('Settings save failed', error);
      setVisibleSavingError('Не удалось сохранить настройку. Повторите попытку.');
      return false;
    } finally {pendingWrites.current--;if(!pendingWrites.current)setCloseBlocked(false);}
  }, [onUpdate,settings]);
  const handleChange = useCallback((key: keyof AppSettings, value: any) => {
    void saveSettingsPatch({ [key]: value });
  }, [saveSettingsPatch]);

  const saveOverviewWidgets=async(widgets:AppSettings['widgets'])=>{
    if(widgetsWritePending.current||!settingsReady)return;
    widgetsWritePending.current=true;
    setWidgetsSaving(true);
    try{await saveSettingsPatch({widgets});}finally{widgetsWritePending.current=false;setWidgetsSaving(false);}
  };

  const handleUpdateFamilyId = async () => {
    const targetId = newFamilyId.trim();
    if (!targetId) {
      toast.error("ID не может быть пустым");
      return;
    }
    if (targetId === currentFamilyId || isJoining) return;

    if (!confirm(`Вы уверены, что хотите сменить ID пространства на ${targetId}?`)) return;

    setIsJoining(true);
    try {
      await onJoinFamily(targetId);
    } catch (e: any) {
      toast.error('Не удалось подключиться к семейному пространству. Проверьте ID и наличие приглашения для подтверждённого email.');
    } finally {
      setIsJoining(false);
    }
  };

  const filteredSections = SECTIONS.filter(item=>(!personalDisplayOnly||item.id!=='family')&&settingsSearchMatches(item,searchQuery));
  useEffect(()=>{if(personalDisplayOnly&&activeSection==='family')setActiveSection('appearance');},[personalDisplayOnly,activeSection]);
  const selectSection=(id:SectionType)=>{
    if(id!==activeSection&&!canLeave())return;
    setVisibleSavingError('');
    if(id==='navigation')setPersonalizationTab('menu');
    setActiveSection(id);
    setShowMobileMenu(false);
    setSearchQuery('');
  };
  useEffect(()=>{
    const viewport=document.querySelector('[data-testid="settings-section-scroll-container"]');
    if(viewport)viewport.scrollTop=0;
  },[activeSection]);
  const renderSettingsSearch=()=>(
    <TerraSearchField type="search" label="Поиск настроек" value={searchQuery} onValueChange={setSearchQuery} placeholder="Поиск настроек" clearLabel="Очистить поиск настроек" className="min-w-0"/>
  );

  const renderSectionContent = () => {
    switch (activeSection) {
      case 'bank-accounts':
        return currentUser?.uid&&currentFamilyId&&!isOfflineMode
          ? <AlfaSavingsRuleSettings key={accountScope} uid={currentUser.uid} familyId={currentFamilyId} sharedAllowed={!householdPersonal&&!hideSharedBudget&&!personalDisplayOnly} disabled={!accountAvailable||!ownMember||!settingsReady||financialDataStatus!=='ready'||Boolean(settings.privacyMode)}/>
          : <p className="terra-v62-lead" role="status">Для настройки банковских счетов войдите в Budget и подключитесь к сети.</p>;
      case 'appearance':
        return (
          <div className="terra-appearance-grid terra-settings-stack terra-v62-appearance">
            <p className="terra-v62-lead">Оформление и отображение финансовых данных для вашего аккаунта.</p>
            <section className="terra-settings-group">
              <div><h3 className="text-base font-semibold">Тема приложения</h3><p className="text-sm text-gray-500 dark:text-gray-400">{personalOnly?'Оформление на этом устройстве.':'Личная настройка, не меняет оформление у другого участника семьи.'}</p></div>
              <div role="group" aria-label="Тема приложения" className="terra-v62-theme-options">
                {(['light','dark','system'] as const).map(theme => <button key={theme} type="button" aria-pressed={settings.theme===theme} onClick={()=>handleChange('theme',theme)}
                  className="terra-v62-theme-option"><span className={'terra-v62-theme-preview '+theme} aria-hidden="true"><i/><i/></span><span>{theme==='light'?'Светлая':theme==='dark'?'Тёмная':'Системная'}</span></button>)}
              </div>
            </section>
            <WarmFeedbackSettings/>
            <section className="terra-settings-group">
              <h3 className="text-base font-semibold">Приватность и видимость</h3>
              <button type="button" role="switch" aria-checked={settings.privacyMode} onClick={()=>handleChange('privacyMode',!settings.privacyMode)} className="min-h-[44px] w-full flex items-center justify-between gap-3 text-left focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
                <span className="min-w-0"><span className="block text-sm font-semibold">Скрывать суммы</span><span className="block text-xs text-gray-500 dark:text-gray-400">Скрывает суммы и графики в финансовых сводках. В формах редактирования значения остаются доступны. Это не ограничение доступа к данным.</span></span><span aria-hidden="true" className={`terra-settings-switch-track shrink-0 ${settings.privacyMode?'is-on':''}`}><span/></span>
              </button>
              {!householdPersonal&&<div className="border-t border-gray-200 dark:border-white/10 pt-4 space-y-2">
                <button type="button" role="switch" aria-label="Показывать совместный бюджет" aria-checked={!hideSharedBudget} onClick={()=>setHideSharedBudget(!hideSharedBudget)} className="min-h-[44px] w-full flex items-center justify-between gap-3 text-left rounded-xl focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60">
                  <span className="min-w-0"><span className="block text-sm font-semibold">Показывать совместный бюджет</span><span className="block text-xs text-gray-500 dark:text-gray-400">{personalOnly?'Сейчас отображаются только ваши финансы. Включите, чтобы вернуть совместный бюджет.':'Выключите, чтобы видеть только свои финансы на этом устройстве. Настройка не меняет права доступа и данные.'}</span></span><span aria-hidden="true" className={`terra-settings-switch-track shrink-0 ${!householdPersonal&&!hideSharedBudget?'is-on':''}`}><span/></span>
                </button>
                {!personalOnly&&<><label htmlFor="settings-budget-default" className="block text-sm font-semibold">Фильтр операций при открытии</label>
                <select id="settings-budget-default" value={settings.defaultBudgetMode} onChange={e=>handleChange('defaultBudgetMode',e.target.value)} className="w-full min-h-[44px] rounded-xl border border-gray-200 dark:border-white/10 bg-transparent p-2 text-sm">
                  <option value="personal">Личный</option><option value="family">Семейный</option>
                </select></>}
              </div>}
            </section>
          </div>
        );
      case 'navigation':
        return (
          <div className="terra-settings-stack terra-v62-personalization">
            <p className="terra-v62-lead">Выберите, что отображается в приложении и в каком порядке.</p>
            <SettingsTabs<'menu'|'overview'|'budget'> label="Персонализация" value={personalizationTab} items={[{id:'menu',label:'Меню'},{id:'overview',label:'Фокус'},{id:'budget',label:'Бюджет'}]} onChange={setPersonalizationTab}/>
            {personalizationTab==='menu'&&<section className="terra-settings-group">
              <div className="flex items-center justify-between gap-2"><h3>Разделы в меню</h3><span className="text-sm text-[var(--terra-muted)]">{visibleMenuTabs(settings.enabledTabs).length} из {MENU_TABS.length}</span></div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Скрытые вкладки доступны в блоке «Другие разделы» на экране «Фокус». Данные и права доступа не меняются.</p>
              <div className="divide-y divide-[var(--terra-border)]">
                {MENU_TABS.map(({id,label})=>{
                  const checked=visibleMenuTabs(settings.enabledTabs).includes(id);
                  return <label key={id} className="terra-settings-row flex min-h-[44px] items-center justify-between gap-3 text-sm cursor-pointer">
                    <span>{label}</span>
                    <input type="checkbox" checked={checked} disabled={id==='overview'} onChange={e=>{
                      const patch=menuPreferencePatch(settings.enabledTabs,settings.startTab,id,e.target.checked);
                      void saveSettingsPatch(patch);
                    }} className="terra-checkbox"/>
                  </label>;
                })}
              </div>
              <label className="block space-y-2 text-sm font-semibold">
                <span>Стартовый раздел</span>
                <TerraSelect aria-label="Стартовый раздел" value={resolvedStartTab(settings.enabledTabs,settings.startTab)} onChange={e=>handleChange('startTab',e.target.value)}>
                  {MENU_TABS.filter(({id})=>visibleMenuTabs(settings.enabledTabs).includes(id)).map(({id,label})=><option key={id} value={id}>{label}</option>)}
                </TerraSelect>
              </label>
            </section>}
            {personalizationTab==='overview'&&<section className="terra-settings-group">
              <h3 className="text-base font-semibold">Блоки обзора</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">Скрытие карточек не удаляет данные и не меняет основной раздел.</p>
              <p className="text-xs text-[var(--terra-muted)]">Финансовая сводка остаётся первой. На телефоне порядок общий; на ПК перестановки действуют внутри указанных колонок. Настройки сохраняются только для вашего аккаунта.</p>
              <div className="divide-y divide-[var(--terra-border)]" data-testid="overview-widget-settings" aria-busy={widgetsSaving}>
                <div className="min-h-[44px] flex items-center justify-between gap-2 text-sm"><span>Финансовая сводка</span><Lock size={16} aria-label="Обязательная карточка"/></div>
                {overviewWidgetOrder(settings.widgets).map((id,index,order)=>{
                  const widget=settings.widgets?.find(w=>w.id===id);
                  const label=OVERVIEW_WIDGET_LABELS[id];
                  return <div key={id} className="grid grid-cols-[minmax(0,1fr)_44px_44px] items-center gap-1 py-1" data-widget-id={id}>
                    <label className="flex items-center gap-2 min-h-[44px] min-w-0 text-sm cursor-pointer">
                      <input type="checkbox" aria-labelledby={`overview-widget-name-${id}`} aria-describedby={`overview-widget-description-${id}`} checked={widget?.isVisible!==false} disabled={!settingsReady||widgetsSaving} onChange={e=>{
                        const next={id,mobile:{colSpan:2,rowSpan:1},desktop:{colSpan:1,rowSpan:1},...widget,isVisible:e.target.checked};
                        void saveOverviewWidgets([...(settings.widgets??[]).filter(w=>w.id!==id),next]);
                      }} className="terra-checkbox"/>
                      <span className="min-w-0 [overflow-wrap:anywhere]"><span id={`overview-widget-name-${id}`}>{label}</span><span id={`overview-widget-description-${id}`} className="block text-xs font-normal text-[var(--terra-muted)]">{id==='category_analysis'||id==='week_events'?'ПК · левая колонка':'ПК · правая колонка'}</span></span>
                    </label>
                    <button type="button" disabled={!settingsReady||widgetsSaving||index===0} aria-label={'Выше: '+label} onClick={()=>void saveOverviewWidgets(moveOverviewWidget(settings.widgets??[],id,-1))} className="h-11 w-11 rounded-lg flex items-center justify-center hover:bg-[var(--terra-soft)] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><ArrowUp size={18}/></button>
                    <button type="button" disabled={!settingsReady||widgetsSaving||index===order.length-1} aria-label={'Ниже: '+label} onClick={()=>void saveOverviewWidgets(moveOverviewWidget(settings.widgets??[],id,1))} className="h-11 w-11 rounded-lg flex items-center justify-center hover:bg-[var(--terra-soft)] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><ArrowDown size={18}/></button>
                  </div>;
                })}
              </div>
              <button type="button" disabled={!settingsReady||widgetsSaving} className="min-h-[44px] text-sm font-medium text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" onClick={()=>void saveOverviewWidgets((settings.widgets??[]).map(({overviewOrder,...widget})=>widget))}>Восстановить порядок</button>
              <p className="text-xs text-[var(--terra-muted)]">Скрытые карточки останутся скрытыми.</p>
            </section>}
            {personalizationTab==='budget'&&<BudgetWidgetSettings widgets={settings.widgets} disabled={!settingsReady||widgetsSaving} saving={widgetsSaving} onSave={saveOverviewWidgets}/>}
          </div>
        );
      case 'account':
        return (
          <div className="terra-settings-stack">
            <p className="terra-v62-lead">Управление входом в приложение и своим профилем.</p>
            {/* CARD 1: Учетная запись */}
            <section className="terra-settings-group">
              <div className="flex items-start gap-3 min-w-0">
                <span className="terra-settings-glyph terra-settings-profile-icon w-9 h-9 flex items-center justify-center shrink-0" aria-hidden="true"><User size={28}/></span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-semibold text-[var(--terra-ink)] break-words">{profileName}</h3>
                  <p className="text-sm text-[var(--terra-muted)] [overflow-wrap:anywhere]">{currentUser?.email || 'Email не указан'}</p>
                  <p className="text-xs text-[var(--terra-muted)] mt-1">{isOfflineMode?'Демонстрационный режим':isHouseholdOwner&&!personalOnly?'Владелец семейного пространства':currentUser?'Учетная запись':'Нет активного аккаунта'}</p>
                </div>
              </div>
              {(currentUser?.phoneNumber||currentUser?.metadata?.creationTime)&&<dl className="terra-settings-readout divide-y divide-[var(--terra-border)]">
                {currentUser?.phoneNumber&&<div><dt>Телефон</dt><dd>{currentUser.phoneNumber}</dd></div>}
                {currentUser?.metadata?.creationTime&&<div><dt>Дата регистрации</dt><dd>{new Date(currentUser.metadata.creationTime).toLocaleDateString('ru-RU')}</dd></div>}
              </dl>}

              </section>
              <section className="terra-settings-group"><h3>Личные данные</h3>
              <SettingsDisclosure title="Логин / email" description={currentEmail||'Email не указан'} icon={<AtSign size={19}/>} busy={isUpdatingLogin||isSyncingEmail} onClose={()=>{setAccountLogin(accountLoginFromEmail(currentEmail));setCurrentPasswordForLogin('');setRequiresLoginPassword(false);}}>
              <div className="space-y-2">
                <label htmlFor="settings-account-login" className="block text-sm font-semibold text-[var(--terra-ink)]">
                  Логин для входа
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-gray-400">
                      <AtSign size={18} />
                    </span>
                    <input
                      id="settings-account-login" autoComplete="username" type="text" autoCapitalize="none" spellCheck={false} disabled={!accountAvailable||isUpdatingLogin}
                      value={accountLogin}
                      onChange={e => setAccountLogin(e.target.value)}
                      placeholder="Email или логин"
                      className="min-h-[44px] w-full rounded-xl bg-[var(--terra-surface)] border border-[var(--terra-control-border)] text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-60 pl-10 pr-4"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleUpdateAccountLogin}
                    disabled={!accountAvailable||isUpdatingLogin||isUpdatingPassword||isSyncingEmail||!normalizeAccountLogin(accountLogin)||normalizeAccountLogin(accountLogin)===currentEmail||(requiresLoginPassword&&!currentPasswordForLogin)}
                    className={TOOLBAR_ACTION+" "+TOOLBAR_ACTION_PRIMARY}
                  >
                    {isUpdatingLogin ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    <span>Сохранить логин</span>
                  </button>
                </div>
                <p className="text-sm text-[var(--terra-muted)]">Логин используется для входа. Имя участника и его финансовые записи при смене логина сохраняются.</p>

                {accountLogin.trim()&&!normalizeAccountLogin(accountLogin)&&<p role="status" className="text-sm text-[var(--terra-danger-text)]">Введите корректный email или логин без пробелов.</p>}
                {!accountAvailable&&<p role="status" className="text-sm text-[var(--terra-muted)]">Для изменений аккаунта требуется подключение и вход.</p>}
                {ownMember&&currentEmail&&(emailSyncError||Boolean(ownMember.email&&ownMember.email!==currentEmail))&&<div role="status" className="space-y-2 border-t border-[var(--terra-border)] pt-3">
                  <p className="text-sm text-[var(--terra-offline-text)]">{personalOnly?'Email профиля отличается от адреса входа.':'Email семейного профиля отличается от адреса входа.'}</p>
                  <button type="button" disabled={!accountAvailable||isUpdatingLogin||isUpdatingPassword||isSyncingEmail} onClick={()=>void retryProfileEmail()} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>{isSyncingEmail?'Синхронизация…':'Синхронизировать email профиля'}</button>
                </div>}

                {requiresLoginPassword && (
                  <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 rounded-xl space-y-1.5 mt-2 animate-in fade-in slide-in-from-top-1">
                    <label htmlFor="settings-login-password" className="text-sm font-medium text-[var(--terra-offline-text)]">
                      Текущий пароль для подтверждения смены логина
                    </label>
                    <input
                      id="settings-login-password" autoComplete="current-password" type="password"
                      value={currentPasswordForLogin}
                      onChange={e => setCurrentPasswordForLogin(e.target.value)}
                      placeholder="Текущий пароль"
                      className="w-full px-3.5 py-3 rounded-xl bg-[var(--terra-surface)] text-sm border border-amber-300 dark:border-amber-700/50 outline-none focus:ring-2 focus:ring-[#2D5A43]"
                    />
                  </div>
                )}
              </div></SettingsDisclosure>
              {ownMember&&<button type="button" className="terra-v62-row terra-v62-action-row" onClick={()=>selectSection('family')}><span className="min-w-0 flex-1"><strong>Имя участника</strong><span className="terra-v62-description">{ownMember.name}</span></span><ChevronRight size={17}/></button>}
            </section>
            <section className="terra-settings-group"><h3>Безопасность</h3>
              <SettingsDisclosure title="Изменить пароль" description="Текущий пароль и новый пароль" icon={<Key size={18}/>} busy={isUpdatingPassword} onClose={()=>{setNewPassword('');setConfirmPassword('');setCurrentPasswordForPass('');setRequiresPassConfirm(false);setShowCurrentPass(false);setShowNewPass(false);setShowConfirmPass(false);}}>
              {requiresPassConfirm&&<p role="status" className="text-sm text-[var(--terra-offline-text)]">Введите текущий пароль для подтверждения.</p>}

              {/* 3 Fields Grid */}
              <div className="terra-settings-password-grid grid gap-3">
                <div>
                  <label htmlFor="settings-password-current" className="block text-sm font-medium mb-1">
                    Текущий пароль
                  </label>
                  <div className="relative">
                    <input
                      id="settings-password-current" disabled={!accountAvailable||isUpdatingPassword} autoComplete="current-password" type={showCurrentPass ? 'text' : 'password'}
                      value={currentPasswordForPass}
                      onChange={e => setCurrentPasswordForPass(e.target.value)}
                      placeholder="Текущий пароль"
                      className="min-h-[44px] w-full rounded-xl bg-[var(--terra-surface)] border border-[var(--terra-control-border)] text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-60 pl-3 pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPass(!showCurrentPass)} aria-label={showCurrentPass?'Скрыть текущий пароль':'Показать текущий пароль'}
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A7C59] cursor-pointer"
                    >
                      {showCurrentPass ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="settings-password-new" className="block text-sm font-medium mb-1">
                    Новый пароль
                  </label>
                  <div className="relative">
                    <input
                      id="settings-password-new" disabled={!accountAvailable||isUpdatingPassword} autoComplete="new-password" type={showNewPass ? 'text' : 'password'}
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="Минимум 6 символов"
                      className="min-h-[44px] w-full rounded-xl bg-[var(--terra-surface)] border border-[var(--terra-control-border)] text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-60 pl-3 pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass(!showNewPass)} aria-label={showNewPass?'Скрыть новый пароль':'Показать новый пароль'}
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] rounded-lg cursor-pointer"
                    >
                      {showNewPass ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="settings-password-confirm" className="block text-sm font-medium mb-1">
                    Повторите новый пароль
                  </label>
                  <div className="relative">
                    <input
                      id="settings-password-confirm" disabled={!accountAvailable||isUpdatingPassword} autoComplete="new-password" type={showConfirmPass ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      placeholder="Повторите ввод"
                      className="min-h-[44px] w-full rounded-xl bg-[var(--terra-surface)] border border-[var(--terra-control-border)] text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-60 pl-3 pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPass(!showConfirmPass)} aria-label={showConfirmPass?'Скрыть подтверждение пароля':'Показать подтверждение пароля'}
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] rounded-lg cursor-pointer"
                    >
                      {showConfirmPass ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              {confirmPassword&&newPassword!==confirmPassword&&<p role="status" className="text-sm text-[var(--terra-danger-text)]">Пароли не совпадают.</p>}
              {/* Requirements Bar & Action */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <p className="text-sm text-[var(--terra-muted)]">Минимум 6 символов. Используйте уникальный пароль.</p>

                <button
                  type="button"
                  onClick={handleUpdatePassword}
                  disabled={!accountAvailable||isUpdatingLogin||isUpdatingPassword||isSyncingEmail||newPassword.length<6||newPassword!==confirmPassword||(requiresPassConfirm&&!currentPasswordForPass)}
                  className={TOOLBAR_ACTION+" "+TOOLBAR_ACTION_PRIMARY}
                >
                  {isUpdatingPassword ? <Loader2 size={16} className="animate-spin" /> : <Key size={16} />}
                  <span>Обновить пароль</span>
                </button>
              </div>

              </SettingsDisclosure>
              {currentUser?.email && !currentUser.email.endsWith('@family.local') && (
                <SettingsDisclosure title="Сбросить пароль" description="Восстановление по email" icon={<Mail size={18}/>} busy={isSendingResetEmail}>
                  <p className="text-sm">Отправить ссылку для восстановления на {currentEmail}?</p>
                  <button
                    type="button"
                    onClick={handleSendResetEmail}
                    disabled={!accountAvailable||isSendingResetEmail}
                    className="min-h-[44px] text-sm text-[var(--terra-primary-text)] flex items-center gap-1.5 transition-colors cursor-pointer text-left break-words"
                  >
                    <Mail size={14} />
                    <span>Сбросить пароль по электронной почте</span>
                  </button>
                </SettingsDisclosure>
              )}
            </section>

            {/* No security control is exposed until a real server-side MFA enrollment flow exists. */}
            <section className="terra-settings-group">
              <div className="flex items-start gap-3">
                <ShieldCheck size={20} className="mt-0.5 shrink-0 text-[#4A7C59]" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <h3 className="font-headline text-base font-bold text-gray-900 dark:text-white">
                    Дополнительная защита входа
                  </h3>
                  <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                    Двухфакторная аутентификация в Budget пока не настроена.
                    Подтверждение через Telegram для входа не подключено.
                    Используйте надёжный пароль и не передавайте данные входа.
                  </p>
                </div>
              </div>
            </section>

            <section className="terra-settings-group"><h3>Сессия</h3><button type="button" className="terra-v62-row terra-v62-action-row terra-v62-danger" onClick={()=>setShowLogoutConfirm(true)}><LogOut size={18}/><span className="min-w-0 flex-1"><strong>Выйти из профиля</strong><span className="terra-v62-description">Данные бюджета сохраняются</span></span><ChevronRight size={17}/></button></section>
          </div>
        );

      case 'family':
        return (
          <div className="terra-settings-stack">
            {/* Members Settings */}
            <MembersSettingsSection 
              members={members}
              onUpdateMembers={onUpdateMembers}
              currentFamilyId={currentFamilyId}
              transactions={transactions}
              householdPersonal={householdPersonal}
              isHouseholdOwner={isHouseholdOwner}
            />

            {/* Family Space ID & Sync */}
            <section className="terra-settings-group"><h3>Семейное пространство</h3>
            <SettingsDisclosure title="ID пространства" description="Показать и скопировать ID" icon={<Cloud size={18}/>}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 text-[#2D5A43] dark:text-emerald-400 flex items-center justify-center">
                    <Cloud size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 dark:text-white">ID семейного пространства</h3>
                    <p className="text-xs text-[var(--terra-muted)]">Текущее семейное пространство</p>
                  </div>
                </div>

                {currentFamilyId && (
                  <button 
                    type="button"
                    onClick={async () => {
                      try { await navigator.clipboard.writeText(currentFamilyId); toast.success('ID пространства скопирован'); }
                      catch { toast.error('Не удалось скопировать ID'); }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--terra-surface)] border border-gray-200 dark:border-white/10 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:border-[#2D5A43] transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={14} />
                    <span>Скопировать ID</span>
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <p className="text-sm font-mono break-all" data-testid="settings-family-id">{currentFamilyId||'Не подключено'}</p>
                </div></SettingsDisclosure>
                <SettingsDisclosure title="Подключиться к другой семье" description="Нужно приглашение на подтверждённый email" busy={isJoining} icon={<Users size={18}/>}>
                <div className="space-y-2"><label htmlFor="settings-join-family" className="block text-sm font-semibold">Подключиться к другому пространству</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input id="settings-join-family" 
                    type="text" 
                    value={newFamilyId}
                    onChange={e => setNewFamilyId(e.target.value)}
                    placeholder="Введите ID семейного пространства..."
                    className="flex-1 px-4 py-3 rounded-xl bg-[var(--terra-surface)] border border-gray-200 dark:border-white/10 text-sm font-mono text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-[#2D5A43] dark:focus:ring-emerald-500"
                  />
                  <button 
                    type="button"
                    onClick={handleUpdateFamilyId}
                    disabled={isJoining || !newFamilyId.trim() || newFamilyId.trim() === currentFamilyId}
                    className="px-5 py-3 rounded-xl bg-[#2D5A43] hover:bg-[#204332] text-white font-semibold text-sm transition-colors disabled:opacity-40 flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-sm active:scale-[0.98]"
                  >
                    {isJoining ? <Loader2 size={16} className="animate-spin" /> : <Cloud size={16} />}
                    <span>Подключиться</span>
                  </button>
                </div>

                <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                  Для подключения нужно приглашение на подтверждённый email вашего аккаунта. ID сам по себе не даёт доступ. Записи прежней семьи не переносятся и не удаляются.
                </p>
                {currentUser?.email&&!currentUser.emailVerified&&<button type="button" className="min-h-[44px] rounded-xl border border-gray-200 dark:border-white/10 px-3 text-sm" onClick={async()=>{try{await sendEmailVerification(currentUser);toast.success('Письмо отправлено. После подтверждения войдите повторно.');}catch{toast.error('Не удалось отправить письмо подтверждения');}}}>Отправить письмо подтверждения email</button>}
                </div>
            </SettingsDisclosure></section>
            {/* Advanced access controls remain opt-in. */}
            <section className="terra-settings-group"><h3>Финансовый доступ</h3>
              <SettingsDisclosure title="Разграничение финансового доступа" description={currentHouseholdPolicy?.policy==='personal'?'Личный бюджет':currentHouseholdPolicy?.policy==='family'?'Совместный бюджет':'Режим не подтверждён'} icon={<Shield size={18}/>} busy={policyBusy||readinessBusy||Boolean(ownershipBusy)}>
              <div className="pt-3 space-y-3">
              <p className="text-sm text-gray-500 dark:text-gray-400">Для простого скрытия совместного бюджета используйте «Внешний вид». Проверка и перенос нужны только для реального запрета доступа к чужим данным.</p>
              {householdPolicyError ? <p role="status" className="text-sm text-gray-500">Не удалось получить настройки семьи.</p> :
                !currentHouseholdPolicy ? <p role="status" className="text-sm text-gray-500">Режим семьи пока не подтверждён.</p> :
                <p className="text-sm">Сохранённый режим: <strong>{currentHouseholdPolicy.policy==='personal'?'Личный бюджет':'Совместный бюджет'}</strong></p>}
              {isHouseholdOwner && <div className="space-y-2">
                <p className="text-sm text-gray-500 dark:text-gray-400">При личном бюджете каждому участнику доступны только его финансовые записи. Покупки, планы и календарь остаются общими.</p>
                <div className="space-y-3 border-t border-gray-200 dark:border-white/10 pt-3">
                  <button type="button" disabled={readinessBusy||policyBusy||Boolean(ownershipBusy)} onClick={()=>void checkReadiness()} className="w-full sm:w-auto min-h-[44px] rounded-xl border border-gray-200 dark:border-white/10 px-4 text-sm font-semibold disabled:opacity-50">{readinessBusy?'Проверка…':'Проверить переход в '+(currentHouseholdPolicy?.policy==='personal'?'совместный':'личный')+' режим'}</button>
                  <div role="status" aria-live="polite" className="space-y-2 text-sm">
                    {readinessError && <p className="text-red-600 dark:text-red-400 break-words">{readinessError}</p>}
                    {readiness?.familyId===currentFamilyId && (readiness.issues.length ? <ul className="list-disc pl-5 space-y-1">{readiness.issues.map((issue,index)=><li key={index}>{issue}</li>)}</ul> : <p>{readiness.enabled?'Данные готовы к переходу.':'Данные проверены. Серверная активация пока выключена.'}</p>)}
                    {readiness?.familyId===currentFamilyId&&readiness.linkIssues?.map(issue=><div key={issue.id+issue.field} className="rounded-xl border border-gray-200 dark:border-white/10 p-3 space-y-2">
                      <p className="font-medium break-words">{issue.title} · {settings.privacyMode?'•••':typeof issue.amount==='number'?issue.amount.toLocaleString('ru-RU')+' ₽':''}</p>
                      <p className="text-xs break-words">Связь: {issue.targetTitle}. Операция: {members.find(m=>m.id===issue.owner)?.name??'Неизвестный участник'}. Обязательство: {members.find(m=>m.id===issue.targetOwner)?.name??'Неизвестный участник'}.</p>
                      <button type="button" disabled={!!ownershipBusy||policyBusy||readinessBusy} className="min-h-[44px] rounded-lg border border-gray-200 dark:border-white/10 px-3 disabled:opacity-50" onClick={async()=>{
                        if(!currentFamilyId||!currentUser?.uid||!window.confirm('Перенести операцию владельцу обязательства? Сумма, дата и связь останутся прежними. Подтверждайте только если это фактический владелец.'))return;
                        setOwnershipBusy(issue.id);
                        try{await alignLinkedTransactionOwner(currentFamilyId,currentUser.uid,issue);setReadiness(null);toast.success('Владелец изменён. Повторите проверку.');}
                        catch(error){setReadinessError(error instanceof Error?error.message:'Не удалось изменить владельца');}
                        finally{setOwnershipBusy(null);}
                      }}>Назначить владельца обязательства</button>
                    </div>)}
                    {readiness?.familyId===currentFamilyId&&readiness.savingsLinkIssues?.map(issue=>{
                      const key='savings:'+issue.id,selected=ownershipChoices[key]||'';
                      return <div key={key} className="rounded-xl border border-gray-200 dark:border-white/10 p-3 space-y-2">
                        <p className="font-medium break-words">{issue.title}{typeof issue.amount==='number'?' · '+(settings.privacyMode?'•••':issue.amount.toLocaleString('ru-RU'))+' ₽':''}</p>
                        <p className="text-xs break-words text-gray-600 dark:text-gray-300">{issue.date?(Number.isNaN(new Date(issue.date).getTime())?issue.date:new Date(issue.date).toLocaleDateString('ru-RU'))+' · ':''}Владелец: {members.find(m=>m.id===issue.owner)?.name??'Неизвестный участник'}. {issue.reason==='missing'?'Цель не указана.':issue.reason==='deleted'?'Прежняя цель не найдена.':'Цель: '+issue.targetTitle+'; владелец цели: '+(members.find(m=>m.id===issue.targetOwner)?.name??'Неизвестный участник')+'.'}</p>
                        {issue.reason==='owner'&&issue.owner&&issue.targetOwner&&issue.targetId?<button type="button" disabled={!!ownershipBusy||policyBusy||readinessBusy} className="min-h-[44px] rounded-lg border border-gray-200 dark:border-white/10 px-3 disabled:opacity-50" onClick={async()=>{
                          if(!currentFamilyId||!currentUser?.uid||!issue.owner||!issue.targetOwner||!issue.targetId||!window.confirm('Назначить операции владельца накопительной цели? Подтвердите только если это фактический владелец. Сумма, дата и баланс цели не изменятся.'))return;
                          setOwnershipBusy(key);
                          try{await alignLinkedTransactionOwner(currentFamilyId,currentUser.uid,{id:issue.id,field:'linkedGoalId',targetId:issue.targetId,owner:issue.owner,targetOwner:issue.targetOwner,title:issue.title,targetTitle:issue.targetTitle??issue.targetId});setReadiness(null);toast.success('Владелец изменён. Повторите проверку.');}
                          catch(error){setReadinessError(error instanceof Error?error.message:'Не удалось изменить владельца');}finally{setOwnershipBusy(null);}
                        }}>Назначить владельца цели</button>:issue.reason!=='owner'&&issue.availableGoals.length>0?<div className="space-y-2">
                          <p className="text-xs text-gray-600 dark:text-gray-300">Восстановите связь только если перевод уже учтён в балансе выбранной цели. Деньги повторно не начисляются.</p>
                          <select aria-label={'Накопительная цель: '+issue.title} disabled={!!ownershipBusy||policyBusy||readinessBusy} value={selected} onChange={event=>setOwnershipChoices(prev=>({...prev,[key]:event.target.value}))} className="w-full min-w-0 min-h-[44px] rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#242528] px-2 text-sm">
                            <option value="">Выберите фактическую цель</option>
                            {issue.availableGoals.map(goal=><option key={goal.id} value={goal.id}>{goal.title}</option>)}
                          </select>
                          <button type="button" disabled={!!ownershipBusy||policyBusy||readinessBusy||!issue.availableGoals.some(g=>g.id===selected)} className="min-h-[44px] rounded-lg border border-gray-200 dark:border-white/10 px-3 disabled:opacity-50" onClick={async()=>{
                            if(!currentFamilyId||!currentUser?.uid||!window.confirm('Подтверждаете, что эта операция уже учтена в балансе выбранной цели? Будет изменена только ссылка, без изменения сумм.'))return;
                            setOwnershipBusy(key);
                            try{await restoreMissingSavingsLink(currentFamilyId,currentUser.uid,issue,selected);setOwnershipChoices(prev=>({...prev,[key]:''}));setReadiness(prev=>prev?.familyId===currentFamilyId?{...prev,issues:['После исправления всех записей повторите проверку.'],savingsLinkIssues:prev.savingsLinkIssues?.filter(row=>row.id!==issue.id)}:prev);toast.success('Связь восстановлена');}
                            catch(error){setReadinessError(error instanceof Error?error.message:'Не удалось восстановить связь');}finally{setOwnershipBusy(null);}
                          }}>Восстановить связь</button>
                        </div>:<p className="text-xs text-gray-600 dark:text-gray-300">Нет цели этого владельца. Если это банковский перевод вне целей Terra, подтвердите его ниже.</p>}
                        {issue.reason==='missing'&&issue.owner&&members.some(m=>m.id===issue.owner&&m.userId)&&<button type="button" disabled={!!ownershipBusy||policyBusy||readinessBusy} className="w-full sm:w-auto min-h-[44px] rounded-lg border border-gray-200 dark:border-white/10 px-3 text-left disabled:opacity-50" onClick={async()=>{
                          if(!currentFamilyId||!currentUser?.uid||!window.confirm('Это банковский перевод, не относящийся к накопительной цели Terra? Сумма, дата, категория и владелец сохранятся. Балансы целей не изменятся.'))return;
                          setOwnershipBusy(key);
                          try{await confirmExternalSavingsTransfer(currentFamilyId,currentUser.uid,issue);setReadiness(prev=>prev?.familyId===currentFamilyId?{...prev,issues:['После исправления всех записей повторите проверку.'],savingsLinkIssues:prev.savingsLinkIssues?.filter(row=>row.id!==issue.id)}:prev);toast.success('Перевод подтверждён');}
                          catch(error){setReadinessError(error instanceof Error?error.message:'Не удалось подтвердить перевод');}finally{setOwnershipBusy(null);}
                        }}>Подтвердить перевод без цели</button>}
                      </div>;
                    })}
                    {readiness?.familyId===currentFamilyId&&readiness.warnings?.map((warning,index)=><p key={index} className="text-xs text-gray-600 dark:text-gray-300 break-words">{warning}</p>)}
                  </div>
                  <button type="button" disabled={policyBusy||readinessBusy||!readiness?.enabled||!!readiness.issues.length||readiness.familyId!==currentFamilyId||readiness.target===currentHouseholdPolicy?.policy} onClick={()=>void changePolicy()} className="w-full sm:w-auto min-h-[44px] rounded-xl bg-[#2D5A43] text-white px-4 text-sm font-semibold disabled:opacity-50">{policyBusy?'Перенос данных…':currentHouseholdPolicy?.policy==='personal'?'Вернуть совместный бюджет':'Включить личные бюджеты'}</button>
                  <p className="text-xs text-gray-500 dark:text-gray-400">При личном режиме входящие команды Telegram временно отключены: у очереди нет подтверждённого владельца. Проверка не меняет данные. Перед сохранением сервер повторно проверяет владельцев и историю платежей.</p>
                </div>
              </div>}
              </div>
            </SettingsDisclosure></section>
            {isHouseholdOwner && currentHouseholdPolicy?.policy==='family' && <section className="terra-settings-group">
              <h3 className="text-base font-semibold">Записи без владельца</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">Нажмите проверку перехода выше, чтобы получить список. Назначайте только фактического владельца; суммы и история платежей не меняются.</p>
              {legacyRecords.length===0?<p className="text-sm text-gray-500">Нет записей в текущем списке. Повторите проверку.</p>:legacyRecords.map(record=>{
                const key=record.kind+':'+record.id;
                return <div key={key} className="rounded-xl border border-gray-200 dark:border-white/10 p-3 space-y-2">
                  <p className="text-sm font-semibold break-words">{record.title}</p>
                  <p className="text-xs text-gray-500">{({goals:'Накопительная цель',debts:'Долг',transactions:'Операция',subscriptions:'Подписка',mandatoryExpenses:'Обязательный платёж'})[record.kind]}{record.date?' · '+(Number.isNaN(new Date(record.date).getTime())?record.date:new Date(record.date).toLocaleDateString('ru-RU')):''}{typeof record.amount==='number'?' · '+(settings.privacyMode?'•••':record.amount.toLocaleString('ru-RU'))+' ₽':''}</p>
                  <div className="flex flex-wrap gap-2">
                    <select aria-label={'Владелец: '+record.title} disabled={Boolean(ownershipBusy)} value={ownershipChoices[key]||''} onChange={e=>setOwnershipChoices(prev=>({...prev,[key]:e.target.value}))} className="flex-1 min-w-[120px] min-h-[44px] rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#242528] text-gray-900 dark:text-gray-100 px-2 text-sm">
                      <option value="">Выберите участника</option>
                      {members.filter(m=>m.userId).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <button type="button" disabled={Boolean(ownershipBusy)||!ownershipChoices[key]} onClick={()=>void assignOwner(record)} className="min-h-[44px] px-3 rounded-lg bg-[#2D5A43] text-white text-sm disabled:opacity-50">{ownershipBusy===key?'Сохранение…':'Назначить'}</button>
                  </div>
                </div>;
              })}
            </section>}
          </div>
        );

      case 'accounts':
      case 'budget': {
        const isAccounts=activeSection==='accounts';
        const savingsScopes:('personal'|'shared')[]=householdPersonal||hideSharedBudget?['personal']:['shared','personal'];
        const sharedAllowed=!householdPersonal&&!hideSharedBudget;
        const scope=sharedAllowed?financeTab:'personal';
        const savingsDisabled=!accountAvailable||!ownMember||!settingsReady||financialDataStatus!=='ready';
        const financeDisabled=!isOfflineMode&&savingsDisabled;
        const privacy=Boolean(settings.privacyMode);
        const personalFields = <div key="personal" data-finance-scope="personal" className="terra-settings-stack">
          {isAccounts?<SettingsValue label="Личный начальный остаток" description="Отправная точка личного учёта." value={settings.personalInitialBalance} date={settings.personalInitialBalanceDate} dateLabel="Дата личного начального остатка" onSaveDate privacy={privacy} disabled={financeDisabled} onSave={(n,d)=>saveSettingsPatch({personalInitialBalance:n,personalInitialBalanceDate:d})}/>:<>
            <section className="terra-settings-group"><h3>Лимиты</h3><SettingsValue label="Месячный лимит" value={settings.personalMonthlyBudget} min={0} privacy={privacy} disabled={financeDisabled} onSave={n=>saveSettingsPatch({personalMonthlyBudget:n})}/></section>
            <section className="terra-settings-group"><h3>Резерв и отчисления</h3>
             <SettingsValue label="Процент накоплений" suffix="%" min={0} max={100} value={settings.personalSavingsRate} disabled={financeDisabled} onSave={n=>saveSettingsPatch({personalSavingsRate:n})}/>
             <SettingsValue label="Резерв" min={0} value={settings.personalManualReservedAmount} privacy={privacy} disabled={financeDisabled} onSave={n=>saveSettingsPatch({personalManualReservedAmount:n})}/>
            </section>
          </>}
        </div>;
        const commonFields = <div key="common-settings" data-finance-scope="common" className="terra-settings-stack">
          <BudgetSettingsSection key={scope+':'+activeSection} settings={settings} onUpdateSetting={handleChange} onSavePatch={saveSettingsPatch}
           savingsRate={savingsRate} setSavingsRate={setSavingsRate} mode={isAccounts?'accounts':'rules'} disabled={financeDisabled}/>
        </div>;
        return <div className="terra-settings-stack terra-budget-settings">
          <p className="terra-v62-lead">{isAccounts?'Начальные остатки основного и накопительных счетов.':'Лимиты и правила расчёта доступных средств. Остатки счетов настраиваются отдельно.'}</p>
          {!isAccounts&&sharedAllowed&&<SettingsTabs<'shared'|'personal'> label="Область финансовых настроек" value={scope} items={[{id:'shared',label:'Общие'},{id:'personal',label:'Личные'}]} onChange={setFinanceTab}/>}
          {isAccounts?<section className="terra-settings-group"><h3>Основной баланс</h3>{sharedAllowed&&commonFields}{personalFields}</section>:scope==='shared'?commonFields:personalFields}
          {!isAccounts&&scope==='personal'&&householdPersonal&&<BudgetSettingsSection key="personal-rules" settings={settings} onUpdateSetting={handleChange} onSavePatch={saveSettingsPatch}
           savingsRate={savingsRate} setSavingsRate={setSavingsRate} mode="rules" omitRate disabled={financeDisabled}/>}
          {isAccounts&&<section aria-label="Накопительные счета" className="terra-settings-group terra-finance-group">
            <div className="min-w-0"><h3 className="text-base font-semibold">Накопительные счета</h3><p className="text-sm text-[var(--terra-muted)]">Деньги на отдельных счетах, без привязки к целям.</p></div>
            <div className="terra-savings-list">
              {savingsScopes.map(savingsScope=><SavingsAccountSettings key={accountScope+':'+savingsScope} scope={savingsScope}
                opening={savingsScope==='personal'?settings.personalSavingsAccountOpening:settings.savingsAccountOpening}
                privacy={privacy} disabled={savingsDisabled}
                onSave={(expected,next)=>saveSavingsAccountOpening(currentFamilyId||'',currentUser?.uid||'',savingsScope,expected,next)}/>)}
            </div>
            {settings.privacyMode?<p role="status" className="text-sm text-[var(--terra-muted)]">Для редактирования отключите скрытие сумм.</p>:savingsDisabled?<p role="status" className="text-sm text-[var(--terra-muted)]">Для настройки нужны подключение и загруженный бюджет.</p>:null}
          </section>}
        </div>;
      }
      case 'goals':
        return <div className="terra-settings-stack">
          <section aria-label="Накопительные цели" className="terra-settings-group">
            <p className="text-sm text-[var(--terra-muted)]">Накопления на конкретные цели. Они не заменяют накопительный счёт.</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">{personalOnly?'Мои цели':'Мои и общие цели'}</h3>
              <button type="button" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY} disabled={!onEditGoal||!accountAvailable||!ownMember||financialDataStatus!=='ready'} onClick={()=>onEditGoal?.(null)}>Добавить цель</button>
            </div>
            {financialDataStatus!=='ready'?<p role="status" className="text-sm text-[var(--terra-muted)]">Дождитесь синхронизации бюджета.</p>:displayGoals.length===0?<p className="text-sm text-[var(--terra-muted)]">Нет накопительных целей.</p>:<div className="divide-y divide-[var(--terra-border)]">
              {displayGoals.map(goal=><article key={goal.id} className="terra-v62-goal">
                <div className="flex items-center justify-between gap-3">
                <span aria-hidden="true" className="terra-settings-glyph shrink-0" style={{'--settings-glyph-color':goal.color||'#4A7C59'} as React.CSSProperties}>{getIconById(goal.icon,20)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold break-words [overflow-wrap:anywhere]">{goal.title}</p>
                  {!personalOnly&&<p className="text-xs text-[var(--terra-muted)] break-words">{goal.memberId?(members.find(m=>m.id===goal.memberId)?.name||'Участник'):'Общая цель без назначенного владельца'}</p>}
                </div>
                {!settings.privacyMode&&<button type="button" aria-label={'Редактировать цель: '+goal.title} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE} disabled={!onEditGoal||!accountAvailable||!ownMember||financialDataStatus!=='ready'} onClick={()=>onEditGoal?.(goal)}>Изменить</button>}
                </div>
                <div className="terra-v62-goal-money"><span className="tabular-nums break-words [overflow-wrap:anywhere]"><strong>{settings.privacyMode?'•••':goal.currentAmount.toLocaleString('ru-RU',{maximumFractionDigits:2})+' '+settings.currency}</strong> / {settings.privacyMode?'•••':goal.targetAmount.toLocaleString('ru-RU',{maximumFractionDigits:2})+' '+settings.currency}</span>
                {!settings.privacyMode&&goal.targetAmount>0&&<small>{Math.round(goal.currentAmount/goal.targetAmount*100)}%</small>}</div>
                {!settings.privacyMode&&Number.isFinite(goal.targetAmount)&&goal.targetAmount>0&&Number.isFinite(goal.currentAmount)&&<div className="terra-settings-goal-progress" role="progressbar" aria-label={'Прогресс: '+goal.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0,Math.min(100,goal.currentAmount/goal.targetAmount*100))}><span style={{width:Math.max(0,Math.min(100,goal.currentAmount/goal.targetAmount*100))+'%'}}/></div>}
              </article>)}
            </div>}
          </section>
        </div>;

      case 'data':
        return <BudgetSettingsSection settings={settings} onUpdateSetting={handleChange} onSavePatch={saveSettingsPatch}
          savingsRate={savingsRate} setSavingsRate={setSavingsRate} mode="history"
          transactions={personalOnly?displayTransactions:transactions} onOpenDuplicates={personalDisplayOnly?undefined:onOpenDuplicates}
          onDeleteTransactionsByPeriod={personalDisplayOnly?undefined:onDeleteTransactionsByPeriod} hideUnscopedHistoryActions={personalDisplayOnly}/>;

      case 'categories':
        return (
          <div className="min-w-0">
            <CategoriesSettings 
              categories={categories}
              onUpdateCategories={onUpdateCategories}
              onDeleteCategory={onDeleteCategory}
              learnedRules={learnedRules}
              onUpdateRules={onUpdateRules}
              localRuleIds={localRuleIds} onDeleteRule={deleteLearnedRule} canDeleteCategory={financialDataStatus==='ready'&&accountAvailable}
              settings={settings}
              transactions={transactions}
              onUpdateTransactions={onUpdateTransactions}
            />
          </div>
        );

      case 'diagnostics':
        return (
          <div className="terra-settings-stack w-full min-w-0">
            <p className="terra-v62-lead">Подключение, сохранение настроек и установка приложения.</p>
            <section className="terra-settings-group">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Подключение и данные</h3><button type="button" disabled={isOfflineMode||!currentFamilyId||!networkOnline} onClick={()=>setSyncAttempt(n=>n+1)} className="min-h-[44px] px-3 rounded-xl border border-[var(--terra-border)] text-sm font-medium flex items-center gap-2"><RefreshCcw size={16}/> Проверить снова</button></div>
              <dl data-testid="settings-sync-status" aria-live="polite" className="terra-settings-readout divide-y divide-[var(--terra-border)] text-sm">
                {[
                  ['Режим приложения',isOfflineMode?'Демонстрационный':currentFamilyId?(personalOnly?'Личный бюджет':'Семейный аккаунт'):(personalOnly?'Личный бюджет':'Без семейного аккаунта')],
                  ['Сеть устройства',networkOnline?'Доступна по данным браузера':'Нет подключения'],
                  [personalOnly?'Документ настроек':'Документ семьи',isOfflineMode?'Не проверяется':confirmedSync?.error??(!confirmedSync?'Ожидание ответа':confirmedSync.pending?'Ожидается подтверждение записи':confirmedSync.fromCache?'Локальный кэш':'Получен с сервера')],
                  ['Последний ответ сервера',confirmedSync?.confirmedAt?new Date(confirmedSync.confirmedAt).toLocaleString('ru-RU'):'Не подтверждён в этой сессии'],
                  ['Сохранение настроек',settingsWriteFailed?'Последняя попытка завершилась ошибкой':'Нет зарегистрированной ошибки в этом окне']
                ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
              <p className="text-xs text-gray-500 dark:text-gray-400">{personalOnly?'Проверяется подключение к хранилищу настроек, а не доставка каждой финансовой операции.':'Проверяется документ семейного пространства, а не доставка каждой финансовой операции.'} Ключи, токены и суммы не выводятся.</p>
            </section>
            <section className="terra-settings-group">
              <h3>Приложение</h3>
              <h4 className="text-sm font-semibold">Установка приложения</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">{standalone?'Приложение открыто в отдельном окне.':'Добавьте Terra на главный экран или установите через меню браузера.'}</p>
              {!standalone&&<button type="button" disabled={installBusy} onClick={()=>void handleInstall()} className="min-h-[44px] w-full sm:w-auto rounded-xl bg-[#2D5A43] text-white px-4 text-sm font-semibold disabled:opacity-50">{installBusy?'Ожидание браузера…':installPrompt?'Установить приложение':'Как установить'}</button>}
              <p role="status" className="text-sm">{installStatus}</p>
            </section>
          </div>
        );

      case 'integrations':
        return (
          <div className="terra-settings-stack">
            <p className="terra-v62-lead">Подключения к внешним сервисам. Заполненные настройки не означают, что связь проверена.</p>
            {!personalDisplayOnly&&<section className="terra-settings-group"><h3>Уведомления</h3>
            <SettingsDisclosure title="Telegram" description={settings.telegramBotToken?.trim()&&settings.telegramChatId?.trim()?'Токен и ID чата заданы · не проверены':settings.telegramBotToken?.trim()?'Токен задан · нужен ID чата':'Не настроен'} icon={<Send size={18}/>} busy={isTestingTelegram||isTestingDelivery}>
              <div className="flex items-center justify-between flex-wrap gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 shrink-0 rounded-xl bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Send size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-gray-900 dark:text-white">Telegram</h3>
                    <p className="text-xs text-[var(--terra-muted)]">Бот, семейный чат и уведомления</p>
                  </div>
                </div>


              </div>

              <p data-testid="telegram-config-status" role="status" className="text-sm text-[var(--terra-muted)]">{settings.telegramBotToken?.trim()&&settings.telegramChatId?.trim()?'Токен и ID чата заполнены':settings.telegramBotToken?.trim()?'Укажите ID чата':'Укажите токен бота'}</p>
              <div className="terra-settings-field-grid grid gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="telegram-bot-token" className="text-xs font-bold text-gray-700 dark:text-gray-300">Токен бота</label>
                  <input 
                    id="telegram-bot-token"
                    disabled={isTestingTelegram || isTestingDelivery}
                    type="password" 
                    autoComplete="off"
                    value={settings.telegramBotToken || ''} 
                    onChange={e => { setTelegramTestResult(null); setTelegramDeliveryResult(null); handleChange('telegramBotToken', cleanTelegramBotToken(e.target.value)); }} 
                    className="w-full px-3.5 py-3 rounded-xl bg-[var(--terra-surface)] font-mono text-xs text-gray-900 dark:text-white border border-gray-200 dark:border-white/10 outline-none focus:ring-2 focus:ring-[#2D5A43]" 
                    placeholder="Токен от BotFather" 
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="telegram-chat-id" className="text-xs font-bold text-gray-700 dark:text-gray-300">ID семейного чата</label>
                  <input 
                    id="telegram-chat-id"
                    disabled={isTestingTelegram || isTestingDelivery}
                    type="text" 
                    value={settings.telegramChatId || ''} 
                    onChange={e => { setTelegramDeliveryResult(null); handleChange('telegramChatId', cleanTelegramChatId(e.target.value)); }} 
                    className="w-full px-3.5 py-3 rounded-xl bg-[var(--terra-surface)] font-mono text-xs text-gray-900 dark:text-white border border-gray-200 dark:border-white/10 outline-none focus:ring-2 focus:ring-[#2D5A43]" 
                    placeholder="ID чата" 
                  />
                </div>
              </div>

              <p className="text-xs text-[var(--terra-muted)]">Проверка токена (getMe) подтверждает доступ к боту. getMe не проверяет доступ к семейному чату.</p>
              <div className="terra-settings-actions flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleTestTelegramConnection}
                  disabled={isTestingTelegram || isTestingDelivery || !settings.telegramBotToken?.trim()}
                  className="min-h-[44px] px-4 py-2.5 bg-[#2D5A43] hover:bg-[#204332] disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer shrink-0 shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A7C59]"
                >
                  {isTestingTelegram ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>Проверить токен</span>
                </button>
                <button type="button" onClick={handleTestTelegramDelivery}
                  disabled={isTestingTelegram || isTestingDelivery || !settings.telegramBotToken?.trim() || !settings.telegramChatId?.trim()}
                  className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-[#4A7C59] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A7C59]">
                  {isTestingDelivery ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Send size={16} className="mr-2" />}
                  Проверить доставку
                </button>
              </div>
              <p className="text-xs text-[var(--terra-muted)]">Проверка доставки отправит одно сообщение в указанный чат.</p>
              {telegramDeliveryResult && (
                <p role="status" aria-live="polite" className={`rounded-xl border p-3 text-sm ${telegramDeliveryResult.ok ? 'border-emerald-200 text-emerald-700 dark:text-emerald-300' : 'border-red-200 text-red-700 dark:text-red-300'}`}>{telegramDeliveryResult.message}</p>
              )}

              {telegramTestResult && (
                <div role="status" aria-live="polite" className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  telegramTestResult.ok 
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 text-emerald-800 dark:text-emerald-200' 
                    : 'bg-red-50 dark:bg-red-950/30 border-red-200 text-red-800 dark:text-red-200'
                }`}>
                  <span className="font-semibold">{telegramTestResult.message}</span>
                </div>
              )}

              </SettingsDisclosure>
              <SettingsDisclosure title="Входящие команды" description="Привязка Telegram выполняется отдельно" icon={<MessageSquare size={18}/>}>
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[var(--terra-ink)]">Входящие команды Telegram</h4>
                <p role="status" className="text-sm text-[var(--terra-muted)]">Привязка входящих команд выполняется отдельно. Исходящие уведомления и фоновые напоминания не отключаются.</p>
                {!isOfflineMode&&currentUser?.uid&&currentFamilyId?<TelegramInboundSettings key={JSON.stringify([currentUser.uid,currentFamilyId])} uid={currentUser.uid} familyId={currentFamilyId}/>:<p className="text-sm text-[var(--terra-muted)]">Войдите в семейное пространство для привязки Telegram.</p>}
              </div>
            </SettingsDisclosure></section>}
            <section className="terra-settings-group"><h3>Ассистент</h3>
            <SettingsDisclosure title="Cloudflare Workers AI" description="Лёгкая модель и проверка подключения" icon={<BrainCircuit size={18}/>}><CloudflareAiSettings key={currentUser?.uid||'offline'}/></SettingsDisclosure>
            <SettingsDisclosure title="Grok (xAI)" description="Личные ключи и проверка подключения" icon={<BrainCircuit size={18}/>}><GrokSettingsSection key={currentUser?.uid||'offline'}/></SettingsDisclosure>
            <SettingsDisclosure title="Google Gemini" description={apiKey.trim()?'Ключ задан · не проверен':'Ключ не задан'} icon={<Sparkles size={18}/>} busy={aiTestStatus==='loading'} onClose={()=>setShowGeminiKey(false)}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="w-10 h-10 shrink-0 rounded-xl bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                    <Sparkles size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-gray-900 dark:text-white">Google Gemini</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Ключ API для функций ассистента</p>
                  </div>
                </div>

                <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" className="min-h-[44px] text-xs font-bold text-[#2D5A43] dark:text-emerald-400 hover:underline inline-flex items-center gap-1 shrink-0">
                  Получить ключ <MoveUpRight size={12} />
                </a>
              </div>

              <div className="space-y-3">
                <div className="relative">
                  <Key size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input 
                    aria-label="Ключ Google Gemini API"
                    disabled={aiTestStatus === 'loading'}
                    autoComplete="off"
                    type={showGeminiKey ? "text" : "password"} 
                    value={settings.geminiApiKey || ''} 
                    onChange={e => { setAiTestStatus('idle'); handleChange('geminiApiKey', e.target.value.trim()); }}
                    className="w-full pl-10 pr-10 py-3 rounded-xl bg-[var(--terra-surface)] border border-gray-200 dark:border-white/10 font-mono text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2D5A43]" 
                    placeholder="Ключ API" 
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey(!showGeminiKey)}
                    aria-label={showGeminiKey ? 'Скрыть ключ Gemini' : 'Показать ключ Gemini'}
                    className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] rounded-lg cursor-pointer"
                  >
                    {showGeminiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" data-testid="gemini-config-status" className="text-sm text-[var(--terra-muted)]">{!apiKey.trim()?'Ключ не задан':aiTestStatus==='loading'?'Проверка…':aiTestStatus==='success'?'Проверка успешна':aiTestStatus==='error'?'Проверка не прошла':'Ключ задан, не проверен в этом окне'}</p>
                    <button
                      type="button"
                      onClick={handleTestKey}
                      disabled={aiTestStatus === 'loading'||!apiKey.trim()}
                      className="min-h-[44px] px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-white/5 dark:hover:bg-white/10 text-gray-700 dark:text-gray-200 rounded-xl text-xs font-bold flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A7C59] cursor-pointer"
                    >
                      {aiTestStatus === 'loading' ? (
                        <Loader2 size={13} className="animate-spin text-purple-500" />
                      ) : (
                        <BrainCircuit size={13} className="text-purple-500" />
                      )}
                      <span>
                        Проверить ключ ИИ
                      </span>
                    </button>
                  </div>
              </div>
            </SettingsDisclosure>
            <SettingsDisclosure title="Память ассистента" description={'Сохранённых фактов: '+aiKnowledge.length} icon={<BrainCircuit size={18}/>}>
            <AIKnowledgeTab
              aiKnowledge={aiKnowledge}
              newFact={newFact}
              onNewFactChange={setNewFact}
              onAddFact={handleAddFact}
              onDeleteFact={setFactIdToDelete}
            /></SettingsDisclosure></section>

            <ConfirmationModal
              isOpen={factIdToDelete !== null}
              onClose={() => setFactIdToDelete(null)}
              onConfirm={() => {
                if (factIdToDelete) {
                  handleDeleteFact(factIdToDelete);
                  setFactIdToDelete(null);
                }
              }}
              title="Стереть воспоминание?"
              message="Вы уверены, что хотите стереть этот факт из памяти ассистента Terra? ИИ больше не будет учитывать его при аналитике."
              confirmText="Стереть"
              cancelText="Отмена"
              isDestructive={true}
            />
          </div>
        );

      default:
        return null;
    }
  };

  const currentSection = SECTIONS.find(s => s.id === activeSection) || SECTIONS[0];

  return createPortal(
    <PresenceContext.Provider value={null}><div data-solis-portal="true" data-solis-overlay-present={present} className="warm-settings-overlay fixed inset-0 z-[1000] flex p-0 md:p-3 lg:p-4" style={viewport.height===null?undefined:{height:viewport.height,bottom:'auto'}}>
      <motion.div onClick={present?requestClose:undefined} className="warm-settings-backdrop absolute inset-0" initial={reduced?false:{opacity:0}} animate={backdropMotion}/>
      <motion.div {...surface} role={present?"dialog":undefined} aria-modal={present?"true":undefined} aria-hidden={!present||undefined} aria-label={present?"Настройки":undefined} data-terra-settings={present?"true":undefined} data-solis-overlay-exit={!present?"settings":undefined} data-settings-design="v6.2" data-warm-settings="true"
        initial={reduced?false:{scale:.94,y:14,opacity:0}} animate={panelMotion}
        style={{translate:'0 '+dragY+'px'}}
        className="warm-settings-dialog relative min-w-0 overflow-hidden flex flex-col z-10">
        {present&&<>{showMobileMenu&&<div data-warm-settings-drag aria-hidden="true" className="warm-settings-drag md:hidden"
          onPointerDown={e=>{dragStart.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{if(dragStart.current!==null)setDragY(Math.max(0,e.clientY-dragStart.current));}}
          onPointerCancel={()=>{dragStart.current=null;setDragY(0);}}
          onPointerUp={e=>{const distance=dragStart.current===null?0:e.clientY-dragStart.current;dragStart.current=null;setDragY(0);if(distance>80)requestClose();}}><span/></div>}
        {/* DESKTOP Top Header Bar (md and up) */}
        <header className="hidden md:flex h-14 px-5 bg-[var(--terra-surface)] border-b border-gray-100 dark:border-white/10 items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="font-headline font-bold text-lg text-gray-900 dark:text-white">Настройки</h2>
          </div>

          <div className="flex items-center gap-3">
            <TerraCloseButton label="Закрыть настройки" onClick={requestClose}/>
          </div>
        </header>

        {/* MOBILE Top Header Bar (< md) - view-stack routing aware */}
        <header className="md:hidden min-h-14 px-3 bg-[var(--terra-surface)] border-b border-gray-100 dark:border-white/10 flex items-center justify-between shrink-0">
          {showMobileMenu ? (
            <div className="flex items-center gap-2">
              <h2 className="font-headline font-bold text-lg text-gray-900 dark:text-white">Настройки</h2>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <button 
                type="button" 
                aria-label="Назад" onClick={() => {if(canLeave()){setVisibleSavingError('');setSearchQuery('');setShowMobileMenu(true);}}}
                className="min-w-[44px] min-h-[44px] flex items-center gap-1.5 px-2 rounded-xl text-[var(--terra-primary-text)] hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] transition-colors cursor-pointer text-xs font-semibold shrink-0"
              >
                <ArrowLeft size={16} />
                <span className="terra-settings-back-text">Назад</span>
              </button>
              <h3 className="font-headline text-sm font-semibold text-[var(--terra-ink)] break-words leading-tight py-2">
                {currentSection.label}
              </h3>
            </div>
          )}

          <div className="flex items-center gap-2">
            <TerraCloseButton label="Закрыть настройки" onClick={requestClose}/>
          </div>
        </header>

        {closeBlocked&&<p role="alert" className="warm-settings-blocked">Сначала сохраните или отмените редактирование.</p>}
        {visibleSavingError&&<p role="alert" className="warm-settings-blocked warm-settings-error">{visibleSavingError}</p>}
        {/* 2-Column Core Layout / Mobile View */}
        <div className="terra-settings-workspace flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* MOBILE MENU HUB (Only on screens < md when showMobileMenu is true) */}
          {showMobileMenu && (
            <div data-testid="settings-menu-scroll-container" className="terra-settings-menu md:hidden flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 py-3 space-y-3 bg-[var(--terra-surface)] pb-6">
              {renderSettingsSearch()}
              <nav aria-label="Разделы настроек" className="space-y-3">
                {SETTINGS_GROUPS.map(group=>{
                  const entries=filteredSections.filter(item=>item.group===group.id);
                  if(!entries.length)return null;
                  return <section key={group.id}>
                    <h3 className="px-1 pb-2 text-xs font-semibold text-[var(--terra-muted)]">{personalOnly&&group.id==='personal'?'Личное':group.label}</h3>
                    <div className="terra-settings-menu-list divide-y divide-[var(--terra-border)]">
                      {entries.map(item=><button key={item.id} type="button" data-settings-nav={item.id} onClick={()=>selectSection(item.id)}
                        aria-current={activeSection===item.id?'page':undefined}
                        className="terra-settings-nav-row w-full min-h-[49px] px-0 py-2 flex items-center gap-3 text-left focus-visible:ring-2 focus-visible:ring-primary transition-colors motion-reduce:transition-none">
                        <span className="terra-settings-nav-icon shrink-0" aria-hidden="true">{item.icon}</span>
                        <span className="min-w-0 flex-1 text-sm font-semibold break-words">{item.label}</span>
                        <ChevronRight size={16} className="shrink-0 text-[var(--terra-muted)]"/>
                      </button>)}
                    </div>
                  </section>;
                })}
                {!filteredSections.length&&<p role="status" className="text-sm text-[var(--terra-muted)] py-3">Настройки не найдены</p>}
              </nav>

            </div>
          )}

          {/* DESKTOP Navigation Sidebar (always visible on md+) */}
          <aside className="hidden md:flex terra-settings-sidebar w-[208px] lg:w-[248px] bg-[var(--terra-canvas)] border-r border-[var(--terra-border)] p-3 flex-col shrink-0 overflow-y-auto">
            {renderSettingsSearch()}
            <nav aria-label="Разделы настроек" className="space-y-3 flex-1 pt-3">
              {SETTINGS_GROUPS.map(group=>{
                const entries=filteredSections.filter(section=>section.group===group.id);
                if(!entries.length)return null;
                return <section key={group.id} className="space-y-1">
                  <h3 className="px-2 text-xs font-semibold text-[var(--terra-muted)]">{personalOnly&&group.id==='personal'?'Личное':group.label}</h3>
                  {entries.map(section=>{
                    const isActive=activeSection===section.id;
                    return <button key={section.id} type="button" data-settings-nav={section.id} onClick={()=>selectSection(section.id)}
                      aria-current={isActive?'page':undefined}
                      className={`terra-settings-nav-row w-full min-h-[44px] flex items-center gap-2 px-2 py-2 text-left transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-primary ${isActive?'terra-settings-active':''}`}>
                      {isActive&&<motion.span aria-hidden="true" layoutId="warm-settings-active" className="warm-settings-active-pill" transition={reduced?{duration:0}:{type:"spring",stiffness:380,damping:32}}/>}<span className="terra-settings-nav-icon shrink-0" aria-hidden="true">{section.icon}</span>
                      <span className="min-w-0 flex-1 text-sm font-medium break-words">{section.label}</span>
                    </button>;
                  })}
                </section>;
              })}
              {!filteredSections.length&&<p role="status" className="px-2 text-sm text-[var(--terra-muted)]">Настройки не найдены</p>}
            </nav>
          </aside>

          {/* Right Main Content Panel (visible on md+, or on mobile when showMobileMenu is false) */}
          <main className={`flex-1 min-h-0 bg-[var(--terra-surface)] flex-col min-w-0 overflow-hidden ${
            showMobileMenu ? 'hidden md:flex' : 'flex'
          }`}>
            {/* Desktop Section Header (hidden on mobile) */}
            {(
              <div className="hidden md:flex px-5 py-3 bg-[var(--terra-surface)] items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-headline text-lg sm:text-xl font-bold text-gray-900 dark:text-white">
                        {currentSection.label}
                      </h3>

                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      {currentSection.subtitle}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Scrollable Section Content Canvas with prevent-clipping bottom padding */}
            <div data-testid="settings-section-scroll-container" className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3 md:p-5 pb-6 terra-settings-content">
              <motion.div data-settings-section={currentSection.id} key={currentSection.id} initial={reduced?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={{duration:reduced?0:.18}} className="terra-settings-body terra-settings-editorial">{renderSectionContent()}</motion.div>
            </div>
          </main>
        </div></>}
      </motion.div>

      {/* Guide Modal */}
      {present&&<><AnimatePresence>
        {showInstallGuide && (
          <div className="fixed inset-0 z-[1100] flex items-center justify-center p-6">
            <motion.div initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={terraTransition(reduced)} onClick={() => setShowInstallGuide(false)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <motion.div initial={reduced ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={terraTransition(reduced)} {...guideSurface} role="dialog" aria-modal="true" aria-label="Установка приложения" className="relative bg-[var(--terra-surface)] rounded-2xl max-w-sm w-full max-h-[85dvh] min-h-0 flex flex-col overflow-hidden">
              <TerraDialogHeader><h3 className="text-base font-bold text-gray-900 dark:text-white">Установка приложения</h3></TerraDialogHeader>
              <TerraDialogBody className="space-y-4">
              <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 text-blue-600 rounded-xl flex items-center justify-center mx-auto">
                <Smartphone size={24} />
              </div>
              <div className="text-center">

                <p className="text-xs text-gray-500 mt-1">Добавьте иконку Terra Hub на домашний экран мобильного устройства.</p>
              </div>
              <div className="space-y-2 text-xs text-gray-700 dark:text-gray-300">
                <div className="p-3 bg-gray-50 dark:bg-white/5 rounded-xl flex items-center gap-3">
                  <span className="font-bold">1.</span>
                  <span>iPhone: в Safari откройте меню «Поделиться» и выберите «На экран Домой».</span>
                </div>
                <div className="p-3 bg-gray-50 dark:bg-white/5 rounded-xl flex items-center gap-3">
                  <span className="font-bold">2.</span>
                  <span>Android: в Chrome откройте меню ⋮ и выберите «Установить приложение» или «Добавить на главный экран», если пункт доступен.</span>
                </div>
              </div>
              </TerraDialogBody>
              <TerraDialogFooter layout="stack">
              <button type="button" onClick={() => setShowInstallGuide(false)} className="w-full min-h-[44px] bg-[#2D5A43] text-white py-2.5 rounded-xl font-bold text-xs cursor-pointer">
                Понятно
              </button>
              </TerraDialogFooter>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {showLogoutConfirm && (
          <div className="fixed inset-0 z-[1200] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={terraTransition(reduced)}
              onClick={() => !isLoggingOut && setShowLogoutConfirm(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-[6px]"
            />

            <motion.div
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={terraTransition(reduced)}
              {...logoutSurface} role="alertdialog" aria-modal="true" aria-label="Выйти из профиля?" className="relative w-full max-w-lg bg-[var(--terra-surface)] rounded-2xl shadow-xl flex flex-col min-h-0 max-h-[90dvh] overflow-hidden border border-[var(--terra-border)] z-10"
            >


              {/* Modal Header */}
              <TerraDialogHeader align="start">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-red-100/80 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shadow-xs">
                    <LogOut size={24} />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs uppercase tracking-wider font-bold text-red-600 dark:text-red-400">
                      Сессия пользователя
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => setShowLogoutConfirm(false)} aria-label="Отмена выхода"
                  className="w-11 h-11 rounded-xl bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/20 text-gray-500 dark:text-gray-300 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </TerraDialogHeader>
              <TerraDialogBody className="space-y-4">

              {/* Main Content */}
              <div className="relative z-10 flex flex-col gap-2">
                <h2 className="font-headline text-2xl font-bold text-gray-900 dark:text-white tracking-tight leading-snug">
                  Выйти из профиля?
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                  Перед выходом убедитесь, что изменения сохранены. Для повторного входа потребуется логин и пароль или код доступа к пространству.
                </p>
              </div>

              {currentFamilyId&&<div className="flex items-center gap-2 text-sm text-[var(--terra-muted)]">
                <Database size={16} aria-hidden="true"/>
                <span>Активное пространство: <span className="font-mono">{currentFamilyId.slice(0,8)}</span></span>
              </div>}

              {/* Modal Buttons */}
              </TerraDialogBody>
              <TerraDialogFooter layout="stack">
              <div className="relative z-10 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => setShowLogoutConfirm(false)}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/15 text-gray-700 dark:text-gray-200 font-semibold text-sm transition-[color,background-color,border-color,box-shadow,transform] cursor-pointer text-center active:scale-[0.98]"
                >
                  Остаться
                </button>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={handleConfirmLogout}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm transition-[color,background-color,border-color,box-shadow,transform] flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-[0.98]"
                >
                  {isLoggingOut ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
                  <span>{isLoggingOut ? 'Выход...' : 'Да, выйти'}</span>
                </button>
              </div>
              </TerraDialogFooter>
            </motion.div>
          </div>
        )}
      </AnimatePresence></>}
    </div></PresenceContext.Provider>,
    document.body
  );
};

export default SettingsModal;
