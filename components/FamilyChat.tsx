import {TerraSearchField} from './TerraFields';
import { Search, ArrowDown, ArrowLeft, ArrowRight, Send, Receipt, Tag, CheckCheck, X } from 'lucide-react';
import {SolisChromeContext} from './SolisHeader';
import {TerraNotificationButton,TerraSettingsButton} from './TerraIconButton';
import { ICON_ACTION } from './filterUiTokens';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {createPortal} from 'react-dom';
import {motion} from 'framer-motion';
import {useModalSurface} from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import {useModalBackHandler} from '../hooks/useModalBackHandler';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import './solisFamily.css';
import {NoOrphanMoney} from './NoOrphanMoney';
import {useSolisFamilyEntry} from '../hooks/useSolisFamilyEntry';
import {formatBudgetMoney} from '../utils/budgetFinancialMath';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { subscribeToWorkspaceCollection, addItem, setChatHeart } from '../utils/db';
import { triggerHaptic } from '../utils/haptics';
import { toast } from 'sonner';
import { isOwnChatMessage, chatMessageTime, shouldFollowChat, filterChatMessages } from '../utils/familyWorkspace';
import { useVirtualMessageList, CHAT_VIRTUALIZATION_THRESHOLD } from '../hooks/useVirtualMessageList';

export interface ChatMessage {
  id: string;
  topicId?: string;
  text: string;
  userId: string;
  userName: string;
  timestamp: number;
  type?: 'text' | 'system' | 'receipt';
  receiptData?: {
    amount: number;
    category: string;
    merchant: string;
    date: string;
    items?: { name: string; price: number }[];
  };
  reactions?: Record<string, number>;
  userReacted?: Record<string, boolean>;
  heartUsers?: string[];
}

export interface TopicItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  time: string;
  lastMessage: string;
}

const INITIAL_TOPICS: TopicItem[] = [
  { id: 'general', title: 'Общий семейный чат', subtitle: 'Сообщения семьи', icon: 'СБ', time: '', lastMessage: 'Пока нет сообщений' }
];

const INITIAL_MESSAGES_MAP: Record<string, ChatMessage[]> = { general: [] };

const receiptMoney=(value:unknown,privacy:boolean,currency:string)=>privacy?'•••':typeof value==='number'&&Number.isFinite(value)?currency==='₽'?<NoOrphanMoney formatted={formatBudgetMoney(value)}/>: `${formatBudgetMoney(value)} ${currency}`:'Не указана';
type ReceiptSelection={scope:string;id:string;open:boolean};
type ReceiptDialogSelection=ReceiptSelection&{receipt:NonNullable<ChatMessage['receiptData']>};
function ReceiptDetailsDialog({selection,privacy,currency,onClose,onExited}:{selection:ReceiptDialogSelection;privacy:boolean;currency:string;onClose:()=>void;onExited:()=>void}){
 const {open,receipt}=selection;
 const surface=useModalSurface(onClose,{enabled:open,initialSelector:'[aria-label="Закрыть детали чека"]'});
 useBodyScrollLock(open);useModalBackHandler(open,onClose);
 const pose=useSolisModalMotion(open,onExited,surface.ref);
 if(!open&&pose.reduced)return null;
 return createPortal(<div data-solis-portal="true" data-solis-chat-receipt-dialog data-present={open?'true':'false'} aria-hidden={!open||undefined} style={!open?{pointerEvents:'none'}:undefined} className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center p-0 sm:p-4">
  <motion.div aria-hidden="true" className="solis-overlay-scrim absolute inset-0" initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={open?onClose:undefined}/>
  <motion.div {...surface} role={open?'dialog':undefined} aria-modal={open?'true':undefined} aria-label={open?'Детали чека':undefined} aria-hidden={!open||undefined} initial={pose.reduced?false:pose.closedPose} animate={pose.panel} style={pose.closedHeight?{height:pose.closedHeight}:undefined} className="solis-chat-receipt-panel relative w-full max-w-md max-h-[90dvh] overflow-y-auto solis-surface">
   {open&&<><header><span className="solis-family-integration-icon"><Receipt size={21}/></span><div><h2>Детали чека</h2><p>Данные прикреплённого сообщения</p></div><button type="button" className="solis-action-quiet" aria-label="Закрыть детали чека" onClick={onClose}><X size={20}/></button></header>
    <dl className="solis-family-details"><div className="solis-family-detail"><dt>Сумма покупки</dt><dd data-solis-receipt-amount>{receiptMoney(receipt.amount,privacy,currency)}</dd></div><div className="solis-family-detail"><dt>Категория</dt><dd>{receipt.category}</dd></div><div className="solis-family-detail"><dt>Дата и время</dt><dd>{receipt.date}</dd></div></dl>
    <button type="button" className="solis-action-primary" onClick={onClose}>Понятно</button></>}
  </motion.div>
 </div>,document.body);
}


