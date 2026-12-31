import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=n=>readFileSync(new URL('../components/'+n+'.tsx',import.meta.url),'utf8');

test('settings carries the same independent modal channels without replacing its existing generation-safe owner',()=>{
 const s=source('SettingsModal');
 assert.match(s,/panelMotion.start\(panel,solisDialogPanelTransition\)/);
 assert.match(s,/backdropMotion.start\(backdrop,solisDialogScrimTransition\)/);
 assert.match(s,/presenceGeneration.current/);
});
test('all shared nested settings editor openers retain a visual exit; the inclusive form stops being accessible before that exit',()=>{
 const s=source('SettingsEditors');
 assert.match(s,/<AnimatePresence>\{open&&<SettingsEditorDialog/);
 assert.match(s,/useSolisModalMotion\(present,onMotionExit,surface.ref\)/);
 assert.match(s,/aria-label=\{present\?title:undefined\}/);assert.match(s,/\{present&&<><TerraDialogHeader>/);
 assert.match(source('CategoriesSettings'),/<AnimatePresence>\{catDraft&&<SettingsEditorDialog/);
 assert.match(source('CategoriesSettings'),/<AnimatePresence>\{ruleDraft&&<SettingsEditorDialog/);
 assert.match(source('MembersSettingsSection'),/<AnimatePresence>\{selectedMember && \(/);
});

test('history export/delete period dialogs have a real presence owner',()=>{
 const source=readFileSync(new URL('../components/BudgetSettingsSection.tsx',import.meta.url),'utf8');
 assert.match(source,/<AnimatePresence>\{dataAction&&\(dataAction==='export'\|\|!hideUnscopedHistoryActions\)&&<SettingsEditorDialog key=\{dataAction\}/);
 assert.match(source,/<\/section><\/SettingsEditorDialog>\}<\/AnimatePresence>/);
});
