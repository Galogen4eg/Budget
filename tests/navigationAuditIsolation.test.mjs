import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('production and emulator reuse navigation actions',()=>{
 for(const path of ['tests/productionNavigation.mjs','tests/fullApplicationCrudBrowser.mjs'])assert.match(read(path),/import \{runNavigationAudit\} from '\.\/navigationAudit\.mjs'/);
});
test('emulator navigation is a separate isolated CI run',()=>{
 assert.match(read('.github/workflows/budget-firestore-crud.yml'),/--project demo-budget --only auth,firestore[^\n]+--navigation/);
 const suite=read('tests/fullApplicationCrudBrowser.mjs');
 assert.ok(suite.indexOf('Requires isolated auth and Firestore emulators')<suite.indexOf('await runNavigationAudit'));
 assert.match(suite,/return allowed\?route\.continue\(\):route\.abort\(\)/);
});

test('budget calendar audit selects accessible native date buttons',()=>{
 const audit=read('tests/navigationAudit.mjs');
 const scenario=audit.split("buttonScenario('BUD-04-select-calendar-day'")[1]?.split("buttonScenario('BUD-05-day-details'")[0]??'';
 assert.ok(scenario.includes("calendar.getByRole('button',{name:/^Выбрать /}).and(calendar.locator('button[data-budget-date-button][aria-pressed=\"false\"]:enabled'))"));
 assert.ok(scenario.includes("clickPressed(button(calendar,selected))"));
 assert.ok(scenario.includes("getAttribute('aria-pressed')==='true'"));
 assert.equal((read('components/TerraBudget.tsx').match(/<button type="button" data-budget-date-button\s+key=/g)||[]).length,2);
});
