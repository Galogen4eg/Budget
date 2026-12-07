import assert from 'node:assert/strict';
import test from 'node:test';
import * as scope from '../scripts/ciDevelopmentScope.mjs';
test('local visual scope defers unrelated mutations and preserves the responsive UI matrix',()=>{
 const plan=scope.navigationDevelopmentOptions('ui-local','overview');
 assert.equal(plan.reduced,true);assert.equal(plan.financialPrerequisites,false);
 for(const width of [320,360,430,768,1024,1920])for(const cases of [plan.extraLightViewports,plan.extraDarkViewports])assert.ok(cases.some(v=>v[0]===width));
 assert.deepEqual(scope.geometrySections('ui-local','overview'),['overview']);
 assert.deepEqual(scope.geometrySections('ui-local','plans'),[]);
 assert.deepEqual(scope.selectedUnitTests([],'ui-local'),[]); // all unit tests run in CI, not a reduced list
});
test('related financial UI retains mutation prerequisites, full and invalid profiles fail closed',()=>{
 assert.equal(scope.navigationDevelopmentOptions('ui-related','overview,budget').financialPrerequisites,true);
 assert.equal(scope.navigationDevelopmentOptions('ui-related','overview,plans').financialPrerequisites,true);
 assert.equal(scope.navigationDevelopmentOptions('ui-related','chat').financialPrerequisites,false);
 for(const [profile,selection] of [['full','overview,plans'],['unknown','overview,plans'],['ui-local','all'],['ui-local','bad'],['ui-local','overview,overview'],[undefined,'overview,plans']]){
  const plan=scope.navigationDevelopmentOptions(profile,selection);
  assert.equal(plan.reduced,false);assert.equal(plan.financialPrerequisites,true);
 }
 assert.deepEqual(scope.geometrySections('full','overview'),['overview','budget']);
});
