import {AssistantPlanError,decodeAssistantPlan,type AssistantData,type ChatHistory,type AssistantPlan} from './budgetAssistantTools.ts';
type Phase='plan'|'answer';
export type AssistantRequest=(prompt:string,summary:string,phase:Phase)=>Promise<string>;
const codeOf=(error:unknown)=>error&&typeof error==='object'&&'code' in error?String(error.code):'';
export function waitForAssistant(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(new Error('Запрос отменён'));return;}
  const cancel=()=>{clearTimeout(timer);reject(new Error('Запрос отменён'));};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
  signal.addEventListener('abort',cancel,{once:true});
 });
}
// Each phase has at most one cooldown retry; active leases, quota and uncertain transport errors are not retried.
export async function requestAssistantPhase(send:AssistantRequest,prompt:string,summary:string,phase:Phase,assertScope:()=>void,wait:()=>Promise<void>){
 assertScope();
 try{const text=await send(prompt,summary,phase);assertScope();return text;}
 catch(e){if(codeOf(e)!=='rate-limit')throw e;await wait();assertScope();const text=await send(prompt,summary,phase);assertScope();return text;}
}
export async function recoverAssistantPlan(send:AssistantRequest,prompt:string,summary:string,data:AssistantData,assertScope:()=>void,wait:()=>Promise<void>):Promise<AssistantPlan>{
 try{return decodeAssistantPlan(await requestAssistantPhase(send,prompt,summary,'plan',assertScope,wait),data);}
 catch(e){
  if(!(e instanceof AssistantPlanError)&&!['model-error','truncated'].includes(codeOf(e)))throw e;
  // Do not feed malformed output or possible hidden reasoning back into the model.
  await wait();assertScope();
  const correction='Верни один корректный JSON-объект по заданному контракту. Без пояснений, Markdown или неизвестных инструментов. Исходный вопрос:\n';
  return decodeAssistantPlan(await requestAssistantPhase(send,correction+prompt,summary,'plan',assertScope,wait),data);
 }
}
export function isIncompleteAssistantAnswer(error:unknown){return ['model-error','truncated'].includes(codeOf(error));}
export function receiptDetailsUnavailable(prompt:string,history:readonly ChatHistory[]){
 const q=prompt.toLocaleLowerCase('ru-RU').replace(/ё/g,'е');
 if(/(?:добав|запиш|состав|созда|запланир|надо купить|нужно купить)/u.test(q))return false;
 const detail=/(?:список|перечень|позици[яий]|какие|что именно|расшифр).{0,35}(?:товар|продукт|покупок)|(?:товар|продукт).{0,30}(?:купил|куплен)|что (?:я |мы )?купил/u.test(q);
 if(/(?:список покупок|что нужно купить|что купить)/u.test(q)&&!/(?:чек|купил|вчера|сегодня купил|потратил)/u.test(q))return false;
 const receipt=/кассов[а-я]* чек|позици[а-я]* чек|состав чек|расшифр[а-я]* чек/u.test(q);
 const last=history.filter(m=>!m.isError&&!m.id?.startsWith('welcome')).slice(-4).map(m=>m.text).join(' ').toLocaleLowerCase('ru-RU');
 return receipt||detail&&/(?:чек|магазин|магнит|пятероч|пятёроч|покупк|расход|потрат|купил)/u.test(q+' '+last);
}
export function receiptUnavailableReply(){return 'В Budget доступны суммы, даты, категории и названия продавцов из банковских операций. Позиций кассового чека нет, поэтому перечислить фактически купленные товары не могу. Список покупок — это отдельный план, а не содержимое чека.';}
