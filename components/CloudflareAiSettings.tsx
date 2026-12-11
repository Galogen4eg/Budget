import React,{useEffect,useRef,useState} from 'react';
import {useAuth} from '../contexts/AuthContext';
import {updateCloudflareAi,type CloudflareAiStatus} from '../utils/cloudflareAiClient';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';
const button=TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE;
const primary=TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY;
const field='min-h-[44px] min-w-0 w-full rounded-xl border border-[var(--terra-control-border)] bg-[var(--terra-surface)] px-3 text-base text-[var(--terra-ink)]';
export default function CloudflareAiSettings(){
 const {user,isOfflineMode}=useAuth();const uid=user?.uid;
 const [status,setStatus]=useState<CloudflareAiStatus|null>(null),[account,setAccount]=useState(''),[token,setToken]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const scope=useRef<AbortController|null>(null),pending=useRef(false);
 useEffect(()=>{
  const controller=new AbortController();scope.current=controller;pending.current=false;
  setStatus(null);setAccount('');setToken('');setError('');setMessage('');setBusy(false);
  if(uid&&!isOfflineMode)void perform({action:'status'},'');
  return ()=>controller.abort();
 },[uid,isOfflineMode]);
 async function perform(body:Parameters<typeof updateCloudflareAi>[1],success:string){
  const controller=scope.current;if(!uid||isOfflineMode||!controller||controller.signal.aborted||pending.current)return;
  pending.current=true;setBusy(true);setError('');setMessage('');
  try{const result=await updateCloudflareAi(uid,body,controller.signal);if(controller.signal.aborted)return;setStatus(result);setMessage(success);if(body.action==='connect'){setToken('');setAccount('');}}
  catch(e){if(!controller.signal.aborted){setError(e instanceof Error?e.message:'Не удалось подтвердить подключение.');if(body.action==='status')setStatus(null);}}
  finally{if(!controller.signal.aborted){pending.current=false;setBusy(false);}}
 }
 return <section className="terra-settings-group space-y-3" data-testid="cloudflare-ai-settings">
  <p className="text-sm text-[var(--terra-muted)]">GPT-OSS 20B через Cloudflare Workers AI. После успешной проверки используется в ИИ-помощнике Budget. Ключ шифруется на сервере. Суточного лимита запросов Budget нет. Действуют квота Cloudflare и защита от параллельных запросов. Используйте тариф Workers Free: на платном тарифе возможны расходы сверх бесплатной квоты.</p>
  <p className="text-sm text-[var(--terra-muted)]">Вне режима приватности Cloudflare получает последние 8 сообщений, каталог категорий и только запрошенные данные выбранного бюджета: финансовые итоги, названия операций, цели, долги, платежи, календарь, покупки и сохранённые предпочтения. Исходные банковские строки и номера счетов не передаются. Запись операций, покупок и событий, исправление категории или описания собственной операции — только после вашего подтверждения. Подозрительные дубли проверяются по полной выписке XLSX через существующий экран сверки. В приватном режиме отправляется только текущий запрос.</p>
  <a href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--terra-primary-text)]">Открыть Cloudflare</a>
  <div role="status" className="text-sm">{!uid||isOfflineMode?'Войдите в Budget':busy?'Проверка…':status?.enabled?'Подключён · '+status.model:status?'Не подключён':'Статус не подтверждён'}</div>
  <p className="text-xs text-[var(--terra-muted)]">Квота Cloudflare: 10 000 Neurons в сутки на аккаунт. Фактический остаток смотрите в Cloudflare Dashboard; Budget не оценивает его по числу сообщений.</p>
  {status?.configured&&<div className="space-y-2">
   <p className="text-sm">Account •••• {status.accountLast4} · Token •••• {status.tokenLast4}</p>
   <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy||!status.enabled} onClick={()=>void perform({action:'test'},'Ответ модели подтверждён')}>Проверить модель</button><button type="button" className={button} disabled={busy} onClick={()=>void perform({action:'disconnect'},'Ключ удалён, Cloudflare отключён')}>Отключить и удалить ключ</button></div>
  </div>}
  {uid&&!isOfflineMode&&status&&!status.configured&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();void perform({action:'connect',account:account.trim(),token:token.trim()},'Ответ модели подтверждён. Cloudflare выбран.');}}>
   <label htmlFor="cf-account" className="block text-sm font-semibold">Account ID</label>
   <input id="cf-account" className={field} value={account} onChange={e=>setAccount(e.target.value)} maxLength={32} autoComplete="off" spellCheck={false} disabled={busy}/>
   <label htmlFor="cf-token" className="block text-sm font-semibold">API Token (Workers AI)</label>
   <input id="cf-token" className={field} type="password" value={token} onChange={e=>setToken(e.target.value)} maxLength={256} autoComplete="new-password" spellCheck={false} disabled={busy}/>
   <button type="submit" className={primary} disabled={busy||!/^[a-f0-9]{32}$/i.test(account.trim())||token.trim().length<20}>Проверить и подключить</button>
  </form>}
  {uid&&!isOfflineMode&&!status&&!busy&&<button type="button" className={button} onClick={()=>void perform({action:'status'},'')}>Повторить проверку</button>}
  {message&&<p role="status" className="text-sm text-[var(--terra-primary-text)]">{message}</p>}
  {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
 </section>;
}
