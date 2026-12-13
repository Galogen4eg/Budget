import type { AppNotification,Reminder } from '../types';
import type { DueReminder } from './calendarReminders';
import { LOCAL_DEMO_UID } from './localDemoIdentity.ts';

export function calendarNotificationFromDue(due:DueReminder,date:string):AppNotification{
 return {id:'calendar_'+due.id,title:'Напоминание о событии',message:due.title,date,type:'info',isRead:false,target:{kind:'plan-event',eventId:due.eventId,date:due.date}};
}


export type LocalNotificationState={notifications:AppNotification[];dismissedIds:string[];reminders:Reminder[]};
export const emptyLocalNotifications=():LocalNotificationState=>({notifications:[],dismissedIds:[],reminders:[]});
export function localNotificationKey({familyId,uid,authLoading,isOfflineMode}:{familyId:string|null;uid?:string;authLoading:boolean;isOfflineMode:boolean}):string|null{
 if(authLoading)return null;
 if(uid===LOCAL_DEMO_UID)return isOfflineMode&&!familyId?'terra:notifications:v1:demo':null;
 if(familyId&&uid)return 'terra:notifications:v1:'+JSON.stringify([familyId,uid]);
 return isOfflineMode&&!uid?'terra:notifications:v1:demo':null;
}
export function parseLocalNotifications(raw:string|null):LocalNotificationState{
 if(raw===null)return emptyLocalNotifications();
 const x=JSON.parse(raw);
 if(!x||!Array.isArray(x.notifications)||!Array.isArray(x.dismissedIds)||!Array.isArray(x.reminders))throw new Error('Invalid notification storage');
 const notifications=x.notifications as AppNotification[],reminders=x.reminders as Reminder[];
 if(notifications.some(n=>!n||typeof n.id!=='string'||typeof n.title!=='string'||typeof n.message!=='string'||typeof n.date!=='string'||typeof n.isRead!=='boolean'||!['info','warning','success','error'].includes(n.type))||reminders.some(r=>!r||typeof r.id!=='string'||typeof r.text!=='string'||!Number.isFinite(r.targetTime)||!Number.isFinite(r.createdAt))||x.dismissedIds.some((id:unknown)=>typeof id!=='string'))throw new Error('Invalid notification records');
 const dismissedIds=[...new Set<string>(x.dismissedIds)];
 return {notifications:notifications.filter(n=>!dismissedIds.includes(n.id)),dismissedIds,reminders};
}
export function dismissLocalNotification(state:LocalNotificationState,id:string):LocalNotificationState{
 return {...state,notifications:state.notifications.filter(n=>n.id!==id),dismissedIds:[...new Set([...state.dismissedIds,id])]};
}
export function deliverDueReminders(state:LocalNotificationState,now:number):{state:LocalNotificationState;delivered:AppNotification[]}{
 const due=state.reminders.filter(r=>r.targetTime<=now);
 if(!due.length)return {state,delivered:[]};
 const known=new Set([...state.dismissedIds,...state.notifications.map(n=>n.id)]);
 const delivered:AppNotification[]=[];
 for(const r of due){
  const id='reminder_'+r.id;
  if(known.has(id))continue;
  known.add(id);
  delivered.push({id,title:'Напоминание',message:r.text,date:new Date(now).toISOString(),type:'info',isRead:false});
 }
 return {state:{...state,notifications:[...delivered,...state.notifications],reminders:state.reminders.filter(r=>r.targetTime>now)},delivered};
}
