import React,{useEffect,useId,useRef,useState} from 'react';
import {Bell,CalendarDays,ChevronRight,Eye,EyeOff,Inbox,LayoutGrid,Leaf,MessageCircle,MoreHorizontal,Plus,Settings2,ShoppingBag,Sparkles,Target,Upload,Users,Wallet} from 'lucide-react';
import type {MoneyView} from '../../utils/moneyPilot';
import {MENU_TABS} from '../../utils/menuNavigation';
import {MoneyButton} from './MoneyPrimitives';
import '../moneyPilot.css';

interface MoneyShellProps {
  area:'money'|'shopping'|'wallet'|'services'|'plans'|'chat';
  active:boolean;
  dark:boolean;
  menuTabs:string[];
  reviewCount:number;
  reviewDisabled:boolean;
  importDisabled:boolean;
  operationDisabled?:boolean;
  onMoney:()=>void;
  onFinance:(view:MoneyView)=>void;
  onBudget:()=>void;
  financeView?:MoneyView|'budget';
  headerTitle?:string;
  headerHeadingRef?:React.RefObject<HTMLHeadingElement>;
  privacy?:boolean;
  onPrivacy?:()=>void;
  onOperation:()=>void;
  onNavigate:(tab:string)=>void;
  onReview:()=>void;
  onImport:()=>void;
  onSettings:()=>void;
  onNotifications:()=>void;
  onAssistant:()=>void;
  onExit:()=>void;
  children:React.ReactNode;
}

