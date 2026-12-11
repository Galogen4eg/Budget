import test from 'node:test';
import assert from 'node:assert/strict';
import {scopedAssistantData,assistantMemory,plannerContext,decodeAssistantPlan,executeAssistantTools,buildAnswerContext} from '../utils/budgetAssistantTools.ts';
const tx=(id,amount,note,date,memberId='me',patch={})=>({id,amount,note,date,memberId,type:'expense',category:'food',...patch});
const base={privateView:false,personal:false,ownerId:'me',scope:'family',today:'2026-12-11',currency:'₽',financialReady:true,plansReady:true,shoppingReady:true,balance:5000,
 settings:{mandatoryExpenses:[{id:'bill',name:'Интернет',amount:600,day:20}],manualPaidExpenses:{},salaryDates:[20],enableSmartReserve:true},
 transactions:[tx('1',123.45,'Магнит','2026-10-01'),tx('2',200.11,'MAGNIT','2026-11-10'),tx('3',90,'Магнит','2026-12-02','other'),tx('4',500,'Интернет','2026-12-03'),tx('5',999,'Магнит','2026-12-04','me',{savingsAccountScope:'shared'})],
 categories:[{id:'food',label:'Продукты',transactionType:'expense'}],members:[{id:'me',name:'Я'},{id:'other',name:'Другой'}],goals:[{memberId:'me',title:'Цель',currentAmount:100,targetAmount:200}],debts:[],
 events:[{id:'e',title:'Встреча',date:'2026-12-12',time:'12:00',memberIds:['me']},{id:'other',title:'Чужая встреча',date:'2026-12-12',time:'12:00',memberIds:['other']}],
 shopping:[{title:'Молоко',memberId:'me'},{title:'Чужое',memberId:'other'}],knowledge:[{text:'Люблю кофе'}]};
const plan=(requests,d=base)=>decodeAssistantPlan(JSON.stringify({kind:'tools',requests}),scopedAssistantData(d));
test('exact cross-month merchant search, filters and savings exclusions',()=>{
 const p=plan([{tool:'transactions',from:'2026-10-01',to:'2026-12-11',terms:['магнит','magnit'],type:'expense'}]);
 const [r]=executeAssistantTools(p.requests,base);
 assert.equal(r.count,3);assert.equal(r.expense,413.56);assert.equal(r.byMonth.total,3);
 assert.equal(r.recent.items.length,3);
 const [personal]=executeAssistantTools(p.requests,{...base,personal:true,scope:'personal'});
 assert.equal(personal.expense,323.56);assert.equal(personal.count,2);
});
test('all matches counted even when sample truncated',()=>{
 const d={...base,transactions:Array.from({length:100},(_,i)=>tx(String(i),1.01,'Магнит','2026-12-01'))};
 const [r]=executeAssistantTools(plan([{tool:'transactions'}],d).requests,d);
 assert.equal(r.count,100);assert.equal(r.expense,101);assert.equal(r.recent.shown,12);
});
test('readiness, private isolation, scoped memory and forbidden filters',()=>{
 const privateData={...base,privateView:true};
 assert.deepEqual(assistantMemory([{role:'user',text:'секрет'}],true),[]);
 assert.equal(plannerContext(privateData,[]).members.length,0);
 assert.throws(()=>executeAssistantTools([{tool:'transactions'}],privateData));
 assert.throws(()=>plan([{tool:'transactions',memberId:'other'}],{...base,personal:true}));
 assert.throws(()=>plan([{tool:'transactions',from:'2026-02-31'}]));
 assert.throws(()=>plan([{tool:'delete_all'}]));
 assert.ok(executeAssistantTools([{tool:'transactions'}],{...base,financialReady:false})[0].error);
 const scoped=scopedAssistantData({...base,personal:true});
 assert.equal(scoped.events.length,1);assert.equal(scoped.shopping.length,1);
 const mem=assistantMemory(Array.from({length:12},(_,i)=>({role:'user',text:String(i)})),false);assert.equal(mem.length,8);assert.equal(mem[0].text,'4');
});
test('budget reserve, calendar, payment state, goals and shopping use app data',()=>{
 const results=executeAssistantTools([{tool:'payments'},{tool:'budget'},{tool:'agenda'},{tool:'goals'},{tool:'shopping'}],base);
 assert.equal(results[0].items.items[0].amountNeeded,100);
 assert.equal(results[1].available,4900);assert.equal(results[1].daysUntilSalary,9);
 assert.equal(results[2].items.total,2);assert.equal(results[3].items.items[0].remaining,100);
 assert.equal(results[4].items.total,2);
 assert.ok(JSON.parse(buildAnswerContext(results,[],base)).results.length===5);
});
test('only validated create proposals; no mutation performed by decoder',()=>{
 const p={kind:'proposal',action:'add_transaction',transaction:{amount:12.34,type:'expense',categoryId:'food',date:'2026-12-11',note:'Кофе'}};
 assert.equal(decodeAssistantPlan(JSON.stringify(p),base).output.transactionPayload.amount,12.34);
 assert.throws(()=>decodeAssistantPlan(JSON.stringify({...p,action:'delete_all'}),base));
 assert.throws(()=>decodeAssistantPlan(JSON.stringify({...p,transaction:{...p.transaction,amount:12.345}}),base));
 assert.throws(()=>decodeAssistantPlan(JSON.stringify(p),{...base,privateView:true}));
 assert.throws(()=>decodeAssistantPlan(JSON.stringify(p),{...base,financialReady:false}));
 assert.equal(base.transactions.length,5);
});

