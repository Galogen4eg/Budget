import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('both category pickers share a scrubbed motion visit and keyboard ownership only while live',()=>{
 for(const layout of ['Mobile','Desktop']){
  const s=read('components/'+layout+'CategoryPickerModal.tsx');
  assert.match(s,/<SolisModalVisit>\{phase=>/);assert.match(s,/const isOpen=requested&&phase\.present;/);
  assert.match(s,/useSolisModalMotion\(isOpen,phase\.onMotionExit,panelRef\)/);
  assert.match(s,/\{\.\.\.\(isOpen\?surface:\{\}\)\} role=\{isOpen\?'dialog':undefined\}/);
  assert.match(s,/data-solis-picker-present=\{isOpen\?'true':'false'\} aria-hidden=\{!isOpen\|\|undefined\}/);
  assert.match(s,/useModalBackHandler\(isOpen, requestClose\);/);assert.match(s,/useModalSurface\(requestClose,\{enabled:isOpen,/);
  assert.match(s,/initial=\{reduced\?false:pose.closedPose\} animate=\{pose.panel\}/);
  assert.match(s,/onClick=\{\(e\) => e.stopPropagation\(\)\}\s*>\s*\{isOpen&&<>/);
  assert.match(s,/transition=\{reduced\?\{duration:0\}:\{duration:\.25,ease:'easeInOut'\}\}/);
 }
 const tx=read('components/AddTransactionModal.tsx');assert.match(tx,/DesktopCategoryPickerModal key="desktop-category-picker"/);assert.match(tx,/MobileCategoryPickerModal key="mobile-category-picker"/);
});

test('adaptive category router owns the closing picker on both budget and overview',()=>{
 const router=read('components/CategoriesModal.tsx');
 assert.match(router,/useBodyScrollLock\(isOpen\)/);
 assert.match(router,/<AnimatePresence>\{isOpen&&<Picker/);
 assert.match(router,/key=\{isDesktop\?'desktop-category-picker':'mobile-category-picker'\}/);
 assert.doesNotMatch(router,/if\s*\(!isOpen\)\s*return null/);
 for(const p of ['TerraOverview.tsx','TerraBudget.tsx']){
  const content=read('components/'+p);
  assert.match(content,p==='TerraOverview.tsx'?/<CategoriesModal\s+isOpen=\{personalHistoryKnown&&isCatModalOpen\}/:/<CategoriesModal\s+isOpen=\{isCatModalOpen\}/);
  assert.doesNotMatch(content,/\{isCatModalOpen\s*&&\s*\(\s*<CategoriesModal/);
 }
});
