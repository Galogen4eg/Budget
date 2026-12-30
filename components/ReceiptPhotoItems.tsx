import React,{useEffect,useRef,useState} from 'react';
import {Camera,Upload} from 'lucide-react';
import type {ReceiptItems} from '../utils/receiptItems';
import {SURFACE_CARD,TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

const rubles=(kop:number)=>(kop/100).toLocaleString('ru-RU',{style:'currency',currency:'RUB'});
export function ReceiptPhotoItems({privacyMode=false}:{privacyMode?:boolean}){
 const gallery=useRef<HTMLInputElement>(null),camera=useRef<HTMLInputElement>(null);
 const active=useRef<AbortController|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<ReceiptItems|null>(null);
 useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);
 const read=async(file:File)=>{
  if(active.current)return;
  if(!/^image\//.test(file.type)||file.size>20*1024*1024){setResult(null);setError('Выберите изображение чека не больше 20 МБ.');return;}
  const job=new AbortController();active.current=job;setError('');setBusy(true);setResult(null);
  const timer=window.setTimeout(()=>{job.abort();if(active.current===job){active.current=null;setBusy(false);setError('Не успели прочитать фото. Попробуйте снять чек ближе и без размытия.');}},60000);
  try{
   const {recognizeReceiptPhoto}=await import('../utils/receiptPhotoOcr');
   const data=await recognizeReceiptPhoto(file,job.signal);
   if(active.current!==job)return;
   if(!data.items.length){setError('Не нашли товарные строки. Снимите чек целиком при хорошем освещении.');return;}
   setResult(data);
  }catch{
   if(active.current===job)setError('Не удалось прочитать фото. Попробуйте другое изображение чека.');
  }finally{
   window.clearTimeout(timer);
   if(active.current===job){active.current=null;setBusy(false);}
  }
 };
 const select=(event:React.ChangeEvent<HTMLInputElement>)=>{
  const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void read(file);
 };
 return <section aria-label="Товары с фото чека" className={SURFACE_CARD+' space-y-3'}>
  <h3 className="text-base font-semibold font-headline">Товары с чека</h3>
  <p className="text-sm text-[var(--terra-muted)]">Сфотографируйте весь чек, чтобы были видны названия товаров и цены. Фото остаётся в браузере.</p>
  <div className="flex flex-wrap gap-2">
   <button type="button" disabled={busy} onClick={()=>camera.current?.click()} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}><Camera size={18} aria-hidden="true"/>Сфотографировать чек</button>
   <button type="button" disabled={busy} onClick={()=>gallery.current?.click()} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}><Upload size={18} aria-hidden="true"/>Выбрать фото чека</button>
  </div>
  <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={select}/>
  <input ref={gallery} aria-label="Фотография чека" type="file" accept="image/*" hidden onChange={select}/>
  {busy&&<div className="solis-ocr-progress"><p role="status" className="text-sm text-[var(--terra-muted)]">Распознаём товары на фото…</p><span className="solis-real-scan-beam" aria-hidden="true"/></div>}
  {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
  {result&&<section aria-label="Распознанные товары" className="space-y-2">
   <p role="status" className="text-sm font-medium">Найдено строк: {result.items.length}. Сверьте их с чеком.</p>
   {!privacyMode&&<ul className="divide-y divide-[var(--terra-border)]">
    {result.items.map((item,index)=><li key={index} className="flex items-baseline justify-between gap-3 py-2 text-sm">
     <span className="min-w-0 break-words">{item.name}</span>
     <span className="shrink-0 tabular-nums">{rubles(item.amountKopecks)}</span>
    </li>)}
   </ul>}
   {privacyMode&&<p className="text-sm text-[var(--terra-muted)]">Названия и суммы скрыты режимом приватности.</p>}
   {result.matchesTotal===false&&<p className="text-sm text-[var(--terra-danger-text)]">Сумма строк не совпала с итогом на фото. Часть строк могла не распознаться.</p>}
   {result.matchesTotal===null&&<p className="text-sm text-[var(--terra-muted)]">Не удалось сверить строки с итогом на фото.</p>}
  </section>}
 </section>;
}
