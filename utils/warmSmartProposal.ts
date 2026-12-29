import type {AIAssistantOutput,AssistantContext} from './aiAssistant.ts';
import {budgetTransactionDay} from './budgetFinancialMath.ts';
/** Conservative local draft input for the new Island. Ambiguous dates, counts,
 * multiple numbers, nonfinancial requests and invalid cents are never guessed. */
export function warmLocalProposal(text:string,context:AssistantContext,now=new Date()):AIAssistantOutput{
 const fallback:AIAssistantOutput={actionType:'general_chat',replyText:'Уточните один доход или расход с суммой, например «расход 12,34 на кофе». Для события, перевода или сложного ввода используйте соответствующий раздел. Данные не изменены.'};
 const normalized=text.trim().toLocaleLowerCase('ru-RU');
 const expense=/^(?:расход|потратил(?:а)?|оплатил(?:а)?|купил(?:а)?)(?=\s)/u.test(normalized),income=/^(?:доход|получил(?:а)?|зарплата|приход)(?=\s)/u.test(normalized);
 if(!expense&&!income||/(?:перевод|копилк|накоплен|долг|кредит|ипотек|вчера|завтра|позавчера|понедельник|вторник|среду|четверг|пятниц|суббот|воскресен|каждый|ежеднев|ежемесяч|еженедель|в неделю|в месяц)/u.test(normalized))return fallback;
 const numbers=normalized.match(/\d+(?:[.,]\d+)?/gu);if(numbers?.length!==1||!/^\d+(?:[.,]\d{1,2})?$/.test(numbers[0])||/[-−]\s*\d/u.test(normalized))return fallback;
 const explicit=/^(?:расход|доход|зарплата|приход)\s+\d+(?:[.,]\d{1,2})?(?:\s+(?:на|за|от|для)\s+.+)?$/u.test(normalized);
 const money=/\d+(?:[.,]\d{1,2})?\s*(?:₽|руб(?:ль|ля|лей|\.)?)(?=\s|$|[,;.!?])/u.test(normalized);
 if((!explicit&&!money)||/\d+(?:[.,]\d+)?\s+(?:кг|грамм|кг\.|л(?:итр[а-я]*)?|шт\.?|штук[а-я]*|яблок[а-я]*|подарк[а-я]*|январ[ья]|феврал[ья]|марта|апреля|мая|июн[ья]|июл[ья]|августа|сентябр[ья]|октябр[ья]|ноябр[ья]|декабр[ья])(?=\s|$|[.,])/u.test(normalized))return fallback;
 const amount=Number(numbers[0].replace(',','.')),cents=Math.round(amount*100);if(!Number.isSafeInteger(cents)||cents<=0)return fallback;
 const type=income?'income':'expense';const categories=context.categories.filter(c=>!c.parentId&&(!c.transactionType||c.transactionType===type)&&!/^transfer(?:_|$)/.test(c.id));
 const possible=expense&&/(?:кофе|кафе|еда|продукт)/u.test(normalized)?'food':income&&normalized.includes('зарплат')?'salary':income?'income':'other';
 const category=categories.find(c=>c.id===possible)||(income?categories.find(c=>c.id==='salary'):undefined);if(!category)return fallback;
 const note=text.trim().slice(0,500);const date=budgetTransactionDay(now.toISOString());if(!date)return fallback;
 return {actionType:'add_transaction',replyText:'Подготовлен черновик. Проверьте сумму и категорию перед сохранением.',transactionPayload:{type,amount:cents/100,categoryId:category.id,date,note}};
}
