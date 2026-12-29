import React, { useMemo, useState } from 'react';
import {overviewVisibleChartPoints,overviewChartRepeatsMonthTotal} from '../../utils/overviewPresentation';
import {sumMoney} from '../../utils/budgetFinancialMath';
import {WarmFiscalWave} from './WarmFiscalWave';
import type {WarmWaveDue,WarmWavePoint} from '../../utils/warmFiscalWave';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {analyticsMoneyAxis,analyticsMoneyAxisWidth,formatAnalyticsAxisAmount} from '../../utils/analyticsMoneyAxis';
import { CHART_READOUT, FILTER_CHIP, FILTER_CHIP_ACTIVE, FILTER_CHIP_IDLE, FILTER_RAIL, SECTION_HEADING } from '../filterUiTokens';

type Scale = 'day' | 'week' | 'month';
type Point = WarmWavePoint;
interface OverviewExpenseChartProps {
  scale: Scale;
  setScale: (value: Scale) => void;
  points: Point[];
  subtitle: string;
  periodLabel: string;
  weekWindow: {start:Date;end:Date;previous:Date|null;next:Date|null};
  onWeekSelect: (date:Date)=>void;
  average: number;
  maximum: number;
  monthExpenseTotal?: number;
  elapsedCount?:number;
  limit: number;
  limitLabel: string;
  limitPreview?: boolean;
  futureDues?: WarmWaveDue[];
  onOpenDues?: ()=>void;
  complianceText: string;
  comparison?: {current:number;previous:number;percent:number;days:number}|null;
  privacyMode: boolean;
  formatAmount: (value: number) => string;
  onPointSelect: (point: Point) => void;
  onOpenBudget: () => void;
  mobile?: boolean;
}
const scales: Scale[] = ['day', 'week', 'month'];
const scaleLabels = { day: 'День', week: 'Неделя', month: 'Месяц' };

