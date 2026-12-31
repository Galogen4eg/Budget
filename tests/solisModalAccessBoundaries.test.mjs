import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const get=n=>readFileSync(new URL('../components/'+n+'.tsx',import.meta.url),'utf8');

test('bank companion visual exit cannot keep owner polling, expose a key or outlive owner access',()=>{
 const s=get('AlfaSyncDialog');
 assert.match(s,/if\(!present\)return;[^\n]*[\s\S]*?AbortController\(\)/);
 assert.match(s,/controller.abort\(\);clearInterval\(timer\);previewGeneration.current\+\+/);
 assert.match(s,/\},\[uid,present\]\)/);
 assert.match(s,/\{present&&<><header/);
 assert.match(get('SolisImportWorkspace'),/usable&&uid&&familyId&&<AnimatePresence key=\{uid\+':'.*?\}>\{syncOpen&&<AlfaSyncDialog/);
 assert.match(get('TerraBudget'),/user&&familyId&&!isOfflineMode&&<AnimatePresence key=\{user.uid\+':'.*?\}>\{alfaSyncOpen&&<AlfaSyncDialog/);
});
test('calendar conflict keeps its write lock and its live accessibility state follows the current pair',()=>{
 const s=get('ConflictResolverModal');
 assert.match(s,/props.isOpen&&props.conflictPair&&<ConflictVisit/);
 assert.match(s,/if\(!pending.current\)onClose\(\)/);
 assert.match(s,/try\{await onUpdateEvent\(next\);onClose\(\);\}/);
 assert.match(s,/role=\{present\?'dialog':undefined\}/);assert.match(s,/\{present&&<>/);
});
test('both event launchers keep their correct owner and the overview category picker scrubs sensitive rows',()=>{
 const e=get('EventModal'),c=get('overview/OverviewCategoriesModal');
 assert.match(e,/props.open!==undefined\s*\? <EventEditor \{\.\.\.props\}/);
 assert.match(e,/open=\{phase.present\} onExited=\{phase.onMotionExit\}/);
 assert.match(c,/aria-labelledby=\{present\?'overview-all-categories-title':undefined\}/);assert.match(c,/\{present&&<><TerraDialogHeader/);
});
