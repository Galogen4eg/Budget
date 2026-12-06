import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('each category share and limit variant uses the same canonical visual rail, hidden in privacy',()=>{
 const rail=read('components/CategoryShareRail.tsx');
 for(const [path,guard] of [
  ['components/TerraOverview.tsx','!settings.privacyMode&&<CategoryShareRail'],
  ['components/TerraBudget.tsx','!settings.privacyMode&&<CategoryShareRail'],
  ['components/overview/OverviewCategoriesModal.tsx','!privacyMode&&<span className="w-full"><CategoryShareRail'],
  ['components/BudgetPlanningPanel.tsx','!settings.privacyMode&&<CategoryShareRail']
 ]){
  const s=read(path);
  assert.ok(s.includes(guard),path+' must reuse the private-safe shared rail');
  assert.doesNotMatch(s,/data-category-share-track|data-category-share-fill|data-category-limit-percent/);
 }
 assert.equal((rail.match(/data-category-share-track\b/g)||[]).length,1);
 assert.equal((rail.match(/data-category-share-fill\b/g)||[]).length,1);
 assert.match(rail,/flex min-w-0 items-center gap-2/);
 assert.match(rail,/shrink-0 min-w-\[3\.5em\] text-right whitespace-nowrap/);
 assert.match(rail,/aria-valuenow=\{limit\?percent:undefined\}/);
});
test('UX contract and focused audit are present, separate from ordinary release gates',()=>{
 const doc=read('docs/ui-design-contract.md');
 for(let i=17;i<=25;i++)assert.ok(doc.includes('VA-'+i),'missing VA-'+i);
 const workflow=read('.github/workflows/budget-ux-system-audit.yml');
 assert.match(workflow,/workflow_dispatch:/);
 assert.match(workflow,/--ux-system-audit --populated/);
 assert.match(workflow,/node scripts\/auditUiSystem\.mjs/);
 assert.match(workflow,/artifacts\/ux-system\//);
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/await runUxSystemAudit\(/);
});
