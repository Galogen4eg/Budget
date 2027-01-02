import test from 'node:test';
import assert from 'node:assert/strict';
import {captureTransactionEditSnapshot,assertTransactionEditUnchanged,assertValidEditedTransaction,assertTransactionEditScope,planEditedSubcategory,editedTransactionText,STALE_TRANSACTION_EDIT,LEGACY_TRANSACTION_EDIT,TRANSACTION_EDIT_SCOPE_CHANGED,TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE} from '../utils/transactionEditMutation.ts';
import {transactionSaveError} from '../utils/transactionSaveError.ts';
const row={id:'one',amount:100,category:'leaf',subcategory:'Legacy Leaf',type:'expense',memberId:'a',userId:'u',date:'2027-01-01',note:'Old',bankMeta:{flag:true,order:[1,null],details:{a:1,b:2}}};
const root={id:'food',label:'Food',transactionType:'expense'},leaf={id:'leaf',label:'Current leaf',parentId:'food',transactionType:'expense'},cats=[root,leaf];
const scope={uid:'u',actorMemberId:'a',policy:'family',displayScope:'all'};
const profiles=new Map([['a',{userId:'u'}],['b',{userId:'v'}],['child',{userId:null}]]);
test('an immutable snapshot compares all actual values, not just payment links or a few fields',()=>{
 const expected=captureTransactionEditSnapshot(row);
 assert.doesNotThrow(()=>assertTransactionEditUnchanged(expected,{...row,bankMeta:{details:{b:2,a:1},order:[1,null],flag:true},unused:undefined}));
 for(const changed of [{amount:200},{note:'New'},{subcategory:null},{linkedGoalId:'g'},{memberId:'b'},{date:'2027-01-01T12:00:00Z'},{bankMeta:{...row.bankMeta,order:[1,undefined]}},{bankMeta:{...row.bankMeta,order:[1,NaN]}}])assert.throws(()=>assertTransactionEditUnchanged(expected,{...row,...changed}),new RegExp(STALE_TRANSACTION_EDIT.replace('.','\\.')));
 const mutable={...row,bankMeta:{...row.bankMeta,details:{...row.bankMeta.details}}};const captured=captureTransactionEditSnapshot(mutable);mutable.bankMeta.details.a=3;
 assert.throws(()=>assertTransactionEditUnchanged(captured,mutable),/Операция изменилась/);
});
test('legacy financial normalization mismatch fails closed; explicit valid date correction and normal date-only remain safe',()=>{
 const expected=captureTransactionEditSnapshot(row);
 for(const changed of [{amount:-100},{amount:'100'},{amount:NaN},{type:'unknown'},{date:undefined}])assert.throws(()=>assertTransactionEditUnchanged(expected,{...row,...changed}),/требуют сверки/);
 assert.doesNotThrow(()=>assertValidEditedTransaction(row));
 const badDate={...row,date:'invalid old date'};
 assert.doesNotThrow(()=>assertTransactionEditUnchanged(captureTransactionEditSnapshot(badDate),badDate));
 assert.throws(()=>assertValidEditedTransaction(badDate),/Проверьте сумму и дату/);
 assert.doesNotThrow(()=>assertValidEditedTransaction({...badDate,date:'2027-02-01'}));
 const legacyFraction={...row,amount:100.123};assert.doesNotThrow(()=>assertTransactionEditUnchanged(captureTransactionEditSnapshot(legacyFraction),legacyFraction));assert.throws(()=>assertValidEditedTransaction(legacyFraction));
 assert.throws(()=>assertValidEditedTransaction({...row,date:'2027-02-30'}));
 for(const message of [STALE_TRANSACTION_EDIT,LEGACY_TRANSACTION_EDIT,TRANSACTION_EDIT_SCOPE_CHANGED,TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE])assert.equal(transactionSaveError(Error(message)),message);
});
test('subcategory mutation requires an explicit category action and server category type/ancestry',()=>{
 assert.deepEqual(planEditedSubcategory(row,{...row,note:'new'},false,[]),{kind:'preserve'});
 assert.throws(()=>planEditedSubcategory(row,{...row,category:'food'},false,cats),/Выберите категорию/);
 assert.deepEqual(planEditedSubcategory(row,{...row,category:'food',subcategory:undefined},true,cats),{kind:'delete'});
 assert.deepEqual(planEditedSubcategory(row,{...row,subcategory:'Current leaf'},true,cats),{kind:'set',value:'Current leaf'});
 assert.throws(()=>planEditedSubcategory(row,row,true,[leaf]),/Категория операции изменилась/);
 assert.throws(()=>planEditedSubcategory(row,{...row,category:'salary'},true,[{id:'salary',label:'Salary',transactionType:'income'}]),/Категория операции изменилась/);
});
test('ordinary edit binds actual actor and profile while joint permits valid member placeholders',()=>{
 const family={members:['u','v'],budgetPolicy:'family'};
 assert.doesNotThrow(()=>assertTransactionEditScope(scope,'u',family,profiles.get('a'),row,{...row,memberId:'b'},profiles));
 assert.doesNotThrow(()=>assertTransactionEditScope(scope,'u',family,profiles.get('a'),row,{...row,memberId:'child'},profiles));
 assert.throws(()=>assertTransactionEditScope(scope,'u',family,profiles.get('a'),row,{...row,memberId:'unknown'},profiles),/Участник операции недоступен/);
 assert.throws(()=>assertTransactionEditScope(scope,'v',family,profiles.get('a'),row,row,profiles),/Профиль или режим/);
 assert.throws(()=>assertTransactionEditScope(scope,'u',family,profiles.get('b'),row,row,profiles),/Профиль или режим/);
 assert.throws(()=>assertTransactionEditScope({...scope,displayScope:'own'},'u',family,profiles.get('a'),row,{...row,memberId:'b'},profiles),/только собственные/);
 assert.throws(()=>assertTransactionEditScope(scope,'u',{...family,budgetPolicy:'personal'},profiles.get('a'),row,row,profiles),/Профиль или режим/);
 assert.doesNotThrow(()=>assertTransactionEditScope({...scope,policy:'personal',displayScope:'own'},'u',{...family,budgetPolicy:'personal'},profiles.get('a'),row,row,profiles));
});

test('explicit category choice may not silently change ancestry or name after selection',()=>{
 const next={...row,subcategory:'Current leaf'};
 assert.deepEqual(planEditedSubcategory(row,next,true,cats,leaf),{kind:'set',value:'Current leaf'});
 assert.throws(()=>planEditedSubcategory(row,next,true,cats,{...leaf,parentId:'old-root'}),/Категория операции изменилась/);
 assert.throws(()=>planEditedSubcategory(row,next,true,cats,{...leaf,label:'Old leaf'}),/Категория операции изменилась/);
 assert.throws(()=>planEditedSubcategory(row,{...row,category:'food',subcategory:'Legacy Leaf'},true,cats),/Категория операции изменилась/);
});
test('unrelated edits preserve exact bank merchant and raw note including missing values and spaces',()=>{
 for(const data of [{payee:'BANK ORIGINAL',rawNote:'  BANK NOTE  '},{payee:undefined,rawNote:undefined},{payee:'',rawNote:''},{payee:null,rawNote:null}]){
  const before={...row,...data};
  assert.deepEqual(editedTransactionText(before,before.note,before.rawNote||'',before.note),data);
  assert.deepEqual(editedTransactionText(before,'New title',before.rawNote||'','New title'),{payee:'New title',rawNote:data.rawNote});
  assert.deepEqual(editedTransactionText(before,before.note,' New raw ',before.note),{payee:data.payee,rawNote:'New raw'});
 }
});
