import React, { useState, useMemo, useRef, useId } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { CHART_READOUT, DASHBOARD_CARD, FILTER_CHIP, FILTER_CHIP_ACTIVE, FILTER_CHIP_IDLE, FILTER_RAIL, SECTION_HEADING } from '../filterUiTokens';
import { formatBudgetMoney, sumMoney } from '../../utils/budgetFinancialMath';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ChevronDown, Search, X } from 'lucide-react';
import { Transaction, Category } from '../../types';
import {analyticsMoneyAxis,formatAnalyticsAxisAmount} from '../../utils/analyticsMoneyAxis';
import {buildPayeeAnalytics,formatAnalyticsShare,analyticsDailyPlotMinWidth,type AnalyticsPoint,type AnalyticsGranularity,type AnalyticsSeriesFilter} from '../../utils/analyticsPresentation';

interface DrillDownAnalyticsChartProps {
  familyTransactions:Transaction[];
  chartData:AnalyticsPoint[];
  hasFutureAmounts?:boolean;
  chartGranularity:AnalyticsGranularity;
  setChartGranularity:(value:AnalyticsGranularity)=>void;
  chartSeriesFilter:AnalyticsSeriesFilter;
  setChartSeriesFilter:(value:AnalyticsSeriesFilter)=>void;
  monthLabel:string;
  categories?:Category[];
  mobile?:boolean;
}

