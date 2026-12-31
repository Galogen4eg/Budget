import React, { useState, useMemo, useRef, useLayoutEffect } from 'react';
import {motion} from 'framer-motion';
import {createPortal} from 'react-dom';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import { useModalSurface } from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import useModalBackHandler from '../hooks/useModalBackHandler';
import { 
  X, Star, Copy, Check, Edit2, Trash2, Lightbulb, ShieldCheck,
  ShoppingBag, ShoppingCart, Utensils,
  Car, Coffee, Dumbbell, Pill, Baby, CreditCard
} from 'lucide-react';
import { LoyaltyCard } from '../types';
import { toast } from 'sonner';
import { LoyaltyCodeImage } from './LoyaltyCodeImage';
import { normalizeLoyaltyCode } from '../utils/loyaltyCode';

interface LoyaltyCardMobileModalProps {
  open?:boolean;onExited?:()=>void;
  card: LoyaltyCard|null;
  onClose: () => void;
  onEdit: (card: LoyaltyCard) => void;
  onDelete: (card: LoyaltyCard) => void;
  currentUserInitial?: string;
  pinned?:boolean;
  privacyMode?:boolean;
  onTogglePinned?:()=>void;
}

import {Pin} from 'lucide-react';
import { resolveWalletColor, walletCategoryLabel } from '../utils/walletPresentation';

export const getCardIconElement = (iconName?: string) => {
  switch (iconName) {
    case 'ShoppingCart': return <ShoppingCart className="w-6 h-6 text-white" />;
    case 'Utensils': return <Utensils className="w-6 h-6 text-white" />;
    case 'Car': return <Car className="w-6 h-6 text-white" />;
    case 'Star': return <Star className="w-6 h-6 text-white" />;
    case 'Coffee': return <Coffee className="w-6 h-6 text-white" />;
    case 'Dumbbell': return <Dumbbell className="w-6 h-6 text-white" />;
    case 'Pill': return <Pill className="w-6 h-6 text-white" />;
    case 'Baby': return <Baby className="w-6 h-6 text-white" />;
    case 'CreditCard': return <CreditCard className="w-6 h-6 text-white" />;
    case 'ShoppingBag':
    default:
      return <ShoppingBag className="w-6 h-6 text-white" />;
  }
};

export const formatSpacedCardDigits = (num: string): string => {
  const clean = (num || '').replace(/\s+/g, '');
  if (!clean) return 'Номер не указан';
  return clean.replace(/(\d{4})/g, '$1 ').trim();
};

