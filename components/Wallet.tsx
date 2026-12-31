import { TerraEmptyState } from './TerraEmptyState';
import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import {createPortal} from 'react-dom';
import {useModalSurface} from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import {useMobileViewport} from '../hooks/useMobileViewport';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Plus, X, Trash2, ShoppingBag, Utensils, Car, Star, QrCode, 
  Loader2, Camera, Edit2, Barcode, ScanLine, AlertCircle, 
  Coffee, Tv, Zap, Briefcase, Gift, CreditCard, Sparkles, Lightbulb, 
  Check, ChevronLeft, ChevronRight, Search, Grid, List, Copy, Sun, Moon, 
  ShieldCheck, Smartphone, Wifi, Tag, Store, HeartHandshake,
  CheckCircle2, AlertTriangle, Upload, Eye, ShoppingCart, 
  Activity, Dumbbell, Baby, Pill, Layers, ArrowUp, ArrowDown, Folder, Pin
} from 'lucide-react';
import { LoyaltyCard } from '../types';
import { WalletScanner } from './WalletScanner';
import { useAuth } from '../contexts/AuthContext';
import { addItem, updateItem, deleteItem } from '../utils/db';
import './overview/warmKinetic.css';
import './warmShoppingServices.css';
import { toast } from 'sonner';
import { LoyaltyCardMobileModal } from './LoyaltyCardMobileModal';
import { LoyaltyCodeImage } from './LoyaltyCodeImage';
import { generateLoyaltyCode,normalizeLoyaltyCode } from '../utils/loyaltyCode';
import {orderWalletPins,readWalletPins,walletPinKey,writeWalletPins} from '../utils/walletPins';
import {FILTER_RAIL,PAGE_HEADING,SURFACE_SHELL,FILTER_CHIP,FILTER_CHIP_ACTIVE,FILTER_CHIP_IDLE,ICON_ACTION,TOOLBAR_ACTION,TOOLBAR_ACTION_PRIMARY,TOOLBAR_ACTION_IDLE} from './filterUiTokens';

interface WalletProps {
  active?:boolean;
  cards: LoyaltyCard[];
  setCards: (cards: LoyaltyCard[]) => void;
  onClose?: () => void;
  privacyMode?:boolean;
}

import { COLOR_PALETTES, CATEGORIES, resolveWalletColor, resolveWalletCategory, walletCategoryLabel, walletMatchesSearch, walletEditorCategory, walletCategoryPatch, KEEP_WALLET_CATEGORY, walletFaceTone } from '../utils/walletPresentation';
export { COLOR_PALETTES, CATEGORIES } from '../utils/walletPresentation';

export const ICON_LIST = [
  { id: 'ShoppingBag', name: 'Покупки', icon: ShoppingBag },
  { id: 'ShoppingCart', name: 'Корзина', icon: ShoppingCart },
  { id: 'Utensils', name: 'Ресторан', icon: Utensils },
  { id: 'Car', name: 'Авто', icon: Car },
  { id: 'Star', name: 'Звезда', icon: Star },
  { id: 'Coffee', name: 'Кофе', icon: Coffee },
  { id: 'Dumbbell', name: 'Спорт', icon: Dumbbell },
  { id: 'Pill', name: 'Аптека', icon: Pill },
  { id: 'Baby', name: 'Детям', icon: Baby },
  { id: 'CreditCard', name: 'Карта', icon: CreditCard }
];

// Helper to render dynamic Lucide icon safely
export const getCardIcon = (iconName?: string) => {
  switch (iconName) {
    case 'ShoppingCart': return <ShoppingCart className="w-6 h-6" />;
    case 'Utensils': return <Utensils className="w-6 h-6" />;
    case 'Car': return <Car className="w-6 h-6" />;
    case 'Star': return <Star className="w-6 h-6" />;
    case 'Coffee': return <Coffee className="w-6 h-6" />;
    case 'Dumbbell': return <Dumbbell className="w-6 h-6" />;
    case 'Pill': return <Pill className="w-6 h-6" />;
    case 'Baby': return <Baby className="w-6 h-6" />;
    case 'CreditCard': return <CreditCard className="w-6 h-6" />;
    case 'ShoppingBag':
    default:
      return <ShoppingBag className="w-6 h-6" />;
  }
};

export const getCategoryIcon = (catId: string) => {
  switch (catId) {
    case 'groceries': return <ShoppingCart className="w-4 h-4 text-[#4A7C59]" />;
    case 'sport': return <Dumbbell className="w-4 h-4 text-[#2A9D8F]" />;
    case 'pharma': return <Pill className="w-4 h-4 text-[#4A7C59]" />;
    case 'kids': return <Baby className="w-4 h-4 text-[#F4A261]" />;
    case 'cafe': return <Coffee className="w-4 h-4 text-[#A2845E]" />;
    case 'auto': return <Car className="w-4 h-4 text-[#457B9D]" />;
    case 'other':
    default:
      return <CreditCard className="w-4 h-4 text-[#E07A5F]" />;
  }
};

// Kept as a compatibility export; both views use the same local encoder.
export const BarcodeSvgRenderer=LoyaltyCodeImage;

