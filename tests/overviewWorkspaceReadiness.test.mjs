import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialWorkspaceRead,workspaceSnapshotStatus,updateWorkspaceRead,workspaceStatus,workspaceHasConfirmed,hasPendingWorkspaceRead,beginWorkspaceMutation,advanceWorkspaceVisit} from '../utils/workspaceReadState.ts';
import {removeExactShoppingTransition} from '../utils/shoppingTransitionGuard.ts';
import {upcomingAgenda} from '../utils/familyPlanEngine.ts';
const shopping=['shopping','pantry','members'],plans=['events','members'];
test('initial pending empty is not authoritative, confirmed state remains known but not writable',()=>{
 let state=initialWorkspaceRead('a');
 for(const kind of ['pantry','members','events'])state=updateWorkspaceRead(state,'a',kind,'ready');
 state=updateWorkspaceRead(state,'a','shopping','pending');
 assert.equal(workspaceStatus(state,'a',shopping),'pending');assert.equal(workspaceHasConfirmed(state,'a',shopping),false);
 assert.equal(workspaceStatus(state,'a',plans),'ready');assert.equal(hasPendingWorkspaceRead(state,'a'),true);
 state=updateWorkspaceRead(state,'a','shopping','ready');
 assert.equal(workspaceHasConfirmed(state,'a',shopping),true);
 state=updateWorkspaceRead(state,'a','shopping','pending');
 assert.equal(workspaceHasConfirmed(state,'a',shopping),true);assert.equal(workspaceStatus(state,'a',shopping),'pending');
 state=updateWorkspaceRead(state,'a','shopping','stale',true);
 assert.equal(hasPendingWorkspaceRead(state,'a'),true);assert.equal(workspaceStatus(state,'a',shopping),'stale');
 assert.equal(workspaceHasConfirmed(state,'b',shopping),false);
 assert.equal(workspaceSnapshotStatus({fromCache:true,hasPendingWrites:true}),'stale');
 assert.equal(workspaceSnapshotStatus({fromCache:false,hasPendingWrites:true}),'pending');
 assert.equal(workspaceSnapshotStatus({fromCache:false,hasPendingWrites:false}),'ready');
});
test('mutation guard independent sections and suppress old callback even if new scope is ready',()=>{
 let state={scope:'a',actorUid:'u',liveUid:'u',shopping:false,plans:true};
 const current=()=>state;
 assert.throws(()=>beginWorkspaceMutation('a','shopping',current));
 const currentPlan=beginWorkspaceMutation('a','plans',current);
 state={scope:'a',actorUid:'u',liveUid:'u',shopping:true,plans:false};
 assert.equal(currentPlan(),true); // ACK still belongs to original scope while pending
 assert.throws(()=>beginWorkspaceMutation('a','plans',current));
 const currentPurchase=beginWorkspaceMutation('a','shopping',current);
 state={scope:'b',actorUid:'v',liveUid:'v',shopping:true,plans:true};
 assert.equal(currentPurchase(),false);assert.equal(currentPlan(),false);
 assert.throws(()=>beginWorkspaceMutation('a','shopping',current));
 assert.throws(()=>beginWorkspaceMutation(null,'shopping',current));
});
test('week includes recurring occurrence rather than raw series start; skipped and completed tasks omitted',()=>{
 const rows=[{id:'weekly',title:'Встреча',date:'2026-12-25',time:'10:00',memberIds:[],recurrence:'weekly'},{id:'completed',title:'Задача',date:'2027-01-02',kind:'task',completed:true,memberIds:[]}];
 const agenda=upcomingAgenda(rows,'2027-01-01',3);
 assert.deepEqual(agenda.map(x=>[x.title,x.date]),[['Встреча','2027-01-01']]);
});
test('Overview and legacy assistant cannot mistake unknown workspace snapshots for confirmed empty',()=>{
 const r=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const overview=r('components/TerraOverview.tsx'),quick=r('components/QuickShoppingWidget.tsx'),data=r('contexts/DataContext.tsx'),ai=r('components/AIChat.tsx');
 assert.match(overview,/value:!familyCalendarReady\?'—':upcomingWeekEvents/);
 assert.match(quick,/ready&&displayShoppingItems.length === 0/);
 assert.match(quick,/disabled=\{!ready\|\|pendingShoppingIds/);
 assert.match(data,/if\(snapshotStatus==='ready'\)apply\(data\)/);
 assert.match(data,/workspaceReadRef.current=updateWorkspaceRead/);
 assert.match(ai,/if\(!shoppingReady\)throw new Error/);
 assert.match(ai,/if\(!familyCalendarReady\)throw new Error/);
 assert.match(ai,/beginWorkspaceMutation\('shopping'\)/);
 assert.match(ai,/beginWorkspaceMutation\('plans'\)/);
 assert.match(data,/setShoppingItems\(previous=>sameWorkspaceVisit\(\)\?/);
 assert.match(data,/setEvents\(previous=>sameWorkspaceVisit\(\)\?/);
 assert.match(r('App.tsx'),/if\(!currentWorkspace\(\)\)throw new Error\('Сеанс календаря изменился/);
 assert.match(r('components/FamilyPlans.tsx'),/if\(!stillCurrent\(\)\|\|calendarScopeRef.current!==initiatingScope\)throw new Error/);
});

test('A→B→A yields a distinct visit; live UID drift blocks start and post-ACK effects',()=>{
 let visit=advanceWorkspaceVisit(null,'A:u');
 const scope=()=>JSON.stringify([visit.key,visit.generation,0]);
 const original=scope();
 let state={scope:original,actorUid:'u',liveUid:'u',shopping:true,plans:true};
 const current=()=>state;
 const old=beginWorkspaceMutation(original,'shopping',current);
 assert.equal(advanceWorkspaceVisit(visit,'A:u'),visit);
 visit=advanceWorkspaceVisit(visit,'B:v');state={...state,scope:scope(),actorUid:'v',liveUid:'v'};
 visit=advanceWorkspaceVisit(visit,'A:u');state={...state,scope:scope(),actorUid:'u',liveUid:'u'};
 assert.notEqual(scope(),original);assert.equal(old(),false);
 const next=beginWorkspaceMutation(scope(),'shopping',current);
 state={...state,shopping:false};assert.equal(next(),true);
 state={...state,shopping:true,liveUid:'v'};
 assert.equal(next(),false);assert.throws(()=>beginWorkspaceMutation(scope(),'shopping',current));
});

test('same-family retry stale ACK removes only its original disabled row transition',()=>{
 let visit=advanceWorkspaceVisit(null,'A:u');
 let state={scope:JSON.stringify([visit.generation,0]),actorUid:'u',liveUid:'u',shopping:true,plans:true};
 const current=()=>state;
 const old=beginWorkspaceMutation(state.scope,'shopping',current);
 const first={phase:'pending'},replacement={phase:'pending'};
 const transitions=new Map([['item',first]]);
 state={...state,scope:JSON.stringify([visit.generation,1])};
 assert.equal(old(),false);
 assert.equal(removeExactShoppingTransition(transitions,'item',first),first);
 assert.equal(transitions.has('item'),false);
 transitions.set('item',replacement);
 assert.equal(removeExactShoppingTransition(transitions,'item',first),undefined);
 assert.equal(transitions.get('item'),replacement);
 const hook=readFileSync(new URL('../hooks/useWarmShoppingCompletion.ts',import.meta.url),'utf8');
 assert.equal((hook.match(/if\(!current\(\)\)\{release\(id,entry,false\);return false;\}/g)||[]).length,2);
});
