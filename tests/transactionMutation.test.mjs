import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileConfirmedTransaction,transactionDeleteError} from '../utils/transactionMutation.ts';

const original={id:'legacy',amount:123.45,note:'Покупка'};
const bank={id:'alfa_'+'a'.repeat(40),amount:123.45,note:'Покупка'};

test('an acknowledged create cannot duplicate its own server snapshot',()=>{
 const server={...original,note:'Новая версия с сервера'};
 assert.deepEqual(reconcileConfirmedTransaction([server,bank],original),[server,bank]);
 assert.deepEqual(reconcileConfirmedTransaction([bank],original),[original,bank]);
 assert.deepEqual(reconcileConfirmedTransaction([server,bank,original],original),[server,bank]);
});
test('same amount and merchant are never sufficient to collapse different document IDs',()=>{
 assert.deepEqual(reconcileConfirmedTransaction([original],bank),[bank,original]);
});
test('delete failure identifies permission, quota and uncertain server acknowledgment without private details',()=>{
 for(const code of ['permission-denied','unauthenticated','resource-exhausted','unavailable','deadline-exceeded','aborted','failed-precondition','not-found']){
  const message=transactionDeleteError({code:'firestore/'+code,message:'private-id'});
  assert.match(message,new RegExp(code));
  assert.doesNotMatch(message,/private-id/);
 }
 assert.match(transactionDeleteError({code:'resource-exhausted'}),/лимит/);
 assert.match(transactionDeleteError({code:'unavailable'}),/не подтверждено/i);
 assert.match(transactionDeleteError(new Error('private-id')),/TX-DELETE/);
 assert.doesNotMatch(transactionDeleteError(new Error('private-id')),/private-id/);
});
test('savings consistency errors are not disguised as retryable network failures',()=>{
 const message='Накопительная цель не найдена: удаление отменено';
 assert.equal(transactionDeleteError(new Error(message)),message);
 const bulk='В выбранных операциях есть переводы в накопления. Удалите их по одной через карточку операции, чтобы баланс цели изменился вместе с записью.';
 assert.equal(transactionDeleteError(new Error(bulk)),bulk);
});

test('payment link compare-and-set rejects stale repair before any other edit',async()=>{
 const {assertPaymentLinksUnchanged}=await import('../utils/transactionMutation.ts');
 assert.doesNotThrow(()=>assertPaymentLinksUnchanged({linkedExpenseId:'bill',linkedDebtId:'debt'},{linkedExpenseId:'bill',linkedDebtId:'debt'}));
 assert.throws(()=>assertPaymentLinksUnchanged({linkedExpenseId:'bill',linkedDebtId:'debt'},{linkedExpenseId:'other',linkedDebtId:'debt'}),/Связь операции изменилась/);
 assert.throws(()=>assertPaymentLinksUnchanged({},{linkedDebtId:'new-debt'}),/Связь операции изменилась/);
 assert.doesNotThrow(()=>assertPaymentLinksUnchanged({linkedExpenseId:undefined},{linkedExpenseId:null}));
});
