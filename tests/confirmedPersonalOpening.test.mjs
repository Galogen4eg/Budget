import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {confirmedFinancialReadStatus,financialSettingsReadStatus,requiresConfirmedFinancialSettingsWrite} from '../utils/financialReadState.ts';
import {hasConfirmedPersonalOpening,hasDisplayCashOpening,hasConfirmedPersonalHistory,selectFamilyWorkspace} from '../utils/solisFamilyScope.ts';
import {projectPersonalFinance,projectPersonalDisplayFinance} from '../utils/familyBudgetPolicy.ts';
import {calculateFamilyBudgetProjection} from '../utils/familyBudgetProjection.ts';
import {ledgerBalanceAsOf} from '../utils/budgetFinancialMath.ts';
import {executeAssistantTools} from '../utils/budgetAssistantTools.ts';
const base={local:false,records:'ready',settings:'ready',policyReady:true,policyPending:false,personalScope:true,membersStatus:'ready',ownerConfirmed:true};
const family={familyId:'f',personalScope:true,settingsConfirmed:true,personalOpeningConfirmed:true,ownMemberId:'own'};
test('financial readiness waits for authoritative settings, policy, identity and collections; local demo separate',()=>{
 assert.equal(confirmedFinancialReadStatus(base),'ready');
 for(const status of ['loading','pending','stale','error'])for(const field of ['records','settings','membersStatus'])assert.equal(confirmedFinancialReadStatus({...base,[field]:status}),status);
 assert.equal(confirmedFinancialReadStatus({...base,policyPending:true}),'pending');
 assert.equal(confirmedFinancialReadStatus({...base,policyReady:false}),'loading');
 assert.equal(confirmedFinancialReadStatus({...base,ownerConfirmed:false}),'loading');
 assert.equal(confirmedFinancialReadStatus({...base,personalScope:false,ownerConfirmed:false,membersStatus:'pending'}),'ready');
 assert.equal(confirmedFinancialReadStatus({...base,local:true,settings:'local',ownerConfirmed:false}),'ready');
 assert.equal(confirmedFinancialReadStatus({...base,settings:'pending',records:'error'}),'error');
});
test('true household personal and local-hidden lens both require confirmed own anchor, zero and negative explicitly valid; joint filter is not personal cash',()=>{
 for(const value of [undefined,null,NaN,Infinity,'0'])assert.equal(hasConfirmedPersonalOpening('ready','own','own',value),false);
 for(const value of [0,-15,1000])assert.equal(hasConfirmedPersonalOpening('ready','own','own',value),true);
 assert.equal(hasDisplayCashOpening(family),true);
 for(const change of [{personalOpeningConfirmed:false},{settingsConfirmed:false},{ownMemberId:null}])assert.equal(hasDisplayCashOpening({...family,...change}),false);
 assert.equal(hasDisplayCashOpening({...family,personalScope:false,personalOpeningConfirmed:false,ownMemberId:null}),true);
 assert.equal(hasDisplayCashOpening({...family,personalScope:false,settingsConfirmed:false}),false);
 assert.equal(hasDisplayCashOpening({familyId:null,personalScope:false,settingsConfirmed:false,personalOpeningConfirmed:false,ownMemberId:null}),true);
 assert.equal(hasConfirmedPersonalOpening('pending','own','own',0),false);
 assert.equal(hasConfirmedPersonalOpening('ready','own','other',0),false);
});
test('duplicate ownership is not silently resolved to first profile',()=>{
 const rows=[{id:'owner1',userId:'own',name:'A',color:'red'},{id:'owner2',userId:'own',name:'B',color:'green'}];
 const input={familyId:'f',actorUid:'own',memberScope:'f:own',workspaceScope:'scope',loadedMembersScope:'f:own',readScope:'scope',policy:{familyId:'f',actorUid:'own',ownerUid:'own',policy:'personal'},policyError:false,members:{scope:'scope',status:'ready',rows}};
 const view=selectFamilyWorkspace(input);
 assert.equal(view.ownMemberId,null);assert.equal(view.ownerMemberId,null);
 for(const status of ['loading','pending','stale','error'])assert.equal(selectFamilyWorkspace({...input,members:{scope:'scope',status,rows:[rows[0]]}}).ownMemberId,null);
 assert.equal(selectFamilyWorkspace({...input,members:{scope:'scope',status:'ready',rows:[rows[0]]}}).ownMemberId,'owner1');
});
test('missing personal opening must remain unknown through projection, even though legacy settings projection substitutes zero',()=>{
 const old={initialBalance:10000,savingsRate:10,mandatoryExpenses:[],personalMandatoryExpenses:[]};
 const tx={id:'a',memberId:'own',type:'income',amount:100,date:'2027-01-05',category:'salary'};
 for(const project of [projectPersonalFinance,projectPersonalDisplayFinance]){
  const missing=project(old,'own'),zero=project({...old,personalInitialBalance:0},'own');
  assert.equal(missing.initialBalance,0);assert.equal(zero.initialBalance,0);
  const input={transactions:[tx],monthTransactions:[tx],bills:[],categories:[],manuallyPaidIds:[],savingsRate:0,manualReservedAmount:0,goalSavedAmounts:[],asOfDay:'2027-01-15',monthKey:'2027-01'};
  const unknown=calculateFamilyBudgetProjection({...input,initialBalance:missing.initialBalance,openingKnown:false});
  assert.equal(unknown.actualLedger,null);assert.equal(unknown.ledgerKnown,false);assert.equal(unknown.actualAvailableBalance,null);assert.equal(unknown.monthlySalary,100);
  const known=calculateFamilyBudgetProjection({...input,initialBalance:zero.initialBalance,openingKnown:true});
  assert.equal(known.actualLedger,100);assert.equal(known.actualAvailableBalance,100);
  assert.equal(calculateFamilyBudgetProjection({...input,initialBalance:0,initialBalanceDate:'2027-02-01',openingKnown:true}).actualLedger,null);
  assert.equal(ledgerBalanceAsOf([tx],-50,undefined,'2027-01-15'),50);
 }
});
test('assistant with confirmed records and unset cash preserves income but never invents available balance',()=>{
 const data={privateView:false,personal:true,ownerId:'own',scope:'personal',today:'2027-01-15',currency:'₽',financialReady:true,settings:{mandatoryExpenses:[],enableSmartReserve:true},transactions:[{id:'x',memberId:'own',type:'income',amount:100,date:'2027-01-05',category:'salary'}],categories:[],members:[],goals:[],debts:[],events:[],shopping:[],knowledge:[],balance:null};
 const results=executeAssistantTools([{tool:'overview'},{tool:'budget'}],data);
 assert.equal(results[0].balance,null);assert.equal(results[0].income,100);
 assert.equal(results[1].available,null);assert.equal(results[1].dailyUntilSalary,null);
 assert.ok(executeAssistantTools([{tool:'overview'}],{...data,financialReady:false})[0].error);
});
test('actual consumers keep confirmed personal and family cash distinct without suppressing theme shell',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const data=read('contexts/DataContext.tsx'),overview=read('components/TerraOverview.tsx'),budget=read('components/TerraBudget.tsx'),ai=read('components/AIChat.tsx');
 assert.match(data,/financialQueryMemberId=householdPersonal\?confirmedOwnMemberId:undefined/);
 assert.match(data,/personalOpeningKnown=hasDisplayCashOpening\(/);
 assert.match(data,/actualBalance=useMemo\(\(\)=>personalOpeningKnown&&financialDataStatus==='ready'\?ledgerBalanceAsOf/);
 assert.match(overview,/openingKnown:profileOpeningKnown/);assert.match(budget,/openingKnown:profileOpeningKnown/);
 assert.match(ai,/own&&familyPersonalOpeningKnown&&typeof financialSettings.personalInitialBalance/);
 assert.match(ai,/financialReady:financialDataStatus==='ready'&&\(!personal\|\|Boolean\(own\)\)/);
 assert.match(data,/const baseSettings=settingsReady\?settings:DEFAULT_SETTINGS/);
});

test('presentation-only local pending snapshots preserve unchanged confirmed cash, never a speculative financial setting',()=>{
 const confirmed={initialBalance:1000,personalInitialBalance:0,mandatoryExpenses:[{id:'one',amount:12}],theme:'light',widgets:[]};
 const cosmetic={...confirmed,theme:'dark',widgets:[{id:'cash'}]};
 assert.equal(financialSettingsReadStatus('pending',confirmed,cosmetic,[{theme:'dark'},{widgets:cosmetic.widgets}]),'ready');
 assert.equal(financialSettingsReadStatus('pending',null,cosmetic,[{theme:'dark'}]),'pending');
 assert.equal(financialSettingsReadStatus('pending',confirmed,cosmetic,[]),'pending');
 for(const status of ['stale','error','loading'])assert.equal(financialSettingsReadStatus(status,confirmed,cosmetic,[{theme:'dark'}]),status);
 assert.equal(financialSettingsReadStatus('pending',confirmed,{...cosmetic,personalInitialBalance:1},[{theme:'dark'}]),'pending');
 assert.equal(financialSettingsReadStatus('pending',confirmed,{...cosmetic,mandatoryExpenses:[{id:'one',amount:13}]},[{theme:'dark'}]),'pending');
 assert.equal(financialSettingsReadStatus('pending',confirmed,cosmetic,[{theme:'dark'},{personalInitialBalance:0}]),'pending');
 assert.equal(financialSettingsReadStatus('pending',confirmed,{...cosmetic,privacyMode:true},[{privacyMode:true}]),'pending');
});

test('unknown joint personal history never means confirmed empty; household cash remains independent',()=>{
 const input={familyId:'f',mode:'personal',ownMemberId:'own',membersStatus:'ready'};
 assert.equal(hasConfirmedPersonalHistory(input),true);
 assert.equal(hasConfirmedPersonalHistory({...input,ownMemberId:null}),false);
 for(const status of ['loading','pending','error','stale'])assert.equal(hasConfirmedPersonalHistory({...input,membersStatus:status}),false);
 assert.equal(hasConfirmedPersonalHistory({...input,mode:'family',ownMemberId:null,membersStatus:'pending'}),true);
 assert.equal(hasConfirmedPersonalHistory({...input,familyId:null,ownMemberId:null,membersStatus:'local'}),true);
 assert.equal(confirmedFinancialReadStatus({...base,personalScope:false,ownerConfirmed:false,membersStatus:'pending'}),'ready');
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const overview=read('components/TerraOverview.tsx'),app=read('App.tsx');
 assert.match(overview,/!personalHistoryKnown\?'—':formatAmount\(displayMonthIncome\)/);
 assert.match(overview,/!personalHistoryKnown\?'—':formatAmount\(displayMonthSpent\)/);
 assert.match(overview,/!personalHistoryKnown&&\['month_chart','recent_transactions','category_analysis'\]/);
 assert.match(overview,/!personalHistoryKnown\?<section data-testid='overview-personal-trend-pending'/);
 assert.match(app,/scopeKnown=\{personalHistoryKnown\}/);
});
test('central finance settings write gate distinguishes money and presentation including explicit zero anchor',()=>{
 for(const patch of [{personalInitialBalance:0},{initialBalance:100},{personalSavingsAccountOpening:null},{personalManualPaidExpenses:{}},{mandatoryExpenses:[]},{currency:'₽'},{theme:'dark',personalMonthlyBudget:100}])assert.equal(requiresConfirmedFinancialSettingsWrite(patch),true);
 for(const patch of [{theme:'dark'},{widgets:[]},{enabledTabs:[]},{privacyMode:true}])assert.equal(requiresConfirmedFinancialSettingsWrite(patch),false);
 assert.match(readFileSync(new URL('../contexts/DataContext.tsx',import.meta.url),'utf8'),/requiresConfirmedFinancialSettingsWrite\(patch\)&&\(financialDataStatus!=='ready'\|\|!confirmedOwnMemberId\)/);
});
