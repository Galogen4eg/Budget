import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAlfaOperationDuplicate } from '../utils/alfaDuplicates.ts';

const operation = {
  id: 'alfa_1111111111111111111111111111111111111111',
  amount: 500,
  type: 'expense',
  date: '2026-11-21T09:30:00.000Z',
  note: 'Пятёрочка',
  rawNote: 'Пятёрочка',
};

test('same bank operation ID is a duplicate regardless of renamed merchant', () => {
  assert.equal(isAlfaOperationDuplicate([{...operation,note:'Продукты'}],operation),true);
});

test('different bank operation IDs remain separate even with identical time, sum, and merchant', () => {
  const other = {...operation,id:'alfa_2222222222222222222222222222222222222222'};
  assert.equal(isAlfaOperationDuplicate([other],operation),false);
});

test('legacy manual transactions without bank IDs still use conservative fallback', () => {
  const legacy = {...operation,id:'manual-legacy'};
  assert.equal(isAlfaOperationDuplicate([legacy],operation),true);
});

test('legacy fallback requires matching type, amount, time and merchant', () => {
  const legacy = {...operation,id:'legacy',type:'income'};
  assert.equal(isAlfaOperationDuplicate([legacy],operation),false);
});

test('no existing transaction means not a duplicate', () => {
  assert.equal(isAlfaOperationDuplicate([],operation),false);
});

import {createAlfaDuplicateLookup} from '../utils/alfaDuplicates.ts';
test('indexed matching preserves the original predicate at time boundaries and for legacy rows',()=>{
 const t=Date.parse(operation.date);
 const history=Array.from({length:3000},(_,i)=>({...operation,id:'alfa_'+i,date:new Date(t+i*3000).toISOString()}));
 history.push({...operation,id:'legacy',date:new Date(t-1750).toISOString()});
 history.push({...operation,id:'legacy-invalid',date:'invalid'});
 const lookup=createAlfaDuplicateLookup(history);
 for(const offset of [-4000,-3750,-3749,-2000,-1750,-1,0,249,250,251,4000]){
  for(const id of ['alfa_new','alfa_0','legacy-new']){
   const row={...operation,id,date:new Date(t+offset).toISOString()};
   assert.equal(lookup(row),isAlfaOperationDuplicate(history,row));
  }
 }
 assert.equal(lookup({...operation,id:'alfa_new',date:'invalid'}),false);
});

test('approximate duplicate detection respects known distinct family owners',()=>{
 const incoming={...operation,memberId:'member-a'};
 const saved={...incoming,id:'legacy',memberId:'member-b'};
 assert.equal(isAlfaOperationDuplicate([saved],incoming),false);
 assert.equal(createAlfaDuplicateLookup([saved])(incoming),false);
 assert.equal(createAlfaDuplicateLookup([{...saved,memberId:'member-a'}])(incoming),true);
});
test('one kopeck difference is never treated as equal money',()=>{
 const incoming={...operation,amount:10.01};
 const saved={...incoming,id:'legacy',amount:10};
 assert.equal(isAlfaOperationDuplicate([saved],incoming),false);
 assert.equal(createAlfaDuplicateLookup([saved])(incoming),false);
 assert.equal(createAlfaDuplicateLookup([{...saved,amount:10.01}])(incoming),true);
});
test('missing or blank raw notes do not prove merchant equality',()=>{
 for(const rawNote of [undefined,'','   ']){
  const incoming={...operation,rawNote,note:'Магазин А'};
  const saved={...incoming,id:'legacy',note:'Магазин Б'};
  assert.equal(isAlfaOperationDuplicate([saved],incoming),false);
  assert.equal(createAlfaDuplicateLookup([saved])(incoming),false);
  assert.equal(createAlfaDuplicateLookup([{...saved,note:incoming.note}])(incoming),true);
 }
});
test('unknown legacy owner retains conservative matching; exact bank identity is unchanged',()=>{
 const incoming={...operation,memberId:'a'};
 assert.equal(createAlfaDuplicateLookup([{...operation,id:'legacy'}])(incoming),true);
 assert.equal(createAlfaDuplicateLookup([{...incoming,memberId:'b'}])(incoming),true);
});
