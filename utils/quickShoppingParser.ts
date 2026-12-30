import {detectProductCategory} from './categorizer.ts';
import {parseShoppingQuantity} from './shoppingAmount.ts';
import type {ShoppingItem} from '../types';

export interface ParsedQuickShoppingItem {
  title:string;
  amount:string;
  unit:'шт'|'кг'|'уп'|'л'|'г';
  category:string;
  rawInput:string;
}

const ONES:Record<string,number>={один:1,одна:1,одно:1,одну:1,два:2,две:2,двух:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9};
const TENS:Record<string,number>={двадцать:20,тридцать:30,сорок:40,пятьдесят:50,шестьдесят:60,семьдесят:70,восемьдесят:80,девяносто:90};
const SIMPLE:Record<string,number>={ноль:0,...ONES,десять:10,одиннадцать:11,двенадцать:12,тринадцать:13,четырнадцать:14,пятнадцать:15,шестнадцать:16,семнадцать:17,восемнадцать:18,девятнадцать:19,...TENS,сто:100,двести:200,триста:300,четыреста:400,пятьсот:500,шестьсот:600,семьсот:700,восемьсот:800,девятьсот:900,тысяча:1000,пол:0.5,полтора:1.5,полторы:1.5,пару:2,пара:2};
const words=(dict:Record<string,number>)=>Object.keys(dict).sort((a,b)=>b.length-a.length).join('|');
// Unicode-aware word edges: JS \b is ASCII-oriented and fails on Cyrillic.
const WORD_QTY=`(?:(?:${words(TENS)})\\s+(?:${words(ONES)})|${words(SIMPLE)})`;
const NUM_QTY='\\d+(?:[.,]\\d+)?',QTY=`(?:${NUM_QTY}|${WORD_QTY})`;
const UNIT='(?:килограмм(?:а|ов)?|кило|кг|миллилитр(?:а|ов)?|мл|грамм(?:а|ов)?|гр|г|литр(?:а|ов|е)?|л|упаков(?:ка|ки|ок|ку)|пач(?:ка|ки|ек|ку)|пакет(?:а|ов|ик)?|бут(?:ылка|ылки|ылок|ылку)?|банк(?:а|и|ек|у)?|уп|штук(?:а|и|ек|у)?|шт)';
const UNIT_RE=new RegExp(`(?:^|\\s|,)(${QTY})?\\s*(${UNIT})(?=\\s|$|,)`,'iu');
const LEADING_RE=new RegExp(`^(${QTY})\\s+(.+)$`,'iu');
const TRAILING_RE=new RegExp(`^(.+?)\\s+(${QTY})$`,'iu');
const BARE_QUANTITY_RE=new RegExp(`^(?:${QTY}|${UNIT})$`,'iu');
const VAGUE_RE=/(?:^|\s)(?:примерно|около|несколько|немного|чуть|много|сколько-нибудь|на\s+глаз)(?=\s|$|[,.;])/iu;
const MASS_WORD=/^(?:молок[ао]|вод[аы]|кефир[а]?|сок[а]?|вино|пив[ао]|масл[ао]|мяс[ао]|мук[аи]|сахар[а]?|фарш[а]?)(?:\s|$)/iu;
function quantity(raw:string):number|null{
 const normalized=raw.toLowerCase().trim().replace(/\s+/gu,' ');
 if(/^\d+(?:[.,]\d+)?$/u.test(normalized))return Number(normalized.replace(',','.'));
 if(Object.hasOwn(SIMPLE,normalized))return SIMPLE[normalized];
 const [ten,one,rest]=normalized.split(' ');
 return rest===undefined&&Object.hasOwn(TENS,ten)&&Object.hasOwn(ONES,one)?TENS[ten]+ONES[one]:null;
}
function unitAmount(rawUnit:string,amount:number):{unit:ParsedQuickShoppingItem['unit'];amount:number}{
 const u=rawUnit.toLowerCase();
 if(u.startsWith('кг')||u.startsWith('кило'))return {unit:'кг',amount};
 if(u==='мл'||u.startsWith('миллилитр'))return {unit:'л',amount:amount/1000};
 if(u.startsWith('г'))return amount>=100&&amount%100===0?{unit:'кг',amount:amount/1000}:{unit:'г',amount};
 if(u.startsWith('л'))return {unit:'л',amount};
 if(/^(уп|пач|пакет|бут|банк)/u.test(u))return {unit:'уп',amount};
 return {unit:'шт',amount};
}
export const QUICK_SHOPPING_CLARIFY='Уточните количество и единицы. Например: молоко 2 л, яйца 10 шт.';

/** Deterministic Russian quantities only; do not silently guess vague quantities
 * or commit just the valid subset. Numeric precision and existing defaults
 * for plain unqualified product names remain unchanged. */