export default function FamilyChat({active=true,entryKey='chat',sectionMotion=false,onOpenSettings,onOpenNotifications}:{active?:boolean;entryKey?:string;sectionMotion?:boolean;onOpenSettings?:()=>void;onOpenNotifications?:()=>void}) {
 const externalChrome=React.useContext(SolisChromeContext);
 const entry=useSolisFamilyEntry(entryKey,active,sectionMotion,false);
  const { user, familyId } = useAuth();
  const {familyWorkspace,settings,settingsReady} = useData();
  const members=familyWorkspace.members;
  const privacy=!settingsReady||Boolean(settings.privacyMode);
  const activeRef=useRef(active);activeRef.current=active;

  const [topics, setTopics] = useState<TopicItem[]>(INITIAL_TOPICS);
  const [activeTopicId, setActiveTopicId] = useState<string>('general');
  const [messagesMap, setMessagesMap] = useState<Record<string, ChatMessage[]>>(INITIAL_MESSAGES_MAP);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const scope=familyId&&user?.uid?`${familyId}:${user.uid}`:null;
  const currentScopeRef=useRef(scope);
  currentScopeRef.current=scope;
  const [openedScope,setOpenedScope]=useState<string|null>(null);
  const [loadedScope,setLoadedScope]=useState<string|null>(null);
  const [loadError,setLoadError]=useState(false);
  const [chatStale,setChatStale]=useState(false);
  const [chatPending,setChatPending]=useState(false);
  const [chatRetry,setChatRetry]=useState(0);
  const retryAfter=useRef(0);
  const retryChat=()=>{if(Date.now()<retryAfter.current){toast.info('Повторная проверка временно недоступна');return;}retryAfter.current=Date.now()+10000;setChatRetry(n=>n+1);};
  const followChat=useRef(true);
  const [nearEnd,setNearEnd]=useState(true);
  const pendingHearts=useRef(new Set<string>());
  const sendingRef=useRef(false);
  const [heartBusy,setHeartBusy]=useState<string[]>([]);
  useEffect(()=>{if(active&&scope)setOpenedScope(scope);},[active,scope]);
  
  // UI states
  // Keep unsent text separate for each topic and account/family scope.
  const [drafts, setDrafts] = useState<Map<string,string>>(() => new Map());
  const draftKey=JSON.stringify([scope,activeTopicId]);
  const inputText=drafts.get(draftKey)??'';
  const activeTopicRef=useRef(activeTopicId);
  activeTopicRef.current=activeTopicId;
  const setInputText=(text:string)=>setDrafts(prev=>{
    const next=new Map(prev);
    if(text)next.set(draftKey,text);else next.delete(draftKey);
    return next;
  });
  const composerRef=useRef<HTMLTextAreaElement>(null),sendButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{const el=composerRef.current;if(el){el.style.height='auto';el.style.height=Math.min(el.scrollHeight,128)+'px';}},[inputText]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const searchingRef=useRef(isSearching);searchingRef.current=isSearching;
  const heartFocus=useRef<{scope:string;topicId:string;row:HTMLElement;button:HTMLButtonElement;id:string}|null>(null);
  const searchTrigger=useRef<HTMLButtonElement>(null);
  const beforeSearch=useRef<{top:number;follow:boolean}|null>(null);
  const restoreSearch=useRef<{top:number;follow:boolean}|null>(null);
  const [receiptDialog,setReceiptDialog]=useState<ReceiptSelection|null>(null);
  useEffect(()=>{if(!active)setReceiptDialog(null);},[active]);
  
  // Mobile View Navigation State: 'list' (topic folders) vs 'chat' (active conversation)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('chat');

  const messagesContainerRef = useRef<HTMLDivElement>(null);

  const visibleTopics=scope&&loadedScope===scope?topics:INITIAL_TOPICS;
  const activeTopic=visibleTopics.find(t=>t.id===activeTopicId)||visibleTopics[0];
  const currentMessages = loadedScope===scope?(messagesMap[activeTopicId] || []):[];
  const selectedReceipt=active&&!loadError&&!chatStale&&!chatPending&&loadedScope===scope&&receiptDialog&&receiptDialog.scope===scope?currentMessages.find(message=>message.id===receiptDialog.id&&message.type==='receipt')?.receiptData:undefined;
  const visibleReceipt=receiptDialog&&selectedReceipt?{...receiptDialog,receipt:selectedReceipt}:null;
  useEffect(()=>{if(receiptDialog&&(!active||receiptDialog.scope!==scope||loadedScope===scope&&!selectedReceipt))setReceiptDialog(null);},[active,scope,loadedScope,receiptDialog,selectedReceipt]);

  const jumpToLatest=()=>{
    const el=messagesContainerRef.current;
    followChat.current=true;setNearEnd(true);
    if(el)el.scrollTop=el.scrollHeight;
  };
  const closeSearch=()=>{
    restoreSearch.current=beforeSearch.current;
    beforeSearch.current=null;
    setSearchQuery('');setIsSearching(false);
    searchTrigger.current?.focus({preventScroll:true});
  };
  const toggleSearch=()=>{
    if(isSearching){closeSearch();return;}
    beforeSearch.current={top:messagesContainerRef.current?.scrollTop||0,follow:followChat.current};
    setSearchQuery('');setIsSearching(true);
  };
  // Search restores the prior reading position; arriving messages never interrupt a search.
  useLayoutEffect(()=>{
    const el=messagesContainerRef.current;
    if(!el||!active)return;
    if(isSearching){el.scrollTop=0;return;}
    const previous=restoreSearch.current;
    if(previous){
      restoreSearch.current=null;followChat.current=previous.follow;
      el.scrollTop=previous.follow?el.scrollHeight:previous.top;
      setNearEnd(shouldFollowChat(el.scrollHeight,el.clientHeight,el.scrollTop));
    }
  },[active,isSearching,searchQuery]);
  useEffect(()=>{
    const el=messagesContainerRef.current;
    if(active&&!isSearching&&followChat.current&&el){
      el.scrollTop=el.scrollHeight;setNearEnd(true);
    }
  },[active,activeTopicId,currentMessages.length,mobileView,isSearching]);

  // Keep each message in its own topic. Empty snapshots must clear stale messages.
  useEffect(()=>{setDrafts(new Map());setSearchQuery('');setIsSearching(false);setActiveTopicId('general');setMobileView('chat');setReceiptDialog(null);sendingRef.current=false;setIsSendingMessage(false);pendingHearts.current.clear();setHeartBusy([]);heartFocus.current=null;beforeSearch.current=null;restoreSearch.current=null;followChat.current=true;setNearEnd(true);},[scope]);
  useEffect(() => {
    setMessagesMap({ general: [] });setTopics(INITIAL_TOPICS);
    setLoadedScope(null);setLoadError(false);setChatStale(false);setChatPending(false);
    if (!familyId||!scope||openedScope!==scope) return;
    let activeSubscription=true;
    const unsub = subscribeToWorkspaceCollection(familyId, 'chat', (data,metadata) => {
      if(!activeSubscription)return;
      setChatStale(metadata.fromCache);setChatPending(metadata.hasPendingWrites);
      if(metadata.fromCache||metadata.hasPendingWrites)return;
      setLoadedScope(scope);setLoadError(false);
      const grouped: Record<string, ChatMessage[]> = { general: [] };
      if (Array.isArray(data)) {
        for (const message of data as ChatMessage[]) {
          const topicId = message.topicId || 'general';
          (grouped[topicId] ||= []).push(message);
        }
      }
      for (const messages of Object.values(grouped)) {
        messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      }
      setMessagesMap(grouped);
      setTopics(prev => {
        const known = new Set(prev.map(topic => topic.id));
        const discovered = Object.keys(grouped).filter(id => !known.has(id)).map(id => ({
          id,
          title: id === 'shopping' ? 'Покупки' : id === 'weekend' ? 'Выходные' : `Тема ${id}`,
          subtitle: 'Сообщения семьи',
          icon: '💬',
          time: '',
          lastMessage: 'История сообщений'
        }));
        return discovered.length ? [...prev, ...discovered] : prev;
      });
    },error=>{if(activeSubscription){setLoadError(true);setChatPending(false);setLoadedScope(null);setMessagesMap(INITIAL_MESSAGES_MAP);setTopics(INITIAL_TOPICS);setReceiptDialog(null);if(/quota|resource.exhausted|429/i.test(error.message))retryAfter.current=Date.now()+300000;}});
    return () => {activeSubscription=false;unsub();};
  }, [familyId,scope,openedScope,chatRetry]);

  // Topic Switcher
  const handleSelectTopic = (topicId: string) => {
    triggerHaptic('light');
    followChat.current=true;setNearEnd(true);beforeSearch.current=null;restoreSearch.current=null;
    setActiveTopicId(topicId);
    setMobileView('chat');
    setIsSearching(false);
    setSearchQuery('');
  };

  // Send only confirmed messages; retain the draft when saving fails.
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const rawDraft=inputText;
    const text = rawDraft.trim();
    if (!active||!text || sendingRef.current || loadError || chatStale || chatPending || (scope&&loadedScope!==scope)) return;
    if (!familyId || !user) {
      toast.error('Для отправки сообщений войдите в семейное пространство');
      return;
    }

    // A real focused submit button is about to become disabled. Retain the
    // keyboard owner in the existing editable composer, not the document body.
    if(document.activeElement===sendButton.current)composerRef.current?.focus({preventScroll:true});
    sendingRef.current=true;setIsSendingMessage(true);
    const topicId = activeTopicId;
    const newMsg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      topicId,
      text,
      userId: user.uid,
      userName: members.find(m=>m.userId===user.uid)?.name || user.displayName || 'Участник семьи',
      timestamp: Date.now(),
      type: 'text'
    };
    try {
      await addItem(familyId, 'chat', newMsg);
      if(currentScopeRef.current!==scope)return;
      triggerHaptic('medium');
      // An acknowledgement must not clear a draft or interrupt search in another topic.
      if(activeRef.current&&activeTopicRef.current===topicId&&!searchingRef.current&&followChat.current)jumpToLatest();
      setDrafts(prev=>{
        if(prev.get(draftKey)!==rawDraft)return prev;
        const next=new Map(prev);next.delete(draftKey);return next;
      });
      setTopics(prev => prev.map(t => t.id === topicId ? {
        ...t,
        time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        lastMessage: `Вы: ${text}`
      } : t));
    } catch (err) {
      console.error('Failed to send chat message:', err);
      if(currentScopeRef.current===scope)toast.error('Сообщение не отправлено. Повторите попытку.');
    } finally {
      if(currentScopeRef.current===scope){sendingRef.current=false;setIsSendingMessage(false);}
    }
  };

  // Shared, per-account heart reactions. No local-only mutation of message counts.
  const handleToggleReaction=async(msg:ChatMessage,source:HTMLButtonElement)=>{
    if(!active||!familyId||!user?.uid||loadedScope!==scope||loadError||chatStale||chatPending||pendingHearts.current.has(msg.id))return;
    if(document.activeElement===source&&scope){
      const row=source.closest<HTMLElement>('[data-chat-message-id]');
      if(row?.isConnected&&!row.closest('[inert]')){heartFocus.current={scope,topicId:activeTopicId,row,button:source,id:msg.id};row.focus({preventScroll:true});}
    }
    pendingHearts.current.add(msg.id);setHeartBusy(prev=>[...prev,msg.id]);
    try{
      await setChatHeart(familyId,msg.id,user.uid,!(msg.heartUsers||[]).includes(user.uid));
      if(currentScopeRef.current===scope)triggerHaptic('selection');
    }catch{if(currentScopeRef.current===scope)toast.error('Не удалось сохранить реакцию');}
    finally{if(currentScopeRef.current===scope){pendingHearts.current.delete(msg.id);setHeartBusy(prev=>prev.filter(id=>id!==msg.id));}}
  };

  useLayoutEffect(()=>{
    const hold=heartFocus.current;if(!hold)return;
    if(!active||hold.scope!==scope||hold.topicId!==activeTopicId||!hold.row.isConnected||loadError||chatStale){heartFocus.current=null;return;}
    if(document.activeElement!==hold.row&&document.activeElement!==document.body){heartFocus.current=null;return;}
    if(heartBusy.includes(hold.id)||chatPending)return;
    heartFocus.current=null;
    if(hold.button.isConnected&&hold.row.contains(hold.button)&&!hold.button.disabled&&!hold.button.closest('[inert]')&&hold.button.getClientRects().length)hold.button.focus({preventScroll:true});
  });

  const filteredMessages=privacy&&isSearching?filterChatMessages(currentMessages.map(message=>message.type==='receipt'?{...message,text:'Прикреплённый чек'}:message),searchQuery,isSearching):filterChatMessages(currentMessages,searchQuery,isSearching);

  // Dynamic virtualization: activates when exceeding 500 records
  const {
    isVirtual,
    virtualItems,
    topSpacerHeight,
    bottomSpacerHeight
  } = useVirtualMessageList({
    itemCount: filteredMessages.length,
    containerRef: messagesContainerRef,
    threshold: CHAT_VIRTUALIZATION_THRESHOLD
  });

  return (
    <div data-warm-family-chat="true" data-solis-family-view="chat" data-family-active={active?'true':'false'} ref={entry.ref} data-family-section-enter={entry.sectionEnter?'true':'false'} className="w-full h-full flex-1 flex bg-[var(--terra-canvas)] dark:bg-[var(--terra-canvas)] text-on-surface dark:text-white font-body antialiased relative rounded-none md:rounded-2xl overflow-hidden border-0 md:border md:border-[var(--terra-border)] dark:md:border-white/10 min-h-0">
      
      {/* LEFT COLUMN: CHAT FOLDERS / TOPICS LIST (Always visible on desktop md+, toggleable on mobile) */}
      <aside className={`w-full md:w-[216px] xl:w-[280px] border-r border-outline-variant/30 bg-[var(--terra-soft)] dark:bg-[var(--terra-surface)] flex-col shrink-0 h-full ${
        mobileView === 'list' ? 'flex' : 'hidden md:flex'
      }`}>
        {/* Sidebar Header */}
        <header data-terra-mobile-header className="min-h-[60px] px-3 border-b border-[var(--terra-border)] dark:border-white/10 flex items-center justify-between shrink-0 bg-[var(--terra-canvas)] dark:bg-[var(--terra-canvas)]">
          <div>
            <h1 className="font-headline font-bold text-xl tracking-tight text-[var(--terra-ink)] dark:text-white">Семейные беседы</h1>
            <p className="text-[11.5px] font-body text-on-surface-variant dark:text-stone-400 flex items-center gap-1.5 mt-0.5">
              <span>{familyWorkspace.membersStatus==='ready'?`${members.length} участников семьи`:'Профили не подтверждены'}</span>
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">{!externalChrome&&onOpenNotifications&&<TerraNotificationButton onClick={onOpenNotifications} mobileOnly/>}{!externalChrome&&onOpenSettings&&<TerraSettingsButton onClick={onOpenSettings} mobileOnly/>}</div>
        </header>

        {/* Topics List */}
        <div data-testid="chat-topics-scroll-container" className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-2 space-y-1.5 custom-scrollbar pb-4 md:pb-2">
          {visibleTopics.map(t => {
            const isActive = t.id === activeTopicId;
            const latest=scope&&loadedScope===scope?messagesMap[t.id]?.at(-1):undefined;
            return (
              <button
                key={t.id}
                data-solis-chat-topic={t.id}
                type="button"
                onClick={() => handleSelectTopic(t.id)}
                aria-pressed={isActive}
                className={`w-full min-h-[64px] p-2.5 rounded-xl text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                  isActive 
                    ? 'bg-[var(--terra-primary-soft)] border border-[var(--terra-border)]' 
                    : 'hover:bg-surface-container/60 dark:hover:bg-white/5 border border-transparent'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-headline font-semibold text-sm shrink-0 shadow-[0_2px_8px_rgba(74,124,89,0.15)]">
                  {t.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className={`font-headline text-sm truncate ${isActive ? 'font-bold text-on-surface dark:text-white' : 'font-semibold text-on-surface/90 dark:text-stone-300'}`}>
                      {t.title}
                    </span>
                    <span className="text-[10.5px] font-body text-on-surface-variant dark:text-stone-400 shrink-0 ml-1">{t.time}</span>
                  </div>
                  <p className="text-xs font-body text-on-surface-variant dark:text-stone-400 truncate mt-0.5">
                    {scope&&loadedScope!==scope?(loadError?'Недоступно':'Загрузка…'):latest?.type==='receipt'?'Прикреплённый чек':latest?.text??t.lastMessage}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* RIGHT COLUMN: ACTIVE CHAT FEED (Always visible on desktop md+, toggleable on mobile) */}
      <section className={`flex-1 min-h-0 flex-col h-full bg-[var(--terra-canvas)] dark:bg-[var(--terra-canvas)] min-w-0 relative ${
        mobileView === 'chat' ? 'flex' : 'hidden md:flex'
      }`}>
        
        {/* Chat Header */}
        <header data-terra-mobile-header className="sticky top-0 w-full z-40 bg-[var(--terra-canvas)] dark:bg-[var(--terra-canvas)] border-b border-[var(--terra-border)] dark:border-white/10 shrink-0">
          <div className="min-h-[60px] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {/* Back Button for Mobile View */}
              <button 
                type="button"
                aria-label="К спискам чатов" 
                onClick={() => setMobileView('list')}
                className={ICON_ACTION+" md:hidden -ml-1 text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]"}
              >
                <ArrowLeft size={20} aria-hidden="true"/>
              </button>

              <div className="hidden sm:flex w-10 h-10 rounded-full bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)] items-center justify-center font-semibold text-sm shrink-0">
                {activeTopic.icon}
              </div>

              <div className="flex flex-col min-w-0 flex-1">
                <h2 className="text-[15px] font-headline font-semibold text-on-surface dark:text-white truncate leading-snug">
                  {activeTopic.id==='general'?'Семейный чат':activeTopic.title}
                </h2>
                <p className="text-[11.5px] font-body text-on-surface-variant dark:text-stone-400 truncate leading-none mt-0.5">
                  {activeTopic.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button type="button" ref={searchTrigger} aria-label="Поиск" aria-expanded={isSearching}
                aria-controls="chat-search" onClick={toggleSearch}
                className={ICON_ACTION+" text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]"}>
                <Search size={20} aria-hidden="true"/>
              </button>

              {!externalChrome&&onOpenNotifications&&<TerraNotificationButton onClick={onOpenNotifications} mobileOnly/>}{!externalChrome&&onOpenSettings&&<TerraSettingsButton onClick={onOpenSettings} mobileOnly/>}
            </div>

          </div>

          {/* Collapsible Search Bar */}
          {isSearching && (
            <div id="chat-search" className="px-3 py-2 bg-[var(--terra-surface)] border-t border-[var(--terra-border)] flex items-center gap-2">
              <TerraSearchField label="Поиск по сообщениям" value={searchQuery} onValueChange={setSearchQuery}
                placeholder="Поиск по сообщениям..." clearLabel="Очистить поиск сообщений" className="flex-1"
                onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeSearch();}}} autoFocus/>
              <button 
                type="button"
                onClick={closeSearch}
                className="min-h-[44px] min-w-[44px] text-sm font-semibold text-[var(--terra-muted)] hover:text-[var(--terra-ink)] px-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
              >
                Закрыть
              </button>
            </div>
          )}
        </header>

        {/* Messages Feed */}
        <main className="relative flex-1 min-h-0 flex flex-col w-full bg-[var(--terra-canvas)] overflow-hidden">
          <div 
            ref={messagesContainerRef}
            onScroll={e=>{if(isSearching)return;const el=e.currentTarget;const following=shouldFollowChat(el.scrollHeight,el.clientHeight,el.scrollTop);followChat.current=following;setNearEnd(following);}}
            data-testid="chat-messages-scroll-container"
            className="px-3 md:px-6 py-2 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y flex flex-col gap-2 min-h-0 custom-scrollbar"
          >
            {(loadError||chatStale)&&<div role="status" className="rounded-xl p-3 bg-[var(--terra-soft)] text-sm text-[var(--terra-ink)]">{loadError?'Не удалось обновить сообщения':'Сообщения не подтверждены сервером'}. <button type="button" onClick={retryChat} className="min-h-[44px] px-3 text-[var(--terra-primary-text)] font-semibold">Повторить загрузку</button></div>}
            {(chatPending||isSendingMessage)&&<div role="status" data-solis-chat-pending className="text-xs text-[var(--terra-muted)] px-3 py-2">Ожидается подтверждение сервера</div>}
            {/* Date Separator */}
            <div className="flex shrink-0 items-center justify-center my-1">
              <div className="px-3 py-1 text-[var(--terra-muted)] text-xs font-medium flex items-center gap-1.5">
                <span>{isSearching&&searchQuery.trim()?'Результаты поиска':'История сообщений'}</span>
                {(isVirtual||(isSearching&&searchQuery.trim())) && (
                  <span className="text-[10.5px] bg-[#4A7C59]/15 text-[var(--terra-primary)] dark:text-emerald-400 font-bold px-1.5 py-0.5 rounded-full" aria-label="Количество найденных сообщений">
                    {filteredMessages.length} сообщ.
                  </span>
                )}
              </div>
            </div>

            {topSpacerHeight > 0 && (
              <div className="shrink-0" style={{ height: topSpacerHeight }} aria-hidden="true" />
            )}

            {virtualItems.map(({ index }) => {
              const msg = filteredMessages[index];
              if (!msg) return null;

              const isMe = isOwnChatMessage(msg,user?.uid);

              if (msg.type === 'system') {
                return (
                  <div key={msg.id} className="flex items-center justify-center my-1">
                    <span className="text-xs font-medium text-on-surface-variant dark:text-stone-400 bg-surface-container-low dark:bg-white/5 px-3 py-1 rounded-full">
                      {msg.text}
                    </span>
                  </div>
                );
              }

              if (msg.type === 'receipt' && msg.receiptData) {
                return (
                  <div key={msg.id} data-chat-message-id={msg.id} className="flex items-start gap-2.5 max-w-[90%]">
                    <div className="w-9 h-9 rounded-full bg-[#e8a598] text-[#5c241a] font-headline font-bold text-sm flex items-center justify-center shrink-0 shadow-sm">
                      {(msg.userName||'Участник').charAt(0).toUpperCase()}
                    </div>
                    <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1">
                        <span className="font-headline font-semibold text-[13px] text-on-surface dark:text-white">{msg.userName}</span>
                        <span className="text-xs font-body text-[var(--terra-muted)]">
                          {chatMessageTime(msg.timestamp)}
                        </span>
                      </div>

                      <div data-solis-chat-receipt className="bg-surface-container-low dark:bg-[var(--terra-surface)] rounded-xl p-3.5 shadow-sm flex flex-col gap-2.5 border border-outline-variant/20 dark:border-white/10">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-primary-fixed dark:bg-emerald-950 flex items-center justify-center shrink-0 text-primary dark:text-emerald-400">
                              <Receipt size={20} aria-hidden="true"/>
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-body font-medium text-on-surface-variant dark:text-stone-300">Чек в сообщении</p>
                              <p data-solis-receipt-amount className="text-base font-headline font-bold text-on-surface dark:text-white leading-tight mt-0.5">
                                {receiptMoney(msg.receiptData.amount,privacy,settings.currency||'₽')}
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] font-body font-semibold px-2 py-0.5 rounded-full bg-tertiary-fixed dark:bg-amber-950/60 text-on-tertiary-fixed dark:text-amber-300 shrink-0">
                            Прикреплён
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-2 bg-surface-container/60 dark:bg-white/5 -mx-3.5 -mb-3.5 px-3.5 py-2.5 rounded-b-xl border-t border-surface-variant/30 dark:border-white/5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Tag size={17} aria-hidden="true" className="shrink-0 text-[var(--solis-gold)]"/>
                            <span className="text-xs font-body text-on-surface-variant dark:text-stone-300 truncate">
                              Категория: {msg.receiptData.category}
                            </span>
                          </div>
                          <button 
                            type="button" disabled={!active||loadError||chatStale||chatPending||loadedScope!==scope}
                            onClick={() => {
                              if(!active||!scope||loadedScope!==scope||loadError||chatStale||chatPending)return;
                              setReceiptDialog({scope,id:msg.id,open:true});
                              triggerHaptic('light');
                            }}
                            className="solis-action-quiet min-h-[44px] shrink-0"
                          >
                            <span>Детали</span>
                            <ArrowRight size={15} aria-hidden="true" className="shrink-0"/>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              if (!isMe) {
                return (
                  <div key={msg.id} data-chat-message-id={msg.id} data-chat-direction="received" tabIndex={-1} className="flex shrink-0 items-start gap-2 max-w-[96%]">
                    <div className="w-9 h-9 rounded-full bg-[#e8a598] text-[#5c241a] font-headline font-bold text-sm flex items-center justify-center shrink-0 shadow-sm">
                      {(msg.userName||'Участник').charAt(0).toUpperCase()}
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div data-chat-message-heading className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1">
                        <span className="font-headline font-semibold text-[13px] text-on-surface dark:text-white">{msg.userName}</span>
                        <span className="text-xs font-body text-[var(--terra-muted)]">
                          {chatMessageTime(msg.timestamp)}
                        </span>
                      </div>

                      <div data-chat-message-body className="flex items-center gap-1 min-w-0">
                        <div data-chat-bubble className="min-w-0 bg-[var(--terra-surface)] border border-[var(--terra-border)] px-3 py-2 break-words [overflow-wrap:anywhere] whitespace-pre-wrap rounded-2xl rounded-tl-sm text-on-surface dark:text-stone-100 text-sm sm:text-base leading-relaxed font-body">
                          <span data-testid="chat-message-text">{msg.text}</span>
                          {!!msg.reactions?.['❤️']&&<span className="block text-xs text-[var(--terra-muted)]">Старые реакции: {msg.reactions['❤️']}</span>}
                        </div>
                        <button type="button" data-solis-chat-heart aria-label="Реакция сердце" aria-pressed={Boolean(user?.uid&&msg.heartUsers?.includes(user.uid))}
                          aria-busy={heartBusy.includes(msg.id)} disabled={!active||!user||loadError||chatStale||chatPending||loadedScope!==scope||heartBusy.includes(msg.id)} onClick={event=>void handleToggleReaction(msg,event.currentTarget)}
                          className="terra-action-quiet min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg px-1 text-xs disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
                          <span data-chat-reaction-paint className={'min-w-7 h-7 px-1 flex items-center justify-center gap-0.5 rounded-lg tabular-nums '+(user?.uid&&msg.heartUsers?.includes(user.uid)?'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)] font-semibold':'text-[var(--terra-muted)]')}>♥ {(msg.heartUsers||[]).length||''}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} data-chat-message-id={msg.id} data-chat-direction="sent" className="flex shrink-0 flex-col items-end gap-0.5 self-end max-w-[88%] ml-auto">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1">
                    <span className="text-xs font-body text-[var(--terra-muted)]">
                      {chatMessageTime(msg.timestamp)}
                    </span>
                    <span className="font-headline font-semibold text-[13px] text-on-surface dark:text-white">Вы</span>
                  </div>

                  <div className="bg-[var(--terra-primary-soft)] text-[var(--terra-ink)] px-3 py-2 break-words [overflow-wrap:anywhere] whitespace-pre-wrap rounded-2xl rounded-tr-sm text-sm sm:text-base leading-relaxed font-body font-medium">
                    <span data-testid="chat-message-text">{msg.text}</span>
                  </div>
                  {!!msg.heartUsers?.length&&<span className="text-xs text-graphite-muted dark:text-gray-400">♥ {msg.heartUsers.length}</span>}

                  <div className="flex items-center gap-1 pr-1 text-[11px] text-on-surface-variant dark:text-stone-400 font-body">
                    <CheckCheck size={15} aria-hidden="true" className="shrink-0 text-[var(--solis-primary)]"/>
                    <span>Отправлено</span>
                  </div>
                </div>
              );
            })}

            {filteredMessages.length === 0 && (
              <div className="text-center text-sm text-on-surface-variant dark:text-stone-400 py-8 px-4">
                {loadError?'Не удалось загрузить сообщения. Проверьте подключение.':scope&&loadedScope!==scope?'Загрузка сообщений…':searchQuery.trim()?'Ничего не найдено.':'Здесь пока нет сообщений. Напишите первое сообщение семье.'}
              </div>
            )}

            {bottomSpacerHeight > 0 && (
              <div className="shrink-0" style={{ height: bottomSpacerHeight }} aria-hidden="true" />
            )}
          </div>
          {!isSearching&&!nearEnd&&currentMessages.length>0&&<button type="button" aria-label="К последним сообщениям" onClick={jumpToLatest}
            className={ICON_ACTION+" absolute bottom-3 right-4 z-10 border border-[var(--terra-border)] bg-[var(--terra-surface)] text-[var(--terra-primary-text)] shadow-sm"}>
            <ArrowDown size={20} aria-hidden="true"/>
          </button>}
        </main>

        {/* Composer Bar */}
        <footer className="shrink-0 bg-surface-container-lowest dark:bg-[var(--terra-surface)] border-t border-[var(--terra-border)] pb-1 md:pb-2">
          <form data-solis-chat-composer className="p-2 sm:p-3 flex items-end gap-1.5 sm:gap-2" onSubmit={handleSendMessage}>
            <div className="flex-1 min-w-0 bg-[var(--terra-surface)] rounded-xl border border-[var(--terra-control-border)] px-3 py-1 flex items-center focus-within:ring-2 focus-within:ring-[var(--terra-focus)]">
              <textarea ref={composerRef} rows={1} value={inputText}
                onChange={e=>setInputText(e.target.value)}
                onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229&&!window.matchMedia('(pointer:coarse)').matches){e.preventDefault();void handleSendMessage();}}}
                placeholder="Сообщение семье..." aria-label="Сообщение семье"
                className="w-full min-w-0 min-h-[44px] resize-none max-h-32 overflow-y-auto bg-transparent text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus:outline-none font-body leading-normal py-2"/>
            </div>

            <button 
              type="submit" ref={sendButton}
              aria-label="Отправить сообщение" aria-busy={isSendingMessage}
              disabled={!active||isSendingMessage || !inputText.trim() || !familyId || !user || loadError || chatStale || chatPending || loadedScope!==scope}
              className="h-11 min-w-[44px] px-3 sm:px-4 rounded-xl bg-[var(--terra-primary-solid)] hover:bg-[var(--terra-primary-hover)] text-[var(--terra-on-primary)] font-body font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors terra-press shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50"
            >
              <span className="hidden sm:inline text-white">Отправить</span>
              <Send size={17} aria-hidden="true"/>
            </button>
          </form>
        </footer>

      </section>

      {visibleReceipt&&<ReceiptDetailsDialog key={visibleReceipt.id} selection={visibleReceipt} privacy={privacy} currency={settings.currency||'₽'} onClose={()=>setReceiptDialog(current=>current&&current.scope===scope&&current.id===visibleReceipt.id?{...current,open:false}:current)} onExited={()=>setReceiptDialog(current=>current&&current.scope===scope&&current.id===visibleReceipt.id&&!current.open?null:current)}/>}

    </div>
  );
}
