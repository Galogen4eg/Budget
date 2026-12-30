import React,{useEffect,useId,useRef,useState} from 'react';
import {Html5Qrcode,Html5QrcodeSupportedFormats} from 'html5-qrcode';
import {Camera,Upload,X} from 'lucide-react';
import {parseReceiptQr} from '../utils/receiptQr';
import {resolveLoyaltyScan,type ScannedLoyaltyFormat} from '../utils/loyaltyScan';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_PRIMARY,TOOLBAR_ACTION_IDLE,ICON_ACTION} from './filterUiTokens';

type Props={onResult:(payload:string,format:ScannedLoyaltyFormat)=>void;onClose:()=>void};
const formats=[Html5QrcodeSupportedFormats.QR_CODE,Html5QrcodeSupportedFormats.CODE_128,Html5QrcodeSupportedFormats.EAN_13,Html5QrcodeSupportedFormats.EAN_8];

type ScannerProps=Props&{receipt?:boolean};

export function WalletScanner(props:Props){
 return <CodeScanner {...props}/>;
}

export function ReceiptQrScanner({onResult,onClose}:{onResult:(payload:string)=>void;onClose:()=>void}){
 return <CodeScanner receipt onResult={onResult} onClose={onClose}/>;
}

function CodeScanner({onResult,onClose,receipt=false}:ScannerProps){
 const id='code-reader-'+useId().replace(/:/g,'');
 const reader=useRef<Html5Qrcode|null>(null);
 const queue=useRef<Promise<void>>(Promise.resolve());
 const generation=useRef(0);
 const mounted=useRef(false);
 const locked=useRef(false);
 const file=useRef<HTMLInputElement>(null),cameraButton=useRef<HTMLButtonElement>(null),cameraFrame=useRef<HTMLDivElement>(null);
 const [phase,setPhase]=useState<'idle'|'loading'|'camera'|'photo'>('idle');
 useEffect(()=>{
  if(!receipt||phase!=='camera'||!cameraFrame.current)return;
  const frame=cameraFrame.current,scroll=frame.closest<HTMLElement>('[data-testid="services-scroll-container"]');
  if(!scroll)return;
  // The actual live camera may acquire its intrinsic dimensions after start.
  // Keep the entire stream in the visible content viewport above the dock,
  // but never move an already-visible scanner or invent a preview.
  const reveal=()=>{
   const r=frame.getBoundingClientRect(),s=scroll.getBoundingClientRect();
   const delta=r.bottom>s.bottom-8?r.bottom-s.bottom+8:r.top<s.top+8?r.top-s.top-8:0;
   if(Math.abs(delta)>1)scroll.scrollTop+=delta;
  };
  reveal();const observer=new ResizeObserver(reveal);observer.observe(frame);
  return()=>observer.disconnect();
 },[receipt,phase]);

 const [error,setError]=useState('');
 const [facing,setFacing]=useState<'environment'|'user'>('environment');
 const callbacks=useRef({onResult,onClose});
 callbacks.current={onResult,onClose};
 const dispose=async()=>{
  const active=reader.current;
  reader.current=null;
  if(!active)return;
  try{if(active.isScanning)await active.stop();}finally{try{active.clear();}catch{}}
 };
 const enqueue=(work:()=>Promise<void>)=>{
  queue.current=queue.current.catch(()=>{}).then(work).catch(()=>{});
 };
 useEffect(()=>{
  mounted.current=true;
  if(receipt)cameraButton.current?.focus();
  return()=>{mounted.current=false;generation.current++;enqueue(dispose);};
 },[]);
 const cancel=()=>{
  generation.current++;
  enqueue(dispose);
  callbacks.current.onClose();
 };
 const run=(kind:'camera'|'photo',selected?:File,side=facing)=>{
  const token=++generation.current;
  locked.current=false;
  setPhase('loading');setError('');
  const current=()=>mounted.current&&generation.current===token;
  const accept=(payload:string,name:string)=>{
   if(!current()||locked.current)return;
   let value:string,format:ScannedLoyaltyFormat;
   if(receipt){
    try{parseReceiptQr(payload);}catch{
     setError('Это не QR-код кассового чека. Попробуйте другой код.');
     return;
    }
    value=payload;format='qr';
   }else{
    const result=resolveLoyaltyScan(payload,name);
    if(!result.ok){setError('error' in result?result.error:'Код не поддерживается');return;}
    value=result.payload;format=result.format;
   }
   locked.current=true;
   generation.current++;
   const accepted=generation.current;
   enqueue(async()=>{
    try{await dispose();}catch{}
    if(mounted.current&&generation.current===accepted)callbacks.current.onResult(value,format);
   });
  };
  enqueue(async()=>{
   try{
    await dispose();
    if(!current())return;
    const scanner=new Html5Qrcode(id,{formatsToSupport:receipt?[Html5QrcodeSupportedFormats.QR_CODE]:formats,verbose:false});
    reader.current=scanner;
    if(kind==='photo'&&selected){
     setPhase('photo');
     const result=await scanner.scanFileV2(selected,false);
     accept(result.decodedText,result.result.format?.formatName??'');
     if(current()){await dispose();setPhase('idle');}
    }else{
     await scanner.start({facingMode:side},{fps:8},(payload,result)=>accept(payload,result.result.format?.formatName??''),()=>{});
     if(current())setPhase('camera');else await dispose();
    }
   }catch{
    try{await dispose();}catch{}
    if(current()){
     setPhase('idle');
     setError(kind==='photo'?(receipt?'Не удалось распознать QR-код на фотографии. Выберите другое изображение или вставьте строку QR-кода.':'Не удалось распознать код на фотографии. Выберите другое изображение или введите номер вручную.'):'Камера недоступна. Проверьте разрешение или выберите фотографию.');
    }
   }
  });
 };
 return <section aria-label={receipt?'Сканирование чека':'Сканирование карты'} className="min-w-0 space-y-3 rounded-xl border border-[var(--terra-border)] p-3">
  <div className="flex items-center justify-between gap-2">
   <h3 className="font-semibold">{receipt?'Сканирование чека':'Сканирование карты'}</h3>
   <button type="button" className={ICON_ACTION} aria-label="Закрыть сканер" onClick={cancel}><X size={20}/></button>
  </div>
  <div ref={cameraFrame} className="warm-scanner-frame relative"><div id={id} className="w-full min-w-0 overflow-hidden rounded-lg [&_video]:max-h-[36dvh] [&_video]:object-contain"/>{phase==='camera'&&<span className="warm-scanner-line" aria-hidden="true"/>}</div>
  <p role="status" className="text-sm text-[var(--terra-muted)]">{phase==='loading'?'Подключение…':phase==='camera'?'Наведите камеру на код':phase==='photo'?'Распознаём фотографию…':'Выберите способ распознавания'}</p>
  {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
  <div className="flex flex-wrap gap-2">
   <button ref={cameraButton} type="button" disabled={phase==='loading'||phase==='photo'} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY} onClick={()=>{const side=phase==='camera'?(facing==='environment'?'user':'environment'):facing;setFacing(side);run('camera',undefined,side);}}><Camera size={18}/>{phase==='camera'?'Сменить камеру':'Открыть камеру'}</button>
   <button type="button" disabled={phase==='loading'||phase==='photo'} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE} onClick={()=>file.current?.click()}><Upload size={18}/>Из фотографии</button>
   <input ref={file} type="file" accept="image/*" hidden onChange={event=>{const selected=event.target.files?.[0];event.target.value='';if(selected)run('photo',selected);}}/>
  </div>
 </section>;
}