export const LoyaltyCardMobileModal: React.FC<LoyaltyCardMobileModalProps> = ({
  open=true,onExited,card,
  onClose,
  onEdit,
  onDelete,
  currentUserInitial: _currentUserInitial,
  pinned=false,privacyMode=false,
  onTogglePinned
}) => {
  const [copied, setCopied] = useState(false);
  const [isMaxBrightness, setIsMaxBrightness] = useState(false);
  const surface=useModalSurface(onClose,{enabled:open,initialSelector:'[aria-label="Закрыть модальное окно"]'});
  useBodyScrollLock(open);
  useModalBackHandler(open,onClose);
  const pose=useSolisModalMotion(open,onExited,surface.ref);

  const cleanNumber = useMemo(() => {
    return card?normalizeLoyaltyCode(card.number||'',card.barcodeFormat||'code128'):'';
  }, [card?.number,card?.barcodeFormat]);

  const categoryLabel = useMemo(() => {
    return card?walletCategoryLabel(card.category):'';
  }, [card?.category]);

  const cardColor = resolveWalletColor(card?.color);

  const handleCopy = async () => {
    if(!open||!card?.number?.trim()){toast.error('Номер карты отсутствует');return;}
    try{if(!navigator.clipboard)throw new Error('Буфер обмена недоступен');await navigator.clipboard.writeText(cleanNumber);setCopied(true);setTimeout(()=>setCopied(false),2000);}catch{toast.error('Не удалось скопировать номер карты');}
  };

  // Measure only non-identifying layout dimensions. Do not retain a screenshot,
  // card label, code, number, balance, value, user-derived text or live control.
  const exitSize=useRef({heading:70,code:220});
  useLayoutEffect(()=>{
    const panel=surface.ref.current;if(!open||!panel)return;
    const heading=panel.querySelector<HTMLElement>('.terra-wallet-code-heading');
    const code=panel.querySelector<HTMLElement>('.terra-wallet-code-image');
    const measure=()=>{if(heading?.offsetHeight)exitSize.current.heading=heading.offsetHeight;if(code?.offsetHeight)exitSize.current.code=code.offsetHeight;};
    measure();const observer=new ResizeObserver(measure);if(heading)observer.observe(heading);if(code)observer.observe(code);return()=>observer.disconnect();
  },[open,surface.ref]);
  useLayoutEffect(()=>{if(!open){setCopied(false);setIsMaxBrightness(false);}},[open]);

  if(!open&&pose.reduced)return null;
  return createPortal(
    <div data-solis-portal="true" data-solis-wallet-code-overlay data-solis-overlay-present={open} aria-hidden={!open||undefined} {...(!open?{inert:''}:{})} className="terra-wallet-code-overlay fixed inset-0 z-[2500] flex items-center justify-center p-0 sm:p-4 font-body">
      <motion.div aria-hidden="true" className="solis-overlay-scrim absolute inset-0" initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={open?onClose:undefined}/>
      <motion.div {...surface} style={pose.closedHeight?{height:pose.closedHeight}:undefined} role={open?'dialog':undefined} aria-modal={open?'true':undefined} aria-label={open?'Карта лояльности':undefined} aria-hidden={!open||undefined} data-warm-wallet="true"
        initial={pose.reduced?false:pose.closedPose} animate={pose.panel}
        className="terra-wallet-code-dialog solis-wallet-code-dialog relative w-full h-full sm:h-auto sm:max-w-lg bg-[var(--terra-canvas)] text-[var(--terra-ink)] flex flex-col sm:rounded-2xl sm:border sm:border-[var(--terra-border)] max-h-[100dvh] sm:max-h-[92dvh] overflow-hidden">
        {open&&card&&<>
        <header className="shrink-0 pt-[env(safe-area-inset-top,0px)] border-b border-[var(--terra-border)]">
          <div className="min-h-14 px-4 flex items-center justify-between gap-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:min-h-11">
            <h1 className="font-headline text-lg font-semibold">Карта лояльности</h1>
            <div className="flex shrink-0 items-center gap-1">
              {onTogglePinned&&<button type="button" onClick={onTogglePinned} aria-label="Закрепить карту" aria-pressed={pinned}
                title={pinned?'Открепить карту':'Закрепить карту'}
                className={'w-11 h-11 shrink-0 rounded-xl flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] '+(pinned?'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]':'text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]')}>
                <Pin size={18} fill={pinned?'currentColor':'none'} aria-hidden="true"/>
              </button>}
            <button type="button" onClick={onClose} aria-label="Закрыть модальное окно" className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center hover:bg-[var(--terra-soft)] terra-press"><X size={22}/></button>
            </div>
          </div>
        </header>
        <main data-wallet-code-scroll className="terra-wallet-code-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-5 space-y-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:grid [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:content-start [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:items-start [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:gap-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:space-y-0 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:p-2">
          <section className="terra-wallet-code-heading [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:col-start-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-start-1 rounded-xl border border-[var(--terra-border)] bg-[var(--terra-surface)] p-2 flex items-start gap-2">
            <div className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center" style={{backgroundColor:cardColor}}>{getCardIconElement(card.icon)}</div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-[var(--terra-muted)]">{categoryLabel}</p>
              <h2 className="text-lg font-semibold break-words [overflow-wrap:anywhere]">{card.name}</h2>
              {card.subtitle&&<p className="text-sm break-words [overflow-wrap:anywhere]">{card.subtitle}</p>}
              {!privacyMode&&card.balance&&card.balance.toLowerCase()!=='активна'&&<p className="text-sm break-words [overflow-wrap:anywhere]">{card.balance}</p>}
            </div>
          </section>
          <div className={`terra-wallet-code-image min-w-0 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:col-start-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-start-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-span-3 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:self-start [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:p-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:[&>img[data-loyalty-code=qr]]:max-h-[112px] [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:[&>img[data-loyalty-code=qr]]:w-auto rounded-xl bg-white p-2 sm:p-3 flex flex-col items-center border border-[var(--terra-border)] ${isMaxBrightness?'ring-2 ring-black':''}`}>
            <LoyaltyCodeImage code={cleanNumber} format={card.barcodeFormat||'code128'} height={card.barcodeFormat==='ean13'?144:112}/>
            <p className="mt-2 text-base font-semibold text-stone-900 text-center break-all whitespace-pre-wrap select-text">{cleanNumber||'Номер не указан'}</p>
          </div>
          <div className="flex flex-wrap gap-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:col-start-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-start-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:flex-col">          <button type="button" disabled={!cleanNumber} onClick={handleCopy} className="flex-1 min-w-0 min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[var(--terra-primary-text)] hover:bg-[var(--terra-soft)] terra-press disabled:opacity-50">
            {copied?<Check size={18}/>:<Copy size={18}/>} Скопировать номер
          </button>
          <button type="button" aria-pressed={isMaxBrightness} onClick={()=>setIsMaxBrightness(v=>!v)} className="flex-1 min-w-0 min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-sm text-[var(--terra-ink)] hover:bg-[var(--terra-soft)] terra-press"><Lightbulb size={18}/>Контрастный режим</button>
          </div>
          <p role="status" className="sr-only">{copied?'Номер скопирован':''}</p>
          <p className="text-xs text-center text-[var(--terra-muted)] [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:col-start-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-start-3">Если сканер не считывает код, предъявите номер карты.</p>
        </main>
          <div data-wallet-code-actions className="shrink-0 flex gap-2 border-t border-[var(--terra-border)] bg-[var(--terra-surface)] px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
            <button type="button" onClick={()=>onEdit(card)} className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[var(--terra-soft)] text-sm font-semibold terra-press"><Edit2 size={18}/>Редактировать</button>
            <button type="button" onClick={()=>onDelete(card)} aria-label="Удалить карту" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-[var(--terra-danger-text)] hover:bg-[var(--terra-danger-soft)] terra-press"><Trash2 size={18}/></button>
          </div>

        </>}
        {!open&&<WalletCodeExitPaint size={exitSize.current}/>}
      </motion.div>
    </div>,document.body
  );
};

