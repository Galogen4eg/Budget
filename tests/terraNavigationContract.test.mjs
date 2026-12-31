import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('mobile month picker is anchored in the summary after the shared header',()=>{
 const s=read('components/TerraBudget.tsx'),picker=read('components/TerraPeriodControls.tsx');
 const p=s.indexOf('testId="budget-month-selector"'),end=s.indexOf('{renderMemberFilter()}',p);
 assert.ok(p>s.indexOf('<TerraMobileHeader')&&end>p);
 const block=s.slice(p,end);
 assert.match(block,/controlsId="budget-month-controls"/);
 assert.match(picker,/aria-controls=\{controlsId\}/);
 assert.match(picker,/id=\{controlsId\}/);
 assert.match(picker,/terra-editorial-month-selector/);
 assert.doesNotMatch(picker,/fixed inset-0|absolute top-full/);
});
test('reserve and service exit controls are named and real',()=>{
 assert.match(read('components/ReserveDetailsModal.tsx'),/role=\{active\?'dialog':undefined\} aria-modal=\{active\?'true':undefined\} aria-labelledby=\{active\?'terra-reserve-heading':undefined\}/);
 assert.match(read('components/DebtSnowball.tsx'),/<span>Все сервисы<\/span>/);
 assert.doesNotMatch(read('components/DebtSnowball.tsx'),/Обновлено в \{currentTimeSync\}/);
});
test('shopping shortcut and task creation share accessible labels across layouts',()=>{
 const overview=read('components/TerraOverview.tsx');
 assert.equal((overview.match(/<QuickShoppingWidget\b/g)||[]).length,2);
 assert.match(read('components/QuickShoppingWidget.tsx'),/aria-label="Открыть все покупки"/);
 const agenda=read('components/FamilyAgendaPanel.tsx');
 assert.equal((agenda.match(/aria-label="Создать задачу"/g)||[]).length,1);
 assert.match(agenda,/<details data-testid="plans-agenda-actions"/);
 assert.match(agenda,/onOpenEvent\(null,\{kind:'task',date:today\}\)/);
});
