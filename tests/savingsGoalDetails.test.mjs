import test from 'node:test';
import assert from 'node:assert/strict';
import { savingsGoalDetailsPatch } from '../utils/savingsGoalDetails.ts';
const original={id:'g',memberId:'a',title:'Old',targetAmount:1000,currentAmount:100,icon:'PiggyBank',color:'#123456'};
test('metadata edit preserves a concurrent balance change',()=>{
 const patch=savingsGoalDetailsPatch(original,{...original,title:'New'},{...original,currentAmount:150});
 assert.deepEqual(patch,{title:'New',targetAmount:1000,icon:'PiggyBank',color:'#123456'});
});
test('explicit balance edit conflicts instead of overwriting concurrent contribution',()=>{
 assert.throws(()=>savingsGoalDetailsPatch(original,{...original,currentAmount:80},{...original,currentAmount:150}),/изменилась/);
 assert.equal(savingsGoalDetailsPatch(original,{...original,currentAmount:80},original).currentAmount,80);
});
test('rejects changed owner and invalid target',()=>{
 assert.throws(()=>savingsGoalDetailsPatch(original,original,{...original,memberId:'b'}));
 assert.throws(()=>savingsGoalDetailsPatch(original,{...original,targetAmount:0.001},original));
});
