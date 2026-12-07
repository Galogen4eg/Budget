import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyPresentationChanges,verifyOverviewSectionChanges} from '../scripts/qaPresentationImpact.mjs';
const css='public/terra-ui.css', overview='components/TerraOverview.tsx';
const root='[data-terra-editorial="overview"]';
const region=body=>'body{color:black}\n/* qa-scope:overview-summary:begin */\n'+body+'\n/* qa-scope:overview-summary:end */\n';
const first=region(root+' .metric{gap:4px}');
const proof=(changes)=>verifyPresentationChanges({paths:Object.keys(changes),readPair:path=>changes[path]});
test('isolated overview style block selects only overview',()=>{
 const p=proof({[css]:[first,region('@container(min-width:720px){'+root+' .metric{gap:8px}}')]});
 assert.equal(p.verified,true);assert.deepEqual(p.sections,['overview']);
});
test('global CSS, new markers, unscoped selectors and external resources fail closed',()=>{
 for(const after of [first.replace('color:black','color:red'),region('.metric{gap:8px}'),region(root+' .metric,body{gap:8px}'),region(root+' + body{gap:8px}'),region('@import "a.css";'+root+' .metric{gap:8px}'),region(root+' .metric{background:url(a.png)}'),region('@keyframes move{from{opacity:0}to{opacity:1}}'),first+'\nbody{display:none}'])assert.equal(proof({[css]:[first,after]}).verified,false,after);
 assert.equal(proof({[css]:['body{color:black}',first]}).verified,false);
});
test('static JSX class edits qualify; formulas, handlers and dynamic attributes do not',()=>{
 const before='const value=total-income; return <div className="p-2" onClick={save}>{value}</div>;';
 assert.deepEqual(proof({[overview]:[before,before.replace('p-2','p-3')]}).sections,['overview']);
 for(const after of [before.replace('total-income','income-total'),before.replace('onClick={save}','onClick={remove}'),before.replace('className="p-2"','className={compute()}')])assert.equal(proof({[overview]:[before,after]}).verified,false);
});
test('multiple isolated modules widen, critical or unknown changes always fail closed',()=>{
 const a='<div className="p-2"/>',b='<div className="p-3"/>';
 const p=proof({[overview]:[a,b],'components/FamilyPlansDesktop.tsx':[a,b]});assert.equal(p.verified,true);assert.deepEqual(p.sections,['overview','plans']);
 for(const path of ['utils/db.ts','firestore.rules','contexts/DataContext.tsx','scripts/ciDevelopmentScope.mjs','.github/workflows/budget-ci.yml','tests/terraV2PilotBrowser.mjs','package.json','public/new.css'])assert.equal(proof({[overview]:[a,b],[path]:['a','b']}).verified,false,path);
 assert.equal(proof({'tests/overviewResponsiveUi.test.mjs':['a','b']}).verified,false);
 assert.equal(proof({[overview]:[null,b]}).verified,false);
 assert.equal(verifyPresentationChanges({paths:[overview],readPair:()=>{throw Error('missing');}}).verified,false);
});

test('reviewed structural view and related visual checks do not require unrelated application suites',()=>{
 const before='unchanged prefix\n  const savingsSummary=old;\n  const monthLimit=protected;\n  const dailySummary = (old);\n  const renderHistoryRows=protected;\n          <section data-testid="overview-balance-mobile" old>\n          {renderWidgets(mobileWidgets)}\n        <section data-testid="overview-metrics-desktop" old>\n        {/* 2. Основная рабочая область */}\nunchanged suffix';
 const after=before.replaceAll('old','new');
 const pilot='shared setup\nasync function overviewGeometryCase OLD\n// Isolated geometry matrix: shared runner';
 const density='import assert from "node:assert";\nexport function overviewDensityIssues OLD\nexport function dayDensityIssues shared';
 const files={[overview]:[before,after],[css]:[first,region(root+' .metric{gap:8px}')],'tests/terraV2PilotBrowser.mjs':[pilot,pilot.replace('OLD','NEW')],'tests/densityAcceptance.mjs':[density,density.replace('OLD','NEW')]};
 const decide=changes=>verifyOverviewSectionChanges({paths:Object.keys(changes),readPair:path=>changes[path]});
 assert.deepEqual(decide(files).sections,['overview']);
 assert.equal(decide({...files,[overview]:[before,after.replace('savingsSummary=new;','savingsSummary=writeLedger();')]}).verified,false);
 assert.equal(decide({...files,[overview]:[before,after.replace('savingsSummary=new;','savingsSummary=<button onClick={remove}>new</button>;')]}).verified,false);
 assert.equal(decide({...files,[overview]:[before,after.replace('savingsSummary=new;','savingsSummary=<button onClick={onOpenSettings}>new</button>;')]}).verified,true);
 for(const [path,value] of [[overview,[before,after.replace('monthLimit=protected','monthLimit=changed')]],['tests/terraV2PilotBrowser.mjs',[pilot,pilot.replace('shared runner','changed runner')]],['tests/densityAcceptance.mjs',[density,density.replace('dayDensityIssues shared','dayDensityIssues changed')]],['firestore.rules',['a','b']],['utils/budgetFinancialMath.ts',['a','b']],['.github/workflows/budget-ci.yml',['a','b']],['tests/fullApplicationCrudBrowser.mjs',['a','b']],['scripts/ciDevelopmentScope.mjs',['a','b']]])assert.equal(decide({...files,[path]:value}).verified,false,path);
 assert.equal(decide({...files,'scripts/qaPresentationImpact.mjs':['a','b']}).verified,false);
 assert.equal(decide({...files,'scripts/qaPresentationImpact.mjs':['a','b'],'tests/qaPresentationImpact.test.mjs':['a','b'],'tests/ci/budgetCiScopeGit.test.mjs':['a','b']}).verified,true);
});
