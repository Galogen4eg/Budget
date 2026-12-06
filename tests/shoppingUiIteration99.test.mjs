import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../components/'+name+'.tsx',import.meta.url),'utf8');
test('shopping distinguishes an empty active list from a search miss',()=>{
 for(const name of ['ShoppingListMobile','ShoppingListDesktop']){
  const source=read(name);
  assert.ok(source.includes("searchQuery.trim() ? 'Активные товары не найдены' : 'Нет активных покупок'"));
  assert.match(source,/<TerraSearchField[^\n]*label="Поиск по товарам в семейном списке"/);
  assert.match(source,/onSubmit=\{handleQuickAddSubmit\}/);
  assert.match(source,/aria-label="Добавить товары в общий список"/);
 }
});
test('shopping retains labeled keyboard controls for editing, quantity and restore',()=>{
 for(const name of ['ShoppingListMobile','ShoppingListDesktop']){
  const source=read(name);
  assert.match(source,/<TerraShoppingCopy\b[^>]*item=\{item\}/);
  assert.match(source,/<TerraShoppingQuantity\b[^>]*item=\{item\}/);
  const shared=read('TerraShoppingRowParts');
  assert.match(shared,/aria-label=\{\x60Редактировать товар: \$\{item.title\}\x60\}/);
  assert.match(shared,/label=\{\x60Уменьшить количество:/);
  assert.match(shared,/label=\{\x60Увеличить количество:/);
  assert.match(source,/aria-label=\{\x60Вернуть в список: \$\{item.title\}\x60\}/);
  assert.match(source,/min-h-\[44px\]/);
  assert.match(source,/aria-label="Закрыть редактор товара"/);
 }
 assert.match(read('ShoppingListDesktop'),/aria-expanded=\{isPurchasedOpen\}/);
 assert.match(read('ShoppingListMobile'),/aria-expanded=\{isCompletedOpen\}/);
});


test('quick lists and repeat purchases retain shared actions and bounded panel scrolling',()=>{
 const source=read('ShoppingQuickListsPanel');
 assert.match(source,/aria-expanded=\{section === 'templates'\}/);
 assert.match(source,/aria-expanded=\{section === 'history'\}/);
 assert.match(source,/max-h-\[min\(32dvh,16rem\)\] overflow-y-auto overscroll-contain/);
 for(const action of ['addProducts(previewTemplate.items)','addProducts(recent)','addProducts([p])','saveTemplate()','removeTemplate(t.id)'])assert.ok(source.includes(action),action);
 assert.match(source,/onClick=\{\(\)=>setPreviewId\(t.id\)\}/);
 assert.match(source,/aria-label="Состав быстрого списка"/);
 assert.doesNotMatch(source,/addProducts\(t.items\)/);
 assert.match(source,/await saveShoppingMerge\(familyId, items, incoming, memberId\)/);
 assert.match(source,/min-h-\[44px\] min-w-0 flex-1 rounded-xl/);
});

test('shared real purchase frequency and search replace local mock favorites',()=>{
 const library=read('ShoppingQuickListsPanel');
 assert.match(library,/frequentFamilyPurchases\(history\)/);
 assert.match(library,/data-testid="family-frequent-purchases"/);
 for(const name of ['ShoppingListMobile','ShoppingListDesktop']){
  const source=read(name);
  assert.match(source,/filterShoppingItems\(items,searchQuery\)/);
  assert.doesNotMatch(source,/getTopFrequentPurchases|defaultSuggestions/);
  assert.match(source,/Очистить поиск товаров/);
 }
 const pantry=read('PantryInventory');
 assert.doesNotMatch(pantry,/overflow-y-auto/);
 assert.match(pantry,/items.slice\(0,limit\)/);
 assert.match(pantry,/scrollIntoView/);
});

test('restored active shopping rows share author-first metadata, semantic quantity controls and fixed axes',()=>{
 const shared=read('TerraShoppingRowParts'),css=readFileSync(new URL('../public/terra-ui.css',import.meta.url),'utf8');
 assert.ok(shared.indexOf('data-shopping-title')<shared.indexOf('data-shopping-author')&&shared.indexOf('data-shopping-author')<shared.indexOf('terra-shopping-priority'));
 assert.match(shared,/onAdjust\(-1\)/);assert.match(shared,/onAdjust\(1\)/);
 assert.match(shared,/data-shopping-quantity/);assert.match(shared,/data-shopping-unit/);
 for(const name of ['ShoppingListMobile','ShoppingListDesktop']){
  const s=read(name);assert.match(s,/terra-active-shopping-row/);assert.match(s,/className="terra-shopping-name"/);
 }
 assert.match(css,/\.terra-active-shopping-row\{display:grid;grid-template-columns:minmax\(0,1fr\) max-content/);
 assert.match(css,/\.terra-shopping-name\{display:grid;grid-template-columns:44px minmax\(0,1fr\)/);
});
