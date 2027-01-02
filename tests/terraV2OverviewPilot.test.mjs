import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('active overview uses shared expense chart on both breakpoints, with exact category amounts',()=>{
 const overview=read('components/TerraOverview.tsx'),chart=read('components/overview/OverviewExpenseChart.tsx');
 assert.equal((overview.match(/<OverviewExpenseChart\b/g)||[]).length,2);
 assert.doesNotMatch(overview,/<AreaChart\b/);
 assert.doesNotMatch(overview,/amount:\s*Math\.round\(item\.amount\)/);
 assert.match(chart,/<BarChart\b/);assert.match(chart,/domain=\{\[0,/);
 assert.match(chart,/isAnimationActive=\{false\}/);
 assert.match(chart,/privacyMode\s*\?/);
 assert.match(chart,/data-testid="overview-chart-values"/);
 assert.match(chart,/onPointSelect\(point\)/);
});
test('mobile month selector belongs to monthly statistics and uses shared touch controls',()=>{
 const s=read('components/TerraOverview.tsx'),picker=read('components/TerraPeriodControls.tsx');
 const start=s.indexOf('testId="overview-month-selector"'),end=s.indexOf('{monthMoneyGroup}',start);
 const period=s.indexOf('className="terra-overview-month-mobile warm-month-context solis-mobile-period" data-overview-summary-zone="period"');
 assert.ok(period>0&&period<start&&s.indexOf('data-testid="overview-balance-mobile"')<period);
 assert.ok(start>=0&&end>start);
 const block=s.slice(start,end);
 assert.match(block,/controlsId="overview-month-controls-mobile"/);
 assert.match(block,/options=\{monthOptions.map/);
 assert.match(picker,/aria-controls=\{controlsId\}/);
 assert.match(picker,/terra-editorial-month-menu/);
 assert.match(picker,/e.key==='Escape'/);
 assert.match(picker,/terra-editorial-dismiss/);
 assert.doesNotMatch(picker,/active:scale-95/);
 assert.match(picker,/aria-pressed=\{option.selected\}/);
 assert.match(picker,/TOOLBAR_ACTION/);
 assert.match(picker,/focus\(\{preventScroll:true\}\)/);
});

test('tap selection is resolved from the clicked rectangle, not tooltip state',()=>{
 const chart=read('components/overview/OverviewExpenseChart.tsx');
 assert.match(chart,/<Bar dataKey="amount"[^>]*onClick=\{selectBar\}/);
 assert.match(chart,/const selectBar = \(_entry: unknown, index: number\) => \{[\s\S]*?const point = points\[index\]/);
 assert.doesNotMatch(chart,/const label = .*activeLabel|onClick=\{selectFromChart\}/);
});

test('overview active bar changes only fill and registered future values remain distinct from elapsed metrics',()=>{
 const s=read('components/overview/OverviewExpenseChart.tsx');
 assert.match(s,/activeBar=\{false\}/);
 assert.match(s,/<Cell key=.*fill=\{activeIndex===index\?'var\(--terra-expense-chart-active\)':'var\(--terra-expense-chart\)'\} stroke="none"/);
 assert.doesNotMatch(s,/<Tooltip\b/);
 assert.match(s,/points\.filter\(point=>!point\.isFuture\)/);
 assert.match(s,/tablePoints\.map/);
 assert.doesNotMatch(s,/data-testid="overview-chart-values"[^>]*(overflow-y-auto|overscroll-y-contain|max-h-)/);
 assert.match(s,/activePoint\.isFuture&&!activePoint\.futureAmount\?"Будущий период":amount\(activePoint\.amount\)/);
 assert.match(s,/sumMoney\(\[point\.amount,-\(point\.futureAmount\|\|0\)\]\)/);
 assert.match(s,/На будущие даты: \{amount\(activePoint\.futureAmount!\)\}/);
 assert.match(s,/elapsedCount>0\?amount\(average\):'—'/);
 assert.match(s,/elapsedCount>0\?amount\(maximum\):'—'/);
 assert.match(s,/sumMoney\(allPoints\.map\(point => point\.amount\)\)/);
 assert.match(s,/overviewVisibleChartPoints\(allPoints,scale\)/);
 const overview=read('components/TerraOverview.tsx');
 for(const field of ['isFuture: d > currentDay','isFuture: !w.isPassedOrToday','isFuture: !isPassedOrCurrent'])assert.ok(overview.includes(field),field);
});

test('reachable editor surfaces share a scoped geometry and retain existing focus hooks',()=>{
 for(const name of ['DayDetailModal','ReserveDetailsModal','overview/OverviewCategoriesModal','AddTransactionModal','EventModal','DesktopCategoryPickerModal','MobileCategoryPickerModal','DrillDownModal']){
  const s=read('components/'+name+'.tsx');assert.match(s,/terra-editor-shell/,name);assert.match(s,/useModalSurface\(/,name);
 }
 assert.match(read('components/ConfirmationModal.tsx'),/terra-confirm-shell/);
 const css=read('public/terra-ui.css');assert.match(css,/\.terra-editor-shell[^\n]*:focus-visible[^\n]*outline-offset:-2px/);assert.match(css,/@media\(max-height:480px\)\{\s*\.terra-editor-shell\{max-height:100%;\}/);
});

test('empty month and week scope share presentation logic on mobile and desktop',()=>{
 const overview=read('components/TerraOverview.tsx');
 assert.equal((overview.match(/onClick=\{openEmptyMonthOperation\}/g)||[]).length,2);
 assert.match(overview,/if\(date&&onOpenAddModalForDate\)onOpenAddModalForDate\(date\)/);
 assert.match(overview,/overviewUpcomingWeek\(realToday\)/);
 assert.match(overview,/upcomingAgenda\(events,weekStart,Math.round\(\(Date.parse\(weekEnd\)-Date.parse\(weekStart\)\)\/86400000\)\+1\)/);
 assert.equal((overview.match(/data-testid="overview-events-period"/g)||[]).length,2);
 assert.match(overview,/role="status" aria-atomic="true" data-testid="overview-daily-live-status"/);
 assert.match(overview,/overviewDailyStatusText\(Boolean\(settings\.privacyMode\)/);
});
test('navigation preserves accessible names and exposes nonzero counts with resolvable descriptions',()=>{
 const app=read('App.tsx'),header=read('components/TerraMobileHeader.tsx'),actions=read('components/TerraIconButton.tsx');
 const island=read('components/WarmIslandNavigation.tsx');
 assert.match(island,/aria-describedby=\{hub==='home'&&shoppingCount>0\?'warm-shopping-count':undefined\}/);
 assert.match(island,/id="warm-shopping-count"/);
 assert.match(read('components/SolisHeader.tsx'),/<TerraNotificationButton[^\n]+descriptionId="solis-unread-count"/);
 assert.match(app,/pendingReviewCount=\{pendingReviewCount\}/);
 assert.match(header,/<TerraNotificationButton onClick=\{onOpenNotifications\}/);
 assert.match(actions,/const generatedId=React\.useId\(\)/);
 assert.match(actions,/const unreadDescriptionId=descriptionId\?\?generatedId/);
 assert.match(actions,/aria-describedby=\{notificationCount>0\?unreadDescriptionId:undefined\}/);
 assert.match(actions,/notificationCount=unread\+\(pendingReviewCount>0\?1:0\)/);
 assert.match(actions,/usePendingReviewCount\(\)/);
 assert.match(actions,/id=\{unreadDescriptionId\}/);
});


test('the financial summary owns the desktop month picker and the header owns attention',()=>{
 const s=read('components/TerraOverview.tsx'),header=read('components/overview/OverviewHeaderBar.tsx'),css=read('public/terra-ui.css');
 const desktop=s.slice(s.indexOf('<OverviewHeaderBar'),s.indexOf('{/* 2. Основная рабочая область'));
 const summary=desktop.slice(desktop.indexOf('data-testid="overview-metrics-desktop"'));
 assert.match(desktop,/attention=\{attentionCard\}/);
 assert.doesNotMatch(desktop.slice(0,desktop.indexOf('data-testid="overview-metrics-desktop"')),/currentMonthName=\{currentMonthName\}/);
 assert.match(summary,/<OverviewDesktopMonthPicker\b/);
 assert.equal((s.match(/data-overview-financial-summary(?=[\s>])/g)||[]).length,2);
 assert.match(s,/<dl className="terra-daily-pair" data-wide-money=\{wideDailyMoney\}>/);
 assert.match(header,/\{attention\}/);
 assert.match(css,/\[data-overview-financial-summary\] \.terra-daily-pair:not\(\[data-wide-money="true"\]\)\{\s*grid-template-columns:repeat\(auto-fit/);
});

test('two distinct financial zones keep the current funds and monthly controls separate',()=>{
 const s=read('components/TerraOverview.tsx'),css=read('public/terra-ui.css');
 const desktop=s.slice(s.indexOf('data-testid="overview-metrics-desktop"'),s.indexOf('{/* 2. Основная рабочая область'));
 const balance=desktop.indexOf('data-overview-summary-zone="balance"'),period=desktop.indexOf('data-overview-summary-zone="period"');
 assert.ok(balance>=0&&period>balance);
 assert.equal((desktop.match(/data-overview-summary-zone=/g)||[]).length,2);
 assert.ok(desktop.indexOf('data-testid="overview-daily-desktop"')>period);
 assert.ok(desktop.indexOf('<OverviewDesktopMonthPicker')>period);
 assert.match(s,/testState:settings.savingsAccountOpening!=null\?'overview-savings-account':'overview-savings-setup'/);
 assert.match(s,/onClick:\(\)=>settings.savingsAccountOpening==null\?onOpenSettings\(\)/);
 assert.match(read('components/overview/SolisPresentation.tsx'),/data-testid=\{testState\}/);
 assert.match(s,/solisSavingsLabel\(savingsProjection,Boolean\(settings\.privacyMode\),formatBudgetMoney\)/);
 assert.doesNotMatch(css.slice(css.indexOf('/* qa-scope:overview-summary:begin */')),/grid-template-columns:minmax\(0,100px\)|padding-bottom:8px/);
});

test('chart view has explicit week navigation, retains recorded future values and original bar index mapping',()=>{
 const source=read('components/TerraOverview.tsx'),chart=read('components/overview/OverviewExpenseChart.tsx');
 assert.match(source,/const weekWindow=overviewWeekWindow\(/);
 assert.match(source,/const monday = weekWindow.start;/);
 assert.equal((source.match(/weekWindow=\{weekWindow\} onWeekSelect=\{selectChartWeek\}/g)||[]).length,2);
 assert.match(chart,/overviewVisibleChartPoints\(allPoints,scale\)/);
 assert.match(chart,/const point = points\[index\]/);
 assert.match(chart,/BarChart data=\{points\}/);
 assert.match(chart,/sumMoney\(allPoints.map/);
 assert.match(chart,/aria-label="Предыдущая неделя" disabled=\{!weekWindow.previous\}/);
 assert.match(chart,/aria-label="Следующая неделя" disabled=\{!weekWindow.next\}/);
 assert.match(source,/detail=\{overviewHistoryDetail\(title,catLabel,/);assert.match(source,/future=\{isFutureBudgetTransaction\(tx.date,budgetToday\)\}/);assert.match(read('components/TerraTransactionRow.tsx'),/future&&<span[^>]*data-budget-future-label[^>]*>Будущая запись/);
});

test('approved financial rail places scope and month in the period band and keeps reserve period explicit',()=>{
 const source=read('components/TerraOverview.tsx'),header=read('components/overview/OverviewHeaderBar.tsx');
 for(const [suffix,anchor] of [['mobile','overview-balance-mobile'],['desktop','overview-metrics-desktop']]){
  const block=source.split('data-testid="'+anchor+'"')[1].split(suffix==='mobile'?'DESKTOP VIEW':'{hiddenSections}')[0];
  const balance=block.indexOf('data-overview-summary-zone="balance"'),period=block.indexOf('data-overview-summary-zone="period"');
  assert.ok(balance>=0&&period>=0);
  const scope=block.indexOf('data-testid="overview-scope-'+suffix+'"');
  const reserve=block.indexOf('terra-overview-reserve-period');
  const daily=block.indexOf('data-testid="overview-daily-'+suffix+'"');
  assert.ok(scope>period&&daily>balance);
  if(suffix==='mobile'){
   assert.ok(period<scope&&scope<balance,'Warm context precedes the amount in reading and focus order');
   assert.match(block,/\{mobileAccountDetails\}/);
   assert.match(source,/\{mobileAccountDetails\}[\s\S]*?<\/section>[\s\S]*?mobileChartLeads&&<div className="solis-surface solis-mobile-trend">\{forecastSummary\('mobile'\)\}/);
   assert.match(source.split('const mobileAccountDetails =')[1].split('return (')[0],/terra-overview-reserve-period"> · \{currentMonthName\}/);
  }else{
   assert.ok(reserve>balance&&daily>period&&period>reserve,'Desktop financial controls retain explicit selected-period semantics');
   assert.match(block,/terra-overview-reserve-period"> · \{currentMonthName\}/);
  }
 }
 assert.doesNotMatch(header,/data-testid="overview-scope-desktop"/);
});
