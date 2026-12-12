import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src=readFileSync(new URL('../components/TerraOverview.tsx',import.meta.url),'utf8');
const chart=readFileSync(new URL('../components/overview/OverviewExpenseChart.tsx',import.meta.url),'utf8');
const recent=readFileSync(new URL('../components/overview/OverviewRecentTransactions.tsx',import.meta.url),'utf8');

test('iteration 73: mobile recent transactions use sorted canonical recent list',()=>{
 assert.match(src,/const recentMobileTransactions = recentTransactions\.slice\(0, 4\)/);
 assert.doesNotMatch(src,/const recentMobileTransactions = filteredTransactions\.slice\(0, 4\)/);
});

test('iteration 73: month chart navigates to month, not fictional first-day detail',()=>{
 assert.match(src,/if\(chartScale==='month'\)handleMonthChange\(new Date\(point\.dateObj\)\);else setSelectedDayDetailDate\(new Date\(point\.dateObj\)\);/);
 assert.match(chart,/onPointSelect\(point\)/);
});

test('iteration 73: hidden currency stays hidden in mobile graph and description',()=>{
 assert.match(chart,/privacyMode \? '••••••' : formatAmount\(value\) \+ ' ₽'/);
 assert.match(chart,/privacyMode \? <p role="status"[^>]*>График скрыт в режиме приватности<\/p>/);
 assert.match(chart,/const showTable=!privacyMode&&hasExpenses&&view==='table'/);
 assert.match(chart,/\{showTable&&<div/);
 assert.match(chart,/\{!showTable&&<>/);
 assert.doesNotMatch(chart,/Math\.round\(point\.amount\)/);
});

test('iteration 73: desktop and mobile operation rows are buttons',()=>{
 const row=src.split('const renderHistoryRows=')[1].split('const renderCategoryRows=')[0];
 const shared=readFileSync(new URL('../components/TerraTransactionRow.tsx',import.meta.url),'utf8');
 assert.match(row,/<TerraTransactionRow\b/);
 assert.match(row,/variant="overview"/);
 assert.match(shared,/<button type="button"/);
 assert.match(shared,/aria-label=\{\x60Редактировать операцию:/);
 assert.match(shared,/data-overview-history-row/);
 assert.match(shared,/min-h-\[48px\]/);
 assert.match(src,/\{renderHistoryRows\(recentMobileTransactions\)\}/);
 assert.match(src,/renderHistoryRows\(recentTransactions\)/);
});

test('iteration 73: reusable recent history component navigates to existing Budget tab',()=>{
 assert.match(recent,/onNavigateTab\('budget'\)/);
 assert.doesNotMatch(recent,/onNavigateTab\('transactions'\)/);
 assert.match(recent,/aria-label=\{\x60Редактировать операцию:/);
});

test('iteration 73: chart period controls and category details remain accessible',()=>{
 assert.match(chart,/aria-pressed=\{scale === value\}/);
 assert.match(src,/aria-label=\{\x60Аналитика категории:/);
});

test('iteration 73: events open as accessible targets without linking to financial calendar',()=>{
 const labels=src.match(/aria-label=\{\x60Открыть событие:/g)||[];
 assert.equal(labels.length,2);
 assert.match(src,/onNavigateTab\('plans'\)/);
 assert.match(src,/min-h-\[48px\] w-full text-left/);
});

test('iteration 73: zero data renders stable empty charts without fake curves',()=>{
 assert.match(chart,/const hasExpenses = points\.some\(point => point\.amount > 0\)/);
 assert.match(chart,/!hasExpenses \? <p role="status"/);
 assert.match(chart,/За выбранный период расходов нет/);
 assert.equal((src.match(/<OverviewExpenseChart\b/g)||[]).length,2);
});
test('iteration 73: desktop graph axis respects privacy mode',()=>{
 assert.match(chart,/\{privacyMode \? <p role="status"[\s\S]*?:\s*\n\s*!hasExpenses \? <p role="status"[\s\S]*?:\s*\n\s*<ResponsiveContainer/);
 assert.match(chart,/\{!privacyMode\s*&&\s*!hasExpenses\s*&&\s*!retainWeekPlot\s*&&\s*limit\s*>\s*0\s*&&\s*<p/);
 assert.match(chart,/\{!privacyMode\s*&&\s*\(hasExpenses\|\|retainWeekPlot\)\s*&&\s*limit\s*>\s*0\s*&&\s*<div\s+data-testid="overview-chart-guide"/);
 assert.match(chart,/const retainWeekPlot=!privacyMode&&!hasExpenses&&scale==='week'&&\(monthExpenseTotal\?\?0\)>0/);
 assert.match(chart,/const showTable=!privacyMode&&hasExpenses&&view==='table'/);
 assert.match(chart,/\{showTable&&<div/);
 assert.match(chart,/\{!showTable&&<>/);
});

test('iteration 73: existing mandatory payment edits start with populated fields before effects',()=>{
 const modal=readFileSync(new URL('../components/MandatoryExpenseModal.tsx',import.meta.url),'utf8');
 assert.match(modal,/useState\(\(\) => expense \? String\(expense\.amount/);
 assert.match(modal,/useState\(\(\) => expense\?\.name/);
});

test('release: edit mandatory manually-paid state must be correct on first render',()=>{
 const source=readFileSync(new URL('../components/MandatoryExpenseModal.tsx',import.meta.url),'utf8');
 assert.match(source,/const \[isPaidCurrentMonth, setIsPaidCurrentMonth\] = useState\(\(\) => \{/);
 assert.match(source,/settings\.manualPaidExpenses\?\.\[monthKey\]/);
 assert.match(source,/\.includes\(expense\.id\)/);
});
