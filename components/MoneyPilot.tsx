import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowDownLeft,ArrowLeftRight,ArrowUpRight,ChevronLeft,ChevronRight,Plus,Upload,Wallet,Settings2,X,Bell,Sparkles,MoreHorizontal,Users,ShoppingBag,Inbox,CalendarDays,Target} from 'lucide-react';
import type {Category,FamilyMember,Transaction,WidgetConfig,MandatoryExpense,FamilyEvent,SavingsAccountOpening,SavingsGoal} from '../types';
import {TerraSearchField,TerraSelect} from './TerraFields';
import {getIconById} from '../constants';
import type {SavingsAccountProjection} from '../utils/savingsAccount';
import {budgetTransactionDay,cents,money as fromCents,formatBudgetMoney,formatSignedBudgetMoney,isSavingsAccountTransfer,monthlyMoneyTotals,sumMoney} from '../utils/budgetFinancialMath';
import {buildBudgetCategoryBreakdown,budgetCategoryDescendantIds} from '../utils/budgetCategoryBreakdown';
import {shiftCalendarMonth} from '../utils/calendarMonthNavigation';
import {overviewNewOperationDate,overviewWidgetOrder,overviewUpcomingWeek,overviewEventMembers} from '../utils/overviewPresentation';
import {buildCategoryBudgetRows} from '../utils/budgetPlanning';
import {MoneyButton,MoneyPanel,MoneyEmpty,MoneyLinkRow} from './money/MoneyPrimitives';
import MoneyShell from './money/MoneyShell';
import type {MandatoryPaymentState} from '../utils/budgetFinancialMath';
import {useData} from '../contexts/DataContext';
import {useAuth} from '../contexts/AuthContext';
import useQuickShopping from '../hooks/useQuickShopping';
import QuickShoppingWidget from './QuickShoppingWidget';
import DebtSnowball from './DebtSnowball';
import {moneyJournalRows,moneyMonthRows,type MoneyJournalType,type MoneyBudgetArea,type MoneyView} from '../utils/moneyPilot';
import './moneyPilot.css';

