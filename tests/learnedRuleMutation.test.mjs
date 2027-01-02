import test from 'node:test';
import assert from 'node:assert/strict';
import {assertLearnedRuleScope,assertLearnedRule,learnedRuleCandidateIds,planLearnedRuleRow} from '../utils/learnedRuleMutation.ts';
const root={id:'food',label:'Food',transactionType:'expense'},leaf={id:'fruit',label:'Fruit',parentId:'food',transactionType:'expense'},income={id:'salary',label:'Salary',transactionType:'income'};
const categories=[root,leaf,income];
const rule={id:'merchant',keyword:' shop ',cleanName:'New shop',categoryId:'food'};
const scope={familyId:'f',uid:'u',memberId:'a',policy:'family',displayScope:'all'};
const row={id:'one',amount:200.11,type:'expense',category:'fruit',subcategory:'Fruit',memberId:'a',userId:'u',note:'Old shop',rawNote:'SHOP bank',date:'2027-01-01',payee:'Original merchant'};
test('current authoritative metadata-only patch cannot overwrite amount or identity',()=>{
 assert.deepEqual(planLearnedRuleRow(row,rule,categories,scope),{status:'changed',patch:{category:'food',note:'New shop',subcategory:null}});
 assert.deepEqual(planLearnedRuleRow({...row,amount:999,type:'income'},rule,categories,scope),{status:'unchanged'});
 assert.deepEqual(planLearnedRuleRow({...row,category:'food',note:'New shop',subcategory:undefined},rule,categories,scope),{status:'unchanged'});
 assert.deepEqual(planLearnedRuleRow(null,rule,categories,scope),{status:'missing'});
 assert.deepEqual(planLearnedRuleRow({...row,rawNote:'Unrelated'},rule,categories,scope),{status:'unchanged'});
 assert.deepEqual(planLearnedRuleRow({...row,category:'food',subcategory:undefined},{...rule,categoryId:'fruit'},categories,scope),{status:'changed',patch:{category:'fruit',note:'New shop',subcategory:'Fruit'}});
});
test('rule cannot mutate savings, explicit links, project or unseen personal rows',()=>{
 for(const patch of [{linkedGoalId:'g'},{linkedDebtId:'d'},{linkedExpenseId:'e'},{projectId:'p'},{externalSavingsConfirmed:true},{savingsAccountScope:'personal'},{category:'savings'}])assert.deepEqual(planLearnedRuleRow({...row,...patch},rule,categories,scope),{status:'skipped'});
 assert.deepEqual(planLearnedRuleRow(row,{...rule,cleanName:'Пополнение копилки'},categories,scope),{status:'skipped'});
 assert.deepEqual(planLearnedRuleRow({...row,memberId:'b'},rule,categories,{...scope,displayScope:'own'}),{status:'skipped'});
 assert.deepEqual(learnedRuleCandidateIds([row,{...row,id:'other',memberId:'b'},{...row,id:'wrong',rawNote:'none'},row],rule,{...scope,displayScope:'own'}),['one']);
});
test('only actual bound actor, member and household policy can authorize this application',()=>{
 const family={members:['u','v'],budgetPolicy:'family'},profile={userId:'u'};
 assert.doesNotThrow(()=>assertLearnedRuleScope(scope,'u',family,profile));
 for(const [input,uid,household,member] of [[scope,'v',family,profile],[scope,'u',family,{userId:'v'}],[scope,'u',{members:['v']},profile],[scope,'u',{...family,budgetPolicy:'personal'},profile],[{...scope,policy:'personal'},'u',{...family,budgetPolicy:'personal'},profile]])assert.throws(()=>assertLearnedRuleScope(input,uid,household,member),/Область бюджета/);
 assert.doesNotThrow(()=>assertLearnedRuleScope({...scope,policy:'personal',displayScope:'own'},'u',{...family,budgetPolicy:'personal'},profile));
 assert.throws(()=>assertLearnedRule({...rule,keyword:' '}));
});
