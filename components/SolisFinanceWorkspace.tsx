import React,{useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowDownLeft,ArrowUpRight,CalendarRange,ChevronRight,Pencil,Plus,WalletCards} from 'lucide-react';
import type {AppSettings,Category,FamilyMember,SavingsGoal,Transaction} from '../types';
import {getIconById} from '../constants';
import {budgetTransactionDay,budgetTransactionMonth,actualTransactionsThrough,cents,formatBudgetMoney,monthlyMoneyTotals,sumMoney} from '../utils/budgetFinancialMath';
import {projectSavingsAccount} from '../utils/savingsAccount';
import {solisSavingsLabel} from '../utils/solisPresentationMoney';
import {warmFinancialRows,warmTransferRows} from '../utils/warmFlows';
import {buildBudgetCategoryBreakdown} from '../utils/budgetCategoryBreakdown';
import {buildAnalyticsSeries,buildPayeeAnalytics} from '../utils/analyticsPresentation';
import {useWarmReducedMotion} from '../hooks/useWarmFeedback';
import {solisMonthLabel} from '../utils/solisNavigation';
import {SettingsValue} from './SettingsEditors';
import {NoOrphanMoney} from './NoOrphanMoney';
import {MIN_SAVINGS_PERCENT,MAX_SAVINGS_PERCENT} from './BudgetSettingsSection';
import {solisFinanceAxisMax,solisGoalDisplayPercent} from '../utils/solisFinancePresentation';

export const financeMoney=(amount:number,privacy:boolean)=>privacy?'•••':Number.isFinite(amount)?formatBudgetMoney(amount)+' ₽':'—';
const moneyNode=(value:string)=>value.endsWith(' ₽')?<NoOrphanMoney formatted={value.slice(0,-2)}/>:value;
export function SolisFinancePage({view,children}:{view:'payments'|'savings'|'analytics'|'subscriptions';children:React.ReactNode}){
 return <div data-solis-finance-view={view} data-testid="budget-scroll-container" className="solis-finance-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"><div className="solis-finance-page">{children}</div></div>;
}
export function SolisFinanceHeading({title,description,children}:{title:string;description:string;children?:React.ReactNode}){
 return <header className="solis-operations-heading solis-finance-heading" data-solis-finance-title={title}><div className="min-w-0"><h1>Финансовое планирование</h1><p>{title} · {description}</p></div>{children}</header>;
}
export function SolisFinanceMetric({label,value,detail,id,tone}:{label:string;value:string;detail?:string;id:string;tone?:'positive'|'primary'|'negative'}){
 return <section className="solis-finance-surface solis-finance-metric"><h2>{label}</h2><strong data-testid={id} data-tone={tone}>{moneyNode(value)}</strong>{detail&&<p>{moneyNode(detail)}</p>}</section>;
}

