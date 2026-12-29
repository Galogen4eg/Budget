/** Use whole kopeck ticks for tiny scales; preserve the normal compact scale otherwise. */
export function analyticsMoneyAxis(max:number):{domainMax:number;ticks?:number[]} {
 if(!Number.isFinite(max)||max<=0||max>1)return {domainMax:max,ticks:undefined};
 const kopecks=Math.max(1,Math.round(max*100));
 const step=Math.max(1,Math.ceil(kopecks/4));
 const intervals=Math.ceil(kopecks/step);
 return {domainMax:intervals*step/100,ticks:Array.from({length:intervals+1},(_,i)=>i*step/100)};
}
const precise=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const compact=new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1});
export function formatAnalyticsAxisAmount(value:number):string {
 return Math.abs(value)<1000?precise.format(value):compact.format(value);
}

export function analyticsMoneyAxisWidth(max:number,mobile:boolean){const axis=analyticsMoneyAxis(max);return Math.max(mobile?62:80,...(axis.ticks??[0,axis.domainMax]).map(t=>Math.ceil(formatAnalyticsAxisAmount(t).length*7.5+10)));}
