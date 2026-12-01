import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('charts use in-place cell highlights without Recharts active overlays or floating tooltips',()=>{
 for(const path of ['components/overview/OverviewExpenseChart.tsx','components/drilldown/DrillDownAnalyticsChart.tsx']){
  const s=read(path);
  assert.match(s,/activeBar=\{false\}/);
  assert.match(s,/<Cell key=/);
  assert.doesNotMatch(s,/<Tooltip\b|activeBar=\{\{/);
  assert.match(s,/onMouseLeave=\{\(\)=>setHover\(null\)\}/);
  assert.match(s,/data-testid="(?:overview|analytics)-chart-readout"/);
 }
});
test('overview keeps direct navigation; analytics has scope-aware pointer and keyboard selection',()=>{
 const overview=read('components/overview/OverviewExpenseChart.tsx'),analytics=read('components/drilldown/DrillDownAnalyticsChart.tsx');
 assert.match(overview,/onClick=\{selectBar\}/);
 assert.match(overview,/if \(point\) onPointSelect\(point\)/);
 assert.match(analytics,/point\?\.data===chartData&&point\.series===chartSeriesFilter/);
 assert.match(analytics,/clearSelection\(\);setChartSeriesFilter/);
 assert.match(analytics,/clearSelection\(\);setChartGranularity/);
 assert.match(analytics,/aria-pressed=\{selectedIndex===index\}/);
 assert.match(analytics,/min-h-\[44px\]/);
});

test('empty analytics chart uses a compact text state instead of the full populated plot',()=>{
 const s=read('components/drilldown/DrillDownAnalyticsChart.tsx');
 assert.match(s,/className=\{chartHasValues\?"terra-overview-chart-plot[^"]*":"terra-overview-chart-empty min-h-\[32px\]/);
 assert.match(s,/aria-label="Категории и получатели"/);
 assert.match(s,/>Нет операций этого типа<\/p>/);
 const profiles=read('tests/visualDataProfilesBrowser.mjs');
 assert.match(profiles,/await inspectAnalytics\(page,visible\(overview/);
 assert.match(profiles,/future-only-.*theme/);
 assert.match(profiles,/empty plot wasted height/);
});
