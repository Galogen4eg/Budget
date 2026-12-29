import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Warm Kinetic foundation includes a semantic light/dark palette, numeric type, reduced motion and scoped aura',()=>{
  const css=read('components/overview/warmKinetic.css');
  for(const [role,color] of [['bg-canvas','#F6F3EC'],['bg-surface','#FDFBF7'],['bg-surface-muted','#EFEAE0'],['text-primary','#1A1917'],['accent-sage','#2D5E40'],['accent-terracotta','#D4654A']])assert.match(css,new RegExp('--'+role+':\\s*'+color,'i'));
  assert.match(css,/html\.dark\s*\{/);
  assert.match(css,/font-variant-numeric:\s*tabular-nums/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/pointer-events:\s*none/);
  const overview=read('components/TerraOverview.tsx');
  assert.match(overview,/data-warm-aura=\{settings\.privacyMode \? "neutral"/);
  assert.match(overview,/showAvailable \? availableBalance : sharedLedger/);
});

test('Warm mobile layout prioritises period context, amount and existing leading chart without overriding saved widget order or duplicating chart',()=>{
  const s=read('components/TerraOverview.tsx');
  const mobile=s.split('data-testid="overview-balance-mobile"')[1].split('DESKTOP VIEW')[0];
  const order=['warm-month-context','data-testid="overview-balance-value-mobile"','data-testid="overview-daily-mobile"','mobileChartLeads&&mobileWidgets.month_chart','data-warm-month-totals','{monthlySummary}','mobileChartLeads?renderWidgets(mobileWidgets,mobileAfterChart):renderWidgets(mobileWidgets)'];
  for(let i=1;i<order.length;i++)assert.ok(mobile.indexOf(order[i-1])>=0&&mobile.indexOf(order[i])>mobile.indexOf(order[i-1]),order[i]);
  assert.match(s,/const mobileChartLeads=widgetOrder\.find\(id=>widgetVisible\(id\)\)==='month_chart'/);
  assert.match(s,/const mobileAfterChart=widgetOrder\.filter\(id=>id!=='month_chart'\)/);
  assert.match(mobile,/<WarmRollingMoney[^>]*privacy=\{Boolean\(settings\.privacyMode\)\}/);
});
