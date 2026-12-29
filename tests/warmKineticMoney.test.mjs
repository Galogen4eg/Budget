import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWarmMonthlyTarget,warmMonthlyTargetPatch,rollingMoneyGroups} from '../utils/warmKineticMoney.ts';
import {overviewLimitState} from '../utils/overviewLimitState.ts';
import {overviewChartGuide,overviewRemainingToday} from '../utils/overviewPresentation.ts';
import {formatBudgetMoney} from '../utils/budgetFinancialMath.ts';

test('target draft accepts exact nonnegative kopecks, never accepts invalid or lossy inputs',()=>{
 for(const [raw,expected] of [['0',0],['0,01',.01],['12.34',12.34],['1000000000.07',1000000000.07],[' 20,30 ',20.3],['0001',1]]) assert.equal(parseWarmMonthlyTarget(raw),expected);
 for(const raw of ['', ' ', '-1', '+1', 'Infinity','NaN','1.000','1.','90071992547409.99','1e3','1 234']) assert.equal(parseWarmMonthlyTarget(raw),null,raw);
});
test('target patch only touches the correct setting; ordinary personal history filter cannot write shared target',()=>{
 assert.deepEqual(warmMonthlyTargetPatch(30,{householdPersonal:false,personalDisplayOnly:false,budgetMode:'family'}),{targetMonthlyBudget:30});
 assert.equal(warmMonthlyTargetPatch(30,{householdPersonal:false,personalDisplayOnly:false,budgetMode:'personal'}),null);
 assert.deepEqual(warmMonthlyTargetPatch(30,{householdPersonal:true,personalDisplayOnly:false,budgetMode:'personal'}),{targetMonthlyBudget:30});
 assert.deepEqual(warmMonthlyTargetPatch(30,{householdPersonal:false,personalDisplayOnly:true,budgetMode:'personal'}),{personalMonthlyBudget:30});
 assert.equal(warmMonthlyTargetPatch(.001,{householdPersonal:false,personalDisplayOnly:false,budgetMode:'family'}),null);
});
test('preview changes plan only; authoritative daily guide/remaining still independent of recurring target',()=>{
 assert.equal(overviewLimitState(10.31,20).difference,9.69);
 assert.equal(overviewLimitState(10.31,30).difference,19.69);
 assert.equal(overviewChartGuide('month',30,328.60,true).value,30);
 assert.equal(overviewChartGuide('day',30,328.60,true).value,328.60);
 assert.equal(overviewChartGuide('week',30,328.60,true).value,328.60);
 assert.equal(overviewRemainingToday(328.60,10.31,true),318.29);
});
test('odometer uses actual formatter and stable right-hand digit identity across group and fractional transitions',()=>{
 const old=rollingMoneyGroups(formatBudgetMoney(999)),next=rollingMoneyGroups(formatBudgetMoney(1000));
 assert.equal(old.at(-1).key,next.at(-1).key);
 assert.deepEqual(old.at(-1).tokens.map(t=>t.key),next.at(-1).tokens.map(t=>t.key));
 const decimal=rollingMoneyGroups(formatBudgetMoney(1234567890.07)).flatMap(g=>g.tokens);
 assert.equal(decimal.filter(t=>t.digit).at(-1).char,'7');
 assert.equal(decimal.filter(t=>t.digit).at(-1).delay,0);
 const digits=decimal.filter(t=>t.digit);
 assert.ok(digits.every((t,i)=>i===0||digits[i-1].delay-t.delay===22));
 assert.ok(rollingMoneyGroups(formatBudgetMoney(-0.01)).flatMap(g=>g.tokens).some(t=>t.char==='-'&&!t.digit));
});
