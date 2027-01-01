import test from 'node:test';
import assert from 'node:assert/strict';
import { initialFinancialRead, updateFinancialRead, financialReadStatus, financialSnapshotStatus, hasPendingFinancialReads } from '../utils/financialReadState.ts';
test('loading and cached empty data are never considered confirmed',()=>{
 let state=initialFinancialRead('a');
 assert.equal(financialReadStatus(state,'a',true),'loading');
 state=updateFinancialRead(state,'a','transactions','stale');
 assert.equal(financialReadStatus(state,'a',true),'stale');
});
test('all three collections and settings must be confirmed, including an empty server snapshot',()=>{
 let state=initialFinancialRead('a');
 for(const key of ['transactions','goals','debts'])state=updateFinancialRead(state,'a',key,'ready');
 assert.equal(financialReadStatus(state,'a',false),'loading');
 assert.equal(financialReadStatus(state,'a',true),'ready');
 assert.equal(financialReadStatus(state,'b',true),'loading');
 assert.equal(financialReadStatus(state,null,false),'ready');
});
test('error takes precedence; obsolete callbacks cannot overwrite another account',()=>{
 let state=initialFinancialRead('b');
 assert.equal(updateFinancialRead(state,'a','transactions','ready'),state);
 state=updateFinancialRead(state,'b','debts','error');
 assert.equal(financialReadStatus(state,'b',false),'error');
});

test('unacknowledged snapshots are pending, not ready; stale/error and scope outrank pending',()=>{
 assert.equal(financialSnapshotStatus({fromCache:false,hasPendingWrites:true}),'pending');
 assert.equal(financialSnapshotStatus({fromCache:true,hasPendingWrites:true}),'stale');
 assert.equal(financialSnapshotStatus({fromCache:false,hasPendingWrites:false}),'ready');
 let state=initialFinancialRead('family-a');
 for(const key of ['transactions','goals','debts'])state=updateFinancialRead(state,'family-a',key,'ready');
 state=updateFinancialRead(state,'family-a','transactions','pending');
 assert.equal(financialReadStatus(state,'family-a',true),'pending');
 assert.equal(financialReadStatus(state,'family-b',true),'loading');
 const confirmed=updateFinancialRead(state,'family-a','transactions','ready');
 assert.equal(financialReadStatus(confirmed,'family-a',true),'ready');
 state=updateFinancialRead(state,'family-a','goals','stale');
 assert.equal(financialReadStatus(state,'family-a',true),'stale');
 state=updateFinancialRead(state,'family-a','debts','error');
 assert.equal(financialReadStatus(state,'family-a',true),'error');
});

import { reconnectReadPlan } from '../utils/reconnectReadPlan.ts';
test('network recovery restarts terminal reads only, and respects backoff',()=>{
 const base={authenticated:true,financialError:true,workspaceError:true,now:100,retryAfter:100};
 assert.deepEqual(reconnectReadPlan(base),{financial:true,workspace:true});
 assert.deepEqual(reconnectReadPlan({...base,financialError:false}),{financial:false,workspace:true});
 assert.deepEqual(reconnectReadPlan({...base,workspaceError:false}),{financial:true,workspace:false});
 assert.deepEqual(reconnectReadPlan({...base,financialError:false,workspaceError:false}),{financial:false,workspace:false});
 assert.deepEqual(reconnectReadPlan({...base,retryAfter:101}),{financial:false,workspace:false});
 assert.deepEqual(reconnectReadPlan({...base,authenticated:false}),{financial:false,workspace:false});
});

test('mixed terminal/stale plus pending must not permit restart of the current financial scope',()=>{
 let state=initialFinancialRead('a');state=updateFinancialRead(state,'a','transactions','pending');
 state=updateFinancialRead(state,'a','goals','stale');assert.equal(financialReadStatus(state,'a',true),'stale');assert.equal(hasPendingFinancialReads(state,'a'),true);
 state=updateFinancialRead(state,'a','debts','error');assert.equal(financialReadStatus(state,'a',true),'error');assert.equal(hasPendingFinancialReads(state,'a'),true);assert.equal(hasPendingFinancialReads(state,'other'),false);
 state=updateFinancialRead(state,'a','transactions','ready');assert.equal(hasPendingFinancialReads(state,'a'),false);
});

test('cached pending metadata remains write-protected even when displayed stale or error',()=>{let state=initialFinancialRead('a');state=updateFinancialRead(state,'a','goals',financialSnapshotStatus({fromCache:true,hasPendingWrites:true}),true);assert.equal(financialReadStatus(state,'a',true),'stale');assert.equal(hasPendingFinancialReads(state,'a'),true);state=updateFinancialRead(state,'a','goals','error');assert.equal(hasPendingFinancialReads(state,'a'),true);state=updateFinancialRead(state,'a','goals','ready',false);assert.equal(hasPendingFinancialReads(state,'a'),false);});
