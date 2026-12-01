import test from 'node:test';
import assert from 'node:assert/strict';
import { findEventConflicts, calendarConflictAdvice, eventOverlap } from '../utils/eventConflicts.ts';

const event=(id,date,time,duration,memberIds=['a'])=>({
 id,title:id,date,time,duration,memberIds,description:''
});

test('overlapping events for the same person conflict',()=>{
 const x=findEventConflicts([event('a','2026-11-21','15:00',2),event('b','2026-11-21','16:00',1)]);
 assert.equal(x.conflictPairs.length,1);
 assert.deepEqual([...x.conflictingEventIds].sort(),['a','b']);
});
test('different participants do not conflict, but shared event conflicts with each',()=>{
 const distinct=findEventConflicts([event('a','2026-11-21','15:00',2,['a']),event('b','2026-11-21','16:00',1,['b'])]);
 assert.equal(distinct.conflictPairs.length,0);
 const shared=findEventConflicts([event('a','2026-11-21','15:00',2,['a']),event('b','2026-11-21','16:00',1,[])]);
 assert.equal(shared.conflictPairs.length,1);
});
test('detects overnight conflict across adjacent calendar days',()=>{
 const x=findEventConflicts([event('late','2026-11-21','23:30',2),event('early','2026-11-22','00:30',1)]);
 assert.equal(x.conflictPairs.length,1);
});
test('adjacent events meeting at the same minute do not overlap',()=>{
 const x=findEventConflicts([event('a','2026-11-21','09:00',1),event('b','2026-11-21','10:00',1)]);
 assert.equal(x.conflictPairs.length,0);
});


test('range warning includes overnight overlap inside period but not unrelated adjacent-month conflicts',()=>{
 const events=[event('old-a','2026-10-10','10:00',2),event('old-b','2026-10-10','11:00',1),event('late','2026-10-31','23:30',2),event('early','2026-11-01','00:30',1),event('next-a','2026-12-01','10:00',2),event('next-b','2026-12-01','11:00',1)];
 const result=findEventConflicts(events,{from:'2026-11-01',to:'2026-11-30'});
 assert.deepEqual([...result.conflictingEventIds].sort(),['early','late']);
 assert.equal(result.conflictPairs.length,1);
 assert.equal(findEventConflicts(events).conflictPairs.length,3);
});

test('free slot skips every consecutive overlapping event, but ignores different participants',()=>{
 const candidate=event('draft','2026-11-21','10:00',1);
 const busy=[event('first','2026-11-21','09:30',1.5),event('second','2026-11-21','10:45',2),event('other','2026-11-21','12:00',3,['b'])];
 const result=calendarConflictAdvice(busy,candidate,null,'series');
 assert.equal(result.conflict.id,'first');
 assert.deepEqual(result.slot,{date:'2026-11-21',startTime:'12:45',endTime:'13:45',endDate:'2026-11-21'});
 assert.equal(findEventConflicts([...busy,{...candidate,date:result.slot.date,time:result.slot.startTime}]).conflictingEventIds.has('draft'),false);
});
test('free slot accounts for overnight overlap and a family-wide event the following day',()=>{
 const candidate=event('draft','2026-12-31','23:30',1);
 const busy=[event('late','2026-12-31','23:00',2),event('next','2027-01-01','00:45',1.25,[])];
 const result=calendarConflictAdvice(busy,candidate,null,'series');
 assert.deepEqual(result.slot,{date:'2027-01-01',startTime:'02:00',endTime:'03:00',endDate:'2027-01-01'});
 assert.equal((eventOverlap(busy[0],busy[1]).end-eventOverlap(busy[0],busy[1]).start)/60000,15);
});
test('editing one occurrence still detects clashes against other occurrences of its own series',()=>{
 const series={...event('series','2026-11-21','10:00',1),recurrence:'daily'};
 const source={...series,id:'series::2026-11-22',seriesId:'series',date:'2026-11-22',occurrenceDate:'2026-11-22'};
 const result=calendarConflictAdvice([series],{...source,date:'2026-11-23'},source,'single');
 assert.equal(result.conflict.date,'2026-11-23');
 assert.equal(result.slot.startTime,'11:00');
 assert.equal(calendarConflictAdvice([series],source,source,'single').conflict,null);
});
test('recurring busy windows and fully occupied search horizon do not produce false free slots',()=>{
 const busy={...event('all','2026-11-21','00:00',24,[]),recurrence:'daily'};
 const candidate=event('draft','2026-11-21','09:00',1);
 const result=calendarConflictAdvice([busy],candidate,null,'series');
 assert.ok(result.conflict);
 assert.equal(result.slot,null);
});
test('untimed entries never get an automatic timed suggestion',()=>{
 const result=calendarConflictAdvice([event('busy','2026-11-21','00:00',1)],event('draft','2026-11-21','',1),null,'series');
 assert.ok(result.conflict);
 assert.equal(result.slot,null);
});
