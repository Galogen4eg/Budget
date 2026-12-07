import assert from 'node:assert/strict';
import test from 'node:test';
import {selectBudgetCiScope,selectedUnitTests,expectedEmulatorResults,expectedRulesResult,geometrySections} from '../scripts/ciDevelopmentScope.mjs';
const plan='.qa/release-plan.json',handoff='.qa/navigation-impact.json';
const base={eventName:'pull_request',draft:true};
const infra={valid:true,kind:'infrastructure',productRelease:false,depth:'full'};
const dev={valid:true,kind:'development',productRelease:false,depth:'related'};
const product={valid:true,kind:'product',productRelease:true,depth:'related'};
const unitPaths=[plan,'tests/budgetPackageC.test.mjs','tests/duplicatesResponsiveReview.test.mjs'];
const uiPaths=[plan,handoff,'components/TerraOverview.tsx','tests/overviewResponsiveUi.test.mjs'];
const impact={verified:true,selection:'overview'};
const presentation={verified:true,sections:['overview']};
const select=extra=>selectBudgetCiScope({...base,...extra});
test('global CSS, manual validation and main fail closed',()=>{
 assert.equal(select({paths:['index.css']}),'full');
 for(const eventName of ['push','workflow_dispatch','workflow_call',''])assert.equal(select({paths:uiPaths,release:product,impact,presentation,eventName}),'full');
});
test('reviewed unit-only development selects exact changed tests',()=>{
 const profile=select({paths:unitPaths,release:infra});
 assert.equal(profile,'unit-development');
 assert.deepEqual(selectedUnitTests(unitPaths,profile),unitPaths.slice(1));
 assert.throws(()=>selectedUnitTests([...unitPaths,'tests/ciWorkflowGuard.test.mjs'],profile));
 assert.equal(select({paths:unitPaths,release:infra,draft:false}),'full');
});
test('local presentation is not promoted to full merely because of release version or ready status',()=>{
 for(const release of [dev,product])for(const draft of [true,false])assert.equal(select({paths:uiPaths,release,impact,presentation,draft}),'ui-local');
 assert.deepEqual(expectedEmulatorResults('ui-local','overview'),{persistence:'skipped',transaction:'skipped',modules:'skipped',navigation:'success',geometry:'success'});
 assert.equal(expectedRulesResult('ui-local'),'skipped');
 assert.deepEqual(geometrySections('ui-local','overview'),['overview']);
});
test('behavioral UI changes retain functional and security checks, narrow only UI journeys',()=>{
 for(const release of [dev,product])assert.equal(select({paths:uiPaths,release,impact:{verified:true,selection:'overview,budget'}}),'ui-related');
 assert.deepEqual(expectedEmulatorResults('ui-related','overview,budget'),{persistence:'success',transaction:'success',modules:'success',navigation:'success',geometry:'success'});
 assert.equal(expectedRulesResult('ui-related'),'success');
 assert.equal(expectedEmulatorResults('ui-local','chat').geometry,'skipped');
 assert.equal(expectedEmulatorResults('ui-related','plans').geometry,'skipped');
});
test('missing or stale scope, all sections, systemic risk and unknown files fail closed',()=>{
 for(const extra of [{impact:null},{impact:{verified:false,selection:'all'}},{impact:{verified:true,selection:'all'}},{impact:{verified:true,selection:'bad'}},{release:{...dev,valid:false}},{release:{...dev,depth:'full'}},{paths:null}])assert.equal(select({paths:uiPaths,release:product,impact,presentation,...extra}),'full');
 assert.equal(select({paths:uiPaths,release:product,impact,presentation:{verified:true,sections:['budget']}}),'ui-related');
 for(const path of ['utils/db.ts','firestore.rules','tests/fullApplicationCrudBrowser.mjs','tests/ciWorkflowGuard.test.mjs','tests/budgetFinancialMath.test.mjs','.github/workflows/budget-ci.yml','some.css'])assert.equal(select({paths:[...unitPaths,path],release:infra}),'full',path);
});
test('all emulator and rules outcomes are explicit, invalid profile/selection fails',()=>{
 assert.deepEqual(expectedEmulatorResults('full'),{persistence:'success',transaction:'success',modules:'success',navigation:'success',geometry:'success'});
 assert.deepEqual(expectedEmulatorResults('unit-development'),{persistence:'skipped',transaction:'skipped',modules:'skipped',navigation:'skipped',geometry:'skipped'});
 assert.equal(expectedRulesResult('full'),'success');assert.equal(expectedRulesResult('unit-development'),'skipped');
 assert.throws(()=>expectedEmulatorResults('unexpected'));assert.throws(()=>expectedEmulatorResults('ui-local','all'));assert.throws(()=>expectedRulesResult('unexpected'));
});
