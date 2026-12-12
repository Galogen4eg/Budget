import {collection,doc,getDocsFromServer,getDocFromServer,runTransaction} from 'firebase/firestore';
import {auth,db} from '../firebase';
import type {AppSettings,ShoppingItem} from '../types';
import {cleanTelegramBotToken,cleanTelegramChatId,resolveTelegramApiBaseUrl,sendTelegramMessage,type TelegramConfig} from './telegram';
import {shoppingTelegramBody,shoppingTelegramHtml,validShoppingMessage,shoppingSyncDecision} from './shoppingTelegramFormat.js';

type State=NonNullable<AppSettings['telegramState']>;
export type ShoppingSyncResult={status:'sent'|'edited'|'unchanged'|'inactive'|'busy'|'offline'|'failed';error?:string};
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const destination=(config:TelegramConfig)=>JSON.stringify([cleanTelegramBotToken(config.botToken),cleanTelegramChatId(config.chatId),resolveTelegramApiBaseUrl(config.apiUrl)]);
const storedConfig=(settings:Partial<AppSettings>):TelegramConfig=>({botToken:settings.telegramBotToken,chatId:settings.telegramChatId,apiUrl:settings.telegramApiUrl});

/** The lease is in the existing private settings document, shared across this user's devices.
 * Never send a cached list, replay queued shopping payloads, or run network calls in a retried transaction.
 */
export async function syncShoppingTelegram(familyId:string,uid:string,config:TelegramConfig,manual:boolean):Promise<ShoppingSyncResult>{
 if(!navigator.onLine)return {status:'offline'};
 if(!familyId||auth.currentUser?.uid!==uid||!cleanTelegramBotToken(config.botToken)||!cleanTelegramChatId(config.chatId))return {status:'inactive'};
 const scope=destination(config),binding=await hash(JSON.stringify([familyId,uid,scope]));
 const ref=doc(db,'families',familyId,'members',uid,'config','settings');
 const owner=crypto.randomUUID(),expires=Date.now()+90000;
 let claimed=false;
 try{
  const acquired=await runTransaction(db,async tx=>{
   const snapshot=await tx.get(ref),settings=snapshot.data() as Partial<AppSettings>|undefined;
   if(!settings||auth.currentUser?.uid!==uid||destination(storedConfig(settings))!==scope)return {status:'inactive' as const};
   const state=settings.telegramState;
   const decision=shoppingSyncDecision(state,binding,manual,Date.now());
   if(decision!=='proceed')return {status:decision as 'inactive'|'busy'};
   const previous=validShoppingMessage(state,binding)?state:undefined;
   const next={...(state||{lastShoppingMessageId:0,lastShoppingDate:''}),lease:{owner,until:expires}};
   tx.update(ref,{telegramState:next});
   return {status:'claimed' as const,previous,template:settings.shoppingTemplate||''};
  });
  if(acquired.status!=='claimed')return {status:acquired.status};
  claimed=true;
  const snapshot=await getDocsFromServer(collection(db,'families',familyId,'shopping'));
  if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return {status:'busy'};
  const body=shoppingTelegramBody(snapshot.docs.map(d=>({...d.data(),id:d.id} as ShoppingItem)),acquired.template);
  const digest=await hash(body);
  if(!manual&&acquired.previous?.digest===digest)return {status:'unchanged'};
  // Recheck the authenticated destination and the lease just before dispatch.
  const current=(await getDocFromServer(ref)).data() as Partial<AppSettings>|undefined;
  if(!current||auth.currentUser?.uid!==uid||destination(storedConfig(current))!==scope||current.telegramState?.lease?.owner!==owner||Date.now()+30000>=expires)return {status:'busy'};
  const result=await sendTelegramMessage({config,text:shoppingTelegramHtml(body),parseMode:'HTML',
    messageIdToEdit:acquired.previous?.lastShoppingMessageId,editFallback:manual?'missing-only':'never'});
  if(!result.success)return {status:'failed',error:'error' in result?result.error:'Telegram не подтвердил отправку'};
  const id=result.messageId;
  if(!id)return {status:'failed',error:'Telegram не вернул ID сообщения'};
  const saved=await runTransaction(db,async tx=>{
   const current=(await tx.get(ref)).data() as Partial<AppSettings>|undefined;
   if(!current||auth.currentUser?.uid!==uid||destination(storedConfig(current))!==scope||current.telegramState?.lease?.owner!==owner)return false;
   const state:State={lastShoppingMessageId:id,lastShoppingDate:new Date().toDateString(),binding,digest};
   tx.update(ref,{telegramState:state});return true;
  });
  if(!saved)return {status:'failed',error:'Сообщение доставлено, но его ID не удалось сохранить. Проверьте Telegram.'};
  claimed=false;
  return {status:id===acquired.previous?.lastShoppingMessageId?'edited':'sent'};
 }catch{
  return {status:'failed',error:'Не удалось подтвердить синхронизацию списка покупок'};
 }finally{
  if(claimed&&auth.currentUser?.uid===uid){
   // Release only our lease; an expired request cannot clear a newer request's lock.
   try{await runTransaction(db,async tx=>{
    const settings=(await tx.get(ref)).data() as Partial<AppSettings>|undefined;
    const state=settings?.telegramState;
    if(state?.lease?.owner!==owner)return;
    const {lease,...rest}=state;
    tx.update(ref,{telegramState:rest});
   });}catch{/* The bounded lease expires if the connection is lost. */}
  }
 }
}
