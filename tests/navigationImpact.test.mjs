import test from 'node:test';
import assert from 'node:assert/strict';
import {IMPACT_PATH,navigationImpact,parseNavigationSections,navigationAuditSection,expectedModalPointerSamples} from '../scripts/navigationImpact.mjs';
const decide=(changed,handoff,eventName='pull_request')=>navigationImpact({eventName,paths:[...changed,IMPACT_PATH],handoff});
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
