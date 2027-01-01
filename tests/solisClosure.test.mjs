import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {solisShoppingEstimate} from '../utils/solisHomePresentation.ts';
import {buildMonthlyBudgetReport} from '../utils/budgetMonthlyReport.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Overview uses a real independent month report with known scope, actual flow and current-only account projection',()=>{
 const source=read('components/TerraOverview.tsx'),dialog=read('components/overview/SolisMonthlyReport.tsx'),header=read('components/overview/OverviewHeaderBar.tsx');
 assert.match(source,/actualTransactionsThrough\(filteredTransactions,budgetToday\)/);
 assert.match(source,/actualTransactionsThrough\(currentMonthTransactions,budgetToday\)/);
 assert.match(source,/buildMonthlyBudgetReport\(actualFilteredTransactions,categories,settings.categoryBudgets\?\?\{\},activeMonth\)/);
 assert.match(source,/actualMonthTransactions.filter\(t=>t.type==='expense'&&isSavingsAccountTransfer\(t\)\)/);
 assert.match(source,/reportBalanceKnown=isCurrentCalendarMonth/);
 assert.match(source,/familyId\?familyPersonalOpeningKnown:personalOpeningKnown/);
 assert.match(source,/budgetMode==='family'&&personalOpeningKnown/);
 assert.match(source,/value:reportBalanceKnown\?sharedLedger:null/);assert.match(source,/value:reportBalanceKnown&&!reserveRestricted&&catalogReady&&!reserveUnreliable\?reservedAmount:null/);assert.match(source,/value:reportBalanceKnown&&!reserveRestricted&&catalogReady&&!reserveUnreliable\?availableBalance:null/);
 assert.match(source,/reportVisible=solisActive&&financialDataStatus==='ready'&&settingsReady&&monthReport\?\.scope===reportScopeKey/);
 assert.match(source,/onOpenBudget=\{\(\)=>\{setMonthReport\(null\);onNavigateTab\('budget-dashboard'\);\}\}/);
 assert.match(header,/Отчёт месяца/);assert.match(dialog,/Месячный финансовый отчёт/);
 assert.match(dialog,/privacy\?'•••':row.value===null\?'Не рассчитано'/);
 assert.match(dialog,/role=\{open\?'dialog':undefined\}/);assert.match(dialog,/\{open&&<>/);assert.match(dialog,/useSolisModalMotion\(open,onExited,surface.ref\)/);
 const report=buildMonthlyBudgetReport([
  {id:'a',date:'2026-12-01',type:'income',category:'salary',amount:485000},
  {id:'b',date:'2026-12-02',type:'expense',category:'food',amount:144789},
  {id:'c',date:'2026-12-03',type:'expense',category:'savings',amount:25000,savingsAccountScope:'shared'},
  {id:'d',date:'2026-11-03',type:'expense',category:'food',amount:5}
 ],[{id:'food',label:'Продукты'}],{},new Date(2026,11,1));
 assert.equal(report.income,485000);assert.equal(report.expense,144789);assert.equal(report.net,340211);
});

