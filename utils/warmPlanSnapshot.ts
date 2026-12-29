import type {FamilyEvent} from '../types.ts';
import {assertCalendarVersion,buildCalendarOccurrences} from './familyPlanEngine.ts';
import {formatLocalCalendarDate,eventDateTime} from './calendarDates.ts';
export type PlanEditSnapshot={source:FamilyEvent|null;record:FamilyEvent|null};
const copy=(value:FamilyEvent|null)=>value?structuredClone(value):null;
/** Capture the source and raw version when the UI opens; never build expected from latest on submit. */
export function capturePlanEdit(source:FamilyEvent|null|undefined,events:readonly FamilyEvent[]):PlanEditSnapshot{
 if(!source)return {source:null,record:null};
 const base=events.find(e=>e.id===(source.seriesId||source.id));
 if(!base)throw new Error('Событие больше недоступно. Обновите календарь.');
 if(source.seriesId){
  const day=source.occurrenceDate||source.date;
  const projected=buildCalendarOccurrences([base],day,day).find(e=>e.id===source.id);
  assertCalendarVersion(source,projected??null);
 }else assertCalendarVersion(source,base);
 return {source:copy(source),record:copy(base)};
}
export type WarmConflictProposal={shift:FamilyEvent;shorten:FamilyEvent|null;overlapStart:Date;overlapEnd:Date;overlapMinutes:number;shiftStart:Date;shiftEnd:Date;shortenMinutes:number;startA:Date;endA:Date;startB:Date;endB:Date};
const patchDate=(event:FamilyEvent,start:Date,duration:number)=>({...event,date:formatLocalCalendarDate(start),time:start.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}),duration});
export function warmConflictProposals(a:FamilyEvent,b:FamilyEvent):WarmConflictProposal|null{
 try{
 const startA=eventDateTime(a.date,a.time||'00:00'),startB=eventDateTime(b.date,b.time||'00:00');
 const hoursA=Number(a.duration??1),hoursB=Number(b.duration??1);
 if(!Number.isFinite(hoursA)||!Number.isFinite(hoursB)||hoursA<=0||hoursB<=0)return null;
 const endA=new Date(startA.getTime()+hoursA*3600000),endB=new Date(startB.getTime()+hoursB*3600000);
 const overlapStart=new Date(Math.max(startA.getTime(),startB.getTime())),overlapEnd=new Date(Math.min(endA.getTime(),endB.getTime()));
 const overlapMinutes=Math.round((overlapEnd.getTime()-overlapStart.getTime())/60000);
 if(overlapMinutes<=0)return null;
 const shiftStart=new Date(Math.ceil(Math.max(endA.getTime(),endB.getTime())/60000)*60000),shiftEnd=new Date(shiftStart.getTime()+hoursA*3600000);
 const shortenStart=new Date(Math.ceil(endB.getTime()/60000)*60000);const shortenMinutes=Math.floor((endA.getTime()-shortenStart.getTime())/60000);
 return {shift:patchDate(a,shiftStart,hoursA),shorten:shortenMinutes>=30?patchDate(a,shortenStart,shortenMinutes/60):null,overlapStart,overlapEnd,overlapMinutes,shiftStart,shiftEnd,shortenMinutes,startA,endA,startB,endB};
 }catch{return null;}
}
