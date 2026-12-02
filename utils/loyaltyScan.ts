import {generateLoyaltyCode} from './loyaltyCode.ts';

export type ScannedLoyaltyFormat='ean8'|'ean13'|'code128'|'qr';
export type LoyaltyScanResult={ok:true;format:ScannedLoyaltyFormat;payload:string}|{ok:false;error:string};

export function resolveLoyaltyScan(payload:string,formatName:string):LoyaltyScanResult{
 let format:ScannedLoyaltyFormat;
 switch(formatName){
  case 'EAN_8':format='ean8';break;
  case 'EAN_13':format='ean13';break;
  case 'CODE_128':format='code128';break;
  case 'QR_CODE':format='qr';break;
  default:return {ok:false,error:'Этот формат кода пока не поддерживается.'};
 }
 const encoded=generateLoyaltyCode(payload,format);
 if(!encoded.ok)return {ok:false,error:'error' in encoded?encoded.error:'Не удалось проверить код.'};
 if(encoded.payload!==payload)return {ok:false,error:'Распознанный код содержит лишние символы. Проверьте его вручную.'};
 return {ok:true,format,payload};
}
