import {vibrateWarm} from '../utils/warmFeedback';
import { useEffect,useRef,useState } from 'react';
import type { Dispatch,SetStateAction } from 'react';
import type { AppNotification } from '../types';
import { toast } from 'sonner';
import { deliverDueReminders,dismissLocalNotification,emptyLocalNotifications,localNotificationKey,parseLocalNotifications,type LocalNotificationState } from '../utils/localNotificationState';

type Scope=Parameters<typeof localNotificationKey>[0];
const read=(key:string)=>parseLocalNotifications(localStorage.getItem(key));
const EMPTY=emptyLocalNotifications();

export function useLocalNotifications(scope:Scope){
 const key=localNotificationKey(scope);
 const [loaded,setLoaded]=useState<{key:string;value:LocalNotificationState}|null>(null);
 const active=useRef<string|null>(null);
 const warned=useRef(false);
 const reportFailure=()=>{
  if(!warned.current){warned.current=true;toast.error('Не удалось сохранить или загрузить уведомления на этом устройстве');}
 };
 const mutate=(scopeKey:string,update:(value:LocalNotificationState)=>LocalNotificationState):boolean=>{
  if(active.current!==scopeKey)return false;
  try{
   const current=read(scopeKey),next=update(current);
   if(next!==current)localStorage.setItem(scopeKey,JSON.stringify(next));
   setLoaded({key:scopeKey,value:next});
   warned.current=false;
   return true;
  }catch{reportFailure();return false;}
 };
 useEffect(()=>{
  active.current=key;warned.current=false;
  if(!key){setLoaded(null);return;}
  const refresh=()=>{
   try{setLoaded({key,value:read(key)});warned.current=false;}
   catch{setLoaded(null);reportFailure();}
  };
  refresh();
  const storage=(event:StorageEvent)=>{if(event.key===key||event.key===null)refresh();};
  const tick=()=>{
   let delivered:AppNotification[]=[];
   try{
    if(!read(key).reminders.some(r=>r.targetTime<=Date.now()))return;
   }catch{reportFailure();return;}
   if(!mutate(key,state=>{
    const result=deliverDueReminders(state,Date.now());delivered=result.delivered;return result.state;
   }))return;
   if(delivered.length){
    if('Notification' in window&&Notification.permission==='granted'){
     for(const item of delivered)try{new Notification(item.title,{body:item.message,icon:'/favicon.ico',tag:item.id});}catch{}
    }
    try{vibrateWarm([200,100,200]);}catch{}
   }
  };
  window.addEventListener('storage',storage);
  tick();const interval=window.setInterval(tick,5000);
  return ()=>{active.current=null;window.removeEventListener('storage',storage);window.clearInterval(interval);};
 },[key]);
 const value=loaded?.key===key?loaded.value:EMPTY;
 const setNotifications:Dispatch<SetStateAction<AppNotification[]>>=action=>{
  if(key)mutate(key,current=>({...current,notifications:(typeof action==='function'?action(current.notifications):action).filter(n=>!current.dismissedIds.includes(n.id))}));
 };
 const dismissNotification=(id:string)=>{if(key)mutate(key,current=>dismissLocalNotification(current,id));};
 const addReminder=(text:string,delayMs:number)=>{
  if(!key||!text.trim()||!Number.isFinite(delayMs)||delayMs<0){toast.error('Не удалось создать напоминание');return;}
  const now=Date.now();
  const id=typeof crypto.randomUUID==='function'?crypto.randomUUID():now.toString(36)+'-'+Math.random().toString(36).slice(2);
  if(mutate(key,current=>({...current,reminders:[...current.reminders,{id,text:text.trim(),targetTime:now+delayMs,createdAt:now}]}))){
   if('Notification' in window&&Notification.permission==='default')void Notification.requestPermission().catch(()=>{});
  }
 };
 return {notifications:value.notifications,setNotifications,dismissedNotificationIds:value.dismissedIds,dismissNotification,addReminder};
}
