import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { connectFirestoreEmulator, terminate, doc, getDoc, getDocs, collection, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { saveTransactionWithGoal, deleteTransactionWithGoal, saveAppSettingsPatch, saveAppSettings, saveSettings, updateItem, commitMandatoryPaymentBundle, saveShoppingMerge } from '../utils/db';
import { monthlyMoneyTotals } from '../utils/budgetFinancialMath';
import {captureTransactionEditSnapshot} from '../utils/transactionEditMutation';
import type { Transaction, SavingsGoal, ShoppingItem, Debt, AppSettings } from '../types';

// These tests MUST NEVER contact a real Firebase project.
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') {
  throw new Error('Refusing CRUD test without the local Firestore Emulator');
}
connectFirestoreEmulator(db, '127.0.0.1', 8080);
after(async () => { await terminate(db); });
const createFamily = () => 'crud-ci-' + randomUUID();
const transaction = (id: string, amount: number, memberId='papa'): Transaction => ({
  id, amount, memberId, category: 'food', note: 'Test expense',
  type: 'expense', date: '2026-11-23T12:00:00.000Z'
});
const goal = (id: string, currentAmount=100): SavingsGoal => ({
  id, title: 'Test savings', targetAmount: 1000,
  currentAmount, icon: 'wallet', color: '#4A7C59'
});
const transactionRef = (family: string, id: string) => doc(db, 'families', family, 'transactions', id);
const goalRef = (family: string, id: string) => doc(db, 'families', family, 'goals', id);

test('Firestore emulator: create, edit, delete and recompute family totals in kopecks', async () => {
  const family=createFamily();
  const a=transaction('a', 0.1);
  const b={...transaction('b', 0.2, 'mama'), type:'income' as const};
  await saveTransactionWithGoal(family,a,false);
  await saveTransactionWithGoal(family,b,false);
  assert.equal((await getDoc(transactionRef(family,'a'))).data()?.amount,0.1);
  assert.equal((await getDoc(transactionRef(family,'b'))).data()?.memberId,'mama');
  let rows=(await getDocs(collection(db,'families',family,'transactions'))).docs.map(d=>d.data() as Transaction);
  assert.deepEqual(monthlyMoneyTotals(rows),{income:0.2,expense:0.1,net:0.1});
  await saveTransactionWithGoal(family,{...a,amount:10.55,note:'Edited'},true,undefined,false,{expected:captureTransactionEditSnapshot(a),subcategoryTouched:false});
  assert.equal((await getDoc(transactionRef(family,'a'))).data()?.note,'Edited');
  rows=(await getDocs(collection(db,'families',family,'transactions'))).docs.map(d=>d.data() as Transaction);
  assert.deepEqual(monthlyMoneyTotals(rows),{income:0.2,expense:10.55,net:-10.35});
  await deleteTransactionWithGoal(family,'a');
  assert.equal((await getDoc(transactionRef(family,'a'))).exists(),false);
  assert.equal((await getDoc(transactionRef(family,'b'))).exists(),true);
});

test('Firestore emulator: duplicate create and stale edit rejected; repeated deletion is idempotent', async () => {
  const family=createFamily();
  const a=transaction('unique',125.25);
  await saveTransactionWithGoal(family,a,false);
  await assert.rejects(saveTransactionWithGoal(family,{...a,amount:999},false),/существует/);
  assert.equal((await getDoc(transactionRef(family,'unique'))).data()?.amount,125.25);
  await assert.rejects(saveTransactionWithGoal(family,transaction('missing',10),true,undefined,false,{expected:captureTransactionEditSnapshot(transaction('missing',10)),subcategoryTouched:false}),/удалена/);
  assert.equal(await deleteTransactionWithGoal(family,'unique'),true);
  assert.equal(await deleteTransactionWithGoal(family,'unique'),false);
  assert.equal((await getDoc(transactionRef(family,'unique'))).exists(),false);
});

