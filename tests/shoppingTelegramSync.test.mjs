import test from 'node:test';
import assert from 'node:assert/strict';
import {shoppingTelegramBody,shoppingTelegramHtml,validShoppingMessage,shoppingSyncDecision} from '../utils/shoppingTelegramFormat.js';
import {sendTelegramMessage} from '../utils/telegram.ts';
const items=[{id:'1',title:'Молоко & <сыр>',amount:'2',unit:'л'},{id:'2',title:'Хлеб',amount:'1',unit:'шт',completed:true}];
test('shopping message shows quantities, completed lines, counts and escapes HTML',()=>{
 const body=shoppingTelegramBody(items);
 assert.match(body,/Осталось купить: 1 из 2/);
 assert.match(body,/☐ Молоко &amp; &lt;сыр&gt; · 2 л/);
 assert.match(body,/✓ <s>Хлеб · 1 шт<\/s>/);
 assert.match(shoppingTelegramHtml(body,new Date('2026-12-12T15:45:00Z')),/Открыть Budget/);
 assert.equal(shoppingTelegramBody([...items].reverse()),body);
 assert.notEqual(shoppingTelegramBody([{...items[0],amount:'3'},items[1]]),body);
 assert.notEqual(shoppingTelegramBody([{...items[0],completed:true},items[1]]),body);
 assert.notEqual(shoppingTelegramBody([items[0]]),body);
});
test('empty and completed lists, custom template and Telegram size bound',()=>{
 assert.match(shoppingTelegramBody([]),/Нет товаров/);
 assert.match(shoppingTelegramBody(items.map(x=>({...x,completed:true}))),/Все куплено!/);
 assert.match(shoppingTelegramBody([{...items[0],title:'Цена $& {date}'}],'*Мой список* {total}\n{items}'),/<b>Мой список<\/b> 1\n☐ Цена \$&amp; \{date\}/);
 const large=Array.from({length:500},(_,i)=>({id:String(i),title:'<&>'.repeat(100),amount:'1',unit:'шт'}));
 const text=shoppingTelegramHtml(shoppingTelegramBody(large));
 assert.ok(text.length<4096);assert.match(text,/Ещё позиций:/);
});
test('only confirmed scoped message enables auto-sync; lease prevents concurrent sends',()=>{
 const state={lastShoppingMessageId:77,lastShoppingDate:'yesterday',binding:'family-account-bot-chat'};
 assert.equal(validShoppingMessage(state,state.binding),true);
 assert.equal(shoppingSyncDecision(state,state.binding,false,100),'proceed');
 assert.equal(shoppingSyncDecision(state,'other-chat',false,100),'inactive');
 assert.equal(shoppingSyncDecision({lastShoppingMessageId:77},state.binding,false,100),'inactive');
 assert.equal(shoppingSyncDecision(undefined,state.binding,true,100),'proceed');
 assert.equal(shoppingSyncDecision({...state,lease:{owner:'a',until:101}},state.binding,true,100),'busy');
 assert.equal(shoppingSyncDecision({...state,lease:{owner:'a',until:99}},state.binding,false,100),'proceed');
});
test('Telegram actual sender edits existing message, never creates on transient errors; explicit manual missing-only recovery',async()=>{
 const original=globalThis.fetch;
 const requests=[];
 let answers=[];
 globalThis.fetch=async(url,options)=>{
  requests.push({method:new URL(url).pathname.split('/').at(-1),payload:JSON.parse(options.body)});
  const next=answers.shift();if(next instanceof Error)throw next;
  return new Response(JSON.stringify(next),{status:next.ok?200:400,headers:{'Content-Type':'application/json'}});
 };
 const config={botToken:'test-token',chatId:'12345'};
 const options={config,text:'<b>Список</b>',parseMode:'HTML',messageIdToEdit:77,editFallback:'never'};
 try{
  answers=[{ok:true,result:{message_id:77}}];
  assert.deepEqual(await sendTelegramMessage(options),{success:true,messageId:77});
  assert.equal(requests[0].method,'editMessageText');assert.equal(requests[0].payload.message_id,77);
  for(const error of [new Error('Failed to fetch'),{ok:false,description:'Too Many Requests'},{ok:false,description:'Bad Request: message to edit not found'}]){
   requests.length=0;answers=[error];assert.equal((await sendTelegramMessage(options)).success,false);
   assert.deepEqual(requests.map(x=>x.method),['editMessageText']);
  }
  requests.length=0;answers=[{ok:false,description:'Bad Request: message to edit not found'},{ok:true,result:{message_id:78}}];
  assert.deepEqual(await sendTelegramMessage({...options,editFallback:'missing-only'}),{success:true,messageId:78});
  assert.deepEqual(requests.map(x=>x.method),['editMessageText','sendMessage']);
  requests.length=0;answers=[{ok:false,description:'Too Many Requests'}];
  assert.equal((await sendTelegramMessage({...options,editFallback:'missing-only'})).success,false);
  assert.deepEqual(requests.map(x=>x.method),['editMessageText']);
  requests.length=0;answers=[{ok:false,description:'Bad Request: message is not modified'}];
  assert.deepEqual(await sendTelegramMessage(options),{success:true,messageId:77});
  assert.deepEqual(requests.map(x=>x.method),['editMessageText']);
 }finally{globalThis.fetch=original;}
});
