import assert from 'node:assert/strict';
import test from 'node:test';
import {orderWalletPins,readWalletPins,walletPinKey,writeWalletPins} from '../utils/walletPins.ts';
const storage=()=>{const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};

test('wallet pin preferences are local, account-and-family scoped, and contain card identifiers only',()=>{
 const disk=storage(), mine=walletPinKey('me','family',false);
 assert.equal(writeWalletPins(disk,mine,['1','5']),true);
 assert.deepEqual(readWalletPins(disk,mine),['1','5']);
 assert.equal(disk.values.get(mine),'["1","5"]');
 for(const k of [walletPinKey('other','family',false),walletPinKey('me','another',false),walletPinKey(undefined,null,true),null])assert.deepEqual(readWalletPins(disk,k),[]);
 assert.equal(walletPinKey('me',null,false),null);
});
test('pins are never returned as extra cards and ranking preserves both stable relative orders',()=>{
 const cards=['1','2','3','4'].map(id=>({id}));
 assert.deepEqual(orderWalletPins(cards,['4','2','foreign']).map(c=>c.id),['2','4','1','3']);
 assert.deepEqual(cards.map(c=>c.id),['1','2','3','4']);
});
test('unavailable or corrupt preferences fail safely',()=>{
 const disk=storage(),k=walletPinKey('me','family',false);
 for(const bad of ['{','true','{"id":"1"}']){disk.setItem(k,bad);assert.deepEqual(readWalletPins(disk,k),[]);}
 disk.setItem(k,'["1","",3,"1"]');assert.deepEqual(readWalletPins(disk,k),['1']);
 const unavailable={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
 assert.deepEqual(readWalletPins(unavailable,k),[]);assert.equal(writeWalletPins(unavailable,k,['1']),false);
});
