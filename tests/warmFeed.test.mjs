import test from 'node:test';
import assert from 'node:assert/strict';
import {warmFeedGesture,warmRepeatEligible,warmFeedDayLabel,warmFeedTime} from '../utils/warmFeed.ts';
test('Feed reveal locks directional intent, thresholds and bounded elasticity',()=>{
 assert.equal(warmFeedGesture(7,0,'pending',true,true).axis,'pending');
 assert.equal(warmFeedGesture(20,30,'pending',true,true).axis,'vertical');
 assert.equal(warmFeedGesture(90,0,'vertical',true,true).x,0);
 assert.equal(warmFeedGesture(63,0,'horizontal',true,true).side,null);
 assert.equal(warmFeedGesture(64,0,'horizontal',true,true).side,'repeat');
 assert.equal(warmFeedGesture(-64,0,'horizontal',true,true).side,'delete');
 assert.equal(warmFeedGesture(1000,0,'horizontal',true,true).x,104);
 assert.equal(warmFeedGesture(-1000,0,'horizontal',true,true).x,-104);
 assert.equal(warmFeedGesture(-95,0,'horizontal',true,false).x,0);
});
test('Repeat permits only own ordinary source, with no linked or transfer obligation',()=>{
 const row={id:'a',amount:.01,type:'expense',category:'food',memberId:'member',userId:'owner',date:'2026-12-29',note:'coffee'};
 const cats=[{id:'food',label:'Food'}];
 const eligible=(t,bills=[])=>warmRepeatEligible(t,'owner','member',cats,bills,[]);
 assert.equal(eligible(row),true);
 assert.equal(eligible({...row,userId:'other'}),false);
 assert.equal(eligible({...row,memberId:'other'}),false);
 assert.equal(eligible({...row,linkedExpenseId:'bill'}),false);
 assert.equal(eligible({...row,savingsAccountScope:'shared'}),false);
 assert.equal(eligible(row,[{name:'coffee'}]),false);
});
test('Feed never fabricates time for date-only values',()=>{assert.equal(warmFeedTime('2026-12-29'),null);assert.match(warmFeedDayLabel('2026-12-29',new Date(2026,11,29,12)),/Сегодня/);assert.match(warmFeedDayLabel('2026-12-28',new Date(2026,11,29,12)),/Вчера/);});