export const DrillDownAnalyticsChart:React.FC<DrillDownAnalyticsChartProps>=({
  familyTransactions,chartData,chartGranularity,setChartGranularity,chartSeriesFilter,setChartSeriesFilter,monthLabel,hasFutureAmounts=false,categories=[],mobile=false
})=>{
  const [expandedCatIds,setExpandedCatIds]=useState<Record<string,boolean>>({});
  const [payeeSearchQuery,setPayeeSearchQuery]=useState('');
  const payeeSearchRef=useRef<HTMLInputElement>(null);
  const payeePanelId=useId();
  const isSearching=Boolean(payeeSearchQuery.trim());
  const changePayeeSearch=(value:string)=>{setPayeeSearchQuery(value);setExpandedCatIds({});};
  const [hover,setHover]=useState<{data:AnalyticsPoint[];index:number;series:AnalyticsSeriesFilter}|null>(null);
  const [selected,setSelected]=useState<{data:AnalyticsPoint[];index:number;series:AnalyticsSeriesFilter}|null>(null);
  const scopedIndex=(point:typeof selected)=>point?.data===chartData&&point.series===chartSeriesFilter?point.index:-1;
  const selectedIndex=scopedIndex(selected);
  const hoverIndex=scopedIndex(hover);
  const activeIndex=hoverIndex>=0?hoverIndex:selectedIndex;
  const activePoint=chartData[activeIndex];
  const clearSelection=()=>{setHover(null);setSelected(null);};
  const selectPoint=(index:number)=>{setHover(null);setSelected(old=>scopedIndex(old)===index?null:{data:chartData,index,series:chartSeriesFilter});};
  const hoverPoint=(_entry:unknown,index:number)=>setHover({data:chartData,index,series:chartSeriesFilter});
  const reduced=useReducedMotion();
  const categoryPayeeGroupedData=useMemo(()=>buildPayeeAnalytics(familyTransactions,categories,payeeSearchQuery),[familyTransactions,categories,payeeSearchQuery]);
  const matchingPayeeRows=categoryPayeeGroupedData.flatMap(group=>group.payeesList);
  const matchingSpent=isSearching?sumMoney(matchingPayeeRows.map(payee=>payee.spent)):0;
  const showExpense=chartSeriesFilter!=='income';
  const showIncome=chartSeriesFilter!=='expense';
  const chartHasValues=chartData.some(item=>(showExpense&&item.expense>0)||(showIncome&&item.income>0));
  const dailyPlotMinWidth=chartHasValues?analyticsDailyPlotMinWidth(mobile,chartGranularity,chartData.length):0;
  const chartMax=Math.max(0,...chartData.map(item=>Math.max(showExpense?item.expense:0,showIncome?item.income:0)));
  const volume=(item:AnalyticsPoint)=>sumMoney([showExpense?item.expense:0,showIncome?item.income:0]);
  const peak=chartData.reduce<AnalyticsPoint|null>((best,item)=>volume(item)>0&&(!best||volume(item)>volume(best))?item:best,null);
  const axis=analyticsMoneyAxis(chartMax);
  
  return (
    <div data-testid={mobile?"terra-analytics-mobile":"terra-analytics-desktop"} className="min-w-0 space-y-3">
      <section className={DASHBOARD_CARD+" space-y-3"} aria-label="Динамика операций">
      <div className="min-w-0">
        <h3 className={SECTION_HEADING}>Доходы и расходы</h3>
        <p className="mt-1 text-sm text-[var(--terra-muted)]">{monthLabel}</p>
        {hasFutureAmounts&&<p data-testid="analytics-future-amounts" className="mt-1 text-xs text-[var(--terra-muted)]">График и итоги периода включают внесённые операции на будущие даты. Среднее в день — без будущих расходов.</p>}
      </div>
      <div className="terra-chart-toolbar flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="Состав графика" className={FILTER_RAIL+" terra-chart-rail"}>
        {(['all','expense','income'] as const).map(value=><button type="button" key={value}
          onClick={()=>{clearSelection();setChartSeriesFilter(value);}} aria-pressed={chartSeriesFilter===value}
          className={FILTER_CHIP+' terra-press '+(chartSeriesFilter===value?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>
          {value==='all'?'Все':value==='expense'?'Расходы':'Доходы'}
        </button>)}
      </div>
      <div role="group" aria-label="Группировка аналитики" className={FILTER_RAIL+" terra-chart-rail"}>
        {(['daily','weekly'] as const).map(value=><button type="button" key={value}
          onClick={()=>{clearSelection();setChartGranularity(value);}} aria-pressed={chartGranularity===value}
          className={FILTER_CHIP+' terra-press '+(chartGranularity===value?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>
          {value==='daily'?'По дням':'По неделям'}
        </button>)}
      </div>
      </div>
      <div className="flex flex-wrap gap-4 text-sm text-[var(--terra-muted)]">
        {showExpense&&<span className="flex items-center gap-2"><span className="w-3 h-3 rounded-sm bg-[var(--terra-expense-chart)]" aria-hidden="true"/>Расходы</span>}
        {showIncome&&<span className="flex items-center gap-2"><span className="w-3 h-3 rounded-sm bg-[var(--terra-income-chart)]" aria-hidden="true"/>Доходы</span>}
      </div>
      {dailyPlotMinWidth>0&&<p id="drilldown-daily-scroll-hint" className="text-xs text-[var(--terra-muted)]">Листайте график по горизонтали, чтобы увидеть все дни.</p>}
      <div onScroll={()=>setHover(null)} onMouseLeave={()=>setHover(null)} data-testid="drilldown-chart-scroll" className="w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-md focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" role={dailyPlotMinWidth>0?'region':undefined} tabIndex={dailyPlotMinWidth>0?0:undefined} aria-label={dailyPlotMinWidth>0?'Дневной график':undefined} aria-describedby={dailyPlotMinWidth>0?'drilldown-daily-scroll-hint':undefined}>
      <div style={dailyPlotMinWidth>0?{minWidth:dailyPlotMinWidth}:undefined} className={chartHasValues?"terra-overview-chart-plot w-full min-w-0":"terra-overview-chart-empty min-h-[32px] flex items-center w-full min-w-0"} data-testid="drilldown-chart" data-terra-chart-visual={chartHasValues?"true":undefined} aria-hidden={chartHasValues?true:undefined}>
        {chartHasValues?<ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{top:8,right:8,left:4,bottom:4}} barCategoryGap={dailyPlotMinWidth>0?'12%':'18%'} barGap={dailyPlotMinWidth>0?2:4} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--terra-border)" strokeDasharray="3 3"/>
            <XAxis dataKey="label" axisLine={false} tickLine={false} interval={mobile&&chartGranularity==='weekly'?0:undefined} minTickGap={mobile?16:12} tickFormatter={value=>String(value).split(" ")[0]} tick={({x,y,payload})=><text x={x} y={y} dy="0.71em" textAnchor="middle" fontSize={mobile&&chartGranularity==='weekly'?11:12} fill="var(--terra-muted)" data-terra-period-tick="true">{String(payload.value).split(" ")[0]}</text>}/>
            <YAxis domain={[0,axis.domainMax]} ticks={axis.ticks} width={mobile?62:80} axisLine={false} tickLine={false} tick={({x,y,payload})=><text x={x} y={y} textAnchor="end" dominantBaseline="central" fontSize={12} fill="var(--terra-muted)" data-terra-money-tick="true">{formatAnalyticsAxisAmount(Number(payload.value))}</text>} />
            {showExpense&&<Bar dataKey="expense" fill="var(--terra-expense-chart)" radius={[3,3,0,0]} activeBar={false} maxBarSize={34} isAnimationActive={false} cursor="pointer" onMouseEnter={hoverPoint} onClick={(_entry,index)=>selectPoint(index)}>
              {chartData.map((item,index)=><Cell key={item.id} stroke={activeIndex===index?'var(--terra-ink)':'none'} strokeWidth={1}/>)}
            </Bar>}
            {showIncome&&<Bar dataKey="income" fill="var(--terra-income-chart)" radius={[3,3,0,0]} activeBar={false} maxBarSize={34} isAnimationActive={false} cursor="pointer" onMouseEnter={hoverPoint} onClick={(_entry,index)=>selectPoint(index)}>
              {chartData.map((item,index)=><Cell key={item.id} stroke={activeIndex===index?'var(--terra-ink)':'none'} strokeWidth={1}/>)}
            </Bar>}
          </BarChart>
        </ResponsiveContainer>:<p role="status" className="py-1 text-sm text-[var(--terra-muted)]">Нет операций этого типа</p>}
      </div>
      </div>
      {chartHasValues&&<div data-testid="analytics-chart-readout" data-active={activePoint?'true':'false'} data-selected={selectedIndex>=0?'true':'false'} className={CHART_READOUT}>
        {activePoint?<><span className="font-semibold text-[var(--terra-ink)]">{activePoint.label}</span>{showExpense&&<span className="tabular-nums">Расходы: −{formatBudgetMoney(activePoint.expense)} ₽</span>}{showIncome&&<span className="tabular-nums">Доходы: +{formatBudgetMoney(activePoint.income)} ₽</span>}</>:<span>Выберите столбец или значение графика</span>}
      </div>}
      {peak&&<p data-testid="analytics-peak" className="flex flex-wrap justify-between gap-2 text-sm text-[var(--terra-muted)]"><span>Пик · {peak.label} · {chartSeriesFilter==='all'?'оборот':chartSeriesFilter==='expense'?'расходы':'доходы'}</span><strong className="text-[var(--terra-ink)] tabular-nums">{formatBudgetMoney(volume(peak))} ₽</strong></p>}
      {chartHasValues&&<details className="border-t border-[var(--terra-border)]">
        <summary className="min-h-[44px] flex items-center text-sm font-semibold text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] cursor-pointer">Значения графика</summary>
        <div data-testid="analytics-values" className="max-h-64 overflow-y-auto overscroll-y-contain divide-y divide-[var(--terra-border)]">
          {chartData.map((item,index)=><button type="button" key={item.id} aria-pressed={selectedIndex===index} onClick={()=>selectPoint(index)} className={'min-h-[44px] w-full flex flex-wrap items-center justify-between gap-2 px-2 py-2 text-left text-sm tabular-nums rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] '+(selectedIndex===index?'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]':'hover:bg-[var(--terra-soft)]')}><span>{item.label}</span>{showExpense&&<span>−{formatBudgetMoney(item.expense)} ₽</span>}{showIncome&&<span>+{formatBudgetMoney(item.income)} ₽</span>}</button>)}
        </div>
      </details>}

      </section>
      <section className={DASHBOARD_CARD+" space-y-3"} aria-label="Категории и получатели">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className={SECTION_HEADING}>Категории и получатели</h3>
          <div className="relative flex min-w-0 w-full sm:max-w-sm items-center gap-1">
            <label className="relative min-w-0 flex-1">
              <Search size={16} aria-hidden="true" className="absolute left-3 top-3.5 text-[var(--terra-muted)]"/>
              <input ref={payeeSearchRef} type="search" value={payeeSearchQuery} onChange={e=>changePayeeSearch(e.target.value)}
                aria-label="Поиск магазина или получателя" placeholder="Магазин или получатель"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[var(--terra-surface)] text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] text-sm border border-[var(--terra-control-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"/>
            </label>
            {payeeSearchQuery&&<button type="button" aria-label="Очистить поиск получателя" onClick={()=>{changePayeeSearch('');payeeSearchRef.current?.focus();}} className="inline-flex items-center justify-center h-11 w-11 shrink-0 rounded-xl text-[var(--terra-muted)] hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><X size={18} aria-hidden="true"/></button>}
          </div>
        </div>
        {isSearching&&matchingPayeeRows.length>0&&<div role="status" className="rounded-lg bg-[var(--terra-soft)] px-3 py-2 text-xs text-[var(--terra-muted)] flex flex-wrap items-baseline justify-between gap-2">
          <span>Совпадений: {matchingPayeeRows.length} · категорий: {categoryPayeeGroupedData.length}</span><strong data-testid="analytics-search-total" className="font-semibold tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{formatBudgetMoney(matchingSpent)} ₽</strong>
          <span className="basis-full">Сумма найденных расходов. Доли и итоги категорий — за весь выбранный период.</span>
        </div>}
        {categoryPayeeGroupedData.length===0?<p role="status" className="py-4 text-sm text-center text-[var(--terra-muted)]">{payeeSearchQuery.trim()&&familyTransactions.some(t=>t.type==='expense'&&t.amount>0)?'Ничего не найдено':'За выбранный период расходов нет'}</p>:
          <div className="divide-y divide-[var(--terra-border)]">
            {categoryPayeeGroupedData.map(group=>{
              const open=expandedCatIds[group.catId]??isSearching;
              const panelId=payeePanelId+'-'+encodeURIComponent(group.catId);
              const matchedSpent=isSearching?sumMoney(group.payeesList.map(payee=>payee.spent)):0;
              return <div key={group.catId}>
                <button type="button" data-testid="analytics-category-toggle" aria-expanded={open} aria-controls={panelId} onClick={()=>setExpandedCatIds(old=>({...old,[group.catId]:!(old[group.catId]??isSearching)}))}
                  className="w-full min-h-[56px] py-3 flex items-center gap-3 text-left rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] terra-press">
                  <span aria-hidden="true" className="w-3 h-3 shrink-0 rounded-full border border-[var(--terra-control-border)]" style={{backgroundColor:group.catColor}}/>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-sm text-[var(--terra-ink)] [overflow-wrap:anywhere]">{group.catName}</span>
                    <span className="block text-xs text-[var(--terra-muted)]">{isSearching?`Найдено: ${group.payeesList.length} из ${group.payeeCount}`:`Получателей: ${group.payeeCount}`}</span>
                    {isSearching&&<span className="block text-xs tabular-nums text-[var(--terra-muted)] [overflow-wrap:anywhere]">Совпадения: {formatBudgetMoney(matchedSpent)} ₽</span>}
                    <span aria-hidden="true" className="block mt-2 h-1.5 rounded-full bg-[var(--terra-soft)] overflow-hidden"><span className="block h-full rounded-full terra-progress bg-[var(--terra-primary-solid)]" style={{width:group.percentage+'%'}}/></span>
                  </span>
                  <span className="text-right min-w-0 max-w-[46%]">{isSearching&&<span className="block text-xs text-[var(--terra-muted)]">Всего в категории</span>}
                    <span className="block font-semibold text-sm tabular-nums [overflow-wrap:anywhere]">{formatBudgetMoney(group.totalSpent)} ₽</span>
                    <span className="text-xs text-[var(--terra-muted)]">{formatAnalyticsShare(group.percentage)}</span>
                  </span>
                  <ChevronDown size={16} aria-hidden="true" className={'shrink-0 text-[var(--terra-muted)] motion-reduce:transition-none transition-transform '+(open?'rotate-180':'')}/>
                </button>
                <div id={panelId} aria-hidden={!open}>
                <AnimatePresence initial={false}>
                  {open&&<motion.div initial={reduced?false:{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} transition={{duration:reduced?0:.18}} className="overflow-hidden">
                    <div className="divide-y divide-[var(--terra-border)] border-t border-[var(--terra-border)] pl-4">
                      {group.payeesList.map(payee=><div key={payee.name} data-testid="analytics-payee-row" className="py-3 flex gap-3 items-center max-[359px]:flex-col max-[359px]:items-stretch max-[359px]:gap-1">
                        <div className="flex-1 min-w-0"><p className="text-sm font-medium [overflow-wrap:anywhere]">{payee.name}</p><p className="text-xs text-[var(--terra-muted)]">Операций: {payee.txCount}</p></div>
                        <div className="min-w-0 max-w-[48%] text-right max-[359px]:max-w-full max-[359px]:text-left"><p className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">{formatBudgetMoney(payee.spent)} ₽</p><p className="text-xs text-[var(--terra-muted)]">{formatAnalyticsShare(payee.percentage)} категории</p></div>
                      </div>)}
                    </div>
                  </motion.div>}
                </AnimatePresence>
                </div>
              </div>;
            })}
          </div>}
      </section>
    </div>
  );
};

export default DrillDownAnalyticsChart;