/** A goal records its own saved amount, never an additional bank balance. */
function LiquidGoal({goal,privacy,disabled,onEdit,owner}:{goal:SavingsGoal;privacy:boolean;disabled:boolean;onEdit:()=>void;owner?:string}){
 const reduced=useWarmReducedMotion();
 const known=Number.isFinite(goal.targetAmount)&&cents(goal.targetAmount)>0&&Number.isFinite(goal.currentAmount)&&goal.currentAmount>=0;
 const ratio=known?Math.max(0,Math.min(100,cents(goal.currentAmount)/cents(goal.targetAmount)*100)):0;
 const color=/^#[0-9a-f]{6}$/i.test(goal.color||'')?goal.color:'#5ab6a8';
 return <article className="solis-finance-surface solis-goal-card" data-solis-goal={goal.id} style={{'--solis-goal-color':color} as React.CSSProperties}>
  <div className="solis-goal-heading"><span className="solis-goal-icon" aria-hidden="true">{getIconById(goal.icon,20)}</span><div className="min-w-0"><h3>{goal.title}</h3>{owner&&<p>{owner}</p>}</div>{!privacy&&<button type="button" className="solis-action-quiet solis-goal-edit" aria-label={'Редактировать цель: '+goal.title} title="Изменить цель" onClick={onEdit} disabled={disabled}><Pencil size={17} aria-hidden="true"/></button>}</div>
  <div className="solis-goal-values"><strong>{moneyNode(financeMoney(goal.currentAmount,privacy))}</strong><span>из {moneyNode(financeMoney(goal.targetAmount,privacy))}</span></div>
  {privacy?<div className="solis-goal-well solis-private-panel" role="status">Прогресс скрыт</div>:known?<div className="solis-goal-well" role="progressbar" aria-label={'Прогресс: '+goal.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={solisGoalDisplayPercent(ratio)}>
   <div className="solis-goal-fill" data-solis-goal-fill data-solis-finance-progress style={{height:ratio+'%'}}>{!reduced&&ratio>0&&ratio<100&&<><svg aria-hidden="true" className="solis-goal-wave solis-goal-wave-back" viewBox="0 0 1200 24" preserveAspectRatio="none"><path d="M0,12 C150,24 350,0 600,12 C850,24 1050,0 1200,12 L1200,24 L0,24 Z"/></svg><svg aria-hidden="true" className="solis-goal-wave solis-goal-wave-front" viewBox="0 0 1200 24" preserveAspectRatio="none"><path d="M0,12 C150,0 350,24 600,12 C850,0 1050,24 1200,12 L1200,24 L0,24 Z"/></svg></>}</div>
   <strong className="solis-goal-percent">{solisGoalDisplayPercent(ratio).toLocaleString('ru-RU',{maximumFractionDigits:1})}%</strong>
  </div>:<div className="solis-goal-well solis-private-panel" role="status">Проверьте сумму цели</div>}
  <p className="solis-goal-footer">{!privacy&&known?(ratio>=100?'Цель достигнута':<>Осталось {moneyNode(financeMoney(Math.max(0,sumMoney([goal.targetAmount,-goal.currentAmount])),false))}</>):null}</p>
 </article>;
}

type SavingsProps={settings:AppSettings;transactions:Transaction[];members:FamilyMember[];goals:SavingsGoal[];month:Date;personalOnly:boolean;ownMemberId:string|undefined;canMutate:boolean;
 monthlySalary:number;savingsReserve:number;manualReserve:number;onOpenAccounts:()=>void;onOpenPlan:()=>void;onTransfer:(direction:'expense'|'income')=>void;onEditGoal:(goal:SavingsGoal|null)=>void;onSaveRate:(rate:number)=>Promise<boolean>;onSaveManual:(amount:number)=>Promise<boolean>;};
export function SolisSavingsWorkspace({settings,transactions,members,goals,month,personalOnly,ownMemberId,canMutate,monthlySalary,savingsReserve,manualReserve,onOpenAccounts,onOpenPlan,onTransfer,onEditGoal,onSaveRate,onSaveManual}:SavingsProps){
 const privacy=Boolean(settings.privacyMode),today=budgetTransactionDay(new Date().toISOString())??'';
 const projection=projectSavingsAccount({opening:settings.savingsAccountOpening,transactions,scope:personalOnly?{kind:'personal',memberId:ownMemberId||''}:{kind:'shared'},asOf:today});
 const accountReady=projection.status==='ready',transferDisabled=!canMutate||privacy||!accountReady;
 const money=(n:number)=>financeMoney(n,privacy);
 return <SolisFinancePage view="savings"><SolisFinanceHeading title="Накопления" description="Накопительный счёт, план отчислений и финансовые цели"/>
  <div className="solis-savings-grid">
   <section className="solis-finance-surface solis-savings-hero" aria-label="Накопительный счёт">
    <div className="solis-savings-head"><div className="min-w-0"><p className="solis-savings-eyebrow">{personalOnly?'Личный':'Общий'} накопительный счёт</p><strong data-testid="solis-savings-balance" className="solis-savings-balance">{moneyNode(solisSavingsLabel(projection,privacy,formatBudgetMoney))}</strong><p>Остаток на сегодня</p></div><button type="button" className="solis-action-quiet solis-savings-opening" onClick={onOpenAccounts} disabled={privacy} aria-label="Начальный остаток"><span className="solis-finance-full-label">Начальный остаток</span><span className="solis-finance-compact-label" aria-hidden="true">Остаток</span></button></div>
    {!privacy&&projection.status==='overdrawn'&&<p role="status" className="solis-finance-warning">Проверьте начальный остаток и историю переводов.</p>}
    {!privacy&&'reason' in projection&&<p role="status" className="solis-ops-muted">{projection.reason}</p>}
    {!privacy&&accountReady&&<dl className="solis-savings-facts"><div><dt>Пополнения с начала учёта</dt><dd>{moneyNode(money(projection.deposited))}</dd></div><div><dt>Снятия с начала учёта</dt><dd>{moneyNode(money(projection.withdrawn))}</dd></div></dl>}
    <div className="solis-savings-actions"><button type="button" onClick={()=>onTransfer('expense')} className="solis-action-primary solis-action-gold" disabled={transferDisabled} aria-label="Пополнить счёт"><ArrowDownLeft size={16}/><span className="solis-finance-full-label">Пополнить счёт</span><span className="solis-finance-compact-label" aria-hidden="true">Пополнить</span></button><button type="button" onClick={()=>onTransfer('income')} className="solis-action-quiet" disabled={transferDisabled} aria-label="Снять на основной"><ArrowUpRight size={16}/><span className="solis-finance-full-label">Снять на основной</span><span className="solis-finance-compact-label" aria-hidden="true">Снять</span></button></div>
    <p>{privacy?'Для перевода отключите скрытие сумм.':!accountReady?'Для переводов нужен корректный начальный остаток.':!canMutate?'Для перевода нужны подключение и подтверждённый профиль.':'Перевод между счетами сохраняется один раз и не входит в доходы или потребительские расходы.'}</p>
   </section>
   <section className="solis-finance-surface solis-savings-plan" aria-label="План накоплений и ручной резерв"><div className="solis-savings-plan-heading"><div className="min-w-0"><h2>План накоплений и ручной резерв</h2><p>{solisMonthLabel(month)}</p></div><button type="button" className="solis-action-quiet solis-plan-edit" onClick={onOpenPlan} disabled={privacy} aria-label="Все настройки плана">Настройки<ChevronRight size={16}/></button></div>
    <dl className="solis-savings-plan-facts"><div><dt>Зарплата периода</dt><dd data-testid="solis-savings-salary">{moneyNode(money(monthlySalary))}</dd></div><div><dt>Осталось отложить</dt><dd data-testid="solis-savings-reserve">{moneyNode(money(savingsReserve))}</dd></div></dl>
    <div className="solis-plan-setting"><SettingsValue label="Процент отчислений от зарплаты" valueTestId="solis-savings-rate" suffix="%" value={settings.savingsRate} min={personalOnly?0:MIN_SAVINGS_PERCENT} max={personalOnly?100:MAX_SAVINGS_PERCENT} privacy={privacy} disabled={!canMutate} onSave={onSaveRate}/>{!privacy&&<div className="solis-finance-rail" aria-hidden="true"><span style={{width:Math.max(0,Math.min(100,settings.savingsRate||0))+'%'}}/></div>}</div>
    <div className="solis-plan-setting"><SettingsValue label="Ручной резерв" valueTestId="solis-savings-manual" value={manualReserve} min={0} privacy={privacy} disabled={!canMutate} onSave={onSaveManual}/></div>
    <p>Резерв не входит в остаток накопительного счёта.</p>
   </section>
  </div>
  <section className="solis-goals" aria-label="Финансовые цели"><div className="solis-pane-heading"><div><h2>Финансовые цели</h2><p>Не суммируются с накопительным счётом.</p></div><button type="button" className="solis-action-primary solis-action-gold" onClick={()=>onEditGoal(null)} disabled={!canMutate||privacy}><Plus size={16}/>Добавить цель</button></div>
   {goals.length?<div className="solis-goals-grid">{goals.map(goal=><LiquidGoal key={goal.id} goal={goal} privacy={privacy} disabled={!canMutate} onEdit={()=>onEditGoal(goal)} owner={personalOnly?undefined:goal.memberId?(members.find(m=>m.id===goal.memberId)?.name||'Участник'):'Общая цель'}/>)}</div>:<div className="solis-finance-surface solis-finance-empty"><WalletCards size={26} aria-hidden="true"/><h3>Накопительных целей пока нет</h3><p>Создайте цель, когда появится конкретный план.</p></div>}
  </section>
 </SolisFinancePage>;
}

/** The current application has no live subscription list/CRUD surface. */
export function SolisSubscriptionsGap({onPayments}:{onPayments:()=>void}){
 return <SolisFinancePage view="subscriptions"><SolisFinanceHeading title="Подписки" description="Регулярные сервисы и автоматические списания"/>
  <section className="solis-finance-surface solis-subscriptions-gap"><span className="solis-gap-symbol" aria-hidden="true"><CalendarRange size={28}/></span><div><h2>Управление подписками пока недоступно</h2><p>Отдельного учёта подписок ещё нет. Регулярные платежи можно вести в обязательствах.</p></div><button type="button" onClick={onPayments} className="solis-action-quiet">Открыть обязательные платежи <ChevronRight size={16}/></button></section>
 </SolisFinancePage>;
}

type Bucket={label:string;income:number;expense:number};
function AnalyticsSpline({buckets,animate,onRevealDone}:{buckets:Bucket[];animate:boolean;onRevealDone:()=>void}){
 const id=useId().replace(/:/g,''),chartRef=useRef<HTMLDivElement>(null),revealRef=useRef<SVGGElement>(null),[width,setWidth]=useState(640);
 useLayoutEffect(()=>{const el=chartRef.current;if(!el)return;const measure=()=>{const w=Math.round(el.clientWidth);if(w>0)setWidth(w);};measure();const observer=new ResizeObserver(measure);observer.observe(el);return()=>observer.disconnect();},[]);
 useLayoutEffect(()=>{
  const node=revealRef.current;if(!node)return;
  const finish=(event:AnimationEvent)=>{if(event.target===node&&event.animationName==='solis-chart-reveal')onRevealDone();};
  node.addEventListener('animationend',finish);node.addEventListener('animationcancel',finish);
  return()=>{node.removeEventListener('animationend',finish);node.removeEventListener('animationcancel',finish);};
 },[onRevealDone]);
 const max=solisFinanceAxisMax(buckets);
 const height=256,left=width<420?45:55,right=width<420?22:12,top=12,bottom=28,base=height-bottom,plot=base-top;
 const x=(i:number)=>left+(width-left-right)*(buckets.length===1?.5:i/(buckets.length-1));
 const y=(n:number)=>base-Math.max(0,n)/max*plot;
 const path=(key:'income'|'expense')=>buckets.map((b,i)=>{const a=x(i),v=y(b[key]);if(!i)return `M${a} ${v}`;const prev=x(i-1),mid=(prev+a)/2,prevY=y(buckets[i-1][key]);return `C${mid} ${prevY} ${mid} ${v} ${a} ${v}`;}).join(' ');
 const area=(key:'income'|'expense')=>path(key)+` L${x(buckets.length-1)} ${base} L${x(0)} ${base} Z`;
 return <div ref={chartRef} className="solis-analytics-spline" data-solis-spline><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Динамика учтённых доходов и расходов за периоды по пять дней"><defs><linearGradient id={id+'income'} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--solis-wave-1)" stopOpacity=".27"/><stop offset="1" stopColor="var(--solis-wave-1)" stopOpacity="0"/></linearGradient><linearGradient id={id+'expense'} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--solis-wave-2)" stopOpacity=".25"/><stop offset="1" stopColor="var(--solis-wave-2)" stopOpacity="0"/></linearGradient></defs>
  {[0,1,2,3].map(i=>{const amount=max*i/3,yy=y(amount);return <g key={i}><line x1={left} x2={width-right} y1={yy} y2={yy} className="solis-chart-gridline"/><text x={left-6} y={yy+3} textAnchor="end" className="solis-chart-label">{Intl.NumberFormat('ru-RU',{notation:amount>=1000?'compact':'standard',maximumFractionDigits:2}).format(amount)}</text></g>})}
  <g ref={revealRef} className={animate?'solis-spline-reveal':undefined}>{(['expense','income'] as const).map(key=><g key={key}><path d={area(key)} fill={`url(#${id+key})`}/><path d={path(key)} className={'solis-spline-line '+key}/><circle cx={x(buckets.length-1)} cy={y(buckets[buckets.length-1][key])} r="3" className={'solis-spline-point '+key}/></g>)}</g>
  {buckets.map((b,i)=><text key={b.label} x={x(i)} y={height-8} textAnchor={width<420?'middle':i===0?'start':i===buckets.length-1?'end':'middle'} className="solis-chart-label">{b.label}</text>)}
 </svg><details className="solis-chart-values"><summary>Значения графика</summary><dl>{buckets.map(b=><div key={b.label}><dt>{b.label}</dt><dd>Доходы {moneyNode(financeMoney(b.income,false))} · расходы {moneyNode(financeMoney(b.expense,false))}</dd></div>)}</dl></details></div>;
}

