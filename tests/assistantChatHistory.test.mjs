import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantHistoryKey,readAssistantHistory,persistAssistantHistory} from '../utils/assistantChatHistory.ts';
const scope={familyId:'fid',uid:'uid',householdPersonal:false,personalDisplayOnly:false,budgetMode:'family',privateView:false};
const key=assistantHistoryKey(scope);
const msg=i=>({id:'m'+i,role:i%2?'user':'model',text:'Сообщение '+i,timeStr:'12:00',createdAt:i});
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),map};};
test('existing storage key and full history survive reopening without the 50-message cap',()=>{
 const s=storage(),history=Array.from({length:73},(_,i)=>msg(i));
 assert.equal(key,'terra_ai_chat_history:["fid","uid","family"]');
 assert.equal(persistAssistantHistory(s,key,history),true);
 assert.deepEqual(readAssistantHistory(s,key).messages,history);
 assert.deepEqual(readAssistantHistory(s,key).messages,history);
});
test('account, household, personal filter and privacy history keys never merge',()=>{
 const s=storage();
 persistAssistantHistory(s,key,[msg(1)]);
 for(const delta of [{uid:'another'},{familyId:'other'},{privateView:true},{budgetMode:'personal'},{householdPersonal:true},{personalDisplayOnly:true}]){
  const k=assistantHistoryKey({...scope,...delta});
  assert.notEqual(k,key);assert.deepEqual(readAssistantHistory(s,k).messages,[]);
 }
 assert.equal(assistantHistoryKey({...scope,budgetMode:'personal',householdPersonal:true}),assistantHistoryKey({...scope,householdPersonal:true}));
});
test('quota failure preserves complete unsaved history for same-page reopen; prior durable data intact',()=>{
 const s=storage(),k=assistantHistoryKey({...scope,uid:'quota'});
 persistAssistantHistory(s,k,[msg(1)]);
 const blocked={getItem:s.getItem,setItem:()=>{throw new Error('quota');}};
 const newer=[msg(1),msg(2)];
 assert.equal(persistAssistantHistory(blocked,k,newer),false);
 assert.deepEqual(JSON.parse(s.getItem(k)),[msg(1)]);
 assert.deepEqual(readAssistantHistory(blocked,k),{messages:newer,warning:true});
 assert.equal(persistAssistantHistory(s,k,newer),true);
 assert.deepEqual(readAssistantHistory(s,k),{messages:newer,warning:false});
});
test('explicit clear affects only the selected chat scope; malformed storage does not write on read',()=>{
 const s=storage(),other=assistantHistoryKey({...scope,uid:'second'});
 persistAssistantHistory(s,key,[msg(1)]);persistAssistantHistory(s,other,[msg(2)]);
 persistAssistantHistory(s,key,[]);
 assert.deepEqual(readAssistantHistory(s,key).messages,[]);
 assert.deepEqual(readAssistantHistory(s,other).messages,[msg(2)]);
 s.setItem(key,'broken');assert.equal(readAssistantHistory(s,key).warning,true);
 assert.equal(s.getItem(key),'broken');
});
