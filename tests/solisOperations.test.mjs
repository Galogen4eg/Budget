import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('four SOLIS Operations surfaces retain canonical data owners and actual actions',()=>{
 const app=read('App.tsx'),budget=read('components/TerraBudget.tsx'),catalog=read('components/CategoriesSettings.tsx'),up=read('components/SolisImportWorkspace.tsx'),receipt=read('components/FnsReceiptScanner.tsx');
 for(const id of ['txs','categories','import','receipts'])assert.match(app,new RegExp('data-solis-section-button="'+id+'"'));
 assert.match(app,/hub:'operations',section:'categories',tab:'budget'/);
 assert.match(app,/hub:'operations',section:'import',tab:'budget'/);
 assert.match(budget,/if\(solisLedger\)return[\s\S]*?data-solis-operations-view="txs"[\s\S]*?<BudgetHistoryControls solis onAdd=\{historyScope==='day'\?\(onOpenAddModalForDate\?\(\)=>onOpenAddModalForDate\(activeSelectedDate\):undefined\):onOpenAddModal\}[\s\S]*?\{renderBudgetHistoryRows\(\)\}/);
 assert.match(app,/hub:'finance',section:'dashboard',tab:'budget'/);
 assert.match(app,/onUpdateCategories=\{updateCategoriesFromSettings\} onDeleteCategory=\{deleteCategoryFromSettings\}/);
 assert.match(catalog,/if\(categoryReadOnly\)\{setError/);
 assert.match(up,/onFile\(files\[0\]\)/);
 assert.match(app,/onFile=\{file=>void handleImport\(file\)\}/);
 assert.match(up,/<AlfaSyncDialog/);
 assert.match(receipt,/<ReceiptPhotoItems/);assert.match(receipt,/<ReceiptQrScanner/);
});

test('row ACK visuals depend on confirmed readiness and do not write data or invent OCR activity',()=>{
 const app=read('App.tsx'),budget=read('components/TerraBudget.tsx'),css=read('components/solisOperations.css'),photo=read('components/ReceiptPhotoItems.tsx'),scanner=read('components/WalletScanner.tsx');
 const pulse=app.split('const solisConfirmedSeen=')[1].split('const [islandAiMode')[0];
 assert.match(pulse,/financialDataStatus!=='ready'/);assert.match(pulse,/baseline.scope!==warmScope/);assert.match(pulse,/!settings.privacyMode&&!solisReduced/);assert.match(pulse,/familyId&&!isOfflineMode/);
 assert.doesNotMatch(pulse,/saveTransaction|updateItems|setTransactions|Math\.random/);
 assert.match(budget,/consumedLedgerPulse.current===solisConfirmedPulse.id/);
 assert.match(pulse,/consumeSolisConfirmedPulse=React.useCallback/);assert.doesNotMatch(pulse,/setTimeout/);
 assert.match(budget,/onSolisPulseConsumed\?\.\(solisConfirmedPulse.id\)/);
 const row=read('components/TerraTransactionRow.tsx');
 assert.match(row,/event.target===row&&event.animationName==='solis-row-ack'/);
 assert.match(row,/row.addEventListener\('animationend',finish\);row.addEventListener\('animationcancel',finish\)/);
 assert.match(budget,/onSolisPulseEnd=\{finishLedgerPulse\}/);
 assert.match(row,/setTimeout\(\(\)=>onSolisPulseEnd\(tx.id\),5000\)/);
 assert.match(budget,/remaining=new Set\(\[\.\.\.previous\]\.filter\(id=>visibleIds.has\(id\)\)\)/);
 assert.match(css,/solis-row-ack \.65s/);assert.match(css,/solis-sub-in \.38s/);
 assert.match(photo,/\{busy&&<div className="solis-ocr-progress"/);
 assert.match(scanner,/phase==='camera'&&<span className="warm-scanner-line"/);
});

test('Operations heading belongs to a hub entry; limit motion uses the same real width at both motion preferences',()=>{
 const app=read('App.tsx'),hook=read('hooks/useSolisFamilyEntry.ts'),css=read('components/solisOperations.css'),panel=read('components/BudgetPlanningPanel.tsx'),rail=read('components/CategoryShareRail.tsx');
 assert.match(app,/solisRoute\.hub==='operations'\|\|\(solisRoute\.hub==='finance'&&solisRoute\.section!=='dashboard'\)\)\&&familyMotionEntry\.parentMotion/);
 assert.match(hook,/routeAnimation\.stagger&&target\.matches\('[^']*\.solis-operations-heading/);
 assert.match(css,/\[data-solis-hub=operations\].*\[data-solis-stagger-enter=true\].*\.solis-operations-heading\{animation:solis-card-in \.52s cubic-bezier\(\.16,1,\.3,1\) 18ms backwards;/);
 assert.match(css,/\[data-solis-operations-view=limits\].*\[data-category-share-fill\]\{transition:width \.76s cubic-bezier\(\.16,1,\.3,1\)/);
 assert.match(css,/html\[data-warm-reduced-motion=true\] \[data-solis-operations-view=limits\].*transition:none!important/);
 assert.match(panel,/!settings\.privacyMode&&<CategoryShareRail percent=\{state\.barWidth\}/);assert.match(rail,/width:percent\+'%'/);
});

test('Import review immediately drops its live contents at logical close; the decorative exit carries no statement',()=>{
 const gate=read('components/SolisImportReviewMotion.tsx'),component=read('components/ImportModal.tsx');
 assert.match(component,/<SolisImportReviewMotion>\{motionRoot=><ImportReviewLive/);
 assert.match(gate,/return present\?children\(root\):reduced\?null:createPortal\(<div ref=\{empty\}/);
 assert.doesNotMatch(gate,/\.textContent|\.innerHTML|cloneNode|preview\[|item\.amount|\.note\b/);
 assert.match(gate,/if\(!snap\|\|!surface\|\|!layer\|\|reduced\|\|document.hidden\)/);
});
