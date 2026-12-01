import type { FamilyEvent } from '../types';
import { eventDateTime,formatLocalCalendarDate } from './calendarDates.ts';
import {buildCalendarOccurrences} from './familyPlanEngine.ts';

/**
 * Two events conflict when their actual local time intervals overlap
 * and at least one participant is shared. Empty memberIds means family-wide.
 */
export function findEventConflicts(events: FamilyEvent[], period?: {from:string;to:string}): {
  conflictingEventIds: Set<string>;
  conflictPairs: Array<{ eventA: FamilyEvent; eventB: FamilyEvent }>;
} {
  const conflictingEventIds = new Set<string>();
  const conflictPairs: Array<{ eventA: FamilyEvent; eventB: FamilyEvent }> = [];
  const rangeStart=period?eventDateTime(period.from).getTime():-Infinity;
  const lastDay=period?eventDateTime(period.to):null;
  if(lastDay)lastDay.setDate(lastDay.getDate()+1);
  const rangeEnd=lastDay?lastDay.getTime():Infinity;
  const windows = events.map(event => {
    try {
      const start = eventDateTime(event.date, event.time || '00:00').getTime();
      const hours = Number(event.duration ?? 1);
      if (!Number.isFinite(hours) || hours <= 0) return null;
      return { start, end: start + hours * 3600000 };
    } catch {
      return null;
    }
  });

  for (let i = 0; i < events.length; i++) {
    const aWindow = windows[i];
    if (!aWindow) continue;
    for (let j = i + 1; j < events.length; j++) {
      const bWindow = windows[j];
      if (!bWindow) continue;
      const a = events[i];
      const b = events[j];
      const aMembers = a.memberIds || [];
      const bMembers = b.memberIds || [];
      const sameMembers = !aMembers.length || !bMembers.length ||
        aMembers.some(id => bMembers.includes(id));
      if (!sameMembers) continue;
      if (Math.max(aWindow.start,bWindow.start,rangeStart)<Math.min(aWindow.end,bWindow.end,rangeEnd)) {
        conflictingEventIds.add(a.id);
        conflictingEventIds.add(b.id);
        conflictPairs.push({ eventA: a, eventB: b });
      }
    }
  }
  return { conflictingEventIds, conflictPairs };
}


type Candidate=Pick<FamilyEvent,'date'|'time'|'duration'|'memberIds'>;
function interval(event:Candidate){
 try{
  const start=eventDateTime(event.date,event.time||'00:00').getTime();
  const hours=Number(event.duration??1);
  if(!Number.isFinite(hours)||hours<=0)return null;
  const end=start+hours*3600000;
  return Number.isFinite(end)?{start,end}:null;
 }catch{return null;}
}
function sharesParticipant(a:Candidate,b:Candidate){
 const left=a.memberIds||[],right=b.memberIds||[];
 return !left.length||!right.length||left.some(id=>right.includes(id));
}
export function eventOverlap(a:Candidate,b:Candidate){
 const x=interval(a),y=interval(b);
 if(!x||!y||!sharesParticipant(a,b))return null;
 const start=Math.max(x.start,y.start),end=Math.min(x.end,y.end);
 return start<end?{start,end}:null;
}
export function localCalendarClock(value:number){
 const date=new Date(value);
 return String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
}

/** Preserve other occurrences when editing only one instance. */
export function otherCalendarOccurrences(occurrences:readonly FamilyEvent[],source:FamilyEvent|null,scope:'single'|'series'){
 if(!source)return [...occurrences];
 const baseId=source.seriesId||source.id;
 return occurrences.filter(item=>{
  if((item.seriesId||item.id)!==baseId)return true;
  return scope==='single'&&(item.occurrenceDate||item.date)!==(source.occurrenceDate||source.date);
 });
}

/** Check the selected instance and suggest a free start within seven days.
 * A whole-series edit is not a guarantee about future occurrences.
 * Avoid an unbounded recurrence expansion or a false free-slot promise.
 */
export function calendarConflictAdvice(events:readonly FamilyEvent[],candidate:Candidate,source:FamilyEvent|null,scope:'single'|'series'){
 const result:{conflict:FamilyEvent|null;slot:{date:string;startTime:string;endTime:string;endDate:string}|null}={conflict:null,slot:null};
 const own=interval(candidate);
 if(!own)return result;
 const hours=Math.max(1,candidate.duration??1,...events.map(e=>Number(e.duration??1)).filter(n=>Number.isFinite(n)&&n>0));
 const lookback=Math.ceil(hours/24)+2;
 // buildCalendarOccurrences is capped at 2000 occurrences per series.
 if(lookback*2+10>=2000)return result;
 const start=new Date(own.start);start.setDate(start.getDate()-lookback);
 const horizon=new Date(own.start);horizon.setDate(horizon.getDate()+7);
 const last=new Date(horizon);last.setDate(last.getDate()+lookback);
 const occurrences=otherCalendarOccurrences(buildCalendarOccurrences(events,formatLocalCalendarDate(start),formatLocalCalendarDate(last)),source,scope);
 const conflicts=occurrences.filter(e=>eventOverlap(candidate,e));
 result.conflict=conflicts[0]??null;
 if(!result.conflict||!candidate.time)return result;
 const duration=own.end-own.start;
 const windows=occurrences.filter(e=>sharesParticipant(candidate,e)).map(interval)
  .filter((w):w is {start:number;end:number}=>w!==null).sort((a,b)=>a.start-b.start);
 let cursor=own.start;
 for(const busy of windows){
  if(busy.end<=cursor)continue;
  if(busy.start>=cursor+duration)break;
  cursor=Math.ceil(busy.end/60000)*60000;
  if(cursor>horizon.getTime())return result;
 }
 const date=formatLocalCalendarDate(new Date(cursor)),startTime=localCalendarClock(cursor);
 const next={...candidate,date,time:startTime};
 // Re-parse the proposed local wall time to account for ambiguous DST hours.
 const actual=interval(next);
 if(!actual||actual.start!==cursor||occurrences.some(e=>eventOverlap(next,e)))return result;
 result.slot={date,startTime,endTime:localCalendarClock(actual.end),endDate:formatLocalCalendarDate(new Date(actual.end))};
 return result;
}
