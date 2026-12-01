import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('mobile and desktop use the same compact analytics summary, with unchanged ledger inputs',()=>{
 for(const path of ['components/DrillDownMobile.tsx','components/DrillDownModal.tsx']){
  const s=read(path);
  const component=s.match(/<DrillDownAnalyticsSummary[\s\S]*?\/>/)?.[0];
  assert.ok(component,path);
  for(const name of ['totalExpense','totalIncome','netBalance','avgDaily','averageDays','comparisonLabel','categoryLimit','categoryLimitApplicable','payeeFilter','privacyMode'])assert.ok(component.includes(name+'='),path+': '+name);
  assert.doesNotMatch(s,/data-testid="drilldown-expense-total"/);
 }
});
test('summary retains stable test targets, semantic tokens, privacy and responsive layout',()=>{
 const s=read('components/drilldown/DrillDownAnalyticsSummary.tsx');
 for(const id of ['analytics-kpi-grid','drilldown-expense-total','analytics-daily-amount','analytics-income-amount','drilldown-period-comparison'])assert.ok(s.includes('data-testid="'+id+'"'));
 assert.match(s,/formatSignedBudgetMoney\(value,privacyMode,sign\)/);
 assert.match(s,/!privacyMode&&comparisonLabel/);
 assert.match(s,/!privacyMode&&hasLimit&&payeeFilter===null/);
 assert.match(s,/privacyMode\?'•••':averageDays>0/);
 assert.match(s,/grid-cols-1 min-\[360px\]:grid-cols-2/);
 assert.match(s,/md:grid-cols-3/);
 assert.doesNotMatch(s,/#(?:[\da-f]{3}|[\da-f]{6})\b|dark:text-green|bg-rose-/i);
});

test('monthly category limits follow the active category and matching ledger scope',()=>{
 const app=read('App.tsx'),modal=read('components/DrillDownModal.tsx'),summary=read('components/drilldown/DrillDownAnalyticsSummary.tsx');
 assert.match(app,/categoryBudgetScopeMatches=\{!drillDownState.budgetMemberId&&/);
 assert.match(app,/settings=\{personalDisplayOnly\?displaySettings:financialSettings\}/);
 assert.match(modal,/activeSubcategoryId\?\?parentCategory\?\.id\?\?null/);
 assert.match(modal,/matchesBudgetScope:categoryBudgetScopeMatches/);
 assert.match(modal,/budgetCategoryDescendantIds\(activeAllCatId,categories\)/);
 assert.match(summary,/const hasLimit=categoryLimitApplicable&&/);
 assert.match(summary,/Лимит не применяется к выбранному срезу/);
});