type MoneyAccountSummary={
  availableBalance:number|null;savings:SavingsAccountProjection;ownSavings:SavingsAccountProjection|null;
  scope:'personal'|'shared';opening:number;openingDate?:string;savingsOpening?:SavingsAccountOpening|null;
  ownSavingsOpening?:SavingsAccountOpening|null;reservedAmount:number;mandatoryReserve:number;savingsReserve:number;
  manualReserve:number;transfers:Transaction[];asOf:string;
};
interface MoneyPilotProps {
  active:boolean; view:MoneyView; onViewChange:(view:MoneyView)=>void;
  transactions:Transaction[]; categories:Category[]; members:FamilyMember[];
  currentMonth:Date; onMonthChange:(month:Date)=>void;
  privacy:boolean; onPrivacy:()=>void; dark:boolean; scope:'personal'|'family'; personalOnly:boolean;
  onScopeChange:(scope:'personal'|'family')=>void;
  widgets?:WidgetConfig[]; categoryBudgets?:Record<string,number>; plannedPayments:MandatoryExpense[]; paymentStates:MandatoryPaymentState[];
  onAddEvent:()=>void; onEditEvent:(event:FamilyEvent)=>void;
  goals:SavingsGoal[]; currency:string; canManageGoals:boolean; onEditGoal:(goal:SavingsGoal|null)=>void;
  balance:number; balanceKnown:boolean; accountSummary:MoneyAccountSummary|null; reviewCount:number; reviewDisabled:boolean; onReview:()=>void; importDisabled:boolean;
  onAdd:(date:Date|null)=>void; onEdit:(tx:Transaction)=>void; onTransfer:(direction:'income'|'expense')=>void;
  onImport:()=>void; onBudget:(area?:MoneyBudgetArea)=>void; budgetActive?:boolean; budgetArea?:MoneyBudgetArea; budgetContent?:React.ReactNode; onNavigate:(tab:string)=>void; menuTabs:string[]; onSettings:(section?:'accounts'|'goals'|'budget')=>void; onNotifications:()=>void; onAssistant:()=>void; onExit:()=>void;
}
const FILTERS:{value:MoneyJournalType;label:string}[]=[{value:'all',label:'Все'},{value:'expense',label:'Расходы'},{value:'income',label:'Доходы'},{value:'transfer',label:'Переводы'}];
const dateLabel=(value:string)=>{const day=budgetTransactionDay(value);return day?new Date(day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'Дата не указана';};
const amountLabel=(tx:Transaction,privacy:boolean)=>privacy?'•••':isSavingsAccountTransfer(tx)?formatBudgetMoney(tx.amount)+' ₽':(tx.type==='income'?'+':'−')+formatBudgetMoney(tx.amount)+' ₽';
const titleOf=(tx:Transaction,category?:Category)=>tx.note?.trim()||tx.payee?.trim()||tx.rawNote?.trim()||category?.label||'Операция';

function MoneyRow({tx,category,member,privacy,selected,hideAccountScope,onOpen,showDate=true}:{tx:Transaction;category?:Category;member?:string;privacy:boolean;selected:boolean;hideAccountScope:boolean;onOpen:()=>void;showDate?:boolean}){
  const transfer=isSavingsAccountTransfer(tx);
  const Icon=transfer?ArrowLeftRight:tx.type==='income'?ArrowDownLeft:ArrowUpRight;
  const detail=transfer?[(tx.type==='income'?'С накопительного счёта':'На накопительный счёт'),!hideAccountScope?(tx.savingsAccountScope==='personal'?'Личный':'Общий'):undefined,member].filter(Boolean).join(' · '):[category?.label||'Без категории',member].filter(Boolean).join(' · ');
  return <button type="button" className="money-record money-row" data-money-row={tx.id} aria-pressed={selected} onClick={onOpen}>
    <span className="money-row-icon" data-money-icon={transfer?'transfer':category?.icon||'direction'} aria-hidden="true">{!transfer&&category?.icon?getIconById(category.icon,20):<Icon size={20}/>}</span>
    <span className="money-row-copy"><strong>{titleOf(tx,category)}</strong><small>{detail}</small></span>
    <span className="money-row-end"><strong className={tx.type==='income'&&!transfer?'money-positive':undefined}>{amountLabel(tx,privacy)}</strong>{showDate&&<small>{dateLabel(tx.date)}</small>}</span>
  </button>;
}

// Reuse existing shopping mutations and composer. No parallel shopping store.
function MoneyAccountsWorkspace({p,heading,onGoals}:{p:MoneyPilotProps;heading:React.RefObject<HTMLHeadingElement>;onGoals:()=>void}){
  const summary=p.accountSummary;
  const [limit,setLimit]=useState(40);
  const money=(value:number|null|undefined)=>p.privacy?'•••':value==null?'—':formatSignedBudgetMoney(value,false);
  const date=(day:string|undefined)=>day?day.slice(0,10).split('-').reverse().join('.'):'Не указана';
  const canTransfer=!p.privacy&&Boolean(summary&&(summary.savings.status==='ready'||summary.savings.status==='overdrawn'));
  const line=(name:string,value:React.ReactNode)=><div className="money-data-line"><span>{name}</span><strong>{value}</strong></div>;
  const savingsCard=(projection:SavingsAccountProjection,opening:SavingsAccountOpening|null|undefined,testId:string,isCurrent:boolean)=><div className="money-account-card">
    <div className="money-account-card-head"><strong className="money-account-label">{isCurrent?(summary?.scope==='personal'?'Личный накопительный счёт':'Общий накопительный счёт'):'Личный накопительный счёт'}</strong>
      <strong className={'money-account-amount'+(!p.privacy&&projection.status==='overdrawn'?' money-negative':'')} data-testid={testId}>{money(projection.balance)}</strong></div>
    {projection.status==='ready'||projection.status==='overdrawn'?<>
      <p className="money-caption">С {date(opening?.date)} · по фактическим переводам</p>
      {line('Начальный остаток',money(opening?.amount))}
      {line('Пополнено',money(projection.deposited))}
      {line('Снято',money(projection.withdrawn))}
      {projection.status==='overdrawn'&&<p role="status" className="money-negative">Отрицательный остаток. Проверьте начальную сумму и переводы.</p>}
    </>:<p className="money-muted">{'reason' in projection ? projection.reason : 'Данные пока недоступны'}</p>}
    {isCurrent&&<div className="money-account-actions"><MoneyButton variant="primary" disabled={!canTransfer} onClick={()=>p.onTransfer('expense')}><ArrowDownLeft size={18} aria-hidden="true"/>Пополнить</MoneyButton><MoneyButton variant="secondary" disabled={!canTransfer} onClick={()=>p.onTransfer('income')}><ArrowUpRight size={18} aria-hidden="true"/>Снять</MoneyButton></div>}
    {!isCurrent&&<p className="money-caption">Личный счёт не суммируется с общим. Переводы — в личной области бюджета.</p>}
  </div>;
  return <section data-money-accounts className="money-account-workspace">
    <div className="money-account-heading"><div><p className="money-caption">Деньги · {p.personalOnly?'Личная область':'Семейная область'}</p><h1 ref={heading} tabIndex={-1}>Счета и остатки</h1><p className="money-muted">Актуальные остатки, независимо от выбранного месяца.</p></div><MoneyButton variant="secondary" onClick={()=>p.onSettings('accounts')}>Настроить остатки <ChevronRight size={16} aria-hidden="true"/></MoneyButton></div>
    {!summary?<MoneyPanel title="Состояние счетов"><MoneyEmpty title="Данные пока недоступны"/></MoneyPanel>:<>
      <div className="money-overview-grid money-account-grid">
        <div className="money-account-stack">
          <MoneyPanel title={p.personalOnly?'Личный основной баланс':'Семейный основной баланс'}>
            <div className="money-account-card"><p className="money-caption">Остаток по журналу</p><strong className="money-account-main" data-testid="money-main-balance">{money(p.balanceKnown?p.balance:null)}</strong>
              {!p.balanceKnown?<p className="money-muted">Укажите начальный остаток.</p>:line('Начальный остаток'+(summary.openingDate?' · '+date(summary.openingDate):''),money(summary.opening))}
              {line('Доступно после резерва',money(summary.availableBalance))}
            </div>
            <div className="money-account-card"><div className="money-account-card-head"><strong>Резерв</strong><strong data-testid="money-account-reserve">{money(p.balanceKnown?summary.reservedAmount:null)}</strong></div>
              <details className="money-reserve-details"><summary>Из чего состоит резерв</summary>
              {line('Обязательные платежи',money(summary.mandatoryReserve))}
              {line('Отчисления',money(summary.savingsReserve))}
              {line('Ручной резерв и цели',money(summary.manualReserve))}
              <p className="money-caption">Резерв не является отдельным счётом.</p></details>
            </div>
          </MoneyPanel>
          <MoneyPanel title="Накопительные счета">
            {savingsCard(summary.savings,summary.savingsOpening,'money-current-savings',true)}
            {summary.ownSavings&&savingsCard(summary.ownSavings,summary.ownSavingsOpening,'money-personal-savings',false)}
            {p.privacy&&<p role="status" className="money-muted">Для нового перевода отключите скрытие сумм.</p>}
          </MoneyPanel>
        </div>
        <div className="money-account-stack">
          <MoneyPanel title="История переводов">
            <p className="money-caption">{p.personalOnly?'Собственные личные переводы':'Общие и собственные личные переводы'}. Без фильтра по месяцу.</p>
            {!summary.transfers.length?<MoneyEmpty title="Переводов пока нет"/>:summary.transfers.slice(0,limit).map(tx=><div key={tx.id} data-money-account-transfer={tx.id}><MoneyRow tx={tx} category={p.categories.find(c=>c.id===tx.category)} member={p.personalOnly?undefined:p.members.find(m=>m.id===tx.memberId)?.name} privacy={p.privacy} selected={false} hideAccountScope={p.personalOnly} onOpen={()=>p.onEdit(tx)}/></div>)}
            {summary.transfers.length>limit&&<MoneyButton variant="secondary" onClick={()=>setLimit(n=>n+40)}>Показать ещё</MoneyButton>}
          </MoneyPanel>
          <MoneyPanel title="Управление">
            <MoneyLinkRow title="Накопительные цели" subtitle="Отдельно от накопительного счёта" icon={<Target size={20} aria-hidden="true"/>} onClick={onGoals}/>
            <MoneyLinkRow title="Параметры бюджета" subtitle="Резерв и лимиты" icon={<Settings2 size={20} aria-hidden="true"/>} onClick={()=>p.onSettings('budget')}/>
          </MoneyPanel>
        </div>
      </div>
    </>}
  </section>;
}

function MoneyGoalsWorkspace({p,heading,onAccounts}:{p:MoneyPilotProps;heading:React.RefObject<HTMLHeadingElement>;onAccounts:()=>void}){
  const money=(value:number)=>p.privacy?'•••':Number.isFinite(value)&&Number.isSafeInteger(cents(value))?formatBudgetMoney(value)+' '+p.currency:'—';
  return <section data-money-goals className="money-goals-workspace">
    <div className="money-account-heading"><div><p className="money-caption">Деньги · {p.personalOnly?'Личная область':'Семейная область'}</p><h1 ref={heading} tabIndex={-1}>Накопительные цели</h1></div>
      <MoneyButton variant="primary" disabled={!p.canManageGoals} onClick={()=>p.onEditGoal(null)}><Plus size={18} aria-hidden="true"/>Добавить цель</MoneyButton>
    </div>
    <div className="money-overview-grid money-goals-grid">
      <MoneyPanel title={p.personalOnly?'Мои цели':'Мои и общие цели'}>
        {!p.goals.length?<MoneyEmpty title="Пока нет целей">{p.canManageGoals?'Создайте цель, чтобы отслеживать накопления на конкретную покупку или событие.':'Здесь появятся цели накоплений.'}</MoneyEmpty>:p.goals.map(goal=>{
          const target=cents(goal.targetAmount),current=cents(goal.currentAmount);
          const valid=Number.isFinite(goal.targetAmount)&&Number.isFinite(goal.currentAmount)&&Number.isSafeInteger(target)&&Number.isSafeInteger(current)&&target>0&&current>=0;
          const percent=valid?Math.min(100,current/target*100):0;
          return <article key={goal.id} data-money-goal={goal.id} className="money-goal-row">
            <div className="money-goal-head">
              <span className="money-row-icon" aria-hidden="true">{getIconById(goal.icon,20)}</span>
              <div className="money-goal-name"><h3>{goal.title}</h3>{!p.personalOnly&&<small>{goal.memberId?(p.members.find(m=>m.id===goal.memberId)?.name||'Участник'):'Общая цель без назначенного владельца'}</small>}</div>
              {!p.privacy&&<MoneyButton variant="secondary" aria-label={'Редактировать цель: '+goal.title} disabled={!p.canManageGoals} onClick={()=>p.onEditGoal(goal)}>Изменить</MoneyButton>}
            </div>
            <div className="money-goal-money"><div><small>Накоплено</small><strong data-money-goal-current>{money(goal.currentAmount)}</strong></div><div><small>Цель</small><strong data-money-goal-target>{money(goal.targetAmount)}</strong></div></div>
            {!p.privacy&&valid&&<><div className="money-progress" role="progressbar" aria-label={'Прогресс: '+goal.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:percent+'%'}}/></div>
              <div className="money-goal-progress-label"><span>{current>=target?'Цель достигнута':'Осталось '+money(fromCents(target-current))}</span><strong>{Math.floor(percent)}%</strong></div></>}
            {!p.privacy&&!valid&&<p role="status" className="money-muted">{p.canManageGoals?'Проверьте суммы цели в редакторе.':'Прогресс недоступен из-за некорректных сумм цели.'}</p>}
          </article>;
        })}
        {p.privacy&&<p className="money-caption">Суммы и прогресс скрыты. Отключите приватность для редактирования.</p>}
      </MoneyPanel>
      <MoneyPanel title="Счета и остатки">
        <p className="money-muted">Цели учитываются отдельно от накопительного счёта. Остатки и переводы доступны в разделе счетов.</p>
        <MoneyLinkRow title="Перейти к счетам" icon={<Wallet size={20} aria-hidden="true"/>} onClick={onAccounts}/>
      </MoneyPanel>
    </div>
  </section>;
}

