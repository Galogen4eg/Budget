import test from 'node:test';
import assert from 'node:assert/strict';
import {IMPACT_PATH,navigationImpact,parseNavigationSections,navigationAuditSection,expectedModalPointerSamples} from '../scripts/navigationImpact.mjs';
import {RELEASE_PLAN_PATH} from '../scripts/releasePolicy.mjs';
const decide=(changed,handoff,eventName='pull_request',release={valid:true,depth:'focused'})=>navigationImpact({eventName,paths:[...changed,IMPACT_PATH,RELEASE_PLAN_PATH],handoff,release});
const handoff=(changedPaths,directSections,regressionSections=[])=>({version:1,risk:'local-ui',changedPaths,directSections,regressionSections,rationale:'BL identified direct and related controls; QA verifies exact diff',acceptance:['Both themes and desktop/mobile controls']});
test('chat local presentation selects chat and no unrelated navigation suites',()=>{
 const paths=['components/FamilyChat.tsx'];
 assert.equal(decide(paths,handoff(paths,['chat'])).selection,'chat');
});
test('plans and shopping require their overview entry-point regression',()=>{
 const paths=['components/FamilyPlansMobile.tsx','components/ShoppingListDesktop.tsx'];
 assert.equal(decide(paths,handoff(paths,['plans','shopping'],['overview'])).selection,'overview,plans,shopping');
 assert.equal(decide(paths,handoff(paths,['plans','shopping'])).selection,'all');
});
test('shared, unknown, missing, stale or nonlocal impacts fail closed',()=>{
 const paths=['components/FamilyChat.tsx'];
 for(const changed of ['public/terra-ui.css','contexts/DataContext.tsx','components/SettingsModal.tsx','package.json','tests/terraV2PilotBrowser.mjs']){
  assert.equal(decide([changed],handoff([changed],['chat'])).selection,'all');
 }
 assert.equal(decide(paths,handoff(['components/FamilyPlans.tsx'],['chat'])).selection,'all');
 assert.equal(decide(paths,null).selection,'all');
 assert.equal(decide(paths,{...handoff(paths,['chat']),risk:'data'}).selection,'all');
 assert.equal(decide(paths,handoff(paths,['chat']),'workflow_dispatch').selection,'all');
 assert.equal(navigationImpact({eventName:'pull_request',paths,handoff:handoff(paths,['chat'])}).selection,'all');
 assert.equal(navigationImpact({eventName:'pull_request',paths:null,handoff:null}).selection,'all');
});
test('QA can widen; scenario ids and pointer counts follow actual sections',()=>{
 const paths=['components/FamilyChat.tsx'];
 assert.equal(decide(paths,handoff(paths,['chat'],['settings'])).selection,'chat,settings');
 assert.deepEqual(parseNavigationSections('chat,settings'),['chat','settings']);
 assert.throws(()=>parseNavigationSections(''),/Invalid/);
 assert.throws(()=>parseNavigationSections('chat,chat'),/Invalid/);
 assert.throws(()=>parseNavigationSections('fake'),/Invalid/);
 assert.equal(expectedModalPointerSamples(parseNavigationSections('all')),18);
 assert.equal(expectedModalPointerSamples(['chat']),0);
 assert.equal(expectedModalPointerSamples(['overview']),16);
 assert.equal(expectedModalPointerSamples(['settings']),2);
 for(const [id,section] of [['NAV-chat','chat'],['MATRIX-NAV-shopping','shopping'],['BUTTON-NAV-01-sidebar-toggle','global'],['BUTTON-CHT-01-create-topic-unavailable','chat'],['SVC-wallet','services'],['BUTTON-SRV-04-wallet-editor-cancel','services'],['GLOBAL-AI-open-close','overview'],['SET-telegram-dark','settings'],['OVR-periods','overview'],['BUD-months-and-editor-cancel','budget'],['PLN-views-calendar-and-editor','plans'],['SHP-quick-lists-and-repeat','shopping']])assert.equal(navigationAuditSection(id),section);
 assert.throws(()=>navigationAuditSection('UNKNOWN'),/Unmapped/);
});

test('release risk overrides an otherwise valid local navigation handoff',()=>{
 const paths=['components/FamilyChat.tsx'],bl=handoff(paths,['chat']);
 assert.equal(decide(paths,bl,'pull_request',{valid:true,depth:'full'}).selection,'all');
 assert.equal(decide(paths,bl,'pull_request',{valid:false,depth:'focused'}).selection,'all');
 assert.equal(decide(paths,bl,'pull_request',{valid:true,depth:'related'}).selection,'chat');
 assert.equal(navigationImpact({eventName:'pull_request',paths:[...paths,IMPACT_PATH,RELEASE_PLAN_PATH,'package.json'],handoff:bl,release:{valid:true,depth:'focused'},versionOnly:true}).selection,'chat');
 assert.equal(navigationImpact({eventName:'pull_request',paths:[...paths,IMPACT_PATH,RELEASE_PLAN_PATH,'package.json'],handoff:bl,release:{valid:true,depth:'focused'},versionOnly:false}).selection,'all');
});

test('verified local presentation plus its reviewed unit tests remains scoped',()=>{
 const paths=['components/TerraOverview.tsx','tests/overviewResponsiveUi.test.mjs'];
 const result=decide(paths,handoff(paths,['overview'],['budget']));
 assert.equal(result.selection,'overview,budget');
 assert.equal(result.verified,true);
 assert.equal(decide([...paths,'tests/fullApplicationCrudBrowser.mjs'],handoff([...paths,'tests/fullApplicationCrudBrowser.mjs'],['overview'],['budget'])).verified,false);
});

test('independent exact presentation proof narrows shared CSS to its existing section',()=>{
 const paths=['public/terra-ui.css',IMPACT_PATH,RELEASE_PLAN_PATH];
 const bl=handoff(['public/terra-ui.css'],['overview']);
 const args={eventName:'pull_request',paths,handoff:bl,release:{valid:true,depth:'focused'}};
 assert.equal(navigationImpact(args).selection,'all');
 assert.equal(navigationImpact({...args,presentation:{verified:true,sections:['overview']}}).selection,'overview');
 assert.equal(navigationImpact({...args,presentation:{verified:true,sections:['budget']}}).selection,'all');
 assert.equal(navigationImpact({...args,handoff:null,presentation:{verified:true,sections:['overview']}}).selection,'all');
});
