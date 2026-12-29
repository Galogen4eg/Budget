import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildPayeeAnalytics} from '../utils/analyticsPresentation.ts';
import {sumMoney} from '../utils/budgetFinancialMath.ts';
test('matching expenses remain separate from full category and period denominators',()=>{
 const rows=[{type:'expense',category:'food',payee:'Лента',amount:0.1},{type:'expense',category:'food',payee:'Лента',amount:0.2},{type:'expense',category:'food',payee:'Другой',amount:9.7},{type:'expense',category:'home',payee:'Лента',amount:10},{type:'income',category:'food',payee:'Лента',amount:200}];
 const groups=buildPayeeAnalytics(rows,[{id:'food',label:'Продукты'},{id:'home',label:'Дом'}],' лента ');
 assert.equal(groups.length,2);
 assert.equal(sumMoney(groups.flatMap(g=>g.payeesList.map(p=>p.spent))),10.3);
 const food=groups.find(g=>g.catId==='food');
 assert.equal(food.totalSpent,10);assert.equal(food.percentage,50);assert.equal(food.payeeCount,2);assert.equal(food.payeesList.length,1);assert.equal(food.payeesList[0].percentage,3);
});
test('search presentation clarifies denominator, preserves focus, and toggles auto-expanded categories',()=>{
 const s=readFileSync(new URL('../components/drilldown/DrillDownAnalyticsChart.tsx',import.meta.url),'utf8');
 assert.match(s,/old\[group.catId\]\?\?isSearching/);
 assert.match(s,/data-testid="analytics-search-total"/);
 assert.match(s,/Всего в категории/);
 assert.match(s,/aria-controls=\{panelId\}/);
 assert.match(s,/payeeSearchRef\.current\?\.focus\(\)/);
 assert.match(s,/<WarmFlowRail share=\{group.percentage\}/);
 const rail=readFileSync(new URL('../components/drilldown/WarmFlowRail.tsx',import.meta.url),'utf8');assert.match(rail,/animate=\{\{width:value\+'%'\}\}/);
});
