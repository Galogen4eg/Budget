import {AnimatePresence} from 'framer-motion';
import React,{useState} from 'react';
import {FileUp,Monitor,FileSearch,ShieldCheck} from 'lucide-react';
import {AlfaSyncDialog} from './AlfaSyncDialog';
import type {AlfaPreviewRow} from '../utils/alfaPreview';

interface Props{
 uid?:string;familyId:string|null;offline:boolean;privacyMode:boolean;canImport:boolean;busy:boolean;pendingCount:number;reviewAvailable:boolean;
 onChoose:()=>void;onFile:(file:File)=>void;onReview:()=>void;onPreviewFile:(file:File)=>Promise<AlfaPreviewRow[]>;
}
/** A presentation entry to the existing parser/confirmation/review and
 * actual Windows-agent dialog. No simulated agent availability or results. */
export default function SolisImportWorkspace({uid,familyId,offline,privacyMode,canImport,busy,pendingCount,reviewAvailable,onChoose,onFile,onReview,onPreviewFile}:Props){
 const [syncOpen,setSyncOpen]=useState(false),[drag,setDrag]=useState(false),[selectionError,setSelectionError]=useState('');
 const usable=Boolean(uid&&familyId&&!offline);
 const drop=(event:React.DragEvent)=>{
  event.preventDefault();setDrag(false);setSelectionError('');
  if(!canImport||busy)return;
  const files=event.dataTransfer.files;
  if(files.length!==1){setSelectionError('Выберите один файл выписки.');return;}
  onFile(files[0]);
 };
 return <div data-solis-operations-view="import" className="solis-operations-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
  <div className="solis-operations-page">
   <header className="solis-operations-heading"><div><h1>Импорт Альфа-Банка</h1><p>Предварительный разбор, сверка и явное подтверждение импорта</p></div></header>
   <div className="solis-import-grid">
    <section className="solis-surface solis-category-pane" aria-label="Импорт выписки Альфа-Банка">
     <header className="solis-pane-heading"><div><h2>Импорт выписки</h2><p>XLSX, XLS, CSV, TXT</p></div><FileSearch size={22} aria-hidden="true"/></header>
     <p className="solis-ops-muted">Сначала проверьте операции. Записи не добавляются в бюджет до подтверждения. Повторный импорт сверяется с существующими операциями.</p>
     <div className="solis-import-drop" data-drag-active={drag} onDragOver={event=>{event.preventDefault();if(canImport&&!busy)setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={drop}>
      <FileUp size={32} aria-hidden="true"/><h3>Перетащите файл выписки</h3><span>или выберите его на устройстве</span>
      <button type="button" className="solis-action-primary" disabled={!canImport||busy} onClick={()=>{setSelectionError('');onChoose();}}>Выбрать файл</button>
     </div>
     {busy&&<p role="status">Читаем выписку…</p>}
     {selectionError&&<p role="alert">{selectionError}</p>}
     {!canImport&&!busy&&<p className="solis-ops-muted">Импорт сейчас недоступен. Дождитесь загрузки данных или завершите текущий разбор.</p>}
     {pendingCount>0&&<div className="solis-import-review"><div><h3>Операции на разбор: {pendingCount}</h3><p>Ожидают вашего решения, не добавлены автоматически.</p></div><button type="button" className="solis-action-quiet" disabled={!reviewAvailable} onClick={onReview}>Открыть разбор</button></div>}
     <div className="solis-import-note"><ShieldCheck size={18} aria-hidden="true"/><p>Две одинаковые действительные покупки не объединяются только по сумме. Подтверждение и правила проверки остаются прежними.</p></div>
    </section>
    <aside className="solis-surface solis-category-pane" aria-label="Синхронизация Альфа-Банка">
     <header className="solis-pane-heading"><div><h2>AlfaSync-Daily</h2><p>Подключение Windows и журнал обработки</p></div><Monitor size={22} aria-hidden="true"/></header>
     <p className="solis-ops-muted">{usable?'Откройте управление синхронизацией, чтобы получить фактический статус подключения, запросить обработку или посмотреть журнал.':'Управление синхронизацией доступно авторизованному владельцу подключения. В этом режиме статус ПК не подтверждён.'}</p>
     <button type="button" className="solis-action-quiet" disabled={!usable} onClick={()=>setSyncOpen(true)}>Открыть синхронизацию</button>
    </aside>
   </div>
  </div>
  {usable&&uid&&familyId&&<AnimatePresence key={uid+':'+familyId}>{syncOpen&&<AlfaSyncDialog uid={uid} familyId={familyId} privacyMode={privacyMode} onClose={()=>setSyncOpen(false)} onPreviewFile={onPreviewFile}/>}</AnimatePresence>}
 </div>;
}
