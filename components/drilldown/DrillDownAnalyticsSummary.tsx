import {NoOrphanMoney} from '../NoOrphanMoney';
import React from 'react';
import {DASHBOARD_CARD} from '../filterUiTokens';
import {cents,formatSignedBudgetMoney} from '../../utils/budgetFinancialMath';

interface AnalyticsSummaryProps {
  totalExpense:number;
  totalIncome:number;
  netBalance:number;
  avgDaily:number;
  averageDays:number;
  privacyMode:boolean;
  comparisonLabel:string|null;
  categoryLimit:number|null;
  categoryLimitApplicable:boolean;
  payeeFilter:string|null;
  mobile?:boolean;
}

/** One financial summary for both layouts. The amounts are supplied by the existing ledger. */
export default function DrillDownAnalyticsSummary({
 totalExpense,totalIncome,netBalance,avgDaily,averageDays,privacyMode,comparisonLabel,categoryLimit,categoryLimitApplicable,payeeFilter,mobile=false
}:AnalyticsSummaryProps){
 const amount=(value:number,sign=false)=>formatSignedBudgetMoney(value,privacyMode,sign);
 const moneyNode=(value:number,sign=false)=>privacyMode?amount(value,sign):<NoOrphanMoney formatted={amount(value,sign).replace(/\s*₽$/u,'')}/>;
 const hasLimit=categoryLimitApplicable&&categoryLimit!==null&&Number.isFinite(categoryLimit)&&cents(categoryLimit)>0;
 const limitCents=hasLimit?cents(categoryLimit!):0;
 const expenseCents=cents(totalExpense);
 const showLimit=!privacyMode&&hasLimit&&payeeFilter===null;
 const progress=showLimit?Math.max(0,Math.min(100,expenseCents/limitCents*100)):0;
 const exceeded=showLimit&&expenseCents>limitCents;
 const nearLimit=showLimit&&expenseCents/limitCents>.9;
 const progressColor=exceeded?'bg-[var(--terra-danger-solid)]':nearLimit?'bg-[var(--terra-accent)]':'bg-[var(--terra-primary-solid)]';
 const layout=mobile?'grid-cols-1 min-[360px]:grid-cols-2':'grid-cols-1 md:grid-cols-3';
 const expenseLayout=mobile?'col-span-full pb-2 border-b border-[var(--terra-border)]':'md:pr-3 md:border-r border-[var(--terra-border)]';
 const secondaryLayout=mobile?'min-w-0':'min-w-0 md:pl-1';
 const caption='text-xs font-medium text-[var(--terra-muted)]';
 const value='text-lg font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]';
 return <section aria-label="Сводка аналитики" className={DASHBOARD_CARD+' !p-3 sm:!p-4'}>
  <dl data-testid="analytics-kpi-grid" className={'grid min-w-0 gap-x-3 gap-y-2 '+layout}>
   <div className={'min-w-0 '+expenseLayout}>
    <dt className={caption}>Расходы</dt>
    <dd data-testid="drilldown-expense-total" className="mt-0.5 text-2xl font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{moneyNode(totalExpense)}</dd>
    {!privacyMode&&comparisonLabel&&<dd data-testid="drilldown-period-comparison" className="mt-1 text-xs text-[var(--terra-muted)]">{comparisonLabel}</dd>}
    <dd className="mt-1 text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">
      {privacyMode?'Лимит скрыт':!categoryLimitApplicable?'Лимит не применяется к выбранному срезу':hasLimit?`Лимит на месяц: ${amount(categoryLimit!)}`:'Без лимита'}
    </dd>
    {showLimit&&<dd className="mt-1.5">
     <div aria-hidden="true" className="h-1.5 rounded-full bg-[var(--terra-soft)] overflow-hidden"><div className={'h-full rounded-full terra-progress '+progressColor} style={{width:progress+'%'}}/></div>
     <span className={'block mt-1 text-xs '+(exceeded?'text-[var(--terra-danger-text)]':'text-[var(--terra-muted)]')}>{exceeded?'Расходы периода превышают лимит':nearLimit?'Расходы периода близки к лимиту':'Расходы периода в пределах лимита'}</span>
    </dd>}
   </div>
   <div className={secondaryLayout}>
    <dt className={caption}>Среднее в день</dt>
    <dd data-testid="analytics-daily-amount" className={'mt-0.5 '+value}>{privacyMode?'•••':averageDays>0?moneyNode(avgDaily):'—'}</dd>
    <dd className="mt-1 text-xs text-[var(--terra-muted)]">{averageDays>0?`За ${averageDays} календ. дн.`:'Нет прошедших дней'}</dd>
   </div>
   <div className={secondaryLayout}>
    <dt className={caption}>Доходы</dt>
    <dd data-testid="analytics-income-amount" className={'mt-0.5 '+value+' text-[var(--terra-primary-text)]'}>{moneyNode(totalIncome,true)}</dd>
    <dd className="mt-1 text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">Баланс периода: <strong className="font-semibold tabular-nums text-[var(--terra-ink)]">{moneyNode(netBalance,true)}</strong></dd>
   </div>
  </dl>
 </section>;
}
