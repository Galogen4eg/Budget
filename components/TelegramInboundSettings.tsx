import {useEffect,useRef,useState} from 'react';
import {auth} from '../firebase';
import {requestTelegramPairing,type PairingCode,type PairingState} from '../utils/telegramInboundClient';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

export default function TelegramInboundSettings({uid,familyId}:{uid:string;familyId:string}){
 const [state,setState]=useState<PairingState|null>(null);
 const [commandsEnabled,setCommandsEnabled]=useState<boolean|null>(null);
 const [pairing,setPairing]=useState<PairingCode|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [copied,setCopied]=useState(false);
 const active=useRef<AbortController|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;active.current?.abort();active.current=null;};},[]);
 useEffect(()=>{if(!pairing)return;const timeout=window.setTimeout(()=>{setPairing(null);setCopied(false);},Math.max(0,pairing.expiresAt-Date.now()));return()=>window.clearTimeout(timeout);},[pairing]);
 const isCurrent=()=>alive.current&&auth.currentUser?.uid===uid;
 const run=async(method:'GET'|'POST'|'DELETE')=>{
  const user=auth.currentUser;if(!user||user.uid!==uid||active.current)return;
  const controller=new AbortController();active.current=controller;setBusy(true);setError('');setCopied(false);
  setCommandsEnabled(null);
  if(method!=='GET')setPairing(null);
  try{
   const result=await requestTelegramPairing({method,familyId,getToken:()=>user.getIdToken(),isCurrent,signal:controller.signal});
   if(!isCurrent()||controller.signal.aborted)return;
   if('state'in result){setState(result.state);setCommandsEnabled(result.commandsEnabled);if(result.state!=='pending')setPairing(null);}
   else if('code'in result){setPairing(result);setState('pending');}
   else{setState('unlinked');setPairing(null);}
  }catch(err){if(!isCurrent()||controller.signal.aborted)return;setState(null);setPairing(null);setError(err instanceof Error?err.message:'Не удалось проверить привязку.');}
  finally{if(active.current===controller){active.current=null;if(isCurrent())setBusy(false);}}
 };
 const copy=async()=>{if(!pairing||!isCurrent()||pairing.expiresAt<=Date.now())return;try{await navigator.clipboard.writeText('/link '+pairing.code);if(isCurrent())setCopied(true);}catch{if(isCurrent())setError('Не удалось скопировать. Выделите команду вручную.');}};
 const secondary=TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE;
 const primary=TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY;
 return <div className="space-y-3" data-testid="telegram-inbound-settings" aria-busy={busy}>
  <p role="status" className="text-sm text-[var(--terra-ink)]">{busy?'Запрос к серверу…':state==='linked'?'Привязка сохранена':state==='pending'?'Ожидает подтверждения':state==='unlinked'?'Не привязан':'Статус не проверен'}</p>
  <p data-testid="telegram-command-availability" className="text-sm text-[var(--terra-muted)]">{commandsEnabled===null?'Доступность команд не проверена.':commandsEnabled?'Приём команд включён на сервере.':'Входящие команды временно отключены.'}</p>
  {commandsEnabled===true&&state==='linked'&&<p className="text-sm break-words text-[var(--terra-muted)]">Команды в личном чате с привязанным ботом: /add, /income, /shopping. Сохранение подтверждает бот.</p>}
  {state==='pending'&&!pairing&&<p className="text-sm text-[var(--terra-muted)]">Если код не сохранился или истёк, получите новый. Старый код использовать нельзя после перевыпуска.</p>}
  {pairing&&<div className="space-y-2 min-w-0 rounded-xl bg-[var(--terra-soft)] p-3">
   <p className="text-sm text-[var(--terra-ink)]">Отправьте команду в личном чате с ботом <a href={'https://t.me/'+pairing.botUsername} target="_blank" rel="noopener noreferrer" className="underline text-[var(--terra-primary-text)] break-all">@{pairing.botUsername}</a>. Не отправляйте её в семейный чат.</p>
   <p className="select-all break-all font-mono text-sm text-[var(--terra-ink)]">/link {pairing.code}</p>
   <p className="text-xs text-[var(--terra-muted)]">Действует до {new Date(pairing.expiresAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}. После отправки проверьте статус.</p>
   <button type="button" className={secondary} disabled={busy} onClick={()=>void copy()}>Скопировать команду</button>
   {copied&&<p role="status" className="text-sm text-[var(--terra-muted)]">Команда скопирована</p>}
  </div>}
  {error&&<p role="alert" className="text-sm break-words text-[var(--terra-danger-text)]">{error}</p>}
  <div className="flex flex-wrap gap-2">
   <button type="button" className={state===null?primary:secondary} disabled={busy} onClick={()=>void run('GET')}>Проверить привязку</button>
   {(state==='unlinked'||state==='pending')&&<button type="button" className={primary} disabled={busy} onClick={()=>void run('POST')}>{state==='pending'?'Получить новый код':'Получить код'}</button>}
   {(state==='linked'||state==='pending'||(state===null&&!!error))&&<button type="button" className={secondary} disabled={busy} onClick={()=>void run('DELETE')}>Отозвать привязку</button>}
  </div>
 </div>;
}
