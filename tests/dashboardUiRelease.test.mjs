import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('dashboard charts share card and readout tokens, stable plot geometry and no replayed bar animations',()=>{
 const overview=read('components/TerraOverview.tsx'),chart=read('components/overview/OverviewExpenseChart.tsx');
 const tokens=read('components/filterUiTokens.ts'),css=read('public/terra-ui.css');
 assert.match(tokens,/DASHBOARD_CARD = SURFACE_CARD/);
 assert.match(overview,/data-testid="overview-chart-mobile" className=\{.*DASHBOARD_CARD/);
 assert.match(overview,/data-testid="overview-chart-desktop" className=\{.*DASHBOARD_CARD/);
 assert.equal((overview.match(/<OverviewExpenseChart\b/g)||[]).length,2);
 assert.match(tokens,/CHART_READOUT = '[^']*min-h-\[44px\][^']*text-\[var\(--terra-muted\)\]/);
 const analytics=read('components/drilldown/DrillDownAnalyticsChart.tsx');
 for(const [source,id] of [[chart,'overview-chart-readout'],[analytics,'analytics-chart-readout']]){
  assert.match(source,new RegExp('data-testid="'+id+'"[^\\n]*className=\\{CHART_READOUT'));
  assert.doesNotMatch(source,/<Tooltip\b|activeBar=\{\{/);
  assert.match(source,/activeBar=\{false\}/);
 }
 assert.match(chart,/<Bar dataKey="amount"[^>]*isAnimationActive=\{false\}/);
 assert.match(chart,/terra-overview-chart-plot/);
 assert.match(css,/\.terra-overview-chart-plot\s*\{height:184px;\}/);
 assert.match(css,/@media\(min-width:768px\)\{\.terra-overview-chart-plot\{height:208px;\}\}/);
 assert.match(css,/@media\(min-width:1024px\)\{\.terra-overview-chart-plot\{height:224px;\}\}/);
});
test('motion respects OS preferences without changing scroll or data',()=>{
 assert.match(read('index.tsx'),/<WarmFeedbackProvider><App/);
 assert.match(read('hooks/useWarmFeedback.tsx'),/MotionConfig reducedMotion=\{reduced\?/);
 assert.match(read('hooks/useWarmFeedback.tsx'),/prefers-reduced-motion: reduce/);
 assert.match(read('index.html'),/href="\/terra-ui.css"/);
 const css=read('public/terra-ui.css');
 assert.match(css,/@media \(prefers-reduced-motion: reduce\)/);
 assert.match(css,/transition: none !important; animation: none !important/);
 assert.match(css,/\.terra-press:active \{ transform: none; \}/);
 const motion=css.split('/* Terra semantic color roles')[0];
 assert.doesNotMatch(motion,/overflow|touch-action|position:\s*fixed/);
 for(const block of css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/g))assert.doesNotMatch(block[1],/overflow|touch-action|position:\s*fixed/);
});
test('toolbar and navigation use stable touch targets and shared colors',()=>{
 const tokens=read('components/filterUiTokens.ts');
 assert.match(tokens,/TOOLBAR_ACTION = .*h-11 min-w-\[44px\]/);
 assert.match(read('components/TerraMobileHeader.tsx'),/TOOLBAR_ACTION_QUIET/);
 assert.match(tokens,/TOOLBAR_ACTION_QUIET = 'terra-action-quiet text-\[var\(--terra-muted\)\]'/);
 assert.match(read('public/terra-ui.css'),/\.terra-action-quiet:not\(:disabled\):not\(\[aria-disabled="true"\]\):hover\{background-color:var\(--terra-soft\);color:var\(--terra-ink\);\}/);
 assert.match(read('components/WarmIslandNavigation.tsx'),/aria-label="Добавить операцию"/);
 const app=read('App.tsx');
 assert.match(read('components/warmIsland.css'),/height:44px;min-width:44px/);
 assert.doesNotMatch(app,/group-hover:scale-105/);
});

test('semantic palette and compact settings apply without removing keyboard focus',()=>{
 const css=read('public/terra-ui.css');
 assert.match(css,/--terra-canvas:#F6F1E8/);
 assert.match(css,/html\.dark \{/);
 assert.match(css,/\[data-terra-chart-visual="true"\] \.recharts-surface \*\s*\{[\s\S]*?outline:none !important/);
 assert.match(css,/\[data-terra-chart-visual="true"\] \.recharts-wrapper,/);
 for(const path of ['components/overview/OverviewExpenseChart.tsx','components/drilldown/DrillDownAnalyticsChart.tsx']){
  const chart=read(path);
  assert.match(chart,/data-terra-chart-visual=\{/);
  assert.match(chart,/aria-hidden=\{[^}]*\?true:undefined\}/);
  assert.match(chart,/accessibilityLayer=\{false\}/);
  if(path.includes('OverviewExpenseChart')){assert.match(chart,/Представление динамики расходов/);assert.match(chart,/Таблица/);assert.match(chart,/const showTable=!privacyMode&&hasExpenses&&view==='table'/);}else assert.match(chart,/Значения графика/);
 }
 assert.match(read('components/overview/OverviewExpenseChart.tsx'),/data-testid="overview-chart-values"[\s\S]*?<button[^>]*type="button"/);
 assert.match(read('components/warmSettings.css'),/width:min\(860px,100%\);height:min\(640px,86dvh\)/);
 assert.match(read('components/SettingsModal.tsx'),/data-terra-settings="true"/);
 for(const path of ['TerraBudget','ShoppingListMobile','ShoppingListDesktop','FamilyPlansMobile','FamilyPlansDesktop','FamilyChat','ServicesHub','Wallet','DebtSnowball'])assert.match(read('components/'+path+'.tsx'),/var\(--terra-/);
});

test('settings keeps advanced controls accessible without making them the default view',()=>{
 const settings=read('components/SettingsModal.tsx');
 assert.match(settings,/<SettingsDisclosure title="Разграничение финансового доступа"/);
 assert.match(read('components/SettingsEditors.tsx'),/\{open&&<SettingsEditorDialog/);
 assert.match(settings,/terra-appearance-grid/);
 assert.match(settings,/visibleMenuTabs\(settings.enabledTabs\)/);
 assert.match(settings,/menuPreferencePatch\(settings.enabledTabs,settings.startTab,id,e.target.checked\)/);
 assert.match(read('public/terra-ui.css'),/\.terra-appearance-grid/);
});
test('primary editors use the shared surface palette',()=>{
 for(const name of ['GoalModal','EventModal','AddTransactionModal','MandatoryExpenseModal','ConfirmationModal','ImportModal','LoyaltyCardMobileModal','NotificationsModal','DrillDownModal'])assert.match(read('components/'+name+'.tsx'),/var\(--terra-(surface|soft)\)/,name);
});


test('desktop metric cards use shared surfaces and readable wrapping labels',()=>{
 const overview=read('components/TerraOverview.tsx');
 const section=overview.split('data-testid="overview-metrics-desktop"')[1]?.split('{hiddenSections}')[0];
 assert.ok(section);
 assert.match(overview,/data-testid="overview-metrics-desktop" className=\{DASHBOARD_CARD\+/);
 assert.match(section,/terra-overview-summary-main/);
 assert.match(section,/terra-overview-summary-today/);
 assert.match(section,/data-overview-summary-zone="balance"/);
 assert.match(section,/data-overview-summary-zone="period"/);
 assert.equal((section.match(/data-overview-summary-zone=/g)||[]).length,2);
 assert.ok(section.indexOf('data-testid="overview-daily-desktop"')>section.indexOf('data-overview-summary-zone="period"'));
 assert.match(section,/\{monthMoneyGroup\}/);
 const mobileSummary=overview.split('data-testid="overview-balance-mobile"')[1]?.split('</section>')[0];
 assert.ok(mobileSummary);
 assert.match(mobileSummary,/data-overview-summary-zone="balance"/);
 const mobileTotals=overview.split('className="solis-surface solis-mobile-period-pilot')[1]?.split("</section>")[0];
 assert.ok(mobileTotals);
 assert.match(mobileTotals,/\{monthMoneyGroup\}/);
 const group=overview.split('const monthMoneyGroup=')[1]?.split(';')[0];
 assert.ok(group);
 assert.match(group,/\{monthMoneyPair\}/);
 assert.match(group,/\{monthResultRow\}/);
 const pair=overview.split('const monthMoneyPair =')[1]?.split('</dl>')[0];
 assert.ok(pair);
 for(const name of ['displayMonthIncome','displayMonthSpent'])assert.match(pair,new RegExp('formatAmount\\('+name+'\\)'));
 const result=overview.split('const monthResultRow=')[1]?.split('</p>')[0];
 assert.ok(result);
 assert.match(result,/formatAmount\(monthResult\)/);
 assert.match(section,/data-testid="overview-daily-reserve-desktop"/);
 assert.match(section,/\{monthlySummary\}/);
 assert.match(section,/aria-label=\{reserveLinkLabel\}/);
 assert.match(overview,/reserveLinkLabel=reserveLinkAvailable\?\(personalOnly\?'Открыть подробности резерва':'Открыть подробности семейного резерва'\)/);
 assert.doesNotMatch(section,/whitespace-nowrap|uppercase tracking-wider|shadow-sm/);
 assert.match(section,/focus-visible:ring-2/);
 assert.match(section,/ledgerDetail\(formatAmount\(sharedLedger\)\)/);
 assert.match(section,/\{reserveLinkValue\}/);
 assert.match(overview,/reserveLinkValue=[^;]*formatAmount\(reservedAmount\)/);
 assert.match(section,/\{dailySummary\}/);
 const summary=overview.split('const dailySummary = (')[1]?.split('return (')[0];
 assert.ok(summary);
 for(const name of ['dailyLimit','spentToday'])assert.match(summary,new RegExp('formatAmount\\('+name+'\\)'));
 assert.equal((summary.match(/role="progressbar"/g)||[]).length,1);
 assert.match(summary,/!settings\.privacyMode&&guideKnown&&dailyLimit>0/);
});


test('overview transaction history uses compact rows and preserves edit actions',()=>{
 const overview=read('components/TerraOverview.tsx');
 for(const [marker,end] of [['overview-history-mobile','</section>'],['overview-history-desktop','{/* Reserve Details Modal */}']]){
  const section=overview.split('data-testid="'+marker+'"')[1]?.split(end)[0];
  assert.ok(section,marker);
  assert.match(section,/divide-y divide-\[var\(--terra-border\)\]/);
  assert.match(section,marker.endsWith('mobile')?/renderHistoryRows\(recentMobileTransactions\)/:/renderHistoryRows\(recentTransactions\)/);
  assert.doesNotMatch(section,/СЕГОДНЯ|whitespace-nowrap/);
 }
 const row=overview.split('const renderHistoryRows=')[1].split('const renderCategoryRows=')[0];
 const shared=read('components/TerraTransactionRow.tsx');
 assert.match(shared,/min-h-\[48px\]/);
 assert.match(row,/overviewHistoryGroups\(rows\)/);
 assert.match(read('public/terra-ui.css'),/\.terra-overview-history-group>button\+button\{border-top:/);
 assert.match(row,/<TerraTransactionRow\b/);
 assert.match(row,/onEdit=\{onEditTransaction\} variant="overview"/);
 assert.match(shared,/<button type="button" onClick=\{\(\)=>onEdit\(tx\)\}/);
 assert.match(shared,/formatBudgetMoney\(tx.amount\)/);
 assert.match(shared,/data-overview-history-meta/);
 assert.match(shared,/data-overview-history-amount/);
});


test('desktop overview widgets retain actions and avoid decorative card clutter',()=>{
 const overview=read('components/TerraOverview.tsx');
 const section=overview.split('const desktopWidgets:')[1]?.split('const renderWidgets=')[0];
 assert.ok(section);
 assert.match(overview,/const solisDefaultLowerOrder=\['recent_transactions','category_analysis','month_chart','shopping','week_events'\] as const/);
 assert.match(overview,/renderWidgets\(desktopWidgets,\['recent_transactions','category_analysis'\]/);
 assert.match(overview,/const solisReferenceOrder=!settings.widgets\?\.some\(w=>Number.isInteger\(w.overviewOrder\)\)/);
 assert.match(overview,/renderWidgets\(desktopWidgets,stackWidgets\)/);
 assert.match(overview,/\.filter\(id=>widgetVisible\(id\)&&\(!column\|\|column.includes\(id\)\)\)/);
 assert.match(overview,/data-testid="solis-lower-pair"/);
 assert.doesNotMatch(section,/КАТЕГОРИИ РАСХОДОВ|СПИСОК ПОКУПОК|СОБЫТИЯ НА ЭТОЙ НЕДЕЛЕ|Все покупки сделаны!|whitespace-nowrap/);
 for(const action of ['renderCategoryRows()','handleToggleShopping={handleToggleShopping}','handleAddShoppingInline','onEditEvent(ev)'])assert.ok(section.includes(action),action);
 assert.match(section,/<QuickShoppingWidget/);
 assert.match(read('components/QuickShoppingWidget.tsx'),/aria-label=\{desktop\?"Добавить в список покупок":"Добавить покупку"\}/);
 const row=overview.split('const renderCategoryRows=')[1].split('return (')[0];
 assert.match(row,/onDrillDown\(cat.id\|\|'all'\)/);
 assert.match(row,/formatAmount\(cat.amount\)/);
 assert.match(row,/<CategoryShareRail percent=\{cat.percent\} label=\{cat.label\}/);
 assert.match(read('components/CategoryShareRail.tsx'),/data-overview-category-percent/);
 assert.match(section,/aria-label="Управление категориями"/);
 assert.match(section,/min-h-\[44px\] min-w-\[44px\]/);
});


test('mobile quick shopping uses shared surfaces and stable touch controls',()=>{
 const widget=read('components/QuickShoppingWidget.tsx');
 assert.match(widget,/\$\{DASHBOARD_CARD\}/);
 assert.match(widget,/divide-y divide-\[var\(--terra-border\)\]/);
 assert.doesNotMatch(widget,/animate-pulse-slow|animate-press|after:inset-\[-10px\]/);
 assert.match(widget,/handleToggleShopping\(item as any\)/);
 assert.match(widget,/onSubmit=\{handleAddShoppingInline\}/);
 assert.match(widget,/w-11 h-11/);
});


test('budget metric cards simplify labels and hide derived money in privacy mode',()=>{
 const budget=read('components/TerraBudget.tsx');
 const mobile=budget.split('{/* KPI & Family Overview Card */}')[1]?.split('</section>')[0];
 const desktop=budget.split('{/* 2. TOP KPI CARDS:')[1]?.split('{/* 3. MAIN WORKSPACE:')[0];
 const shared=budget.split('const renderTodayMetrics=')[1]?.split('  return (')[0];
 assert.ok(mobile && desktop && shared);
 assert.match(mobile,/renderTodayMetrics\(true\)/);
 assert.match(mobile,/renderMonthTotals\(true\)/);
 assert.match(desktop,/renderTodayMetrics\(false\)/);
 assert.match(desktop,/renderMonthTotals\(false\)/);
 assert.doesNotMatch(mobile,/Рассчитан|shadow-xs/);
 assert.doesNotMatch(desktop,/Ориентир рассчитан|>факт<|truncate block|uppercase tracking-wider/);
 assert.ok(shared.includes("!guideKnown || settings.privacyMode ? ''"));
 assert.ok(shared.includes('!settings.privacyMode&&guideKnown&&safeDailyLimit>0'));
 for(const section of [mobile,desktop]){
  assert.ok(section.includes('formatBudgetMoney(safeDailyLimit)'));
  assert.ok(shared.includes('terra-progress'));
 }
});


test('budget calendar, operations and category cards retain stable actions and precise amounts',()=>{
 const budget=read('components/TerraBudget.tsx');
 const mobile=budget.split('data-testid="budget-calendar-mobile"')[1]?.split('{/* Selected Day Details')[0];
 const desktop=budget.split('data-testid="budget-calendar-desktop"')[1]?.split('{/* Selected Day Detail Box')[0];
 assert.ok(mobile && desktop);
 assert.match(budget,/const selectCalendarDay=[\s\S]*?setSelectedDay\(day\);[\s\S]*?setHistoryScope\('day'\)/);
 assert.match(budget,/calendarAnchor\.current=\{cell,scroller,top:cell\.getBoundingClientRect\(\)\.top\}/);
 assert.match(budget,/anchor\.scroller\.scrollTop\+=delta/);
 assert.equal((mobile.match(/<TerraPeriodStepButton\b/g)||[]).length,2);
 assert.match(read('components/TerraPeriodControls.tsx'),/<TerraIconButton\b/);
 assert.match(read('components/filterUiTokens.ts'),/ICON_ACTION = '[^']*h-11 w-11[^']*focus-visible:ring/);
 for(const calendar of [mobile,desktop]){
  assert.match(calendar,/selectCalendarDay\(dayNum,event\.currentTarget\)/);
  assert.match(calendar,/focus-visible:ring-2/);
  assert.doesNotMatch(calendar,/active:scale|transition-all/);
 }
 assert.match(desktop,/title=\{settings\.privacyMode \? \(futureBooked\?'Будущие записи не входят в факт':undefined\) :/);
 const detail=budget.split('{/* Selected Day Detail Box')[1]?.split('{/* RIGHT: Analytics Sidebar')[0];
 assert.doesNotMatch(detail,/bg-gradient-to-b|↗ карточка/);
 assert.match(detail,/onEdit=\{onEditTransaction\}/);
 assert.match(detail,/onClick=\{handleQuickAdd\}/);
 const sidebar=budget.split('{/* RIGHT: Analytics Sidebar')[1]?.split('{/* Modals */}')[0];
 assert.match(sidebar,/renderBudgetCategories\(\)/);
 const categoryRows=budget.split('const renderBudgetCategories=')[1]?.split('const getMandatoryIcon')[0];
 assert.ok(categoryRows);
 assert.match(categoryRows,/formatBudgetMoney\(cat.sum\)/);
 assert.doesNotMatch(categoryRows,/Math.round\(cat.sum\)/);
 assert.match(sidebar,/renderMandatoryPayments\('desktop'\)/);
 const payments=budget.split('const renderMandatoryPayments=')[1]?.split('const renderTodayMetrics=')[0];
 assert.match(payments,/onToggleMandatoryPaid\(exp.id\)/);
 assert.match(budget,/renderMandatoryPayments\('mobile'\)/);
 const history=budget.split('data-testid="budget-history-desktop"')[1]?.split('</section>')[0];
 assert.match(history,/historySearch=\{historySearch\}/);
 assert.match(history,/historyCategory=\{historyCategory\}/);
 assert.match(history,/renderBudgetHistoryRows\(\)/);
 const rows=budget.split('const renderBudgetHistoryRows=')[1]?.split('const renderMandatoryPayments=')[0];
 assert.match(rows,/<TerraTransactionRow\b/);
 assert.match(rows,/onEdit=\{onEditTransaction\} variant="budget"/);
 const shared=read('components/TerraTransactionRow.tsx');
 assert.match(shared,/data-history-row=\{budget\?tx.id:undefined\}/);
 assert.match(shared,/formatBudgetMoney\(tx.amount\)/);
 assert.match(mobile,/formatBudgetCalendarNetBadge\(stat.net, stat.count\)/);
 assert.match(budget,/const financialDays=buildBudgetDayMoney\(monthTransactions,currentMonth\)/);
 assert.match(desktop,/const \{income:dayIncome,expense:dayExpense,net:dayNet,count:dayCount\}=dayStatsMap\[dayNum\]/);
 assert.match(desktop,/formatBudgetCalendarNetBadge\(dayNet,dayCount\)/);
 assert.doesNotMatch(desktop,/formatBudgetCalendarMagnitude\(paidMandatory.amount\)/);
});

 test('monthly metrics use aligned rows and negative results have a distinct semantic color',()=>{
 const s=read('components/TerraBudget.tsx');assert.match(s,/terra-month-totals/);assert.match(s,/monthBalance<0\?'text-\[var\(--terra-danger-text\)\]'/);assert.match(s,/id=\{\x27budget-payments-\x27\+layout\}/);assert.match(s,/renderMandatoryPayments\(\x27mobile\x27\)/);
 });

test('overview shopping guards duplicate submissions and toggles at the shared hook boundary',()=>{
 const h=read('hooks/useQuickShopping.ts'),w=read('components/QuickShoppingWidget.tsx');
 assert.match(h,/if \(!raw \|\| addingRef\.current\|\|!ready\) return;/);
 assert.match(h,/useWarmShoppingCompletion\(shoppingItems,familyId,uid,beginMutation\)/);
 assert.match(h,/await completion\.toggle\(item\)/);
 assert.match(read('hooks/useWarmShoppingCompletion.ts'),/if\(transitions\.current\.has\(item\.id\)\)return false/);
 assert.match(w,/disabled=\{!ready\|\|pendingShoppingIds\.includes\(item\.id\)\}/);
 assert.match(w,/disabled=\{isAddingShopping\|\|!ready\}/);
});
