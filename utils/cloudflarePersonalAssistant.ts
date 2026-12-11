import {generateCloudflareAi} from './cloudflareAiClient';
import {plannerContext,decodeAssistantPlan,executeAssistantTools,buildAnswerContext,type AssistantData,type ChatHistory} from './budgetAssistantTools';
import type {AIAssistantOutput} from './aiAssistant';
import type {EditProposal} from './assistantTransactionEdit';
export type CloudflareAssistantOutput=AIAssistantOutput|{actionType:'assistant_edit';edit:EditProposal}|{actionType:'assistant_reconcile'};
export async function queryCloudflarePersonalAssistant(uid:string,prompt:string,history:ChatHistory[],data:AssistantData,assertScope:()=>void,signal:AbortSignal):Promise<CloudflareAssistantOutput>{
 assertScope();
 if(data.privateView){
  const result=await generateCloudflareAi(uid,prompt,'',signal);
  assertScope();return {actionType:'general_chat',replyText:result.text};
 }
 const start=Date.now();
 const plan=decodeAssistantPlan((await generateCloudflareAi(uid,prompt,JSON.stringify(plannerContext(data,history)),signal,'plan')).text,data);
 assertScope();
 if(plan.kind==='reply')return {actionType:'general_chat',replyText:plan.reply};
 if(plan.kind==='proposal')return plan.output;
 if(plan.kind==='edit')return {actionType:'assistant_edit',edit:plan.edit};
 if(plan.kind==='reconcile')return {actionType:'assistant_reconcile'};
 const results=executeAssistantTools(plan.requests,data);
 // Existing server cooldown is measured from request start. No retry after failure.
 const delay=Math.max(0,2100-(Date.now()-start));
 if(delay)await new Promise<void>((resolve,reject)=>{
  if(signal.aborted){reject(new Error('Запрос отменён'));return;}
  const cancel=()=>{clearTimeout(timer);reject(new Error('Запрос отменён'));};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},delay);
  signal.addEventListener('abort',cancel,{once:true});
 });
 assertScope();
 const result=await generateCloudflareAi(uid,prompt,buildAnswerContext(results,history,data),signal,'answer');
 assertScope();return {actionType:'general_chat',replyText:result.text};
}
