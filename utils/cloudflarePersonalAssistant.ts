import {generateCloudflareAi} from './cloudflareAiClient';
import {plannerContext,executeAssistantTools,buildAnswerContext,directAssistantReply,verifiedAssistantFallback,type AssistantData,type ChatHistory} from './budgetAssistantTools';
import {recoverAssistantPlan,requestAssistantPhase,waitForAssistant,isIncompleteAssistantAnswer,receiptDetailsUnavailable,receiptUnavailableReply,type AssistantRequest} from './assistantRecovery';
import {resolveShoppingFollowup} from './assistantShoppingFollowup';
import type {AIAssistantOutput} from './aiAssistant';
import type {EditProposal} from './assistantTransactionEdit';
export type CloudflareAssistantOutput=AIAssistantOutput|{actionType:'assistant_edit';edit:EditProposal}|{actionType:'assistant_reconcile'};
export async function queryCloudflarePersonalAssistant(uid:string,prompt:string,history:ChatHistory[],data:AssistantData,assertScope:()=>void,signal:AbortSignal):Promise<CloudflareAssistantOutput>{
 assertScope();
 if(data.privateView){
  const result=await generateCloudflareAi(uid,prompt,'',signal);
  assertScope();return {actionType:'general_chat',replyText:result.text};
 }
 const direct=directAssistantReply(prompt,data,history);
 if(direct!==undefined)return {actionType:'general_chat',replyText:direct};
 if(receiptDetailsUnavailable(prompt,history))return {actionType:'general_chat',replyText:receiptUnavailableReply()};
 let lastRequestStarted=0;
 const wait=()=>waitForAssistant(Math.max(0,2100-(Date.now()-lastRequestStarted)),signal);
 const send:AssistantRequest=async(p,s,phase)=>{lastRequestStarted=Date.now();return (await generateCloudflareAi(uid,p,s,signal,phase)).text;};
 const followup=resolveShoppingFollowup(prompt,history,data);
 const plan=followup.plan??await recoverAssistantPlan(send,followup.prompt,JSON.stringify(plannerContext(data,history)),data,assertScope,wait);
 assertScope();
 if(plan.kind==='reply')return {actionType:'general_chat',replyText:plan.reply};
 if(plan.kind==='proposal')return plan.output;
 if(plan.kind==='edit')return {actionType:'assistant_edit',edit:plan.edit};
 if(plan.kind==='reconcile')return {actionType:'assistant_reconcile'};
 const results=executeAssistantTools(plan.requests,data);
 // Separate validated phases; never bypass the server lease or cooldown.
 await wait();assertScope();
 const context=buildAnswerContext(results,history,data);
 const fallback=(e:unknown)=>{
  assertScope();
  const code=e&&typeof e==='object'&&'code' in e?String(e.code):'';
  if(!['truncated','model-error','unavailable','upstream-rate-limit','quota','rate-limit','request-in-progress'].includes(code))throw e;
  return {actionType:'general_chat' as const,replyText:verifiedAssistantFallback(results,data)};
 };
 try{
  const text=await requestAssistantPhase(send,prompt,context,'answer',assertScope,wait);
  return {actionType:'general_chat',replyText:text};
 }catch(e){
  if(!isIncompleteAssistantAnswer(e))return fallback(e);
  await wait();assertScope();
  try{
   const text=await requestAssistantPhase(send,'Ответь кратко, только подтверждённые итоги и ограничения. Исходный вопрос:\n'+prompt,context,'answer',assertScope,wait);
   return {actionType:'general_chat',replyText:text};
  }catch(retryError){return fallback(retryError);}
 }
}
