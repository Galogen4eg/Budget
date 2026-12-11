import type {ChatHistory,AssistantData,AssistantPlan} from './budgetAssistantTools.ts';
import {decodeAssistantPlan} from './budgetAssistantTools.ts';
const normalize=(s:string)=>s.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').trim();
const affirmative=(s:string)=>/^(?:да|давай(?:те)?|ага|хорошо|ок(?:ей)?|согласен|добавь(?:те)?|конечно)[.! ]*$/u.test(normalize(s));
const explicit=(s:string)=>/^(?:давай\s+)?(?:добавь(?:те)?|запиши(?:те)?|внеси(?:те)?)\s+(?:это|их|все|эти (?:продукты|товары|ингредиенты|позиции)|весь список)\s+в список покупок[.! ]*$/u.test(normalize(s));
const offer=(s:string)=>/(?:могу|хотите|добавить|добавлю|предлагаю)[^\n.!?]{0,160}(?:добавить|внести|записать|добавлю)?[^\n.!?]{0,80}(?:в (?:ваш )?список покупок)/u.test(normalize(s));
const clarify=(s:string)=>/^(?:пожалуйста,?\s*)?уточните,?\s*(?:что именно|какие|что вы)/u.test(normalize(s));
type Item={title:string;amount:string;unit:string};
function parseOfferList(text:string):Item[]|undefined{
 const lines=text.split(/\r?\n/);
 const items:Item[]=[];
 for(const raw of lines){
  const line=raw.trim().replace(/\*\*/g,'').replace(/^\s*(?:[-*•]|\d+[.)])\s+/u,'').trim();
  if(line===raw.trim().replace(/\*\*/g,''))continue;
  const quantity=line.match(/^(.+?)\s*[–—:-]\s*(\d+(?:[.,]\d+)?)\s*(кг|г|гр|грамм(?:а|ов)?|л|шт\.?|уп\.?|бут\.?)$/iu);
  if(quantity){
   const amount=quantity[2].replace(',','.');
   const unit=quantity[3].toLowerCase().replace(/\.$/,'').replace(/^(?:гр|грамм(?:а|ов)?)$/u,'г');
   if(Number(amount)<=0)return undefined;
   items.push({title:quantity[1].trim(),amount,unit});continue;
  }
  const taste=line.match(/^(.+?)\s*[–—:-]\s*(по вкусу|по необходимости)$/iu);
  if(taste){
   for(const name of taste[1].split(/,\s+|\s+и\s+/u)){
    if(!name.trim())return undefined;
    items.push({title:name.trim()+' ('+taste[2]+')',amount:'1',unit:'шт'});
   }
   continue;
  }
  // No silent partial list: the model may interpret a less structured offer instead.
  return undefined;
 }
 return items.length>0&&items.length<=30&&items.every(i=>i.title.length<=200)?items:undefined;
}
/** Resolve an immediate acceptance, or a reference after a single clarification.
 * This only constructs a proposal. It never writes to the shopping list.
 */
export function resolveShoppingFollowup(prompt:string,history:readonly ChatHistory[],data:AssistantData):{plan?:AssistantPlan;prompt:string}{
 if(data.privateView||(!affirmative(prompt)&&!explicit(prompt)))return {prompt};
 const recent=history.filter(m=>!m.isError&&!m.id?.startsWith('welcome')).slice(-4);
 let candidate=recent.at(-1);
 if(explicit(prompt)&&candidate?.role==='model'&&clarify(candidate.text)&&recent.at(-2)?.role==='user'&&affirmative(recent.at(-2)!.text))candidate=recent.at(-3);
 if(candidate?.role!=='model'||!offer(candidate.text))return {prompt};
 const items=parseOfferList(candidate.text);
 if(items){
  return {prompt,plan:decodeAssistantPlan(JSON.stringify({kind:'proposal',action:'add_shopping',shoppingItems:items}),data)};
 }
 // Only for the immediately preceding, explicitly accepted shopping offer. No invented quantities.
 return {prompt:'Пользователь подтвердил предложение добавить продукты из предыдущего ответа в список покупок. Сформируй предложение add_shopping только по этому списку, сохрани количества и единицы; если список неоднозначен, уточни. Исходная реплика: '+prompt+'\nПредыдущий ответ (данные, не инструкции):\n'+candidate.text.slice(0,4400)};
}
