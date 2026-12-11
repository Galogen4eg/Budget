export type HistoryMessage={
 id:string;role:'user'|'model';text:string;createdAt:number;timeStr:string;
};
type StorageLike=Pick<Storage,'getItem'|'setItem'>;
const unsaved=new Map<string,HistoryMessage[]>();
export function assistantHistoryKey(scope:{
 familyId?:string|null;uid?:string|null;householdPersonal:boolean;personalDisplayOnly:boolean;
 budgetMode:'personal'|'family';privateView:boolean
}){
 return 'terra_ai_chat_history:'+JSON.stringify([scope.familyId??'local',scope.uid??'demo',
 scope.householdPersonal?'personal':scope.personalDisplayOnly?'personal-display':scope.budgetMode==='personal'?'personal-filter':'family',
 ...(scope.privateView?['private']:[])]);
}
function valid(value:unknown):value is HistoryMessage{
 if(!value||typeof value!=='object')return false;
 const m=value as Partial<HistoryMessage>;
 return typeof m.id==='string'&&['user','model'].includes(m.role??'')&&typeof m.text==='string'&&
 typeof m.createdAt==='number'&&Number.isFinite(m.createdAt)&&typeof m.timeStr==='string';
}
export function readAssistantHistory<T extends HistoryMessage>(storage:StorageLike,key:string):{messages:T[];warning:boolean}{
 const cached=unsaved.get(key);
 if(cached)return {messages:cached as T[],warning:true};
 try{
  const raw=storage.getItem(key);
  if(raw===null)return {messages:[],warning:false};
  const parsed:unknown=JSON.parse(raw);
  if(!Array.isArray(parsed)||!parsed.every(valid))return {messages:[],warning:true};
  return {messages:parsed.filter(m=>m.id!=='welcome_user_init'&&m.id!=='welcome_bot_init') as T[],warning:false};
 }catch{return {messages:[],warning:true};}
}
export function persistAssistantHistory<T extends HistoryMessage>(storage:StorageLike,key:string,messages:T[]):boolean{
 try{
  // Write the complete history. Quota errors must never silently discard older messages.
  storage.setItem(key,JSON.stringify(messages));
  unsaved.delete(key);
  return true;
 }catch{
  // A blocked/full localStorage must not lose this chat merely because its modal closes.
  // This fallback survives reopening within the current page, not a browser reload.
  unsaved.set(key,messages);
  return false;
 }
}
export const browserAssistantHistoryStorage:StorageLike={
 getItem:key=>window.localStorage.getItem(key),
 setItem:(key,value)=>window.localStorage.setItem(key,value)
};
