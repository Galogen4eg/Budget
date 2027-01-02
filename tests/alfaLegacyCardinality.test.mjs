import test from 'node:test';
import assert from 'node:assert/strict';
import {planAlfaDuplicates,admitAlfaReviewRows} from '../utils/alfaDuplicates.ts';
import {buildAlfaPreview} from '../utils/alfaPreview.ts';
const id=n=>'alfa_'+String(n).padStart(40,'0');
const row=(n,changes={})=>({id:id(n),date:'2026-03-19T10:09:10Z',memberId:'test-owner',amount:50,type:'expense',rawNote:'X',note:'X',category:'food',...changes});
const [a,b,c]=[row(1),row(2),row(3,{rawNote:'Y',note:'Y'})],l=row(0,{id:'manual-legacy'}),l2={...l,id:'manual-2'};
const res=(incoming,saved)=>{const p=planAlfaDuplicates(incoming,saved);return [p.exact,p.legacy,p.ambiguous].map(s=>[...s].sort());};
test('one historical row cannot account for two separate purchases',()=>{
 for(const rs of [[a,b,c],[c,b,a]])assert.deepEqual(res(rs,[l]),[[],[],[a.id,b.id]]);
});
test('exact ID first, remaining approximation only between unique endpoints',()=>{
 assert.deepEqual(res([b,a],[l,a]),[[a.id],[b.id],[]]);
 assert.deepEqual(res([a,b],[a]),[[a.id],[],[]]);assert.deepEqual(res([a],[l]),[[],[a.id],[]]);
 assert.deepEqual(res([a],[l,l2]),[[],[],[a.id]]);
 assert.deepEqual(res([a,b],[l,l2]),[[],[],[a.id,b.id]]);
});
test('only same known owners allow one-to-one; unknown held and different owner untouched',()=>{
 assert.deepEqual(res([a],[{...l,memberId:'not-owner'}]),[[],[],[]]);
 assert.deepEqual(res([a],[{...l,memberId:''}]),[[],[],[a.id]]);
});
test('compound keys obey kopeck precision, strict 2-second bound and original text matching',()=>{
 assert.deepEqual(res([a],[{...l,date:'2026-03-19T10:09:08Z'}]),[[],[],[]]);
 assert.deepEqual(res([a],[{...l,date:'2026-03-19T10:09:08.001Z'}]),[[],[a.id],[]]);
 for(const x of [{amount:50.001},{rawNote:'different',note:''},{type:'income'}])assert.deepEqual(res([a],[{...l,...x}]),[[],[],[]]);
});
test('read-only preview reports ambiguous rows as review, unrelated remains new',()=>{
 assert.deepEqual(buildAlfaPreview([a,b,c],[l],[],[{id:'food',transactionType:'expense'}],'test-owner').map(r=>r.kind),['review','review','new']);
});
test('same-second collision bucket handles large identical campaigns without enumerating pairs',()=>{
 const size=12000,ins=Array.from({length:size},(_,i)=>row(100+i)),hist=ins.map((x,i)=>({...x,id:'manual-'+i}));
 const out=planAlfaDuplicates(ins,hist);assert.equal(out.ambiguous.size,size);
});

test('automatic staging, verification and file retention make different claims; repeat remains idempotent',()=>{
 const plan=[a,b,c].map(row=>({row,reason:null}));
 const first=admitAlfaReviewRows([a,b,c],[l],plan,new Set([b.id]));
 assert.deepEqual(first.candidates.map(p=>p.row.id),[c.id]);assert.deepEqual(first.allowed.map(r=>r.id),[c.id]);assert.equal(first.blockedIds.size,2);
 const second=admitAlfaReviewRows([a,b,c],[l,c],plan,new Set());
 assert.deepEqual(second.candidates,[]);assert.deepEqual(second.allowed.map(r=>r.id),[c.id]);assert.equal(second.blockedIds.size,2);
});
test('malformed historical merchant text is ignored field-by-field, including unrelated dates',()=>{
 const badDesc={...l,rawNote:123,note:{old:'legacy'}};
 assert.deepEqual(res([a],[badDesc]),[[],[],[]]);
 assert.deepEqual(res([a],[{...badDesc,date:'2015-03-19T10:09:10Z'}]),[[],[],[]]);
 assert.deepEqual(res([a],[{...badDesc,rawNote:'X'}]),[[],[a.id],[]]);
 assert.deepEqual(res([a],[{...badDesc,note:'X'}]),[[],[a.id],[]]);
 assert.deepEqual(res([a],[{...l,amount:'50'}]),[[],[],[]]);
 assert.deepEqual(res([a],[badDesc,{...l,id:'valid'}]),[[],[a.id],[]]);
 const plan=[{row:a,reason:null}];assert.deepEqual(admitAlfaReviewRows([a],[badDesc],plan,new Set()).candidates,plan);
});