test('duplicate tool only identifies candidates and never grants deletion',()=>{
 const d={...base,transactions:[tx('1',120,'Магнит','2026-12-11'),tx('2',120,'Магнит','2026-12-11'),tx('3',120,'Магнит','2026-12-11','other')]};
 const p=plan([{tool:'duplicates'}],d);
 const [r]=executeAssistantTools(p.requests,d);
 assert.equal(r.count,1);assert.equal(r.items.shown,1);assert.equal(d.transactions.length,3);
 assert.deepEqual(decodeAssistantPlan('{"kind":"reconcile"}',d),{kind:'reconcile'});
 assert.throws(()=>decodeAssistantPlan('{"kind":"reconcile"}',{...d,privateView:true}));
 assert.throws(()=>decodeAssistantPlan('{"kind":"delete","id":"1"}',d));
});


test('assistant recovery retries malformed plan once and preserves validation',async()=>{
 const {recoverAssistantPlan,requestAssistantPhase,receiptDetailsUnavailable,receiptUnavailableReply}=await import('../utils/assistantRecovery.ts');
 const signal=[];let calls=0;const wait=async()=>{signal.push('wait');};const scope=()=>{};
 const send=async(p,s,phase)=>{assert.equal(phase,'plan');calls++;return calls===1?'not JSON':JSON.stringify({kind:'tools',requests:[{tool:'agenda',from:'2026-12-07',to:'2026-12-13'}]});};
 const plan=await recoverAssistantPlan(send,'какие дела на неделе?','{}',base,scope,wait);
 assert.equal(plan.requests[0].tool,'agenda');assert.equal(calls,2);assert.equal(signal.length,1);
 assert.equal(executeAssistantTools(plan.requests,base)[0].items.total,2);
 calls=0;await assert.rejects(recoverAssistantPlan(async()=>{calls++;return '{"kind":"tools","requests":[{"tool":"delete_all"}]}';},'x','{}',base,scope,wait));assert.equal(calls,2);
 calls=0;await assert.rejects(requestAssistantPhase(async()=>{calls++;throw Object.assign(Error('active'),{code:'request-in-progress'});},'x','{}','answer',scope,wait));assert.equal(calls,1);
 calls=0;assert.equal(await requestAssistantPhase(async()=>{if(++calls===1)throw Object.assign(Error('cooldown'),{code:'rate-limit'});return 'OK';},'x','{}','answer',scope,wait),'OK');assert.equal(calls,2);
 assert.equal(receiptDetailsUnavailable('давай список товаров',[{role:'model',text:'Список товаров из Магнита'}]),true);
 assert.equal(receiptDetailsUnavailable('покажи список покупок',[]),false);
 assert.equal(receiptDetailsUnavailable('добавь товары в список покупок',[]),false);
 assert.match(receiptUnavailableReply(),/Позиций кассового чека нет/);
});

test('shopping offer acceptance preserves quantities without another model call and never writes',async()=>{
 const {resolveShoppingFollowup}=await import('../utils/assistantShoppingFollowup.ts');
 const offer={role:'model',text:'Ингредиенты:\n- Пармезан (или Пекорино) — 50 г\n- Пекорино — 50 г\n- Пепперони или бекон — 100 г\n- Яйца — 2 шт.\n- Соль, черный перец — по вкусу\nЕсли хотите, могу добавить эти продукты в список покупок.'};
 const before=JSON.stringify(base);
 const result=resolveShoppingFollowup('Давай',[offer],base).plan;
 assert.equal(result.kind,'proposal');
 assert.deepEqual(result.output.shoppingPayload.items.slice(0,4).map(x=>[x.title,x.amount,x.unit]),[['Пармезан (или Пекорино)','50','г'],['Пекорино','50','г'],['Пепперони или бекон','100','г'],['Яйца','2','шт']]);
 assert.equal(result.output.shoppingPayload.items.length,6);
 assert.equal(resolveShoppingFollowup('Добавь это в список покупок',[offer,{role:'user',text:'Давай'},{role:'model',text:'Пожалуйста, уточните, что именно вы хотите сделать.'}],base).plan.kind,'proposal');
 assert.equal(resolveShoppingFollowup('Давай',[offer,{role:'user',text:'Какая погода?'},{role:'model',text:'Не знаю.'}],base).plan,undefined);
 assert.equal(resolveShoppingFollowup('Нет',[offer],base).plan,undefined);
 assert.equal(resolveShoppingFollowup('Давай',[offer],{...base,privateView:true}).plan,undefined);
 assert.throws(()=>resolveShoppingFollowup('Давай',[offer],{...base,shoppingReady:false}));
 assert.equal(JSON.stringify(base),before);
});
test('invalid shopping action participates in bounded recovery; grams and numeric quantities supported',async()=>{
 const {recoverAssistantPlan}=await import('../utils/assistantRecovery.ts');
 let calls=0;
 const plan=await recoverAssistantPlan(async()=>JSON.stringify({kind:'proposal',action:'add_shopping',shoppingItems:[{title:'Сыр',amount:50,unit:++calls===1?'invalid':'г'}]}),'добавь сыр','{}',base,()=>{},async()=>{});
 assert.equal(calls,2);
 assert.deepEqual(plan.output.shoppingPayload.items,[{title:'Сыр',amount:'50',unit:'г'}]);
 const long='а'.repeat(1600)+'\nМогу добавить эти продукты в список покупок.';
 assert.match(assistantMemory([{role:'model',text:long}],false)[0].text,/Могу добавить/);
});