/** Shared opt-in navigation. Non-financial workspaces keep their own data readiness and handlers. */
export default function MoneyShell(p:MoneyShellProps){
  const actionsId=useId();
  const [actionsOpen,setActionsOpen]=useState(false);
  const actionsTrigger=useRef<HTMLButtonElement|null>(null);
  const closeActions=()=>{setActionsOpen(false);actionsTrigger.current?.focus({preventScroll:true});};
  const toggleActions=(event:React.MouseEvent<HTMLButtonElement>)=>{
    if(actionsOpen){closeActions();return;}
    actionsTrigger.current=event.currentTarget;
    setActionsOpen(true);
  };
  const runAction=(action:()=>void)=>{closeActions();action();};
  useEffect(()=>{if(!p.active)setActionsOpen(false);},[p.active]);
  const hiddenTabs=MENU_TABS.filter(tab=>!p.menuTabs.includes(tab.id));
  const services=p.area==='wallet'||p.area==='services';
  const activeFinance=p.area==='money'?p.financeView??'money':null;
  const moreActive=p.area==='chat'||services||p.area==='money'&&activeFinance!=='money'&&activeFinance!=='budget';
  const navEntry=(label:string,Icon:typeof Wallet,active:boolean,action:()=>void)=><button type="button" aria-current={active?'page':undefined} className={active?'money-main-active':undefined} onClick={action}><Icon size={18} aria-hidden="true"/><span>{label}</span></button>;
  return <div data-money-pilot={p.area==='money'?true:undefined} data-money-workspace-shell={p.area==='money'?undefined:p.area} data-money-theme={p.dark?'dark':'light'} data-heritage-shell data-heritage-section={activeFinance??p.area} className={'money-pilot'+(p.area==='shopping'?' money-shopping-shell':services?' money-services-shell':p.area==='plans'?' money-plans-shell':p.area==='chat'?' money-chat-shell':'')} onKeyDown={event=>{if(actionsOpen&&event.key==='Escape'&&event.target instanceof Element&&event.target.closest('.money-header,.money-bottom-nav')){event.stopPropagation();closeActions();}}}>
    <header className="money-header">
      {p.headerTitle?<h1 className="money-heritage-title" ref={p.headerHeadingRef} tabIndex={-1}>{p.headerTitle}</h1>:<div className="money-brand"><Leaf size={22} aria-hidden="true"/> Terra</div>}
      <nav className="money-main-nav" aria-label="Основные разделы Money">
        <div className="money-sidebar-brand"><span><Leaf size={19} aria-hidden="true"/></span>Terra</div>
        <div className="money-sidebar-group"><p>Финансы</p>
          {navEntry('Обзор',LayoutGrid,activeFinance==='money',p.onMoney)}
          {navEntry('Журнал',Wallet,activeFinance==='journal',()=>p.onFinance('journal'))}
          {p.menuTabs.includes('budget')&&navEntry('Бюджет',CalendarDays,activeFinance==='budget',p.onBudget)}
          {navEntry('Счета',Target,activeFinance==='accounts',()=>p.onFinance('accounts'))}
        </div>
        {(p.menuTabs.includes('plans')||p.menuTabs.includes('shopping')||p.menuTabs.includes('chat'))&&<div className="money-sidebar-group"><p>Семья</p>
          {p.menuTabs.includes('plans')&&navEntry('Планы',CalendarDays,p.area==='plans',()=>p.onNavigate('plans'))}
          {p.menuTabs.includes('shopping')&&navEntry('Покупки',ShoppingBag,p.area==='shopping',()=>p.onNavigate('shopping'))}
          {p.menuTabs.includes('chat')&&navEntry('Чат',MessageCircle,p.area==='chat',()=>p.onNavigate('chat'))}
        </div>}
        <div className="money-sidebar-group"><p>Инструменты</p>
          {p.menuTabs.includes('services')&&navEntry('Сервисы',MoreHorizontal,services,()=>p.onNavigate('services'))}
        </div>
      </nav>
      <div className="money-header-actions">
        {p.onPrivacy&&<button type="button" className="money-icon-button money-privacy-toggle" aria-label={p.privacy?"Показать суммы":"Скрыть суммы"} aria-pressed={p.privacy} onClick={p.onPrivacy}>{p.privacy?<EyeOff size={20} aria-hidden="true"/>:<Eye size={20} aria-hidden="true"/>}</button>}
        <button type="button" className="money-primary money-add-operation" aria-label="Операция" disabled={p.operationDisabled} onClick={p.onOperation}><Plus size={18} aria-hidden="true"/><span>Операция</span></button>
        <button type="button" className="money-icon-button money-direct-notifications" aria-label="Открыть уведомления" onClick={p.onNotifications}><Bell size={20} aria-hidden="true"/></button>
        <button type="button" className="money-icon-button" aria-label="Действия и настройки Money" title="Действия и настройки" aria-controls={actionsId} aria-expanded={actionsOpen} onClick={toggleActions}><Settings2 size={20} aria-hidden="true"/></button>
      </div>
      {actionsOpen&&<div id={actionsId} className="money-action-panel" aria-label="Дополнительные действия">
        <MoneyButton disabled={p.reviewDisabled||p.reviewCount===0} onClick={()=>runAction(p.onReview)}><Inbox size={18} aria-hidden="true"/>На разбор{p.reviewCount?' · '+p.reviewCount:''}</MoneyButton>
        <button type="button" className="money-quiet" disabled={p.importDisabled} onClick={()=>runAction(p.onImport)}><Upload size={18} aria-hidden="true"/>Импорт</button>
        <div className="money-menu-finance" role="group" aria-label="Финансовые разделы">
          <MoneyButton onClick={()=>runAction(()=>p.onFinance('journal'))}>Журнал</MoneyButton>
          <MoneyButton onClick={()=>runAction(()=>p.onFinance('accounts'))}>Счета</MoneyButton>
          <MoneyButton onClick={()=>runAction(()=>p.onFinance('goals'))}>Цели</MoneyButton>
          <MoneyButton onClick={()=>runAction(()=>p.onFinance('debts'))}>Долги</MoneyButton>
        </div>
        {p.menuTabs.includes('plans')&&<MoneyButton onClick={()=>runAction(()=>p.onNavigate('plans'))}><Users size={18} aria-hidden="true"/>Семейные планы</MoneyButton>}
        {p.menuTabs.includes('shopping')&&<MoneyButton onClick={()=>runAction(()=>p.onNavigate('shopping'))}><ShoppingBag size={18} aria-hidden="true"/>Все покупки</MoneyButton>}
        <MoneyButton onClick={()=>runAction(()=>p.onNavigate('wallet'))}><Wallet size={18} aria-hidden="true"/>Карты лояльности</MoneyButton>
        {p.menuTabs.includes('chat')&&<MoneyButton onClick={()=>runAction(()=>p.onNavigate('chat'))}>Чат</MoneyButton>}
        {p.menuTabs.includes('services')&&<MoneyButton onClick={()=>runAction(()=>p.onNavigate('services'))}><Inbox size={18} aria-hidden="true"/>Сервисы</MoneyButton>}
        {hiddenTabs.length>0&&<div className="money-hidden-sections" role="group" aria-label="Другие разделы"><p className="money-caption">Другие разделы</p>{hiddenTabs.map(tab=><MoneyButton key={tab.id} onClick={()=>runAction(()=>p.onNavigate(tab.id))}>{tab.label}<ChevronRight size={16} aria-hidden="true"/></MoneyButton>)}</div>}
        <button type="button" className="money-quiet" onClick={()=>runAction(p.onNotifications)}><Bell size={18} aria-hidden="true"/>Уведомления</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(p.onAssistant)}><Sparkles size={18} aria-hidden="true"/>AI Ассистент</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(()=>p.onSettings())}><Settings2 size={18} aria-hidden="true"/>Настройки</button>
        <button type="button" className="money-quiet money-exit" onClick={()=>runAction(p.onExit)}>Старый интерфейс</button>
      </div>}
    </header>
    {p.children}
    <nav className="money-bottom-nav" aria-label="Основная навигация Money">
      <button type="button" aria-current={activeFinance==='money'?'page':undefined} onClick={p.onMoney}><LayoutGrid size={20} aria-hidden="true"/>Обзор</button>
      {p.menuTabs.includes('budget')&&<button type="button" aria-current={activeFinance==='budget'?'page':undefined} onClick={p.onBudget}><Wallet size={20} aria-hidden="true"/>Бюджет</button>}
      {p.menuTabs.includes('plans')&&<button type="button" aria-current={p.area==='plans'?'page':undefined} onClick={()=>p.onNavigate('plans')}><CalendarDays size={20} aria-hidden="true"/>Планы</button>}
      {p.menuTabs.includes('shopping')&&<button type="button" aria-current={p.area==='shopping'?'page':undefined} onClick={()=>p.onNavigate('shopping')}><ShoppingBag size={20} aria-hidden="true"/>Покупки</button>}
      <button type="button" aria-current={moreActive?'page':undefined} aria-controls={actionsId} aria-expanded={actionsOpen} onClick={toggleActions}><MoreHorizontal size={20} aria-hidden="true"/>Ещё</button>
    </nav>
  </div>;
}
