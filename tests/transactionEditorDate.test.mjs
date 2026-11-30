import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetTransactionDay } from '../utils/budgetFinancialMath.ts';
import { transactionEditorDay, transactionEditorTimestamp } from '../utils/transactionEditorDate.ts';

const now=new Date(2026,10,30,9,15,37,123);
test('new backdated operation is saved on the chosen local day at noon',()=>{
 const result=transactionEditorTimestamp('2026-11-01',undefined,now);
 assert.equal(budgetTransactionDay(result),'2026-11-01');
 assert.equal(new Date(result).getHours(),12);
});
test('new operation today keeps actual current time even near midnight',()=>{
 const midnight=new Date(2026,10,1,0,10,5,111);
 assert.equal(transactionEditorTimestamp('2026-11-01',undefined,midnight),midnight.toISOString());
});
test('editing amount or category retains the exact original timestamp and date-only values',()=>{
 const original=new Date(2026,10,1,0,20,7,456).toISOString();
 assert.equal(transactionEditorDay(original,now),'2026-11-01');
 assert.equal(transactionEditorTimestamp('2026-11-01',original,now),original);
 assert.equal(transactionEditorDay('2026-11-01',now),'2026-11-01');
 assert.equal(transactionEditorTimestamp('2026-11-01','2026-11-01',now),'2026-11-01');
});
test('moving an operation across year and month saves the chosen local date',()=>{
 const original=new Date(2026,11,31,23,59).toISOString();
 const result=transactionEditorTimestamp('2027-01-01',original,now);
 assert.equal(budgetTransactionDay(result),'2027-01-01');
 assert.equal(new Date(result).getHours(),12);
});
test('initial selected date is local and invalid existing date is not silently replaced',()=>{
 assert.equal(transactionEditorDay(undefined,new Date(2026,10,1,0,15)),'2026-11-01');
 assert.equal(transactionEditorDay('invalid',now),'');
});
test('invalid selected dates do not produce timestamps',()=>{
 for(const value of ['','2026-02-29','2026-11-31','2026-11-01T10:00:00Z','garbage']){
  assert.equal(transactionEditorTimestamp(value,undefined,now),null);
 }
 assert.equal(budgetTransactionDay(transactionEditorTimestamp('2028-02-29',undefined,now)),'2028-02-29');
});