test('direct factual responses use current week, scoped shopping and actual balance; no guessed data',async()=>{
 const {directAssistantReply}=await import('../utils/budgetAssistantTools.ts');
 assert.match(directAssistantReply('Какие дела на неделе?',base),/2026-12-07 — 2026-12-13/);
 assert.match(directAssistantReply('Какие дела на неделе?',base),/Встреча/);
 assert.doesNotMatch(directAssistantReply('Какие дела на неделе?',{...base,personal:true}),/Чужая встреча/);
 assert.match(directAssistantReply('Покажи список покупок',base),/Молоко/);
 assert.doesNotMatch(directAssistantReply('Покажи список покупок',{...base,personal:true}),/Чужое/);
 assert.match(directAssistantReply('Какой баланс?',base),/5[\s\u00a0]000,00/);
 assert.match(directAssistantReply('Какой баланс?',{...base,balance:null}),/не определён/);
 assert.match(directAssistantReply('Какие дела на неделе?',{...base,plansReady:false}),/не синхронизирован/);
 assert.match(directAssistantReply('Покажи список покупок',{...base,shoppingReady:false}),/не синхронизирован/);
 assert.equal(directAssistantReply('Покажи список покупок',{...base,privateView:true}),undefined);
 assert.equal(directAssistantReply('Давай',base),undefined);
 assert.equal(directAssistantReply('Добавь в список покупок молоко',base),undefined);
});
test('large planner context fits server budget while retaining latest offer',()=>{
 const catalog=Array.from({length:100},(_,i)=>({id:'c'+i,label:'Категория '+i+' '+ 'а'.repeat(65),transactionType:'expense'}));
 const history=Array.from({length:8},(_,i)=>({role:i%2?'model':'user',text:'а'.repeat(2100)+(i===7?' Могу добавить продукты в список покупок.':'')}));
 const c=plannerContext({...base,categories:catalog},history);
 assert.ok(JSON.stringify(c).length<=24000);
 assert.match(c.history.at(-1).text,/Могу добавить/);
 assert.equal(c.categories.length,100);
});

test('direct financial questions and immediate period followups use actual scoped data',async()=>{
 const {directAssistantReply}=await import('../utils/budgetAssistantTools.ts');
 const previous=directAssistantReply('Сколько я потратил за этот месяц?',base);
 assert.match(previous,/590,00/);
 const history=[{role:'user',text:'Сколько я потратил за этот месяц?'},{role:'model',text:previous}];
 assert.match(directAssistantReply('А за прошлый месяц?',base,history),/200,11/);
 assert.match(directAssistantReply('Расходы за этот месяц',{...base,personal:true,scope:'personal'}),/500,00/);
 assert.match(directAssistantReply('Сколько получил сегодня?',base),/0,00/);
 assert.equal(directAssistantReply('А за прошлый месяц?',base,[]),undefined);
 assert.equal(directAssistantReply('А за прошлый месяц?',base,[...history,{role:'user',text:'Расскажи рецепт'},{role:'model',text:'Рецепт'}]),undefined);
 assert.equal(directAssistantReply('Сколько потратил сегодня?',{...base,privateView:true}),undefined);
 assert.match(directAssistantReply('Сколько потратил сегодня?',{...base,financialReady:false}),/не подтверждены/);
});
test('verified tool fallback retains actual totals, scope, limitations and input results',async()=>{
 const {verifiedAssistantFallback}=await import('../utils/budgetAssistantTools.ts');
 const results=executeAssistantTools([{tool:'transactions',type:'expense'},{tool:'agenda'},{tool:'shopping'},{tool:'budget'}],base);
 const before=JSON.stringify(results);
 const answer=verifiedAssistantFallback(results,base);
 assert.match(answer,/913,56/);assert.match(answer,/Встреча/);assert.match(answer,/Молоко/);
 assert.match(answer,/Позиции кассовых чеков недоступны/);
 assert.equal(JSON.stringify(results),before);
 const huge=Array.from({length:8},(_,i)=>({role:i%2?'model':'user',text:'я'.repeat(2200)}));
 buildAnswerContext([...results,...results,...results],huge,base);
 assert.equal(JSON.stringify(results),before);
});
