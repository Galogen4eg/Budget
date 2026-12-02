import React,{useMemo} from 'react';
import {generateLoyaltyCode} from '../utils/loyaltyCode';

export const LoyaltyCodeImage:React.FC<{code:string;format?:string;height?:number}>=({code,format='code128',height=100})=>{
 const result=useMemo(()=>generateLoyaltyCode(code,format),[code,format]);
 if(!result.ok)return <p role="status" data-loyalty-code-error className="text-sm text-stone-700 text-center break-words">{'error' in result?result.error:'Код недоступен'}</p>;
 return <img data-loyalty-code={result.format} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result.svg)}
  alt={result.format==='qr'?'QR-код карты':result.format==='ean13'?'Штрихкод EAN-13':result.format==='ean8'?'Штрихкод EAN-8':'Штрихкод Code 128'}
  className={result.format==='qr'?'block w-full max-w-[240px] h-auto object-contain bg-white':'block w-full object-contain bg-white'}
  style={result.format==='qr'?undefined:{height,maxWidth:'100%'}}/>;
};
export default LoyaltyCodeImage;
