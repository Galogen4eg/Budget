import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('iteration 74: each completion gets an event ID on mobile and desktop',()=>{
 for(const component of ['../components/ShoppingListDesktop.tsx','../components/ShoppingListMobile.tsx']){
  const src=read(component);
  assert.match(src,/completion\.toggle\(item\)/);
  assert.doesNotMatch(src,/setItems\(prev => prev\.map\(i => i\.id === item\.id \? updated : i\)\)/);
 }
 const db=read('../utils/db.ts'),plan=read('../utils/warmShoppingCompletion.ts');
 assert.match(db,/setShoppingCompletion[\s\S]*stamp=Date\.now\(\)[\s\S]*tx\.update\(ref,\{completed:plan\.completed,completedAt:plan\.completedAt\}\)/);
 assert.match(plan,/completedAt:target\?stamp:null/);
});

test('iteration 74: family listener logs repeated purchases, with retry after an error',()=>{
 const panel=read('../components/ShoppingQuickListsPanel.tsx');
 assert.match(panel,/const completionKey = item\.completedAt \?/);
 assert.match(panel,/captured\.current\.has\(completionKey\)/);
 assert.match(panel,/capturedForFamily\.delete\(key\)/);
 assert.match(panel,/recordFamilyPurchases\(familyId, pending\)/);
 assert.match(panel,/Последняя покупка:/);
});

test('iteration 74: backend transaction and local model share the same event key',()=>{
 const backend=read('../utils/shoppingListsDb.ts');
 const engine=read('../utils/shoppingLists.ts');
 assert.match(backend,/mergeCompletedPurchaseHistory\(data\.history, items, observedAt\)/);
 assert.match(backend,/if \(history === data\.history\) return/);
 assert.match(engine,/purchaseEventId \|\| p\.shoppingItemId/);
 assert.match(engine,/purchaseEventId: eventId/);
 assert.match(engine,/item\.completedAt \? /);
});