function CategoryDonut({groups,total,active,onSelect}:{groups:ReturnType<typeof buildBudgetCategoryBreakdown>;total:number;active:string|null;onSelect:(id:string|null)=>void}){
 const chosen=groups.find(g=>g.id===active);let offset=0;
 return <><div className="solis-donut"><svg viewBox="0 0 220 220" role="group" aria-label="Расходы по категориям"><circle cx="110" cy="110" r="82" className="solis-donut-track" fill="none" strokeWidth="20" aria-hidden="true"/>{groups.map(g=>{const part=total>0?Math.max(0,cents(g.sum)/cents(total)*100):0,start=offset;offset+=part;const gap=groups.length>1?Math.min(part*.5,3/(2*Math.PI*82)*100):0;const color=/^#[0-9a-f]{3,8}$/i.test(g.color||'')?g.color:'#86aaa9';return <circle key={g.id} data-solis-donut-segment={g.id} role="button" tabIndex={0} aria-pressed={active===g.id} aria-label={g.label+': '+financeMoney(g.sum,false)} onClick={()=>onSelect(active===g.id?null:g.id)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(active===g.id?null:g.id);}}} cx="110" cy="110" r="82" pathLength="100" fill="none" stroke={color} strokeWidth={active===g.id?25:20} strokeDasharray={`${Math.max(0,part-gap)} ${100-Math.max(0,part-gap)}`} strokeDashoffset={-start} opacity={active&&active!==g.id ? .38 : 1} className="solis-donut-segment"/>})}</svg><div className="solis-donut-center"><span>{chosen?.label||'Всего'}</span><strong>{moneyNode(financeMoney(chosen?.sum??total,false))}</strong></div></div>
  {groups.length?<ul className="solis-donut-legend">{groups.map(g=><li key={g.id}><button type="button" aria-pressed={active===g.id} data-solis-donut-choice={g.id} onClick={()=>onSelect(active===g.id?null:g.id)}><i aria-hidden="true" style={{backgroundColor:g.color||'#86aaa9'}}/><span>{g.label}</span><strong>{moneyNode(financeMoney(g.sum,false))}</strong></button></li>)}</ul>:<p className="solis-ops-muted">За выбранный месяц расходов нет.</p>}
 </>;
}

type AnalyticsProps={transactions:Transaction[];categories:Category[];members:FamilyMember[];month:Date;budgetToday:string;privacy:boolean;scopeLabel:string;scopeKnown:boolean;onDetail:(categoryId:string)=>void};
export function SolisFinanceAnalytics({transactions,categories,members,month,budgetToday,privacy,scopeLabel,scopeKnown,onDetail}:AnalyticsProps){
 const reduced=useWarmReducedMotion(),monthKey=`${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,'0')}`;
 // Use the canonical local calendar and financial selectors; visual buckets
 // aggregate actual daily points, never a forecast or a fabricated trend.
 const periodRows=useMemo(()=>actualTransactionsThrough(transactions,budgetToday).filter(tx=>budgetTransactionMonth(tx.date)===monthKey),[transactions,monthKey,budgetToday]);
 const futureRows=useMemo(()=>transactions.filter(tx=>budgetTransactionMonth(tx.date)===monthKey&&(budgetTransactionDay(tx.date)??'')>budgetToday),[transactions,monthKey,budgetToday]);
 const futureTotals=monthlyMoneyTotals(futureRows);
 const realRows=useMemo(()=>warmFinancialRows(periodRows),[periodRows]);
 const {income,expense,net}=useMemo(()=>monthlyMoneyTotals(periodRows),[periodRows]);
 const transfers=warmTransferRows(periodRows),netTransfers=sumMoney(transfers.filter(tx=>Number.isFinite(tx.amount)&&tx.amount>0).map(tx=>tx.type==='expense'?tx.amount:-tx.amount));
 const savingRatio=income>0?cents(netTransfers)/cents(income)*100:null;
 const daily=buildAnalyticsSeries(realRows,month,'daily').list;
 const buckets=useMemo(()=>{const list:Bucket[]=[];for(let i=0;i<daily.length;i+=5){const slice=daily.slice(i,i===25?daily.length:i+5);list.push({label:`${i+1}–${i+slice.length}`,income:sumMoney(slice.map(x=>x.income)),expense:sumMoney(slice.map(x=>x.expense))});if(i===25)break;}return list;},[daily]);
 const groups=useMemo(()=>buildBudgetCategoryBreakdown(realRows,categories),[realRows,categories]);
 const totalCategory=sumMoney(groups.map(group=>group.sum));
 const chartReady=buckets.length>0&&buckets.every(b=>Number.isFinite(b.income)&&Number.isFinite(b.expense)&&b.income>=0&&b.expense>=0);
 const [selected,setSelected]=useState<string|null>(null),active=!privacy&&groups.some(g=>g.id===selected)?selected:null;
 useEffect(()=>setSelected(null),[monthKey,privacy,scopeLabel]);
 const memberRows=useMemo(()=>{const byId=new Map<string,number[]>();for(const tx of realRows){if(tx.type!=='expense'||tx.amount<=0)continue;const key=tx.memberId||'unknown';const rows=byId.get(key)||[];rows.push(tx.amount);byId.set(key,rows);}return [...byId].map(([key,amounts])=>({key,label:members.find(m=>m.id===key)?.name||'Без участника',sum:sumMoney(amounts)})).sort((a,b)=>b.sum-a.sum);},[realRows,members]);
 const topPayees=useMemo(()=>{const byName=new Map<string,number[]>();for(const group of buildPayeeAnalytics(realRows,categories))for(const payee of group.payeesList){const all=byName.get(payee.name)||[];all.push(payee.spent);byName.set(payee.name,all);}return [...byName].map(([label,amounts])=>({label,sum:sumMoney(amounts)})).sort((a,b)=>b.sum-a.sum||a.label.localeCompare(b.label,'ru')).slice(0,8);},[realRows,categories]);
 // One reveal belongs to this actual Analytics mount and calendar period.
 // Readiness, privacy and live reduction may consume it, never re-arm it.
 const chartCanEnter=scopeKnown&&chartReady&&!reduced&&!privacy&&!document.hidden;
 const [chartPeriod,setChartPeriod]=useState(()=>({key:monthKey,enter:chartCanEnter}));
 const consumeChartReveal=useCallback(()=>setChartPeriod(current=>current.key===monthKey&&current.enter?{...current,enter:false}:current),[monthKey]);
 useLayoutEffect(()=>{
  setChartPeriod(current=>current.key!==monthKey?{key:monthKey,enter:chartCanEnter}:!chartCanEnter&&current.enter?{...current,enter:false}:current);
 },[monthKey,chartCanEnter]);
 useLayoutEffect(()=>{
  const visibility=()=>{if(document.hidden)consumeChartReveal();};
  document.addEventListener('visibilitychange',visibility);
  return()=>document.removeEventListener('visibilitychange',visibility);
 },[consumeChartReveal]);
 const allowChartMotion=chartPeriod.key===monthKey&&chartPeriod.enter&&chartCanEnter;
 const money=(n:number)=>financeMoney(n,privacy);
 return <SolisFinancePage view="analytics"><SolisFinanceHeading title="Аналитика" description={solisMonthLabel(month)+' · '+scopeLabel}/>
  {!scopeKnown?<section className="solis-finance-surface solis-finance-empty" role="status"><h2>Личный профиль не подтверждён</h2><p>Свяжите профиль с участником семьи, чтобы видеть личные операции.</p></section>:<>
   <div className="solis-finance-kpis solis-analytics-kpis"><SolisFinanceMetric label="Доходы периода" value={money(income)} id="solis-analytics-income" tone="positive"/><SolisFinanceMetric label="Расходы периода" value={money(expense)} id="solis-analytics-expense"/><SolisFinanceMetric label="Результат периода" value={money(net)} id="solis-analytics-result" tone={privacy?undefined:net<0?'negative':'positive'}/><SolisFinanceMetric label="Доля накоплений" value={privacy?'•••':savingRatio===null?'—':savingRatio.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%'} detail={privacy?'':income>0?'Переводы / доходы':'Нет доходов'} id="solis-analytics-savings-rate" tone="primary"/></div>
   {!privacy&&futureRows.length>0&&<p className="solis-ops-muted">Будущие записи не входят в факт: доходы {money(futureTotals.income)}, расходы {money(futureTotals.expense)}.</p>}
   <div className="solis-analytics-grid"><section className="solis-finance-surface"><div className="solis-pane-heading"><h2>Динамика реальных доходов и расходов</h2><div className="solis-series-legend"><span><i/>Доходы</span><span><i/>Расходы</span></div></div>{privacy?<div className="solis-private-panel" role="status">График скрыт</div>:!chartReady?<div className="solis-private-panel" role="status">Проверьте суммы операций</div>:<AnalyticsSpline key={monthKey} buckets={buckets} animate={allowChartMotion} onRevealDone={consumeChartReveal}/>}<button type="button" className="solis-action-quiet solis-analytics-detail-action" onClick={()=>onDetail('all')} aria-label="Расширенная аналитика">Расширенная аналитика <ChevronRight size={16}/></button></section>
   <section className="solis-finance-surface"><div className="solis-pane-heading"><h2>Расходы по категориям</h2></div>{privacy?<div className="solis-private-panel" role="status">Диаграмма скрыта</div>:<><CategoryDonut groups={groups} total={totalCategory} active={active} onSelect={setSelected}/>{active&&<button type="button" className="solis-action-quiet" onClick={()=>onDetail(active)}>Подробнее о категории <ChevronRight size={16}/></button>}</>}</section></div>
   <section className="solis-finance-surface solis-analytics-breakdowns"><h2>Расходы по участникам и получателям</h2>{privacy?<div className="solis-private-panel" role="status">Разбивка скрыта</div>:<><div className="solis-members-breakdown">{memberRows.length?memberRows.map(row=><div key={row.key} className="solis-finance-subtle"><span>{row.label}</span><strong>{moneyNode(money(row.sum))}</strong></div>):<p className="solis-ops-muted">Нет расходов за период.</p>}</div><h3>Крупнейшие получатели периода</h3><div className="solis-payees-breakdown">{topPayees.length?topPayees.map(row=><div key={row.label} className="solis-finance-subtle"><span>{row.label}</span><strong>{moneyNode(money(row.sum))}</strong></div>):<p className="solis-ops-muted">Нет расходов за период.</p>}</div></>}</section>
  </>}
 </SolisFinancePage>;
}
