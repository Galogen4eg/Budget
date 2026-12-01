import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAnalyticsCategoryLimit as resolve} from '../utils/analyticsCategoryLimit.ts';
const base={categoryId:'root',categories:[{id:'root'},{id:'child'},{id:'leaf'}],budgets:{root:100,child:25.01},month:new Date(2026,1,1),payeeFilter:null,matchesBudgetScope:true};
test('parent and selected child each use only their own exact monthly limit',()=>{
 assert.deepEqual(resolve(base),{applicable:true,limit:100});
 assert.deepEqual(resolve({...base,categoryId:'child'}),{applicable:true,limit:25.01});
 assert.deepEqual(resolve({...base,categoryId:'leaf'}),{applicable:true,limit:null});
 assert.deepEqual(resolve({...base,categoryId:'child',budgets:{root:100}}),{applicable:true,limit:null});
});
test('day, merchant, recipient and restricted ledger cannot claim monthly limit compliance',()=>{
 for(const patch of [{selectedDate:new Date(2026,1,5)},{merchantName:'Магазин'},{payeeFilter:'Магазин'},{matchesBudgetScope:false},{month:undefined},{month:new Date(NaN)}])assert.deepEqual(resolve({...base,...patch}),{applicable:false,limit:null});
});
test('all, missing and synthetic categories do not borrow a category limit',()=>{
 for(const categoryId of [null,'missing','uncategorized','all'])assert.deepEqual(resolve({...base,categoryId}),{applicable:false,limit:null});
});
test('invalid limits do not appear as configured and kopecks remain exact',()=>{
 for(const value of [0,-5,NaN,Infinity,0.001,Number.MAX_SAFE_INTEGER])assert.deepEqual(resolve({...base,budgets:{root:value}}),{applicable:true,limit:null});
 assert.deepEqual(resolve({...base,budgets:{root:0.01}}),{applicable:true,limit:0.01});
});
