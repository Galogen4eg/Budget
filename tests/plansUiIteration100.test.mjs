import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../components/'+name+'.tsx',import.meta.url),'utf8');
test('plans keep page scroll and bound only the desktop inspector',()=>{
 const root=read('FamilyPlans');
 const desktop=read('FamilyPlansDesktop');
 assert.match(root,/overflow-y-auto overscroll-y-contain touch-pan-y/);
 assert.doesNotMatch(root,/lg:overflow-hidden/);
 assert.doesNotMatch(read('FamilyPlansMobile'),/overflow-y-auto/);
 assert.match(desktop,/data-testid="plans-inspector-scroll"/);
 const css=readFileSync(new URL('../public/terra-ui.css',import.meta.url),'utf8');
 const bounded=css.slice(css.indexOf('@media(min-width:1200px){',css.indexOf('/* Terra P2 density contract')));
 assert.match(bounded,/\.terra-plans-inspector-lane\{[^}]*contain:size/);
 assert.match(bounded,/\.terra-plans-inspector-scroll\{[^}]*overflow-y:auto/);
 assert.match(desktop,/grid grid-cols-7 gap-2 min-w-0/);
});
test('plans retain event actions and distinguish selected day from today',()=>{
 const desktop=read('FamilyPlansDesktop');
 const mobile=read('FamilyPlansMobile');
 for(const source of [desktop,mobile]){
  assert.match(source,/<select aria-label="Вид календаря" value=\{viewMode\}/);
  assert.match(source,/<option value="day">День<\/option>/);
  assert.match(source,/aria-label=\{\x60Открыть событие:/);
  assert.match(source,/onOpenEvent/);
  assert.match(source,/onSendToTelegram/);
 }
 assert.doesNotMatch(desktop,/evt.time \|\| '10:00'/);
 assert.match(desktop,/События дня/);
});
test('agenda remains collapsible and editor retains bounded native scroll',()=>{
 const agenda=read('FamilyAgendaPanel');
 assert.match(agenda,/const panelOpen=expanded/);
 assert.match(agenda,/aria-expanded=\{panelOpen\}/);
 assert.match(agenda,/onToggleTask\(event\)/);
 const editor=read('EventModal');
 assert.match(editor,/<TerraDialogBody\b[^>]*ref=\{eventScrollRef\}[^>]*className="[^"]*\bcustom-scrollbar\b[^"]*\btouch-pan-y\b[^"]*"/);
 const parts=read('TerraDialogParts');
 assert.match(parts,/React\.forwardRef<HTMLDivElement,BodyProps>/);
 assert.match(parts,/<div\b[^>]*ref=\{ref\}[^>]*data-terra-dialog-body/);
 assert.match(parts,/terra-dialog-body flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-y-contain/);
 assert.match(parts,/\bclassName\]\.filter\(Boolean\)\.join\(' '\)/);
});
