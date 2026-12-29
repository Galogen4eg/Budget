import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
const history=readFileSync(new URL('../components/TransactionHistory.tsx',import.meta.url),'utf8');
const mobile=readFileSync(new URL('../components/BudgetMobile.tsx',import.meta.url),'utf8');

const island=readFileSync(new URL('../components/WarmIslandNavigation.tsx',import.meta.url),'utf8');
const islandCss=readFileSync(new URL('../components/warmIsland.css',import.meta.url),'utf8');
test('mobile bottom navigation limits direct tabs and preserves access without clipped labels',()=>{
  assert.match(island,/compact\?visibleTabs.slice\(0,4\):visibleTabs/);
  assert.match(island,/overflow=visibleTabs.slice\(primary.length\)/);
  assert.match(island,/aria-label="Ещё"/);
  assert.match(islandCss,/max-width:calc\(100vw - 24px\)/);
  assert.doesNotMatch(islandCss,/overflow-x:auto/);
});
test('one navigation surface exposes expanded state to assistive technology',()=>{
  assert.match(island,/aria-expanded=\{expanded\}/);
  assert.match(island,/role="dialog"[^>]+aria-label=\{mode==='add'\?'Добавить':'Дополнительные разделы'\}/);
  assert.match(app,/<WarmIslandNavigation/);
  assert.doesNotMatch(app,/data-terra-sidebar/);
});
test('history date picker fits small screens rather than forcing 288px width',()=>{
  assert.match(history,/w-\[min\(18rem,calc\(100vw-2rem\)\)\]/);
});
test('budget summary can use full width for net total on narrow screens',()=>{
  assert.match(history,/grid-cols-2\s+sm:grid-cols-3/);
  assert.match(history,/col-span-2\s+sm:col-span-1/);
});
test('mobile transaction cards have usable focus and touch targets',()=>{
  const shared=readFileSync(new URL('../components/TerraTransactionRow.tsx',import.meta.url),'utf8');
  assert.match(mobile,/<TerraTransactionRow\b/);
  assert.match(mobile,/comfortable\b/);
  assert.match(shared,/focus-visible:ring-2/);
  assert.match(shared,/min-h-\[56px\]/);
});
