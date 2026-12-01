import test from 'node:test';
import assert from 'node:assert/strict';
import { assertAlfaSavedOwner, verifyAlfaSavedRows } from '../utils/alfaSavedOwner.ts';
const ids=['alfa_'+'a'.repeat(40),'alfa_'+'b'.repeat(40)];
test('existing bank identity must belong to expected member',()=>{
 assert.doesNotThrow(()=>assertAlfaSavedOwner({memberId:'a'},'a'));
 for(const owner of ['b','',undefined])assert.throws(()=>assertAlfaSavedOwner({memberId:owner},'a'),/владелец/i);
 assert.throws(()=>assertAlfaSavedOwner({memberId:'a'},''),/владелец/i);
});
test('all original bank IDs must exist under the expected owner before cleanup',async()=>{
 const check=rows=>verifyAlfaSavedRows(ids,'a',async chunk=>chunk.map(id=>rows[id]));
 assert.equal(await check({[ids[0]]:{memberId:'a'},[ids[1]]:{memberId:'a'}}),true);
 assert.equal(await check({[ids[0]]:{memberId:'a'},[ids[1]]:{memberId:'b'}}),false);
 assert.equal(await check({[ids[0]]:{memberId:'a'}}),false);
 assert.equal(await check({[ids[0]]:{memberId:'a'},[ids[1]]:{}}),false);
});
test('invalid input never performs server reads',async()=>{
 let calls=0;
 const read=async()=>{calls++;return [{memberId:'a'}];};
 for(const [keys,member] of [[[],'a'],[['bad'],'a'],[ids,''],[[ids[0],ids[0]],'a']])assert.equal(await verifyAlfaSavedRows(keys,member,read),false);
 assert.equal(calls,0);
});
test('read failures propagate without claiming cleanup; check chunk cardinality',async()=>{
 await assert.rejects(verifyAlfaSavedRows(ids,'a',async()=>{throw Error('offline');}),/offline/);
 assert.equal(await verifyAlfaSavedRows(ids,'a',async()=>[{memberId:'a'}]),false);
});
