import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetWidgetOrder,budgetWidgetColumn,budgetWidgetVisible,moveBudgetWidget,setBudgetWidgetVisible,setBudgetWidgetColumn,resetBudgetWidgets} from '../utils/budgetWidgetLayout.ts';
const base=Object.freeze([{id:'month_chart',isVisible:false,mobile:{colSpan:2,rowSpan:1},desktop:{colSpan:1,rowSpan:1},overviewOrder:3}]);
const mobile=['budget_history','budget_calendar','budget_day','budget_payments','budget_categories','budget_limits'];
const desktop=['budget_history','budget_calendar','budget_day','budget_categories','budget_limits','budget_payments'];
test('B1 defaults retain mobile order and place history beside calendar on desktop',()=>{
 assert.deepEqual(budgetWidgetOrder(base,'mobile'),mobile);assert.deepEqual(budgetWidgetOrder(base,'desktop'),desktop);
 assert.ok(mobile.every(id=>budgetWidgetVisible(base,id)));assert.equal(budgetWidgetColumn(base,'budget_limits'),'main');
 assert.deepEqual(desktop.filter(id=>budgetWidgetColumn(base,id)==='main'),['budget_history','budget_categories','budget_limits']);
 assert.deepEqual(desktop.filter(id=>budgetWidgetColumn(base,id)==='aside'),['budget_calendar','budget_day','budget_payments']);
});
test('moving phone blocks preserves desktop layout and unrelated Overview preferences',()=>{
 const next=moveBudgetWidget(base,'budget_calendar',-1,'mobile');
 assert.deepEqual(budgetWidgetOrder(next,'mobile'),['budget_calendar','budget_history',...mobile.slice(2)]);
 assert.deepEqual(budgetWidgetOrder(next,'desktop'),desktop);assert.deepEqual(next.find(w=>w.id==='month_chart'),base[0]);
 assert.deepEqual(moveBudgetWidget(next,'budget_calendar',-1,'mobile'),next);
});
test('hide and show are shared by layouts without changing order or original input',()=>{
 const moved=moveBudgetWidget(base,'budget_calendar',-1,'mobile');
 const hidden=setBudgetWidgetVisible(moved,'budget_calendar',false);assert.equal(budgetWidgetVisible(hidden,'budget_calendar'),false);
 assert.deepEqual(budgetWidgetOrder(hidden,'mobile'),budgetWidgetOrder(moved,'mobile'));
 assert.equal(budgetWidgetVisible(moved,'budget_calendar'),true);assert.equal(budgetWidgetVisible(setBudgetWidgetVisible(hidden,'budget_calendar',true),'budget_calendar'),true);
});
test('desktop column change appends to destination; reorder inside it, leaving mobile unchanged',()=>{
 const next=setBudgetWidgetColumn(base,'budget_calendar','main');
 assert.equal(budgetWidgetColumn(next,'budget_calendar'),'main');assert.deepEqual(budgetWidgetOrder(next,'desktop').filter(id=>budgetWidgetColumn(next,id)==='main'),['budget_history','budget_categories','budget_limits','budget_calendar']);
 const moved=moveBudgetWidget(next,'budget_calendar',-1,'desktop');
 assert.deepEqual(budgetWidgetOrder(moved,'desktop').filter(id=>budgetWidgetColumn(moved,id)==='main'),['budget_history','budget_categories','budget_calendar','budget_limits']);
 assert.deepEqual(budgetWidgetOrder(moved,'mobile'),mobile);
});
test('reset restores all six without touching Overview; invalid ranks and columns have safe fallback',()=>{
 const invalid=[...base,{id:'budget_history',isVisible:false,budgetMobileOrder:-2,budgetDesktopOrder:100,budgetColumn:'unknown'}];
 assert.deepEqual(budgetWidgetOrder(invalid,'mobile'),mobile);assert.equal(budgetWidgetColumn(invalid,'budget_history'),'main');
 const reset=resetBudgetWidgets(invalid);assert.deepEqual(reset,base);assert.ok(budgetWidgetVisible(reset,'budget_history'));
});

test('B1 never overwrites explicitly saved widget columns or ranks',()=>{
 const saved=[...base,{id:'budget_calendar',budgetColumn:'main',budgetDesktopOrder:0,isVisible:true},{id:'budget_history',budgetColumn:'aside',budgetDesktopOrder:1,isVisible:false}];
 assert.equal(budgetWidgetColumn(saved,'budget_calendar'),'main');
 assert.equal(budgetWidgetColumn(saved,'budget_history'),'aside');
 assert.equal(budgetWidgetOrder(saved,'desktop')[0],'budget_calendar');
 assert.equal(budgetWidgetOrder(saved,'desktop')[1],'budget_history');
 assert.equal(budgetWidgetVisible(saved,'budget_history'),false);
});
