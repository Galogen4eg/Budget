import test from 'node:test';
import assert from 'node:assert/strict';
import {solisShoppingLineCents,solisShoppingEstimate,solisPantryExpiry} from '../utils/solisHomePresentation.ts';
test('shopping estimate is read-only persisted price × exact validated quantity; unknown stays unknown',()=>{
 const fixture=[{amount:'1,125',unit:'кг',estimatedPrice:120.12},{amount:'2',unit:'шт',estimatedPrice:0},{amount:'1',unit:'шт'},{amount:'2bad',unit:'шт',estimatedPrice:100},{amount:'3',unit:'шт',estimatedPrice:99,completed:true}];
 assert.equal(solisShoppingLineCents(fixture[0]),13514);
 assert.equal(solisShoppingLineCents(fixture[1]),0);
 assert.equal(solisShoppingLineCents(fixture[2]),null);
 assert.deepEqual(solisShoppingEstimate(fixture),{known:2,unknown:2,totalCents:13514});
 assert.equal(solisShoppingLineCents({amount:'1',unit:'шт',estimatedPrice:Infinity}),null);
});
test('pantry expiry uses local calendar dates without fabricated expiry',()=>{
 const now=new Date(2026,11,29,23,55);
 assert.deepEqual(solisPantryExpiry({amount:'1',expiryDate:'2026-12-29'},now),{tone:'warning',label:'Годен до сегодня'});
 assert.deepEqual(solisPantryExpiry({amount:'1',expiryDate:'2027-01-01'},now),{tone:'warning',label:'Срок: 3 дн.'});
 assert.equal(solisPantryExpiry({amount:'1',expiryDate:'2026-12-28'},now).tone,'danger');
 assert.equal(solisPantryExpiry({amount:'1',expiryDate:'2026-11-31'},now).label,'Срок не указан');
 assert.equal(solisPantryExpiry({amount:'0',expiryDate:'2027-01-03'},now).label,'Закончилось');
 assert.equal(solisPantryExpiry({amount:'1'},now).label,'Срок не указан');
});
import {readFileSync} from 'node:fs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Solis Home uses distinct real shopping and pantry panes, retaining one library owner and existing sources',()=>{
 const list=source('components/ShoppingList.tsx'),quick=source('components/ShoppingQuickListsPanel.tsx'),pantry=source('components/SolisShoppingPresentation.tsx');
 assert.match(list,/shoppingPane\.current\.inert=pantryView/);
 assert.match(list,/data-solis-home-view="shopping"[^\n]*aria-hidden=\{pantryView\|\|undefined\}/);
 assert.match(list,/pantryView&&<SolisPantryWorkspace[^>]+items=\{pantry\}/);
 assert.match(quick,/!dedicatedPantry&&section==='pantry'&&<section/);
 assert.match(pantry,/data-solis-home-view="pantry"/);
 assert.match(pantry,/<PantryInventory[^>]+items=\{items\}/);
 for(const name of ['ShoppingListDesktop','ShoppingListMobile']){
  const code=source('components/'+name+'.tsx');
  assert.match(code,/data-solis-home-composer/);assert.match(code,/data-solis-home-list/);
  assert.match(code,/if \(!raw \|\| quickPending\.current\) return;/);
  assert.match(code,/if\(!currentQuick\(\)\)return;\s*recordCommittedShoppingEvents/);
  assert.match(code,/SolisShoppingEditorFrame/);
 }
 assert.match(source('components/SolisShoppingEditorFrame.tsx'),/present&&children/);
});
test('hidden or outgoing shopping pane cannot retain a body-portalled editor',()=>{
 const list=source('components/ShoppingList.tsx'),app=source('App.tsx');
 assert.match(app,/<ShoppingList active=\{activeTab==='shopping'&&!pendingHub\}/);
 assert.match(list,/shoppingVisible=props\.active!==false&&!pantryView/);
 assert.equal((list.match(/visible=\{shoppingVisible\}/g)||[]).length,2);
 for(const name of ['ShoppingListDesktop','ShoppingListMobile']){
  const code=source('components/'+name+'.tsx');
  assert.match(code,/\{visible&&<SolisShoppingEditorFrame[^>]*open=\{is(?:Add)?ModalOpen\}/);
  assert.match(code,/if\(!visible\)setIs(?:Add)?ModalOpen\(false\)/);
  assert.match(code,/data-solis-shopping-clarify/);
  assert.match(code,/isSubmittingQuick \|\| quickInvalid/);
  assert.match(code,/parsedItems\.length === 0\) \{toast\.error\(QUICK_SHOPPING_CLARIFY\);return;/);
 }
});
test('manual/voice shopping additions no longer inject estimated costs',()=>{
 const desktop=source('components/ShoppingListDesktop.tsx');
 assert.doesNotMatch(desktop,/defaultPrice|itemEstimatedPrice|estimatedPrice:\s*p\.estimatedPrice/);
 assert.doesNotMatch(source('utils/voiceShoppingParser.ts'),/DEFAULT_CATEGORY_PRICES|estimatedPrice/);
});
test('shopping editor captures actual opener before preferring the title field and keeps real transfer state',()=>{
 const frame=source('components/SolisShoppingEditorFrame.tsx'),desktop=source('components/ShoppingListDesktop.tsx'),mobile=source('components/ShoppingListMobile.tsx');
 assert.match(frame,/initialSelector:'\[data-solis-shopping-name\]'/);
 assert.match(frame,/useMobileViewport\(\)/);
 assert.match(desktop,/data-solis-shopping-name/);assert.doesNotMatch(desktop,/\bautoFocus\b/);
 assert.match(mobile,/data-solis-shopping-name/);
 assert.match(desktop,/ShoppingPantryTransferButton item=\{item\} showLabel disabled=\{completion\.disabled\(item\.id\)\} onMoveToPantry=\{onMoveToPantry\}/);
 assert.match(mobile,/ShoppingPantryTransferButton item=\{item\} disabled=\{completion\.disabled\(item\.id\)\} onMoveToPantry=\{onMoveToPantry\}/);
 assert.match(source('components/ShoppingPantryTransferButton.tsx'),/if\(pending\.current\|\|disabled\)return;/);
});


test('shopping editor reduced close cannot reuse stale AnimatePresence removal authority',()=>{
 const frame=source('components/SolisShoppingEditorFrame.tsx');
 assert.doesNotMatch(frame,/usePresence|safeToRemove/);
 assert.match(frame,/rendered=present\|\|\(!reduced&&retained\)/);
 assert.match(frame,/if\(present\)setRetained\(true\);else if\(reduced\)setRetained\(false\)/);
 assert.match(frame,/if\(!rendered\)return null/);
 assert.match(frame,/token!==generation\.current/);
 assert.match(frame,/if\(reduced\)\{scrim\.set\(fade\);panel\.set\(pose\)/);
});


test('shopping confirmed movement is owned by the real rendered mark, not a pre-render duration',()=>{
 const hook=source('hooks/useWarmShoppingCompletion.ts'),mark=source('components/TerraShoppingRowParts.tsx'),css=source('components/warmShoppingServices.css');
 assert.match(hook,/if\(!observed\|\|Boolean\(observed.completed\)!==entry.target\|\|\(observed.completedAt\?\?null\)!==entry.stamp\)continue/);
 assert.match(hook,/if\(reduced\|\|!visibleRow\(entry.sourceRow\)\)\{release\(id\);continue;\}/);
 assert.doesNotMatch(hook,/setTimeout\(\(\)=>release\(id\),350\)/);
 assert.match(hook,/transitions.current.get\(id\)===entry&&entry.visualOwner===owner/);
 assert.match(hook,/!entry.sourceRow.contains\(owner\)/);
 assert.match(hook,/entry.visualOwner=owner;window.clearTimeout\(timers.current.get\(id\)\)/);
 assert.match(mark,/let owned=lifecycle.start\(element\)/);
 assert.match(mark,/finished.size===required.size\)lifecycle.finish\(element\)/);
 assert.match(mark,/addEventListener\('animationcancel',onCancel\)/);
 assert.match(mark,/checked\?\['warm-shopping-check-pulse','warm-shopping-check-draw'\]:\['warm-shopping-check-pulse'\]/);
 assert.match(css,/animation:warm-shopping-check-pulse 260ms/);assert.match(css,/animation:warm-shopping-check-draw 260ms/);
 for(const [name,count] of [['ShoppingListDesktop',2],['ShoppingListMobile',2],['QuickShoppingWidget',1]]) assert.equal((source('components/'+name+'.tsx').match(/lifecycle=\{completion.motionLifecycle\(item.id\)\}/g)||[]).length,count);
});
