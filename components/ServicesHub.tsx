import { FinancialDataState } from './FinancialDataState';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CreditCard, ChevronLeft, ChevronRight, Wallet, MoreHorizontal, ShieldCheck } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import TerraMobileHeader from './TerraMobileHeader';
import { SURFACE_CARD, PAGE_HEADING, TOOLBAR_ACTION, TOOLBAR_ACTION_IDLE } from './filterUiTokens';

import DebtSnowball from './DebtSnowball';
import WalletApp from './Wallet';
import FnsReceiptScanner from './FnsReceiptScanner';
import './warmShoppingServices.css';
import './solisPlanner.css';

type ServiceType = 'menu' | 'debts' | 'wallet' | 'receipts';

interface ServicesHubProps {
  active?:boolean;
  solisOperations?:boolean;
  solisFinance?:boolean;
  onServiceChange?:(service:ServiceType)=>void;
  initialService?: string | null;
  onClearService?: () => void;
  onNavigateHome?: () => void;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
  onDebtPaymentConfirmed?:(paid:boolean)=>void;
}

const ServicesHub: React.FC<ServicesHubProps> = ({ 
  active=true,initialService, solisOperations=false, solisFinance=false,
  onClearService, 
  onNavigateHome,
  onOpenSettings,
  onOpenNotifications,onDebtPaymentConfirmed
,onServiceChange}) => {
  const isValidService = (value: string | null | undefined): value is ServiceType =>
    value === 'menu' || value === 'debts' || value === 'wallet' || value === 'receipts';
  const [activeService, setServiceState] = useState<ServiceType>(() => isValidService(initialService) ? initialService : 'menu');
  const receiptView=solisOperations&&activeService==='receipts';
  const debtView=solisFinance&&activeService==='debts';
  const homeView=!solisOperations&&!solisFinance&&(activeService==='menu'||activeService==='wallet');
  const setActiveService=(service:ServiceType)=>{setServiceState(service);onServiceChange?.(service);};
  const scrollRef=useRef<HTMLDivElement>(null);
  const returnService=useRef<ServiceType|null>(null);
  const previousService=useRef<ServiceType>(activeService);
  useLayoutEffect(()=>{
    const scroll=scrollRef.current;if(!scroll)return;
    scroll.scrollTop=0;
    if(activeService==='menu'&&previousService.current!=='menu'){
      scroll.querySelector<HTMLElement>('[data-service-id="'+(returnService.current||previousService.current)+'"]')?.focus({preventScroll:true});
      returnService.current=null;
    }
    previousService.current=activeService;
  },[activeService]);
  const { 
    displaySettings: settings, personalDisplayOnly,
    displayDebts: debts, setDebts,
    loyaltyCards, setLoyaltyCards,
    displayTransactions: transactions,financialDataStatus,retryFinancialData,workspaceStatuses,retryWorkspace
  } = useData();

  useEffect(() => {
    if (isValidService(initialService) && initialService !== activeService) {
      setActiveService(initialService);
    }
    if (initialService && onClearService) {
      onClearService();
    }
  }, [initialService, onClearService]);
  
  const SERVICES = [
    { 
      id: 'debts', 
      label: 'Долги', 
      desc: 'Кредиты, долги и погашение', 
      hasAttention: debts && debts.length > 0,
      icon: (
        <svg className="w-6 h-6 stroke-[1.8]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <rect height="14" rx="3" strokeLinecap="round" strokeLinejoin="round" width="20" x="2" y="5" />
          <line strokeLinecap="round" x1="2" x2="22" y1="10" y2="10" />
          <line strokeLinecap="round" x1="6" x2="9" y1="15" y2="15" />
        </svg>
      ),
      component: (
        financialDataStatus!=='ready'?<FinancialDataState status={financialDataStatus} onRetry={retryFinancialData} onSettings={onOpenSettings}/>:<DebtSnowball solisFinance={debtView} key={personalDisplayOnly?'personal-display':'normal-display'}
          debts={debts} 
          setDebts={setDebts} 
          settings={settings} 
          transactions={transactions} 
          onClose={() => setActiveService('menu')}
          onPaymentConfirmed={onDebtPaymentConfirmed}
        />
      )
    },
    { 
      id: 'wallet', 
      label: 'Карты лояльности', 
      desc: 'Сохранённые дисконтные карты', 
      hasAttention: false,
      icon: (
        <svg className="w-6 h-6 stroke-[1.8]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M16 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M3 9.5h18" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
      component: (
        workspaceStatuses.wallet!=='ready'?<FinancialDataState status={workspaceStatuses.wallet} section="карты лояльности" onRetry={retryWorkspace}/>:<WalletApp active={active&&activeService==='wallet'}
          cards={loyaltyCards} 
          setCards={setLoyaltyCards}
          privacyMode={Boolean(settings.privacyMode)}
          onClose={() => setActiveService('menu')}
        />
      )
    },
    { 
      id: 'receipts', 
      label: 'Чеки ФНС и выписки', 
      desc: 'Расшифровка QR-кода без проверки ФНС', 
      hasAttention: false,
      icon: (
        <ShieldCheck className="w-6 h-6 stroke-[1.8]" />
      ),
      component: (
        <FnsReceiptScanner 
          onClose={() => setActiveService('menu')}
        />
      )
    },
  ];

  return (
    <div data-warm-services="true" data-solis-home-view={homeView?(activeService==='wallet'?'wallet':'services'):undefined} data-solis-receipt-shell={receiptView?"true":undefined} data-solis-debt-shell={debtView?"true":undefined} className="flex-1 min-h-0 flex flex-col min-w-0 w-full h-full overflow-hidden">
      {/* Mobile Top Header */}
      {!homeView&&!receiptView&&!debtView&&<div className="md:hidden shrink-0">
        <TerraMobileHeader 
          title="Сервисы" 
          onOpenSettings={onOpenSettings}
          onOpenNotifications={onOpenNotifications} 
        />
      </div>}

      <div ref={scrollRef} data-testid="services-scroll-container" className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain no-scrollbar w-full max-w-[1440px] mx-auto px-4 py-2.5 sm:p-6 md:p-8 pt-2 sm:pt-4 md:pt-6 pb-4 md:pb-8 space-y-4">
        {activeService === 'menu' ? (
          <div className="flex flex-col space-y-3 sm:space-y-5">
            <header className="solis-service-heading"><h1 className={PAGE_HEADING}>Сервисы</h1><p>Полезные инструменты для семьи</p></header>
            {/* BEGIN: Services Grid (Compact 2-col on mobile, 3-col on desktop) */}
            <div className="terra-service-grid w-full" data-purpose="service-cards-grid">
              {SERVICES.map(app => (
                <button
                  type="button"
                  key={app.id}
                  data-service-id={app.id}
                  onClick={() => {returnService.current=app.id as ServiceType;setActiveService(app.id as ServiceType);}}
                  className="terra-service-row min-h-[76px] flex items-center gap-3 px-3 py-3 text-left hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] transition-colors terra-press"
                >
                  <span className="w-11 h-11 rounded-xl bg-[var(--terra-primary-soft)] flex items-center justify-center text-[var(--terra-primary-text)] shrink-0" aria-hidden="true">{app.icon}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-base font-semibold leading-snug break-words">{app.label}</span>
                    <span className="block text-sm text-[var(--terra-muted)] mt-0.5 break-words">{app.desc}</span>
                  </span>
                  <ChevronRight className="w-5 h-5 shrink-0 text-[var(--terra-muted)]" aria-hidden="true"/>
                </button>
              ))}
            </div>
            {/* END: Services Grid */}
            {homeView&&<p className="solis-services-gap">Семейные проекты, список желаний и коммунальные счётчики пока недоступны.</p>}
          </div>
        ) : (
          <div className="flex flex-col space-y-4">
            {receiptView?<header className="solis-operations-heading solis-receipt-heading"><div><h1>Чек / QR</h1><p>Фото чека и локальное чтение реквизитов</p></div><button type="button" className="solis-action-quiet" onClick={()=>setActiveService('menu')} aria-label="Все сервисы"><ChevronLeft size={16}/>Сервисы</button></header>:!homeView&&(activeService !== 'debts' || financialDataStatus!=='ready') && (
              <div className="flex flex-wrap items-center gap-2">
                <button 
                  type="button"
                  onClick={() => setActiveService('menu')} 
                  className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Все сервисы</span>
                </button>
                <h2 className="text-base font-bold text-stone-800 dark:text-white">
                  {SERVICES.find(a => a.id === activeService)?.label}
                </h2>
              </div>
            )}
            {SERVICES.find(a => a.id === activeService)?.component}
          </div>
        )}
      </div>
    </div>
  );
};

export default ServicesHub;
