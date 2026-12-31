import {motion} from 'framer-motion';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {RefreshCw,Monitor,Landmark,ChevronRight,ChevronLeft,FileSearch,History} from 'lucide-react';
import type {AlfaPreviewRow} from '../utils/alfaPreview';
import {useModalSurface} from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {TerraCloseButton} from './TerraIconButton';
import {alfaSyncRequest,type AlfaSyncStatus} from '../utils/alfaSyncClient';
const stamp=(n?:number|null)=>n?new Date(n).toLocaleString('ru-RU'):'—';
const codes:Record<string,string>={OK:'Импорт подтверждён локальным журналом',TASK_EXIT:'Задача завершилась с ошибкой',LOG_UNVERIFIED:'Нет подтверждения импорта в журнале',TASK_MISSING:'Задача AlfaSync-Daily не найдена',TASK_UNSAFE:'Конфигурация задачи не соответствует Full / Commit / IgnoreNew',TASK_DISABLED:'Задача отключена',START_FAILED:'Windows не запустила задачу',START_UNVERIFIED:'Запуск не подтверждён',RUN_TIMEOUT:'Результат не подтверждён за отведённое время',REVIEW_WRITE_UNVERIFIED:'Запись операций не подтверждена',WRITE_UNVERIFIED:'Запись операций не подтверждена',ERR_CONNECTION_TIMED_OUT:'Не удалось соединиться с Альфа-Банком',REVIEW_TIMEOUT:'Истекло время ожидания разбора',PARSE_ROWS:'Ошибки строк выписки',DIRECTION:'Не определено направление операции',READ_ERROR:'Ошибка чтения выписки',EMPTY_STATEMENT:'Выписка без новых операций; требуется проверка',ALREADY_RUNNING:'Задача уже выполнялась; повторного запуска нет',EXPIRED:'Запрос отменён или истёк'};
const states:Record<string,string>={ready:'Готов к запуску',running:'Задача выполняется',disabled:'Задача отключена',missing:'Задача не найдена',unsafe:'Проверьте конфигурацию задачи',unavailable:'Состояние задачи неизвестно'};
const stages:Record<string,string>={waiting:'Ожидание компьютера (до 5 минут)',starting:'Запуск Windows-задачи',running:'Скачивание / обработка выписки',importing:'Импорт в Budget'};
const button='min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border border-[var(--terra-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50';
type View='home'|'connect'|'preview'|'journal';
const navClass='w-full min-h-[48px] flex items-center gap-3 text-left px-2 py-2 rounded-lg hover:bg-[var(--terra-surface-alt)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]';
const primary=button+' bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]';
type AlfaDialogProps={uid:string;familyId:string;privacyMode?:boolean;onClose:()=>void;onPreviewFile:(file:File)=>Promise<AlfaPreviewRow[]>};
export function AlfaSyncDialog(props:AlfaDialogProps){
 return <SolisModalVisit>{phase=><AlfaContents {...props} {...phase}/>}</SolisModalVisit>;
}
function AlfaContents({uid,familyId,onClose,onPreviewFile,privacyMode=false,present,onMotionExit}:AlfaDialogProps & ModalVisitPhase){
 const [status,setStatus]=useState<AlfaSyncStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[key,setKey]=useState(''),[confirmPair,setConfirmPair]=useState(false);
 const [view,setView]=useState<View>('home'),[confirmRun,setConfirmRun]=useState(false);
 const [preview,setPreview]=useState<AlfaPreviewRow[]|null>(null),[previewBusy,setPreviewBusy]=useState(false),[previewError,setPreviewError]=useState(''),[limit,setLimit]=useState(50);
 const [previewName,setPreviewName]=useState('');
 const lock=useRef(false),active=useRef(true),previewLock=useRef(false),previewGeneration=useRef(0);
 useBodyScrollLock(present);useModalBackHandler(present,onClose);
 const surface=useModalSurface(onClose,{enabled:present,initialSelector:'[aria-label="Закрыть синхронизацию"]'});
 const pose=useSolisModalMotion(present,onMotionExit,surface.ref);
 useEffect(()=>{
  if(!present)return; // A retained visual exit must never poll or receive status.
  active.current=true;const controller=new AbortController();
  const refresh=async()=>{if(lock.current)return;try{const next=await alfaSyncRequest(uid,'status',controller.signal);if(!controller.signal.aborted&&!lock.current){setStatus(next);setError('');}}catch(e){if(!controller.signal.aborted&&!lock.current)setError(e instanceof Error?e.message:'Статус недоступен');}};
  void refresh();const timer=setInterval(()=>void refresh(),10000);
  return()=>{active.current=false;controller.abort();clearInterval(timer);previewGeneration.current++;};
 },[uid,present]);
 const action=async(name:'pair'|'request'|'revoke'|'cancel')=>{
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{const result=await alfaSyncRequest(uid,name);if(active.current){setStatus(result);setKey(result.pairingToken??'');setConfirmPair(false);setConfirmRun(false);}}
  catch(e){if(active.current)setError(e instanceof Error?e.message:'Не удалось выполнить запрос');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 };
 const go=(next:View)=>{setView(next);setConfirmPair(false);setConfirmRun(false);setKey('');setPreview(null);setPreviewName('');setPreviewError('');previewGeneration.current++;};
 const inspect=async(file:File)=>{
  if(previewLock.current)return;
  previewLock.current=true;const generation=++previewGeneration.current;
  setPreviewBusy(true);setPreviewName(file.name);setPreview(null);setPreviewError('');setLimit(50);
  try{const rows=await onPreviewFile(file);if(active.current&&previewGeneration.current===generation)setPreview(rows);}
  catch(e){if(active.current&&previewGeneration.current===generation)setPreviewError(e instanceof Error?e.message:'Не удалось прочитать выписку.');}
  finally{previewLock.current=false;if(active.current)setPreviewBusy(false);}
 };
 const canRun=Boolean(status?.paired&&status.online&&status.task?.state==='ready'&&!status.job&&!busy);
 const lastVerified=status?.journal.filter(row=>row.outcome==='verified').sort((a,b)=>b.finishedAt-a.finishedAt)[0];
 const heading={home:'Синхронизация Альфа-Банка',connect:'Подключение компьютера',preview:'Предварительный просмотр',journal:'История синхронизаций'}[view];
 const counts=preview?.reduce((result,item)=>{result[item.kind]++;return result;},{new:0,transfer:0,duplicate:0,queued:0,review:0});
 return createPortal(<div data-solis-portal="true" data-solis-overlay-present={present} aria-hidden={!present||undefined} {...(!present?{inert:''}:{})} className={'fixed inset-0 z-[3000] flex items-end md:items-center justify-center p-0 md:p-4'+(!present?' pointer-events-none':'')}>
  <motion.div className="absolute inset-0 bg-black/40" onClick={present?onClose:undefined} aria-hidden="true" initial={pose.reduced?false:{opacity:0}} animate={pose.scrim}/>
  <motion.section {...surface} role={present?'dialog':undefined} aria-modal={present?'true':undefined} aria-label={present?'Синхронизация Альфа-Банка':undefined} data-testid={present?"alfa-sync-dialog":undefined} data-solis-modal-surface="alfa-sync" initial={pose.reduced?false:pose.closedPose} animate={pose.panel} style={pose.closedHeight?{height:pose.closedHeight}:undefined} className="relative w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden bg-[var(--terra-surface)] text-[var(--terra-ink)] rounded-t-2xl md:rounded-2xl border border-[var(--terra-border)]">
   {present&&<><header className="shrink-0 flex items-center justify-between gap-2 p-4 border-b border-[var(--terra-border)]">
    <div className="flex items-center gap-2 min-w-0">{view!=='home'&&<button type="button" aria-label="Назад" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" onClick={()=>go('home')}><ChevronLeft size={20}/></button>}<h2 className="font-headline text-lg font-semibold leading-tight">{heading}</h2></div><TerraCloseButton label="Закрыть синхронизацию" onClick={onClose}/>
   </header>
   <div className="min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
   {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
   {view==='home'&&<>
    <div className="flex items-center gap-3"><span className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border border-[var(--terra-border)]"><Landmark size={22} aria-hidden="true"/></span><div className="flex-1 min-w-0"><p className="font-semibold">Альфа-Банк</p><p className="text-sm text-[var(--terra-muted)]">{!status?'Получение статуса…':!status.paired?'Компьютер не подключён':status.online?'Компьютер на связи':'Компьютер не на связи'}</p></div>{status&&<span className={'text-xs font-semibold '+(status.online?'text-[var(--terra-primary-text)]':'text-[var(--terra-muted)]')}>{status.online?'В сети':'Не в сети'}</span>}</div>
    <dl className="space-y-2 text-sm border-y border-[var(--terra-border)] py-3">
     <div className="flex justify-between gap-3"><dt className="text-[var(--terra-muted)]">Последняя синхронизация</dt><dd className="text-right">{lastVerified?stamp(lastVerified.finishedAt):'Не подтверждена'}</dd></div>
     <div className="flex justify-between gap-3"><dt className="text-[var(--terra-muted)]">Автоматический импорт</dt><dd className="text-right">По расписанию Windows</dd></div>
     {status?.paired&&<div className="flex justify-between gap-3"><dt className="text-[var(--terra-muted)]">Состояние задачи</dt><dd className="text-right">{states[status.task?.state??'']??'Неизвестно'}</dd></div>}
    </dl>
    {status?.job&&<p role="status" className="text-sm font-semibold">{stages[status.job.stage]??'Ожидание результата'}</p>}
    <div className="flex flex-col gap-2">
     {status&&!status.paired&&<button className={primary+' w-full'} type="button" onClick={()=>go('connect')}><Monitor size={16} className="inline mr-2" aria-hidden="true"/>Подключить компьютер</button>}
     {!confirmRun?<button type="button" className={(status?.paired?primary:button)+' w-full'} disabled={!canRun} onClick={()=>setConfirmRun(true)}><RefreshCw size={16} className="inline mr-2" aria-hidden="true"/>Синхронизировать сейчас</button>:<div className="border border-[var(--terra-border)] rounded-xl p-3 space-y-2 text-sm"><p>Синхронизация запишет новые операции в Budget. Для проверки без записи используйте предварительный просмотр.</p><button className={primary} disabled={!canRun} type="button" onClick={()=>void action('request')}>Подтвердить импорт</button> <button className={button} type="button" onClick={()=>setConfirmRun(false)}>Отмена</button></div>}
     {status?.job?.state==='queued'&&<button type="button" className={button} disabled={busy} onClick={()=>void action('cancel')}>Отменить ожидание</button>}
    </div>
    <nav aria-label="Действия синхронизации" className="divide-y divide-[var(--terra-border)]">
     <button className={navClass} type="button" onClick={()=>go('preview')}><FileSearch size={19} aria-hidden="true"/><span className="flex-1">Предварительный просмотр импорта</span><ChevronRight size={17} aria-hidden="true"/></button>
     <button className={navClass} type="button" onClick={()=>go('journal')}><History size={19} aria-hidden="true"/><span className="flex-1">История синхронизаций</span><ChevronRight size={17} aria-hidden="true"/></button>
     {status?.paired&&<button className={navClass} type="button" onClick={()=>go('connect')}><Monitor size={19} aria-hidden="true"/><span className="flex-1">Подключение компьютера</span><ChevronRight size={17} aria-hidden="true"/></button>}
    </nav>
   </>}
   {view==='connect'&&<div className="space-y-3 text-sm">
    <p>Один раз установите исполнитель на компьютере, где уже настроен импорт Альфа-Банка. Расписание не изменится.</p>
    <a href="/Budget-AlfaSync-Setup.cmd" download="Budget-AlfaSync-Setup.cmd" className={button+' flex items-center justify-center'}>Скачать установщик Windows</a>
    <p className="text-[var(--terra-muted)]">Запустите скачанный файл и вставьте ключ из Budget в окно установщика. Не отправляйте ключ в чат.</p>
    {confirmPair?<div className="space-y-2">{status?.paired&&<p>Новый ключ отключит предыдущего исполнителя.</p>}<button className={primary} type="button" disabled={busy} onClick={()=>void action('pair')}>Создать ключ</button> <button className={button} type="button" onClick={()=>setConfirmPair(false)}>Отмена</button></div>:<button className={primary+' w-full'} type="button" disabled={!status||busy||!!status.job||status.online&&status.task?.state==='running'} onClick={()=>status?.paired?setConfirmPair(true):void action('pair')}>{status?.paired?'Заменить ключ':'Создать ключ подключения'}</button>}
    {key&&<div className="space-y-2"><label htmlFor="alfa-pair-key">Ключ подключения (показывается один раз)</label><input id="alfa-pair-key" className="block w-full min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-[var(--terra-surface)] p-2" readOnly value={key} onFocus={e=>e.target.select()}/><button type="button" className={button} onClick={()=>setKey('')}>Скрыть ключ</button></div>}
    {status?.paired&&<><p>Последняя связь: {stamp(status.heartbeatAt)}</p><button type="button" className={button+' text-[var(--terra-danger-text)]'} disabled={busy||!!status.job||status.online&&status.task?.state==='running'} onClick={()=>void action('revoke')}>Отключить компьютер</button></>}
   </div>}
   {view==='preview'&&<div className="space-y-3">
    <p className="text-sm text-[var(--terra-muted)]">Выберите выписку XLSX или XLS, скачанную из банка. Сравним операции с текущими данными Budget. Никакие операции, правила или записи на разбор не сохраняются.</p>
    <div className="space-y-2 text-sm"><label className={button+' relative flex items-center justify-center cursor-pointer focus-within:ring-2 focus-within:ring-[var(--terra-focus)]'+(previewBusy?' opacity-50 cursor-not-allowed':'')}><span>{previewBusy?'Проверяем выписку…':previewName?'Выбрать другой файл':'Выбрать файл выписки'}</span><input aria-label="Файл выписки" data-testid="alfa-preview-file" type="file" accept=".xlsx,.xls" disabled={previewBusy} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void inspect(file);}}/></label>{previewName&&<p data-testid="alfa-preview-filename" className="break-all text-[var(--terra-muted)]">{previewName}</p>}</div>
    {previewBusy&&<p role="status">Проверяем выписку…</p>}
    {previewError&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{previewError}</p>}
    {preview&&counts&&<div data-testid="alfa-preview-result" className="space-y-3">
     <p role="status" className="font-semibold text-sm">Операций в выписке: {preview.length}. Запись не выполнялась.</p>
     <dl className="grid grid-cols-2 gap-2 text-sm">{([['Новые',counts.new],['Внутренние переводы',counts.transfer],['Уже сохранены',counts.duplicate],['Уже на разборе',counts.queued],['Нужна сверка',counts.review]] as const).map(([label,count])=><div key={label} className="border border-[var(--terra-border)] rounded-lg p-2"><dt className="text-[var(--terra-muted)]">{label}</dt><dd className="text-lg font-semibold tabular-nums">{count}</dd></div>)}</dl>
     {preview.slice(0,limit).map(({row,label})=><article key={row.id} className="border-b border-[var(--terra-border)] py-2 text-sm"><div className="flex items-start justify-between gap-2"><p className="min-w-0 break-words font-medium">{privacyMode?"Операция":row.note}</p><p className="shrink-0 tabular-nums">{privacyMode?"•••":(row.type==='expense'?'−':'+')+row.amount.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+" ₽"}</p></div><p className="text-xs text-[var(--terra-muted)]">{stamp(Date.parse(row.date))} · {label}</p></article>)}
     {limit<preview.length&&<button className={button+' w-full'} type="button" onClick={()=>setLimit(n=>n+50)}>Показать ещё</button>}
    </div>}
   </div>}
   {view==='journal'&&<div className="space-y-2">
    {!status?<p role="status">Получение статуса…</p>:!status.journal.length?<p className="text-sm text-[var(--terra-muted)]">Подтверждённых синхронизаций пока нет.</p>:status.journal.map(row=><article key={row.id} className="rounded-lg border border-[var(--terra-border)] p-3 text-sm space-y-1"><p className="font-semibold">{row.source==='manual'?'Ручной запуск':'По расписанию'} · {stamp(row.requestedAt)}</p><p className={row.outcome==='verified'?'text-[var(--terra-primary-text)]':'text-[var(--terra-danger-text)]'}>{codes[row.code]??'Результат не подтверждён'}</p></article>)}
   </div>}
   </div>
  </>}</motion.section>
 </div>,document.body);
}