test('Firestore emulator: goal transfers move between goals with identical amount and undo on delete', async () => {
  const family=createFamily();
  await setDoc(goalRef(family,'g1'),goal('g1',100));
  await setDoc(goalRef(family,'g2'),goal('g2',200));
  const transfer={...transaction('transfer',20.15),category:'savings',linkedGoalId:'g1'};
  await saveTransactionWithGoal(family,transfer,false);
  assert.equal((await getDoc(goalRef(family,'g1'))).data()?.currentAmount,120.15);
  await saveTransactionWithGoal(family,{...transfer,linkedGoalId:'g2'},true,undefined,false,{expected:captureTransactionEditSnapshot(transfer),subcategoryTouched:false});
  assert.equal((await getDoc(goalRef(family,'g1'))).data()?.currentAmount,100);
  assert.equal((await getDoc(goalRef(family,'g2'))).data()?.currentAmount,220.15);
  assert.equal(await deleteTransactionWithGoal(family,'transfer'),true);
  assert.equal((await getDoc(goalRef(family,'g2'))).data()?.currentAmount,200);
  assert.equal(await deleteTransactionWithGoal(family,'transfer'),false);
  assert.equal((await getDoc(goalRef(family,'g2'))).data()?.currentAmount,200);
  assert.equal((await getDoc(transactionRef(family,'transfer'))).exists(),false);
});

test('Firestore emulator: stale transfer edit cannot apply a goal delta twice; a fresh edit uses the latest goal total',async()=>{
 const family=createFamily(),cashGoal=goal('combined',100);
 await setDoc(goalRef(family,cashGoal.id),cashGoal);
 const original={...transaction('stale-transfer',20),category:'savings',linkedGoalId:cashGoal.id};
 await saveTransactionWithGoal(family,original,false);
 const peer={...original,amount:30};
 const staleIntent={expected:captureTransactionEditSnapshot(original),subcategoryTouched:false};
 await saveTransactionWithGoal(family,peer,true,undefined,false,staleIntent);
 await assert.rejects(saveTransactionWithGoal(family,{...original,amount:40},true,undefined,false,staleIntent),/Операция изменилась/);
 assert.deepEqual((await getDoc(transactionRef(family,original.id))).data(),peer);
 assert.equal((await getDoc(goalRef(family,cashGoal.id))).data()?.currentAmount,130);
 await saveTransactionWithGoal(family,{...transaction('new-contribution',7),category:'savings',linkedGoalId:cashGoal.id},false);
 assert.equal((await getDoc(goalRef(family,cashGoal.id))).data()?.currentAmount,137);
 await saveTransactionWithGoal(family,{...peer,amount:45},true,undefined,false,{expected:captureTransactionEditSnapshot(peer),subcategoryTouched:false});
 assert.equal((await getDoc(goalRef(family,cashGoal.id))).data()?.currentAmount,152);
});
test('Firestore emulator: prior linked goal deleted after editor opening cannot be recreated from stale metadata',async()=>{
 const family=createFamily(),priorGoal=goal('deleted-goal',100);
 const before={...transaction('old-transfer',20),category:'savings',linkedGoalId:priorGoal.id};
 await setDoc(goalRef(family,priorGoal.id),priorGoal);
 await saveTransactionWithGoal(family,before,false);
 await deleteDoc(goalRef(family,priorGoal.id));
 for(const amount of [25,20])await assert.rejects(saveTransactionWithGoal(family,{...before,amount},true,priorGoal,false,{expected:captureTransactionEditSnapshot(before),subcategoryTouched:false}),/Накопительная цель удалена/);
 assert.equal((await getDoc(goalRef(family,priorGoal.id))).exists(),false);
 assert.deepEqual((await getDoc(transactionRef(family,before.id))).data(),before);
});
test('Firestore emulator: exact leaf to parent removes just subcategory, untouched metadata and date-only survive',async()=>{
 const family=createFamily();
 await setDoc(doc(db,'families',family,'categories','food'),{id:'food',label:'Food',transactionType:'expense'});
 await setDoc(doc(db,'families',family,'categories','leaf'),{id:'leaf',label:'Leaf',parentId:'food',transactionType:'expense'});
 const before={...transaction('legacy',100),date:'2027-01-01',category:'leaf',subcategory:'Legacy Leaf',projectId:'p',bankMeta:{unchanged:true}};
 await setDoc(transactionRef(family,'legacy'),before);
 const unchanged={...before,note:'renamed'};
 await saveTransactionWithGoal(family,unchanged,true,undefined,false,{expected:captureTransactionEditSnapshot(before),subcategoryTouched:false});
 assert.deepEqual((await getDoc(transactionRef(family,'legacy'))).data(),unchanged);
 const {projectId,bankMeta,subcategory,...parent}=unchanged;
 await saveTransactionWithGoal(family,{...parent,category:'food'},true,undefined,false,{expected:captureTransactionEditSnapshot(unchanged),subcategoryTouched:true});
 assert.deepEqual((await getDoc(transactionRef(family,'legacy'))).data(),{...parent,category:'food',projectId,bankMeta});
});

