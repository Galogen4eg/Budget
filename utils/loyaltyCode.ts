import { code128,ean13,qrcode,drawingSVG } from '@bwip-js/generic';

export type LoyaltyCodeResult={ok:true;svg:string;payload:string;format:'code128'|'ean13'|'qr'}|{ok:false;error:string};
export function normalizeLoyaltyCode(value:string,format:string='code128'):string{
 // Whitespace in QR and Code 128 can be part of the actual payload.
 return format==='ean13'?value.replace(/\s+/g,''):value;
}
export function generateLoyaltyCode(value:string,format:string='code128'):LoyaltyCodeResult{
 const payload=normalizeLoyaltyCode(value,format);
 if(!payload.trim())return {ok:false,error:'Введите номер или содержимое кода'};
 if(format!=='code128'&&format!=='ean13'&&format!=='qr')return {ok:false,error:'Этот формат пока не поддерживается. Выберите Code 128, EAN-13 или QR.'};
 if(format==='ean13'){
  if(!/^\d{13}$/.test(payload))return {ok:false,error:'EAN-13 должен содержать 13 цифр'};
  const sum=[...payload.slice(0,12)].reduce((acc,d,i)=>acc+Number(d)*(i%2===0?1:3),0);
  if((10-sum%10)%10!==Number(payload[12]))return {ok:false,error:'Неверная контрольная цифра EAN-13'};
 }
 if(format==='code128'&&(!/^[\x20-\x7e]+$/.test(payload)||payload.length>128))return {ok:false,error:'Code 128: до 128 печатных ASCII-символов'};
 if(format==='qr'&&new TextEncoder().encode(payload).length>1024)return {ok:false,error:'QR: содержимое превышает 1024 байта'};
 try{
  const opts={bcid:format==='qr'?'qrcode':format,text:payload,scale:3,paddingwidth:format==='qr'?4:12,paddingheight:format==='qr'?4:3,backgroundcolor:'FFFFFF',barcolor:'000000',...(format==='qr'?{}:{height:18})};
  const svg=(format==='qr'?qrcode:format==='ean13'?ean13:code128)(opts,drawingSVG());
  if(typeof svg!=='string'||!svg.startsWith('<svg'))throw new Error('Invalid encoder output');
  return {ok:true,svg,payload,format};
 }catch{return {ok:false,error:'Не удалось сформировать код. Проверьте формат и содержимое.'};}
}