test('Overview shortcuts use dedicated actual routes with strict current actor history intent and honest shared shopping estimate',()=>{
 const overview=read('components/TerraOverview.tsx'),app=read('App.tsx'),budget=read('components/TerraBudget.tsx');
 assert.match(overview,/onNavigateSolis\(\{hub:'finance',section:'payments',tab:'budget'\}\)/);
 assert.match(overview,/onNavigateSolis\(\{hub:'finance',section:'savings',tab:'budget'\}\)/);
 assert.match(overview,/solisShoppingEstimate\(presentedShoppingItems\)/);
 assert.match(overview,/!shoppingReady\?'Список пока не подтверждён'/);
 assert.match(overview,/shoppingEstimate.unknown\?'Нет цен':'Оценка: 0/);
 assert.match(overview,/onClick=\{onOpenSolisHistory\?\?\(\(\)=>onDrillDown\('all'\)\)\}/);
 assert.match(app,/personalFilter&&!own\)\{toast.error/);
 assert.match(app,/overviewLedgerIntent\?\.scope===warmScope/);
 assert.match(budget,/familyWorkspace.ownMemberId===requestedLedgerMember/);
 assert.match(budget,/if\(selectedMember==='solis-unavailable'\)return \[\]/);
 assert.match(budget,/Выбранный личный профиль недоступен/);
 assert.match(budget,/setHistoryScope\('month'\);setHistoryType\('all'\);setHistorySearch\(''\);setHistoryCategory\(null\)/);
 const estimate=solisShoppingEstimate([{amount:'2',unit:'шт',estimatedPrice:238,completed:false},{amount:'3',unit:'шт',estimatedPrice:690,completed:false},{amount:'1',unit:'шт',estimatedPrice:890,completed:false},{amount:'1',unit:'шт',estimatedPrice:124,completed:true},{amount:'1',unit:'шт',estimatedPrice:0,completed:false},{amount:'1',unit:'шт',completed:false}]);
 assert.deepEqual(estimate,{known:4,unknown:1,totalCents:343600});
});

test('Explicit limits workspace reuses the actual existing editor, independent saved dashboard widgets and private draft hidden',()=>{
 const app=read('App.tsx'),budget=read('components/TerraBudget.tsx'),panel=read('components/BudgetPlanningPanel.tsx'),overview=read('components/TerraOverview.tsx');
 assert.match(app,/onOpenLimits=\{\(\)=>goSolis\(\{hub:'operations',section:'limits',tab:'budget'\}\)\}/);
 assert.match(overview,/onNavigateSolis\(\{hub:'operations',section:'limits',tab:'budget'\}\)/);
 assert.match(budget,/if\(solisLimits\)return <div data-solis-operations-view="limits"/);
 assert.match(budget,/<BudgetPlanningPanel limitsOnly settings=\{settings\} categories=\{categories\} transactions=\{transactions\} monthTransactions=\{actualFamilyMonthTransactions\}/);
 assert.match(budget,/budgetWidgetOrder\(settings.widgets,'mobile'\).filter\(budgetBlocksVisible\)/);
 assert.match(panel,/await updateCategoryLimit\(categoryId,draft.expected,limit\)/);
 assert.match(panel,/privateLimits=Boolean\(settings.privacyMode\|\|!settingsReady\)/);
 assert.match(panel,/\{editing&&!privateLimits&&/);
 assert.match(panel,/if\(mutationPending.current\|\|privateLimits\|\|!catalogReady\)return/);
 assert.match(panel,/if\(mutationPending.current\|\|!categoryId\|\|privateLimits\|\|!catalogReady\)return/);
 assert.match(panel,/if\(privateLimits\)\{draftLimit.current=null;focusRequest.current=null;setEditing\(false\);setCategoryId\(''\);setAmount\(''\)/);
 assert.match(panel,/\{!limitsOnly&&<div[^>]*aria-label="Месячный отчёт бюджета"/);
});

test('Direct SVG donut and accessible legend share a real selection without creating a financial mutation',()=>{
 const source=read('components/SolisFinanceWorkspace.tsx'),donut=source.slice(source.indexOf('function CategoryDonut'),source.indexOf('type AnalyticsProps'));
 assert.match(donut,/role="group" aria-label="Расходы по категориям"/);
 assert.match(donut,/data-solis-donut-segment=\{g.id\} role="button" tabIndex=\{0\} aria-pressed=\{active===g.id\}/);
 assert.match(donut,/onClick=\{\(\)=>onSelect\(active===g.id\?null:g.id\)\}/);
 assert.match(donut,/event.key==='Enter'\|\|event.key===' '/);
 assert.match(donut,/data-solis-donut-choice=\{g.id\}/);
 assert.doesNotMatch(donut,/updateSettings|updateItem|addItem/);
});

test('Shared non-Family committed entry consumes parent, subsection and stagger independently',()=>{
 const app=read('App.tsx'),hook=read('hooks/useSolisFamilyEntry.ts'),shell=read('components/solisShell.css'),overview=read('components/overview/solis.css');
 assert.match(app,/parentMotion:formerFamilyEntry.scope!==tabScope\|\|formerFamilyEntry.hub!==solisRoute.hub\}/);
 assert.match(app,/useSolisRouteEntry\(familyEntryKey,activeTab!=='chat'&&!pendingHub/);
 assert.match(hook,/routeAnimation:Record<RouteMotionKind,string>=\{parent:'solis-view-in',section:'solis-sub-in',stagger:'solis-card-in'\}/);
 assert.match(hook,/else if\(!active\|\|reduced\|\|motionBlocked\(\)\)stop\(\)/);
 assert.match(hook,/getAnimations\(\{subtree:true\}\)/);
 assert.match(shell,/\[data-tab-panel\]\[data-solis-parent-enter=true\].flex/);
 assert.match(overview,/\[data-tab-panel=overview\]\[data-solis-stagger-enter=true\]/);
 for(const css of ['solisOperations.css','solisFinance.css','solisHome.css'])assert.match(read('components/'+css),/\[data-tab-panel\]\[data-solis-section-enter=true\].flex.*animation:solis-sub-in .38s/);
});

test('Local Budget widget native checkbox retains modal keyboard focus through real persisted visibility change',()=>{
 const source=read('components/BudgetWidgetSettings.tsx'),settings=read('components/SettingsModal.tsx');
 assert.match(source,/root.focus\(\{preventScroll:true\}\);checkboxFocus.current=\{scope:focusScope,root,checkbox\}/);
 assert.match(source,/holdCheckboxFocus\(e.currentTarget\);void onSave\(setBudgetWidgetVisible\(widgets,id,e.target.checked\)\)/);
 assert.match(source,/hold.scope!==focusScope/);assert.match(source,/document.activeElement!==hold.root&&document.activeElement!==document.body/);
 assert.match(source,/checkbox.isConnected&&hold.root.contains\(checkbox\)&&!checkbox.disabled/);
 assert.match(settings,/await saveSettingsPatch\(\{widgets\}\)/);
});


test('Standalone limit save holds only an actual focused keyboard action and returns to the current editor or logical row',()=>{
 const panel=read('components/BudgetPlanningPanel.tsx');
 assert.match(panel,/!limitsOnly\|\|!root\|\|event.detail!==0\|\|document.activeElement!==event.currentTarget/);
 assert.match(panel,/holdLimitFocus\(event\);\s+mutationPending.current=true;\s+setSaving\(true\)/);
 assert.match(panel,/hold.scope!==limitFocusScope\|\|hold.root!==limitsRoot.current/);
 assert.match(panel,/document.activeElement!==hold.root\)\{limitFocus.current=null;return;\}/);
 assert.match(panel,/button.dataset.limitCategory===hold.categoryId/);
 assert.match(panel,/if\(event.target===event.currentTarget\)limitFocus.current=null/);
 assert.match(panel,/const target=editing\?amountInput.current:liveLimitControl\(row,hold.root\)\?row:newLimitButton.current/);
 assert.match(panel,/ref=\{limitsOnly\?limitsRoot:undefined\} tabIndex=\{limitsOnly\?-1:undefined\}/);
 assert.match(panel,/await updateCategoryLimit\(categoryId,draft.expected,limit\)/);
});


test('Completed SOLIS parent and Analytics reveal never fall through or re-arm on live preference changes',()=>{
 const shell=read('components/solisShell.css'),finance=read('components/SolisFinanceWorkspace.tsx');
 assert.match(shell,/\[data-solis-shell\] \[data-tab-panel\]:not\(\[data-tab-panel=chat\]\)\.flex:not\(\[data-solis-parent-enter=true\]\)\{animation:none;\}/);
 assert.match(shell,/\[data-tab-panel\]\[data-solis-parent-enter=true\]\.flex/);
 assert.match(finance,/const chartCanEnter=scopeKnown&&chartReady&&!reduced&&!privacy&&!document.hidden/);
 assert.match(finance,/current.key!==monthKey\?\{key:monthKey,enter:chartCanEnter\}:!chartCanEnter&&current.enter\?\{\.\.\.current,enter:false\}:current/);
 assert.match(finance,/current.key===monthKey&&current.enter\?\{\.\.\.current,enter:false\}:current/);
 assert.match(finance,/event.target===node&&event.animationName==='solis-chart-reveal'\)onRevealDone\(\)/);
 assert.match(finance,/node.addEventListener\('animationend',finish\);node.addEventListener\('animationcancel',finish\)/);
 assert.match(finance,/chartPeriod.key===monthKey&&chartPeriod.enter&&chartCanEnter/);
 assert.match(finance,/<AnalyticsSpline key=\{monthKey\} buckets=\{buckets\} animate=\{allowChartMotion\} onRevealDone=\{consumeChartReveal\}/);
});


test('Intermediate SOLIS financial header wraps context without removing real controls',()=>{
 const css=read('components/solisShell.css'),header=read('components/SolisHeader.tsx');
 assert.match(css,/@media\(min-width:768px\) and \(max-width:919px\)\{\s*\.solis-header-inner:has\(\.solis-header-context\)\{flex-wrap:wrap;gap:4px 12px;\}\s*\.solis-header-context\{order:3;flex:1 0 100%;justify-content:center;\}/);
 assert.match(header,/aria-label="AI Ассистент"/);assert.match(header,/OverviewDesktopMonthPicker/);
 assert.match(css,/min-width:44px!important;width:44px;min-height:44px!important/);
});

test('Bank statement review contrast is confined to its actual status and search field',()=>{
 const css=read('components/solisOperations.css'),modal=read('components/ImportModal.tsx');
 assert.match(css,/html:not\(\.dark\) \[data-solis-portal\] \[data-testid=import-unrecognized-status\]\{color:#a5521a!important;\}/);
 assert.match(css,/\[data-solis-portal\] \[data-testid=import-header\] \[data-terra-search-field\] \.terra-search-input\{border-color:color-mix\(in srgb,var\(--terra-muted\) 75%,var\(--terra-surface\)\);\}/);
 assert.match(modal,/data-testid="import-unrecognized-status"/);assert.match(modal,/label="Поиск по выписке"/);
});


test('SOLIS feedback clears the actual responsive chrome without changing toast lifetimes or actions',()=>{
 const toaster=read('components/TerraToaster.tsx'),css=read('public/terra-ui.css');
 assert.match(toaster,/document.querySelector<HTMLElement>\('\[data-solis-shell\]'\)/);
 assert.match(toaster,/:scope > \[data-solis-header\], :scope > \.solis-section-strip/);
 assert.match(toaster,/node.getBoundingClientRect\(\).bottom/);
 assert.match(toaster,/shell.style.setProperty\('--solis-toast-top',`\$\{Math.ceil\(bottom\)\+8\}px`\)/);
 assert.match(toaster,/const resize=new ResizeObserver\(sync\)/);
 assert.match(toaster,/children.observe\(shell,\{childList:true\}\)/);
 assert.match(toaster,/children.disconnect\(\);resize.disconnect\(\);shell.style.removeProperty\('--solis-toast-top'\)/);
 assert.match(css,/\[data-terra-shell\]\[data-solis-shell\] \[data-sonner-toaster\]\[data-y-position="top"\]/);
 assert.match(css,/top:max\(88px,var\(--solis-toast-top,0px\)\)/);
 assert.match(toaster,/<Toaster position="top-center" richColors theme=\{theme\}\/>/);
 assert.match(toaster,/for\(const id of passiveSuccessIds\(toast.getToasts\(\)\)\)toast.dismiss\(id\)/);
});
