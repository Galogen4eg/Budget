import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
const history=readFileSync(new URL('../components/TransactionHistory.tsx',import.meta.url),'utf8');
const mobile=readFileSync(new URL('../components/BudgetMobile.tsx',import.meta.url),'utf8');

const island=readFileSync(new URL('../components/WarmIslandNavigation.tsx',import.meta.url),'utf8');
const islandCss=readFileSync(new URL('../components/warmIsland.css',import.meta.url),'utf8');
test('mobile bottom navigation groups all canonical tabs in five accessible hubs, no overflow menu',()=>{
  const shell=readFileSync(new URL('../components/solisShell.css',import.meta.url),'utf8');
  assert.match(island,/SOLIS_HUBS.filter/);
  assert.match(island,/aria-label=\{SOLIS_HUB_LABELS\[hub\]\}/);
  assert.match(island,/data-solis-hub-button=\{hub\}/);
  assert.match(island,/SolisLens owner=\{navRef\}/);
  assert.match(shell,/min-width:44px/);
  assert.match(islandCss,/max-width:calc\(100vw - 24px\)/);
  assert.doesNotMatch(islandCss,/overflow-x:auto/);
});
test('one navigation surface exposes expanded state to assistive technology',()=>{
  assert.match(island,/aria-expanded=\{mode==='add'\}/);
  assert.match(island,/role="dialog"[^>]+aria-label="Добавить"/);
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
