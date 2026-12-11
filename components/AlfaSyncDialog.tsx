import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {RefreshCw} from 'lucide-react';
import {useModalSurface} from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {TerraCloseButton} from './TerraIconButton';
import {alfaSyncRequest,type AlfaSyncStatus} from '../utils/alfaSyncClient';
import {AlfaSavingsRuleSettings} from './AlfaSavingsRuleSettings';
const stamp=(n?:number|null)=>n?new Date(n).toLocaleString('ru-RU'):'—';
const codes:Record<string,string>={OK:'Импорт подтверждён локальным журналом',TASK_EXIT:'Задача завершилась с ошибкой',LOG_UNVERIFIED:'Нет подтверждения импорта в журнале',TASK_MISSING:'Задача AlfaSync-Daily не найдена',TASK_UNSAFE:'Конфигурация задачи не соответствует Full / Commit / IgnoreNew',TASK_DISABLED:'Задача отключена',START_FAILED:'Windows не запустила задачу',START_UNVERIFIED:'Запуск не подтверждён',RUN_TIMEOUT:'Результат не подтверждён за отведённое время',REVIEW_WRITE_UNVERIFIED:'Запись операций не подтверждена',WRITE_UNVERIFIED:'Запись операций не подтверждена',ERR_CONNECTION_TIMED_OUT:'Не удалось соединиться с Альфа-Банком',REVIEW_TIMEOUT:'Истекло время ожидания разбора',PARSE_ROWS:'Ошибки строк выписки',DIRECTION:'Не определено направление операции',READ_ERROR:'Ошибка чтения выписки',EMPTY_STATEMENT:'Выписка без новых операций; требуется проверка',ALREADY_RUNNING:'Задача уже выполнялась; повторного запуска нет',EXPIRED:'Запрос отменён или истёк'};
const states:Record<string,string>={ready:'Готов к запуску',running:'Задача выполняется',disabled:'Задача отключена',missing:'Задача не найдена',unsafe:'Проверьте конфигурацию задачи',unavailable:'Состояние задачи неизвестно'};
const stages:Record<string,string>={waiting:'Ожидание компьютера (до 5 минут)',starting:'Запуск Windows-задачи',running:'Скачивание / обработка выписки',importing:'Импорт в Budget'};
const button='min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border border-[var(--terra-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50';
export function AlfaSyncDialog({uid,familyId,onClose}:{uid:string;familyId:string;onClose:()=>void}){
 const [status,setStatus]=useState<AlfaSyncStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[key,setKey]=useState(''),[confirmPair,setConfirmPair]=useState(false);
 const lock=useRef(false),active=useRef(true);
 useBodyScrollLock(true);useModalBackHandler(true,onClose);
 const surface=useModalSurface(onClose,{initialSelector:'[aria-label="Закрыть синхронизацию"]'});
 useEffect(()=>{
  active.current=true;const controller=new AbortController();
  const refresh=async()=>{if(lock.current)return;try{const next=await alfaSyncRequest(uid,'status',controller.signal);if(!controller.signal.aborted&&!lock.current){setStatus(next);setError('');}}catch(e){if(!controller.signal.aborted&&!lock.current)setError(e instanceof Error?e.message:'Статус недоступен');}};
  void refresh();const timer=setInterval(()=>void refresh(),10000);
  return()=>{active.current=false;controller.abort();clearInterval(timer);};
 },[uid]);
 const action=async(name:'pair'|'request'|'revoke'|'cancel')=>{
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{const result=await alfaSyncRequest(uid,name);if(active.current){setStatus(result);setKey(result.pairingToken??'');setConfirmPair(false);}}
  catch(e){if(active.current)setError(e instanceof Error?e.message:'Не удалось выполнить запрос');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 };
 return createPortal(<div className="fixed inset-0 z-[3000] flex items-end md:items-center justify-center p-0 md:p-4">
  <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true"/>
  <section {...surface} role="dialog" aria-modal="true" aria-label="Синхронизация Альфа-Банка" className="relative w-full max-w-xl max-h-[90dvh] overflow-y-auto overscroll-contain bg-[var(--terra-surface)] text-[var(--terra-ink)] rounded-t-2xl md:rounded-2xl border border-[var(--terra-border)] p-4 space-y-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
   <div className="flex items-center justify-between gap-2"><h2 className="font-headline text-lg font-semibold">Синхронизация Альфа-Банка</h2><TerraCloseButton label="Закрыть синхронизацию" onClick={onClose}/></div>
   <p className="text-sm text-[var(--terra-muted)]">Запуск существующей задачи AlfaSync-Daily. Ежедневное расписание Windows не меняется.</p>
   {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
   <AlfaSavingsRuleSettings key={familyId+':'+uid} uid={uid} familyId={familyId}/>
   {!status?<p role="status">Получение статуса…</p>:<>
    <div className="rounded-xl border border-[var(--terra-border)] p-3 space-y-1 text-sm">
     <p className="font-semibold">{!status.paired?'Компьютер не подключён':status.online?'Компьютер на связи':'Компьютер не на связи'}</p>
     {status.paired&&<><p>Последняя связь: {stamp(status.heartbeatAt)}</p><p>{status.online?states[status.task?.state??'']??'Состояние неизвестно':'Последнее состояние: '+(states[status.task?.state??'']??'неизвестно')}</p><p>Последний запуск задачи: {stamp(status.task?.lastRun)}</p></>}
     {status.job&&<p role="status" className="font-semibold">{stages[status.job.stage]??'Ожидание результата'}</p>}
    </div>
    {status.paired&&<div className="flex flex-wrap gap-2">
     <button type="button" className={button+' bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]'} disabled={busy||!!status.job||status.online&&status.task?.state!=='ready'} onClick={()=>void action('request')}><RefreshCw size={16} className="inline mr-2" aria-hidden="true"/>Синхронизировать сейчас</button>
     {status.job?.state==='queued'&&<button type="button" className={button} disabled={busy} onClick={()=>void action('cancel')}>Отменить ожидание</button>}
    </div>}
    <details open={!status.paired||undefined} className="text-sm space-y-2">
     <summary className="min-h-[44px] flex items-center font-semibold cursor-pointer">Подключение компьютера</summary>
     <p>Один раз установите исполнитель на Windows под тем же пользователем, что и AlfaSync-Daily. Убедитесь, что браузер автоимпорта открыт в вашем аккаунте Budget.</p>
     <a className="underline text-[var(--terra-primary-text)]" href="https://github.com/Galogen4eg/Budget/blob/main/scripts/windows/AlfaSyncAgent.ps1" target="_blank" rel="noreferrer">Скрипт Windows и установка</a>
     <p>Сохраните файл AlfaSyncAgent.ps1 и запустите в PowerShell: <code className="break-all">.\AlfaSyncAgent.ps1 -Install</code>. Введите ключ, созданный здесь. Не отправляйте его в чат.</p>
     {confirmPair?<div className="space-y-2"><p>Новый ключ отключит предыдущего исполнителя. Продолжить?</p><button className={button} type="button" disabled={busy} onClick={()=>void action('pair')}>Создать ключ</button> <button className={button} type="button" onClick={()=>setConfirmPair(false)}>Отмена</button></div>:<button className={button} type="button" disabled={busy||!!status.job||status.online&&status.task?.state==='running'} onClick={()=>setConfirmPair(true)}>{status.paired?'Заменить ключ':'Подключить Windows'}</button>}
     {key&&<div className="space-y-1"><label htmlFor="alfa-pair-key">Одноразовый показ ключа</label><input id="alfa-pair-key" className="block w-full min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-[var(--terra-surface)] p-2" readOnly value={key} onFocus={e=>e.target.select()}/><button type="button" className={button} onClick={()=>setKey('')}>Скрыть ключ</button></div>}
     {status.paired&&<button type="button" className={button+' text-[var(--terra-danger-text)]'} disabled={busy||!!status.job||status.online&&status.task?.state==='running'} onClick={()=>void action('revoke')}>Отключить компьютер</button>}
    </details>
    <div className="space-y-2"><h3 className="font-semibold">Журнал синхронизаций</h3>
     {!status.journal.length?<p className="text-sm text-[var(--terra-muted)]">Нет подтверждённых наблюдений исполнителя.</p>:status.journal.map(row=><article key={row.id} className="rounded-lg border border-[var(--terra-border)] p-3 text-sm space-y-1">
      <p className="font-semibold">{row.source==='manual'?'Ручной запуск':'Запуск планировщика'} · {stamp(row.requestedAt)}</p>
      <p className={row.outcome==='verified'?'text-[var(--terra-primary-text)]':'text-[var(--terra-danger-text)]'}>{codes[row.code]??'Результат не подтверждён'}{row.result!==undefined?' · код Windows '+row.result:''}</p>
     </article>)}
    </div>
   </>}
  </section>
 </div>,document.body);
}
