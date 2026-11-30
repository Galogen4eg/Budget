export type PairingState = 'unlinked'|'pending'|'linked';
export type PairingStatus = {state:PairingState;commandsEnabled:boolean};
export type PairingCode = {code:string;expiresAt:number;botUsername:string};
type Method = 'GET'|'POST'|'DELETE';
type Input = {method:Method;familyId:string;getToken:()=>Promise<string>;isCurrent:()=>boolean;signal?:AbortSignal;fetcher?:typeof fetch};
export async function requestTelegramPairing(input:Input):Promise<PairingStatus|PairingCode|{ok:true}> {
 const {method,familyId,getToken,isCurrent,signal,fetcher=fetch}=input;
 const check=()=>{if(signal?.aborted||!isCurrent())throw new DOMException('Scope changed','AbortError');};
 check();const token=await getToken();check();
 const response=await fetcher('/api/telegram-inbound',{method,signal,cache:'no-store',headers:{Authorization:`Bearer ${token}`,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({familyId})}:{})});
 check();
 if(!response.ok)throw Error(response.status===401?'Войдите в Budget повторно.':response.status===503?'Привязка Telegram сейчас недоступна.':'Не удалось выполнить действие. Проверьте статус привязки.');
 const data=await response.json().catch(()=>null);check();
 if(method==='GET'&&['unlinked','pending','linked'].includes(data?.state)&&typeof data.commandsEnabled==='boolean')return {state:data.state,commandsEnabled:data.commandsEnabled};
 if(method==='DELETE'&&data?.ok===true)return {ok:true};
 if(method==='POST'&&typeof data?.code==='string'&&/^[A-Za-z0-9_-]{32}$/.test(data.code)&&Number.isSafeInteger(data.expiresAt)&&data.expiresAt>Date.now()&&typeof data.botUsername==='string'&&/^[A-Za-z][A-Za-z0-9_]{3,28}bot$/i.test(data.botUsername))return {code:data.code,expiresAt:data.expiresAt,botUsername:data.botUsername};
 throw Error('Некорректный ответ сервера. Проверьте статус привязки.');
}
