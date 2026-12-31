import React from 'react';
import {ArrowLeft,Package} from 'lucide-react';
import type {ShoppingItem,PantryItem} from '../types';
import {formatBudgetMoney,money} from '../utils/budgetFinancialMath';
import {solisShoppingEstimate,solisShoppingLineCents} from '../utils/solisHomePresentation';
import PantryInventory from './PantryInventory';

export function SolisShoppingEstimate({items,privacy}:{items:readonly ShoppingItem[];privacy?:boolean}){
 if(privacy)return <p data-solis-shopping-estimate className="solis-shopping-estimate">Оценка оставшихся покупок скрыта</p>;
 const estimate=solisShoppingEstimate(items);
 return <div data-solis-shopping-estimate className="solis-shopping-estimate">
  <span>Оценка оставшихся покупок</span>
  <strong>{estimate.known?formatBudgetMoney(money(estimate.totalCents))+' ₽':estimate.unknown?'Нет цен':'0 ₽'}</strong>
  {estimate.unknown>0&&<small>Без оценки: {estimate.unknown} поз.</small>}
 </div>;
}
export function SolisShoppingPrice({item,privacy}:{item:ShoppingItem;privacy?:boolean}){
 if(privacy)return null;
 const line=solisShoppingLineCents(item);
 return line===null?null:<span data-solis-shopping-price className="solis-shopping-price">Оценка: {formatBudgetMoney(money(line))} ₽</span>;
}
export function SolisShoppingCompletedCopy({item,memberName,privacy}:{item:ShoppingItem;memberName?:string;privacy?:boolean}){
 return <span className="solis-shopping-completed-copy min-w-0">
  <span data-shopping-title className="text-sm font-medium break-words [overflow-wrap:anywhere]">{item.title}</span>
  <span className="solis-shopping-completed-meta"><span>{item.amount||'1'} {item.unit||'шт'}</span>{memberName&&<span>{memberName}</span>}<SolisShoppingPrice item={item} privacy={privacy}/></span>
 </span>;
}
export function SolisPantryWorkspace({familyId,items,ready,onReturn}:{familyId:string|null;items:PantryItem[];ready:boolean;onReturn:()=>void}){
 return <div data-solis-home-view="pantry" data-testid="pantry-scroll-container" className="solis-home-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain">
  <div className="solis-home-page">
   <header className="solis-home-heading"><div><h1>Домашние запасы</h1><p>Общая кладовая семьи и сроки годности</p></div><button type="button" className="solis-action-quiet" onClick={onReturn}><ArrowLeft size={16}/>К покупкам</button></header>
   <div id="shopping-pantry-options" aria-label="Запасы кладовой">
    {ready&&<p className="solis-pantry-hint"><Package size={16} aria-hidden="true"/><span>Переносите купленные товары из списка покупок. Срок и количество можно изменить здесь.</span></p>}
    <PantryInventory key={familyId||'none'} familyId={familyId} items={items} ready={ready} solis/>
   </div>
  </div>
 </div>;
}
