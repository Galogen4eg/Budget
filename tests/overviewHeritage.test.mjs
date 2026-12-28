import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = path => readFileSync(new URL('../components/'+path,import.meta.url),'utf8');
test('empty weeks retain the plot and view controls',()=>{
  const chart=source('overview/OverviewExpenseChart.tsx');
  assert.ok(chart.includes('className={privacyMode?\'terra-overview-chart-empty'));
  assert.ok(chart.includes('!privacyMode&&<div data-chart-control-group className="terra-editorial-chart-mode"'));
  assert.ok(chart.includes('!privacyMode&&!hasExpenses&&limit>0&&<p data-testid="overview-empty-guide"'));
});
test('available funds never replace an unknown opening balance or conceal a negative ledger',()=>{
  const overview=source('TerraOverview.tsx');
  assert.ok(overview.includes('personalOpeningKnown && reservedAmount > 0 && sharedLedger >= 0'));
  assert.ok(overview.includes('showAvailable ? availableBalance : sharedLedger'));
  assert.ok(overview.includes('data-heritage-plan'));
});
