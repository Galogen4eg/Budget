import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetHistoryDayBounds,budgetHistoryDayChoice} from '../utils/budgetUi.ts';
test('native history picker remains on the selected local month with leap and ordinary February bounds',()=>{
 const january=new Date(2027,0,15),february=new Date(2027,1,1),leap=new Date(2028,1,1),march=new Date(2027,2,1);
 assert.deepEqual(budgetHistoryDayBounds(january,31),{value:'2027-01-31',min:'2027-01-01',max:'2027-01-31'});
 assert.equal(budgetHistoryDayBounds(february,31).value,'2027-02-28');
 assert.equal(budgetHistoryDayBounds(leap,31).value,'2028-02-29');
 assert.equal(budgetHistoryDayBounds(march,31).value,'2027-03-31');
 for (const value of ['','2027-01-00','2027-01-32','2027-02-01','2026-12-31','2027-01-20T12:00:00Z','2027-1-20'])assert.equal(budgetHistoryDayChoice(january,value),null,value);
 for (const value of ['2027-01-01','2027-01-15','2027-01-20','2027-01-31'])assert.equal(budgetHistoryDayChoice(january,value),Number(value.slice(-2)),value);
 assert.equal(budgetHistoryDayChoice(leap,'2028-02-29'),29);assert.equal(budgetHistoryDayChoice(february,'2027-02-29'),null);
});
