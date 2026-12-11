import {Capacitor} from '@capacitor/core';
import {auth} from '../firebase';
export type SyncEntry={id:string;source:'manual'|'scheduled';requestedAt:number;finishedAt:number;outcome:'verified'|'failed'|'unverified';code:string;result?:number};
export type AlfaSyncStatus={paired:boolean;online:boolean;heartbeatAt:number|null;task:{state:string;at:number;lastRun?:number;result?:number}|null;job:{id:string;state:'queued'|'claimed';stage:string;expiresAt:number}|null;journal:SyncEntry[];pairingToken?:string};
export async function alfaSyncRequest(uid:string,action:'status'|'pair'|'request'|'revoke'|'cancel',signal?:AbortSignal):Promise<AlfaSyncStatus>{
 const user=auth.currentUser;if(!user||user.uid!==uid)throw new Error('Войдите в Budget.');
 const token=await user.getIdToken();
 if(auth.currentUser?.uid!==uid||signal?.aborted)throw new Error('Аккаунт изменился.');
 const response=await fetch(Capacitor.isNativePlatform()?'https://budget-omega-jade.vercel.app/api/alfa-sync':'/api/alfa-sync',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action}),signal});
 const data=await response.json();
 if(auth.currentUser?.uid!==uid||signal?.aborted)throw new Error('Аккаунт изменился.');
 if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'Ошибка синхронизации.');
 return data;
}
