import React, { useState, useMemo } from 'react';
import { useModalSurface } from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import useModalBackHandler from '../hooks/useModalBackHandler';
import { 
  X, Star, Copy, Check, Edit2, Trash2, Lightbulb, 
  ScanLine, User, ShoppingBag, ShoppingCart, Utensils,
  Car, Coffee, Dumbbell, Pill, Baby, CreditCard
} from 'lucide-react';
import { LoyaltyCard } from '../types';
import { toast } from 'sonner';
import { LoyaltyCodeImage } from './LoyaltyCodeImage';
import { normalizeLoyaltyCode } from '../utils/loyaltyCode';

interface LoyaltyCardMobileModalProps {
  card: LoyaltyCard;
  onClose: () => void;
  onEdit: (card: LoyaltyCard) => void;
  onDelete: (card: LoyaltyCard) => void;
  currentUserInitial?: string;
}

const CATEGORY_NAMES: Record<string, string> = {
  groceries: 'Супермаркет',
  sport: 'Спорт и отдых',
  pharma: 'Аптека',
  kids: 'Детям и одежда',
  cafe: 'Кафе и рестораны',
  auto: 'Авто и АЗС',
  other: 'Магазин'
};

const COLOR_GRADIENTS: Record<string, string> = {
  terra: 'from-[#4A7C59] via-[#3D684A] to-[#2C4D35]',
  emerald: 'from-[#277848] via-[#21683E] to-[#174E2D]',
  sapphire: 'from-[#1D62CD] via-[#154FA9] to-[#0C3677]',
  crimson: 'from-[#DC2626] via-[#B91C1C] to-[#7F1D1D]',
  terracotta: 'from-[#EA580C] via-[#C2410C] to-[#9A3412]',
  teal: 'from-[#0D9488] via-[#0F766E] to-[#115E59]',
  purple: 'from-[#7C3AED] via-[#6D28D9] to-[#4C1D95]',
  slate: 'from-[#334155] via-[#1E293B] to-[#0F172A]',
  amber: 'from-[#D97706] via-[#B45309] to-[#78350F]',
  indigo: 'from-[#4338CA] via-[#3730A3] to-[#312E81]'
};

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
  card,
  onClose,
  onEdit,
  onDelete,
  currentUserInitial = 'Я'
}) => {
  const [isMaxBrightness, setIsMaxBrightness] = useState(false);
  const [copied, setCopied] = useState(false);
  const surface=useModalSurface(onClose,{initialSelector:'[aria-label="Закрыть модальное окно"]'});
  useBodyScrollLock(true);
  useModalBackHandler(true,onClose);

  const cleanNumber = useMemo(() => {
    return normalizeLoyaltyCode(card.number||'',card.barcodeFormat||'code128');
  }, [card.number,card.barcodeFormat]);

  const categoryLabel = useMemo(() => {
    return CATEGORY_NAMES[card.category || ''] || 'Супермаркет';
  }, [card.category]);

  const gradientClass = useMemo(() => {
    if (card.color && COLOR_GRADIENTS[card.color]) {
      return COLOR_GRADIENTS[card.color];
    }
    return COLOR_GRADIENTS.terra;
  }, [card.color]);

  const handleCopy = async () => {
    if(!card.number?.trim()){toast.error('Номер карты отсутствует');return;}
    try{if(!navigator.clipboard)throw new Error('Буфер обмена недоступен');await navigator.clipboard.writeText(cleanNumber);setCopied(true);setTimeout(()=>setCopied(false),2000);}catch{toast.error('Не удалось скопировать номер карты');}
  };

  return (
    <div className="fixed inset-0 z-[2500] bg-black/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 md:p-6 overflow-y-auto no-scrollbar font-body select-none">
      
      {/* Background click dismiss for desktop */}
      <div 
        className="fixed inset-0 -z-10 hidden sm:block" 
        onClick={onClose} 
        aria-hidden="true" 
      />

      {/* Main Modal Container: Fullscreen on mobile, compact card container on PC */}
      <div {...surface} role="dialog" aria-modal="true" aria-label="Карта лояльности" className="w-full h-full sm:h-auto sm:max-w-md md:max-w-lg bg-[#FAF6F0] dark:bg-[#121214] text-[#2E3230] dark:text-gray-100 flex flex-col sm:rounded-3xl sm:shadow-2xl sm:border sm:border-[#E4E0D8] sm:dark:border-white/10 relative max-h-[100dvh] sm:max-h-[92dvh] overflow-y-auto no-scrollbar transition-colors motion-reduce:transition-none">
        
        {/* 1. Header */}
        <header className="sticky top-0 left-0 right-0 z-50 pt-[env(safe-area-inset-top,0px)] bg-[#FAF6F0]/90 dark:bg-[#121214]/90 backdrop-blur-xl border-b border-[#E4E0D8]/60 dark:border-white/10 shrink-0">
          <div className="h-14 sm:h-16 px-4 flex items-center justify-between">
            <button 
              type="button"
              onClick={onClose}
              aria-label="Закрыть модальное окно"
              className="w-11 h-11 flex items-center justify-center rounded-full text-[#4A4E4A] dark:text-stone-300 hover:text-[#2E3230] hover:bg-[#F0ECE4] dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X size={22} />
            </button>
            
            <h1 className="text-base sm:text-lg font-headline font-semibold tracking-tight text-[#2E3230] dark:text-white text-center truncate px-2">
              Карта лояльности
            </h1>
            
            <div className="w-8 h-8 rounded-full bg-[#4A7C59] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
              {currentUserInitial}
            </div>
          </div>
        </header>

        {/* 2. Main Content */}
        <main className="flex-1 flex flex-col relative w-full p-4 sm:p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          <div className="flex flex-col w-full space-y-4">
            
            {/* Main Loyalty Card Surface */}
            <div className="w-full bg-[var(--terra-surface)] rounded-3xl shadow-[0_12px_36px_rgba(46,50,48,0.08)] overflow-hidden flex flex-col  border border-[#E4E0D8]/70 dark:border-white/10">
              
              {/* Store Header Card Banner */}
              <div className={`relative bg-gradient-to-br ${gradientClass} text-white p-5 overflow-hidden`}>
                {/* Ambient organic shapes */}
                <div className="absolute -right-8 -top-8 w-44 h-44 rounded-full bg-white/20 pointer-events-none blur-2xl" />
                <div className="absolute -left-12 -bottom-12 w-36 h-36 rounded-full bg-white/10 pointer-events-none blur-xl" />

                {/* Top Bar: Logo, Name & Quick Dismiss */}
                <div className="relative z-10 flex items-start justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 backdrop-blur-sm shadow-sm">
                      {getCardIconElement(card.icon)}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] font-semibold tracking-wider uppercase text-white/90">
                        {categoryLabel}
                      </span>
                      <h2 className="text-lg font-semibold text-white break-words [overflow-wrap:anywhere]">
                        {card.name}
                      </h2>
                    </div>
                  </div>

                  <button 
                    type="button"
                    onClick={onClose}
                    aria-label="Закрыть карту"
                    className="w-11 h-11 shrink-0 rounded-xl bg-white/15 hover:bg-white/25 transition-colors motion-reduce:transition-none flex items-center justify-center text-white cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>

                {/* Card Sub-bar: Status Badge + Bonus Balance */}
                <div className="relative z-10 mt-3 pt-3 flex flex-wrap items-center justify-between gap-2 min-w-0 border-t border-white/15">
                  <div className="inline-flex max-w-full min-w-0 items-center gap-1.5 px-3 py-1 rounded-xl bg-white/15">
                    <Star size={15} className="text-[#F8E0A8] fill-[#F8E0A8]" />
                    <span className="text-xs min-w-0 break-words [overflow-wrap:anywhere] font-semibold text-white">
                      {card.subtitle || 'Карта лояльности'}
                    </span>
                  </div>

                  {card.balance && card.balance.toLowerCase() !== 'активна' && (
                    <div className="max-w-full break-words [overflow-wrap:anywhere] text-xs font-semibold text-white bg-white/20 px-2.5 py-1 rounded-xl">
                      {card.balance}
                    </div>
                  )}
                </div>
              </div>

              {/* Main Barcode Section */}
              <div className="p-5 flex flex-col items-center">
                
                {/* Utility Row: Standard Type & High Brightness Toggle */}
                <div className="w-full flex flex-wrap items-center justify-between gap-2 min-w-0 text-xs text-[var(--terra-muted)] font-medium mb-3 px-1">
                  <div className="flex items-center gap-1.5">
                    <ScanLine size={18} className="text-[#4A7C59] dark:text-emerald-400" />
                    <span className="tracking-wide uppercase font-semibold text-[11px]">
                      {card.barcodeFormat === 'qr' ? 'QR-код' : card.barcodeFormat === 'ean13' ? 'EAN-13' : !card.barcodeFormat||card.barcodeFormat==='code128'?'Code 128':'Другой формат'}
                    </span>
                  </div>

                  <button 
                    type="button"
                    aria-pressed={isMaxBrightness} onClick={() => setIsMaxBrightness(!isMaxBrightness)}
                    className={`min-h-[44px] flex items-center gap-1.5 px-2.5 py-1 rounded-xl transition-colors motion-reduce:transition-none cursor-pointer ${
                      isMaxBrightness 
                        ? 'bg-[#F8E0A8] text-[#554020] font-bold shadow-xs' 
                        : 'bg-[#F5F1EA] dark:bg-white/10 hover:bg-[#F0ECE4] text-[#4A4E4A] dark:text-stone-300'
                    }`}
                  >
                    <Lightbulb size={16} className={isMaxBrightness ? 'text-[#554020]' : 'text-[#705C30] dark:text-amber-400'} />
                    <span className="font-medium text-[11px] tracking-tight">
                      Контрастный режим
                    </span>
                  </button>
                </div>

                {/* Scannable Barcode Canvas Tile */}
                <div 
                  className={`w-full bg-white rounded-2xl p-5 shadow-[0_4px_24px_rgba(46,50,48,0.06)] flex flex-col items-center  ${
                    isMaxBrightness ? 'ring-2 ring-black' : 'border border-[#E4E0D8]/60'
                  }`}
                >
                  <LoyaltyCodeImage code={cleanNumber} format={card.barcodeFormat||'code128'} height={112}/>

                  {/* Readable Loyalty Digits */}
                  <button type="button" disabled={!cleanNumber} aria-label="Скопировать номер карты" onClick={handleCopy} className="min-h-[44px] max-w-full mt-2 px-2 font-semibold text-base sm:text-lg text-stone-900 text-center break-all whitespace-pre-wrap cursor-pointer hover:bg-stone-100 rounded-xl" title="Нажмите, чтобы скопировать">
                    {cleanNumber||'Номер не указан'}
                  </button>
                </div>

                {/* Presentation Hint & Copy Action */}
                <div className="w-full mt-4 flex items-center px-2 justify-end">
                  <button 
                    type="button"
                    onClick={handleCopy}
                    className="min-h-[44px] px-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#6B6358] dark:text-stone-300 hover:text-[#2E3230] transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check size={16} className="text-[#4A7C59]" />
                        <span className="text-[#4A7C59] font-bold">Скопировано!</span>
                      </>
                    ) : (
                      <>
                        <Copy size={16} />
                        <span>Скопировать</span>
                      </>
                    )}
                  </button>
                </div>

              </div>

              {/* Bottom Actions Toolbar */}
              <div className="bg-[#F5F1EA] dark:bg-[#18181A] p-4 flex flex-wrap items-center gap-2 mt-auto border-t border-[#E4E0D8]/60 dark:border-white/10">
                <button 
                  type="button"
                  onClick={() => onEdit(card)}
                  className="flex-1 min-w-[132px] min-h-[44px] rounded-xl bg-[var(--terra-soft)] text-[#4A4E4A] dark:text-stone-200 hover:text-[#2E3230] hover:bg-[#F0ECE4] transition-colors motion-reduce:transition-none flex items-center justify-center gap-2 text-xs font-bold tracking-wide uppercase shadow-2xs border border-[#E4E0D8]/50 dark:border-white/5 cursor-pointer"
                >
                  <Edit2 size={18} />
                  <span>Редактировать</span>
                </button>

                <button 
                  type="button"
                  onClick={() => onDelete(card)}
                  aria-label="Удалить карту"
                  className="w-12 h-12 rounded-xl bg-[var(--terra-soft)] text-[#4A4E4A] dark:text-stone-300 hover:text-[#B83230] hover:bg-[#FFDAD8]/40 transition-colors motion-reduce:transition-none flex items-center justify-center shadow-2xs border border-[#E4E0D8]/50 dark:border-white/5 cursor-pointer"
                  title="Удалить карту"
                >
                  <Trash2 size={20} />
                </button>

                <button 
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 rounded-xl bg-[#2E3230] text-[#F5F0E8] hover:opacity-90 transition-colors motion-reduce:transition-none flex items-center justify-center text-xs font-bold tracking-wide uppercase shadow-2xs cursor-pointer"
                >
                  <span>Закрыть</span>
                </button>
              </div>

            </div>

            {/* Micro-interaction Quick Helper */}
            <div className="px-2 text-center">
              <p className="text-[11px] text-[#74796E] dark:text-stone-400 font-medium">
                Если сканер не считывает код, предъявите номер карты.
              </p>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
};

export default LoyaltyCardMobileModal;
