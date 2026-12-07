import assert from 'node:assert/strict';
import test from 'node:test';
import * as scope from '../scripts/ciDevelopmentScope.mjs';
const paths=['.qa/release-plan.json','.qa/navigation-impact.json','components/FamilyPlansDesktop.tsx','tests/plansCalendarUi.test.mjs'];
test('scoped UI runs common and mapped tests, not unrelated full unit suite',()=>{
 const selected=scope.selectedUnitTests(paths,'ui-development','overview,plans');
 for(const name of ['plansCalendarUi','overviewResponsiveUi','terraModalContract','uxSystemRules'])assert.ok(selected.includes('tests/'+name+'.test.mjs'),name);
 assert.ok(!selected.includes('tests/shoppingResponsiveUi.test.mjs'));
 assert.ok(!selected.includes('tests/budgetResponsiveUi.test.mjs'));
 assert.throws(()=>scope.selectedUnitTests([...paths,'tests/budgetFinancialMath.test.mjs'],'ui-development','overview,plans'));
 assert.throws(()=>scope.selectedUnitTests(paths,'ui-development','bad'));
 assert.deepEqual(scope.selectedUnitTests(paths,'full','overview,plans'),[]);
});
test('local non-financial navigation defers extended financial prerequisites and redundant inventory',()=>{
 const plan=scope.navigationDevelopmentOptions('ui-development','overview,plans');
 assert.equal(plan.reduced,true);
 assert.equal(plan.financialPrerequisites,false);
 for(const width of [320,360,430,1024]){
  assert.ok(plan.extraLightViewports.some(v=>v[0]===width));
  assert.ok(plan.extraDarkViewports.some(v=>v[0]===width));
 }
 assert.ok(plan.extraLightViewports.length<7);
});
test('financial UI keeps financial prerequisites, full and invalid profiles fail closed',()=>{
 assert.equal(scope.navigationDevelopmentOptions('ui-development','overview,budget').financialPrerequisites,true);
 for(const [profile,selection] of [['full','overview,plans'],['unknown','overview,plans'],['ui-development','all'],['ui-development','bad'],['ui-development','overview,overview'],[undefined,'overview,plans']]){
  const plan=scope.navigationDevelopmentOptions(profile,selection);
  assert.equal(plan.reduced,false);
  assert.equal(plan.financialPrerequisites,true);
  assert.equal(plan.extraLightViewports.length,7);
  assert.equal(plan.extraDarkViewports.length,7);
 }
});
