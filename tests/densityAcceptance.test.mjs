import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewDensityIssues,dayDensityIssues,chatDensityIssues,dailyPairGeometryIssues,monthlyTileGeometryIssues} from './densityAcceptance.mjs';
import {scrollEvidenceIssues} from './firstScreenEvidence.mjs';
test('financial rail and period band have independent scope, common rails and no waste',()=>{
 const zone=(role,left,top,width,height)=>({role,left,top,right:left+width,bottom:top+height,width,height});
 const compact={width:1550,height:228,current:true,zones:[zone('balance',0,0,1550,112),zone('period',0,120,1550,108)],headings:[0,126],monthPickerZone:'period',scopeZone:'period',todayZone:'balance',reservePeriodVisible:true,periodTitleLines:1,moneyRows:[{width:400,gap:190,sameLine:true}]};
 assert.deepEqual(overviewDensityIssues(compact),[]);
 assert.deepEqual(overviewDensityIssues({...compact,current:false,todayZone:null,scopeZone:null}),[]);
 const phone={...compact,width:350,height:318,zones:[zone('balance',0,0,350,180),zone('period',0,188,350,130)],headings:[0,194]};
 assert.deepEqual(overviewDensityIssues(phone),[]);
 assert.ok(overviewDensityIssues({...compact,zones:[...compact.zones,zone('today',0,240,1550,50)]}).length);
 assert.ok(overviewDensityIssues({...compact,zones:[compact.zones[0],zone('period',0,106,1550,108)]}).length);
 assert.ok(overviewDensityIssues({...compact,zones:[zone('balance',0,0,904,190),zone('period',904,0,646,164)]}).length);
 assert.ok(overviewDensityIssues({...compact,zones:[compact.zones[0]]}).length);
 assert.ok(overviewDensityIssues({...compact,height:250}).length);
 assert.ok(overviewDensityIssues({...compact,monthPickerZone:'balance'}).length);
 assert.ok(overviewDensityIssues({...compact,scopeZone:'balance'}).length);
 assert.ok(overviewDensityIssues({...compact,todayZone:'period'}).length);
 assert.ok(overviewDensityIssues({...compact,reservePeriodVisible:false}).length);
 assert.ok(overviewDensityIssues({...compact,periodTitleLines:2}).length);
 assert.ok(overviewDensityIssues({...compact,moneyRows:[{width:550,gap:360,sameLine:true}]}).length);
 assert.deepEqual(overviewDensityIssues({...compact,moneyRows:[{width:550,gap:-100,sameLine:false}]}),[]);
 assert.ok(overviewDensityIssues({...compact,moneyRows:[{width:300,gap:-8,sameLine:true}]}).length);
});
test('Warm phone separates the selected month from the balance and rejects overlap, duplicate roles and wrong reading order',()=>{
 const period={role:'period',left:12,right:378,width:366,top:117,bottom:162,height:45};
 const balance={role:'balance',left:12,right:378,width:366,top:166,bottom:412,height:246};
 const m={layout:'warm-mobile-period-first',width:366,height:295,current:true,zones:[period,balance],headings:[117,182],monthPickerZone:'period',scopeZone:'period',todayZone:'balance',reservePeriodVisible:true,periodTitleLines:1,moneyRows:[]};
 assert.deepEqual(overviewDensityIssues(m),[]);
 for(const zones of [[balance,period],[period,{...balance,role:'period'}],[period],[period,{...balance,top:155}],[period,{...balance,left:26}]]){
  assert.notDeepEqual(overviewDensityIssues({...m,zones}),[]);
 }
 assert.notDeepEqual(overviewDensityIssues({...m,monthPickerZone:'balance'}),[]);
 assert.notDeepEqual(overviewDensityIssues({...m,todayZone:'period'}),[]);
});
test('Overview A accepts a natural 40/60 split and rejects stretching, overlap and wasted rails',()=>{
 const zone=(role,left,top,width,height)=>({role,left,top,right:left+width,bottom:top+height,width,height});
 const m={layout:'split-a',containerWidth:1024,width:1024,height:380,current:true,zones:[zone('balance',0,0,400,220),zone('period',424,0,600,380)],headings:[16,0],monthPickerZone:'period',scopeZone:'period',todayZone:'balance',reservePeriodVisible:true,periodTitleLines:1,moneyRows:[],balanceContentHeight:188};
 assert.deepEqual(overviewDensityIssues(m),[]);
 assert.ok(overviewDensityIssues({...m,zones:[zone('balance',0,0,400,380),m.zones[1]]}).includes('funds card is stretched beyond its content'));
 assert.ok(overviewDensityIssues({...m,zones:[m.zones[0],zone('period',390,0,634,380)]}).length);
 assert.ok(overviewDensityIssues({...m,zones:[zone('balance',0,0,500,220),zone('period',524,0,500,380)]}).length);
 assert.ok(overviewDensityIssues({...m,height:420}).length);
 const narrow={...m,containerWidth:700,width:700,height:432,zones:[zone('balance',0,0,700,220),zone('period',0,232,700,200)],headings:[16,232]};
 assert.deepEqual(overviewDensityIssues(narrow),[]);
});
test('A+ rejects the shared-row gap and accepts independent or hidden-widget lanes',()=>{
 const zone=(role,left,top,width,height)=>({role,left,top,right:left+width,bottom:top+height,width,height});
 const funds=zone('balance',0,0,400,220),period=zone('period',424,0,600,380),cats=zone('categories',0,236,400,120),history=zone('history',424,396,600,170);
 const m={layout:'split-a-plus',containerWidth:1024,width:1024,height:566,current:true,zones:[funds,period],headings:[16,0],monthPickerZone:'period',scopeZone:'period',todayZone:'balance',reservePeriodVisible:true,periodTitleLines:1,moneyRows:[],balanceContentHeight:188,lanes:[{...zone('funds',0,0,400,356),children:[funds,cats]},{...zone('analytics',424,0,600,566),children:[period,history]}]};
 assert.deepEqual(overviewDensityIssues(m),[]);
 assert.ok(overviewDensityIssues({...m,lanes:[{...m.lanes[0],height:516,bottom:516,children:[funds,zone('categories',0,396,400,120)]},m.lanes[1]]}).includes('unused space or overlap between lane blocks'));
 assert.deepEqual(overviewDensityIssues({...m,lanes:[{...funds,role:'funds',children:[funds]},m.lanes[1]]}),[]);
 assert.ok(overviewDensityIssues({...m,lanes:[]}).includes('missing independent lanes'));
 const narrowFunds=zone('balance',0,0,700,220),narrowPeriod=zone('period',0,236,700,200),narrowHistory=zone('history',0,452,700,170);
 const narrow={...m,layout:'stack-a-plus',containerWidth:700,width:700,height:622,zones:[narrowFunds,narrowPeriod],headings:[16,236],lanes:[{...zone('stack',0,0,700,622),children:[narrowFunds,narrowPeriod,narrowHistory]}]};
 assert.deepEqual(overviewDensityIssues(narrow),[]);
 assert.ok(overviewDensityIssues({...narrow,layout:'split-a-plus'}).length);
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

test('daily metric geometry accepts the new columns and responsive stacking, rejects actual overlap',()=>{
 const rect=(left,top,width,height,overflow=0)=>({left,top,width,height,right:left+width,bottom:top+height,overflow});
 const columns={width:300,wide:false,rects:[rect(0,0,146,40),rect(154,0,146,40)]};
 assert.deepEqual(dailyPairGeometryIssues(columns),[]);
 assert.ok(dailyPairGeometryIssues({...columns,rects:[columns.rects[0],rect(130,0,146,40)]}).length);
 assert.ok(dailyPairGeometryIssues({...columns,rects:[rect(0,0,300,40),rect(0,48,300,40)]}).length);
 const narrow={width:250,wide:false,rects:[rect(0,0,250,24),rect(0,32,250,24)]};
 assert.deepEqual(dailyPairGeometryIssues(narrow),[]);
 assert.deepEqual(dailyPairGeometryIssues({...narrow,width:300,wide:true}),[]);
 assert.ok(dailyPairGeometryIssues({...narrow,rects:[narrow.rects[0],rect(0,18,250,24)]}).length);
 assert.ok(dailyPairGeometryIssues({...columns,rects:[columns.rects[0],rect(154,0,146,40,8)]}).length);
 assert.ok(dailyPairGeometryIssues({...columns,rects:[]}).length);
 const mobilePeriod={width:336,wide:false,mobilePeriodStack:true,gap:4,rects:[rect(0,0,336,22),rect(0,26,336,22)]};assert.deepEqual(dailyPairGeometryIssues(mobilePeriod),[]);assert.ok(dailyPairGeometryIssues({...mobilePeriod,rects:[rect(0,0,336,22),rect(0,40,336,22)]}).length);assert.ok(dailyPairGeometryIssues({...mobilePeriod,rects:[rect(0,0,330,22),rect(0,26,330,22)]}).length);
});


test('SOLIS reference density requires real shared context, 7:5 lead rails and safe stacked composition',()=>{
 const hero={left:0,right:660,top:0,bottom:320,width:660,height:320},period={left:680,right:1152,top:0,bottom:320,width:472,height:320},lead={left:0,right:1152,width:1152};
 const m={layout:'solis',hero,period,lead,split:true,adjacent:true,globalHeaderCount:1,toolLabelsValid:true,expectScope:true,monthControls:1,scopeButtons:2,scopeSelected:1,contextOverlap:false,current:true,todayVisible:true,reservePeriodMatches:true,heroHeading:true,periodHeading:true,headingGeometry:true,fundsContentFits:true,amountVisible:true,overflows:[0,0],headerHitIssues:[],headerOverlaps:[],controlSizes:[{width:44,height:44},{width:80,height:44}],moneyRows:[{gap:12,sameLine:true}]};
 assert.deepEqual(overviewDensityIssues(m),[]);
 const wideGroup={left:0,right:1106,top:350,bottom:430};
 const wideRows=['Доходы за месяц','Расходы за месяц','Результат месяца'].map((label,i)=>({gap:850,sameLine:true,wideMonth:true,label,value:'987 654 322,09 ₽',aligned:true,group:wideGroup,row:{left:0,right:1106,top:350+i*25,bottom:375+i*25}}));
 assert.ok(overviewDensityIssues({...m,moneyRows:wideRows}).includes('amounts unnecessarily detached from labels'));
 assert.deepEqual(overviewDensityIssues({...m,expectWideMonthlyRows:true,moneyRows:wideRows}),[]);
 assert.ok(overviewDensityIssues({...m,expectWideMonthlyRows:true,moneyRows:wideRows.map((row,i)=>i===1?{...row,aligned:false}:row)}).includes('known wide monthly totals must retain three aligned real rows'));
 assert.ok(overviewDensityIssues({...m,expectWideMonthlyRows:true,moneyRows:[...wideRows,{sameLine:true,gap:400}]}).includes('amounts unnecessarily detached from labels'));
 for(const invalid of [{globalHeaderCount:2},{toolLabelsValid:false},{scopeButtons:0},{headingGeometry:false},{fundsContentFits:false},{monthControls:0},{scopeSelected:0},{contextOverlap:true},{todayVisible:false},{reservePeriodMatches:false},{overflows:[3]},{headerHitIssues:['AI Ассистент']},{headerOverlaps:[['Следующий месяц','AI Ассистент']]},{hero:{...hero,width:500,right:500}},{period:{...period,left:655}},{moneyRows:[{gap:-8,sameLine:true}]}])assert.ok(overviewDensityIssues({...m,...invalid}).length,JSON.stringify(invalid));
 const independent={...m,independent:true,scopeSemanticsValid:true,todayCount:1,todayInPeriod:true,todayScopeValid:true,period:{...period,bottom:390,height:390},lead:{...lead,bottom:390}};
 assert.deepEqual(overviewDensityIssues(independent),[]);
 for(const invalid of [{scopeSemanticsValid:false},{todayCount:2},{todayInPeriod:false},{todayScopeValid:false},{lead:{...lead,bottom:430}},{period:{...independent.period,left:675}},{period:{...independent.period,top:12}}])assert.ok(overviewDensityIssues({...independent,...invalid}).length,JSON.stringify(invalid));
 assert.deepEqual(overviewDensityIssues({...independent,current:false,todayVisible:false,todayCount:0,todayInPeriod:false}),[]);
 assert.ok(overviewDensityIssues({...independent,current:false}).length);
 assert.deepEqual(overviewDensityIssues({...independent,moneyRows:[{gap:450,sameLine:true,fullWidthResult:true,aligned:true}]}),[]);
 assert.ok(overviewDensityIssues({...independent,moneyRows:[{gap:450,sameLine:true,fullWidthResult:true,aligned:false}]}).length);
 const stacked={...m,split:false,hero:{left:0,right:362,top:20,bottom:340,width:362},period:{left:0,right:362,top:360,bottom:620,width:362},lead:{left:0,right:362,width:362}};
 assert.deepEqual(overviewDensityIssues(stacked),[]);
 assert.ok(overviewDensityIssues({...stacked,period:{...stacked.period,top:330}}).length);
 assert.ok(overviewDensityIssues({...stacked,period:{...stacked.period,left:3}}).length);
});


test('R2 ordinary monthly tiles accept valid text fragments with unequal label/value alignment but reject clipping and overlap; wide rows remain strict',()=>{
 const box=(left,top,width,height)=>({left,right:left+width,top,bottom:top+height,width,height});
 const row=(role,b,l,v)=>({role,box:b,labels:[l],values:[v],labelText:role,valueText:'123 ₽',overflow:0});
 const ordinary={desktop:true,wide:false,group:box(0,0,500,130),rows:[row('income',box(0,0,244,80),box(12,12,120,14),box(12,34,90,18)),row('expense',box(256,0,244,80),box(268,12,100,14),box(280,36,110,18)),row('result',box(0,90,500,30),box(0,96,125,14),box(390,92,110,22))]};
 assert.deepEqual(monthlyTileGeometryIssues(ordinary),[]);
 assert.ok(monthlyTileGeometryIssues({...ordinary,rows:ordinary.rows.map((r,i)=>i===1?{...r,values:[box(270,15,100,20)]}:r)}).length);
 assert.ok(monthlyTileGeometryIssues({...ordinary,rows:ordinary.rows.map((r,i)=>i===1?{...r,values:[box(440,36,100,20)]}:r)}).length);
 assert.ok(monthlyTileGeometryIssues({...ordinary,rows:ordinary.rows.map((r,i)=>i===2?{...r,values:[box(350,92,110,22)]}:r)}).length);
 assert.ok(monthlyTileGeometryIssues({...ordinary,wide:true}).length,'ordinary two tiles cannot pass wide-row contract');
 const wide={...ordinary,wide:true,rows:['income','expense','result'].map((role,i)=>row(role,box(0,i*40,500,30),box(0,i*40+5,120,15),box(350,i*40+2,150,22)))};
 assert.deepEqual(monthlyTileGeometryIssues(wide),[]);
 assert.ok(monthlyTileGeometryIssues({...wide,rows:wide.rows.map((r,i)=>i===1?{...r,values:[box(300,42,150,22)]}:r)}).length);
});
