import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDebtLinkHistorySafe} from '../utils/debtEdit.ts';
const bill={id:'e',name:'Кредит',amount:100,day:1,remind:false,linkedDebtId:'d'};
const history={'2026-10':['e']};
test('ordinary edits preserve a paid linked bill',()=>{
 assert.doesNotThrow(()=>assertDebtLinkHistorySafe([bill],[{...bill,amount:150}],history));
});
test('unlink, reassignment and deletion cannot erase or move paid history',()=>{
 for(const next of [[],[{...bill,linkedDebtId:null}],[{...bill,linkedDebtId:'other'}]])assert.throws(()=>assertDebtLinkHistorySafe([bill],next,history),/истори/i);
});
test('new debt link cannot inherit historical payment marks',()=>{
 assert.throws(()=>assertDebtLinkHistorySafe([{...bill,linkedDebtId:null}],[bill],history),/истори/i);
});
test('explicit transaction referencing the bill protects its original association',()=>{
 assert.throws(()=>assertDebtLinkHistorySafe([bill],[],{},[{linkedExpenseId:'e'}]),/операци/i);
});
test('unpaid link changes and unrelated regular payments remain available',()=>{
 assert.doesNotThrow(()=>assertDebtLinkHistorySafe([bill],[{...bill,linkedDebtId:null}],{}));
 assert.doesNotThrow(()=>assertDebtLinkHistorySafe([{...bill,linkedDebtId:null}],[],history));
});

test('a genuinely new linked bill may be created together with its first payment mark',()=>{
 assert.doesNotThrow(()=>assertDebtLinkHistorySafe([], [bill], {}, [], history));
});
test('existing bills may not be reassigned and marked in the same edit',()=>{
 assert.throws(()=>assertDebtLinkHistorySafe([{...bill,linkedDebtId:null}],[bill],{},[],history),/истори/i);
});
test('orphaned historical marks still prevent reusing a deleted bill ID',()=>{
 assert.throws(()=>assertDebtLinkHistorySafe([], [bill], history),/истори/i);
});
