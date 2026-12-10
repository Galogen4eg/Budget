import test from 'node:test';
import assert from 'node:assert/strict';
import {isAlfaFormatConflict,findAlfaFormatConflicts,assertNoAlfaFormatConflicts,AlfaFormatConflictError} from '../utils/alfaFormatConflicts.ts';
import {isPotentialDuplicate} from '../utils/duplicateReview.ts';
import {readFileSync} from 'node:fs';
const id=n=>'alfa_'+n.toString(16).padStart(40,'0');
const row=(n,rawNote,patch={})=>({id:id(n),rawNote,note:'Покупка',date:'2026-01-01T21:00:00.000Z',memberId:'test-owner',amount:123.45,type:'expense',...patch});
const variants=[
  ['City\\MAGNIT MM EXAMPLE','City/MAGNIT MM EXAMPLE'],
  ['City\\DODO PIZZA EXAMPL','City/DODO PIZZA EXAMPLE-8'],
  ['City\\PARKING','City/.PARKING.'],
  ['City\\STORE NAME 2873','City/STORE NAME-2873'],
  ['City\\DELIVERY SHOP YM','City/DELIVERY SHOP_YM'],
  ['City\\Coffee Like Y Kir','City/Coffee Like Y.Kirova18']
];
test('separator, punctuation and bounded truncation open manual review, not auto equality',()=>{
  for(const [a,b] of variants){
    const left=row(1,a),right=row(2,b);
    assert.equal(isAlfaFormatConflict(left,right),true);
    assert.equal(isPotentialDuplicate(left,right),true);
    assert.equal(findAlfaFormatConflicts([right],[left]).length,1);
    assert.throws(()=>assertNoAlfaFormatConflicts([right],[left]),AlfaFormatConflictError);
  }
});
test('three legitimate same-description 10000 transfers survive',()=>{
  const rows=[1,2,3].map(n=>row(n,'Synthetic transfer',{type:'income',amount:10000}));
  assert.deepEqual(findAlfaFormatConflicts(rows,[]),[]);
  assert.deepEqual(findAlfaFormatConflicts(rows,rows.slice(0,2)),[]);
  assert.equal(isPotentialDuplicate(rows[0],rows[1]),false);
});
test('same statement exact IDs and multiple real purchases are not blocked',()=>{
  const a=row(1,variants[0][0]),b=row(2,variants[0][1]);
  assert.deepEqual(findAlfaFormatConflicts([a,b],[a]),[]);
  assert.deepEqual(findAlfaFormatConflicts([b],[a,b]),[]);
  assert.deepEqual(findAlfaFormatConflicts([a,b],[a,b]),[]);
  assert.deepEqual(findAlfaFormatConflicts([a,b],[]),[]);
});
test('different owners, amounts, times, directions, cities and unrelated merchants never match',()=>{
  const a=row(1,variants[0][0]);
  for(const patch of [{memberId:'other'},{memberId:''},{amount:123.46},{date:'2026-01-02T21:00:00.000Z'},{type:'income'},{rawNote:'Other/MAGNIT MM EXAMPLE'},{rawNote:'City/ANOTHER MERCHANT'},{rawNote:'City\\MAGNIT MM EXAMPLE'}])
    assert.equal(isAlfaFormatConflict(a,row(2,variants[0][1],patch)),false);
});
test('automatic import guard precedes stageAlfaReview; manual parser guard precedes return',()=>{
  const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
  const parser=readFileSync(new URL('../utils/alfaParser.ts',import.meta.url),'utf8');
  const pre=app.indexOf('assertNoAlfaFormatConflicts(allRows,');
  assert.ok(pre>=0&&pre<app.indexOf('const created=await stageAlfaReview'));
  const manual=parser.indexOf('assertNoAlfaFormatConflicts(bankIdentities,existingTransactions)');
  assert.ok(manual>=0&&manual<parser.indexOf('resolve(allParsedTransactions)'));
});