function MoneyDebtsWorkspace({heading}:{heading:React.RefObject<HTMLHeadingElement>}){
  const {displayDebts,setDebts,displaySettings,displayTransactions}=useData();
  return <section data-money-debts className="money-debts-workspace">
    <DebtSnowball debts={displayDebts} setDebts={setDebts} settings={displaySettings} transactions={displayTransactions} moneyHeadingRef={heading}/>
  </section>;
}

function MoneyShoppingWidget({onNavigate}:{onNavigate:(tab:string)=>void}){
  const {shoppingItems,setShoppingItems,members,workspaceStatuses}=useData();
  const {user,familyId}=useAuth();
  const shopping=useQuickShopping({shoppingItems,setShoppingItems,familyId,currentMemberId:members.find(m=>m.userId&&m.userId===user?.uid)?.id||''});
  const active=shoppingItems.filter(item=>!item.completed);
  if(workspaceStatuses.shopping!=='ready'&&familyId)return <MoneyPanel title="Список покупок" action={<MoneyButton onClick={()=>onNavigate('shopping')}>Все</MoneyButton>}><MoneyEmpty title="Данные пока недоступны">Откройте список покупок.</MoneyEmpty></MoneyPanel>;
  return <div className="money-shopping-widget"><QuickShoppingWidget {...shopping} activeShoppingItems={active} displayShoppingItems={active} onNavigateTab={onNavigate}/></div>;
}
function MoneyEventsWidget({onNavigate,onAdd,onEdit}:{onNavigate:(tab:string)=>void;onAdd:()=>void;onEdit:(event:FamilyEvent)=>void}){
  const {events,members,workspaceStatuses}=useData();
  const {familyId}=useAuth();
  const {start,end,label}=overviewUpcomingWeek(new Date());
  const ready=!familyId||workspaceStatuses.plans==='ready';
  const upcoming=ready?events.filter(e=>e.date>=start&&e.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||'')):[];
  return <MoneyPanel title="События недели" action={<MoneyButton onClick={()=>onNavigate('plans')}>Все <ChevronRight size={16} aria-hidden="true"/></MoneyButton>}>
    <p className="money-muted">{label}</p>
    {!ready?<MoneyEmpty title="Данные пока недоступны"/>:upcoming.length?upcoming.slice(0,3).map(e=><MoneyLinkRow key={e.id} title={e.title} subtitle={[dateLabel(e.date),e.time,overviewEventMembers(e.memberIds,members)].filter(Boolean).join(' · ')} icon={<CalendarDays size={18} aria-hidden="true"/>} onClick={()=>onEdit(e)}/>):<MoneyEmpty title="На этой неделе нет событий"/>}
    {ready&&<MoneyButton variant="secondary" onClick={onAdd}><Plus size={16} aria-hidden="true"/>Создать событие</MoneyButton>}
  </MoneyPanel>;
}

