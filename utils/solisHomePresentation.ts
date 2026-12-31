import type {ShoppingItem,PantryItem} from '../types.ts';
import {cents} from './budgetFinancialMath.ts';
import {parseShoppingQuantity} from './shoppingAmount.ts';

/** Read-only estimate from persisted unit price and actual quantity. Missing
 * prices/invalid quantities are unknown, not zero or catalogue defaults. */
export function solisShoppingLineCents(item:ShoppingItem):number|null{
 const amount=parseShoppingQuantity(item.amount||'1',item.unit);
 if(amount===null||typeof item.estimatedPrice!=='number'||!Number.isFinite(item.estimatedPrice)||item.estimatedPrice<0)return null;
 const value=Math.round(Number(amount)*cents(item.estimatedPrice));
 return Number.isSafeInteger(value)&&value>=0?value:null;
}
export function solisShoppingEstimate(items:readonly ShoppingItem[]){
 let known=0,unknown=0,totalCents=0;
 for(const item of items){if(item.completed)continue;const line=solisShoppingLineCents(item);if(line===null||!Number.isSafeInteger(totalCents+line)){unknown++;continue;}totalCents+=line;known++;}
 return {known,unknown,totalCents};
}
const labels:Record<string,string>={dairy:'Молочные продукты',bakery:'Хлеб и выпечка',produce:'Овощи и фрукты',meat:'Мясо и рыба',grocery:'Бакалея',drinks:'Напитки',sweets:'Сладости и чай',frozen:'Заморозка',household:'Для дома',beauty:'Уход и гигиена',pets:'Для питомцев',pharmacy:'Аптека',other:'Другие покупки',electronics:'Электроника',clothing:'Одежда'};
export function solisPantryCategory(category:string){return labels[category]||category?.trim()||'Без категории';}
export function solisPantryExpiry(item:Pick<PantryItem,'amount'|'expiryDate'>,now:Date){
 if(item.amount.trim()!==''&&Number.isFinite(Number(item.amount.replace(',','.')))&&Number(item.amount.replace(',','.'))===0)return {tone:'danger',label:'Закончилось'} as const;
 const raw=item.expiryDate?.slice(0,10)||'';
 const d=new Date(raw+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(raw)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==raw)return {tone:'muted',label:'Срок не указан'} as const;
 const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
 const days=Math.round((d.getTime()-today)/86400000);
 if(days<0)return {tone:'danger',label:'Срок истёк'} as const;
 if(days===0)return {tone:'warning',label:'Годен до сегодня'} as const;
 if(days<=3)return {tone:'warning',label:'Срок: '+days+' дн.'} as const;
 return {tone:'muted',label:'До '+raw.split('-').reverse().join('.')} as const;
}
