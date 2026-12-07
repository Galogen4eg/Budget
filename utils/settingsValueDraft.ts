export function parseSettingAmount(raw:string,min=-Infinity,max=Infinity):number|null{
 const clean=raw.trim().replace(/[\s\u00a0\u202f]/g,'').replace(',','.');
 if(!/^-?\d+(?:\.\d{1,2})?$/.test(clean))return null;
 const n=Number(clean), cents=Math.round(n*100);
 if(!Number.isFinite(n)||!Number.isSafeInteger(cents)||Math.abs(n*100-cents)>0.000001||n<min||n>max)return null;
 return cents/100;
}
