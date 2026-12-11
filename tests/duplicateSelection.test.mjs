import test from 'node:test';
import assert from 'node:assert/strict';
import {isDuplicateSelectionSafe} from '../utils/duplicateReview.ts';
const groups=[{items:[{id:'a'},{id:'b'}]},{items:[{id:'c'},{id:'d'},{id:'e'}]}];
test('either record may be selected; at least one must remain in each group',()=>{
 for(const ids of [[],['a'],['b'],['a','c','d'],['b','c','e']])assert.equal(isDuplicateSelectionSafe(groups,new Set(ids)),true);
 for(const ids of [['a','b'],['c','d','e'],['a','unknown'],['unknown']])assert.equal(isDuplicateSelectionSafe(groups,new Set(ids)),false);
});
