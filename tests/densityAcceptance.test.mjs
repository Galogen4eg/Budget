import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewDensityIssues,dayDensityIssues,chatDensityIssues} from './densityAcceptance.mjs';
import {scrollEvidenceIssues} from './firstScreenEvidence.mjs';
test('detect reported wide desktop empty summary space and distant money labels',()=>{
 const old={width:1550,height:234,current:true,zones:[{left:0,right:638,top:0,height:146},{left:654,right:1550,top:0,height:112},{left:0,right:1550,top:154,height:80}],headings:[8,8,162],moneyRows:[{width:896,gap:680,sameLine:true}]};
 assert.ok(overviewDensityIssues(old).length>=3);
 const compact={width:1550,height:146,current:true,zones:[{left:0,right:506,top:0,height:146},{left:522,right:1028,top:0,height:110},{left:1044,right:1550,top:0,height:90}],headings:[8,8,8],moneyRows:[{width:400,gap:190,sameLine:true}]};
 assert.deepEqual(overviewDensityIssues(compact),[]);
 assert.deepEqual(overviewDensityIssues({...compact,current:false,zones:compact.zones.slice(0,2)}),[]);
 assert.deepEqual(overviewDensityIssues({...old,width:700,moneyRows:[]}),[]);
});
test('day density distinguishes actual text growth from empty row height',()=>{
 const compact={mobile:false,width:576,rows:[{height:52,content:36},{height:92,content:76}],visibleRows:2,guideGap:8};
 assert.deepEqual(dayDensityIssues(compact),[]);
 assert.equal(dayDensityIssues({...compact,width:768,rows:[{height:56,content:36}],guideGap:500}).length,3);
 assert.deepEqual(dayDensityIssues({...compact,rows:[],visibleRows:0,guideGap:null}),[]);
 assert.equal(dayDensityIssues({...compact,visibleRows:0}).length,1);
});

test('first screen evidence rejects a scrolled overview, permits latest chat, rejects missing metadata',()=>{
 assert.deepEqual(scrollEvidenceIssues({position:'top',top:0,max:300,clientHeight:450}),[]);
 assert.equal(scrollEvidenceIssues({position:'top',top:250,max:300,clientHeight:450}).length,1);
 assert.deepEqual(scrollEvidenceIssues({position:'latest',top:300,max:300,clientHeight:450}),[]);
 assert.equal(scrollEvidenceIssues({position:'latest',top:0,max:300,clientHeight:450}).length,1);
 assert.equal(scrollEvidenceIssues(null).length,1);
});
test('chat density rejects the old vertical reaction row and protects touch area',()=>{
 const compact={height:62,heading:{h:16},bubble:{x:0,y:18,w:130,h:44,right:130},target:{x:134,y:18,w:44,h:44},paint:{h:28}};
 assert.deepEqual(chatDensityIssues({received:[compact],visibleMessages:6}),[]);
 assert.ok(chatDensityIssues({received:[{...compact,height:112,target:{x:0,y:68,w:44,h:44},paint:{h:44}}],visibleMessages:4}).length>=3);
 assert.ok(chatDensityIssues({received:[{...compact,target:{...compact.target,w:30}}],visibleMessages:6}).includes('reaction target too small'));
});