export default function MoneyPilot(p:MoneyPilotProps){
  const view=p.view;
  const [type,setType]=useState<MoneyJournalType>('all');
  const [query,setQuery]=useState('');
  const [compactFiltersOpen,setCompactFiltersOpen]=useState(false);
  const [member,setMember]=useState('all');
  const [category,setCategory]=useState('all');
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [limit,setLimit]=useState(60);
  const [chartSelection,setChartSelection]=useState<number|null>(null);
  const [chartMode,setChartMode]=useState<'week'|'day'>('week');
  const [chartDaySelection,setChartDaySelection]=useState<number|null>(null);
  const navRail=useRef<HTMLElement>(null);
  const [navScroll,setNavScroll]=useState({overflow:false,atEnd:false});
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
  // Chart buckets aggregate the same existing cent-accurate expense totals.
  const chartWeeks=useMemo(()=>Array.from({length:Math.ceil(days.length/7)},(_,i)=>({start:i*7+1,end:Math.min((i+1)*7,days.length),amount:sumMoney(days.slice(i*7,i*7+7).map(d=>d.amount))})),[days]);
  const maxWeek=Math.max(0,...chartWeeks.map(d=>d.amount));
  const selectedWeek=chartWeeks.find(w=>w.start===chartSelection)??chartWeeks.find(w=>w.amount===maxWeek)??chartWeeks[0];
  const chartDays=days.filter(d=>selectedWeek&&d.day>=selectedWeek.start&&d.day<=selectedWeek.end);
  const maxDetailDay=Math.max(0,...chartDays.map(d=>d.amount));
  const selectedDay=chartDays.find(d=>d.day===chartDaySelection)??chartDays.find(d=>d.amount===maxDetailDay);
  const dayCaption=(day:number)=>new Date(p.currentMonth.getFullYear(),p.currentMonth.getMonth(),day).toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
  const chartPoints=chartMode==='week'
    ?chartWeeks.map(w=>({id:w.start,label:w.start+'–'+w.end,caption:w.start+'–'+dayCaption(w.end),amount:w.amount}))
    :chartDays.map(d=>({id:d.day,label:String(d.day),caption:dayCaption(d.day),amount:d.amount}));
  const chartMaximum=chartMode==='week'?maxWeek:maxDetailDay;
  const activePoint=chartPoints.find(x=>x.id===(chartMode==='week'?selectedWeek?.start:selectedDay?.day));
  const planApplicable=p.scope==='family'||p.personalOnly;
  const planRows=useMemo(()=>planApplicable?buildCategoryBudgetRows(monthRows,p.categories,p.categoryBudgets??{}):[],[planApplicable,monthRows,p.categories,p.categoryBudgets]);
  const monthKey=p.currentMonth.getFullYear()+'-'+p.currentMonth.getMonth();
  useEffect(()=>{setLimit(60);setSelectedId(null);},[monthKey,type,query,categoryId,memberId,p.scope]);
  useEffect(()=>{setChartSelection(null);setChartDaySelection(null);setChartMode('week');},[monthKey,p.scope]);
  useEffect(()=>{
    const rail=navRail.current;if(!rail)return;
    const sync=()=>{const overflow=rail.scrollWidth>rail.clientWidth+2;const atEnd=overflow&&rail.scrollLeft+rail.clientWidth>=rail.scrollWidth-2;setNavScroll(old=>old.overflow===overflow&&old.atEnd===atEnd?old:{overflow,atEnd});};
    sync();rail.addEventListener('scroll',sync,{passive:true});
    const observer=new ResizeObserver(sync);observer.observe(rail);
    return ()=>{rail.removeEventListener('scroll',sync);observer.disconnect();};
  },[]);
  useEffect(()=>{
    const rail=navRail.current,active=rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if(!rail||!active)return;
    const r=rail.getBoundingClientRect(),a=active.getBoundingClientRect();
    if(a.left<r.left)rail.scrollLeft-=r.left-a.left;
    else if(a.right>r.right)rail.scrollLeft+=a.right-r.right;
  },[view,p.budgetActive,p.budgetArea]);
  useEffect(()=>{if(changed.current&&!p.budgetActive){scroll.current?.scrollTo({top:0});heading.current?.focus({preventScroll:true});changed.current=false;}},[view,p.budgetActive]);
  const wasActive=useRef(p.active);
  useEffect(()=>{
    if(p.active&&!wasActive.current&&!p.budgetActive){scroll.current?.scrollTo({top:0});heading.current?.focus({preventScroll:true});}
    wasActive.current=p.active;
  },[p.active,p.budgetActive]);
  function changeView(next:MoneyView){if(next===view&&!p.budgetActive)return;changed.current=true;p.onViewChange(next);if(p.budgetActive)p.onNavigate('overview');}
  function openRow(tx:Transaction){
    if(window.matchMedia('(min-width: 1200px)').matches){setSelectedId(tx.id);}
    else p.onEdit(tx);
  }
  function money(value:number){return formatSignedBudgetMoney(value,p.privacy);}
  const visible=(id:string)=>p.widgets?.find(w=>w.id===id)?.isVisible!==false;
  const budgetEnabled=p.menuTabs.includes('budget');
  const budgetLink=(label:string,area:MoneyBudgetArea='plan')=><MoneyButton variant="quiet" onClick={()=>p.onBudget(area)}>{label}<ChevronRight size={16} aria-hidden="true"/></MoneyButton>;
  const widgetIds=overviewWidgetOrder(p.widgets).filter(visible);
  const customOverview=Boolean(p.widgets?.some(w=>Number.isInteger(w.overviewOrder)&&widgetIds.includes(w.id as typeof widgetIds[number])));
  const chartInSummary=customOverview&&widgetIds[0]==='month_chart';
  const chart=<section key="month_chart" data-money-widget="month_chart" className={'money-chart-section'+(chartInSummary?'':' money-section money-chart-standalone')} aria-label="Движение расходов">
    <div className="money-section-head"><h2>Движение расходов</h2>{budgetLink('Аналитика','reports')}</div>
    {p.privacy?<p className="money-muted money-chart-empty">График скрыт в режиме приватности.</p>:maxWeek>0?<><div className="money-chart-scale"><span>{chartMode==='week'?'По неделям месяца':'Дни выбранной недели'}</span><span>{chartMaximum>0?'Макс. '+money(chartMaximum):'Без расходов'}</span></div>
      <div className="money-chart" role="group" aria-label={chartMode==='week'?'Расходы по неделям':'Расходы по дням'}>{chartPoints.map(point=><button type="button" className="money-chart-cell" key={point.id} aria-pressed={activePoint?.id===point.id} aria-label={point.caption+': '+money(point.amount)} onClick={()=>{if(chartMode==='week'){setChartSelection(point.id);setChartDaySelection(null);}else setChartDaySelection(point.id);}}><span className="money-bar-space"><span className="money-bar" style={{height:(chartMaximum>0?Math.max(0,point.amount)/chartMaximum*100:0)+'%'}}/></span><small>{point.label}</small></button>)}</div>
      <div className="money-chart-readout"><div aria-live="polite"><span>{activePoint?.caption}</span><strong>{activePoint?money(activePoint.amount):''}</strong></div><MoneyButton variant="quiet" onClick={()=>{setChartDaySelection(null);setChartMode(mode=>mode==='week'?'day':'week');}}>{chartMode==='week'?'По дням':'По неделям'}</MoneyButton></div></>:<MoneyEmpty title="Нет расходов">За выбранный месяц</MoneyEmpty>}
  </section>;
  const categories=<MoneyPanel title="Категории расходов" action={budgetLink('Бюджет')} id="category_analysis">
    {!categoryRows.length?<MoneyEmpty title="Расходов пока нет"/>:categoryRows.slice(0,4).map(c=><div key={c.id} className="money-category"><div className="money-data-line"><span>{c.label}</span><strong>{money(c.sum)}</strong></div>{!p.privacy&&<div className="money-progress" aria-hidden="true"><span style={{width:Math.min(100,Math.max(0,totals.expense>0?c.sum/totals.expense*100:0))+'%'}}/></div>}</div>)}
  </MoneyPanel>;
  const plan=<MoneyPanel title="План месяца" action={budgetLink('К бюджету')} id="plan">
    {!planApplicable?<MoneyEmpty title="Личные операции">Лимиты семейного бюджета не применяются к личному списку.</MoneyEmpty>:!planRows.length?<MoneyEmpty title="Лимиты не заданы">Настройте лимиты по категориям в бюджете.</MoneyEmpty>:planRows.slice(0,3).map(row=><div className="money-category money-plan-row" key={row.categoryId}><div className="money-data-line"><span>{row.label}</span><strong>{p.privacy?'•••':money(row.spent)+' / '+money(row.limit)}</strong></div>{!p.privacy&&<><div className={'money-progress '+(row.overLimit?'money-over-limit':'')} role="progressbar" aria-label={'Лимит: '+row.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.percentage}><span style={{width:row.percentage+'%'}}/></div><div className="money-plan-caption"><small>{row.overLimit?'Лимит превышен':'Осталось '+money(row.remaining)}</small><small>{row.percentage}%</small></div></>}</div>)}
  </MoneyPanel>;
  const recent=<MoneyPanel title="История операций" action={<MoneyButton variant="quiet" onClick={()=>changeView('journal')}>Весь журнал <ChevronRight size={16} aria-hidden="true"/></MoneyButton>} id="recent_transactions">
    {monthRows.length?monthRows.slice(0,4).map((tx,index)=><React.Fragment key={tx.id}>{(index===0||budgetTransactionDay(monthRows[index-1].date)!==budgetTransactionDay(tx.date))&&<h3 className="money-journal-day">{dateLabel(tx.date)}</h3>}<MoneyRow tx={tx} category={categoryMap.get(tx.category)} member={canSelectMember?memberMap.get(tx.memberId):undefined} privacy={p.privacy} selected={false} hideAccountScope={p.personalOnly} showDate={false} onOpen={()=>p.onEdit(tx)}/></React.Fragment>):<MoneyEmpty title="Операций пока нет"/>}
  </MoneyPanel>;
  const savings=p.accountSummary?.savings;
  const accounts=<MoneyPanel title="Счета и накопления" id="accounts">
    <MoneyLinkRow title="Счета и остатки" subtitle={!p.balanceKnown?'Укажите начальный остаток':'Основной счёт, резерв и переводы'} icon={<Wallet size={18} aria-hidden="true"/>} onClick={()=>changeView('accounts')}/>
    {savings?.status==='overdrawn'&&!p.privacy&&<p role="status" className="money-negative money-caption">Накопительный счёт: проверьте остаток и переводы.</p>}
    {savings?.status==='unset'&&!p.privacy&&<MoneyLinkRow title="Настроить накопительный счёт" icon={<Target size={18} aria-hidden="true"/>} onClick={()=>p.onSettings('accounts')}/>}
    <MoneyLinkRow title="Цели накоплений" subtitle="Управление целями" icon={<Target size={18} aria-hidden="true"/>} onClick={()=>changeView('goals')}/>
  </MoneyPanel>;
  // Amounts and paid flags come from the authoritative month projection.
  const paymentById=new Map(p.paymentStates.map(state=>[state.id,state]));
  const duePayments=p.plannedPayments.flatMap(bill=>{
    const state=paymentById.get(bill.id);
    return state&&!state.isPaid?[{bill,state}]:[];
  }).sort((a,b)=>a.bill.day-b.bill.day||a.bill.id.localeCompare(b.bill.id));
  const paidCount=p.plannedPayments.filter(bill=>paymentById.get(bill.id)?.isPaid).length;
  const now=new Date();
  const selectedMonthStart=new Date(p.currentMonth.getFullYear(),p.currentMonth.getMonth(),1);
  const currentMonthStart=new Date(now.getFullYear(),now.getMonth(),1);
  const paymentCaption=(bill:MandatoryExpense,state:MandatoryPaymentState)=>{
    const dueDay=Math.min(bill.day,new Date(p.currentMonth.getFullYear(),p.currentMonth.getMonth()+1,0).getDate());
    const overdue=selectedMonthStart<currentMonthStart||(selectedMonthStart.getTime()===currentMonthStart.getTime()&&dueDay<now.getDate());
    const partial=state.paidAmount>0;
    return dueDay+' число · '+(partial?'Частично оплачено'+(overdue?' · просрочено':''):overdue?'Просрочено':'Ожидает оплаты');
  };
  const obligations=<MoneyPanel title="Обязательные платежи" action={budgetLink('Все','payments')} id="obligations">
    {!planApplicable?<MoneyEmpty title="Выбран личный список">Общие обязательства доступны в семейном бюджете.</MoneyEmpty>:!p.plannedPayments.length?<MoneyEmpty title="Нет платежей для показа">Добавьте обязательные платежи в бюджете.</MoneyEmpty>:p.paymentStates.length!==p.plannedPayments.length?<MoneyEmpty title="Статус пока недоступен"/>:<>
      <p className="money-muted">Оплачено: {paidCount} из {p.plannedPayments.length}</p>
      {duePayments.length?duePayments.slice(0,2).map(({bill,state})=><MoneyLinkRow key={bill.id} title={bill.name} subtitle={paymentCaption(bill,state)} value={money(state.amountNeeded)} icon={<CalendarDays size={18} aria-hidden="true"/>} onClick={()=>p.onBudget('payments')}/>):<MoneyEmpty title="Все платежи выполнены"/>}
      {duePayments.length>2&&<p className="money-caption">Ещё {duePayments.length-2} к оплате</p>}
    </>}
    <MoneyLinkRow title="Долги" icon={<Inbox size={18} aria-hidden="true"/>} onClick={()=>changeView('debts')}/>
  </MoneyPanel>;
  const extraWidgets=widgetIds.map(id=>id==='month_chart'?(chartInSummary?null:chart):<div key={id} data-money-widget={id} className="money-widget-slot">{id==='recent_transactions'?recent:id==='category_analysis'?categories:id==='shopping'?<MoneyShoppingWidget onNavigate={p.onNavigate}/>:<MoneyEventsWidget onNavigate={p.onNavigate} onAdd={p.onAddEvent} onEdit={p.onEditEvent}/>}</div>);
  return <MoneyShell area="money" active={p.active} dark={p.dark} menuTabs={p.menuTabs} reviewCount={p.reviewCount} reviewDisabled={p.reviewDisabled} importDisabled={p.importDisabled}
    financeView={p.budgetActive?'budget':view} privacy={p.privacy} onPrivacy={p.onPrivacy} onFinance={changeView} onBudget={()=>p.onBudget('plan')} onMoney={()=>changeView('money')} onOperation={()=>p.onAdd(overviewNewOperationDate(p.currentMonth,new Date()))} onNavigate={p.onNavigate} onReview={p.onReview} onImport={p.onImport} onSettings={()=>p.onSettings()} onNotifications={p.onNotifications} onAssistant={p.onAssistant} onExit={p.onExit}>
    <div className={'money-scroll'+(p.budgetActive?' money-budget-active':'')} ref={scroll}>
      <div className="money-content">
        <div className="money-subnav-wrap"><nav ref={navRail} id="money-financial-rail" className="money-subnav" aria-label="Финансовая навигация">
          <div className="money-mobile-finance-nav"><label htmlFor="money-finance-section">Раздел</label><TerraSelect id="money-finance-section" aria-label="Финансовый раздел" value={p.budgetActive?'budget:'+p.budgetArea:view} onChange={event=>{const route=event.target.value;if(route.startsWith('budget:'))p.onBudget(route.slice(7) as MoneyBudgetArea);else changeView(route as MoneyView);}}>
          <optgroup label="Деньги"><option value="money">Сводка</option><option value="journal">Журнал</option><option value="accounts">Счета</option></optgroup>
          {(budgetEnabled||p.budgetActive)&&<optgroup label="Бюджет"><option value="budget:plan">План</option><option value="budget:calendar">Календарь</option><option value="budget:payments">Обязательства</option><option value="budget:reports">Аналитика</option></optgroup>}
          <optgroup label="Накопления и долги"><option value="goals">Цели</option><option value="debts">Долги</option></optgroup></TerraSelect></div>
          <button type="button" aria-current={!p.budgetActive&&view==='money'?'page':undefined} onClick={()=>changeView('money')}>Сводка</button>
          <button type="button" aria-current={!p.budgetActive&&view==='journal'?'page':undefined} onClick={()=>changeView('journal')}>Журнал</button>
          {(budgetEnabled||p.budgetActive)&&<><button type="button" aria-current={p.budgetActive&&p.budgetArea==='plan'?'page':undefined} onClick={()=>p.onBudget('plan')}>План</button><button type="button" aria-current={p.budgetActive&&p.budgetArea==='calendar'?'page':undefined} onClick={()=>p.onBudget('calendar')}>Календарь</button></>}<button type="button" aria-current={!p.budgetActive&&view==='accounts'?'page':undefined} onClick={()=>changeView('accounts')}>Счета</button><button type="button" aria-current={!p.budgetActive&&view==='goals'?'page':undefined} onClick={()=>changeView('goals')}>Цели</button><button type="button" aria-current={!p.budgetActive&&view==='debts'?'page':undefined} onClick={()=>changeView('debts')}>Долги</button>{(budgetEnabled||p.budgetActive)&&<><button type="button" aria-current={p.budgetActive&&p.budgetArea==='payments'?'page':undefined} onClick={()=>p.onBudget('payments')}>Обязательства</button><button type="button" aria-current={p.budgetActive&&p.budgetArea==='reports'?'page':undefined} onClick={()=>p.onBudget('reports')}>Аналитика</button></>}
          <button type="button" disabled={p.importDisabled} onClick={p.onImport}>Импорт</button>
        </nav>{navScroll.overflow&&<MoneyButton variant="icon" className="money-subnav-step" aria-controls="money-financial-rail" aria-label={navScroll.atEnd?'К началу финансовых разделов':'Следующие финансовые разделы'} onClick={()=>{const rail=navRail.current;if(rail)rail.scrollTo({left:navScroll.atEnd?0:Math.min(rail.scrollWidth,rail.scrollLeft+rail.clientWidth*.8),behavior:'auto'});}}>{navScroll.atEnd?<ChevronLeft size={20} aria-hidden="true"/>:<ChevronRight size={20} aria-hidden="true"/>}</MoneyButton>}</div>
        <div className="money-overview-body" hidden={Boolean(p.budgetActive)}>
        {view==='accounts'?<MoneyAccountsWorkspace p={p} heading={heading} onGoals={()=>changeView('goals')}/>:view==='goals'?<MoneyGoalsWorkspace p={p} heading={heading} onAccounts={()=>changeView('accounts')}/>:view==='debts'?(p.budgetActive?null:<MoneyDebtsWorkspace heading={heading}/>):<>
        <div className="money-title-row">
          <div className="money-title-copy"><div className="money-period" aria-label="Период"><MoneyButton variant="icon" aria-label="Предыдущий месяц" onClick={()=>p.onMonthChange(shiftCalendarMonth(p.currentMonth,-1))}><ChevronLeft size={17} aria-hidden="true"/></MoneyButton><span aria-live="polite">{p.currentMonth.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</span><MoneyButton variant="icon" aria-label="Следующий месяц" onClick={()=>p.onMonthChange(shiftCalendarMonth(p.currentMonth,1))}><ChevronRight size={17} aria-hidden="true"/></MoneyButton></div><h1 ref={heading} tabIndex={-1}>{view==='money'?'Обзор':'Журнал операций'}</h1></div>
          {!p.personalOnly&&p.members.length>1?<TerraSelect className="money-scope-select" aria-label="Область операций" value={p.scope} onChange={e=>p.onScopeChange(e.target.value as 'personal'|'family')}><option value="family">Семейный</option><option value="personal">Личный</option></TerraSelect>:<span className="money-caption">{p.personalOnly?'Личный бюджет':'Бюджет'}</span>}
        </div>
        {!p.budgetActive&&p.reviewCount>0&&<div className="money-notice" aria-label="Операции на разбор"><Inbox size={20} aria-hidden="true"/><div><strong>На разбор: {p.reviewCount}</strong><small>Проверьте новые операции до учёта.</small></div><MoneyButton variant="secondary" data-testid="alfa-review-open" disabled={p.reviewDisabled} onClick={p.onReview}>Разобрать <ChevronRight size={16} aria-hidden="true"/></MoneyButton></div>}
        {view==='money'?<>
          <div className="money-heritage-overview" data-heritage-layout={customOverview?'custom':'default'}>
            <div className="money-heritage-left"><div className="money-balance-hero">
              <div className="money-balance-caption"><span>Доступно после резерва</span></div>
              <strong data-testid="money-available-hero" className={p.accountSummary?.availableBalance!=null&&p.accountSummary.availableBalance<0&&p.balanceKnown&&!p.privacy?'money-negative':undefined}>{p.privacy?'•••':p.balanceKnown&&p.accountSummary?.availableBalance!=null?money(p.accountSummary.availableBalance):'—'}</strong>
              <small data-testid="money-hero-scope">{p.personalOnly?'Личные счета':'Семейные счета'} · текущий остаток</small>
              {!p.balanceKnown&&!p.privacy&&<small>Укажите начальный остаток в настройках счетов.</small>}
              <dl className="money-balance-details"><div><dt>Основной баланс</dt><dd data-testid="money-main-hero">{p.privacy?'•••':p.balanceKnown?money(p.balance):'—'}</dd></div><div><dt>Накопительный счёт</dt><dd data-testid="money-savings-hero">{p.privacy?'•••':p.accountSummary?.savings.balance!=null?money(p.accountSummary.savings.balance):'—'}</dd></div><div className="money-hero-reserve"><dt>Резерв</dt><dd data-testid="money-hero-reserve">{p.privacy?'•••':p.balanceKnown&&p.accountSummary?money(p.accountSummary.reservedAmount):'—'}</dd></div></dl></div>{plan}
              {!customOverview&&visible('category_analysis')&&<div data-money-widget="category_analysis">{categories}</div>}
              {!customOverview&&<>{obligations}{accounts}</>}
            </div>
            <div className="money-heritage-right"><section className="money-month-summary money-heritage-metrics" aria-label="Результат месяца, без внутренних переводов"><dl className="money-totals"><div><dt>Доходы</dt><dd className={!p.privacy?'money-positive':undefined}>{money(totals.income)}</dd></div><div><dt>Расходы</dt><dd>{money(totals.expense)}</dd></div></dl><div className="money-result"><span>Итог месяца</span><strong className={!p.privacy?(totals.net<0?'money-negative':totals.net>0?'money-positive':undefined):undefined}>{money(totals.net)}</strong></div></section>
              {!customOverview&&visible('month_chart')&&chart}
              {!customOverview&&visible('recent_transactions')&&<div data-money-widget="recent_transactions">{recent}</div>}
            </div>
            {customOverview?<div className="money-heritage-custom">{chartInSummary&&chart}{extraWidgets}{accounts}{obligations}</div>:<div className="money-heritage-extras">{extraWidgets.filter((_,index)=>['shopping','week_events'].includes(widgetIds[index]))}</div>}
          </div>
        </>:<div className="money-workspace">
          <section className="money-section money-journal" aria-label="Список операций">
            <div className="money-compact-journal-toolbar"><span role="status">Операций: {journalRows.length}</span><MoneyButton aria-label="Фильтры операций" aria-controls="money-journal-filters" aria-expanded={compactFiltersOpen} onClick={()=>setCompactFiltersOpen(v=>!v)}>Фильтры{type!=='all'||query.trim()||categoryId!=='all'||memberId!=='all'?' · активны':''}<ChevronRight size={16} aria-hidden="true" className={compactFiltersOpen?'money-filter-chevron-open':undefined}/></MoneyButton></div>
            <div id="money-journal-filters" className="money-filters" data-money-filters-expanded={String(compactFiltersOpen)}><TerraSearchField label="Поиск операций" placeholder="Поиск операций" value={query} onValueChange={setQuery}/>
              <div className="money-filter-rail" role="group" aria-label="Тип операции">{FILTERS.map(f=><button type="button" key={f.value} aria-pressed={type===f.value} onClick={()=>setType(f.value)}>{f.label}</button>)}</div>
              <details className="money-advanced-filters"><summary>{canSelectMember?'Категория и участник':'Категория'}{categoryId!=='all'||memberId!=='all'?<span className="money-filter-active"> · выбрано</span>:null}</summary><div className="money-filter-selects"><label>Категория<TerraSelect aria-label="Категория" value={categoryId} onChange={e=>setCategory(e.target.value)}><option value="all">Все категории</option>{p.categories.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</TerraSelect></label>{canSelectMember&&<label>Участник<TerraSelect aria-label="Участник" value={memberId} onChange={e=>setMember(e.target.value)}><option value="all">Все участники</option>{p.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</TerraSelect></label>}</div></details>
            </div>
            <div className="money-list-count" role="status">Найдено: {journalRows.length}</div>
            {!journalRows.length?<div className="money-empty"><h2>Нет операций</h2><p>Измените фильтры или выберите другой месяц.</p><button type="button" className="money-secondary" onClick={()=>{setType('all');setQuery('');setMember('all');setCategory('all');}}>Сбросить фильтры</button></div>:journalRows.slice(0,limit).map((tx,index)=><React.Fragment key={tx.id}>{(index===0||budgetTransactionDay(journalRows[index-1].date)!==budgetTransactionDay(tx.date))&&<h3 className="money-journal-day" data-money-journal-day={budgetTransactionDay(tx.date)??'unknown'}>{dateLabel(tx.date)}</h3>}<MoneyRow tx={tx} category={categoryMap.get(tx.category)} member={p.scope==='family'&&!p.personalOnly?memberMap.get(tx.memberId):undefined} privacy={p.privacy} selected={selected?.id===tx.id} hideAccountScope={p.personalOnly} showDate={false} onOpen={()=>openRow(tx)}/></React.Fragment>)}
            {journalRows.length>limit&&<button type="button" className="money-secondary money-more" onClick={()=>setLimit(n=>n+60)}>Показать ещё</button>}
          </section>
          <aside className="money-section money-inspector" aria-label="Детали операции">{selected?<><div className="money-section-head"><h2>Операция</h2><button type="button" className="money-icon-button" aria-label="Закрыть детали" onClick={()=>setSelectedId(null)}><X size={20} aria-hidden="true"/></button></div><h3>{titleOf(selected,categoryMap.get(selected.category))}</h3><strong className="money-inspector-amount">{amountLabel(selected,p.privacy)}</strong><dl><div><dt>Дата</dt><dd>{dateLabel(selected.date)}</dd></div><div><dt>Категория</dt><dd>{categoryMap.get(selected.category)?.label||'Без категории'}</dd></div>{p.scope==='family'&&!p.personalOnly&&<div><dt>Участник</dt><dd>{memberMap.get(selected.memberId)||'Неизвестный участник'}</dd></div>}<div><dt>Тип</dt><dd>{isSavingsAccountTransfer(selected)?'Перевод':selected.type==='income'?'Доход':'Расход'}</dd></div>{isSavingsAccountTransfer(selected)&&!p.personalOnly&&<div><dt>Накопительный счёт</dt><dd>{selected.savingsAccountScope==='personal'?'Личный':'Общий'}</dd></div>}</dl><button type="button" className="money-primary" onClick={()=>p.onEdit(selected)}>Редактировать</button></>:<div className="money-empty"><h2>Выберите операцию</h2><p>Здесь появятся детали записи и действие редактирования.</p></div>}</aside>
        </div>}
        </>}
        </div>
        {p.budgetActive&&p.reviewCount>0&&<div className="money-notice" aria-label="Операции на разбор"><Inbox size={20} aria-hidden="true"/><div><strong>На разбор: {p.reviewCount}</strong><small>Проверьте новые операции до учёта.</small></div><MoneyButton variant="secondary" data-testid="alfa-review-open" disabled={p.reviewDisabled} onClick={p.onReview}>Разобрать <ChevronRight size={16} aria-hidden="true"/></MoneyButton></div>}
        {p.budgetContent&&<div className="money-budget-host" data-tab-panel="budget" hidden={!p.budgetActive}>{p.budgetContent}</div>}
      </div>
    </div>
  </MoneyShell>;
}
