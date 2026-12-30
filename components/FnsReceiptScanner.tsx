import React,{useEffect,useRef,useState} from 'react';
import {parseReceiptQr,type ReceiptQr} from '../utils/receiptQr';
import {useData} from '../contexts/DataContext';
import {ScanLine} from 'lucide-react';
import {ReceiptPhotoItems} from './ReceiptPhotoItems';
import {ReceiptQrScanner} from './WalletScanner';
import {SURFACE_CARD,TOOLBAR_ACTION,TOOLBAR_ACTION_PRIMARY,TOOLBAR_ACTION_IDLE} from './filterUiTokens';

export interface FnsReceiptScannerProps {onClose?:()=>void}
export const FnsReceiptScanner:React.FC<FnsReceiptScannerProps>=()=>{
 const {settings}=useData();
 const [raw,setRaw]=useState(''),[result,setResult]=useState<ReceiptQr|null>(null),[error,setError]=useState('');
 const [scanning,setScanning]=useState(false);
 const scanButton=useRef<HTMLButtonElement>(null),resultHeading=useRef<HTMLHeadingElement>(null);
 const moveFocus=useRef<'scan'|'result'|null>(null);
 useEffect(()=>{
  if(moveFocus.current==='result')resultHeading.current?.focus();
  if(moveFocus.current==='scan')scanButton.current?.focus();
  moveFocus.current=null;
 },[scanning,result]);
 const showReceipt=(payload:string)=>{
  setResult(null);setError('');
  try{
   const parsed=parseReceiptQr(payload);
   moveFocus.current='result';
   setRaw('');setResult(parsed);setScanning(false);
  }catch(e){setError(e instanceof Error?e.message:'Некорректный QR-код');}
 };
 const parse=(event:React.FormEvent)=>{event.preventDefault();showReceipt(raw);};
 return <div data-warm-receipts="true" data-solis-operations-view="receipts" className="w-full min-w-0 space-y-3 text-[var(--terra-ink)]">
  <ReceiptPhotoItems privacyMode={settings.privacyMode}/>
  <section className={SURFACE_CARD+' space-y-3'}>
   <h3 className="text-base font-semibold font-headline text-[var(--terra-ink)]">Реквизиты чека</h3>
   <p className="text-sm text-[var(--terra-muted)]">Сканируйте QR-код камерой, выберите фото или вставьте строку. Чек обрабатывается в браузере и не создаёт операцию в бюджете.</p>
   {scanning?<ReceiptQrScanner onResult={showReceipt} onClose={()=>{moveFocus.current='scan';setScanning(false);}}/>:
    <button ref={scanButton} type="button" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY} onClick={()=>{setResult(null);setError('');setScanning(true);}}><ScanLine size={18} aria-hidden="true"/>Сканировать чек</button>}
   <form onSubmit={parse} className="space-y-2">
    <label htmlFor="receipt-qr-input" className="block text-sm font-medium">Строка QR-кода</label>
    <textarea id="receipt-qr-input" rows={2} value={raw} onChange={e=>{setRaw(e.target.value);setResult(null);setError('');}} placeholder="t=…&s=…&fn=…&i=…&fp=…&n=…" className="w-full min-w-0 rounded-xl p-3 text-base border border-[var(--terra-control-border)] bg-[var(--terra-surface)] text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] outline-none" />
    {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
    <button type="submit" disabled={!raw.trim()} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>Показать реквизиты</button>
   </form>
  </section>
  {result&&<section aria-label="Реквизиты из QR-кода" className={SURFACE_CARD+' space-y-3'}>
   <h3 ref={resultHeading} tabIndex={-1} className="text-base font-semibold">Данные из QR-кода</h3>
   <div className="text-2xl font-headline font-semibold tabular-nums break-words">{settings.privacyMode?'•••':(result.amountKopecks/100).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽'}</div>
   <p className="text-sm text-[var(--terra-muted)]">Подлинность не проверена. Товары распознаются отдельно по фото чека.</p>
   <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
    {Object.entries({'Дата':result.date,'ФН':result.fn,'ФД':result.fd,'ФП':result.fp,'Тип операции':({'1':'Приход','2':'Возврат прихода','3':'Расход','4':'Возврат расхода'} as Record<string,string>)[result.operation]}).map(([label,value])=><div key={label} className="min-w-0"><dt className="text-[var(--terra-muted)]">{label}</dt><dd className="break-all tabular-nums">{settings.privacyMode&&label!=='Дата'?'•••':value}</dd></div>)}
   </dl>
  </section>}
 </div>;
};
export default FnsReceiptScanner;
