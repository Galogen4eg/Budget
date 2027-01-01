import {hasHiddenLinkedDebt,hasHiddenLinkedBill,projectResolvedDebtLinks} from '../utils/debtPaymentSync';
import {AnimatePresence} from 'framer-motion';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection';
/**
 * @file components/AIChat.tsx
 * AI-ассистент Terra — Полная адаптивная реализация (мобильная оптимизация + ПК модальный вид).
 * Поддерживает голосовой оверлей с аудио-волнами, всплывающие уведомления (Toast),
 * контекстные карточки семьи, интерактивный чек-лист покупок, виджеты расходов и Gemini API.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  X, Trash2, CheckCircle2, Settings2, PlusCircle, ArrowUp, ArrowDown, Mic, ShoppingCart,
  CheckSquare, Square, Sparkles, Volume2
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { addItem, addItemsBatch, saveTransactionWithGoal,saveFamilyPlanEvent,setShoppingCompletion } from '../utils/db';
import {warmLocalProposal} from '../utils/warmSmartProposal';
import {decodeGrokAction} from '../utils/grokActions';
import { queryGrokAssistant } from '../utils/grokAssistant';
import { updateGrokSettings } from '../utils/grokClient';
import { AssistantMessageText } from './AssistantMessageText';
import {assistantHistoryKey,readAssistantHistory,persistAssistantHistory,browserAssistantHistoryStorage} from '../utils/assistantChatHistory';
import {updateCloudflareAi} from '../utils/cloudflareAiClient';
import {queryCloudflarePersonalAssistant} from '../utils/cloudflarePersonalAssistant';
import type {EditProposal} from '../utils/assistantTransactionEdit';
import {commitAssistantEdit} from '../utils/assistantTransactionEditStore';
import {auth} from '../firebase';
import {ledgerBalanceAsOf,budgetTransactionDay,budgetTransactionMonth,actualTransactionsThrough,mandatoryPaymentStates,daysUntilNextSalary} from '../utils/budgetFinancialMath';
import { ConfirmationModal } from './ConfirmationModal';
import {useModalSurface} from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import { detectProductCategory } from '../utils/categorizer';
import { 
  queryGeminiAssistant, 
  AIAssistantOutput, 
  ShoppingActionPayload, 
  EventActionPayload, 
  TransactionActionPayload, 
  RuleActionPayload, 
  FinancialStats 
} from '../utils/aiAssistant';
import { ShoppingItem, FamilyEvent, Transaction } from '../types';

interface Message {
  readonly id: string;
  readonly role: 'user' | 'model';
  readonly text: string;
  readonly actionType?: string;
  readonly shoppingPayload?: ShoppingActionPayload;
  readonly eventPayload?: EventActionPayload;
  readonly transactionPayload?: TransactionActionPayload;
  readonly rulePayload?: RuleActionPayload;
  readonly financialStats?: FinancialStats;
  readonly isError?: boolean;
  readonly createdAt: number;
  readonly timeStr: string;
  checkedShoppingItems?: Record<string, boolean>;
}

interface AIChatProps {
  readonly onClose?: () => void;
  readonly entryMode?:'smart'|'voice';
  readonly onConfirmedAction?:()=>void;
  readonly onOpenSettings?: () => void;
  readonly onOpenReconciliation?: () => void;
}

const getCurrentFormattedTime = () => {
  return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
};

const createWelcomeMessage = (): Message => ({
  id: 'welcome_1',
  role: 'model',
  text: 'Чем помочь? Можно спросить о бюджете, покупках или планах.',
  createdAt: Date.now(),
  timeStr: getCurrentFormattedTime(),
});

export const AIChat: React.FC<AIChatProps> = props=>{
 const {familyId,user,isOfflineMode}=useAuth();
 const {householdPersonal,personalDisplayOnly,budgetMode,settings,settingsReady}=useData();
 // Do not hydrate or write a temporary family/policy scope while settings load.
 if(user&&!isOfflineMode&&(!familyId||!settingsReady))return <div className="flex-1 min-h-0 p-4">
  {props.onClose&&<button type="button" onClick={props.onClose} aria-label="Закрыть чат" className="min-w-[44px] min-h-[44px]"><X size={24}/></button>}
  <p role="status" className="text-sm text-[var(--terra-muted)]">Подтверждаем аккаунт и режим бюджета, чтобы восстановить историю…</p>
 </div>;
 const scope=assistantHistoryKey({familyId,uid:user?.uid,householdPersonal,personalDisplayOnly,budgetMode,privateView:Boolean(settings.privacyMode)});
 return <ScopedAIChat key={scope} historyKey={scope} {...props}/>;
};
const ScopedAIChat: React.FC<AIChatProps&{historyKey:string}> = ({ onClose, onOpenSettings,onOpenReconciliation,historyKey,entryMode,onConfirmedAction }) => {
  const { 
    transactions, setTransactions, 
    shoppingItems, setShoppingItems, 
    events, setEvents, 
    members, categories, 
    settings, householdPersonal, personalDisplayOnly,
    actualBalance, displayTransactions, displayMembers, financialDataStatus,catalogReady,displaySettings,displayGoals,displayDebts,debts:allDebts,budgetMode,financialSettings,familyPersonalOpeningKnown,familyWorkspace,shoppingReady,familyCalendarReady,beginWorkspaceMutation,aiKnowledge
  } = useData();
  const { familyId, user, isOfflineMode } = useAuth();
  const [provider,setProvider]=useState<'loading'|'existing'|'grok'|'cloudflare'|'unavailable'>(user&&!isOfflineMode?'loading':'existing');
  const [grokProposal,setGrokProposal]=useState<{id:string;output:AIAssistantOutput;description:string;provider:'grok'|'cloudflare'|'existing'}|null>(null);
  const requestRef=useRef<AbortController|null>(null);
  const [editProposal,setEditProposal]=useState<EditProposal|null>(null);
  const [reconcileOffered,setReconcileOffered]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    if(!user||isOfflineMode){setProvider('existing');return ()=>controller.abort();}
    setProvider('loading');
    // Resolve Cloudflare independently; an unavailable Grok server cannot block it.
    (async()=>{
      try{
        const cloud=await updateCloudflareAi(user.uid,{action:'status'},controller.signal);
        if(controller.signal.aborted)return;
        if(cloud.enabled){setProvider('cloudflare');return;}
      }catch{if(controller.signal.aborted)return;}
      try{
        const status=await updateGrokSettings(user.uid,{action:'status'},controller.signal);
        if(!controller.signal.aborted)setProvider(status.enabled?'grok':'existing');
      }catch{if(!controller.signal.aborted)setProvider('unavailable');}
    })();
    return ()=>controller.abort();
  },[user?.uid,isOfflineMode]);
  const activeScopeRef=useRef(true);
  useEffect(()=>{activeScopeRef.current=true;return ()=>{activeScopeRef.current=false;requestRef.current?.abort();};},[]);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showVoiceOverlay, setShowVoiceOverlay] = useState(false);
  const [voiceActive,setVoiceActive]=useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(entryMode==='voice');
  const attachRef = useRef<HTMLButtonElement>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesViewportRef=useRef<HTMLElement>(null);
  const stickToBottomRef=useRef(true);
  const [awayFromBottom,setAwayFromBottom]=useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<any>(null);
  useEffect(()=>()=>{
    const recognition=recognitionRef.current;
    recognitionRef.current=null;
    if(recognition){try{recognition.abort();}catch{}}
  },[]);

  // Gemini API Key
  const activeApiKey = useMemo(() => {
    return (
      settings.geminiApiKey?.trim() ||
      ''
    );
  }, [settings.geminiApiKey]);

  // Hydrate only on the confirmed scope. Never write a welcome message on mount.
  const [restored]=useState(()=>readAssistantHistory<Message>(browserAssistantHistoryStorage,historyKey));
  const [messages,renderMessages]=useState<Message[]>(()=>restored.messages.length?restored.messages:[createWelcomeMessage()]);
  const messagesRef=useRef(messages);
  const [historyWarning,setHistoryWarning]=useState(restored.warning);
  const [clearHistoryOpen,setClearHistoryOpen]=useState(false);
  const setMessages=(update:Message[]|((previous:Message[])=>Message[]))=>{
    if(!activeScopeRef.current)return;
    const next=typeof update==='function'?update(messagesRef.current):update;
    messagesRef.current=next;
    // Persist before React commits/unmounts: closing immediately after send or reply
    // must not lose messages. Keep the existing per-account/per-mode storage keys.
    setHistoryWarning(!persistAssistantHistory(browserAssistantHistoryStorage,historyKey,next));
    renderMessages(next);
  };

  const jumpToLatest=()=>{
    stickToBottomRef.current=true;
    setAwayFromBottom(false);
    const el=messagesViewportRef.current;
    if(el)el.scrollTop=el.scrollHeight;
  };
  useEffect(()=>{
    if(stickToBottomRef.current)jumpToLatest();
  },[messages,loading]);
  useEffect(()=>{
    const el=textareaRef.current;if(!el)return;
    el.style.height='auto';
    el.style.height=Math.min(132,Math.max(24,el.scrollHeight))+'px';
  },[input]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  };

  // Voice is a draft input, never a fabricated or automatic financial command.
  const closeVoiceModal = () => {
    const recognition=recognitionRef.current;
    recognitionRef.current=null;
    if(recognition){try{recognition.abort();}catch{}}
    setVoiceActive(false);setShowVoiceOverlay(false);
  };
  const voiceSurface=useModalSurface(closeVoiceModal,{enabled:showVoiceOverlay,initialSelector:'[data-voice-cancel]'});
  useModalBackHandler(showVoiceOverlay,closeVoiceModal);
  const openVoiceModal = () => {
    const SpeechRecognitionClass=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
    if(!SpeechRecognitionClass){toast.error('Голосовой ввод недоступен. Введите запрос текстом.');return;}
    try{
      const recognition=new SpeechRecognitionClass();
      recognition.lang='ru-RU';
      recognition.continuous=false;
      recognition.interimResults=false;
      recognitionRef.current=recognition;setVoiceActive(false);
      recognition.onstart=()=>{if(recognitionRef.current===recognition)setVoiceActive(true);};
      recognition.onresult=(event:any)=>{
        if(recognitionRef.current!==recognition)return;
        const transcript=String(event.results?.[0]?.[0]?.transcript??'').trim();
        if(transcript)setInput(previous=>[previous.trim(),transcript].filter(Boolean).join(' '));
      };
      recognition.onend=()=>{
        if(recognitionRef.current!==recognition)return;
        recognitionRef.current=null;
        setVoiceActive(false);setShowVoiceOverlay(false);
      };
      recognition.onerror=()=>{
        if(recognitionRef.current!==recognition)return;
        closeVoiceModal();
        toast.error('Не удалось распознать речь. Попробуйте снова.');
      };
      recognition.start();
      setShowVoiceOverlay(true);
    }catch{
      closeVoiceModal();
      toast.error('Не удалось запустить голосовой ввод.');
    }
  };
  const finishVoiceRecording=()=>{
    try{recognitionRef.current?.stop();}
    catch{closeVoiceModal();toast.error('Не удалось завершить запись.');}
  };

  // Assistant Actions
  const executeAssistantAction = async (output: AIAssistantOutput, proposalId?:string) => {
    if(proposalId&&(!familyId||!activeScopeRef.current||auth.currentUser?.uid!==user?.uid))throw new Error('Семейное пространство не подтверждено');
    const confirmedOwner=familyId?familyWorkspace.ownMemberId??undefined:undefined;
    if(proposalId&&!confirmedOwner)throw new Error('Личный профиль не подтверждён');
    if (output.actionType === 'add_shopping' && output.shoppingPayload?.items?.length) {
      if(!shoppingReady)throw new Error('Список покупок не синхронизирован');
      const stillCurrent=familyId?beginWorkspaceMutation('shopping'):()=>activeScopeRef.current;
      const targetMemberId = confirmedOwner || members[0]?.id || user?.uid || 'all';
      const newItems: ShoppingItem[] = output.shoppingPayload.items.map((item,index) => ({
        id: proposalId?'shop_'+proposalId+'_'+index:`shop_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: item.title,
        amount: item.amount,
        unit: item.unit || 'шт',
        completed: false,
        memberId: targetMemberId,
        priority: 'medium',
        category: detectProductCategory(item.title) || 'other',
      }));

      if (familyId) {
        await addItemsBatch(familyId, 'shopping', newItems);
      }
      if(!stillCurrent()||!activeScopeRef.current)return;
      setShoppingItems(prev => [...newItems.filter(item=>!prev.some(old=>old.id===item.id)), ...prev]);
      showToast(`Добавлено в покупки: ${newItems.length} шт.`);
    }

    if (output.actionType === 'create_event' && output.eventPayload) {
      if(!familyCalendarReady)throw new Error('Календарь не синхронизирован');
      const stillCurrent=familyId?beginWorkspaceMutation('plans'):()=>activeScopeRef.current;
      const newEvent: FamilyEvent = {
        id: proposalId?'ev_'+proposalId:`ev_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: output.eventPayload.title,
        description: output.eventPayload.description || 'Создано через AI-ассистента',
        date: output.eventPayload.date,
        time: output.eventPayload.time,
        memberIds: proposalId&&confirmedOwner?[confirmedOwner]:(familyId?familyWorkspace.members:members).map(m => m.id),
      };

      if (familyId) {
        await saveFamilyPlanEvent(familyId,newEvent,null);
      }
      if(!stillCurrent()||!activeScopeRef.current)return;
      setEvents(prev => prev.some(e=>e.id===newEvent.id)?prev:[...prev,newEvent]);
      showToast(`Событие создано: «${newEvent.title}»`);
    }

    if (output.actionType === 'add_transaction' && output.transactionPayload) {
      const p = output.transactionPayload;
      const owner = members.find(m=>m.userId && m.userId===user?.uid)?.id;
      if ((householdPersonal||personalDisplayOnly||proposalId) && !owner) throw new Error('Личный финансовый профиль недоступен');
      const newTx: Transaction = {
        id: proposalId?'tx_'+proposalId:`tx_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        amount: p.amount,
        type: p.type,
        category: p.categoryId,
        note: p.note || (p.type === 'expense' ? 'Расход' : 'Доход'),
        date: p.date,
        memberId: owner || members[0]?.id || user?.uid || 'user',
      };

      if (!familyId) throw new Error('Семья не подключена');
      if(proposalId){if(financialDataStatus!=='ready'||!categories.some(c=>c.id===p.categoryId&&(!c.transactionType||c.transactionType===p.type)))throw new Error('Финансовые данные изменились');await saveTransactionWithGoal(familyId,newTx,false);}
      else await addItem(familyId, 'transactions', newTx);
      if(activeScopeRef.current)setTransactions(prev => prev.some(tx=>tx.id===newTx.id)?prev:[newTx, ...prev]);
      showToast(`Расход записан: ${newTx.amount.toLocaleString('ru-RU')} ₽`);
    }
  };

  // Send message
  const handleSend = async (textToSend?: string, retry=false) => {
    const prompt = (textToSend || input).trim();
    if (!prompt || loading || requestRef.current || grokProposal || editProposal) return;
    if(retry&&(!messages.at(-1)?.isError||messages.at(-2)?.role!=='user'||messages.at(-2)?.text!==prompt))return;
    const requestHistory=retry?messages.slice(0,-2):messages;
    if(provider==='loading'||provider==='unavailable'){toast.error('Подключение ИИ не подтверждено. Выберите доступный режим.');return;}
    if((provider==='grok'||provider==='cloudflare')&&(!user||!familyId||(!settings.privacyMode&&financialDataStatus!=='ready'))){toast.error('Дождитесь подтверждения данных бюджета');return;}

    if (showVoiceOverlay) closeVoiceModal();

    const nowTime = getCurrentFormattedTime();
    const userMessage: Message = {
      id: `msg_user_${Date.now()}`,
      role: 'user',
      text: prompt,
      createdAt: Date.now(),
      timeStr: nowTime,
    };

    stickToBottomRef.current=true;
    setAwayFromBottom(false);
    setMessages(prev => retry?prev.slice(0,-1):[...prev, userMessage]);
    setInput('');
    setLoading(true);
    const controller=new AbortController();requestRef.current=controller;

    try {
      const historyPayload = entryMode&&settings.privacyMode?[]:requestHistory.filter(m=>!m.isError).map(m => ({ role: m.role, text: m.text }));
      const context={
        transactions:financialDataStatus!=='ready'||settings.privacyMode?[]:entryMode||provider==='grok'||personalDisplayOnly||householdPersonal?displayTransactions:transactions,
        categories,
        members:entryMode||provider==='grok'||personalDisplayOnly||householdPersonal?displayMembers:members,
        shoppingItems:shoppingReady?shoppingItems:[],events:familyCalendarReady?events:[],shoppingReady,plansReady:familyCalendarReady,currency:settings.currency||'₽',
      };
      let assistantOutput:AIAssistantOutput;
      if(provider==='cloudflare'&&user){
        const own=familyWorkspace.ownMemberId??undefined;
        const personal=householdPersonal||personalDisplayOnly||budgetMode==='personal';
        const onlyFilter=personal&&!householdPersonal&&!personalDisplayOnly;
        const scopedSettings=onlyFilter?{...displaySettings,mandatoryExpenses:financialSettings.personalMandatoryExpenses??[],manualPaidExpenses:financialSettings.personalManualPaidExpenses??{},manualReservedAmount:financialSettings.personalManualReservedAmount,enableSmartReserve:financialSettings.personalEnableSmartReserve,targetMonthlyBudget:financialSettings.personalMonthlyBudget,initialBalance:financialSettings.personalInitialBalance??0,initialBalanceDate:financialSettings.personalInitialBalanceDate,savingsRate:financialSettings.personalSavingsRate??0,startOfMonthDay:financialSettings.personalStartOfMonthDay??1}:displaySettings;
        const actualToday=budgetTransactionDay(new Date().toISOString())!;
        // Allocate locally using the complete legally readable catalog before
        // personal presentation filtering. Only visible aggregate bill states
        // travel to the assistant tools; never hidden transaction records.
        const paymentMonth=actualToday.slice(0,7);
        const billCatalog=onlyFilter?scopedSettings.mandatoryExpenses??[]:financialSettings.mandatoryExpenses??[];
        const evidenceRows=actualTransactionsThrough(onlyFilter?displayTransactions.filter(tx=>tx.memberId===own):transactions,actualToday).filter(tx=>budgetTransactionMonth(tx.date)===paymentMonth);
        const paymentStates=settings.privacyMode?[]:mandatoryPaymentStates(billCatalog,evidenceRows,(onlyFilter?scopedSettings:financialSettings).manualPaidExpenses?.[paymentMonth]??[],onlyFilter?displayDebts.filter(debt=>debt.memberId===own):allDebts,{monthKey:paymentMonth,asOfDay:actualToday}).filter(state=>(scopedSettings.mandatoryExpenses??[]).some(bill=>bill.id===state.id));
        const scopedDebts=onlyFilter?displayDebts.filter(debt=>debt.memberId===own):displayDebts;
        const restrictedPaymentIds=personalDisplayOnly||onlyFilter?(scopedSettings.mandatoryExpenses??[]).filter(bill=>hasHiddenLinkedDebt(bill,allDebts,scopedDebts)).map(bill=>bill.id):[];
        const scopedBills=scopedSettings.mandatoryExpenses??[];
        const restrictedDebtIds=personalDisplayOnly||onlyFilter?displayDebts.filter(debt=>hasHiddenLinkedBill(debt,financialSettings.mandatoryExpenses??[],scopedBills)||scopedBills.some(bill=>(bill.id===debt.linkedExpenseId||bill.linkedDebtId===debt.id)&&hasHiddenLinkedDebt(bill,allDebts,onlyFilter?displayDebts.filter(item=>item.memberId===own):displayDebts))).map(debt=>debt.id):[];
        const balance=financialDataStatus!=='ready'?null:onlyFilter?(own&&familyPersonalOpeningKnown&&typeof financialSettings.personalInitialBalance==='number'?ledgerBalanceAsOf(displayTransactions.filter(t=>t.memberId===own),financialSettings.personalInitialBalance,financialSettings.personalInitialBalanceDate,actualToday):null):actualBalance;
        const budgetProjection=(()=>{
          if(settings.privacyMode||financialDataStatus!=='ready'||!catalogReady||personal&&!own||restrictedPaymentIds.length)return undefined;
          const rows=onlyFilter?displayTransactions.filter(tx=>tx.memberId===own):displayTransactions;
          const scopedGoals=onlyFilter?displayGoals.filter(goal=>goal.memberId===own):displayGoals;
          const debtsForProjection=onlyFilter?scopedDebts:allDebts;
          const dayCount=daysUntilNextSalary(new Date(actualToday+'T12:00:00'),scopedSettings.salaryDates?.length?scopedSettings.salaryDates:[scopedSettings.startOfMonthDay||1]);
          const p=calculateFamilyBudgetProjection({transactions:rows,monthTransactions:rows.filter(tx=>budgetTransactionMonth(tx.date)===paymentMonth),asOfDay:actualToday,monthKey:paymentMonth,dailyGuideDays:dayCount,
            bills:projectResolvedDebtLinks(scopedBills,debtsForProjection,onlyFilter?scopedBills:financialSettings.mandatoryExpenses),debts:debtsForProjection,categories,manuallyPaidIds:scopedSettings.manualPaidExpenses?.[paymentMonth]??[],
            initialBalance:scopedSettings.initialBalance,initialBalanceDate:scopedSettings.initialBalanceDate,openingKnown:balance!==null,enableSmartReserve:scopedSettings.enableSmartReserve,savingsRate:scopedSettings.savingsRate??0,manualReservedAmount:scopedSettings.manualReservedAmount,goalSavedAmounts:scopedGoals.map(goal=>goal.currentAmount||0),
            paymentContext:personalDisplayOnly?{bills:projectResolvedDebtLinks(financialSettings.mandatoryExpenses,allDebts),transactions:transactions.filter(tx=>budgetTransactionMonth(tx.date)===paymentMonth),manuallyPaidIds:financialSettings.manualPaidExpenses?.[paymentMonth]??[]}:undefined});
          return {scope:personal?'personal' as const:'family' as const,ownerId:own,reserve:p.reservedAmount,available:p.actualAvailableBalance,daily:p.dailyGuide,days:dayCount};
        })();
        const assertScope=()=>{if(!activeScopeRef.current||controller.signal.aborted||auth.currentUser?.uid!==user.uid)throw new Error('Область данных изменилась.');};
        const result=await queryCloudflarePersonalAssistant(user.uid,prompt,requestHistory,{
          privateView:Boolean(settings.privacyMode),personal,ownerId:own,scope:personal?'personal':'family',today:actualToday,currency:context.currency,
          financialReady:financialDataStatus==='ready'&&(!personal||Boolean(own)),financialCatalogReady:catalogReady,plansReady:familyCalendarReady,shoppingReady,settings:scopedSettings,transactions:displayTransactions,categories,members:displayMembers,
          goals:displayGoals,debts:displayDebts,events,shopping:shoppingItems,knowledge:personal&&!householdPersonal?[]:aiKnowledge,balance,paymentStates,restrictedPaymentIds,restrictedDebtIds,budgetProjection
        },assertScope,controller.signal);
        assertScope();
        if(result.actionType==='assistant_edit'){setEditProposal(result.edit);return;}
        if(result.actionType==='assistant_reconcile'){
          setReconcileOffered(true);
          setMessages(prev=>[...prev,{id:'reconcile_'+Date.now(),role:'model',text:'Для очистки дублей нужна свежая полная выписка Альфа-Банка. Откройте сверку: Budget покажет подтверждённые пары и изменение итога. Без вашего подтверждения записи не изменятся.',createdAt:Date.now(),timeStr:getCurrentFormattedTime()}]);return;
        }
        assistantOutput=result;
      }else if(entryMode&&provider==='existing'&&!activeApiKey)assistantOutput=warmLocalProposal(prompt,context);
      else assistantOutput=provider==='grok'&&user
        ?await queryGrokAssistant(user.uid,prompt,historyPayload,context,Boolean(settings.privacyMode))
        :await queryGeminiAssistant(prompt,historyPayload,context,activeApiKey,entryMode?()=>warmLocalProposal(prompt,context):undefined);
      if(!activeScopeRef.current)return;
      if(entryMode&&provider==='existing')assistantOutput=decodeGrokAction(JSON.stringify({action:assistantOutput.actionType,reply:assistantOutput.replyText,transaction:assistantOutput.transactionPayload,shoppingItems:assistantOutput.shoppingPayload?.items?.map(item=>({...item,unit:item.unit||'шт'})),event:assistantOutput.eventPayload}),categories);
      if((entryMode||provider==='grok'||provider==='cloudflare')&&['add_transaction','add_shopping','create_event'].includes(assistantOutput.actionType)){
        if(!familyId||!user||auth.currentUser?.uid!==user.uid)throw new Error('Семья не подключена. Запись не создана.');
        const tx=assistantOutput.transactionPayload,ev=assistantOutput.eventPayload,items=assistantOutput.shoppingPayload?.items;
        const owner=members.find(m=>m.userId===user?.uid);
        if(tx&&!owner)throw new Error('Профиль участника не подтверждён');
        const description=tx
          ?(tx.type==='income'?'Доход: ':'Расход: ')+tx.amount.toLocaleString('ru-RU',{maximumFractionDigits:2})+' '+context.currency+' · '+(categories.find(cat=>cat.id===tx.categoryId)?.label||tx.categoryId)+' · '+tx.date+' · '+owner?.name+(tx.note?' · '+tx.note:'')
          :ev?ev.title+' · '+ev.date+' '+ev.time:items?.map(item=>item.title+' ('+item.amount+' '+item.unit+')').join(', ')||'';
        setGrokProposal({id:crypto.randomUUID(),output:assistantOutput,description,provider:provider==='grok'||provider==='cloudflare'?provider:'existing'});
        return;
      }
      await executeAssistantAction(assistantOutput);

      const botMessage: Message = {
        id: `msg_bot_${Date.now()}`,
        role: 'model',
        text: assistantOutput.replyText,
        actionType: assistantOutput.actionType,
        shoppingPayload: assistantOutput.shoppingPayload,
        eventPayload: assistantOutput.eventPayload,
        transactionPayload: assistantOutput.transactionPayload,
        rulePayload: assistantOutput.rulePayload,
        financialStats: assistantOutput.financialStats,
        createdAt: Date.now(),
        timeStr: getCurrentFormattedTime(),
      };

      setMessages(prev => [...prev, botMessage]);
    } catch (err: any) {
      if(!activeScopeRef.current||controller.signal.aborted)return;
      let errorText = err instanceof Error ? err.message : 'Произошла ошибка связи с AI';
      setMessages(prev => [
        ...prev,
        {
          id: `msg_err_${Date.now()}`,
          role: 'model',
          text: `⚠️ ${errorText}`,
          isError: true,
          createdAt: Date.now(),
          timeStr: getCurrentFormattedTime(),
        }
      ]);
    } finally {
      if(requestRef.current===controller)requestRef.current=null;
      if(activeScopeRef.current)setLoading(false);
    }
  };

  const handleClearHistory = () => {
    if(loading||grokProposal||editProposal)return;
    setClearHistoryOpen(true);
  };
  const clearHistory=()=>{
    stickToBottomRef.current=true;setAwayFromBottom(false);
    setMessages([createWelcomeMessage()]);
    setReconcileOffered(false);setClearHistoryOpen(false);
  };

  const toggleShoppingCheck = (msgId: string, itemTitle: string) => {
    setMessages(prev => prev.map(m => {
      if (m.id === msgId) {
        const currentChecked = m.checkedShoppingItems || {};
        return {
          ...m,
          checkedShoppingItems: {
            ...currentChecked,
            [itemTitle]: !currentChecked[itemTitle]
          }
        };
      }
      return m;
    }));
  };

  const toggleRealShoppingItem = async (title: string) => {
    if(!shoppingReady)return;
    const existing = shoppingItems.find(i => i.title.toLowerCase() === title.toLowerCase());
    if(!existing)return;
    try{
      const stillCurrent=familyId?beginWorkspaceMutation('shopping'):()=>activeScopeRef.current;
      if(familyId&&user?.uid)await setShoppingCompletion(familyId,user.uid,existing,!existing.completed);
      if(!stillCurrent()||!activeScopeRef.current)return;
      if(!familyId)setShoppingItems(prev=>prev.map(i=>i.id===existing.id?{...i,completed:!existing.completed}:i));
      toast.success(`Статус покупки «${title}» изменен`);
    }catch(error){toast.error(error instanceof Error?error.message:'Не удалось подтвердить статус покупки');}
  };

  return (
    <div className="flex flex-col h-full bg-[var(--terra-surface)] text-[var(--terra-ink)] font-body relative overflow-hidden min-h-0"
      onKeyDown={e=>{if(e.key==='Escape'&&showAttachMenu){e.preventDefault();e.stopPropagation();attachRef.current?.focus();setShowAttachMenu(false);}}}>
      
      {/* Toast Alert Notification */}
      {toastMessage && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-[color,background-color,border-color,box-shadow,transform] duration-300 flex items-center gap-2 bg-[#2e3230]/95 text-[#f5f0e8] text-xs font-semibold px-4 py-2 rounded-full shadow-lg backdrop-blur-md animate-msg-in">
          <CheckCircle2 size={16} className="text-[#c8e8d0]" />
          <span>{toastMessage}</span>
        </div>
      )}

      <header data-testid="terra-ai-header" className="w-full z-40 pt-[env(safe-area-inset-top,0px)] bg-[var(--terra-surface)] border-b border-[var(--terra-border)] shrink-0">
        <div className="min-h-[64px] px-2 sm:px-4 py-2 flex items-center gap-1 sm:gap-2">
          {onClose&&<button type="button" onClick={onClose} aria-label="Закрыть чат" className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-lg text-[var(--terra-muted)] hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><X size={21}/></button>}
          <div className="flex-1 min-w-0">
            <h1 className="text-base sm:text-lg font-headline font-semibold leading-tight text-[var(--terra-ink)]">ИИ-помощник</h1>
            <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1 text-[11px] sm:text-xs leading-snug text-[var(--terra-muted)]">
              <span role="status">{provider==='loading'?'Подключение…':provider==='cloudflare'?'GPT-OSS 20B':provider==='grok'?'Grok':provider==='unavailable'?'ИИ недоступен':activeApiKey?'Gemini / локальный':'Локальный режим'}</span>
              {provider==='cloudflare'&&<span>{settings.privacyMode?'Без доступа к данным':budgetMode==='personal'||householdPersonal||personalDisplayOnly?'Личный бюджет':'Семейный бюджет'}</span>}
            </div>
          </div>
          <div className="flex shrink-0 items-center">
            {onOpenSettings&&<button type="button" aria-label="Настройки ИИ" title="Настройки ИИ" onClick={onOpenSettings} className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-lg text-[var(--terra-muted)] hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><Settings2 size={20}/></button>}
            <button type="button" onClick={handleClearHistory} disabled={loading||Boolean(grokProposal||editProposal)} aria-label="Очистить диалог" title="Очистить диалог" className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-lg text-[var(--terra-muted)] hover:text-[var(--terra-danger-text)] hover:bg-[var(--terra-danger-soft)] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><Trash2 size={19}/></button>
          </div>
        </div>
        {provider==='unavailable'&&<div className="px-4 pb-2"><button type="button" className="min-h-[44px] text-sm font-medium text-[var(--terra-primary-text)]" onClick={()=>setProvider('existing')}>Использовать прежний режим</button></div>}
      </header>

      {historyWarning&&<p role="status" className="px-4 py-2 text-xs text-[var(--terra-danger-text)]">История не сохранена полностью в браузере. Новые сообщения доступны при повторном открытии чата на этой странице, но могут пропасть после перезагрузки. Проверьте свободное место и настройки хранения сайта.</p>}
      {/* Main Messages Stream Area */}
      <main ref={messagesViewportRef} data-testid="terra-ai-messages" onScroll={e=>{const el=e.currentTarget;const near=el.scrollHeight-el.scrollTop-el.clientHeight<96;stickToBottomRef.current=near;setAwayFromBottom(!near);}} className="flex-1 min-h-0 flex flex-col relative w-full px-4 py-5 sm:px-6 sm:py-6 overflow-y-auto overscroll-y-contain">
        <div className="flex flex-col gap-5 sm:gap-6 max-w-[760px] mx-auto w-full min-w-0 [overflow-wrap:anywhere]">
          
          {messages.map((m,index) => {
            const isUser = m.role === 'user';
            const isExpenseRecorded = !isUser&&!m.isError&&m.actionType==='add_transaction'&&Boolean(m.transactionPayload);
            const isShoppingList = !isUser&&!m.isError&&m.actionType==='add_shopping'&&Boolean(m.shoppingPayload);

            return (
              <div key={m.id} data-message-role={m.role} className={`msg-in flex ${isUser ? 'justify-end' : 'items-start'}`}>
                
                <div className={isUser?'max-w-[88%] sm:max-w-[78%]':'flex flex-col gap-1 min-w-0 flex-1'}>
                  {!isUser&&<div className="flex items-center gap-2 text-[11px] text-[var(--terra-muted)] mb-1"><Sparkles size={14} className="text-[var(--terra-primary-text)]" aria-hidden="true"/><span className="font-medium">Terra</span><span className="tabular-nums">{m.timeStr}</span></div>}
                  <div className={`min-w-0 ${isUser?'px-3.5 py-2.5 rounded-2xl rounded-br-sm bg-[var(--terra-soft)] text-[var(--terra-ink)]':m.isError?'border-l-2 border-[var(--terra-danger-text)] pl-3 py-1 text-[var(--terra-ink)]':'text-[var(--terra-ink)]'}`}>
                    {/* Expense Recorded Rich Card */}
                    {!isUser && isExpenseRecorded && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-1.5 text-[var(--terra-primary-text)] text-xs font-bold mb-1">
                          <CheckCircle2 size={16} />
                          <span>Операция сохранена</span>
                        </div>
                        <AssistantMessageText text={m.text}/>
                      </div>
                    )}

                    {/* Shopping Checklist Rich Card */}
                    {!isUser && isShoppingList && (
                      <div className="space-y-2">
                        <div className="text-xs font-bold text-[var(--terra-primary-text)] font-headline mb-2">
                          Добавленные покупки
                        </div>
                        <div className="flex flex-col gap-1.5 mb-2">
                          {((m.shoppingPayload?.items && m.shoppingPayload.items.length > 0) 
                            ? m.shoppingPayload.items 
                            : shoppingItems.slice(0, 4)
                          ).map((item, idx) => {
                            const title = typeof item === 'string' ? item : item.title;
                            const isDbItem = shoppingItems.find(i => i.title.toLowerCase() === title.toLowerCase());
                            const isChecked = isDbItem ? isDbItem.completed : !!m.checkedShoppingItems?.[title];
                            
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  if (isDbItem) {
                                    toggleRealShoppingItem(title);
                                  } else {
                                    toggleShoppingCheck(m.id, title);
                                  }
                                }}
                                aria-pressed={Boolean(isChecked)}
                                className="flex min-h-[44px] items-center gap-2.5 px-2 py-2 rounded-lg border-b border-[var(--terra-border)] text-sm text-[var(--terra-ink)] text-left hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                              >
                                {isChecked ? (
                                  <CheckSquare size={16} className="text-[var(--terra-primary-text)] shrink-0" />
                                ) : (
                                  <Square size={16} className="text-[#74796e] shrink-0" />
                                )}{' '}
                                <span className={isChecked ? 'line-through text-[#74796e]' : ''}>
                                  {title} {typeof item !== 'string' && item.amount ? `(${item.amount} ${item.unit || 'шт'})` : ''}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Standard Text */}
                    {(!isExpenseRecorded && !isShoppingList) && (
                      isUser||m.isError
                        ? <p role={m.isError?'alert':undefined} className="text-[15px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</p>
                        : <AssistantMessageText text={m.text}/>
                    )}

                    {!isUser&&m.isError&&index===messages.length-1&&messages[index-1]?.role==='user'&&provider==='cloudflare'&&<button type="button" className="mt-2 min-h-[44px] px-3 rounded-lg border border-[var(--terra-border)] text-sm font-medium disabled:opacity-50" disabled={loading||!!grokProposal||!!editProposal} onClick={()=>void handleSend(messages[index-1].text,true)}>Повторить вопрос</button>}
                    {isUser&&<div className="text-[11px] text-[var(--terra-muted)] text-right mt-1 tabular-nums">{m.timeStr}</div>}
                  </div>
                </div>

              </div>
            );
          })}

          {messages.length===1&&messages[0].id.startsWith('welcome')&&!settings.privacyMode&&provider==='cloudflare'&&<div data-testid="terra-ai-starters" className="flex flex-wrap gap-2">
            {['Какие дела на неделе?','Покажи список покупок','Какой баланс?','Сколько потратил за этот месяц?'].map(question=><button type="button" key={question} onClick={()=>void handleSend(question)} disabled={loading||financialDataStatus!=='ready'} className="min-h-[44px] rounded-lg border border-[var(--terra-border)] px-3 py-2 text-left text-sm text-[var(--terra-ink)] hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50">{question}</button>)}
          </div>}
          {reconcileOffered&&onOpenReconciliation&&!settings.privacyMode&&<button type="button" className="self-start min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]" onClick={onOpenReconciliation}>Открыть сверку банковской выписки</button>}
          {loading&&<div role="status" aria-live="polite" className="flex gap-2 items-center text-sm text-[var(--terra-muted)] py-2"><span className="h-4 w-4 rounded-full border-2 border-[var(--terra-border)] border-t-[var(--terra-primary-text)] animate-spin motion-reduce:animate-none" aria-hidden="true"/><span>Готовлю ответ…</span></div>}
          <div ref={bottomRef} />
        </div>
      </main>

      {/* Voice Recording Overlay Modal */}
      {showVoiceOverlay && (
        <div className="absolute inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center md:p-4 animate-msg-in">
          <div {...voiceSurface} role="dialog" aria-modal="true" aria-label="Голосовой ввод" className="w-full max-w-lg max-h-full overflow-y-auto overscroll-contain bg-[var(--terra-surface)] border border-[var(--terra-border)] rounded-t-2xl md:rounded-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] flex flex-col items-center">
            
            <div className="w-14 h-14 rounded-full bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)] flex items-center justify-center mb-3">
              <Volume2 size={28} />
            </div>
            <p className="font-headline font-semibold text-base text-[var(--terra-ink)] mb-1">
              Голосовой ввод
            </p>
            {voiceActive&&<div data-voice-active className="warm-voice-bars" aria-hidden="true">{Array.from({length:8},(_,i)=><i key={i} style={{animationDelay:`${i*73}ms`,animationDuration:`${500+(i%4)*90}ms`}}/>)}</div>}
            <p role="status" className="text-xs text-[#4a4e4a] dark:text-stone-400 mb-6 text-center">
              {voiceActive?'Слушаем. Распознанный текст появится в поле сообщения.':'Ожидаем разрешение и запуск распознавания…'}
            </p>

            <div className="flex items-center gap-3 w-full">
              <button 
                type="button"
                onClick={closeVoiceModal} data-voice-cancel
                className="flex-1 min-h-[44px] py-3.5 px-4 rounded-xl bg-[#f0ece4] dark:bg-[#252528] text-[#4a4e4a] dark:text-stone-200 text-sm font-semibold hover:bg-[#eae6de] transition-colors cursor-pointer"
              >
                Отменить
              </button>
              <button 
                type="button"
                onClick={finishVoiceRecording} disabled={!voiceActive}
                className="flex-1 min-h-[44px] py-3.5 px-4 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 size={18} />
                <span>Завершить запись</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Input Bar (Scoped to Chat Modal) */}
      <footer data-testid="terra-ai-composer" className="relative w-full z-40 shrink-0 pb-[env(safe-area-inset-bottom,0px)] bg-[var(--terra-surface)] border-t border-[var(--terra-border)]">
        {awayFromBottom&&<button type="button" aria-label="К последнему сообщению" title="К последнему сообщению" onClick={jumpToLatest} className="absolute -top-14 right-4 sm:right-6 w-11 h-11 flex items-center justify-center rounded-full border border-[var(--terra-border)] bg-[var(--terra-surface)] text-[var(--terra-ink)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><ArrowDown size={20}/></button>}
        <div className="px-3 py-2 sm:px-6 sm:py-3 max-w-[808px] mx-auto">
          <form 
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-end gap-1 bg-[var(--terra-surface)] rounded-2xl p-1 border border-[var(--terra-border)] focus-within:border-[var(--terra-focus)]"
          >
            {/* Action Popover Menu for + Button */}
            <div className="relative">
              <button 
                type="button"
                ref={attachRef}
                onClick={() => setShowAttachMenu(prev => !prev)}
                aria-expanded={showAttachMenu} aria-controls={showAttachMenu?'terra-ai-attachments':undefined}
                aria-label="Дополнительные действия" 
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-[#4a4e4a] dark:text-stone-300 hover:text-[var(--terra-primary-text)] active:scale-95 transition-[color,background-color,border-color,box-shadow,transform] cursor-pointer"
              >
                <PlusCircle size={22} className={showAttachMenu ? 'rotate-45 text-[var(--terra-primary-text)] transition-transform' : 'transition-transform'} />
              </button>

              {showAttachMenu && (
                <div id="terra-ai-attachments" role="group" aria-label="Дополнительные действия" className="absolute bottom-14 left-0 bg-[var(--terra-surface)] border border-[var(--terra-border)] rounded-xl shadow-lg p-2 w-56 max-w-[calc(100vw-40px)] z-50 flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      attachRef.current?.focus();
                      setShowAttachMenu(false);
                      openVoiceModal();
                    }}
                    className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#2e3230] dark:text-stone-200 hover:bg-[#f0ece4] dark:hover:bg-white/10 transition-colors text-left cursor-pointer"
                  >
                    <Mic size={17} aria-hidden="true"/>
                    <span>Голосовой ввод / Запись</span>
                  </button>

                  <div className="px-3 py-2 text-xs text-[var(--terra-muted)]">Анализ файлов недоступен. Выписки можно импортировать в разделе «Бюджет».</div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setInput(previous=>previous.trim()?previous:'Добавь в список покупок: ');
                      textareaRef.current?.focus();
                    }}
                    className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#2e3230] dark:text-stone-200 hover:bg-[#f0ece4] dark:hover:bg-white/10 transition-colors text-left cursor-pointer"
                  >
                    <ShoppingCart size={17} aria-hidden="true"/>
                    <span>Быстрый список покупок</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 min-h-[44px] flex items-center py-2 px-1">
              <textarea 
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                aria-label="Сообщение ассистенту"
                placeholder="Спросите Terra"
                rows={1}
                className="w-full min-w-0 max-h-[132px] bg-transparent resize-none overflow-y-auto border-0 p-0 text-base sm:text-sm font-body text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] placeholder:opacity-100 focus:outline-none focus:ring-0 leading-relaxed"
              />
            </div>

            <button 
              type="submit"
              disabled={!input.trim() || loading || provider==='loading' || provider==='unavailable' || Boolean(grokProposal||editProposal)}
              aria-label="Отправить сообщение" 
              className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] active:scale-95 transition-[color,background-color,border-color,box-shadow,transform] cursor-pointer ${
                !input.trim() || loading ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              <ArrowUp size={20} />
            </button>
          </form>
        </div>
      </footer>

      <AnimatePresence>{clearHistoryOpen&&<ConfirmationModal owner="parent" key="clear-history" isOpen title="Очистить историю ИИ-чата?" message="Переписка текущего режима бюджета будет удалена только на этом устройстве. Другие режимы и финансовые данные не изменятся." confirmText="Очистить историю" onClose={()=>setClearHistoryOpen(false)} onConfirm={clearHistory}/>}
      {editProposal&&<ConfirmationModal owner="parent" key="edit-proposal" isOpen title="Подтвердите исправление операции"
        message={`${editProposal.before.date.slice(0,10)} · ${editProposal.before.amount.toLocaleString('ru-RU')} ₽ · ${editProposal.before.note}. ${editProposal.patch.category!==undefined?'Категория: '+(categories.find(c=>c.id===editProposal.before.category)?.label??editProposal.before.category)+' → '+(categories.find(c=>c.id===editProposal.patch.category)?.label??editProposal.patch.category)+'. ':''}${editProposal.patch.note!==undefined?'Описание: '+editProposal.before.note+' → '+editProposal.patch.note+'.':''} Сумма и дата не изменятся.`}
        isDestructive={false} confirmText="Сохранить исправление" onClose={()=>setEditProposal(null)}
        onConfirm={async()=>{
          const uid=user?.uid,owner=members.find(m=>m.userId===uid)?.id;
          const assertScope=()=>{if(!activeScopeRef.current||!uid||auth.currentUser?.uid!==uid||settings.privacyMode||financialDataStatus!=='ready')throw new Error('Область данных изменилась.');};
          assertScope();if(!familyId||!uid||!owner)throw new Error('Личный профиль недоступен');
          await commitAssistantEdit(familyId,uid,owner,editProposal,assertScope);
          assertScope();setMessages(prev=>[...prev,{id:'edited_'+Date.now(),role:'model',text:'Исправление операции подтверждено сервером. Сумма и дата остались прежними.',createdAt:Date.now(),timeStr:getCurrentFormattedTime()}]);setEditProposal(null);
        }}/>}
      {grokProposal&&<ConfirmationModal owner="parent" key="grok-proposal" isOpen title={grokProposal.output.actionType==='add_shopping'?'Добавить покупки?':grokProposal.output.actionType==='create_event'?'Создать событие?':'Добавить операцию?'} message="Проверьте данные. Изменения вступят в силу только после сохранения."
        details={<div data-testid="terra-ai-proposal-details" className="rounded-xl border border-[var(--terra-border)] p-3 text-sm text-[var(--terra-ink)]">
          {grokProposal.output.shoppingPayload?.items?.length?<ul className="divide-y divide-[var(--terra-border)]">{grokProposal.output.shoppingPayload.items.map((item,i)=><li key={i} className="flex items-start gap-3 justify-between py-2"><span className="min-w-0 break-words">{item.title}</span><span className="shrink-0 text-[var(--terra-muted)] tabular-nums">{item.amount} {item.unit}</span></li>)}</ul>:
           <p className="whitespace-pre-wrap break-words leading-relaxed">{grokProposal.description}</p>}
        </div>}
        isDestructive={false} confirmText="Сохранить" onClose={()=>setGrokProposal(null)}
        onConfirm={async()=>{
          if(!activeScopeRef.current)throw new Error('Аккаунт изменился');
          await executeAssistantAction(grokProposal.output,grokProposal.id);
          if(!activeScopeRef.current)return;
          if(entryMode)onConfirmedAction?.();
          const output=grokProposal.output;
          setMessages(prev=>[...prev,{id:'confirmed_'+grokProposal.id,role:'model',text:'Сохранено: '+grokProposal.description,actionType:output.actionType,shoppingPayload:output.shoppingPayload,eventPayload:output.eventPayload,transactionPayload:output.transactionPayload,createdAt:Date.now(),timeStr:getCurrentFormattedTime()}]);
          setGrokProposal(null);
        }}/>}</AnimatePresence>

    </div>
  );
};

export default AIChat;
