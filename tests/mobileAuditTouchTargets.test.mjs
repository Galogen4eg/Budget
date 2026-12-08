import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(name)=>readFileSync(new URL('../components/'+name,import.meta.url),'utf8');
const plans=read('FamilyPlans.tsx');
const plansMobile=read('FamilyPlansMobile.tsx');
const shopping=read('ShoppingListMobile.tsx');
const budget=read('TerraBudget.tsx');

test('plans retain native scroll across the 1024px desktop breakpoint',()=>{
 assert.match(plans,/window.innerWidth >= 1024/);
 assert.match(plans,/overflow-y-auto overscroll-y-contain touch-pan-y/);
 assert.doesNotMatch(plans,/lg:overflow-hidden|md:overflow-hidden/);
});
test('calendar participant filters are accessible 44px targets',()=>{
 const css=readFileSync(new URL('../public/terra-ui.css',import.meta.url),'utf8');
 for(const layout of [plansMobile,read('FamilyPlansDesktop.tsx')]){
  assert.match(layout,/<select aria-label="Участник планов" value=\{filterMemberId\} onChange=\{e=>setFilterMemberId\(e.target.value\)\}/);
  assert.match(layout,/className="terra-plans-select"/);
 }
 assert.match(css,/\.terra-plans-select\{min-height:44px;/);
});
test('shopping checkbox and steppers have 44px targets and labelled amounts',()=>{
 const shared=read('TerraShoppingRowParts.tsx'),icon=read('TerraIconButton.tsx');
 for(const view of [shopping,read('ShoppingListDesktop.tsx')])assert.match(view,/<TerraShoppingQuantity\b[^>]*item=\{item\}/);
 assert.match(shared,/<TerraIconButton label=\{\x60Уменьшить количество: \$\{item.title\}\x60\}/);
 assert.match(shared,/<TerraIconButton label=\{\x60Увеличить количество: \$\{item.title\}\x60\}/);
 assert.match(icon,/aria-label=\{label\}/);
 assert.match(icon,/className=\{\[ICON_ACTION,/);
 assert.match(read('filterUiTokens.ts'),/ICON_ACTION = '[^']*h-11 w-11/);
 assert.match(shared,/data-shopping-quantity/);
 assert.match(shared,/data-shopping-unit/);
 assert.match(shopping,/min-w-\[44px\] min-h-\[44px\]/);
});
test('budget month select and day-details controls are touch sized',()=>{
 assert.match(budget,/<TerraMobileMonthPicker\b/);
 assert.match(read('TerraPeriodControls.tsx'),/aria-expanded=\{open\}/);
 assert.match(read('TerraPeriodControls.tsx'),/<TerraPeriodStepButton\b/);
 assert.match(read('filterUiTokens.ts'),/ICON_ACTION = '[^']*h-11 w-11/);
 assert.match(budget,/aria-label="Операции за выбранный день"/);
 assert.match(budget,/min-h-\[44px\]/);
});

test('plans date grid keeps seven aligned 44px columns in one horizontal scroll region',()=>{
 assert.match(plansMobile,/data-testid="plans-month-grid-scroll"[^>]*overflow-x-auto/);
 assert.match(plansMobile,/min-w-\[320px\]/);
 assert.match(plansMobile,/data-testid="plans-weekday-heading" className="grid grid-cols-7 gap-0\.5/);
 assert.match(plansMobile,/grid grid-cols-7 gap-0\.5" data-testid="plans-month-grid"/);
 assert.equal((plansMobile.match(/min-w-\[44px\] min-h-\[44px\] px-0\.5/g)||[]).length,3);
 assert.match(read('FamilyPlansDesktop.tsx'),/aria-label="Добавить событие" className="min-h-\[44px\]/);
 const css=readFileSync(new URL('../public/terra-ui.css',import.meta.url),'utf8');
 assert.match(css,/\.terra-plans-event-preview\{[^}]*min-height:44px;/);
 assert.match(read('ShoppingListDesktop.tsx'),/<TerraShoppingCopy\b[^>]*item=\{item\}/);
 assert.match(read('TerraShoppingRowParts.tsx'),/className="terra-shopping-copy min-h-\[44px\] min-w-\[44px\][^"]*text-left/);
});
