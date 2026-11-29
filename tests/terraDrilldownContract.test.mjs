import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('drilldown layouts expose actual view state and no fabricated claims',()=>{
 for(const path of ['components/DrillDownModal.tsx','components/DrillDownMobile.tsx']){
  const s=read(path);assert.match(s,/data-testid="transaction-drilldown" data-view=\{viewMode\}/);
  assert.doesNotMatch(s,/Синхронизировано минуту назад|Пиковые дни: Пятница и суббота|67%|92% операций|-18% к августу|Траты на 18%|17 сен|В норме графика/);
 }
 const audit=read('tests/navigationAudit.mjs');
 assert.match(audit,/mobile\(\)\?'Назад к операциям':'Реестр операций'/);
 assert.match(audit,/data-view="analytics"/);assert.match(audit,/data-view="inspector"/);
});

test('analytics passes privacy to mobile and suppresses raw financial chart and labels',()=>{
 const desktop=read('components/DrillDownModal.tsx'),mobile=read('components/DrillDownMobile.tsx'),list=read('components/drilldown/DrillDownTransactionList.tsx');
 assert.match(desktop,/privacyMode=\{settings.privacyMode===true\}/);
 assert.match(mobile,/privacyMode\?'•••':formatBudgetMoney/);
 assert.match(desktop,/График скрыт в режиме приватности/);
 assert.match(mobile,/График скрыт в режиме приватности/);
 assert.match(list,/settings.privacyMode\?'•••':`Итого:/);
 assert.doesNotMatch(mobile,/const sampled|Math.max\(12,|Math.max\(15,/);
 assert.match(mobile,/<DrillDownAnalyticsChart/);
 assert.match(desktop,/<DrillDownAnalyticsChart/);
 assert.match(mobile,/chartData=\{chartData\}/);
 assert.match(desktop,/buildAnalyticsSeries\(familyTransactions/);
 assert.doesNotMatch(read('components/TerraOverview.tsx'),/targetReserveGoal|reservePercent/);
});

test('inspector uses the same recipient identity to build and filter its chips',()=>{
 const modal=read('components/DrillDownModal.tsx');
 assert.match(modal,/const p = analyticsPayeeName\(t\)/);
 assert.match(modal,/const pName = analyticsPayeeName\(t\)/);
 assert.match(read('utils/analyticsPresentation.ts'),/const name=analyticsPayeeName\(row\)/);
});
