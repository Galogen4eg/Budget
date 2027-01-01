import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('archive or unknown opening balance does not present a zero daily target as a real calculation',()=>{
 const s=read('components/TerraBudget.tsx');
 assert.equal((s.match(/!guideKnown\?'—'/g)||[]).length,2);
 assert.match(s,/isCurrentMonthView&&personalOpeningKnown&&!reserveUnreliable&&<p/);
});
test('limits have unique form identities and use the canonical category classifier',()=>{
 const s=read('components/BudgetPlanningPanel.tsx');
 assert.match(s,/useId\(\)/);
 assert.match(s,/categoriesForType\(categories,'expense'\)/);
 assert.match(s,/aria-controls=\{formId\}/);
 assert.match(s,/htmlFor=\{amountId\}/);
 assert.match(s,/id=\{amountId\}/);
 assert.match(s,/onClick=\{\(\)=>openLimit\(row.categoryId\)\}/);
 assert.match(s,/mutationPending.current/);
});
test('reserve and linked obligation keep kopecks, and private limit and reserve charts do not disclose amounts',()=>{
 const r=read('components/ReserveDetailsModal.tsx'),m=read('components/MandatoryExpenseModal.tsx'),p=read('components/BudgetPlanningPanel.tsx');
 assert.match(r,/return formatBudgetMoney\(val\)/);
 assert.doesNotMatch(r,/val.toFixed\(1\)/);
 assert.match(m,/setAmount\(targetDebt\.monthlyPayment===undefined\?'':String\(targetDebt\.monthlyPayment\)\)/);
 assert.doesNotMatch(m,/Math.round\(payment\)/);
 assert.match(p,/!settings\.privacyMode&&<CategoryShareRail percent=\{state.barWidth\}/);
 const rail=read("components/CategoryShareRail.tsx");
 assert.match(rail,/data-testid=\{limit\?\x27category-limit-progress\x27:undefined\}/);
 assert.match(rail,/aria-valuetext=\{limit\?\.valueText\}/);
 assert.match(r,/privacyMode\?<span[^>]*>••••<\/span>:/);
});