test('Firestore emulator: missing savings target refuses new write and preserves data', async () => {
  const family=createFamily();
  const t={...transaction('bad-transfer',50),category:'savings',linkedGoalId:'absent-goal'};
  await assert.rejects(saveTransactionWithGoal(family,t,false),/удалена/);
  assert.equal((await getDoc(transactionRef(family,'bad-transfer'))).exists(),false);
});

test('Firestore emulator: mandatory payment create/edit/delete and manual flags preserve unrelated months', async () => {
  const family=createFamily();
  const user='family-user-1';
  const settingsRef=doc(db,'families',family,'config','settings');
  const bill={id:'electric',name:'Электричество',amount:499.99,day:18,remind:true};
  await saveAppSettingsPatch(family,user,{
    mandatoryExpenses:[bill],
    manualPaidExpenses:{'2026-11':['electric']}
  });
  let saved=(await getDoc(settingsRef)).data()!;
  assert.equal(saved.mandatoryExpenses[0].amount,499.99);
  assert.deepEqual(saved.manualPaidExpenses['2026-11'],['electric']);
  // The second member's edit updates only the required shared keys.
  await saveAppSettingsPatch(family,'family-user-2',{
    mandatoryExpenses:[{...bill,amount:525.05}],
    manualPaidExpenses:{'2026-12':[]}
  });
  saved=(await getDoc(settingsRef)).data()!;
  assert.equal(saved.mandatoryExpenses[0].amount,525.05);
  assert.deepEqual(saved.manualPaidExpenses['2026-11'],['electric']);
  assert.deepEqual(saved.manualPaidExpenses['2026-12'],[]);
  await saveAppSettingsPatch(family,user,{
    mandatoryExpenses:[],
    manualPaidExpenses:{'2026-11':[]}
  });
  saved=(await getDoc(settingsRef)).data()!;
  assert.deepEqual(saved.mandatoryExpenses,[]);
  assert.deepEqual(saved.manualPaidExpenses['2026-11'],[]);
});

test('Firestore emulator: linked debt can be marked paid and detached without losing the debt balance', async () => {
  const family=createFamily();
  const ref=doc(db,'families',family,'debts','loan-1');
  await setDoc(ref,{id:'loan-1',name:'Кредит',currentBalance:2500,paidThisMonth:false});
  await updateItem(family,'debts','loan-1',{linkedExpenseId:'bill-1',paidThisMonth:true});
  let saved=(await getDoc(ref)).data()!;
  assert.equal(saved.linkedExpenseId,'bill-1');
  assert.equal(saved.paidThisMonth,true);
  assert.equal(saved.currentBalance,2500);
  await updateItem(family,'debts','loan-1',{linkedExpenseId:null,paidThisMonth:false});
  saved=(await getDoc(ref)).data()!;
  assert.equal(saved.linkedExpenseId,null);
  assert.equal(saved.paidThisMonth,false);
  assert.equal(saved.currentBalance,2500);
  await assert.rejects(updateItem(family,'debts','missing-debt',{paidThisMonth:true}));
  assert.equal((await getDoc(doc(db,'families',family,'debts','missing-debt'))).exists(),false);
});

