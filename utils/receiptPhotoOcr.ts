import {createWorker,OEM,PSM} from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import {parseReceiptItems} from './receiptItems';

async function picture(file:File){
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  image.src=url;
  await image.decode();
  const {naturalWidth:w,naturalHeight:h}=image;
  if(!w||!h||w*h>48_000_000)throw Error('Выберите фото чека меньшего размера.');
  const scale=Math.min(1,3200/Math.max(w,h));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Браузер не смог открыть фото.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas;
 }finally{URL.revokeObjectURL(url);}
}

export async function recognizeReceiptPhoto(file:File,signal:AbortSignal){
 const data=await picture(file);
 signal.throwIfAborted();
 let rejectInit:(error:unknown)=>void=()=>{};
 const failed=new Promise<never>((_,reject)=>{rejectInit=reject;});
 const initializing=createWorker('rus+eng',OEM.LSTM_ONLY,{workerPath,corePath,langPath:new URL('/receipt-ocr-v1',location.origin).href,cacheMethod:'none',workerBlobURL:false,errorHandler:rejectInit});
 const abortInit=()=>rejectInit(signal.reason);
 signal.addEventListener('abort',abortInit,{once:true});
 let worker:Awaited<ReturnType<typeof createWorker>>;
 try{worker=await Promise.race([initializing,failed]);}
 catch(error){void initializing.then(late=>late.terminate(),()=>{});throw error;}
 finally{signal.removeEventListener('abort',abortInit);}
 try{
  signal.throwIfAborted();
  const cancelled=()=>{void worker.terminate();};
  signal.addEventListener('abort',cancelled,{once:true});
  try{
   const abortable=<T,>(job:Promise<T>)=>new Promise<T>((resolve,reject)=>{
    const abort=()=>reject(signal.reason);
    if(signal.aborted){void job.catch(()=>{});abort();return;}
    signal.addEventListener('abort',abort,{once:true});
    job.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
   });
   await abortable(worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK,preserve_interword_spaces:'1'}));
   const {data:result}=await abortable(worker.recognize(data));
   signal.throwIfAborted();
   return parseReceiptItems(result.text);
  }finally{signal.removeEventListener('abort',cancelled);}
 }finally{await worker.terminate();}
}
