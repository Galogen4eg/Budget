import test from 'node:test';
import assert from 'node:assert/strict';
import {isAlfaFormatConflict,findAlfaFormatConflicts,assertNoAlfaFormatConflicts,AlfaFormatConflictError,partitionAlfaFormatConflicts} from '../utils/alfaFormatConflicts.ts';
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
  const pre=app.indexOf('partitionAlfaFormatConflicts(allRows,');
  assert.ok(pre>=0&&pre<app.indexOf('const created=await stageAlfaReview'));
  const manual=parser.indexOf('assertNoAlfaFormatConflicts(bankIdentities,existingTransactions)');
  assert.ok(manual>=0&&manual<parser.indexOf('resolve(allParsedTransactions)'));
});

test('only ambiguous rows are excluded, including when multiple real transfers share date and amount',()=>{
  const saved=row(1,variants[0][0]),changed=row(2,variants[0][1]),newPurchase=row(3,'Other/NEW SHOP');
  const transfers=[4,5,6].map(n=>row(n,'Synthetic transfer',{type:'income',amount:10000}));
  const result=partitionAlfaFormatConflicts([changed,newPurchase,...transfers],[saved,transfers[0],transfers[1]]);
  assert.deepEqual([...result.blockedIds],[changed.id]);
  assert.deepEqual(result.allowed.map(row=>row.id),[newPurchase,...transfers].map(row=>row.id));
});
test('blocked rows cannot reach automatic writes or receive a complete XLSX ACK',()=>{
  const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
  const admission=readFileSync(new URL('../utils/alfaDuplicates.ts',import.meta.url),'utf8');
  assert.match(app,/admitAlfaReviewRows\(allRows,transactions,plan,format\.blockedIds\)/);
  assert.match(admission,/plan\.filter\(\(\{row\}\)=>!blockedIds\.has\(row\.id\)&&!duplicate\(row\)\)/);
  assert.match(app,/unverified:verified\.unverified\+blockedIds\.size/);
  assert.match(app,/if\(!result\.queued&&!result\.unverified\)window\.dispatchEvent/);
  assert.ok(app.indexOf('const conflicts=findAlfaFormatConflicts(originalRows,')<app.indexOf('await addAlfaItemsIdempotent(familyId,normalRows)'));
});