test('Firestore emulator: mandatory payment and debt update commit together', async () => {
  const family=createFamily();
  const config=doc(db,'families',family,'config','settings');
  const debt=doc(db,'families',family,'debts','loan-atomic');
  const bill={id:'bill-atomic',name:'Ипотека',amount:1200.25,day:15,remind:true,linkedDebtId:'loan-atomic'};
  await setDoc(debt,{id:'loan-atomic',name:'Ипотека',currentBalance:20000,paidThisMonth:false});
  await commitMandatoryPaymentBundle(family,'member-a',{
    mandatoryExpenses:[bill],
    manualPaidExpenses:{'2026-11':['bill-atomic']}
  },[{id:'loan-atomic',changes:{linkedExpenseId:'bill-atomic',paidThisMonth:true}}]);
  let shared=(await getDoc(config)).data()!;
  let savedDebt=(await getDoc(debt)).data()!;
  assert.equal(shared.mandatoryExpenses[0].amount,1200.25);
  assert.deepEqual(shared.manualPaidExpenses['2026-11'],['bill-atomic']);
  assert.equal(savedDebt.linkedExpenseId,'bill-atomic');
  assert.equal(savedDebt.paidThisMonth,true);
  assert.equal(savedDebt.currentBalance,20000);

  // A recorded paid obligation cannot be detached or erased in the same
  // operation. Reject the entire bundle before either document is written.
  await assert.rejects(commitMandatoryPaymentBundle(family,'member-b',{
    mandatoryExpenses:[],
    manualPaidExpenses:{'2026-11':[]}
  },[{id:'loan-atomic',changes:{linkedExpenseId:null,paidThisMonth:false}}]),/истори/i);
  assert.deepEqual((await getDoc(config)).data(),shared);
  assert.deepEqual((await getDoc(debt)).data(),savedDebt);

  // Explicitly remove the erroneous manual mark first, keeping the link
  // and debt balance. The now-unpaid obligation can then be removed.
  await commitMandatoryPaymentBundle(family,'member-b',{
    mandatoryExpenses:[bill],
    manualPaidExpenses:{'2026-11':[]}
  },[{id:'loan-atomic',changes:{paidThisMonth:false}}]);
  assert.equal((await getDoc(debt)).data()?.currentBalance,20000);
  assert.equal((await getDoc(debt)).data()?.linkedExpenseId,'bill-atomic');
  assert.deepEqual((await getDoc(config)).data()?.manualPaidExpenses['2026-11'],[]);
  await commitMandatoryPaymentBundle(family,'member-b',{
    mandatoryExpenses:[],
    manualPaidExpenses:{'2026-11':[]}
  },[{id:'loan-atomic',changes:{linkedExpenseId:null,paidThisMonth:false}}]);
  shared=(await getDoc(config)).data()!;
  savedDebt=(await getDoc(debt)).data()!;
  assert.deepEqual(shared.mandatoryExpenses,[]);
  assert.deepEqual(shared.manualPaidExpenses['2026-11'],[]);
  assert.equal(savedDebt.linkedExpenseId,null);
  assert.equal(savedDebt.paidThisMonth,false);
});

test('Firestore emulator: missing linked debt rejects the entire obligation change', async () => {
  const family=createFamily();
  const config=doc(db,'families',family,'config','settings');
  const bill={id:'bill-existing',name:'Аренда',amount:999.05,day:11,remind:false};
  await saveAppSettingsPatch(family,'member-a',{
    mandatoryExpenses:[bill],manualPaidExpenses:{'2026-11':[]}
  });
  const desired={...bill,amount:5000.01};
  await assert.rejects(commitMandatoryPaymentBundle(family,'member-b',{
    mandatoryExpenses:[desired],
    manualPaidExpenses:{'2026-11':['bill-existing']}
  },[{id:'missing-linked-debt',changes:{paidThisMonth:true}}]),/удалён/);
  const saved=(await getDoc(config)).data()!;
  assert.equal(saved.mandatoryExpenses[0].amount,999.05);
  assert.deepEqual(saved.manualPaidExpenses['2026-11'],[]);
  assert.equal((await getDoc(doc(db,'families',family,'debts','missing-linked-debt'))).exists(),false);
});

