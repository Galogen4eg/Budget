import {Capacitor} from '@capacitor/core';
import {auth} from '../firebase';
export type CloudflareAiStatus={enabled:boolean;configured:boolean;accountLast4:string|null;tokenLast4:string|null;checkedAt:number|null;model:string };
export class CloudflareRequestError extends Error{constructor(message:string,readonly code:string){super(message);this.name='CloudflareRequestError';}}
type SettingsAction={action:'status'|'test'|'disconnect'}|{action:'connect';account:string;token:string};
async function request<T>(uid:string,body:SettingsAction|{action:'query';prompt:string;summary:string;phase?:'plan'|'answer'},signal?:AbortSignal):Promise<T>{
 const user=auth.currentUser;if(!user||user.uid!==uid)throw new Error('Войдите в Budget');
 const token=await user.getIdToken();if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился');
 const url=Capacitor.isNativePlatform()?'https://budget-omega-jade.vercel.app/api/cloudflare-ai':'/api/cloudflare-ai';
 let response:Response;try{response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal});}catch{throw new Error('Не удалось связаться с сервером Cloudflare AI');}
 let data:any;try{data=await response.json();}catch{throw new Error('Сервер Cloudflare AI недоступен');}
 if(!response.ok)throw new CloudflareRequestError(typeof data?.error==='string'?data.error:'Ошибка Cloudflare AI',typeof data?.code==='string'?data.code:'unknown');
 if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился');
 return data as T;
}
export function updateCloudflareAi(uid:string,body:SettingsAction,signal?:AbortSignal){return request<CloudflareAiStatus>(uid,body,signal);}
export function generateCloudflareAi(uid:string,prompt:string,summary:string,signal?:AbortSignal,phase?:'plan'|'answer'){return request<{text:string;status:CloudflareAiStatus}>(uid,{action:'query',prompt,summary,...(phase?{phase}:{})},signal);}
