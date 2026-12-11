import test from 'node:test';
import assert from 'node:assert/strict';
import {alfaMainAccountHash,matchesAlfaMainStatement,isExactAlfaOwnTransfer,parseAlfaSavingsRule,alfaAccountIdentity,isAlfaSavingsEnabled,sameAlfaSavingsRule,storedAlfaBankAccountRule,assertAlfaStatementSource} from '../utils/alfaSavingsRule.ts';
import {planAlfaReview} from '../utils/alfaReviewPlan.ts';
import {ledgerBalance,monthlyMoneyTotals} from '../utils/budgetFinancialMath.ts';
import {projectSavingsAccount} from '../utils/savingsAccount.ts';
const account='40817810000000001234',other='40817810000000011234',uid='qa',fid='f';
const scope='personal',opening={amount:25000,date:'2026-11-01'};
const context={uid,rule:{familyId:fid,accountHash:await alfaMainAccountHash(uid,account),accountSuffix:'1234',scope}};
const row=(n,type,amount)=>({id:'alfa_'+String(n).padStart(40,'0'),memberId:'a',date:'2026-11-12',type,amount,note:'Между своими счетами',rawNote:'Между своими счетами',category:'transfer'});
const fields={note:'Между своими счетами',bankCategory:'Между своими счетами',bankType:'Списание',currency:'RUR',card:'',mcc:'',type:'expense'};
test('exact bank description/category/direction only, no fuzzy merchant or third-party transfers',()=>{
 assert.equal(isExactAlfaOwnTransfer(fields),true);
 assert.equal(isExactAlfaOwnTransfer({...fields,type:'income',bankType:'Пополнение'}),true);
 for(const patch of [{note:'Перевод по СБП'},{bankCategory:'Переводы'},{bankType:'Расход'},{type:'income'},{mcc:'6012'},{card:'1234'},{currency:'USD'}])assert.equal(isExactAlfaOwnTransfer({...fields,...patch}),false);
});
test('full account identity and single source statement; suffix collision, other owner, mixed and numeric/missing accounts refuse',async()=>{
 assert.equal(await matchesAlfaMainStatement(new Set([account]),false,context),true);
 assert.equal(await matchesAlfaMainStatement(new Set([other]),false,context),false);
 assert.equal(await matchesAlfaMainStatement(new Set([account,other]),false,context),false);
 assert.equal(await matchesAlfaMainStatement(new Set([account]),true,context),false);
 assert.equal(await matchesAlfaMainStatement(new Set([account]),false,{...context,uid:'other'}),false);
 assert.equal(parseAlfaSavingsRule(context.rule,'different'),null);
});
test('no mapping: exact own transfer goes to review; only opted-in marker survives plan',()=>{
 const ordinary=row(1,'expense',5000);
 assert.equal(planAlfaReview([ordinary],[],'a')[0].reason,'savings');
 assert.equal(planAlfaReview([{...ordinary,savingsAccountScope:'personal'}],[],'a')[0].reason,'savings');
 const approved=planAlfaReview([{...ordinary,savingsAccountScope:'personal'}],[],'a',context)[0];
 assert.equal(approved.reason,null);assert.equal(approved.row.savingsAccountScope,'personal');
 const wrong=planAlfaReview([{...ordinary,savingsAccountScope:'shared'}],[],'a',context)[0];
 assert.equal(wrong.reason,'savings');assert.equal(wrong.row.savingsAccountScope,undefined);
});
test('one outgoing and incoming transaction move both balances without changing income or spending',()=>{
 const transfers=[{...row(1,'expense',5000),savingsAccountScope:scope},{...row(2,'income',1500),savingsAccountScope:scope}];
 assert.deepEqual(monthlyMoneyTotals(transfers),{income:0,expense:0,net:0});
 assert.equal(ledgerBalance(transfers,45000,'2026-11-01'),41500);
 const savings=projectSavingsAccount({opening,transactions:transfers,scope:{kind:'personal',memberId:'a'},asOf:'2026-12-11'});
 assert.equal(savings.balance,28500);assert.equal(savings.count,2);assert.equal(41500+savings.balance,70000);
});

test('three savings accounts share one aggregate; only the primary statement can authorize transfers',async()=>{
 const numbers=['40817810000000002234','40817810000000003234','40817810000000004234'];
 const identities=await Promise.all(numbers.map(n=>alfaAccountIdentity(uid,n)));
 const rule={...context.rule,enabled:true,savingsAccounts:identities};
 const registered={uid,rule};
 assert.deepEqual(parseAlfaSavingsRule(rule,fid),rule);
 assert.equal(isAlfaSavingsEnabled(rule),true);
 assert.equal(await matchesAlfaMainStatement(new Set([account]),false,registered),true);
 for(const n of numbers){
  assert.equal(await matchesAlfaMainStatement(new Set([n]),false,registered),false);
  await assert.rejects(assertAlfaStatementSource(new Set([n]),registered),/накопительный счёт/);
 }
 await assert.rejects(assertAlfaStatementSource(new Set([account,numbers[0]]),registered),/накопительный счёт/);
 await assertAlfaStatementSource(new Set([account]),registered);
 await assertAlfaStatementSource(new Set([other]),registered);
 assert.equal(JSON.stringify(rule).includes(numbers[0]),false);
 const disabled={...rule,enabled:false};
 assert.equal(isAlfaSavingsEnabled(disabled),false);
 assert.equal(await matchesAlfaMainStatement(new Set([account]),false,{uid,rule:disabled}),false);
 assert.equal(planAlfaReview([{...row(3,'expense',100),savingsAccountScope:scope}],[],'a',{uid,rule:disabled})[0].reason,'savings');
 assert.equal(sameAlfaSavingsRule(rule,disabled),false);
 assert.equal(sameAlfaSavingsRule(rule,{...rule,savingsAccounts:identities.slice(1)}),false);
 assert.equal(parseAlfaSavingsRule({...rule,savingsAccounts:[identities[0],identities[0]]},fid),null);
 assert.equal(parseAlfaSavingsRule({...rule,savingsAccounts:[{accountHash:rule.accountHash,accountSuffix:rule.accountSuffix}]},fid),null);
 assert.equal(parseAlfaSavingsRule({...rule,savingsAccounts:[]},fid),null);
 assert.ok(parseAlfaSavingsRule({...disabled,savingsAccounts:[]},fid));
 assert.ok(parseAlfaSavingsRule(context.rule,fid)); // no migration of legacy data
 assert.deepEqual(storedAlfaBankAccountRule({alfaSavingsRule:context.rule},fid),context.rule);
 assert.deepEqual(storedAlfaBankAccountRule({alfaSavingsRule:context.rule,alfaBankAccounts:disabled},fid),disabled);
 assert.equal(storedAlfaBankAccountRule({alfaSavingsRule:context.rule,alfaBankAccounts:{enabled:true}},fid),null);
});
