import React,{useEffect,useId,useRef,useState} from 'react';
import {Bell,ChevronRight,Inbox,MoreHorizontal,Plus,Settings2,ShoppingBag,Sparkles,Upload,Users,Wallet} from 'lucide-react';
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
  const purchases=p.area==='shopping'||p.area==='wallet';
  const services=p.area==='wallet'||p.area==='services';
  const family=p.area==='plans'||p.area==='chat';
  return <div data-money-pilot={p.area==='money'?true:undefined} data-money-workspace-shell={p.area==='money'?undefined:p.area} data-money-theme={p.dark?'dark':'light'} className={'money-pilot'+(p.area==='shopping'?' money-shopping-shell':services?' money-services-shell':p.area==='plans'?' money-plans-shell':p.area==='chat'?' money-chat-shell':'')} onKeyDown={event=>{if(actionsOpen&&event.key==='Escape'&&event.target instanceof Element&&event.target.closest('.money-header,.money-bottom-nav')){event.stopPropagation();closeActions();}}}>
    <header className="money-header">
      <div className="money-brand">budget<span>.</span></div>
      <nav className="money-main-nav" aria-label="Основные разделы Money">
        <button type="button" className={p.area==='money'?'money-main-active':undefined} onClick={p.onMoney} aria-current={p.area==='money'?'page':undefined}>Деньги</button>
        {p.menuTabs.includes('plans')&&<button type="button" className={family?'money-main-active':undefined} aria-current={family?'page':undefined} onClick={()=>p.onNavigate('plans')}>Семья</button>}
        {p.menuTabs.includes('shopping')&&<button type="button" className={purchases?'money-main-active':undefined} aria-current={purchases?'page':undefined} onClick={()=>p.onNavigate('shopping')}>Покупки</button>}
        <MoneyButton disabled={p.reviewDisabled||p.reviewCount===0} title={p.reviewCount===0?'Нет операций на разбор':undefined} onClick={p.onReview}>На разбор{p.reviewCount?' · '+p.reviewCount:''}</MoneyButton><MoneyButton onClick={toggleActions} aria-expanded={actionsOpen} aria-controls={actionsId}>Ещё</MoneyButton>
      </nav>
      <div className="money-header-actions">
        <button type="button" className="money-primary" disabled={p.operationDisabled} onClick={p.onOperation}><Plus size={18} aria-hidden="true"/>Операция</button>
        <button type="button" className="money-icon-button money-direct-notifications" aria-label="Открыть уведомления" onClick={p.onNotifications}><Bell size={20} aria-hidden="true"/></button>
        <button type="button" className="money-icon-button" aria-label="Действия и настройки Money" title="Действия и настройки" aria-controls={actionsId} aria-expanded={actionsOpen} onClick={toggleActions}><MoreHorizontal size={20} aria-hidden="true"/></button>
      </div>
      {actionsOpen&&<div id={actionsId} className="money-action-panel" aria-label="Дополнительные действия">
        <MoneyButton disabled={p.reviewDisabled||p.reviewCount===0} onClick={()=>runAction(p.onReview)}><Inbox size={18} aria-hidden="true"/>На разбор{p.reviewCount?' · '+p.reviewCount:''}</MoneyButton>
        <button type="button" className="money-quiet" disabled={p.importDisabled} onClick={()=>runAction(p.onImport)}><Upload size={18} aria-hidden="true"/>Импорт</button>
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
      <button type="button" aria-current={p.area==='money'?'page':undefined} onClick={p.onMoney}><Wallet size={20} aria-hidden="true"/>Деньги</button>
      {p.menuTabs.includes('plans')&&<button type="button" aria-current={family?'page':undefined} onClick={()=>p.onNavigate('plans')}><Users size={20} aria-hidden="true"/>Семья</button>}
      {p.menuTabs.includes('shopping')&&<button type="button" aria-current={purchases?'page':undefined} onClick={()=>p.onNavigate('shopping')}><ShoppingBag size={20} aria-hidden="true"/>Покупки</button>}
      <button type="button" aria-controls={actionsId} aria-expanded={actionsOpen} onClick={toggleActions}><MoreHorizontal size={20} aria-hidden="true"/>Ещё</button>
    </nav>
  </div>;
}
