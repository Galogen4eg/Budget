import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('overview uses content-width layout and matching dashboard card surfaces',()=>{
 const s=read('components/TerraOverview.tsx'),css=read('public/terra-ui.css');
 assert.match(s,/terra-overview-layout/);
 assert.match(s,/data-testid="overview-balance-mobile" className=\{\x60\$\{DASHBOARD_CARD\}/);
 assert.match(s,/data-testid="overview-chart-mobile" className=\{\x60\$\{DASHBOARD_CARD\}/);
 // The shared layout context replaces the old overview-only container.
 assert.match(s,/className="terra-layout-context[^"]*" data-terra-layout="mobile"/);
 assert.match(s,/data-terra-layout="desktop" className="terra-layout-context[^"]*terra-layout-page/);
 assert.match(s,/data-overview-lane="funds"/);
 assert.match(s,/data-overview-lane="analytics"/);
 assert.match(s,/data-overview-lane="stack"/);
 assert.match(s,/new ResizeObserver\(update\)/);
 assert.match(css,/\.terra-overview-lane\{\s*display:flex;flex-direction:column;align-items:stretch;gap:16px/);
 assert.match(css,/\.terra-layout-context\s*\{[^}]*container-type:\s*inline-size\s*;/);
 assert.match(css,/\.terra-layout-grid\s*\{[^}]*--terra-grid-columns:\s*4\s*;[^}]*grid-template-columns:\s*repeat\(var\(--terra-grid-columns\),minmax\(0,1fr\)\)[^}]*align-items:\s*start/);
 for (const [width, tracks] of [[520,8],[1040,12]]) {
  const breakpoint = new RegExp('@container\\s*\\(min-width:\\s*'+width+'px\\)\\s*\\{\\s*\\.terra-layout-grid\\[data-terra-grid="workspace"\\],\\s*\\.terra-layout-grid\\[data-terra-grid="summary"\\]\\s*\\{[^}]*--terra-grid-columns:\\s*'+tracks+'\\s*;');
  assert.match(css,breakpoint);
 }
 assert.doesNotMatch(s,/fontSize:\s*(9|10)\b/);
 assert.doesNotMatch(s,/Резерв .* бюджета скорректирован/);
});
test('mobile header uses shared icon action tokens with focus and 44px size',()=>{
 const t=read('components/filterUiTokens.ts'),h=read('components/TerraMobileHeader.tsx');
 assert.match(t,/ICON_ACTION = '[^']*h-11 w-11[^']*focus-visible:ring/);
 const actions=read('components/TerraIconButton.tsx');
 assert.match(actions,/className=\{\[ICON_ACTION,/);
 for(const component of ['TerraIconButton','TerraNotificationButton','TerraSettingsButton'])assert.ok(h.includes('<'+component),component);
 assert.ok((h.match(/<TerraIconButton\b/g)||[]).length>=2);
});

test('overview presents only actionable scope switches and preserves important balance explanations',()=>{
 const s=read('components/TerraOverview.tsx'),h=read('components/overview/OverviewHeaderBar.tsx');
 assert.match(s,/\{canSwitchScope&&<div[^>]*data-testid="overview-scope-mobile"/);
 assert.match(s,/\{canSwitchScope&&<div[^>]*data-testid="overview-scope-desktop"/);
 assert.doesNotMatch(h,/data-testid="overview-scope-desktop"/);
 assert.match(s,/const balanceExplanation/);assert.match(s,/personalOpeningKnown \? null/);assert.match(s,/Баланс и дневной ориентир остаются семейными/);
 assert.match(s,/data-testid="overview-balance-value-mobile"/);
});
test('overview list actions use readable semantic colors and short shopping previews',()=>{
 const s=read('components/TerraOverview.tsx'),q=read('components/QuickShoppingWidget.tsx'),c=read('components/overview/OverviewExpenseChart.tsx');
 for(const id of ['overview-history-all-mobile','overview-history-all-desktop'])assert.match(s,new RegExp('data-testid="'+id+'"[^>]*text-\\[var\\(--terra-primary-text\\)\\]'));
 assert.doesNotMatch(s,/style=\{\{ color: txMember.color \}\}/);
 assert.match(q,/displayShoppingItems.slice\(0, 4\)/);assert.match(c,/width=\{analyticsMoneyAxisWidth\(axis\.domainMax,mobile\)\}/);
});

test('Overview A keeps daily guidance with funds and places period analytics beside them',()=>{
 const s=read('components/TerraOverview.tsx'),css=read('public/terra-ui.css');
 assert.match(s,/data-overview-composition="b-plus-r2"/);
 for(const id of ['overview-daily-mobile','overview-daily-reserve-desktop']){
  const daily=s.indexOf('data-testid="'+id+'"');
  assert.ok(daily>=0,id);
  const identity=s.lastIndexOf('terra-overview-funds-identity',daily);
  const accounts=s.indexOf('terra-overview-funds-accounts',daily);
  assert.ok(identity>=0&&accounts>daily,id+' must precede accounts within the funds zone');
 }
 assert.match(s,/const mainWidgets=\['category_analysis','week_events'\]/);
 assert.match(s,/const asideWidgetIds=\['month_chart','recent_transactions','shopping'\]/);
 assert.match(s,/const chartInSummary=firstAsideWidget==='month_chart'/);
 assert.match(s,/const asideWidgets=asideWidgetIds\.filter\(id=>!chartInSummary\|\|id!=='month_chart'\)/);
 assert.match(s,/data-overview-layout=\{wideDesktop\?'split-a-plus':'stack-a-plus'\}/);
 assert.match(s,/\{chartInSummary&&desktopWidgets\.month_chart\}/);
 assert.match(css,/\[data-overview-layout="split-a-plus"\]\{\s*grid-template-columns:minmax\(0,2fr\) minmax\(0,3fr\)/);
 assert.match(css,/\[data-overview-layout\]\[data-terra-grid="summary"\] \.terra-overview-summary-main\{[^}]*align-self:start/);
 assert.ok(s.includes('renderWidgets(desktopWidgets,mainWidgets)'));
 assert.ok(s.includes('renderAsideWidgets()'));
 assert.ok(s.includes('renderWidgets(mobileWidgets)'));
 assert.match(s,/widgetOrder\s*\.filter\(id=>widgetVisible\(id\)/);
 assert.ok(css.includes('[data-overview-composition="b-plus-r2"]'));
 assert.match(css,/\[data-overview-composition="b-plus-r2"\][^\n]*\.terra-overview-columns\[data-single-column="false"\]\{\s*grid-template-columns:minmax\(0,1\.08fr\) minmax\(0,1fr\)/);
});


test('R3 pairs only adjacent visible history and shopping widgets in their existing analytics lane',()=>{
 const s=read('components/TerraOverview.tsx'),css=read('public/terra-ui.css');
 assert.match(s,/data-overview-revision="r3"/);
 assert.match(s,/data-overview-activity-pair/);
 assert.match(css,/\.terra-overview-activity-grid\s*\{[^}]*align-items:start/);
 assert.match(css,/@container overview-activity \(min-width:640px\)/);
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
