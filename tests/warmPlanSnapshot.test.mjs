import test from 'node:test';
import assert from 'node:assert/strict';
import {capturePlanEdit,warmConflictProposals} from '../utils/warmPlanSnapshot.ts';
import {buildCalendarOccurrences,assertCalendarVersion} from '../utils/familyPlanEngine.ts';
const e=(id,date,time,duration=1,extra={})=>({id,date,time,duration,title:id,description:'',memberIds:['a'],userId:'owner',...extra});
test('Opening snapshot records exact raw source and refuses stale projection',()=>{
 const source=e('series','2026-01-31','10:00',1,{recurrence:'monthly'});
 const occurrence=buildCalendarOccurrences([source],'2026-02-01','2026-02-28')[0];
 assert.equal(occurrence.date,'2026-02-28');const snapshot=capturePlanEdit(occurrence,[source]);assert.equal(snapshot.record.date,'2026-01-31');
 const later={...source,title:'changed elsewhere'};
 assert.throws(()=>assertCalendarVersion(snapshot.record,later),/другом устройстве/);
 assert.throws(()=>capturePlanEdit(occurrence,[later]),/другом устройстве/);
 assert.deepEqual(capturePlanEdit(null,[source]),{source:null,record:null});
});
test('Conflict proposals use actual local intervals across midnight, no fabricated dates and positive remaining duration',()=>{
 const a=e('a','2026-12-29','23:30',2),b=e('b','2026-12-30','00:00',.5);
 const result=warmConflictProposals(a,b);assert.ok(result);assert.equal(result.overlapMinutes,30);
 assert.equal(result.shift.date,'2026-12-30');assert.equal(result.shift.time,'01:30');
 assert.equal(result.shorten.date,'2026-12-30');assert.equal(result.shorten.time,'00:30');assert.equal(result.shorten.duration,1);
 const full=warmConflictProposals(e('a','2026-12-29','10:00',1),e('b','2026-12-29','09:00',3));assert.ok(full);assert.equal(full.shorten,null);
 assert.equal(warmConflictProposals(e('a','2026-12-29','10:00',1),e('b','2026-12-29','11:00',1)),null);
});
