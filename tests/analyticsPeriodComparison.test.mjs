import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewPeriodComparison,formatPeriodComparisonLabel} from '../utils/overviewPresentation.ts';
const expense=(date,amount)=>({date,amount,type:'expense'});
test('legacy date-only rows compare on their local calendar day in a negative UTC offset',()=>{
 const original=process.env.TZ;
 try {
  process.env.TZ='America/Los_Angeles';
  assert.deepEqual(overviewPeriodComparison([expense('2026-02-01',10.01),expense('2026-03-01',20.02),expense('2026-03-29',900)],new Date(2026,2,1),new Date(2026,2,30,12)),{current:20.02,previous:10.01,percent:100,days:28});
 } finally {if(original===undefined)delete process.env.TZ;else process.env.TZ=original;}
});
test('unequal archived months compare only common days, with exact kopecks',()=>{
 const rows=[expense('2026-02-28T12:00:00',0.1),expense('2026-02-28T12:00:00',0.2),expense('2026-03-28T12:00:00',0.6),expense('2026-03-31T12:00:00',1000)];
 assert.deepEqual(overviewPeriodComparison(rows,new Date(2026,2,1),new Date(2026,3,1)),{current:0.6,previous:0.3,percent:100,days:28});
});
test('leap year retains day 29, excludes invalid dates and transfers',()=>{
 const rows=[expense('2024-02-29T12:00:00',10),expense('2024-03-29T12:00:00',10),expense('2024-02-30',100),expense('2024-03-30T12:00:00',100),{date:'2024-03-29',type:'transfer',amount:500}];
 assert.deepEqual(overviewPeriodComparison(rows,new Date(2024,2,1),new Date(2024,2,31)),{current:10,previous:10,percent:0,days:29});
});
test('current partial month excludes future days and handles new year and absent denominator',()=>{
 const now=new Date(2026,0,1,18), month=new Date(2026,0,1);
 const rows=[expense('2025-12-01T12:00:00',10),expense('2026-01-02T12:00:00',999)];
 assert.deepEqual(overviewPeriodComparison(rows,month,now),{current:0,previous:10,percent:-100,days:1});
 assert.equal(overviewPeriodComparison([],month,now),null);
 assert.equal(overviewPeriodComparison(rows,new Date(2026,1,1),now),null);
});
test('comparison labels state matching days and distinguish zero from an unavailable comparison',()=>{
 const comparison={current:10,previous:10,percent:0,days:28};
 assert.equal(formatPeriodComparisonLabel(comparison),'Расходы: 0% · первые 28 дн. каждого месяца');
 assert.equal(formatPeriodComparisonLabel({...comparison,percent:12.34}),'Расходы: +12,3% · первые 28 дн. каждого месяца');
 assert.equal(formatPeriodComparisonLabel({...comparison,percent:-0.001}),'Расходы: снижение <0,1% · первые 28 дн. каждого месяца');
});
