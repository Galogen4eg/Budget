import test from 'node:test';
import assert from 'node:assert/strict';
import {analyticsMoneyAxis,analyticsMoneyAxisWidth,formatAnalyticsAxisAmount} from '../utils/analyticsMoneyAxis.ts';

test('one kopeck has exactly two distinct whole-kopeck ticks',()=>{
 assert.deepEqual(analyticsMoneyAxis(0.01),{domainMax:0.01,ticks:[0,0.01]});
 assert.equal(formatAnalyticsAxisAmount(0),'0');
 assert.equal(formatAnalyticsAxisAmount(0.01),'0,01');
});
test('sub-ruble scales use evenly spaced integer kopecks, cover the maximum and stay compact',()=>{
 for(let k=1;k<=100;k++){
  const max=k/100,{domainMax,ticks}=analyticsMoneyAxis(max);
  assert.ok(domainMax>=max);
  assert.ok(ticks.length>=2&&ticks.length<=5);
  assert.equal(ticks[0],0);
  assert.equal(ticks.at(-1),domainMax);
  const values=ticks.map(v=>Math.round(v*100));
  assert.ok(ticks.every((v,i)=>Math.abs(v*100-values[i])<1e-8));
  assert.ok(values.slice(1).every((v,i)=>v-values[i]===values[1]));
  assert.equal(new Set(ticks.map(formatAnalyticsAxisAmount)).size,ticks.length);
 }
});
test('larger scales keep the existing compact notation and automatic ticks',()=>{
 for(const value of [1.01,123,1000,987654321])assert.deepEqual(analyticsMoneyAxis(value),{domainMax:value,ticks:undefined});
 assert.equal(formatAnalyticsAxisAmount(0.25),'0,25');
 assert.equal(formatAnalyticsAxisAmount(1000),'1 тыс.');
});

test('Axis width supports automatic ticks and exact small/empty domains',()=>{for(const n of [0,.01,1,1.01,142800,987654321]){assert.ok(analyticsMoneyAxisWidth(n,true)>=62);assert.ok(analyticsMoneyAxisWidth(n,false)>=80);}});