test('Firestore emulator: new future marks reject atomically, legacy future removal preserves debt and bill', async () => {
  const family=createFamily(), config=doc(db,'families',family,'config','settings');
  const next=new Date(), futureDate=new Date(next.getFullYear(),next.getMonth()+1,1);
  const future=`${futureDate.getFullYear()}-${String(futureDate.getMonth()+1).padStart(2,'0')}`;
  const bill={id:'legacy-future',name:'Test bill',amount:100,day:15,remind:false,linkedDebtId:'loan'};
  const other={id:'unpaid',name:'Test regular',amount:20,day:5,remind:false};
  const loan={id:'loan',name:'Test debt',totalAmount:1000,currentBalance:500,monthlyPayment:200,linkedExpenseId:bill.id,color:'#4A7C59'};
  const debtRef=doc(db,'families',family,'debts',loan.id);
  const initial={mandatoryExpenses:[bill,other],manualPaidExpenses:{[future]:[bill.id]}};
  await setDoc(config,initial);await setDoc(debtRef,loan);
  const patch=(ids:string[])=>({mandatoryExpenses:[bill,other],manualPaidExpenses:{[future]:ids}});
  await assert.rejects(commitMandatoryPaymentBundle(family,'member-a',patch([bill.id,other.id]),[{id:loan.id,changes:{currentBalance:400}}]),/Будущий период/);
  assert.deepEqual((await getDoc(config)).data(),initial);assert.deepEqual((await getDoc(debtRef)).data(),loan);
  await assert.rejects(commitMandatoryPaymentBundle(family,'member-a',patch([]),[{id:loan.id,changes:{currentBalance:400}}]),/отдельно от изменения долга/);
  assert.deepEqual((await getDoc(config)).data(),initial);assert.deepEqual((await getDoc(debtRef)).data(),loan);
  await commitMandatoryPaymentBundle(family,'member-a',patch([bill.id]),[],initial);
  await commitMandatoryPaymentBundle(family,'member-a',patch([]),[{id:loan.id,changes:{}}]);
  assert.deepEqual((await getDoc(config)).data(),patch([]));assert.deepEqual((await getDoc(debtRef)).data(),loan);
});

test('Firestore emulator: generic settings forbid new future IDs but preserve historical edits and explicit legacy cleanup',async()=>{
 const family=createFamily(),user='fixture-user',shared=doc(db,'families',family,'config','settings'),personal=doc(db,'families',family,'members',user,'config','settings');
 const d=new Date(),n=new Date(d.getFullYear(),d.getMonth()+1,1);
 const future=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
 const history={[future]:['legacy'],'2026-11':['historical']},initial={manualPaidExpenses:history};
 const own={personalManualPaidExpenses:history};await setDoc(shared,initial);await setDoc(personal,own);
 const bad={manualPaidExpenses:{[future]:['legacy','new']},personalManualPaidExpenses:{[future]:['new']},theme:'dark' as const};
 await assert.rejects(saveAppSettingsPatch(family,user,bad),/Будущий период/);
 await assert.rejects(saveAppSettings(family,user,bad as AppSettings),/Будущий период/);
 await assert.rejects(saveSettings(family,bad as AppSettings),/Будущий период/);
 await assert.rejects(saveAppSettingsPatch(family,user,{personalManualPaidExpenses:{[future]:['legacy','new']}}),/Будущий период/);
 assert.deepEqual((await getDoc(shared)).data(),initial);assert.deepEqual((await getDoc(personal)).data(),own);
 await saveAppSettingsPatch(family,user,{manualPaidExpenses:{[future]:['legacy'],'2026-12':['current-historical']},personalManualPaidExpenses:{[future]:[]}});
 assert.deepEqual((await getDoc(shared)).data()?.manualPaidExpenses,{...history,'2026-12':['current-historical']});
 assert.deepEqual((await getDoc(personal)).data()?.personalManualPaidExpenses,{...history,[future]:[]});
 await saveAppSettingsPatch(family,user,{manualPaidExpenses:{}});
 assert.deepEqual((await getDoc(shared)).data()?.manualPaidExpenses,{});
});

