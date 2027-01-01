import {currentWarmFeedbackScope,triggerWarmFeedback} from '../utils/warmFeedback';
import {TerraIconButton} from './TerraIconButton';
import {TerraShoppingCopy,TerraShoppingQuantity,WarmShoppingMark} from './TerraShoppingRowParts';
import {SolisShoppingEstimate,SolisShoppingCompletedCopy} from './SolisShoppingPresentation';
import SolisShoppingEditorFrame from './SolisShoppingEditorFrame';
import { TerraEmptyState } from './TerraEmptyState';
import { TerraDialogHeader, TerraDialogBody, TerraDialogFooter } from './TerraDialogParts';
import {TerraSearchField} from './TerraFields';
import ShoppingPantryTransferButton from './ShoppingPantryTransferButton';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import { 
  Plus, Trash2, Check, X, ScanLine, ShoppingBag, 
  Loader2, Edit2, ChevronLeft, Mic, BrainCircuit, 
  ArrowRight, Send, Sparkles, ChevronDown, ChevronUp,
  Zap, QrCode, User, PlusCircle, RotateCcw,
  Search, CheckCircle2
} from 'lucide-react';
import TerraMobileHeader from './TerraMobileHeader';
import { SURFACE_CARD, SECTION_HEADING, SURFACE_SHELL } from './filterUiTokens';
import {filterShoppingItems} from '../utils/shoppingLists';
import { ShoppingItem, AppSettings, FamilyMember } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {useData} from '../contexts/DataContext';
import { shoppingQuantityStep, parseShoppingQuantity } from '../utils/shoppingAmount';
import { adjustShoppingAmount, saveShoppingMerge, saveShoppingEdit, deleteItem, deleteItemsBatch } from '../utils/db';
import { detectProductCategory } from '../utils/categorizer';
import { GoogleGenAI } from "@google/genai";
import { parseVoiceShoppingText } from '../utils/voiceShoppingParser';
import { 
  parseQuickShoppingInput, 
  createShoppingItemsFromQuickText, QUICK_SHOPPING_CLARIFY
} from '../utils/quickShoppingParser';
import { recordCommittedShoppingEvents, applyCommittedShoppingChanges } from '../utils/shoppingManager';
import type {WarmShoppingCompletion} from '../hooks/useWarmShoppingCompletion';
import { toast } from 'sonner';
import { resolveShoppingMemberId } from '../utils/shoppingMember';
import { captureCompletedSelection, resolveCompletedDeletion } from '../utils/shoppingClearSelection';

export interface ShoppingListMobileProps {
  items: ShoppingItem[];
  setItems: React.Dispatch<React.SetStateAction<ShoppingItem[]>>;
  settings: AppSettings;
  members: FamilyMember[];
  onCompletePurchase?: () => void;
  onMoveToPantry: (item: ShoppingItem) => Promise<void>;
  onSendToTelegram: (items: ShoppingItem[]) => Promise<boolean>;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
  completion:WarmShoppingCompletion;
  beforeContent?: React.ReactNode;
  visible?:boolean;
}

export const AISLES = [
  { id: 'dairy', label: 'Молочные продукты и сыры', icon: '🥛', emoji: '🥛', bg: 'bg-[#C8E8D0] text-[#2A6038]' },
  { id: 'bakery', label: 'Хлеб и свежая выпечка', icon: '🍞', emoji: '🍞', bg: 'bg-[var(--terra-soft)] text-[#5E5548]' },
  { id: 'produce', label: 'Овощи, фрукты и зелень', icon: '🥦', emoji: '🥦', bg: 'bg-[#D8F0DE] text-[#2A6038]' },
  { id: 'meat', label: 'Мясо, птица и рыба', icon: '🥩', emoji: '🥩', bg: 'bg-[#FFDAD8] text-[#690005]' },
  { id: 'grocery', label: 'Бакалея, крупы и макароны', icon: '🍝', emoji: '🍝', bg: 'bg-[var(--terra-soft)] text-[#554020]' },
  { id: 'drinks', label: 'Напитки, соки и вода', icon: '🧃', emoji: '🧃', bg: 'bg-[var(--terra-soft)] text-[var(--terra-muted)]' },
  { id: 'sweets', label: 'Сладости, снеки и чай', icon: '🍫', emoji: '🍫', bg: 'bg-[#F8E0A8] text-[#554020]' },
  { id: 'frozen', label: 'Замороженные продукты', icon: '🧊', emoji: '🧊', bg: 'bg-[#C8E8D0] text-[#2A6038]' },
  { id: 'household', label: 'Товары для дома и быта', icon: '🧼', emoji: '🧼', bg: 'bg-[var(--terra-soft)] text-[var(--terra-muted)]' },
  { id: 'beauty', label: 'Уход, косметика и гигиена', icon: '💄', emoji: '💄', bg: 'bg-[#FFDAD8] text-[#690005]' },
  { id: 'pets', label: 'Товары для питомцев', icon: '🐱', emoji: '🐱', bg: 'bg-[var(--terra-soft)] text-[#5E5548]' },
  { id: 'pharmacy', label: 'Аптека и здоровье', icon: '💊', emoji: '💊', bg: 'bg-[#C8E8D0] text-[#2A6038]' },
  { id: 'other', label: 'Другие покупки', icon: '📦', emoji: '📦', bg: 'bg-[var(--terra-soft)] text-[var(--terra-muted)]' },
];

const UNITS = ['шт', 'кг', 'л', 'уп', 'г', 'бут'] as const;

