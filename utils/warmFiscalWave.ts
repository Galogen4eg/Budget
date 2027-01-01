import {clampPaymentDay} from './paymentDueCalendar.ts';
import {cents,money,sumMoney} from './budgetFinancialMath.ts';

export interface WarmWavePoint {label:string;fullLabel?:string;dateObj:Date;amount:number;futureAmount?:number;isFuture?:boolean;isCurrent?:boolean}
export interface WarmWaveDue {id:string;name:string;day:number;amount:number}
export type WarmWaveState='zero'|'normal'|'over'|'future'|'future-recorded'|'correction';
export const WARM_WAVE_HEIGHT=140;
export const WARM_WAVE_NEGATIVE_HEIGHT=26;
export const WARM_WAVE_HEADROOM=10;
const finiteMoney=(v:number)=>Number.isFinite(v)?money(cents(v)):0;

/** Geometry only. Neither scaling nor visual minimum height changes real amounts. */
export function warmWaveLayout(points:readonly WarmWavePoint[],guide:number,plotHeight=WARM_WAVE_HEIGHT){
 const amounts=points.map(point=>finiteMoney(point.amount));
 const limit=Math.max(0,finiteMoney(guide));
 const positiveCeiling=Math.max(0,limit,...amounts);
 const negativeCeiling=Math.abs(Math.min(0,...amounts));
 const negativeHeight=negativeCeiling?WARM_WAVE_NEGATIVE_HEIGHT:0;
 const baselineY=Math.max(54,plotHeight)-negativeHeight;
 const positiveHeight=baselineY-WARM_WAVE_HEADROOM;
 const guideBottom=limit>0&&positiveCeiling>0?negativeHeight+positiveHeight*limit/positiveCeiling:null;
 const bars=points.map((point,index)=>{
  const amount=amounts[index],future=point.isFuture===true;
  const state:WarmWaveState=future?(amount!==0?'future-recorded':'future'):amount<0?'correction':amount===0?'zero':limit>0&&cents(amount)>cents(limit)?'over':'normal';
  const height=amount<0?Math.max(6,negativeHeight*Math.abs(amount)/negativeCeiling):positiveCeiling>0?Math.max(6,positiveHeight*amount/positiveCeiling):6;
  return {amount,state,height,negative:amount<0};
 });
 return {positiveHeight,baselineY,negativeHeight,guideBottom,bars};
}

export function warmMagnetInfluence(dx:number){
 const t=Math.max(0,1-Math.abs(dx)/84),influence=.5*(1+Math.cos(Math.PI*(1-t)));
 return {lift:-10*influence,scaleY:1+.18*influence,scaleX:1+.12*influence};
}
/** Cap decoration before it crosses the plot. Base bar geometry and guide are
 * unchanged; shortest bars retain the complete 84px cosine magnet. */
export function boundWarmMagnet(effect:ReturnType<typeof warmMagnetInfluence>,geometry:{height:number;topRoom:number;negative:boolean;negativeRoom:number;maxScaleX:number}){
 const excursion=-effect.lift+geometry.height*(effect.scaleY-1);
 const fraction=geometry.negative?1:excursion>0?Math.max(0,Math.min(1,geometry.topRoom/excursion)):1;
 const lift=effect.lift*fraction;
 const idealScale=1+(effect.scaleY-1)*fraction;
 const scaleY=geometry.negative&&geometry.height>0?Math.min(idealScale,Math.max(1,(geometry.negativeRoom-lift)/geometry.height)):idealScale;
 return {lift,scaleY,scaleX:Math.max(1,Math.min(effect.scaleX,geometry.maxScaleX))};
}
export function nearestWarmDay(x:number,centers:readonly number[]){
 if(!centers.length)return -1;
 let index=0,dist=Infinity;
 for(let i=0;i<centers.length;i++){const d=Math.abs(centers[i]-x);if(d<dist){dist=d;index=i;}}
 return index;
}
export function warmWaveTooltipX(center:number,containerWidth:number,tooltipWidth:number){
 const half=Math.min(containerWidth/2,tooltipWidth/2+2);
 return Math.max(half,Math.min(containerWidth-half,center));
}

/** Existing monthly payment projection only; future unpaid positive remaining.
 * Do not infer other months, perform payments, or add obligations to expenses. */
export function warmFutureDues(detailed:readonly {expense:{id:string;name:string;day:number};amountNeeded:number;isPaid:boolean}[],calendarDays:number,elapsedDay:number,applicable:boolean):WarmWaveDue[]{
 if(!applicable||calendarDays<28||calendarDays>31)return [];
 return detailed.flatMap(item=>{
  const day=item.expense.day,amount=finiteMoney(item.amountNeeded);
  if(item.isPaid||amount<=0||!Number.isInteger(day)||day<1||day>31)return [];
  const actualDay=clampPaymentDay(day,calendarDays);
  return actualDay!==null&&actualDay>elapsedDay?[{id:item.expense.id,name:item.expense.name,day:actualDay,amount}]:[];
 });
}
export function warmDueSummary(dues:readonly WarmWaveDue[]){return {count:dues.length,amount:sumMoney(dues.map(d=>d.amount))};}