// Two stale observations; real transactional writes must accumulate both additions.
test('DEF-167: stale shopping additions preserve both quantities and current metadata', async () => {
  const family=createFamily();
  const ref=doc(db,'families',family,'shopping','milk');
  const original:ShoppingItem={id:'milk',title:'Молоко',amount:'1',unit:'л',category:'dairy',memberId:'member-a',completed:false,priority:'medium',note:'Keep original note'};
  await setDoc(ref,original);
  const a=(await getDoc(ref)).data() as ShoppingItem;
  const b=(await getDoc(ref)).data() as ShoppingItem;
  const intent=(amount:string,memberId:string):Omit<ShoppingItem,'id'>=>({title:'Молоко',amount,unit:'л',memberId,category:'dairy',priority:'medium'});
  await saveShoppingMerge(family,[a],[intent('2','member-a')],'member-a');
  await updateItem(family,'shopping','milk',{note:'Updated by another member'});
  const committed=await saveShoppingMerge(family,[b],[intent('3','member-b')],'member-b');
  const saved=(await getDoc(ref)).data()!;
  assert.equal(saved.memberId,'member-a');
  assert.equal(saved.completed,false);
  assert.equal(saved.note,'Updated by another member');
  assert.equal(saved.amount,'6');
  assert.equal(committed.itemsToUpdateInDb[0].amount,'6');
  assert.equal(committed.itemsToUpdateInDb[0].note,'Updated by another member');
  const c=saved as ShoppingItem;
  await Promise.all([
    saveShoppingMerge(family,[c],[intent('0.125','member-a')],'member-a'),
    saveShoppingMerge(family,[c],[intent('0.025','member-b')],'member-b')
  ]);
  assert.equal((await getDoc(ref)).data()?.amount,'6.15');
  await updateItem(family,'shopping','milk',{completed:true});
  await assert.rejects(saveShoppingMerge(family,[c],[intent('1','member-a')],'member-a'),/изменился/);
  assert.equal((await getDoc(ref)).data()?.completed,true);
  console.log('PASS DEF-167 stale and simultaneous additions, metadata and completion protection');
});
test('DEF-167: missing target aborts entire shopping addition',async()=>{
  const family=createFamily();
  const stale:ShoppingItem={id:'missing',title:'Хлеб',amount:'1',unit:'шт',memberId:'member-a',category:'bakery',priority:'medium',completed:false};
  const {id,...incoming}=stale;
  await assert.rejects(saveShoppingMerge(family,[stale],[incoming,{...incoming,title:'Чай'}],'member-a'),/изменился/);
  assert.equal((await getDocs(collection(db,'families',family,'shopping'))).size,0);
});

test('Firestore emulator: stale obligation marks and debt balance abort the complete guarded bundle',async()=>{
 const family=createFamily(), config=doc(db,'families',family,'config','settings'), debtRef=doc(db,'families',family,'debts','guarded');
 const bill={id:'guarded-bill',name:'Кредит',amount:125.5,day:15,remind:false,linkedDebtId:'guarded'};
 const other={id:'other-bill',name:'Аренда',amount:200,day:10,remind:false};
 const debt:Debt={id:'guarded',name:'Кредит',totalAmount:1000.5,currentBalance:1000.5,monthlyPayment:125.5,color:'#4a7c59',linkedExpenseId:bill.id,paidThisMonth:false};
 const initial={mandatoryExpenses:[bill,other],manualPaidExpenses:{'2026-12':[]}};
 await setDoc(config,initial);await setDoc(debtRef,debt);
 const paid={...debt,currentBalance:875,paidThisMonth:true,manualPaymentAdjustment:{month:'2026-12',amount:125.5,balanceAfter:875}};
 await commitMandatoryPaymentBundle(family,'member-a',{mandatoryExpenses:[bill,other],manualPaidExpenses:{'2026-12':[bill.id]}},[{id:debt.id,changes:paid,expected:debt}],initial);
 const fresh=(await getDoc(config)).data()!;
 const saved=(await getDoc(debtRef)).data()!;
 await assert.rejects(commitMandatoryPaymentBundle(family,'member-b',{mandatoryExpenses:[bill,other],manualPaidExpenses:{'2026-12':[other.id]}},[],initial),/платежи изменились/i);
 await assert.rejects(commitMandatoryPaymentBundle(family,'member-b',{mandatoryExpenses:[bill,other],manualPaidExpenses:{'2026-12':[]}},[{id:debt.id,changes:{currentBalance:1000.5,paidThisMonth:false},expected:debt}],{mandatoryExpenses:fresh.mandatoryExpenses,manualPaidExpenses:fresh.manualPaidExpenses}),/данные долга изменились/i);
 assert.deepEqual((await getDoc(config)).data(),fresh);assert.deepEqual((await getDoc(debtRef)).data(),saved);
 await commitMandatoryPaymentBundle(family,'member-b',{mandatoryExpenses:[bill,other],manualPaidExpenses:{}},[{id:debt.id,changes:{notifyBefore:5},expected:paid}],{mandatoryExpenses:fresh.mandatoryExpenses,manualPaidExpenses:fresh.manualPaidExpenses});
 assert.deepEqual((await getDoc(config)).data(),fresh);assert.equal((await getDoc(debtRef)).data()?.notifyBefore,5);
});
