import test from 'node:test';
import assert from 'node:assert/strict';
import {boundWarmMagnet,warmWaveLayout,warmMagnetInfluence,warmWaveTooltipX,nearestWarmDay,warmFutureDues,warmDueSummary,WARM_WAVE_HEIGHT,WARM_WAVE_HEADROOM} from '../utils/warmFiscalWave.ts';
import {sumMoney} from '../utils/budgetFinancialMath.ts';

const point=(day,amount,future=false)=>({dateObj:new Date(2026,0,day),label:String(day),amount,isFuture:future,futureAmount:future?amount:0});
test('wave preserves exact expense values, real future placeholders and honest threshold states',()=>{
 const points=[point(1,0),point(2,10.31),point(3,100.25),point(4,0,true),point(5,5.02,true),point(6,50)];
 const m=warmWaveLayout(points,50);
 assert.deepEqual(m.bars.map(b=>b.state),['zero','normal','over','future','future-recorded','normal']);
 assert.equal(sumMoney(m.bars.map(b=>b.amount)),165.58);
 assert.equal(m.bars[0].height,6);assert.equal(m.bars[3].height,6);
 assert.equal(m.bars[2].height,WARM_WAVE_HEIGHT-WARM_WAVE_HEADROOM);
 assert.ok(Math.abs(m.guideBottom-(WARM_WAVE_HEIGHT-WARM_WAVE_HEADROOM)*50/100.25)<.001);
});
test('zero, negative correction, sub-kopeck and guide geometry remain finite and semantically honest',()=>{
 const zero=warmWaveLayout([point(1,0)],0);assert.equal(zero.guideBottom,null);assert.equal(zero.bars[0].height,6);
 const p=warmWaveLayout([point(1,-10),point(2,.01),point(3,100)],50);
 assert.equal(p.bars[0].state,'correction');assert.equal(p.bars[0].negative,true);assert.equal(p.bars[1].amount,.01);
 assert.equal(p.bars[1].height,6);assert.equal(p.bars[2].height,p.positiveHeight);
 assert.ok(p.negativeHeight>0);assert.equal(p.guideBottom,p.negativeHeight+p.positiveHeight/2);
});
test('calendar-length wave is independent of recorded trailing future dates and does not invent amounts',()=>{
 for(const [year,month,days] of [[2025,1,28],[2024,1,29],[2026,3,30],[2026,0,31]]){
  const points=Array.from({length:days},(_,i)=>({label:String(i+1),dateObj:new Date(year,month,i+1),amount:0,isFuture:i>2}));
  const result=warmWaveLayout(points,0);
  assert.equal(result.bars.length,days);assert.equal(sumMoney(result.bars.map(b=>b.amount)),0);assert.equal(result.bars.at(-1).state,'future');
 }
});
test('future dues use only real unpaid balances and clamp recurring day to selected month end',()=>{
 const rows=[{expense:{id:'a',name:'А',day:31},amountNeeded:10.01,isPaid:false},{expense:{id:'b',name:'Б',day:31},amountNeeded:20.02,isPaid:false},{expense:{id:'c',name:'В',day:27},amountNeeded:10,isPaid:false},{expense:{id:'paid',name:'Г',day:30},amountNeeded:50,isPaid:true}];
 for(const days of [28,29,30,31]){
  const dues=warmFutureDues(rows,days,27,true);assert.deepEqual(dues.map(x=>x.day),[days,days]);assert.deepEqual(warmDueSummary(dues),{count:2,amount:30.03});
 }
 assert.deepEqual(warmFutureDues(rows,31,20,false),[]);
});
test('magnet cosine is bounded and symmetric; nearest hit and tooltip never exceed plot edges',()=>{
 assert.deepEqual(warmMagnetInfluence(0),{lift:-10,scaleY:1.18,scaleX:1.12});
 assert.equal(warmMagnetInfluence(84).scaleX,1);
 assert.deepEqual(warmMagnetInfluence(42),warmMagnetInfluence(-42));
 assert.equal(nearestWarmDay(37,[10,20,40]),2);assert.equal(nearestWarmDay(-1,[8,40]),0);
 const bounded=boundWarmMagnet(warmMagnetInfluence(0),{height:130,topRoom:10,negative:false,negativeRoom:0,maxScaleX:1});
 assert.ok(-bounded.lift+130*(bounded.scaleY-1)<=10.001);assert.equal(bounded.scaleX,1);
 assert.equal(warmWaveTooltipX(0,200,100),52);assert.equal(warmWaveTooltipX(200,200,100),148);
});