export function OverviewExpenseChart({
  scale, setScale, points:allPoints, subtitle, periodLabel,weekWindow,onWeekSelect, average, maximum, monthExpenseTotal, elapsedCount=1, limit, limitLabel,
  complianceText, comparison, privacyMode, formatAmount, onPointSelect, onOpenBudget, mobile = false,limitPreview=false,futureDues=[],onOpenDues
}: OverviewExpenseChartProps) {
  const points=useMemo(()=>scale==='day'?allPoints:overviewVisibleChartPoints(allPoints,scale),[allPoints,scale]);
  const [view,setView]=useState<'chart'|'table'>('chart');
  const [hover,setHover]=useState<{data:Point[];index:number}|null>(null);
  const activeIndex=!privacyMode&&hover?.data===points?hover.index:-1;
  const activePoint=points[activeIndex];
  const hasExpenses = points.some(point => scale==='day'?point.amount!==0:point.amount>0);
  const waveActive=scale==='day'&&(hasExpenses||futureDues.length>0);
  const hasFutureAmounts=points.some(point=>Boolean(point.futureAmount));
  const showTable=!privacyMode&&hasExpenses&&view==='table';
  // The table is elapsed history, not a calendar of future placeholders.
  // Keep the original chart dataset (including recorded future operations).
  const tablePoints=points.filter(point=>!point.isFuture).map(point=>({...point,amount:sumMoney([point.amount,-(point.futureAmount||0)])}));
  const periodTotal = showTable?sumMoney(tablePoints.map(point=>point.amount)):sumMoney(allPoints.map(point => point.amount));
  const repeatsMonthTotal=overviewChartRepeatsMonthTotal(scale,periodTotal,monthExpenseTotal,showTable,hasFutureAmounts);
  const ceiling = Math.max(0, limit, ...points.map(point => point.amount));
  const axis=analyticsMoneyAxis(ceiling);
  const guideSwatch=scale==='day'&&waveActive?'warm-wave-guide-swatch':'border-[var(--terra-offline-text)]';
  const guideLabel=scale==="month"?(limitPreview?"Предпросмотр лимита":"Лимит на месяц"):"Ориентир на день";
  const amount = (value: number) => privacyMode ? '••••••' : formatAmount(value) + ' ₽';
  // Recharts' Bar click provides the index of the actual rectangle. Do not rely
  // on the chart-level tooltip's activeLabel, which can be unset on a first tap.
  const selectBar = (_entry: unknown, index: number) => {
    const point = points[index];
    setHover(null);
    if (point) onPointSelect(point);
  };
  return <>
    <div data-testid="overview-chart-toolbar-compact" className="terra-chart-compact">
      <div data-chart-heading data-overview-section-head className="terra-chart-toolbar terra-overview-section-head flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className={SECTION_HEADING}>Динамика расходов</h3>
          {(periodLabel||subtitle)&&<p className="mt-0.5 text-xs text-[var(--terra-muted)]">{[periodLabel,subtitle].filter(Boolean).join(' · ')}</p>}
        </div>
        <button type="button" onClick={onOpenBudget} className="terra-overview-chart-budget min-h-[44px] px-2 inline-flex items-center justify-end gap-1 text-sm font-semibold rounded-lg text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
          К бюджету<ChevronRight size={15} aria-hidden="true"/>
        </button>
      </div>
      <div data-chart-actions data-scale={scale} className="terra-editorial-chart-summary terra-chart-compact-actions">
        {!privacyMode&&<p data-chart-control-group data-duplicate-month-total={repeatsMonthTotal} className={repeatsMonthTotal?"sr-only":"terra-chart-period-total"}><span className="text-xs text-[var(--terra-muted)]">{hasFutureAmounts?(showTable?'По сегодня':'Включая будущие'):'За период'}</span><strong data-testid="overview-chart-total" className="text-xl font-headline font-semibold tabular-nums [overflow-wrap:anywhere]">{amount(periodTotal)}</strong></p>}
        {scale==='week'&&<div data-chart-control-group data-testid="overview-chart-week-controls" className="terra-chart-week-compact flex items-center gap-1 min-w-0" role="group" aria-label="Выбор недели">
          <button type="button" aria-label="Предыдущая неделя" disabled={!weekWindow.previous} onClick={()=>{setHover(null);if(weekWindow.previous)onWeekSelect(weekWindow.previous);}} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-[var(--terra-primary-text)] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><ChevronLeft size={18} aria-hidden="true"/></button>
          <span data-testid="overview-chart-week-range" className="text-sm font-semibold text-center tabular-nums min-w-0">{weekWindow.start.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})} – {weekWindow.end.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}</span>
          <button type="button" aria-label="Следующая неделя" disabled={!weekWindow.next} onClick={()=>{setHover(null);if(weekWindow.next)onWeekSelect(weekWindow.next);}} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-[var(--terra-primary-text)] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><ChevronRight size={18} aria-hidden="true"/></button>
        </div>}
        <div data-chart-control-group role="group" aria-label="Период динамики расходов" className={FILTER_RAIL+" terra-chart-rail"}>
          {scales.map(value => <button key={value} type="button" aria-pressed={scale === value}
            className={FILTER_CHIP + ' terra-press ' + (scale === value ? FILTER_CHIP_ACTIVE : FILTER_CHIP_IDLE)}
            onClick={() => {setHover(null);setScale(value);}}>{scaleLabels[value]}</button>)}
        </div>
        {!privacyMode&&<div data-chart-control-group className="terra-editorial-chart-mode" role="group" aria-label="Представление динамики расходов">{(['chart','table'] as const).map(mode=><button type="button" key={mode} disabled={!hasExpenses&&mode==='table'} aria-pressed={mode==='table'?showTable:!showTable} className="terra-editorial-text-action" onClick={()=>{setHover(null);setView(mode);}}>{mode==='chart'?'График':'Таблица'}</button>)}</div>}
      </div>
    </div>
    {!privacyMode&&waveActive&&!hasExpenses&&<p role="status" className="text-xs text-[var(--terra-muted)]">Расходов пока нет; отмечены будущие платежи.</p>}
    {!privacyMode&&hasFutureAmounts&&<p data-testid="overview-future-amounts" className="text-xs text-[var(--terra-muted)]">{showTable?'Таблица — по сегодня. Будущие операции доступны в графике.':'Учтены внесённые будущие операции. Среднее и максимум — по сегодня.'}</p>}
        {!showTable&&<>
    
    <div onMouseLeave={()=>setHover(null)} data-testid="overview-chart-plot" data-compact-empty={!privacyMode&&!waveActive&&!hasExpenses && (scale==='month' || monthExpenseTotal===0)?true:undefined} data-terra-chart-visual={!privacyMode&&(hasExpenses||waveActive)?"true":undefined} aria-hidden={!privacyMode&&hasExpenses&&scale!=='day'?true:undefined} className={privacyMode?'terra-overview-chart-empty min-h-[32px] flex items-center w-full min-w-0':'terra-overview-chart-plot w-full min-w-0'}>
      {privacyMode ? <p role="status" className="py-1 text-sm text-[var(--terra-muted)]">График скрыт в режиме приватности</p> :
        waveActive ? <WarmFiscalWave key={(allPoints[0]?.dateObj.toDateString()??'empty')+':'+subtitle}
          points={allPoints} guide={limit} dues={futureDues} formatAmount={formatAmount} onPointSelect={onPointSelect} onOpenDues={onOpenDues??onOpenBudget}/> :
        !hasExpenses ? <p role="status" data-heritage-empty className="py-1 text-sm text-[var(--terra-muted)]">За выбранный период расходов нет</p> :
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} margin={{top: 8, right: 4, bottom: 0, left: 4}} accessibilityLayer={false}
            barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--terra-border)" strokeDasharray="3 3" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={mobile ? 20 : 12}
              tick={{ fontSize: 12, fill: 'var(--terra-muted)' }} />
            <YAxis domain={[0, axis.domainMax]} ticks={axis.ticks} axisLine={false} tickLine={false} width={analyticsMoneyAxisWidth(axis.domainMax,mobile)}
              tick={({x,y,payload})=><text x={x} y={y} textAnchor="end" dominantBaseline="central" fontSize={12} fill="var(--terra-muted)" data-terra-money-tick="true">{formatAnalyticsAxisAmount(Number(payload.value))}</text>} />
            {limit > 0 && <ReferenceLine y={limit} stroke="var(--terra-offline-text)" strokeDasharray="4 4" />}
            <Bar dataKey="amount" name="Расходы" fill="var(--terra-expense-chart)" radius={[3,3,0,0]} activeBar={false} maxBarSize={38} isAnimationActive={false} cursor="pointer" onClick={selectBar} onMouseEnter={(_entry,index)=>setHover({data:points,index})}>
              {points.map((point,index)=><Cell key={point.dateObj.getTime()} fill={activeIndex===index?'var(--terra-expense-chart-active)':'var(--terra-expense-chart)'} stroke="none"/>)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>}
      {!privacyMode&&!waveActive&&hasExpenses&&activePoint&&<div data-testid="overview-chart-readout" className={CHART_READOUT+" terra-overview-chart-hover-readout"} data-active="true" data-side={activeIndex<points.length/2?'end':'start'}>
        <span>{activePoint.fullLabel||activePoint.label}</span>
        <strong className="tabular-nums text-[var(--terra-ink)] [overflow-wrap:anywhere]">{activePoint.isFuture&&!activePoint.futureAmount?"Будущий период":amount(activePoint.amount)}</strong>
        {Boolean(activePoint.futureAmount)&&<span className="basis-full">На будущие даты: {amount(activePoint.futureAmount!)}</span>}
      </div>}
    </div>
    </>}
    {showTable&&<div className="terra-editorial-chart-table space-y-2"><dl data-overview-chart-metrics className="terra-overview-chart-metrics grid gap-x-3 gap-y-2 text-sm tabular-nums">
      <div className="min-w-0"><dt className="text-[var(--terra-muted)]">{scale==="month"?"Среднее за месяц":"Среднее за день"}</dt><dd className="text-base font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">{elapsedCount>0?amount(average):'—'}</dd></div>
      <div className="min-w-0"><dt className="text-[var(--terra-muted)]">{scale==="month"?"Макс. за месяц":"Макс. за день"}</dt><dd className="text-base font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">{elapsedCount>0?amount(maximum):'—'}</dd></div>
      </dl>
      <p className="text-xs text-[var(--terra-muted)]">{elapsedCount>0?complianceText:'В этом периоде пока нет прошедших дней'}</p>
      {comparison&&<div data-testid="overview-period-comparison" className="border-t border-[var(--terra-border)] pt-2 space-y-1 text-xs">
        <p className="text-[var(--terra-muted)]">Расходы за первые {comparison.days} дн. каждого месяца</p>
        <div className="flex flex-wrap justify-between items-baseline gap-2"><span className="tabular-nums [overflow-wrap:anywhere]">{amount(comparison.current)} / {amount(comparison.previous)}</span><strong className={'tabular-nums '+(comparison.percent>0?'text-[var(--terra-danger-text)]':'text-[var(--terra-ink)]')}>{comparison.percent>0?'+':''}{comparison.percent.toLocaleString('ru-RU',{maximumFractionDigits:1})}%</strong></div>
      </div>}
      <div data-testid="overview-chart-values" className="divide-y divide-[var(--terra-border)]">
        {tablePoints.length===0&&<p className="py-2 text-sm text-[var(--terra-muted)]">За этот период ещё нет прошедших дат.</p>}
        {tablePoints.map(point => <button key={point.dateObj.getTime()} type="button" onClick={() => onPointSelect(point)}
          className="min-h-[44px] w-full flex flex-wrap items-center justify-between gap-2 text-left px-2 py-2 text-sm rounded-lg hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
          <span>{point.fullLabel || point.label}</span><span className="font-semibold tabular-nums break-words">{amount(point.amount)}</span>
        </button>)}
      </div>
    </div>}
    {!privacyMode&&!hasExpenses&&limit>0&&<p data-testid="overview-empty-guide" className="flex items-baseline flex-wrap gap-x-2 gap-y-1 text-xs text-[var(--terra-muted)]"><span className={"inline-block w-4 border-t border-dashed self-center "+guideSwatch} aria-hidden="true"/><span>{guideLabel}: <strong className="tabular-nums text-[var(--terra-ink)]">{amount(limit)}</strong></span></p>}
    {!privacyMode&&hasExpenses&&limit>0&&<div data-testid="overview-chart-guide" className="flex items-baseline flex-wrap gap-x-2 gap-y-1 text-xs text-[var(--terra-muted)]"><span className={"inline-block w-4 border-t border-dashed self-center "+guideSwatch} aria-hidden="true"/><span>{guideLabel}: <strong className="tabular-nums text-[var(--terra-ink)]">{amount(limit)}</strong></span></div>}
    {!privacyMode&&waveActive&&!showTable&&futureDues.length>0&&<p data-testid="warm-wave-due-legend" className="warm-wave-due-legend flex items-center gap-2 text-xs text-[var(--terra-muted)]"><span aria-hidden="true"/>Будущие обязательные платежи</p>}
    {!privacyMode&&scale==="month"&&limitPreview&&limit<=0&&<p role="status" data-testid="warm-limit-chart-preview" className="text-xs text-[var(--terra-muted)]">Предпросмотр: без месячного лимита</p>}
      </>;
}
export default OverviewExpenseChart;
