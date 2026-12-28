import test from 'node:test';
import assert from 'node:assert/strict';
import {savingsGoalProgress} from '../utils/savingsGoalProgress.ts';

test('goals round display consistently but keep underlying precision',()=>{
  const partial=savingsGoalProgress(1000,125.55);
  assert.equal(partial.displayPercent,12);
  assert.ok(Math.abs(partial.percent-12.555)<1e-8);
  assert.equal(partial.remainingCents,87445);
  assert.equal(partial.complete,false);
  assert.equal(savingsGoalProgress(100,0).displayPercent,0);
});
test('a goal is not displayed at 100% while one kopeck short',()=>{
  const result=savingsGoalProgress(1_000_000,999_999.99);
  assert.equal(result.displayPercent,99);
  assert.equal(result.complete,false);
  assert.equal(result.remainingCents,1);
  for(const amount of [100,125]) assert.deepEqual(savingsGoalProgress(100,amount),{percent:100,displayPercent:100,complete:true,remainingCents:0});
});
test('invalid or unsafe amounts do not become progress values',()=>{
  for(const [target,current] of [[0,0],[-100,10],[0.001,0],[100,-0.001],[Infinity,0],[100,Infinity],[100,NaN],[1e15,3],[100,1e15]]) {
    assert.equal(savingsGoalProgress(target,current),null);
  }
});