export const formatCardNumberSpaced = (num?: string): string => {
  if (!num) return '•••• •••• ••••';
  const clean = num.replace(/\s+/g, '');
  return clean.replace(/(\d{4})/g, '$1 ').trim();
};

export const formatCardNumberDotted = (num?: string): string => {
  if (!num) return '•••• • •••• • ••••';
  const clean = num.replace(/\s+/g, '');
  if (clean.length <= 4) return clean;
  const chunks = clean.match(/.{1,4}/g) || [clean];
  return chunks.join(' • ');
};

const WalletApp: React.FC<WalletProps> = ({ active=true,cards, setCards, onClose, privacyMode=false }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const searchInput=useRef<HTMLInputElement>(null);

  const { user, familyId, isOfflineMode } = useAuth();
  const walletFocusScope=JSON.stringify([user?.uid??null,familyId??null,isOfflineMode]);
  // Capture the scope of the user's explicit open. A new owner/family/privacy
  // state must never briefly reuse a card ID from the previous visit.
  const codeScope=JSON.stringify([walletFocusScope,privacyMode]);
  const codeAccess=active&&(isOfflineMode||Boolean(user&&familyId));
  type BarcodeVisit={id:string;scope:string};
  type BarcodeExit={card:LoyaltyCard;scope:string};
  const [activeBarcodeCard,setActiveBarcodeCard]=useState<BarcodeVisit|null>(null);
  const [leavingBarcodeCard,setLeavingBarcodeCard]=useState<BarcodeExit|null>(null);
  const actualBarcodeCard=codeAccess&&activeBarcodeCard?.scope===codeScope?cards.find(card=>card.id===activeBarcodeCard.id):undefined;
  // Only an ordinary dismiss with the exact still-authorized card may retain
  // the public, data-free exit paint. A replacement/removal cancels it at render.
  const validBarcodeExit=codeAccess&&leavingBarcodeCard?.scope===codeScope&&cards.includes(leavingBarcodeCard.card)?leavingBarcodeCard:null;
  const visibleBarcodeCardId=actualBarcodeCard?.id??validBarcodeExit?.card.id;
  useLayoutEffect(()=>{
    if(activeBarcodeCard&&!actualBarcodeCard)setActiveBarcodeCard(null);
    if(leavingBarcodeCard&&!validBarcodeExit)setLeavingBarcodeCard(null);
  },[activeBarcodeCard,actualBarcodeCard,leavingBarcodeCard,validBarcodeExit]);
  const closeCode=(retain:boolean)=>{
    setLeavingBarcodeCard(retain&&actualBarcodeCard?{card:actualBarcodeCard,scope:codeScope}:null);
    setActiveBarcodeCard(null);
  };
  const [editingCard, setEditingCard] = useState<Partial<LoyaltyCard> | null>(null);
  const [cardToDelete, setCardToDelete] = useState<LoyaltyCard | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  useEffect(()=>{if(!active){setActiveBarcodeCard(null);setLeavingBarcodeCard(null);setEditingCard(null);setCardToDelete(null);setIsScannerOpen(false);}},[active]);
  const scanTrigger=useRef<HTMLButtonElement>(null),restoreScannerFocus=useRef(false);
  useEffect(()=>{if(!isScannerOpen&&restoreScannerFocus.current){restoreScannerFocus.current=false;scanTrigger.current?.focus({preventScroll:true});}},[isScannerOpen]);

  // Form Fields State
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('groceries');
  const [formNumber, setFormNumber] = useState('');
  const [formColor, setFormColor] = useState(COLOR_PALETTES[0].hex);const colorTouched=useRef(false);
  const [formIcon, setFormIcon] = useState('ShoppingBag');
  const [formFormat, setFormFormat] = useState<NonNullable<LoyaltyCard['barcodeFormat']>>('code128');
  const [formSubtitle, setFormSubtitle] = useState('');
  const [formDiscount, setFormDiscount] = useState('');
  const [formBalance, setFormBalance] = useState('');

  const pinKey=walletPinKey(user?.uid,familyId,isOfflineMode);
  const deviceStorage=()=>{try{return window.localStorage;}catch{return null;}};
  const [pinPreference,setPinPreference]=useState(()=>({key:pinKey,ids:readWalletPins(deviceStorage(),pinKey)}));
  const pinIds=pinPreference.key===pinKey?pinPreference.ids:readWalletPins(deviceStorage(),pinKey);
  const pinSet=new Set(pinIds);
  const togglePinned=(id:string)=>{
    if(!pinKey)return;
    const ids=pinSet.has(id)?pinIds.filter(value=>value!==id):[...pinIds,id];
    setPinPreference({key:pinKey,ids});
    if(!writeWalletPins(deviceStorage(),pinKey,ids))toast.warning('Не удалось сохранить закрепление на устройстве.');
  };
  const mutationRef=useRef(false);
  const [busy,setBusy]=useState(false);
  const [saveStatus,setSaveStatus]=useState('');
  const walletRoot=useRef<HTMLDivElement>(null);
  const deleteFocusContext=useRef({scope:walletFocusScope,available:false});
  deleteFocusContext.current={scope:walletFocusScope,available:active&&!cardToDelete&&!editingCard&&!activeBarcodeCard};
  type DeleteOpener={node:HTMLButtonElement;owner:LoyaltyCard;scope:string;denied:boolean};
  const deleteOpener=useRef<DeleteOpener|null>(null),restoreDeleteOpener=useRef<DeleteOpener|null>(null);
  const closeEditor=()=>{if(!mutationRef.current){setIsScannerOpen(false);setEditingCard(null);}};
  const closeDelete=()=>{
    if(mutationRef.current)return;
    const origin=deleteOpener.current;deleteOpener.current=null;
    // The optimistic deletion can detach the actual opener even when the write
    // is denied and the same logical card returns on rollback.
    restoreDeleteOpener.current=active&&origin?.denied&&origin.owner===cardToDelete&&origin.scope===walletFocusScope&&!origin.node.isConnected?origin:null;
    setCardToDelete(null);
  };
  const editorSurface=useModalSurface(closeEditor,{enabled:active&&!!editingCard,initialSelector:'[data-wallet-editor-close]'});
  const deleteSurface=useModalSurface(closeDelete,{enabled:active&&!!cardToDelete,initialSelector:'#cancelDeleteBtn'});
  // Disabled native form controls can drop keyboard focus to BODY during a real
  // write. Keep the existing modal's Escape/Tab owner focused until it settles.
  type FocusHold={root:HTMLElement;previous:HTMLElement|null;scope:string;owner:Partial<LoyaltyCard>};
  const failedFocus=useRef<FocusHold|null>(null);
  const availableDialog=(root:HTMLElement|null):root is HTMLElement=>Boolean(root?.isConnected&&root.matches('[role=dialog][aria-modal=true],[role=alertdialog][aria-modal=true]')&&!root.closest('[inert]')&&root.getClientRects().length&&getComputedStyle(root).visibility!=='hidden');
  const holdWriteFocus=(root:HTMLElement|null,source:HTMLElement,owner:Partial<LoyaltyCard>|null):FocusHold|null=>{
    failedFocus.current=null;
    if(!active||!owner||!availableDialog(root)||!root.contains(source))return null;
    const focused=document.activeElement;
    if(focused!==document.body&&!root.contains(focused))return null;
    const previous=focused instanceof HTMLElement&&focused!==root&&root.contains(focused)?focused:null;
    root.focus({preventScroll:true});
    return {root,previous,scope:walletFocusScope,owner};
  };
  useLayoutEffect(()=>{
    if(busy)return;
    const hold=failedFocus.current;failedFocus.current=null;
    if(!hold||!active||hold.scope!==walletFocusScope||!availableDialog(hold.root))return;
    const sameOwner=(hold.root===editorSurface.ref.current&&hold.owner===editingCard)||(hold.root===deleteSurface.ref.current&&hold.owner===cardToDelete);
    if(!sameOwner||(document.activeElement!==hold.root&&document.activeElement!==document.body))return;
    const previous=hold.previous;
    const target=previous?.isConnected&&hold.root.contains(previous)&&!previous.matches(':disabled')&&!previous.closest('[inert]')&&previous.getClientRects().length&&getComputedStyle(previous).visibility!=='hidden'?previous:hold.root;
    target.focus({preventScroll:true});
  });
  useEffect(()=>{
    if(!active||cardToDelete||editingCard||activeBarcodeCard){
      restoreDeleteOpener.current=null;
      if(!active||deleteOpener.current?.scope!==walletFocusScope)deleteOpener.current=null;
      return;
    }
    const request=restoreDeleteOpener.current;restoreDeleteOpener.current=null;deleteOpener.current=null;
    if(!request||request.scope!==walletFocusScope||request.node.isConnected)return;
    let frame=0;const start=performance.now();
    const restore=()=>{
      const root=walletRoot.current,context=deleteFocusContext.current;
      // Do not steal focus from a different control, modal, route, or actor.
      if(!context.available||context.scope!==request.scope||!root?.isConnected||root.closest('[inert]')||!root.getClientRects().length||document.activeElement!==document.body||document.querySelector('[aria-modal=true]:not([inert])'))return;
      const row=Array.from(root.querySelectorAll<HTMLElement>('[data-wallet-card]')).find(el=>el.dataset.walletCard===request.owner.id);
      const target=row?.querySelector<HTMLButtonElement>('button[data-wallet-delete-opener]');
      if(target?.isConnected&&!target.disabled&&!target.closest('[inert]')&&target.getClientRects().length&&getComputedStyle(target).visibility!=='hidden'){
        target.focus({preventScroll:true});
        if(document.activeElement===target){target.scrollIntoView({block:'nearest',inline:'nearest'});return;}
      }
      if(performance.now()-start<1200)frame=requestAnimationFrame(restore);
    };
    frame=requestAnimationFrame(restore);
    return()=>cancelAnimationFrame(frame);
  },[active,cardToDelete,editingCard,activeBarcodeCard,walletFocusScope]);
  useBodyScrollLock(active&&(!!editingCard||!!cardToDelete));
  const viewport=useMobileViewport();
  const duplicateCode=Boolean(formNumber.trim())&&cards.some(card=>card.id!==editingCard?.id&&(card.barcodeFormat||'code128')===formFormat&&normalizeLoyaltyCode(card.number,formFormat)===normalizeLoyaltyCode(formNumber,formFormat));

  // Counts for each category
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: cards.length };
    CATEGORIES.forEach(cat => {
      if (cat.id !== 'all') {
        counts[cat.id] = cards.filter(c => resolveWalletCategory(c.category) === cat.id).length;
      }
    });
    return counts;
  }, [cards]);

  // Visible categories (hide empty categories except 'all')
  const visibleCategories = useMemo(() => {
    return CATEGORIES.filter(cat => cat.id === 'all' || (categoryCounts[cat.id] || 0) > 0);
  }, [categoryCounts]);

  // If selected category has become empty, fallback to 'all'
  useEffect(() => {
    if (selectedCategory !== 'all' && (categoryCounts[selectedCategory] || 0) === 0) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, categoryCounts]);

  // Filtered Cards
  const filteredCards = useMemo(() => {
    return cards.filter(card => {
      const matchesSearch = walletMatchesSearch(card, searchQuery);
      const matchesCat = selectedCategory === 'all' || resolveWalletCategory(card.category) === selectedCategory;
      return matchesSearch && matchesCat;
    });
  }, [cards, searchQuery, selectedCategory]);

  // Open Edit/Add Modal
  const handleOpenAddModal = () => {
    setLeavingBarcodeCard(null);
    setSaveStatus('');
    setEditingCard({
      id: undefined,
      name: '',
      number: '',
      color: '#4a7c59',
      icon: 'ShoppingBag',
      category: 'groceries',
      barcodeFormat: 'code128',
      subtitle: '',
      discount: '',
      balance: ''
    });
    setFormName('');
    setFormCategory('groceries');
    setFormNumber('');
    colorTouched.current=false;setFormColor('#4a7c59');
    setFormIcon('ShoppingBag');
    setFormFormat('code128');
    setFormSubtitle('');
    setFormDiscount('');
    setFormBalance('');
  };

  const handleOpenEditModal = (card: LoyaltyCard) => {
    setLeavingBarcodeCard(null);
    setSaveStatus('');
    setEditingCard(card);
    setFormName(card.name);
    setFormCategory(walletEditorCategory(card.category));
    setFormNumber(card.number);
    colorTouched.current=false;setFormColor(resolveWalletColor(card.color));
    setFormIcon(card.icon || 'ShoppingBag');
    setFormFormat(card.barcodeFormat || 'code128');
    setFormSubtitle(card.subtitle || '');
    setFormDiscount(card.discount && card.discount.toLowerCase() !== 'активна' ? card.discount : '');
    setFormBalance(card.balance && card.balance.toLowerCase() !== 'активна' ? card.balance : '');
    if (activeBarcodeCard?.id === card.id) {
      setActiveBarcodeCard(null);
    }
  };

  const handleSaveCard = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(mutationRef.current)return;
    const cleanNumber=normalizeLoyaltyCode(formNumber,formFormat);
    if(!formName.trim()||!cleanNumber.trim()){toast.warning('Введите название и номер карты');return;}
    const encoded=generateLoyaltyCode(cleanNumber,formFormat);
    const unchangedLegacy=Boolean(editingCard?.id&&editingCard.number===formNumber&&(editingCard.barcodeFormat||'code128')===formFormat);
    if(!encoded.ok&&!unchangedLegacy){toast.warning('error' in encoded?encoded.error:'Проверьте код карты');return;}
    if(!familyId&&!isOfflineMode){toast.error('Семейный аккаунт недоступен');return;}

    const cardData: LoyaltyCard = {
      id: editingCard?.id || Date.now().toString() + Math.random().toString(36).substring(2, 7),
      name: formName.trim(),
      number: cleanNumber,
      color: editingCard?.id&&!colorTouched.current&&editingCard.color?editingCard.color:formColor,
      icon: formIcon,
      ...walletCategoryPatch(formCategory),
      barcodeFormat: formFormat,
      subtitle: formSubtitle.trim() || 'Карта лояльности',
      discount: formDiscount.trim(),
      balance: formBalance.trim()
    };

    const heldFocus=holdWriteFocus(editorSurface.ref.current,e.currentTarget,editingCard);
    mutationRef.current=true;setBusy(true);
    try{
      if(familyId){
        if(editingCard?.id)await updateItem(familyId,'loyalty',editingCard.id,cardData);
        else await addItem(familyId,'loyalty',cardData);
      }else setCards(editingCard?.id?cards.map(c=>c.id===editingCard.id?{...c,...cardData}:c):[cardData,...cards]);
      setIsScannerOpen(false);setEditingCard(null);setSaveStatus('Карта сохранена');
    }catch{failedFocus.current=heldFocus;toast.error('Не удалось сохранить карту. Введённые данные сохранены в форме.');}
    finally{mutationRef.current=false;setBusy(false);}
  };

  const confirmDelete = async (id: string,source:HTMLButtonElement) => {
    if(mutationRef.current)return;
    if(!familyId&&!isOfflineMode){toast.error('Семейный аккаунт недоступен');return;}
    const heldFocus=holdWriteFocus(deleteSurface.ref.current,source,cardToDelete);
    mutationRef.current=true;setBusy(true);
    try{
      if(familyId)await deleteItem(familyId,'loyalty',id);
      else setCards(cards.filter(c=>c.id!==id));
      setCardToDelete(null);setSaveStatus('');
      if(activeBarcodeCard?.id===id)setActiveBarcodeCard(null);
      if(editingCard?.id===id)setEditingCard(null);
    }catch{
      failedFocus.current=heldFocus;
      const origin=deleteOpener.current;
      if(origin?.owner===cardToDelete&&origin.scope===walletFocusScope)origin.denied=true;
      toast.error('Не удалось удалить карту');
    }
    finally{mutationRef.current=false;setBusy(false);}
  };



  return (
    <div ref={walletRoot} data-wallet-root data-warm-wallet="true" className="space-y-3 w-full min-w-0 text-[var(--terra-ink)] font-sans pb-4">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div><h1 className={PAGE_HEADING}>Карты лояльности</h1>{onClose&&<button type="button" onClick={onClose} className="solis-action-quiet" aria-label="Все сервисы"><ChevronLeft size={16}/><span className="solis-wallet-back-label">Сервисы</span></button>}</div>
        <button type="button" onClick={handleOpenAddModal} aria-label="Добавить карту" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY+' solis-action-primary solis-wallet-add'}>
          <Plus size={16} aria-hidden="true"/>
          <span>Добавить карту</span>
        </button>
      </header>
      <p role="status" data-testid="wallet-save-status" className={saveStatus?'text-sm text-[var(--terra-primary-text)] break-words':'sr-only'}>{saveStatus}</p>

      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--terra-muted)] pointer-events-none"/>
            <input
              ref={searchInput}
              type="text"
              value={searchQuery}
              onChange={e=>setSearchQuery(e.target.value)}
              placeholder="Поиск карт" aria-label="Поиск карт"
              className="w-full min-w-0 min-h-[44px] pl-9 pr-11 rounded-xl border border-[var(--terra-control-border)] bg-[var(--terra-surface)] text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
            />
            {searchQuery&&<button type="button" onClick={()=>{setSearchQuery('');searchInput.current?.focus();}} aria-label="Очистить поиск карт" className={ICON_ACTION+' absolute right-0 top-1/2 -translate-y-1/2 text-[var(--terra-muted)]'}><X size={16} aria-hidden="true"/></button>}
          </div>
          <div role="group" aria-label="Вид карт" className="flex shrink-0 items-center rounded-xl bg-[var(--terra-soft)]">
            {(['grid','list'] as const).map(mode=>{
              const selected=viewMode===mode;
              const label=mode==='grid'?'Сетка':'Список';
              const Icon=mode==='grid'?Grid:List;
              return <button key={mode} type="button" onClick={()=>setViewMode(mode)} aria-pressed={selected} aria-label={label} title={label}
                className={ICON_ACTION+' '+(selected?'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]':'text-[var(--terra-muted)] hover:bg-[var(--terra-primary-soft)]')}>
                <Icon size={17} aria-hidden="true"/>
              </button>;
            })}
          </div>
        </div>
        <div role="group" aria-label="Категории карт" className={FILTER_RAIL}>
          {visibleCategories.map(cat=>{
            const isActive=selectedCategory===cat.id;
            return <button key={cat.id} type="button" onClick={()=>setSelectedCategory(cat.id)} aria-pressed={isActive}
              className={FILTER_CHIP+' '+(isActive?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>
              <span>{cat.name}</span>
              {cat.id==='all'&&<span className="text-xs tabular-nums">{categoryCounts.all}</span>}
            </button>;
          })}
        </div>
      </div>

      {filteredCards.length===0?(
        <TerraEmptyState className={SURFACE_SHELL} message={cards.length?'Карты не найдены':'Карт пока нет'}
          detail={cards.length?'Попробуй другой запрос или покажи все карты.':'Добавь первую карту, чтобы показать её код на кассе.'}>
          {!!cards.length&&<button type="button" onClick={()=>{setSearchQuery('');setSelectedCategory('all');searchInput.current?.focus();}} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>Сбросить фильтры</button>}
        </TerraEmptyState>
      ):(
        <div data-wallet-view={viewMode} className={viewMode==='grid'?'terra-wallet-grid grid items-start gap-2':SURFACE_SHELL+' divide-y divide-[var(--terra-border)]'}>
          {orderWalletPins(filteredCards,pinIds).map(card=>(
            <div key={card.id} data-wallet-card={card.id} className={(viewMode==='grid'?SURFACE_SHELL:'')+' flex min-w-0 items-center gap-1 p-2'}>
              <div className="solis-wallet-face-wrap min-w-0 flex-1" data-solis-wallet-tilt={viewMode==='grid'?true:undefined}>
              <button type="button" data-wallet-code-trigger onClick={()=>{setLeavingBarcodeCard(null);setActiveBarcodeCard({id:card.id,scope:codeScope});}} aria-label={'Показать код: '+card.name}
                style={{'--warm-card-color':resolveWalletColor(card.color),'--solis-wallet-tone':walletFaceTone(card.color)} as React.CSSProperties} className="warm-wallet-face flex flex-1 items-center gap-2 min-w-0 min-h-[44px] rounded-xl px-1 text-left hover:bg-[var(--terra-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] terra-press">
                <span aria-hidden="true" className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-white [&>svg]:w-5 [&>svg]:h-5" style={{backgroundColor:resolveWalletColor(card.color)}}>{getCardIcon(card.icon)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{card.name}</span>
                  <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--terra-muted)]">
                    {pinSet.has(card.id)&&<span aria-label="Закреплена" title="Закреплена" className="text-[var(--terra-primary-text)]"><Pin size={12} aria-hidden="true"/></span>}
                    {walletCategoryLabel(card.category)}
                  </span>
                  {!privacyMode&&(card.discount&&card.discount.toLowerCase()!=='активна'||card.balance&&card.balance.toLowerCase()!=='активна')&&
                    <span className="flex flex-wrap gap-x-2 text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">
                      {card.discount&&card.discount.toLowerCase()!=='активна'&&<span>{card.discount}</span>}
                      {card.balance&&card.balance.toLowerCase()!=='активна'&&<span>{card.balance}</span>}
                    </span>}
                </span>
                <span className="warm-wallet-format">{card.barcodeFormat==='qr'?'QR':card.barcodeFormat==='ean13'?'EAN-13':card.barcodeFormat==='ean8'?'EAN-8':card.barcodeFormat==='aztec'?'Aztec':card.barcodeFormat==='other'?'Другой код':'Code 128'}</span>
                <span className="warm-wallet-show-code"><QrCode aria-hidden="true" size={16}/><span>Показать код</span></span>
              </button></div>
              <div className="warm-wallet-card-actions"><button type="button" aria-label="Редактировать карту" title="Редактировать карту" onClick={()=>handleOpenEditModal(card)} className={ICON_ACTION+' text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]'}><Edit2 size={16} aria-hidden="true"/></button>
              <button type="button" data-wallet-delete-opener aria-label="Удалить карту" title="Удалить карту" onClick={(event)=>{const node=event.currentTarget;deleteOpener.current=document.activeElement===node?{node,owner:card,scope:walletFocusScope,denied:false}:null;restoreDeleteOpener.current=null;setLeavingBarcodeCard(null);setCardToDelete(card);}} className={ICON_ACTION+' text-[var(--terra-muted)] hover:text-[var(--terra-danger-text)] hover:bg-[var(--terra-danger-soft)]'}><Trash2 size={16} aria-hidden="true"/></button></div>
            </div>
          ))}
        </div>
      )}

      {/* 5. Barcode View Modal (Terra Mobile Loyalty Card Spec matching Mockup 2) */}
      {active&&visibleBarcodeCardId && (
        <LoyaltyCardMobileModal key={codeScope+':'+visibleBarcodeCardId} open={Boolean(actualBarcodeCard)} onExited={()=>setLeavingBarcodeCard(current=>current===validBarcodeExit?null:current)}
          card={actualBarcodeCard??null}
          privacyMode={privacyMode}
          pinned={Boolean(actualBarcodeCard&&pinSet.has(actualBarcodeCard.id))}
          onTogglePinned={pinKey&&actualBarcodeCard?()=>togglePinned(actualBarcodeCard.id):undefined}
          onClose={()=>closeCode(true)}
          onEdit={(card) => {
            closeCode(false);
            handleOpenEditModal(card);
          }}
          onDelete={(card) => {
            deleteOpener.current=null;restoreDeleteOpener.current=null;
            closeCode(false);
            setCardToDelete(card);
          }}
          currentUserInitial="Я"
        />
      )}

      {/* 6. Add / Edit Card Modal (Terra Design Prototype 3) */}
      {active&&editingCard && createPortal(
        <div data-solis-portal="true" className="fixed inset-0 z-[2000] flex items-end md:items-center justify-center p-0 md:p-4 bg-black/40" style={viewport.height===null?undefined:{height:viewport.height,bottom:'auto'}}>
          <div {...editorSurface} role="dialog" aria-modal="true" aria-label={editingCard.id?'Редактировать карту':'Новая карта'} aria-busy={busy} data-testid="terra-wallet-editor" data-warm-wallet="true" className="terra-compact-editor relative w-full max-w-[490px] bg-[var(--terra-surface)] text-[var(--terra-ink)] md:rounded-2xl shadow-lg overflow-hidden flex flex-col min-h-0 md:border border-[var(--terra-border)] h-full md:h-auto max-h-full md:max-h-[90dvh] pt-[env(safe-area-inset-top,0px)]">
            
            {/* Modal Header */}
            <div className="shrink-0 px-4 py-2 flex items-center justify-between gap-2 border-b border-[var(--terra-border)]">
              <h2 className="min-w-0 break-words text-lg font-semibold text-[var(--terra-ink)]">
                {editingCard.id ? 'Редактировать карту' : 'Новая карта'}
              </h2>

              <button 
                type="button"
                data-wallet-editor-close disabled={busy} onClick={closeEditor}
                className={ICON_ACTION+' hover:bg-[var(--terra-soft)]'}
                title="Закрыть" aria-label="Закрыть редактор карты"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSaveCard} className="flex flex-col flex-1 min-h-0">
              <fieldset disabled={busy} className="p-4 flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-y-contain flex flex-col gap-3">

              {isScannerOpen?<WalletScanner onClose={()=>{restoreScannerFocus.current=true;setIsScannerOpen(false);}} onResult={(payload,format)=>{setFormNumber(payload);setFormFormat(format);restoreScannerFocus.current=true;setIsScannerOpen(false);}}/>:
              <button ref={scanTrigger} type="button" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' w-full'} onClick={()=>setIsScannerOpen(true)}><Camera size={18}/>Сканировать карту или фото</button>}
              {/* Store Name Field */}
              <div>
                <label htmlFor="wallet-name" className="block text-xs font-medium text-[var(--terra-muted)] mb-1.5">
                  Название магазина / сети
                </label>
                <input 
                  type="text"
                  required
                  id="wallet-name" value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Например, Лента"
                  className="w-full min-w-0 h-11 px-4 rounded-xl bg-[var(--terra-soft)] text-sm font-bold text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--terra-focus)] transition-none"
                />
              </div>

              {/* Category & Subtitle Fields */}
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="wallet-category" className="block text-xs font-medium text-[var(--terra-muted)] mb-1.5">
                    Категория
                  </label>
                  <select 
                    id="wallet-category" value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-w-0 h-11 px-3.5 rounded-xl bg-[var(--terra-soft)] text-sm font-medium text-[var(--terra-ink)] focus:outline-none focus:ring-1 focus:ring-[var(--terra-focus)] transition-none"
                  >
                    {editingCard?.id && walletEditorCategory(editingCard.category)===KEEP_WALLET_CATEGORY && <option value={KEEP_WALLET_CATEGORY}>Прежняя категория (Другое)</option>}
                    {CATEGORIES.filter(c => c.id !== 'all').map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="wallet-subtitle" className="block text-xs font-medium text-[var(--terra-muted)] mb-1.5">
                    Программа / Тип
                  </label>
                  <input 
                    type="text"
                    id="wallet-subtitle" value={formSubtitle}
                    onChange={(e) => setFormSubtitle(e.target.value)}
                    placeholder="Клубная карта"
                    className="w-full min-w-0 h-11 px-3.5 rounded-xl bg-[var(--terra-soft)] text-sm font-medium text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--terra-focus)] transition-none"
                  />
                </div>
              </div>

              {/* Card Number Field */}
              <div>
                <label htmlFor="wallet-number" className="block text-xs font-medium text-[var(--terra-muted)] mb-1.5">
                  Номер карты / штрихкода
                </label>
                <div className="relative">
                  <input 
                    type="text"
                    required
                    id="wallet-number" value={formNumber}
                    onChange={(e) => setFormNumber(e.target.value)}
                    placeholder="Номер карты"
                    className="w-full min-w-0 h-11 pl-4 pr-10 rounded-xl bg-[var(--terra-soft)] text-base md:text-sm font-mono tracking-wider font-bold text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--terra-focus)] transition-none"
                  />
                  <Barcode className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--terra-muted)]" />
                </div>
              </div>

              {duplicateCode&&<p role="status" className="text-sm text-[var(--terra-danger-text)]">Карта с таким кодом уже есть в кошельке. Проверьте, нужна ли ещё одна.</p>}
              {/* Barcode Format Selector */}
              <div>
                <label className="block text-xs font-medium text-[var(--terra-muted)] mb-1.5">
                  Формат штрихкода
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['code128','ean13','ean8','qr'] as const).map(format=>(
                    <button key={format} type="button" aria-pressed={formFormat===format} onClick={()=>setFormFormat(format)}
                      className={`flex items-center justify-center gap-1 min-h-[44px] min-w-0 px-1 rounded-xl text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${formFormat===format?'bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]':'bg-[var(--terra-soft)] text-[var(--terra-ink)] hover:bg-[var(--terra-primary-soft)]'}`}>
                      {format==='qr'?<QrCode className="w-4 h-4"/>:<Barcode className="w-4 h-4"/>}
                      <span>{{code128:'Code 128',ean13:'EAN-13',ean8:'EAN-8',qr:'QR'}[format]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Barcode Live Preview Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[var(--terra-muted)]">
                    Предпросмотр кода
                  </label>
                </div>

                <div 
                  className={SURFACE_SHELL+' flex w-full flex-col items-center justify-center bg-[var(--terra-soft)] p-2'}
                >
                  <div className="bg-white px-3 py-2 rounded-xl flex flex-col items-center w-full max-w-[340px]">
                    <div className="w-full flex justify-center py-1">
                      <BarcodeSvgRenderer 
                        code={formNumber} 
                        format={formFormat} 
                        height={52} 
                      />
                    </div>
                    <p className="max-w-full break-all whitespace-pre-wrap font-mono text-xs font-semibold text-stone-900 mt-1">
                      {formNumber?normalizeLoyaltyCode(formNumber,formFormat):''}
                    </p>
                  </div>
                </div>
              </div>

              {/* Color Swatches Picker (10 colors from Prototype) */}
              <div>
                <label className="block text-xs font-medium text-[var(--terra-muted)] mb-2">
                  Цвет карты
                </label>
                <div className="flex flex-wrap gap-1">
                  {!COLOR_PALETTES.some(palette=>palette.hex===formColor)&&<span className="inline-flex items-center gap-2 min-h-[44px] text-xs"><span className="w-7 h-7 rounded-full border border-[var(--terra-control-border)]" style={{backgroundColor:formColor}}/>Сохранённый цвет</span>}
                  {COLOR_PALETTES.map(palette => {
                    const isSelected = formColor.toLowerCase() === palette.hex.toLowerCase();
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        onClick={() => {colorTouched.current=true;setFormColor(palette.hex);}}
                        title={palette.name} aria-label={palette.name} aria-pressed={isSelected}
                        className={ICON_ACTION+(isSelected?' ring-1 ring-[var(--terra-ink)]':'')}
                      >
                        <span className="w-7 h-7 rounded-full flex items-center justify-center border border-[var(--terra-control-border)]" style={{backgroundColor:palette.hex}}>{isSelected&&<Check className="w-4 h-4 text-black bg-white rounded-full" aria-hidden="true"/>}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Icon Selector (10 Icons from Prototype) */}
              <div>
                <label className="block text-xs font-medium text-[var(--terra-muted)] mb-2">
                  Иконка карты
                </label>
                <div className="flex flex-wrap gap-1">
                  {ICON_LIST.map(item => {
                    const IconComp = item.icon;
                    const isSelected = formIcon === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setFormIcon(item.id)}
                        title={item.name} aria-label={item.name} aria-pressed={isSelected}
                        className={ICON_ACTION+' '+(isSelected?'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)] ring-1 ring-[var(--terra-primary-text)]':'hover:bg-[var(--terra-soft)]')}
                      >
                        <IconComp className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional: Cashback & Balance */}
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="wallet-discount" className="block text-xs font-medium text-[var(--terra-muted)] mb-1">
                    Скидка / Статус
                  </label>
                  <input 
                    type="text"
                    id="wallet-discount" value={formDiscount}
                    onChange={(e) => setFormDiscount(e.target.value)}
                    placeholder="5% кэшбэк"
                    className="w-full min-w-0 h-11 px-3.5 rounded-xl bg-[var(--terra-soft)] text-sm font-medium text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--terra-focus)] transition-none"
                  />
                </div>

                <div>
                  <label htmlFor="wallet-balance" className="block text-xs font-medium text-[var(--terra-muted)] mb-1">
                    Баланс / Заметка
                  </label>
                  <input 
                    type="text"
                    id="wallet-balance" value={formBalance}
                    onChange={(e) => setFormBalance(e.target.value)}
                    placeholder="450 ₽"
                    className="w-full min-w-0 h-11 px-3.5 rounded-xl bg-[var(--terra-soft)] text-sm font-medium text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--terra-focus)] transition-none"
                  />
                </div>
              </div>

              </fieldset>
              {/* Submit Primary Action */}
              <footer className="shrink-0 flex flex-wrap justify-end gap-2 border-t border-[var(--terra-border)] px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
                <button type="button" disabled={busy} onClick={closeEditor} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>Отмена</button>
                <button 
                  type="submit" disabled={busy}
                  className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}
                >
                  <span>{busy?'Сохранение…':editingCard.id ? 'Сохранить карту' : 'Добавить в кошелёк'}</span>
                  <Check className="w-5 h-5 stroke-[2.5]" />
                </button>
              </footer>

            </form>

          </div>
        </div>,document.body
      )}

      {/* 7. Delete Confirmation Dialog (Terra Design Spec) */}
      {active&&cardToDelete && createPortal(
        <div data-solis-portal="true" id="deleteConfirmDialog" className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-black/40">
          <div {...deleteSurface} role="alertdialog" aria-modal="true" aria-label="Удалить карту?" aria-busy={busy} className="w-full max-w-sm max-h-[90dvh] overflow-y-auto bg-[var(--terra-surface)] text-[var(--terra-ink)] rounded-2xl p-4 shadow-lg flex flex-col items-center text-center border border-[var(--terra-border)]">
            <div className="w-11 h-11 rounded-xl bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)] flex items-center justify-center mb-3">
              <AlertTriangle className="w-6 h-6" />
            </div>
            
            <h3 className="font-headline font-semibold text-lg text-[var(--terra-ink)]">
              Удалить карту?
            </h3>
            
            <p className="text-[var(--terra-muted)] text-sm font-sans mt-2">
              Карта «{cardToDelete.name}» будет удалена из общего семейного доступа для всех членов семьи.
            </p>

            <div className="flex items-center gap-3 w-full mt-6">
              <button 
                type="button"
                id="cancelDeleteBtn"
                disabled={busy} onClick={closeDelete}
                className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' flex-1'}
              >
                Отмена
              </button>
              <button 
                type="button"
                id="confirmDeleteBtn" disabled={busy}
                onClick={(event) => confirmDelete(cardToDelete.id,event.currentTarget)}
                className={TOOLBAR_ACTION+' flex-1 bg-[var(--terra-danger-solid)] text-[var(--terra-on-danger)] hover:bg-[var(--terra-danger-hover)]'}
              >
                Удалить
              </button>
            </div>
          </div>
        </div>,document.body
      )}

    </div>
  );
};

export default WalletApp;
