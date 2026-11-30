import test from 'node:test';
import assert from 'node:assert/strict';
import * as analytics from '../utils/analyticsPresentation.ts';

test('positive shares never display as zero and partial shares never display as 100%',()=>{
 for(const [share,label] of [[0,'0%'],[0.001,'<0,1%'],[0.1,'0,1%'],[0.49,'0,5%'],[12.34,'12,3%'],[50,'50%'],[99.99,'>99,9%'],[100,'100%']])assert.equal(analytics.formatAnalyticsShare(share),label);
 for(const value of [NaN,Infinity,-5])assert.equal(analytics.formatAnalyticsShare(value),'0%');
});
test('only dense mobile daily charts need a minimum scrollable plot width',()=>{
 assert.equal(analytics.analyticsDailyPlotMinWidth(true,'daily',31),816);
 assert.equal(analytics.analyticsDailyPlotMinWidth(true,'daily',28),744);
 for(const [mobile,grouping,count] of [[false,'daily',31],[true,'weekly',5],[true,'daily',1],[true,'daily',7]])assert.equal(analytics.analyticsDailyPlotMinWidth(mobile,grouping,count),0);
});