// This is an inert visual redaction of the recognizable dialog layout, not a
// clone of the card. Only literal non-sensitive labels and vector icons remain.
function WalletCodeExitPaint({size}:{size:{heading:number;code:number}}){
 return <div data-wallet-exit-paint aria-hidden="true" className="absolute inset-0 flex flex-col pointer-events-none select-none">
  <header className="shrink-0 pt-[env(safe-area-inset-top,0px)] border-b border-[var(--terra-border)]">
   <div className="min-h-14 px-4 flex items-center justify-between gap-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:min-h-11">
    <span className="font-headline text-lg font-semibold">Карта лояльности</span>
    <div className="flex items-center gap-1"><span className="w-11 h-11 flex items-center justify-center text-[var(--terra-muted)]"><Pin size={18}/></span><span className="w-11 h-11 flex items-center justify-center"><X size={22}/></span></div>
   </div>
  </header>
  <div className="flex-1 min-h-0 overflow-hidden p-3 sm:p-5 space-y-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:grid [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:content-start [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:gap-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:space-y-0 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:p-2">
   <div style={{height:size.heading}} className="rounded-xl border border-[var(--terra-border)] bg-[var(--terra-surface)] p-2 flex items-center gap-2 overflow-hidden">
    <span className="w-11 h-11 flex items-center justify-center rounded-xl bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]"><CreditCard size={22}/></span>
    <div className="flex flex-col gap-2 flex-1"><span className="w-24 h-2 rounded-full bg-[var(--terra-ink)] opacity-[.14]"/><span className="w-1/2 h-3 rounded-full bg-[var(--terra-ink)] opacity-[.17]"/></div>
   </div>
   <div style={{height:size.code}} className="rounded-xl bg-[var(--terra-surface)] border border-[var(--terra-border)] flex items-center justify-center [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:col-start-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-start-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-span-3">
    <ShieldCheck size={42} strokeWidth={1.4} className="text-[var(--terra-muted)] opacity-70"/>
   </div>
   <div className="flex flex-wrap gap-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:col-start-1 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:row-start-2 [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:flex-col">
    <span className="flex-1 min-h-[44px] flex items-center justify-center gap-2 text-sm font-semibold text-[var(--terra-primary-text)]"><Copy size={18}/>Скопировать номер</span>
    <span className="flex-1 min-h-[44px] flex items-center justify-center gap-2 text-sm"><Lightbulb size={18}/>Контрастный режим</span>
   </div>
   <span className="block text-xs text-center text-[var(--terra-muted)] [@media(max-height:400px)_and_(orientation:landscape)_and_(min-width:480px)]:col-start-1">Если сканер не считывает код, предъявите номер карты.</span>
  </div>
  <div className="shrink-0 flex gap-2 border-t border-[var(--terra-border)] bg-[var(--terra-surface)] px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
   <span className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[var(--terra-soft)] text-sm font-semibold"><Edit2 size={18}/>Редактировать</span>
   <span className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-[var(--terra-danger-text)]"><Trash2 size={18}/></span>
  </div>
 </div>;
}

export default LoyaltyCardMobileModal;
