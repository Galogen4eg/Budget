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

test('SOLIS mobile layout prioritises period and amount, adds a read-only trend and preserves interactive widget order',()=>{
  const s=read('components/TerraOverview.tsx');
  const mobile=s.split('data-testid="overview-balance-mobile"')[1].split('DESKTOP VIEW')[0];
  const order=['warm-month-context','data-testid="overview-balance-value-mobile"','{mobileAccountDetails}','data-testid="overview-daily-mobile"','{monthMoneyGroup}',"{solisActions('finance')}",'mobileChartLeads&&<div className="solis-surface solis-mobile-trend">',"{solisActions('planning')}","renderWidgets(mobileWidgets,['recent_transactions','category_analysis']",'{monthlySummary}',"renderWidgets(mobileWidgets,solisReferenceOrder?['month_chart','shopping','week_events']:undefined"];
  for(let i=1;i<order.length;i++)assert.ok(mobile.indexOf(order[i-1])>=0&&mobile.indexOf(order[i])>mobile.indexOf(order[i-1]),order[i]);
  assert.match(s,/const mobileChartLeads=widgetVisible\('month_chart'\)/);
  assert.equal((mobile.match(/renderWidgets\(mobileWidgets,/g)||[]).length,2);
  assert.match(mobile,/solisReferenceOrder&&renderWidgets\(mobileWidgets,\['recent_transactions','category_analysis'\]/);
  assert.match(mobile,/renderWidgets\(mobileWidgets,solisReferenceOrder\?\['month_chart','shopping','week_events'\]:undefined,solisReferenceOrder\?\[\.\.\.solisDefaultLowerOrder\]:widgetOrder\)/);
  assert.match(s,/const solisTrend=\(owner:'mobile'\|'desktop'\)=>!personalHistoryKnown\?<section[^\n]*?:<SolisTrend owner=\{owner\} reveal=\{solisTrendReveal\} setReveal=\{setSolisTrendReveal\}/);
  assert.match(s,/points=\{solisPreviewPoints\}/);
  assert.match(mobile,/<WarmRollingMoney[^>]*privacy=\{Boolean\(settings\.privacyMode\)\}/);
});
