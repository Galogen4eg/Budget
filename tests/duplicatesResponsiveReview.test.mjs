import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../components/DuplicatesModal.tsx',import.meta.url),'utf8');

test('candidate review does not invent an original record',()=>{
 assert.doesNotMatch(source,/>Оригинал</);
 assert.match(source,/Запись для сравнения/);
});
test('deletion requires an independent confirmation after manual selection',()=>{
 assert.match(source,/const \[deleteReview,setDeleteReview\]=useState<BulkDeleteReview\|null>\(null\)/);
 assert.match(source,/if\(!deleteReview\)\{try\{setDeleteReview\(onPrepareDelete/);
 assert.match(source,/await deleteReview.commit\(\)/);
 assert.match(source,/Подтвердить удаление/);
 assert.match(source,/selectedToDelete\.size/);
});
test('candidate selection is keyboard accessible and never preselected',()=>{
 assert.match(source,/useState<Set<string>>\(new Set\(\)\)/);
 assert.match(source,/aria-pressed=\{isSelected\}/);
 assert.match(source,/aria-label=\{\x60Выбрать для удаления/);
});
test('ignore action reports failure and waits for saved settings',()=>{
 assert.match(source,/await onIgnore\(pairs\)/);
 assert.match(source,/toast\.error\(/);
 assert.match(source,/isIgnoring/);
});
test('mobile review provides visible focus, non-clipped descriptions and reachable buttons',()=>{
 assert.match(source,/min-h-\[44px\]/);
 assert.match(source,/break-words/);
 assert.match(source,/focus-visible:ring-2/);
 assert.match(source,/safe-area-inset-bottom/);
});

test('iteration 67: ignoring a group hides it after persistence confirms',()=>{
 assert.match(source,/await onIgnore\(pairs\)/);
 assert.match(source,/setLocallyIgnoredPairs\(previous => new Set\(\[\.\.\.previous, \.\.\.pairs\]\)\)/);
 assert.match(source,/!locallyIgnoredPairs\.has\(pairKey\)/);
});
test('iteration 67: mistaken duplicate selection can be cleared without deleting anything',()=>{
 assert.match(source,/Снять выбор/);
 assert.match(source,/setSelectedToDelete\(new Set\(\)\)/);
 assert.match(source,/if\(!deleteReview\)\{try\{setDeleteReview\(onPrepareDelete/);
 assert.match(source,/await deleteReview.commit\(\)/);
});

test('conditional cancel and clear actions transfer focus before unmounting',()=>{
 assert.match(source,/const closeButtonRef=React\.useRef<HTMLButtonElement>\(null\)/);
 assert.match(source,/const focusReviewClose=\(\)=>closeButtonRef\.current\?\.focus\(\{preventScroll:true\}\)/);
 assert.match(source,/<TerraCloseButton\b[^>]*ref=\{closeButtonRef\}[^>]*label="Закрыть проверку дублей"/);
 const shared=readFileSync(new URL('../components/TerraIconButton.tsx',import.meta.url),'utf8');
 assert.match(shared,/<TerraIconButton\s+\{\.\.\.props\}\s+ref=\{ref\}\s+label=\{label\}/);
 assert.match(shared,/<button\s+\{\.\.\.props\}\s+ref=\{ref\}\s+type=\{type\}\s+title=\{title\}\s+aria-label=\{label\}/);
 assert.match(source,/onClick=\{\(\)=>cancelDeleteReview\(true\)\}/);
 assert.match(source,/disabled=\{deleting\|\|isIgnoring\} onClick=\{\(\)=>cancelDeleteReview\(false\)\}/);
 assert.match(source,/focusReviewClose\(\);if\(clear\)setSelectedToDelete\(new Set\(\)\);setIsConfirmingDelete\(false\)/);
});

test('either bank ID can be retained; raw bank description and ID are visible',()=>{
 assert.match(source,/group\.items\.map\(item =>/);
 assert.doesNotMatch(source,/group\.items\.slice\(1\)\.map/);
 assert.match(source,/\{item\.rawNote\}/);
 assert.match(source,/ID: \{item\.id\}/);
 assert.match(source,/isDuplicateSelectionSafe\(duplicateGroups,newSet\)/);
 assert.match(source,/isDuplicateSelectionSafe\(duplicateGroups,selectedToDelete\)/);
});