export const parseSingleQuickShoppingText=(rawInput:string):ParsedQuickShoppingItem|null=>{
 if(!rawInput?.trim())return null;
 let text=rawInput.trim().replace(/^(?:купи(?:ть)?|добавь(?:те)?|возьми(?:те)?|запиши(?:те)?|надо|нужно|пожалуйста)\s+/iu,'').trim();
 if(!text||BARE_QUANTITY_RE.test(text)||VAGUE_RE.test(text)||/(?:^|\s)\d+(?:[.,]\d+)?\s*[-–—/]\s*\d+(?:[.,]\d+)?(?=\s|$|[а-яё])/iu.test(text)||/(?:^|\s)[+-]\d+(?:[.,]\d+)?(?=\s|$|[а-яё])/iu.test(text))return null;
 let amount=1,unit:ParsedQuickShoppingItem['unit']='шт',explicitUnit=false,wordCount=false;
 // A half-kilo/litre is an explicit unit, and a dozen is an exact count.
 const half=text.match(/(?:^|\s)(пол-?кило(?:грамм(?:а|ов)?)?|пол-?литра)(?=\s|$)/iu);
 const dozen=text.match(new RegExp(`(?:^|\\s)(?:(${QTY})\\s+)?(десят(?:ок|ка|ков)|дюжин(?:а|у|ы))(?=\\s|$)`,'iu'));
 if(half){
  unit=half[1].toLowerCase().includes('литр')?'л':'кг';amount=.5;explicitUnit=true;text=text.replace(half[0],' ').trim();
 }else if(dozen){
  const n=dozen[1]?quantity(dozen[1]):1;
  if(n===null||!Number.isInteger(n)||n<=0)return null;
  amount=n*(dozen[2].toLowerCase().startsWith('десят')?10:12);explicitUnit=true;wordCount=true;text=text.replace(dozen[0],' ').trim();
 }else{
  const match=text.match(UNIT_RE);
  if(match){
   const q=match[1]?quantity(match[1]):1;if(q===null)return null;
   ({unit,amount}=unitAmount(match[2],q));explicitUnit=true;
   text=text.replace(match[0],' ').trim();
   // Multiple explicit quantities or an unconsumed cardinal adjacent to a
   // consumed quantity are ambiguous (e.g. "сто двадцать кг").
   if(UNIT_RE.test(text)||LEADING_RE.test(text)||TRAILING_RE.test(text))return null;
  }else{
   const leading=text.match(LEADING_RE),trailing=text.match(TRAILING_RE);
   if(leading&&trailing)return null;
   if(leading||trailing){
    const raw=leading?leading[1]:trailing![2];
    const q=quantity(raw);if(q===null)return null;
    amount=q;wordCount=!/^\d/u.test(raw);
    text=(leading?leading[2]:trailing![1]).trim();
    if(LEADING_RE.test(text)||TRAILING_RE.test(text))return null;
    // Word cardinal without a unit means pieces for countable goods.
    // "два молока" is ambiguous (litres? cartons?); ask for a unit.
    if(wordCount&&(MASS_WORD.test(text)||!Number.isInteger(amount)))return null;
    explicitUnit=wordCount;
   }
  }
 }
 if(!text||BARE_QUANTITY_RE.test(text)||LEADING_RE.test(text)||TRAILING_RE.test(text)||text.match(UNIT_RE)?.[1])return null;
 const cleanTitle=text.replace(/[^\w\sа-яёА-ЯЁ0-9%.-]/giu,' ').replace(/\s{2,}/gu,' ').trim();
 if(!cleanTitle||!/[\p{L}]/u.test(cleanTitle))return null;
 const title=cleanTitle.charAt(0).toUpperCase()+cleanTitle.slice(1);
 if(!explicitUnit&&unit==='шт'){
  const lower=title.toLowerCase();
  if(/молоко|сок|кефир|вода|квас|вино|пиво/u.test(lower))unit='л';
  else if(/картофель|картошка|яблок|банан|помидор|огурц|мука|сахар|мясо|куриц|фарш|говядин|свинин/u.test(lower))unit='кг';
 }
 // Use exactly the existing form validator, preventing zero, negative and
 // out-of-range quantities from being previewed as valid or partially saved.
 const normalized=parseShoppingQuantity(String(amount),unit);if(normalized===null)return null;
 return {title,amount:normalized,unit,category:detectProductCategory(title),rawInput};
};

export const parseQuickShoppingInput=(input:string):ParsedQuickShoppingItem[]=>{
 if(!input?.trim())return [];
 const segments=input.split(/(?<!\d),|,(?!\d)|[;\n]|\s+и\s+/iu).map(s=>s.trim()).filter(Boolean);
 const result:ParsedQuickShoppingItem[]=[];
 for(const text of segments){const item=parseSingleQuickShoppingText(text);if(!item)return [];result.push(item);}
 return result;
};
export const createShoppingItemsFromQuickText=(text:string,memberId='user'):ShoppingItem[]=>
 parseQuickShoppingInput(text).map((item,idx)=>({id:`${Date.now()}_${idx}_${Math.random().toString(36).substring(2,7)}`,title:item.title,amount:item.amount,unit:item.unit,category:item.category,completed:false,memberId,priority:'medium'}));