export const ShoppingListMobile: React.FC<ShoppingListMobileProps> = ({
  items,
  setItems,
  settings,
  members,
  onMoveToPantry,
  onSendToTelegram,
  onOpenSettings,
  onOpenNotifications,
  beforeContent,completion,visible=true
}) => {
  const { familyId, user } = useAuth();
  const {beginWorkspaceMutation}=useData();
  const startShoppingWrite=()=>beginWorkspaceMutation('shopping');
  const guardedShoppingMerge:typeof saveShoppingMerge=async(...args)=>{const stillCurrent=startShoppingWrite();const result=await saveShoppingMerge(...args);if(!stillCurrent())throw new Error('Семейное пространство изменилось');return result;};

  // Search State (Member filter removed per user request)
  const [searchQuery, setSearchQuery] = useState('');

  // Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  useEffect(()=>{if(!visible)setIsAddModalOpen(false);},[visible]);
  const [editingItem, setEditingItem] = useState<ShoppingItem | null>(null);
  const [saveError,setSaveError]=useState('');const editSavePending=useRef(false);const [isEditSaving,setIsEditSaving]=useState(false);const saveEditButtonRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(saveError&&!isEditSaving)saveEditButtonRef.current?.focus({preventScroll:true});},[saveError,isEditSaving]);
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemAmount, setNewItemAmount] = useState('1');
  const [newItemUnit, setNewItemUnit] = useState<typeof UNITS[number]>('шт');
  const [newItemPriority, setNewItemPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [selectedAisle, setSelectedAisle] = useState('dairy');
  const [newItemMemberId, setNewItemMemberId] = useState<string>('');
  const [justAddedTitle, setJustAddedTitle] = useState<string | null>(null);

  // Quick Add State
  const [quickAddText, setQuickAddText] = useState('');
  const [isSubmittingQuick, setIsSubmittingQuick] = useState(false);
  const quickPending=useRef(false),quickMounted=useRef(true);
  useEffect(()=>{quickMounted.current=true;return()=>{quickMounted.current=false;};},[]);
  const quickInputRef = useRef<HTMLInputElement>(null);

  // Telegram Sending State
  const [isSendingTelegram, setIsSendingTelegram] = useState(false);
  const [telegramNotification, setTelegramNotification] = useState<string | null>(null);

  // Scan & Voice State
  const [isListening, setIsListening] = useState(false);
  const [isProcessingAI, setIsProcessingAI] = useState(false);

  // Collapsible Completed section
  const [isCompletedOpen, setIsCompletedOpen] = useState(true);
  const [clearSelection,setClearSelection]=useState<string[]|null>(null);
  const confirmClearCompleted=clearSelection!==null;
  const clearPending=useRef(false);
  useEffect(()=>setClearSelection(null),[searchQuery]);
  const [isClearingCompleted, setIsClearingCompleted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const modalTitleInputRef = useRef<HTMLInputElement>(null);

  const apiKey = settings.geminiApiKey?.trim() || '';

  // Focus modal input when modal opens or after adding
  useEffect(() => {
    if (isAddModalOpen) {
      const timer = setTimeout(() => {
        modalTitleInputRef.current?.focus();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isAddModalOpen]);

  // Common family list; search is the same on both devices.
  const filteredItems=useMemo(()=>filterShoppingItems(items,searchQuery),[items,searchQuery]);

  // Active vs Completed
  const visualItems=completion.rows(filteredItems);
  const activeItems = visualItems.filter(i=>!i.completed);
  const completedItems = visualItems.filter(i=>i.completed);

  const allActiveCount = useMemo(() => items.filter(i => !i.completed).length, [items]);
  const allCompletedCount = useMemo(() => items.filter(i => i.completed).length, [items]);

  // Group active items by Aisle
  const groupedActiveItems = useMemo(() => {
    const groups: Record<string, ShoppingItem[]> = {};
    AISLES.forEach(a => { groups[a.id] = []; });

    activeItems.forEach(item => {
      let cat = item.category;
      if (!cat || !AISLES.some(a => a.id === cat)) {
        cat = detectProductCategory(item.title) || 'other';
      }
      if (!groups[cat]) {
        groups['other'] = groups['other'] || [];
        groups['other'].push(item);
      } else {
        groups[cat].push(item);
      }
    });

    return groups;
  }, [activeItems]);

  // Quick Add live preview
  const liveParsedItems = useMemo(() => {
    if (!quickAddText.trim()) return [];
    return parseQuickShoppingInput(quickAddText);
  }, [quickAddText]);
  const quickInvalid=Boolean(quickAddText.trim()&&!liveParsedItems.length);

  const getShoppingMember = (selected: string = 'all'): string | null => {
    try {
      return resolveShoppingMemberId(members, user?.uid, selected);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Выберите профиль семьи');
      return null;
    }
  };

  // Handlers
  const handleOpenAdd = () => {
    setSaveError('');
    const memberId = getShoppingMember();
    if (!memberId) return;
    setEditingItem(null);
    setNewItemTitle('');
    setNewItemAmount('1');
    setNewItemUnit('шт');
    setNewItemPriority('medium');
    setSelectedAisle('dairy');
    setNewItemMemberId(memberId);
    setJustAddedTitle(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (item: ShoppingItem) => {
    setSaveError('');
    setEditingItem(item);
    setNewItemTitle(item.title);
    setNewItemAmount(item.amount || '1');
    setNewItemUnit((item.unit as any) || 'шт');
    setNewItemPriority(item.priority || 'medium');
    setSelectedAisle(item.category || 'dairy');
    setNewItemMemberId(item.memberId || getShoppingMember() || '');
    setJustAddedTitle(null);
    setIsAddModalOpen(true);
  };

  const handleSaveModalItem = async (e: React.FormEvent, closeAfterSave = false) => {
    e.preventDefault();
    if(editSavePending.current)return;setSaveError('');
    const title = newItemTitle.trim();
    if (!title) return;
    const parsedQuantity = parseShoppingQuantity(newItemAmount.trim() || '1', newItemUnit);
    if (parsedQuantity === null) { toast.error('Введите количество от 0 до 10 000 (больше нуля): до 3 знаков после запятой для кг и л, до 1 для остальных единиц'); return; }
    try {
    const validMemberId = getShoppingMember(newItemMemberId);
    if (!validMemberId) return;

    if (editingItem) {
      const updated: ShoppingItem = {
        ...editingItem,
        title,
        amount: parsedQuantity,
        unit: newItemUnit,
        priority: newItemPriority,
        category: selectedAisle,
        memberId: validMemberId
      };
      if (!familyId) throw new Error('Family is not ready');
      editSavePending.current=true;setIsEditSaving(true);
      try{const currentWorkspace=startShoppingWrite();await saveShoppingEdit(familyId,user?.uid||'',editingItem,updated);if(!currentWorkspace())return;setIsAddModalOpen(false);}
      catch(error){setSaveError(error instanceof Error&&/изменился|недоступен/.test(error.message)?error.message:'Не удалось сохранить товар. Повторите попытку.');}
      finally{editSavePending.current=false;setIsEditSaving(false);}
    } else {
      // Check if item is in completed or active list without creating duplicate
            if (!familyId) throw new Error('Family is not ready');
      const {
        purchaseEvents,
        itemsToUpdateInDb,
        itemsToAddInDb
      } = await guardedShoppingMerge(familyId, items, [{
        title,
        amount: parsedQuantity,
        unit: newItemUnit,
        priority: newItemPriority,
        category: selectedAisle,
        memberId: validMemberId
      }], validMemberId);
      recordCommittedShoppingEvents(purchaseEvents);
      setItems(prev => applyCommittedShoppingChanges(prev, itemsToUpdateInDb, itemsToAddInDb));

      if (closeAfterSave) {
        setIsAddModalOpen(false);
      } else {
        // Continuous input: reset title, keep modal open, autofocus field
        setJustAddedTitle(title);
        setNewItemTitle('');
        setNewItemAmount('1');
        setTimeout(() => setJustAddedTitle(null), 3000);
        setTimeout(() => {
          modalTitleInputRef.current?.focus();
        }, 50);
      }
    }
    } catch (error) {
      console.error('Shopping item save failed:', error);
      toast.error(error instanceof Error&&/изменился|недоступен/.test(error.message)?error.message:'Не удалось сохранить товар. Повторите попытку.');
    }
  };

  const handleToggle=async(item:ShoppingItem)=>{if(await completion.toggle(item)&&!item.completed)setIsCompletedOpen(true);};

  const handleAdjustAmount = async (item: ShoppingItem, delta: number) => {
    const feedbackScope=currentWarmFeedbackScope();
    if (!familyId) { toast.error('Семейный аккаунт пока недоступен'); return; }
    try {
      const step = shoppingQuantityStep(item.unit);
      const currentWorkspace=startShoppingWrite();
      const amount = await adjustShoppingAmount(familyId, item.id, delta * step, step);
      if(!currentWorkspace())return;
      if(feedbackScope===currentWarmFeedbackScope()&&amount!==item.amount)triggerWarmFeedback("tick");
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, amount } : i));
    } catch (error) { toast.error('Не удалось обновить количество'); }
  };

  const handleDelete = async (id: string) => {
    try {
      if (!familyId) throw new Error('Family is not ready');
      const currentWorkspace=startShoppingWrite();
      await deleteItem(familyId, 'shopping', id);
      if(!currentWorkspace())return;
      setItems(prev => prev.filter(i => i.id !== id));
      if (editingItem?.id === id) setIsAddModalOpen(false);
    } catch (error) {
      toast.error('Не удалось удалить покупку');
    }
  };

  const handleClearCompleted = async () => {
    if (clearPending.current||completion.busy) return;
    const idsToDelete=resolveCompletedDeletion(clearSelection,completedItems);
    if(!idsToDelete){setClearSelection(null);toast.info('Список изменился. Подтвердите удаление заново.');return;}
    clearPending.current=true;
    setIsClearingCompleted(true);
    try {
      if (!familyId) throw new Error('Family is not ready');
      const currentWorkspace=startShoppingWrite();
      await deleteItemsBatch(familyId, 'shopping', idsToDelete);
      if(!currentWorkspace())return;
      setItems(prev => prev.filter(i => !idsToDelete.includes(i.id)));
      setClearSelection(null);
    } catch (error) {
      toast.error('Не удалось очистить купленные товары');
    } finally { clearPending.current=false;setIsClearingCompleted(false); }
  };

  const handleTelegramSend = async () => {
    if (isSendingTelegram) return;
    setIsSendingTelegram(true);
    try {
      const success = await onSendToTelegram(items);
      if (success) {
        setTelegramNotification('Список синхронизирован с Telegram!');
      } else {
        setTelegramNotification('Не удалось отправить список в Telegram');
      }
    } catch (e) {
      setTelegramNotification('Ошибка отправки в Telegram');
    } finally {
      setIsSendingTelegram(false);
      setTimeout(() => setTelegramNotification(null), 3000);
    }
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickAddText.trim();
    if (!raw || quickPending.current) return;
    quickPending.current=true;
    const quickScope=currentWarmFeedbackScope();
    const currentQuick=()=>quickMounted.current&&quickScope===currentWarmFeedbackScope();

    try {
      setIsSubmittingQuick(true);
      const targetMemberId = getShoppingMember();
      if (!targetMemberId) return;
      const parsedItems = createShoppingItemsFromQuickText(raw, targetMemberId);
      if (parsedItems.length === 0) {toast.error(QUICK_SHOPPING_CLARIFY);return;}

            if (!familyId) throw new Error('Семейный аккаунт пока недоступен');
    const {
        purchaseEvents,
        itemsToUpdateInDb,
        itemsToAddInDb
      } = await guardedShoppingMerge(familyId, items, parsedItems, targetMemberId);
    if(!currentQuick())return;
    recordCommittedShoppingEvents(purchaseEvents);
      setItems(prev => applyCommittedShoppingChanges(prev, itemsToUpdateInDb, itemsToAddInDb));
      setQuickAddText('');
      setTimeout(() => {
        if(currentQuick())quickInputRef.current?.focus();
      }, 20);
    } catch (error) {
      console.error('Quick add error:', error);
      if(currentQuick())toast.error('Не удалось сохранить покупки. Повторите попытку.');
    } finally {
      quickPending.current=false;
      if(currentQuick())setIsSubmittingQuick(false);
      setTimeout(() => {
        if(currentQuick())quickInputRef.current?.focus();
      }, 60);
    }
  };

  // Voice Input with Gemini or fallback
  const startListening = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast.error('Голосовой ввод не поддерживается вашим браузером');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const r = new SR();
    recognitionRef.current = r;
    r.lang = 'ru-RU';
    r.interimResults = false;

    r.onstart = () => setIsListening(true);
    r.onend = () => { if (!isProcessingAI) setIsListening(false); };

    r.onresult = async (e: any) => {
      const text = e.results?.[0]?.[0]?.transcript;
      if (text) {
        setIsListening(false);
        setIsProcessingAI(true);
        const targetMemberId = getShoppingMember();
        if (!targetMemberId) { setIsProcessingAI(false); return; }
        try {
          let rawParsedItems: { title: string; amount?: string; unit?: string; category?: string }[] = [];
          if (apiKey) {
            const ai = new GoogleGenAI({ apiKey });
            const prompt = `Распознай список покупок на русском языке: "${text}". Верни JSON массив объектов [{"title":"Молоко","amount":"1","unit":"л","category":"dairy"}]. Категории: dairy, bakery, produce, meat, grocery, drinks, sweets, frozen, household, beauty, pets, pharmacy, other.`;
            const resp = await ai.models.generateContent({
              model: 'gemini-3.8-flash',
              contents: prompt,
              config: { responseMimeType: 'application/json' }
            });
            const parsed = JSON.parse(resp.text || '[]');
            if (Array.isArray(parsed) && parsed.length > 0) {
              rawParsedItems = parsed;
            }
          }

          if (rawParsedItems.length === 0) {
            rawParsedItems = parseVoiceShoppingText(text);
          }

          if (rawParsedItems.length > 0) {
            const incoming = rawParsedItems.map(p => ({
              title: p.title,
              amount: String(p.amount || '1'),
              unit: (p.unit as any) || 'шт',
              category: p.category || 'other',
              memberId: targetMemberId,
              priority: 'medium' as const
            }));

                        if (!familyId) throw new Error('Family is not ready');
            const {
        purchaseEvents,
              itemsToUpdateInDb,
              itemsToAddInDb
            } = await guardedShoppingMerge(familyId, items, incoming, targetMemberId);
            recordCommittedShoppingEvents(purchaseEvents);
            setItems(prev => applyCommittedShoppingChanges(prev, itemsToUpdateInDb, itemsToAddInDb));
          }
        } catch {
          toast.error('Ошибка при обработке голоса');
        } finally {
          setIsProcessingAI(false);
        }
      }
    };

    r.start();
  };



  return (
    <div data-testid="shopping-scroll-container" className="flex-1 min-h-0 flex flex-col min-w-0 bg-[var(--terra-canvas)] dark:bg-[var(--terra-canvas)] overflow-y-auto overscroll-y-contain touch-pan-y no-scrollbar pb-4 md:pb-6 text-[var(--terra-ink)] dark:text-gray-100 font-body transition-colors">
      {/* 1. Unified Header */}
      <TerraMobileHeader
        title="Покупки"
        headingLabel="Список покупок"
        onAdd={handleOpenAdd}
        addTitle="Добавить товар"
        onOpenSettings={onOpenSettings}
        onOpenNotifications={onOpenNotifications}
        rightExtra={
          <TerraIconButton label="Отправить список в Telegram" onClick={handleTelegramSend} disabled={isSendingTelegram} tone="idle">
            {isSendingTelegram?<Loader2 size={18} className="animate-spin" aria-hidden="true"/>:<Send size={18} aria-hidden="true"/>}
          </TerraIconButton>
        }
      />
      
      {/* Hidden file input for scanner */}
      <input 
        type="file" 
        accept="image/*" 
        ref={fileInputRef} 
        className="hidden" 
      />

      {/* Telegram Toast Alert */}
      <AnimatePresence>
        {telegramNotification && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-4 inset-x-4 z-[3000] max-w-sm mx-auto bg-[#1E2420] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3 border border-white/10 text-xs font-semibold"
          >
            <div className="flex items-center gap-2">
              <Send size={15} className="text-[var(--terra-primary)] dark:text-emerald-400 shrink-0" />
              <span>{telegramNotification}</span>
            </div>
            <button 
              type="button" 
              onClick={() => setTelegramNotification(null)}
              className="text-stone-400 hover:text-white p-1 cursor-pointer"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Voice Processing Overlay */}
      <AnimatePresence>
        {(isListening || isProcessingAI) && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            className="fixed inset-0 z-[2000] bg-black/50 backdrop-blur-sm flex items-center justify-center p-6"
          >
            <div className={`${SURFACE_CARD} flex flex-col items-center gap-4 text-center max-w-xs`}>
              {isListening ? (
                <div className="w-16 h-16 rounded-full bg-[#4A7C59] text-white flex items-center justify-center shadow-lg">
                  <Mic size={32} />
                </div>
              ) : (
                <BrainCircuit size={48} className="text-[var(--terra-primary)] animate-pulse" />
              )}
              <h3 className="font-headline font-bold text-lg text-[var(--terra-ink)] dark:text-white">
                {isListening ? 'Говорите продукты...' : 'Обрабатываем список...'}
              </h3>
              <p className="text-xs text-[var(--terra-muted)] dark:text-stone-400">
                Например: «Два молока, буханка хлеба и десяток яиц»
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="solis-home-mobile-page flex flex-col w-full max-w-3xl mx-auto px-4 pt-3 gap-2.5">
        <div data-solis-home-composer className="solis-surface solis-home-composer">
        {beforeContent}
        
        {/* Status Counters Strip */}
        <div data-solis-shopping-count className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="text-xs font-semibold text-[var(--terra-primary)] dark:text-emerald-400">
            <span>{allActiveCount} в списке</span>
          </div>
          <div className="text-xs font-semibold text-[var(--terra-muted)] dark:text-stone-400">
            <span>{allCompletedCount} куплено</span>
          </div>
        </div>

        {/* Quick Add Box */}
        <div className="flex flex-col gap-1.5">
          <form data-solis-quick-input onSubmit={handleQuickAddSubmit} className="solis-home-mobile-input">
            <input 
              ref={quickInputRef}
              type="text"
              value={quickAddText}
              onChange={e => setQuickAddText(e.target.value)}
              placeholder="Например, два литра молока и хлеб"
              aria-label="Быстрое добавление товаров" aria-invalid={quickInvalid||undefined} aria-describedby={quickInvalid?'solis-shopping-quick-clarify-mobile':undefined}
              className="solis-home-input min-w-0"
            />
            <button type="button" onClick={startListening} aria-label="Голосовой ввод товара" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] terra-press"><Mic size={17}/></button>
            <button 
              type="submit"
              disabled={!quickAddText.trim() || isSubmittingQuick || quickInvalid}
              aria-label="Добавить товары в общий список"
              className="solis-action-primary min-w-[44px]"
            >
              <Plus size={18} strokeWidth={2.5} /> Распознать и добавить
            </button>
          </form>

          {quickInvalid&&<p id="solis-shopping-quick-clarify-mobile" data-solis-shopping-clarify role="status" className="solis-shopping-clarify">{QUICK_SHOPPING_CLARIFY}</p>}
          {liveParsedItems.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1 text-xs text-[var(--terra-primary)] dark:text-emerald-400 font-semibold border-t border-[#EAE4D6]/60 dark:border-white/10">
              {liveParsedItems.map((p, idx) => (
                <span key={`live-preview-${p.title}-${idx}`} className="bg-[#D8F0DE] dark:bg-[#1C3B24] text-[#2A6038] dark:text-[#8ECF9E] px-2 py-0.5 rounded-md text-xs">
                  {p.title} ({p.amount} {p.unit})
                </span>
              ))}
            </div>
          )}
        </div>


        <SolisShoppingEstimate items={items} privacy={settings.privacyMode}/>
        <TerraSearchField label="Поиск по товарам в семейном списке" value={searchQuery} onValueChange={setSearchQuery} placeholder="Поиск товаров" clearLabel="Очистить поиск товаров"/>
        </div>
        <div data-solis-home-list className="solis-surface solis-home-list">
        {/* 4. Categorized Product Lists */}
        {activeItems.length === 0 && (
          <TerraEmptyState align="center" message={searchQuery.trim() ? 'Активные товары не найдены' : 'Нет активных покупок'} detail={searchQuery.trim()?'Измените запрос или очистите поиск.':'Добавьте товар в поле выше.'}/>
        )}

        <div className="space-y-4">
          {AISLES.map(aisle => {
            const aisleItems = groupedActiveItems[aisle.id] || [];
            if (aisleItems.length === 0) return null;

            return (
              <section key={`aisle-${aisle.id}`} data-solis-shopping-category className="space-y-2">
                {/* Category Header */}
                <div data-solis-shopping-category-header className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span aria-hidden="true" className="solis-shopping-category-dot"/>
                    <h2 className="font-semibold text-sm text-[var(--terra-ink)] dark:text-white break-words">
                      {aisle.label}
                    </h2>
                  </div>
                  <span className="bg-[var(--terra-soft)] dark:bg-white/10 text-[var(--terra-muted)] dark:text-stone-300 text-xs font-bold px-2 py-0.5 rounded-full shrink-0">
                    {aisleItems.length} поз.
                  </span>
                </div>

                {/* Items in Category */}
                <div className={SURFACE_SHELL+' divide-y divide-[var(--terra-border)] warm-shopping-category-list overflow-hidden'}>
                  {aisleItems.map((item, itemIdx) => {
                    const isUrgent = item.priority === 'high';

                    return (
                      <SwipeableShoppingItem
                        key={item.id ? `mob-item-${item.id}` : `mob-item-idx-${aisle.id}-${itemIdx}`}
                        item={item}
                        isUrgent={isUrgent}
                        privacy={settings.privacyMode}
                        memberName={members.find(member=>member.id===item.memberId)?.name}
                        onToggle={handleToggle}
                        completion={completion}
                        onOpenEdit={handleOpenEdit}
                        onAdjustAmount={handleAdjustAmount}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* 5. Already Bought Section ("Куплено") */}
        {completedItems.length > 0 && (
          <section className={`${SURFACE_CARD} warm-shopping-completed space-y-2.5`}>
            <div className="flex items-center justify-between">
              <button type="button"
                aria-expanded={isCompletedOpen}
                aria-controls="mobile-completed-shopping-items"
                onClick={() => setIsCompletedOpen(!isCompletedOpen)}
                className="min-h-[44px] flex items-center gap-1.5 cursor-pointer select-none text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
              >
                <div className="w-5 h-5 rounded-full bg-[#E8F5E9] dark:bg-[#1C3B24] text-[#2E7D32] dark:text-[#8ECF9E] flex items-center justify-center text-xs">
                  <Check size={12} strokeWidth={3} />
                </div>
                <h3 className="font-bold text-xs sm:text-sm text-[var(--terra-ink)] dark:text-white">
                  Куплено
                </h3>
                <span className="bg-[#E8F5E9] dark:bg-[#1C3B24] text-[#2E7D32] dark:text-[#8ECF9E] text-xs font-bold px-2 py-0.2 rounded-full">
                  {completedItems.length}
                </span>
              </button>

              <button type="button"
                disabled={isClearingCompleted||completion.busy}
                aria-label={confirmClearCompleted ? `Подтвердить удаление ${clearSelection?.length ?? 0} купленных товаров` : 'Очистить купленные товары'} data-solis-clear-purchased={confirmClearCompleted?'confirm':'idle'}
                onClick={() => { if (!confirmClearCompleted) setClearSelection(captureCompletedSelection(completedItems)); else void handleClearCompleted(); }}
                className="min-h-[44px] px-2 text-xs font-semibold text-[#C62828] hover:underline cursor-pointer disabled:opacity-50"
              >
                {isClearingCompleted ? 'Удаление…' : confirmClearCompleted ? `Удалить ${clearSelection?.length ?? 0}?` : 'Очистить купленные'}
              </button>
            </div>

            {confirmClearCompleted && (
              <div role="status" data-solis-clear-confirm className="rounded-xl bg-rose-50 dark:bg-rose-950/20 p-3 text-xs text-red-700 dark:text-red-300">
                Удалить показанные купленные товары из общего списка?
                <button type="button" disabled={isClearingCompleted||completion.busy} onClick={() => setClearSelection(null)}
                  className="ml-3 min-h-[44px] px-3 font-semibold underline">Отмена</button>
              </div>
            )}
            {isCompletedOpen && (
              <div id="mobile-completed-shopping-items" className="space-y-2 pt-1 border-t border-[#EAE4D6]/60 dark:border-white/10">
                {completedItems.map((item, compIdx) => (
                  <SwipeableCompletedItem
                    key={item.id ? `mob-comp-${item.id}` : `mob-comp-idx-${compIdx}`}
                    item={item}
                    memberName={members.find(member=>member.id===item.memberId)?.name}
                    privacy={settings.privacyMode}
                    onToggle={handleToggle}
                    completion={completion}
                    onMoveToPantry={onMoveToPantry}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
            )}
          </section>
        )}
        </div>
      </div>

      {/* Add / Edit Item Modal */}
      {visible&&<SolisShoppingEditorFrame key="shopping-editor" open={isAddModalOpen} mobile allowBackdropClose label={editingItem?'Редактировать товар':'Новый товар в список'} onClose={()=>{if(!editSavePending.current)setIsAddModalOpen(false);}}>
              <TerraDialogHeader>
                <div>
                  <h3 className="text-base font-bold text-[var(--terra-ink)] dark:text-white">
                    {editingItem ? 'Редактировать товар' : 'Новый товар в список'}
                  </h3>
                  {!editingItem && (
                    <p className="text-[11px] text-[var(--terra-muted)] dark:text-stone-400">
                      После добавления поле сразу готово к следующему товару
                    </p>
                  )}
                </div>
                <button 
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  disabled={isEditSaving} aria-label="Закрыть редактор товара"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#EEE9DF] dark:bg-white/10 flex items-center justify-center text-[var(--terra-ink)] dark:text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              </TerraDialogHeader>
              <form onSubmit={(e) => handleSaveModalItem(e, false)} className="flex-1 min-h-0 flex flex-col">
                <TerraDialogBody className="space-y-3.5">

              {/* Just Added Success Banner */}
              {justAddedTitle && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="bg-[#D8F0DE] dark:bg-[#1C3B24] border border-[#A7D7B5] dark:border-[#2A6038] rounded-xl p-2.5 flex items-center gap-2 text-xs font-bold text-[#2A6038] dark:text-[#8ECF9E]"
                >
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>Добавлено: {justAddedTitle}</span>
                </motion.div>
              )}

                <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-[var(--terra-muted)] dark:text-stone-400 mb-1">
                    Название товара
                  </label>
                  <input 
                    ref={modalTitleInputRef}
                    data-solis-shopping-name
                    type="text"
                    required
                    value={newItemTitle}
                    onChange={e => setNewItemTitle(e.target.value)}
                    placeholder="Например: Сыр Российский"
                    className="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[var(--terra-soft)] text-sm text-[var(--terra-ink)] dark:text-white border border-[var(--terra-border)] dark:border-white/10 focus:outline-none focus:border-[var(--terra-primary)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[var(--terra-muted)] dark:text-stone-400 mb-1">
                      Количество
                    </label>
                    <input 
                      type="text" inputMode="decimal" aria-label="Количество товара"
                      value={newItemAmount}
                      onChange={e => setNewItemAmount(e.target.value)}
                      className="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[var(--terra-soft)] text-sm text-[var(--terra-ink)] dark:text-white border border-[var(--terra-border)] dark:border-white/10 focus:outline-none focus:border-[var(--terra-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[var(--terra-muted)] dark:text-stone-400 mb-1">
                      Единица
                    </label>
                    <select 
                      value={newItemUnit}
                      onChange={e => setNewItemUnit(e.target.value as any)}
                      className="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[var(--terra-soft)] text-sm text-[var(--terra-ink)] dark:text-white border border-[var(--terra-border)] dark:border-white/10 focus:outline-none focus:border-[var(--terra-primary)]"
                    >
                      {UNITS.map(u => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--terra-muted)] dark:text-stone-400 mb-1">
                    Отдел / Категория
                  </label>
                  <select 
                    value={selectedAisle}
                    onChange={e => setSelectedAisle(e.target.value)}
                    className="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[var(--terra-soft)] text-sm text-[var(--terra-ink)] dark:text-white border border-[var(--terra-border)] dark:border-white/10 focus:outline-none focus:border-[var(--terra-primary)]"
                  >
                    {AISLES.map(a => (
                      <option key={a.id} value={a.id}>{a.emoji} {a.label}</option>
                    ))}
                  </select>
                </div>

                <label className="flex min-h-[44px] items-center justify-between gap-2 p-3 rounded-xl bg-[var(--terra-soft)] border border-[var(--terra-border)] cursor-pointer">
                  <span className="flex min-w-0 items-center gap-2">
                    <Zap size={16} aria-hidden="true" className={newItemPriority === 'high' ? 'text-amber-500 fill-amber-500' : 'text-stone-400'} />
                    <span className="text-xs font-bold text-[var(--terra-ink)]">Срочная покупка</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={newItemPriority === 'high'}
                    onChange={e => setNewItemPriority(e.target.checked ? 'high' : 'medium')}
                    className="sr-only terra-switch-input"
                  />
                  <span aria-hidden="true" className="terra-settings-switch-track"><span/></span>
                </label>

                </div>
                </TerraDialogBody>
                <TerraDialogFooter layout="stack" className="pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
                  {saveError&&<p role="alert" className="warm-shopping-save-error">{saveError}</p>}
                <div className="flex items-center gap-2">
                  {editingItem ? (
                    <>
                      <button 
                        type="button"
                        disabled={isEditSaving} onClick={() => handleDelete(editingItem.id)} aria-label="Удалить товар" data-solis-shopping-delete
                        className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 hover:bg-red-100 transition cursor-pointer"
                        title="Удалить"
                      >
                        <Trash2 size={18} />
                      </button>
                      <button 
                        type="submit" ref={saveEditButtonRef} disabled={isEditSaving}
                        className="flex-1 bg-[#4A7C59] hover:bg-[#3F6B4D]  text-white font-bold text-sm py-3 px-4 rounded-xl transition-colors cursor-pointer"
                      >
                        {isEditSaving?'Сохраняем…':'Сохранить изменения'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button 
                        type="button"
                        onClick={() => setIsAddModalOpen(false)}
                        className="px-4 py-3 rounded-xl bg-[#EAE4D6] dark:bg-white/10 text-[var(--terra-ink)] dark:text-white font-bold text-sm hover:bg-[#DED7C7] transition cursor-pointer"
                      >
                        Готово
                      </button>
                      <button 
                        type="submit"
                        className="flex-1 bg-[#4A7C59] hover:bg-[#3F6B4D]  text-white font-bold text-sm py-3 px-4 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Plus size={16} strokeWidth={2.5} />
                        <span>Добавить ещё</span>
                      </button>
                    </>
                  )}
                </div>
                </TerraDialogFooter>
              </form>
          </SolisShoppingEditorFrame>}

    </div>
  );
};

interface SwipeableShoppingItemProps {
  item: ShoppingItem;
  privacy?: boolean;
  isUrgent: boolean;
  memberName?:string;
  completion:WarmShoppingCompletion;
  onToggle: (item: ShoppingItem) => void;
  onOpenEdit: (item: ShoppingItem) => void;
  onAdjustAmount: (item: ShoppingItem, delta: number) => void;
}

const SwipeableShoppingItem: React.FC<SwipeableShoppingItemProps> = ({
  item,
  isUrgent,
  privacy,
  memberName,
  onToggle,completion,
  onOpenEdit,
  onAdjustAmount
}) => {
  const [dragOffset, setDragOffset] = useState(0);
  const reducedMotion=Boolean(useReducedMotion());

  return (
    <div className="relative overflow-hidden select-none touch-pan-y">
      {/* Background layer revealed on drag */}
      <div 
        className={`absolute inset-0 rounded-2xl flex items-center justify-between px-4 transition-colors duration-150 ${
          Math.abs(dragOffset) > 20 
            ? 'bg-[#4A7C59] text-white opacity-100' 
            : 'bg-[#4A7C59]/30 text-white opacity-0'
        }`}
      >
        <div className="flex items-center gap-2 font-bold text-xs">
          <CheckCircle2 size={18} />
          <span>В купленное</span>
        </div>
        <div className="flex items-center gap-2 font-bold text-xs">
          <span>В купленное</span>
          <CheckCircle2 size={18} />
        </div>
      </div>

      {/* Draggable Card */}
      <motion.article 
        drag={reducedMotion||completion.disabled(item.id)?false:"x"}
        dragDirectionLock={true}
        dragMomentum={false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.6}
        dragSnapToOrigin
        onDrag={(_, info) => setDragOffset(info.offset.x)}
        onDragEnd={(_, info) => {
          setDragOffset(0);
          if (Math.abs(info.offset.x) > 65) {
            onToggle(item);
          }
        }}
        onClick={() => {
          if (!completion.disabled(item.id)&&Math.abs(dragOffset) < 5) {
            onOpenEdit(item);
          }
        }}
        data-terra-shopping-item data-shopping-id={item.id} data-warm-shopping-long={item.title.length>28} data-warm-shopping-moving={completion.moving(item.id)} data-warm-shopping-checked={completion.checked(item)} className="terra-active-shopping-row relative z-10 bg-[var(--terra-surface)] p-2 transition-colors cursor-pointer touch-pan-y"
      >
        {/* Checkbox + Title */}
        <div className="terra-shopping-name">
          <button 
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle(item);
            }}
            aria-label={`Отметить как купленное: ${item.title}`} aria-pressed={completion.checked(item)} data-warm-shopping-toggle disabled={completion.disabled(item.id)}
            className="warm-shopping-toggle min-w-[44px] min-h-[44px]"
          >
            <WarmShoppingMark checked={completion.checked(item)} moving={completion.moving(item.id)} lifecycle={completion.motionLifecycle(item.id)}/>
          </button>

          <TerraShoppingCopy item={item} privacy={privacy} memberName={memberName} onEdit={()=>{if(!completion.disabled(item.id))onOpenEdit(item);}}/>
        </div>

        <div className="terra-shopping-actions">
          <TerraShoppingQuantity item={item} onAdjust={delta=>{if(!completion.disabled(item.id))onAdjustAmount(item,delta);}}/>
        </div>
      </motion.article>
    </div>
  );
};

interface SwipeableCompletedItemProps {
  item: ShoppingItem;
  memberName?:string;
  privacy?:boolean;
  completion:WarmShoppingCompletion;
  onToggle: (item: ShoppingItem) => void;
  onMoveToPantry: (item: ShoppingItem) => Promise<void>;
  onDelete: (id: string) => void;
}

const SwipeableCompletedItem: React.FC<SwipeableCompletedItemProps> = ({
  item,memberName,privacy,
  onToggle,completion,
  onMoveToPantry,
  onDelete
}) => {
  const [dragOffset, setDragOffset] = useState(0);
  const reducedMotion=Boolean(useReducedMotion());

  return (
    <div className="relative overflow-hidden rounded-xl select-none touch-pan-y">
      <div 
        className={`absolute inset-0 rounded-xl flex items-center justify-between px-3 transition-colors duration-150 ${
          Math.abs(dragOffset) > 20 
            ? 'bg-[#2D5A46] text-white opacity-100' 
            : 'bg-[#2D5A46]/30 text-white opacity-0'
        }`}
      >
        <div className="flex items-center gap-1.5 font-bold text-[11px]">
          <RotateCcw size={14} />
          <span>Вернуть в список</span>
        </div>
        <div className="flex items-center gap-1.5 font-bold text-[11px]">
          <span>Вернуть в список</span>
          <RotateCcw size={14} />
        </div>
      </div>

      <motion.div
        drag={reducedMotion||completion.disabled(item.id)?false:"x"}
        dragDirectionLock={true}
        dragMomentum={false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.6}
        dragSnapToOrigin
        onDrag={(_, info) => setDragOffset(info.offset.x)}
        onDragEnd={(_, info) => {
          setDragOffset(0);
          if (Math.abs(info.offset.x) > 60) {
            onToggle(item);
          }
        }}
        data-shopping-id={item.id} data-warm-shopping-moving={completion.moving(item.id)} data-warm-shopping-checked={completion.checked(item)} className="relative z-10 bg-white dark:bg-[var(--terra-surface)] flex items-center justify-between gap-2 py-1 px-1 rounded-xl touch-pan-y"
      >
        <button type="button"
          onClick={() => {
            if (Math.abs(dragOffset) < 5) {
              onToggle(item);
            }
          }}
          aria-label={`Вернуть в список: ${item.title}`} data-warm-shopping-toggle aria-pressed={completion.checked(item)} disabled={completion.disabled(item.id)}
          className="min-h-[44px] flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer py-1 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
        >
          <WarmShoppingMark checked={completion.checked(item)} moving={completion.moving(item.id)} lifecycle={completion.motionLifecycle(item.id)}/>
          <SolisShoppingCompletedCopy item={item} memberName={memberName} privacy={privacy}/>
        </button>

        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          <ShoppingPantryTransferButton item={item} disabled={completion.disabled(item.id)} onMoveToPantry={onMoveToPantry}/>

          <button 
            type="button"
            disabled={completion.disabled(item.id)} onClick={() => onDelete(item.id)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-[var(--terra-muted)] hover:text-[#C62828] transition cursor-pointer"
            title="Удалить" aria-label={`Удалить товар: ${item.title}`}
          >
            <X size={15} />
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default ShoppingListMobile;
