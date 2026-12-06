import assert from 'node:assert/strict';
import test from 'node:test';
import {selectBudgetCiScope,selectedUnitTests,expectedEmulatorResults} from '../scripts/ciDevelopmentScope.mjs';
const plan='.qa/release-plan.json',handoff='.qa/navigation-impact.json';
const base={eventName:'pull_request',draft:true};
const infra={valid:true,kind:'infrastructure',productRelease:false,depth:'full'};
const dev={valid:true,kind:'development',productRelease:false,depth:'related'};
const product={valid:true,kind:'product',productRelease:true,depth:'related'};
const unitPaths=[plan,'tests/budgetPackageC.test.mjs','tests/duplicatesResponsiveReview.test.mjs'];
const uiPaths=[plan,handoff,'components/TerraOverview.tsx','tests/overviewResponsiveUi.test.mjs'];
const impact={verified:true,selection:'overview,budget'};
const select=extra=>selectBudgetCiScope({...base,...extra});
test('draft CSS only retains fast; final release and main always full',()=>{
 assert.equal(select({paths:['index.css']}),'fast');
 assert.equal(select({paths:['index.css'],draft:false}),'full');
 for(const eventName of ['push','workflow_dispatch','workflow_call',''])assert.equal(select({paths:['index.css'],eventName}),'full');
});
test('reviewed unit-only development selects exact changed tests',()=>{
 const profile=select({paths:unitPaths,release:infra});
 assert.equal(profile,'unit-development');
 assert.deepEqual(selectedUnitTests(unitPaths,profile),unitPaths.slice(1));
 assert.throws(()=>selectedUnitTests([...unitPaths,'tests/ciWorkflowGuard.test.mjs'],profile));
});
test('verified local UI development retains navigation and geometry',()=>{
 assert.equal(select({paths:uiPaths,release:dev,impact}),'ui-development');
 assert.deepEqual(expectedEmulatorResults('ui-development'),{persistence:'skipped',transaction:'skipped',modules:'skipped',navigation:'success',geometry:'success'});
});
test('missing or stale handoff, unknown selection, and full risk fail closed',()=>{
 for(const extra of [{impact:null},{impact:{verified:false,selection:'all'}},{impact:{verified:true,selection:'bad'}},{release:{...dev,valid:false}},{release:{...dev,depth:'full'}},{paths:null}])assert.equal(select({paths:uiPaths,release:dev,impact,...extra}),'full');
});
test('financial, shared, unknown and acceptance gate changes cannot use unit-only mode',()=>{
 for(const path of ['utils/db.ts','firestore.rules','tests/fullApplicationCrudBrowser.mjs','tests/ciWorkflowGuard.test.mjs','tests/budgetFinancialMath.test.mjs','.github/workflows/budget-ci.yml','some.css'])assert.equal(select({paths:[...unitPaths,path],release:infra}),'full',path);
});
test('product release and non-draft PR always require full, even with exact local handoff',()=>{
 assert.equal(select({paths:uiPaths,release:product,impact}),'full');
 assert.equal(select({paths:uiPaths,release:dev,impact,draft:false}),'full');
 assert.equal(select({paths:unitPaths,release:infra,draft:false}),'full');
});
test('all emulator outcomes are explicit, unknown profile fails',()=>{
 assert.deepEqual(expectedEmulatorResults('full'),{persistence:'success',transaction:'success',modules:'success',navigation:'success',geometry:'success'});
 assert.deepEqual(expectedEmulatorResults('unit-development'),{persistence:'skipped',transaction:'skipped',modules:'skipped',navigation:'skipped',geometry:'skipped'});
 assert.deepEqual(expectedEmulatorResults('fast'),{persistence:'skipped',transaction:'skipped',modules:'skipped',navigation:'skipped',geometry:'success'});
 assert.throws(()=>expectedEmulatorResults('unexpected'));
});
