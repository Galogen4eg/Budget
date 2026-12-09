import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowDownLeft,ArrowLeftRight,ArrowUpRight,ChevronLeft,ChevronRight,Plus,Upload,Wallet,Settings2,X,Bell,Sparkles,MoreHorizontal,Users,ShoppingBag,Inbox} from 'lucide-react';
import type {Category,FamilyMember,Transaction,WidgetConfig} from '../types';
import {TerraSearchField,TerraSelect} from './TerraFields';
import {budgetTransactionDay,formatBudgetMoney,formatSignedBudgetMoney,isSavingsAccountTransfer,monthlyMoneyTotals,sumMoney} from '../utils/budgetFinancialMath';
import {buildBudgetCategoryBreakdown,budgetCategoryDescendantIds} from '../utils/budgetCategoryBreakdown';
import {shiftCalendarMonth} from '../utils/calendarMonthNavigation';
import {overviewNewOperationDate} from '../utils/overviewPresentation';
import {moneyJournalRows,moneyMonthRows,type MoneyJournalType} from '../utils/moneyPilot';
import './moneyPilot.css';

interface MoneyPilotProps {
  transactions:Transaction[]; categories:Category[]; members:FamilyMember[];
  currentMonth:Date; onMonthChange:(month:Date)=>void;
  privacy:boolean; dark:boolean; scope:'personal'|'family'; personalOnly:boolean;
  onScopeChange:(scope:'personal'|'family')=>void;
  widgets?:WidgetConfig[]; importDisabled:boolean;
  onAdd:(date:Date|null)=>void; onEdit:(tx:Transaction)=>void;
  onImport:()=>void; onBudget:()=>void; onNavigate:(tab:string)=>void; menuTabs:string[]; onSettings:()=>void; onNotifications:()=>void; onAssistant:()=>void; onExit:()=>void;
}
const FILTERS:{value:MoneyJournalType;label:string}[]=[{value:'all',label:'Все'},{value:'expense',label:'Расходы'},{value:'income',label:'Доходы'},{value:'transfer',label:'Переводы'}];
const dateLabel=(value:string)=>{const day=budgetTransactionDay(value);return day?new Date(day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'Дата не указана';};
const amountLabel=(tx:Transaction,privacy:boolean)=>privacy?'•••':isSavingsAccountTransfer(tx)?formatBudgetMoney(tx.amount)+' ₽':(tx.type==='income'?'+':'−')+formatBudgetMoney(tx.amount)+' ₽';
const titleOf=(tx:Transaction,category?:Category)=>tx.note?.trim()||tx.payee?.trim()||tx.rawNote?.trim()||category?.label||'Операция';

function MoneyRow({tx,category,member,privacy,selected,hideAccountScope,onOpen}:{tx:Transaction;category?:Category;member?:string;privacy:boolean;selected:boolean;hideAccountScope:boolean;onOpen:()=>void}){
  const transfer=isSavingsAccountTransfer(tx);
  const Icon=transfer?ArrowLeftRight:tx.type==='income'?ArrowDownLeft:ArrowUpRight;
  const detail=transfer?[(tx.type==='income'?'С накопительного счёта':'На накопительный счёт'),!hideAccountScope?(tx.savingsAccountScope==='personal'?'Личный':'Общий'):undefined,member].filter(Boolean).join(' · '):[category?.label||'Без категории',member].filter(Boolean).join(' · ');
  return <button type="button" className="money-row" data-money-row={tx.id} aria-pressed={selected} onClick={onOpen}>
    <span className="money-row-icon"><Icon size={18} aria-hidden="true"/></span>
    <span className="money-row-copy"><strong>{titleOf(tx,category)}</strong><small>{detail}</small></span>
    <span className="money-row-end"><strong className={tx.type==='income'&&!transfer?'money-positive':undefined}>{amountLabel(tx,privacy)}</strong><small>{dateLabel(tx.date)}</small></span>
  </button>;
}

export default function MoneyPilot(p:MoneyPilotProps){
  const [view,setView]=useState<'money'|'journal'>('money');
  const [type,setType]=useState<MoneyJournalType>('all');
  const [query,setQuery]=useState('');
  const [member,setMember]=useState('all');
  const [category,setCategory]=useState('all');
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [limit,setLimit]=useState(60);
  const [actionsOpen,setActionsOpen]=useState(false);
  const actionsTrigger=useRef<HTMLButtonElement>(null);
  const runAction=(action:()=>void)=>{setActionsOpen(false);actionsTrigger.current?.focus({preventScroll:true});action();};
  const scroll=useRef<HTMLDivElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const changed=useRef(false);
  const canSelectMember=p.scope==='family'&&!p.personalOnly&&p.members.length>1;
  const memberId=canSelectMember&&p.members.some(m=>m.id===member)?member:'all';
  const categoryId=p.categories.some(c=>c.id===category)?category:'all';
  const monthRows=useMemo(()=>moneyMonthRows(p.transactions,p.currentMonth),[p.transactions,p.currentMonth]);
  const totals=useMemo(()=>monthlyMoneyTotals(monthRows),[monthRows]);
  const categoryRows=useMemo(()=>buildBudgetCategoryBreakdown(monthRows,p.categories),[monthRows,p.categories]);
  const categoryMap=useMemo(()=>new Map(p.categories.map(c=>[c.id,c])),[p.categories]);
  const memberMap=useMemo(()=>new Map(p.members.map(m=>[m.id,m.name])),[p.members]);
  const journalRows=useMemo(()=>{
    const ids=categoryId==='all'?null:new Set(budgetCategoryDescendantIds(categoryId,p.categories));
    const rows=monthRows.filter(t=>(memberId==='all'||t.memberId===memberId)&&(!ids||ids.has(t.category)||Boolean(t.subcategory&&ids.has(t.subcategory))));
    return moneyJournalRows(rows,type,query,p.categories,p.members);
  },[monthRows,type,query,p.categories,p.members,memberId,categoryId]);
  const selected=journalRows.find(t=>t.id===selectedId);
  const days=useMemo(()=>{
    const groups=new Map<string,number[]>();
    for(const row of monthRows){
      if(row.type!=='expense'||isSavingsAccountTransfer(row))continue;
      const key=budgetTransactionDay(row.date);if(!key)continue;
      const amounts=groups.get(key)||[];amounts.push(row.amount);groups.set(key,amounts);
    }
    const year=p.currentMonth.getFullYear(),month=p.currentMonth.getMonth();
    return Array.from({length:new Date(year,month+1,0).getDate()},(_,i)=>{
      const key=String(year)+'-'+String(month+1).padStart(2,'0')+'-'+String(i+1).padStart(2,'0');
      return {day:i+1,amount:sumMoney(groups.get(key)||[])};
    });
  },[monthRows,p.currentMonth]);
  const maxDay=Math.max(0,...days.map(d=>d.amount));
  const monthKey=p.currentMonth.getFullYear()+'-'+p.currentMonth.getMonth();
  useEffect(()=>{setLimit(60);setSelectedId(null);},[monthKey,type,query,categoryId,memberId,p.scope]);
  useEffect(()=>{if(changed.current){scroll.current?.scrollTo({top:0});heading.current?.focus({preventScroll:true});}},[view]);
  function changeView(next:'money'|'journal'){if(next===view)return;changed.current=true;setView(next);}
  function openRow(tx:Transaction){
    if(window.matchMedia('(min-width: 1200px)').matches){setSelectedId(tx.id);}
    else p.onEdit(tx);
  }
  function money(value:number){return formatSignedBudgetMoney(value,p.privacy);}
  const visible=(id:string)=>p.widgets?.find(w=>w.id===id)?.isVisible!==false;
  const chart=<section key="month_chart" className="money-chart-section" aria-label="Расходы по дням">
    <div className="money-section-head"><h2>Расходы по дням</h2><span className="money-muted money-chart-total">{money(totals.expense)}</span></div>
    {p.privacy?<p className="money-muted">График скрыт в режиме приватности.</p>:maxDay>0?<><div className="money-chart" aria-hidden="true">{days.map(d=><div key={d.day} className="money-chart-cell"><span className="money-bar" style={{height:(Math.max(0,d.amount)/maxDay*100)+'%'}} title={d.day+': '+money(d.amount)}/></div>)}</div><div className="money-chart-labels" aria-hidden="true"><span>1</span><span>15</span><span>{days.length}</span></div><details className="money-day-details"><summary>Суммы по дням</summary>{days.filter(d=>d.amount!==0).map(d=><div className="money-data-line" key={d.day}><span>{d.day} число</span><strong>{money(d.amount)}</strong></div>)}</details></>:<p className="money-muted">Нет записанных расходов за этот месяц.</p>}
  </section>;
  const categories=<section key="category_analysis" className="money-section" aria-label="Категории расходов">
    <div className="money-section-head"><h2>На что ушли деньги</h2><button type="button" className="money-quiet" onClick={p.onBudget}>Бюджет <ChevronRight size={16} aria-hidden="true"/></button></div>
    {!categoryRows.length?<p className="money-muted">Расходов пока нет.</p>:categoryRows.slice(0,4).map(c=><div key={c.id} className="money-category"><div className="money-data-line"><span>{c.label}</span><strong>{money(c.sum)}</strong></div>{!p.privacy&&<div className="money-progress" aria-hidden="true"><span style={{width:Math.min(100,Math.max(0,totals.expense>0?c.sum/totals.expense*100:0))+'%'}}/></div>}</div>)}
  </section>;
  return <div data-money-pilot data-money-theme={p.dark?'dark':'light'} className="money-pilot">
    <header className="money-header" onKeyDown={e=>{if(e.key==='Escape'&&actionsOpen){e.stopPropagation();setActionsOpen(false);actionsTrigger.current?.focus();}}}>
      <div className="money-brand">budget<span>.</span></div>
      <nav className="money-main-nav" aria-label="Основные разделы Money">
        <button type="button" className="money-main-active" onClick={()=>changeView('money')} aria-current="page">Деньги</button>
        {p.menuTabs.includes('plans')&&<button type="button" onClick={()=>p.onNavigate('plans')}>Семья</button>}
        {p.menuTabs.includes('shopping')&&<button type="button" onClick={()=>p.onNavigate('shopping')}>Покупки</button>}
        <button type="button" onClick={()=>setActionsOpen(v=>!v)} aria-expanded={actionsOpen}>Ещё</button>
      </nav>
      <div className="money-header-actions">
        <button type="button" className="money-primary" onClick={()=>p.onAdd(overviewNewOperationDate(p.currentMonth,new Date()))}><Plus size={18} aria-hidden="true"/>Операция</button>
        <button type="button" className="money-icon-button money-direct-notifications" aria-label="Открыть уведомления" onClick={p.onNotifications}><Bell size={20} aria-hidden="true"/></button>
        <button ref={actionsTrigger} type="button" className="money-icon-button" aria-label="Действия и настройки Money" title="Действия и настройки" aria-controls="money-actions" aria-expanded={actionsOpen} onClick={()=>setActionsOpen(v=>!v)}><MoreHorizontal size={20} aria-hidden="true"/></button>
      </div>
      {actionsOpen&&<div id="money-actions" className="money-action-panel" aria-label="Дополнительные действия">
        <button type="button" className="money-quiet" disabled={p.importDisabled} onClick={()=>runAction(p.onImport)}><Upload size={18} aria-hidden="true"/>Импорт</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(()=>p.onNavigate('plans'))}><Users size={18} aria-hidden="true"/>Семейные планы</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(()=>p.onNavigate('shopping'))}><ShoppingBag size={18} aria-hidden="true"/>Все покупки</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(()=>p.onNavigate('chat'))}>Чат</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(()=>p.onNavigate('services'))}><Inbox size={18} aria-hidden="true"/>Сервисы</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(p.onNotifications)}><Bell size={18} aria-hidden="true"/>Уведомления</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(p.onAssistant)}><Sparkles size={18} aria-hidden="true"/>AI Ассистент</button>
        <button type="button" className="money-quiet" onClick={()=>runAction(p.onSettings)}><Settings2 size={18} aria-hidden="true"/>Настройки</button>
        <button type="button" className="money-quiet money-exit" onClick={()=>runAction(p.onExit)}>Старый интерфейс</button>
      </div>}
    </header>
    <div className="money-scroll" ref={scroll}>
      <div className="money-content">
        <nav className="money-subnav" aria-label="Финансовая навигация">
          <button type="button" aria-current={view==='money'?'page':undefined} onClick={()=>changeView('money')}>Сводка</button>
          <button type="button" aria-current={view==='journal'?'page':undefined} onClick={()=>changeView('journal')}>Журнал</button>
          <button type="button" onClick={p.onBudget}>Бюджет</button>
          <button type="button" disabled={p.importDisabled} onClick={p.onImport}>Импорт</button>
        </nav>
        <div className="money-title-row"><h1 ref={heading} tabIndex={-1}>{view==='money'?'Ваши деньги':'Журнал операций'}</h1><div className="money-period" aria-label="Период">
          <button type="button" className="money-icon-button" aria-label="Предыдущий месяц" onClick={()=>p.onMonthChange(shiftCalendarMonth(p.currentMonth,-1))}><ChevronLeft size={20} aria-hidden="true"/></button><span aria-live="polite">{p.currentMonth.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</span><button type="button" className="money-icon-button" aria-label="Следующий месяц" onClick={()=>p.onMonthChange(shiftCalendarMonth(p.currentMonth,1))}><ChevronRight size={20} aria-hidden="true"/></button>
        </div></div>
        {!p.personalOnly&&p.members.length>1?<div className="money-scope" role="group" aria-label="Область операций"><button type="button" aria-pressed={p.scope==='personal'} onClick={()=>p.onScopeChange('personal')}>Личные</button><button type="button" aria-pressed={p.scope==='family'} onClick={()=>p.onScopeChange('family')}>Семейные</button></div>:<p className="money-scope-label">{p.personalOnly?'Личные операции':'Операции бюджета'}</p>}
        {view==='money'?<>
          <section className="money-summary" aria-label="Результат месяца">
            <div className="money-summary-numbers"><div className="money-result"><span>Результат месяца</span><strong className={!p.privacy&&totals.net<0?'money-negative':'money-positive'}>{money(totals.net)}</strong><small>Доходы минус расходы, без внутренних переводов</small></div>
            <dl className="money-totals"><div><dt>Доходы</dt><dd>{money(totals.income)}</dd></div><div><dt>Расходы</dt><dd>{money(totals.expense)}</dd></div></dl></div>
            {visible('month_chart')&&chart}
          </section>
          <div className="money-overview-actions"><button type="button" className="money-secondary" onClick={()=>changeView('journal')}>Все операции <ChevronRight size={18} aria-hidden="true"/></button><button type="button" className="money-secondary" onClick={p.onBudget}>План, лимиты и платежи <ChevronRight size={18} aria-hidden="true"/></button></div>
          <div className="money-overview-grid">{visible('category_analysis')&&categories}</div>
          <p className="money-footnote">Остальные функции и настройки обзора доступны в прежнем интерфейсе.</p>
        </>:<div className="money-workspace">
          <section className="money-section money-journal" aria-label="Список операций">
            <div className="money-filters"><TerraSearchField label="Поиск операций" placeholder="Поиск операций" value={query} onValueChange={setQuery}/>
              <div className="money-filter-rail" role="group" aria-label="Тип операции">{FILTERS.map(f=><button type="button" key={f.value} aria-pressed={type===f.value} onClick={()=>setType(f.value)}>{f.label}</button>)}</div>
              <details className="money-advanced-filters"><summary>Категория и участник</summary><div className="money-filter-selects"><label>Категория<TerraSelect value={categoryId} onChange={e=>setCategory(e.target.value)}><option value="all">Все категории</option>{p.categories.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</TerraSelect></label>{canSelectMember&&<label>Участник<TerraSelect value={memberId} onChange={e=>setMember(e.target.value)}><option value="all">Все участники</option>{p.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</TerraSelect></label>}</div></details>
            </div>
            <div className="money-list-count" role="status">Найдено: {journalRows.length}</div>
            {!journalRows.length?<div className="money-empty"><h2>Нет операций</h2><p>Измените фильтры или выберите другой месяц.</p><button type="button" className="money-secondary" onClick={()=>{setType('all');setQuery('');setMember('all');setCategory('all');}}>Сбросить фильтры</button></div>:journalRows.slice(0,limit).map(tx=><MoneyRow key={tx.id} tx={tx} category={categoryMap.get(tx.category)} member={p.scope==='family'&&!p.personalOnly?memberMap.get(tx.memberId):undefined} privacy={p.privacy} selected={selected?.id===tx.id} hideAccountScope={p.personalOnly} onOpen={()=>openRow(tx)}/>)}
            {journalRows.length>limit&&<button type="button" className="money-secondary money-more" onClick={()=>setLimit(n=>n+60)}>Показать ещё</button>}
          </section>
          <aside className="money-section money-inspector" aria-label="Детали операции">{selected?<><div className="money-section-head"><h2>Операция</h2><button type="button" className="money-icon-button" aria-label="Закрыть детали" onClick={()=>setSelectedId(null)}><X size={20} aria-hidden="true"/></button></div><h3>{titleOf(selected,categoryMap.get(selected.category))}</h3><strong className="money-inspector-amount">{amountLabel(selected,p.privacy)}</strong><dl><div><dt>Дата</dt><dd>{dateLabel(selected.date)}</dd></div><div><dt>Категория</dt><dd>{categoryMap.get(selected.category)?.label||'Без категории'}</dd></div>{p.scope==='family'&&!p.personalOnly&&<div><dt>Участник</dt><dd>{memberMap.get(selected.memberId)||'Неизвестный участник'}</dd></div>}<div><dt>Тип</dt><dd>{isSavingsAccountTransfer(selected)?'Перевод':selected.type==='income'?'Доход':'Расход'}</dd></div>{isSavingsAccountTransfer(selected)&&!p.personalOnly&&<div><dt>Накопительный счёт</dt><dd>{selected.savingsAccountScope==='personal'?'Личный':'Общий'}</dd></div>}</dl><button type="button" className="money-primary" onClick={()=>p.onEdit(selected)}>Редактировать</button></>:<div className="money-empty"><h2>Выберите операцию</h2><p>Здесь появятся детали записи и действие редактирования.</p></div>}</aside>
        </div>}
      </div>
    </div>
    <nav className="money-bottom-nav" aria-label="Основная навигация Money">
      <button type="button" aria-current="page" onClick={()=>changeView('money')}><Wallet size={20} aria-hidden="true"/>Деньги</button>
      {p.menuTabs.includes('plans')&&<button type="button" onClick={()=>p.onNavigate('plans')}><Users size={20} aria-hidden="true"/>Семья</button>}
      {p.menuTabs.includes('shopping')&&<button type="button" onClick={()=>p.onNavigate('shopping')}><ShoppingBag size={20} aria-hidden="true"/>Покупки</button>}
      <button type="button" aria-expanded={actionsOpen} onClick={()=>{setActionsOpen(v=>!v);actionsTrigger.current?.focus({preventScroll:true});}}><MoreHorizontal size={20} aria-hidden="true"/>Ещё</button>
    </nav>
  </div>;
}
