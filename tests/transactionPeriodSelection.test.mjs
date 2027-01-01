import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {archiveTransactionDay,selectTransactionPeriod,validTransactionPeriod} from '../utils/transactionPeriodSelection.ts';
const day='2027-01-01';
const malformed=['',null,undefined,1234,'01/01/2027','2027-01-01\n','2027-02-29','2027-01-01T12:00:00','2027-01-01T24:00:00Z','2027-01-01T00:60:00Z','2027-01-01T10:00:00+25:00','2027-01-01 10:00:00Z','2027-02-30T00:00:00Z'];
test('period range boundaries are real literal days, not rollover or coerced inputs',()=>{
 assert.equal(validTransactionPeriod(day,day),true);
 assert.equal(validTransactionPeriod('2028-02-29','2028-03-01'),true);
 for(const value of malformed)assert.equal(validTransactionPeriod(value,day),false,String(value));
 assert.equal(validTransactionPeriod('2027-01-02',day),false);
 assert.deepEqual(selectTransactionPeriod([{id:'x',date:day}], '2027-02-30','2027-03-01'),{valid:false,selected:[],excludedDateCount:0});
 for(const value of malformed)assert.equal(archiveTransactionDay(value),null,String(value));
});
test('date-only and exact local boundary instants agree in UTC, Los Angeles and Moscow; originals remain unchanged',()=>{
 const helper=new URL('../utils/transactionPeriodSelection.ts',import.meta.url).href;
 const code=`
 import assert from 'node:assert/strict';
 import {selectTransactionPeriod} from '${helper}';
 const day='2027-01-01';
 const rows=[
  {id:'old',date:new Date(2026,11,31,23,59,59,999).toISOString()},
  {id:'first',date:new Date(2027,0,1,0,0,0,0).toISOString()},
  {id:'legacy',date:day,bankMeta:{original:true}},
  {id:'last',date:new Date(2027,0,1,23,59,59,999).toISOString()},
  {id:'next',date:new Date(2027,0,2,0,0,0,0).toISOString()},
  {id:'offset',date:'2027-01-01T00:30:00+03:00'},
  {id:'missing'},
  {id:'ambiguous',date:'2027-01-01T12:00:00'},
  {id:'bad',date:'2027-02-30'},
  {id:'coerced',date:'01/01/2027'}
 ];
 const before=JSON.stringify(rows);
 const result=selectTransactionPeriod(rows,day,day);
 const expected=['first','legacy','last',...(process.env.TZ==='Europe/Moscow'?['offset']:[])];
 assert.equal(result.valid,true);
 assert.deepEqual(result.selected.map(x=>x.id),expected);
 assert.equal(result.excludedDateCount,4);
 assert.equal(JSON.stringify(rows),before);
 assert.equal(result.selected[1],rows[2]);
 assert.deepEqual(selectTransactionPeriod(rows,'2026-12-31','2027-01-02').selected.map(x=>x.id),['old','first','legacy','last','next','offset']);
 console.log(process.env.TZ+': '+expected.join(',')+'; excluded=4');
 `;
 for(const TZ of ['UTC','America/Los_Angeles','Europe/Moscow']){
  const result=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',code],{env:{...process.env,TZ},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/first,legacy,last/);
 }
});
test('all three production entrypoints use the same validated selection; archive shape and batch guard remain',()=>{
 const settings=readFileSync(new URL('../components/BudgetSettingsSection.tsx',import.meta.url),'utf8');
 const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
 const store=readFileSync(new URL('../utils/bulkTransactionDelete.ts',import.meta.url),'utf8');
 assert.match(settings,/periodSelection=useMemo\(\(\)=>selectTransactionPeriod\(transactions,archiveStart,archiveEnd\)/);
 assert.match(settings,/matchedCount=periodSelection.selected.length/);
 assert.match(settings,/const filtered = periodSelection.selected;/);
 assert.match(settings,/JSON.stringify\(filtered, null, 2\)/);
 assert.match(settings,/terra-archive-\$\{archiveStart\}-\$\{archiveEnd\}.json/);
 assert.match(settings,/periodSelection.excludedDateCount/);
 assert.match(app,/planPeriodDeletion\(maintenanceTransactions,startDate,endDate,bulkScope\('period'\)\)/);
 assert.match(store,/selectTransactionPeriod\(rows,start,end\)/);
 assert.doesNotMatch(app,/deleteItemsBatch\(familyId, 'transactions'/);

});
test('period confirmation freezes canonical selected IDs before any delete',async()=>{
 const {planPeriodDeletion}=await import('../utils/bulkTransactionDelete.ts');
 const row={id:'date-only',date:'2027-01-01',memberId:'a',category:'food',amount:3,type:'expense',note:'a'};
 const rows=[row,{...row,id:'before',date:'2026-12-31'},{...row,id:'ambiguous',date:'2027-01-01T10:00:00'},{...row,id:'bad',date:'2027-02-30'},{...row,id:'missing',date:undefined}];
 const scope={familyId:'f',uid:'u',actorMemberId:'a',policy:'family',displayScope:'all'};
 assert.throws(()=>planPeriodDeletion(rows,'2027-02-30','2027-03-01',scope));
 const plan=planPeriodDeletion(rows,'2027-01-01','2027-01-01',scope);
 rows.push({...row,id:'newly matching'});
 assert.deepEqual(plan.selected,['date-only']);
 assert.equal(Object.isFrozen(plan.selected),true);
});
test('raw maintenance source is exact, scoped, confirmed, and local normalization alone never rewrites dates or amounts',async()=>{
 const {maintenanceRowsForScope,reconcileLocalMaintenanceRows}=await import('../utils/transactionMaintenanceSource.ts');
 const raw=[{id:'one',memberId:'a',amount:-13.25,type:'unknown',date:'2027-01-01',bankMeta:{proof:true}},{id:'missing',memberId:'b',amount:'7',type:'expense'},{id:'null',memberId:'a',date:null,amount:8},{id:'empty',memberId:'a',date:'',amount:3}];
 const normalized=raw.map(row=>({...row,amount:Math.abs(Number(row.amount)),type:'expense',date:row.date||'2027-01-01T10:00:00Z'}));
 const source={rows:raw,normalized};
 assert.deepEqual(reconcileLocalMaintenanceRows(source,normalized),raw);
 assert.deepEqual(reconcileLocalMaintenanceRows(source,normalized.map(row=>row.id==='one'?{...row,note:'explicit note'}:row)),[{...raw[0],note:'explicit note'},...raw.slice(1)]);
 const snapshot={scope:'A/visit1',rows:raw};
 for(const scenario of [{scope:'B/visit2',confirmed:true,personal:false},{scope:'A/visit2',confirmed:true,personal:false},{scope:'A/visit1',confirmed:false,personal:false},{scope:'A/visit1',confirmed:true,personal:true}])
  assert.deepEqual(maintenanceRowsForScope({snapshot,...scenario}),{ready:false,rows:[]});
 assert.deepEqual(maintenanceRowsForScope({snapshot,scope:'A/visit1',confirmed:true,personal:true,ownerId:'a'}),{ready:true,rows:[raw[0],raw[2],raw[3]]});
 assert.deepEqual(maintenanceRowsForScope({snapshot,scope:'A/visit1',confirmed:true,personal:false}),{ready:true,rows:raw});
 assert.deepEqual(selectTransactionPeriod(raw,'2027-01-01','2027-01-01').selected,[raw[0]]);
 const context=readFileSync(new URL('../contexts/DataContext.tsx',import.meta.url),'utf8');
 assert.match(context,/setConfirmedMaintenance\(confirmed\?\{scope:maintenanceScope,rows:items as MaintenanceTransaction\[\]\}:null\)/);
 assert.match(context,/financialScopeMatches&&transactionsReady&&financialDataStatus==='ready'/);
 assert.match(context,/JSON.stringify\(localMaintenanceRows\)/);
});
