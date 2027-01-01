import {calculateFamilyBudgetProjection,type DailyBudgetGuide} from './familyBudgetProjection.ts';
import {resolveDebtDueDate} from './debtForecastDates.ts';
import {resolveDebtExpenseLink,hasHiddenLinkedBill,hasHiddenLinkedDebt} from './debtPaymentSync.ts';
import {paymentDueDate} from './paymentDueCalendar.ts';
import type {Transaction,Category,FamilyMember,SavingsGoal,Debt,FamilyEvent,ShoppingItem,AppSettings,AIKnowledgeItem} from '../types';
import {budgetTransactionDay,budgetTransactionMonth,hasNoScheduledDebtPayment,linkedPaymentAmountState,cents,money,cashFlowTotals,monthlyMoneyTotals,ledgerBalance,mandatoryPaymentStates,daysUntilNextSalary,actualTransactionsThrough,isSavingsAccountTransfer,validMandatoryPaymentAmount,isMandatoryScheduleUnknown,sumMoney,type MandatoryPaymentState} from './budgetFinancialMath.ts';
import {upcomingAgenda} from './familyPlanEngine.ts';
import {decodeGrokAction,AssistantActionError} from './grokActions.ts';
import {planAssistantEdit,type EditProposal} from './assistantTransactionEdit.ts';
import {isPotentialDuplicate} from './duplicateReview.ts';
import type {AIAssistantOutput} from './aiAssistant';

export const TOOLS=['overview','transactions','budget','debts','goals','payments','agenda','shopping','preferences','duplicates'] as const;
type ToolName=typeof TOOLS[number];
type Tool={tool:ToolName;from?:string;to?:string;terms?:string[];categoryId?:string;memberId?:string;type?:'income'|'expense';includeTransfers?:boolean};
export type AssistantPlan={kind:'reply';reply:string}|{kind:'tools';requests:Tool[]}|{kind:'proposal';output:AIAssistantOutput}|{kind:'edit';edit:EditProposal}|{kind:'reconcile'};
export type ChatHistory={role:'user'|'model';text:string;isError?:boolean;id?:string};
export type AssistantData={
 privateView:boolean;personal:boolean;ownerId?:string;scope:'personal'|'family';today:string;currency:string;
 financialReady:boolean;financialCatalogReady?:boolean;plansReady:boolean;shoppingReady:boolean;settings:AppSettings;
 transactions:Transaction[];categories:Category[];members:FamilyMember[];goals:SavingsGoal[];debts:Debt[];
 events:FamilyEvent[];shopping:ShoppingItem[];knowledge:AIKnowledgeItem[];balance:number|null;
 paymentStates?:readonly MandatoryPaymentState[];
 restrictedPaymentIds?:readonly string[];
 restrictedDebtIds?:readonly string[];
 budgetProjection?:{scope:'personal'|'family';ownerId?:string;reserve:number;available:number|null;daily:DailyBudgetGuide|null;days:number};
};
export class AssistantPlanError extends Error{constructor(){super('ИИ не сформировал корректный запрос к Budget. Данные не изменены.');this.name='AssistantPlanError';}}
const invalid=()=>new AssistantPlanError();
const normalize=(s:string)=>s.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const safeText=(s:unknown,max=200)=>typeof s==='string'?s.slice(0,max):'';
const dateValid=(s:unknown):s is string=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
};
export function scopedAssistantData(d:AssistantData):AssistantData{
 const own=(r:{memberId?:string|null})=>!!d.ownerId&&r.memberId===d.ownerId;
 if(d.privateView)return {...d,transactions:[],members:[],goals:[],debts:[],events:[],shopping:[],knowledge:[],balance:null,paymentStates:[],restrictedPaymentIds:[],restrictedDebtIds:[],budgetProjection:undefined};
 if(!d.personal)return d;
 return {...d,transactions:d.transactions.filter(own),members:d.members.filter(m=>m.id===d.ownerId),goals:d.goals.filter(own),debts:d.debts.filter(own),
 events:d.events.filter(e=>!!d.ownerId&&e.memberIds?.includes(d.ownerId)),shopping:d.shopping.filter(own),paymentStates:d.paymentStates?.filter(state=>(d.settings.mandatoryExpenses??[]).some(b=>b.id===state.id))};
}
export function assistantMemory(history:readonly ChatHistory[],privateView:boolean){
 if(privateView)return [];
 return history.filter(m=>!m.isError&&!m.id?.startsWith('welcome')&&['user','model'].includes(m.role)&&typeof m.text==='string').slice(-8)
 .map(m=>({role:m.role==='model'?'assistant':'user',text:m.text.length>2200?m.text.slice(0,1100)+'\n…\n'+m.text.slice(-1100):m.text}));
}
export function plannerContext(data:AssistantData,history:readonly ChatHistory[]){
 const d=scopedAssistantData(data);
 const context={today:d.today,currency:d.currency,scope:d.scope,privateView:d.privateView,
 categories:d.privateView?[]:d.categories.slice(0,250).map(c=>({id:c.id,name:safeText(c.label,80),type:c.transactionType})),
 members:d.members.map(m=>({id:m.id,name:safeText(m.name,80)})),
 history:assistantMemory(history,d.privateView)};
 // Respect the actual server limit, even with large catalogs and long chat history.
 while(context.history.length>1&&JSON.stringify(context).length>24000)context.history.shift();
 if(JSON.stringify(context).length>24000)throw new Error('Слишком большой контекст. Сократите каталог категорий или вопрос.');
 return context;
}
export function decodeAssistantPlan(raw:string,source:AssistantData):AssistantPlan{
 const d=scopedAssistantData(source);
 let value:any;try{value=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''));}catch{throw invalid();}
 if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
 if(value.kind==='reply'&&typeof value.reply==='string'&&value.reply.trim()&&value.reply.length<=5000)return {kind:'reply',reply:value.reply.trim()};
 if(d.privateView)throw new Error('Режим приватности: доступ к данным и действиям ИИ отключён.');
 if(value.kind==='reconcile'){
  if(!d.financialReady||!d.ownerId)throw new Error('Дождитесь синхронизации личной истории.');
  return {kind:'reconcile'};
 }
 if(value.kind==='edit'){
  if(!d.financialReady)throw new Error('Дождитесь синхронизации операций.');
  return {kind:'edit',edit:planAssistantEdit(value,d.transactions,d.categories,d.ownerId)};
 }
 if(value.kind==='proposal'){
  if(!['add_transaction','add_shopping','create_event'].includes(value.action))throw invalid();
  let output:AIAssistantOutput;
  try{output=decodeGrokAction(JSON.stringify({...value,reply:'Предлагаю действие. Проверьте данные перед сохранением.'}),d.categories);}catch(e){if(e instanceof AssistantActionError)throw invalid();throw e;}
  if(!d.ownerId)throw new Error('Личный профиль не подтверждён.');
  if(output.actionType==='add_transaction'&&!d.financialReady||output.actionType==='add_shopping'&&!d.shoppingReady||output.actionType==='create_event'&&!d.plansReady)throw new Error('Дождитесь синхронизации нужного раздела.');
  return {kind:'proposal',output};
 }
 if(value.kind!=='tools'||!Array.isArray(value.requests)||value.requests.length<1||value.requests.length>4)throw invalid();
 const requests:Tool[]=value.requests.map((r:any)=>{
  if(!r||!TOOLS.includes(r.tool)||Object.keys(r).some(k=>!['tool','from','to','terms','categoryId','memberId','type','includeTransfers'].includes(k)))throw invalid();
  if(r.from!==undefined&&!dateValid(r.from)||r.to!==undefined&&!dateValid(r.to)||r.from&&r.to&&r.from>r.to)throw invalid();
  if(r.terms!==undefined&&(!Array.isArray(r.terms)||r.terms.length>8||r.terms.some((v:unknown)=>typeof v!=='string'||!normalize(v)||v.length>80)))throw invalid();
  if(r.categoryId!==undefined&&!d.categories.some(c=>c.id===r.categoryId)||r.memberId!==undefined&&!d.members.some(m=>m.id===r.memberId))throw invalid();
  if(r.type!==undefined&&!['income','expense'].includes(r.type)||r.includeTransfers!==undefined&&typeof r.includeTransfers!=='boolean')throw invalid();
  return {tool:r.tool,...(r.from?{from:r.from}:{}),...(r.to?{to:r.to}:{}),...(r.terms?{terms:r.terms}:{}),...(r.categoryId?{categoryId:r.categoryId}:{}),...(r.memberId?{memberId:r.memberId}:{}),...(r.type?{type:r.type}:{}),...(r.includeTransfers?{includeTransfers:true}:{})};
 });
 return {kind:'tools',requests};
}
function groupTotals(rows:Transaction[],key:(t:Transaction)=>string){
 const groups=new Map<string,Transaction[]>();
 for(const row of rows){const k=key(row);const list=groups.get(k);if(list)list.push(row);else groups.set(k,[row]);}
 return [...groups].map(([name,items])=>({name,count:items.length,...cashFlowTotals(items)}));
}
const limitRows=<T,>(rows:T[],max:number)=>({total:rows.length,shown:Math.min(rows.length,max),items:rows.slice(0,max)});
const monthStart=(day:string)=>day.slice(0,7)+'-01';
const addDays=(day:string,n:number)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
function dueDate(month:string,day:number){return paymentDueDate(month,day)??null;}
export function executeAssistantTools(requests:Tool[],source:AssistantData){
 const d=scopedAssistantData(source);
 if(d.privateView)throw new Error('Доступ к данным скрыт режимом приватности.');
 const category=(id:string)=>d.financialCatalogReady===false?'Категория пока не подтверждена':safeText(d.categories.find(c=>c.id===id)?.label||id,80);
 const owner=(id?:string)=>safeText(d.members.find(m=>m.id===id)?.name,80);
 const currentMonth=d.today.slice(0,7);
 const monthRows=actualTransactionsThrough(d.transactions,d.today).filter(t=>budgetTransactionMonth(t.date)===currentMonth);
 const bills=d.settings.mandatoryExpenses??[];
 const paymentStates=d.paymentStates??mandatoryPaymentStates(bills,monthRows,d.settings.manualPaidExpenses?.[currentMonth]??[],d.debts,{monthKey:currentMonth,asOfDay:d.today});
 const restricted=new Set(d.restrictedPaymentIds??[]);
 const restrictedDebts=new Set(d.restrictedDebtIds??[]);
 const paymentStateById=new Map(paymentStates.map(state=>[state.id,state]));
 // The same wholly-unknown predicate as the Budget/Overview presentation.
 // Missing externally supplied evidence cannot validate a malformed nominal.
 const unknownVisibleIds=new Set(bills.filter(bill=>{
  if(restricted.has(bill.id))return false;
  const state=paymentStateById.get(bill.id);
  return state?isMandatoryScheduleUnknown(state):!validMandatoryPaymentAmount(bill.amount);
 }).map(bill=>bill.id));
 const paymentRows=bills.map(bill=>{
  const nominal=validMandatoryPaymentAmount(bill.amount)?bill.amount:null;
  const common={name:safeText(bill.name),due:dueDate(currentMonth,bill.day),amount:nominal};
  // Keep the existing restricted branch before any derived state or diagnostic.
  // A valid own nominal can be shown; never disclose the hidden counterpart.
  if(restricted.has(bill.id))return {...common,restrictedLink:true,amountNeeded:null,paidAmount:null};
  const state=paymentStateById.get(bill.id);
  const {id,requiredAmount,scheduleAmountUnknown,...facts}=state??{} as Partial<MandatoryPaymentState>;
  const unknown=unknownVisibleIds.has(bill.id);
  return {...common,due:state?.noScheduledPayment?null:common.due,...facts,restrictedLink:false,
   ...(unknown?{amount:null,amountNeeded:null,isPaid:null,paidAmount:state?.paidAmount??null,scheduleAmountUnknown:true}
       :state?.amountMismatch&&!state.noScheduledPayment&&requiredAmount!==undefined&&requiredAmount>0?{estimatedRequiredAmount:requiredAmount}:{})};
 });
 return requests.map(r=>{
  if(['overview','transactions','budget','debts','goals','payments','duplicates'].includes(r.tool)&&!d.financialReady)return {tool:r.tool,error:'Финансовые данные ещё не подтверждены сервером.'};
  if(r.tool==='duplicates'){
   // Use the existing review predicate. Same-date/same-amount candidates are not proof.
   const rows=d.transactions.filter(t=>{const day=budgetTransactionDay(t.date);return day&&(!r.from||day>=r.from)&&(!r.to||day<=r.to)&&(!r.memberId||t.memberId===r.memberId)&&(!r.categoryId||t.category===r.categoryId)&&(!r.type||t.type===r.type);});
   const buckets=new Map<string,Transaction[]>();
   for(const t of rows){const key=JSON.stringify([t.memberId,t.type,cents(t.amount)]);const bucket=buckets.get(key);if(bucket)bucket.push(t);else buckets.set(key,[t]);}
   const ignored=new Set(d.settings.ignoredDuplicatePairs??[]);
   let count=0;const items:any[]=[];
   for(const bucket of buckets.values()){
    const sorted=bucket.filter(t=>Number.isFinite(Date.parse(t.date))).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
    for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++){
     const a=sorted[i],b=sorted[j];if(Date.parse(b.date)-Date.parse(a.date)>86400000)break;
     if(ignored.has([a.id,b.id].sort().join('_'))||!isPotentialDuplicate(a,b))continue;
     count++;if(items.length<20)items.push({day:budgetTransactionDay(a.date),amount:a.amount,type:a.type,member:owner(a.memberId),first:safeText(a.note,120),second:safeText(b.note,120)});
    }
   }
   return {tool:r.tool,count,items:{total:count,shown:items.length,items},note:'Это только подозрительные пары; пары могут пересекаться. Не считать их подтверждёнными дублями и не суммировать возможное удаление. Для удаления нужна полная XLSX-выписка, сверка и подтверждение в Budget.'};
  }
  if(r.tool==='transactions'){
   const terms=(r.terms??[]).map(normalize);
   const rows=d.transactions.filter(t=>{
    const day=budgetTransactionDay(t.date);
    if(!day||r.from&&day<r.from||r.to&&day>r.to||r.categoryId&&t.category!==r.categoryId||r.memberId&&t.memberId!==r.memberId||r.type&&t.type!==r.type||!r.includeTransfers&&isSavingsAccountTransfer(t))return false;
    const hay=normalize([t.note,t.payee,t.rawNote,category(t.category)].filter(Boolean).join(' '));
    return !terms.length||terms.some(term=>hay.includes(term));
   }).sort((a,b)=>(budgetTransactionDay(b.date)??'').localeCompare(budgetTransactionDay(a.date)??''));
   const byMonth=groupTotals(rows,t=>budgetTransactionMonth(t.date)??'').sort((a,b)=>a.name.localeCompare(b.name));
   const byCategory=groupTotals(rows,t=>category(t.category)).sort((a,b)=>b.expense-a.expense||b.income-a.income);
   return {tool:r.tool,filters:r,scope:d.scope,count:rows.length,...cashFlowTotals(rows),byMonth:limitRows(byMonth,36),byCategory:limitRows(byCategory,20),recent:limitRows(rows.map(t=>({day:budgetTransactionDay(t.date),type:t.type,amount:t.amount,category:category(t.category),merchant:safeText(t.payee||t.note,120),member:owner(t.memberId)})),12),note:'Итоги вычислены по всем совпадениям; список операций ограничен. Внутренние переводы исключены, если не запрошены явно. Позиции кассовых чеков недоступны; merchant — продавец или описание платежа, не товар.'};
  }
  if(r.tool==='overview')return {tool:r.tool,scope:d.scope,month:currentMonth,balance:d.balance,...monthlyMoneyTotals(monthRows),allHistoryCount:d.transactions.length,firstDay:d.transactions.map(t=>budgetTransactionDay(t.date)).filter(Boolean).sort()[0]??null};
  if(r.tool==='payments')return {tool:r.tool,month:currentMonth,items:limitRows(paymentRows,30),note:'Только обязательные платежи текущего месяца; оплаченные и остаток по правилам Budget. restrictedLink означает, что связанное обязательство недоступно и суммы оплаты/резерва не раскрываются. noScheduledPayment означает закрытый долг без текущего/будущего взноса, а не факт оплаты. amount — корректная сумма по записи, не обязательно согласованный план. amountMismatch означает, что сумма не согласована: estimatedRequiredAmount и остаток являются оценкой до сверки. scheduleAmountUnknown означает неизвестный график: null — не определено, а не ноль; не восстанавливайте сумму из других полей. paidAmount — только подтверждённые операции; isManuallyPaid — ручная отметка, не денежная операция. Подписки из кошелька здесь не учтены.'};
  if(r.tool==='budget'){
   const salaryDates=d.settings.salaryDates?.length?d.settings.salaryDates:[d.settings.startOfMonthDay||1];
   const days=daysUntilNextSalary(new Date(d.today+'T12:00:00'),salaryDates);
   const scopedProjection=d.budgetProjection?.scope===d.scope&&(!d.personal||d.budgetProjection.ownerId===d.ownerId)?d.budgetProjection:undefined;
   // Compatibility for direct local tools/tests without an aggregate: reconstruct
   // the opening from confirmed balance and same scoped ledger, never from fake zero.
   // Authoritative full-catalog evidence must come with its aggregate to derive a guide.
   const rows=actualTransactionsThrough(d.transactions,d.today);
   // With smart reserve enabled, a wholly unknown obligation invalidates the
   // derived reserve and guidance before using either the trusted aggregate or
   // reconstruction. No calculation from malformed legacy nominal amounts.
   const unknownReserve=d.settings.enableSmartReserve!==false&&unknownVisibleIds.size>0;
   const restrictedReserve=restricted.size>0||d.financialCatalogReady===false;
   const reserveBlocked=restrictedReserve||unknownReserve;
   const fallback=reserveBlocked?null:calculateFamilyBudgetProjection({transactions:rows,monthTransactions:monthRows,bills,debts:d.debts,categories:d.categories,manuallyPaidIds:d.settings.manualPaidExpenses?.[currentMonth]??[],asOfDay:d.today,monthKey:currentMonth,dailyGuideDays:d.paymentStates?undefined:days,
    openingKnown:d.balance!==null,initialBalance:d.balance===null?0:money(cents(d.balance)-cents(cashFlowTotals(rows).net)),enableSmartReserve:d.settings.enableSmartReserve,savingsRate:d.settings.savingsRate??0,manualReservedAmount:d.settings.manualReservedAmount,goalSavedAmounts:d.goals.map(goal=>goal.currentAmount||0)});
   const reserve=reserveBlocked||!fallback?null:scopedProjection?.reserve??(d.paymentStates?money((d.settings.enableSmartReserve===false?0:paymentRows.reduce((n,b)=>n+cents(b.amountNeeded??0),0))+cents(fallback.savingsReserve)+cents(fallback.manualReserve)):fallback.reservedAmount);
   const available=d.balance===null||reserve===null?null:money(Math.max(0,cents(d.balance)-cents(reserve)));
   const guide=d.balance===null||reserve===null?null:scopedProjection?.daily??fallback?.dailyGuide;
   // Actual posted spending is independent of reserve coverage (same filter
   // as the daily guide). Preserve it only in the visible malformed-only case.
   const todaySpent=unknownReserve&&!restrictedReserve
    ?sumMoney(rows.filter(tx=>budgetTransactionDay(tx.date)===d.today&&tx.type==='expense'&&!isSavingsAccountTransfer(tx)&&Number.isFinite(tx.amount)&&tx.amount>0).map(tx=>tx.amount))
    :guide?.actualSpent??null;
   return {tool:r.tool,balance:d.balance,reserve,available,daysUntilSalary:days,dailyUntilSalary:guide?.allowance??null,dailyRemaining:guide?.remaining??null,todaySpent,todayOutsideReserve:guide?.outsideReserveSpent??null,todayReserveBacked:guide?.reserveBackedSpent??null,dailyOverage:guide?.overage??null,monthlyTarget:d.settings.targetMonthlyBudget??null,month:currentMonth,...monthlyMoneyTotals(monthRows),...(unknownReserve&&!restrictedReserve?{reserveUnconfirmed:true}:{}),note:restricted.size>0?'Резерв и свободные средства недоступны: связанные обязательства скрыты в личном режиме.':d.financialCatalogReady===false?'Резерв и ориентир ожидают подтверждения каталога категорий. Текущий учётный баланс доступен отдельно.':unknownReserve?'Резерв, доступные средства и ориентир не определены: есть обязательные платежи без корректной суммы. Учётный баланс, фактические расходы и доходы доступны отдельно. null не означает ноль; не восстанавливайте неизвестные суммы.':'Утренний ориентир рассчитан на начало дня по текущим настройкам, без сегодняшних поступлений и расходов. Текущий доступный остаток показан отдельно; только расходы вне утреннего резерва уменьшают ориентир.'};
  }
  if(r.tool==='debts')return {tool:r.tool,totalBalance:money(d.debts.reduce((n,x)=>n+cents(x.currentBalance),0)),items:limitRows(d.debts.map(x=>{
    const visibleBills=d.personal?bills.filter(b=>b.memberId===d.ownerId):bills;
    const restrictedLink=restrictedDebts.has(x.id)||(d.personal&&(hasHiddenLinkedBill(x,bills,visibleBills)||visibleBills.some(bill=>(bill.id===x.linkedExpenseId||bill.linkedDebtId===x.id)&&hasHiddenLinkedDebt(bill,source.debts,d.debts))));
    const link=resolveDebtExpenseLink(x,visibleBills,d.debts);
    const noScheduledPayment=hasNoScheduledDebtPayment(x.currentBalance,{monthKey:currentMonth,asOfDay:d.today});
    // A configured debt schedule needs a valid positive monthly amount. The
    // optional minimum may be absent, but a malformed supplied value is not a
    // confirmed schedule. Exact recorded zero is valid only for true closure.
    const recordedAmount=(value:unknown)=>validMandatoryPaymentAmount(value)?value:noScheduledPayment&&value===0?0:null;
    const recordedMinPayment=recordedAmount(x.minPayment),recordedMonthlyPayment=recordedAmount(x.monthlyPayment);
    const invalidSchedule=!validMandatoryPaymentAmount(x.monthlyPayment)||(x.minPayment!=null&&!validMandatoryPaymentAmount(x.minPayment));
    const scheduleUnconfirmed=!restrictedLink&&!noScheduledPayment&&(invalidSchedule||link.conflict||Boolean(link.expense&&linkedPaymentAmountState(link.expense.amount,x.monthlyPayment).amountMismatch));
    const actionable=!noScheduledPayment&&!restrictedLink&&!scheduleUnconfirmed;
    const due=actionable?resolveDebtDueDate(x,currentMonth,link.expense?.day)??null:null;
    return {name:safeText(x.name),balance:x.currentBalance,total:x.totalAmount,interest:x.interestRate,
     minPayment:actionable?recordedMinPayment:null,monthlyPayment:actionable?recordedMonthlyPayment:null,dueDate:due,paymentDay:due?Number(due.slice(-2)):null,
     recordedMinPayment,recordedMonthlyPayment,recordedDueDate:typeof x.dueDate==='string'&&budgetTransactionDay(x.dueDate)?x.dueDate:null,recordedPaymentDay:typeof x.paymentDay==='number'&&Number.isInteger(x.paymentDay)&&x.paymentDay>=1&&x.paymentDay<=31?x.paymentDay:null,
     noScheduledPayment,restrictedLink,scheduleUnconfirmed};
   }),25),note:'dueDate/paymentDay — расчётная календарная дата/день взноса, не доказательство неоплаты. Поля recorded* отражают корректные прежние значения записи, а не текущую сумму к оплате; некорректные суммы и даты не определяются (null, не ноль). При закрытом долге, недоступной связи или несогласованном графике актуальные поля взноса не определяются. Оценку связанного платежа, если хотя бы одна сумма корректна, смотри в payments, не выдавай её за согласованный график долга.'};
  if(r.tool==='goals')return {tool:r.tool,items:limitRows(d.goals.map(x=>({name:safeText(x.title),saved:x.currentAmount,target:x.targetAmount,remaining:money(Math.max(0,cents(x.targetAmount)-cents(x.currentAmount)))})),25)};
  if(r.tool==='agenda'){
   if(!d.plansReady)return {tool:r.tool,error:'Календарь ещё не синхронизирован.'};
   const start=r.from??d.today,end=r.to??addDays(start,29),days=Math.floor((Date.parse(end)-Date.parse(start))/86400000)+1;
   if(days<1||days>90)return {tool:r.tool,error:'Период календаря должен составлять от 1 до 90 дней.'};
   return {tool:r.tool,from:start,to:end,items:limitRows(upcomingAgenda(d.events,start,days).map(e=>({title:safeText(e.title),day:e.date,time:e.time,kind:e.kind??'event'})),40)};
  }
  if(r.tool==='shopping')return d.shoppingReady?{tool:r.tool,items:limitRows(d.shopping.filter(s=>!s.completed).map(s=>({title:safeText(s.title),amount:s.amount,unit:s.unit,price:s.estimatedPrice})),40)}:{tool:r.tool,error:'Список покупок ещё не синхронизирован.'};
  return {tool:r.tool,items:limitRows(d.knowledge.map(k=>safeText(k.text,300)),15)};
 });
}
export function buildAnswerContext(results:ReturnType<typeof executeAssistantTools>,history:readonly ChatHistory[],d:AssistantData){
 // Preserve exact aggregate totals even when samples must be reduced to fit.
 const compact=structuredClone(results);
 const memory=assistantMemory(history,d.privateView);
 const wrap=()=>JSON.stringify({today:d.today,currency:d.currency,scope:d.scope,history:memory,results:compact});
 if(wrap().length<=24000)return wrap();
 while(memory.length&&wrap().length>24000)memory.shift();
 for(const r of compact){for(const field of ['recent','items','byMonth','byCategory'] as const){const v=(r as any)[field];while(v?.items?.length>0&&wrap().length>24000){v.items.pop();v.shown=v.items.length;}}}
 if(wrap().length>24000)throw new Error('Слишком большая выборка. Уточните вопрос.');
 return wrap();
}


type MoneyPeriod='today'|'yesterday'|'week'|'month'|'previous-month';
type MoneyIntent={type:'income'|'expense';period:MoneyPeriod};
const moneyPeriod=(q:string):MoneyPeriod|undefined=>{
 const periods:Record<string,MoneyPeriod>={'сегодня':'today','за сегодня':'today','вчера':'yesterday','за вчера':'yesterday','на этой неделе':'week','за эту неделю':'week','в этом месяце':'month','за этот месяц':'month','за прошлый месяц':'previous-month','в прошлом месяце':'previous-month'};
 return periods[q];
};
function moneyIntent(q:string):MoneyIntent|undefined{
 const match=q.match(/^(?:сколько (?:(?:я|мы) )?(потратил(?:а|и)?|израсходовал(?:а|и)?|заработал(?:а|и)?|получил(?:а|и)?)|(расходы|траты|доходы)) (.+)$/u);
 if(!match)return;
 const period=moneyPeriod(match[3]);if(!period)return;
 return {type:/^(?:заработал|получил|доходы)/u.test(match[1]??match[2])?'income':'expense',period};
}
function contextualMoneyIntent(prompt:string,history:readonly ChatHistory[]){
 const q=normalize(prompt),direct=moneyIntent(q);
 if(direct)return direct;
 const period=moneyPeriod(q.replace(/^а /u,''));
 if(!period||!/^а /u.test(q))return undefined;
 const recent=history.filter(m=>!m.isError&&!m.id?.startsWith('welcome'));
 const last=recent.at(-1),question=recent.at(-2);
 if(last?.role!=='model'||question?.role!=='user')return undefined;
 const previous=moneyIntent(normalize(question.text));
 if(!previous||!last.text.startsWith(previous.type==='expense'?'Расходы за период ':'Доходы за период '))return undefined;
 return {...previous,period};
}
const moneyPeriodRange=(today:string,period:MoneyPeriod)=>{
 const day=period==='yesterday'?addDays(today,-1):today;
 if(period==='week'){const weekday=new Date(today+'T00:00:00Z').getUTCDay();const from=addDays(today,-((weekday+6)%7));return {from,to:today};}
 if(period==='month')return {from:monthStart(today),to:today};
 if(period==='previous-month'){const to=addDays(monthStart(today),-1);return {from:monthStart(to),to};}
 return {from:day,to:day};
};
function formatAmount(value:unknown,currency:string){return typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+currency:'не определено';}
/** Deterministic output from validated results; safe when answer-generation fails.
 * All totals originate in the application, never in the language model. */
export function verifiedAssistantFallback(results:ReturnType<typeof executeAssistantTools>,data:AssistantData):string{
 const fmt=(v:unknown)=>formatAmount(v,data.currency);
 const sections=results.map(result=>{
  const r=result as Record<string,any>;
  const list=(items:any,render:(item:any)=>string)=>{
   if(!items||!Array.isArray(items.items))return '';
   if(items.total===0)return '\nНет записей.';
   return '\n'+items.items.map(render).join('\n')+(items.total>items.shown?'\nПоказано '+items.shown+' из '+items.total+'.':'');
  };
  if(r.error)return String(r.error);
  switch(r.tool){
   case 'transactions':{
    const period=(r.filters?.from??'начало истории')+' — '+(r.filters?.to??'конец истории');
    return 'Операции ('+period+'), найдено: '+r.count+'.\nДоходы: '+fmt(r.income)+'. Расходы: '+fmt(r.expense)+'.'+list(r.recent,x=>'- '+x.day+' · '+x.merchant+' · '+(x.type==='expense'?'−':'+')+fmt(x.amount))+'\n'+r.note;
   }
   case 'overview':return 'Основной баланс: '+fmt(r.balance)+'. За '+r.month+': доходы '+fmt(r.income)+', расходы '+fmt(r.expense)+'.';
   case 'budget':return 'Баланс: '+fmt(r.balance)+'. Резерв: '+fmt(r.reserve)+'. Доступно: '+fmt(r.available)+'. Утренний ориентир: '+fmt(r.dailyUntilSalary)+'. Осталось по ориентиру: '+fmt(r.dailyRemaining)+'.'+(r.reserveUnconfirmed?'\nФактически сегодня потрачено: '+fmt(r.todaySpent)+'. За месяц: доходы '+fmt(r.income)+', расходы '+fmt(r.expense)+'.':'')+'\n'+r.note;
   case 'agenda':return 'Планы '+r.from+' — '+r.to+':'+list(r.items,x=>'- '+x.day+' '+(x.time??'')+' · '+x.title);
   case 'shopping':return 'Список покупок:'+list(r.items,x=>'- '+x.title+(x.amount?' · '+x.amount+' '+(x.unit??''):''));
   case 'payments':return 'Обязательные платежи за '+r.month+':'+list(r.items,x=>{
    if(x.restrictedLink)return '- '+x.name+' · '+(x.due??'дата не указана')+' · связанное обязательство недоступно';
    const status=x.noScheduledPayment?'долг закрыт, взнос не предусмотрен'
      :(x.due??'дата не указана')+(x.scheduleAmountUnknown?' · сумма и остаток не определены'
      :x.amountMismatch?' · требуется сверка · оценка плана '+fmt(x.estimatedRequiredAmount)+' · остаток '+fmt(x.amountNeeded)
      :' · остаток '+fmt(x.amountNeeded));
    return '- '+x.name+' · '+status+(typeof x.paidAmount==='number'?' · операциями: '+fmt(x.paidAmount):'')+(x.isManuallyPaid?' · ручная отметка (не расходная операция)':'');
   })+'\n'+r.note;
   case 'debts':return 'Общий остаток долгов: '+fmt(r.totalBalance)+'.'+list(r.items,x=>'- '+x.name+' · '+fmt(x.balance)+(x.restrictedLink?' · связанное обязательство недоступно':x.noScheduledPayment?' · долг закрыт, взнос не предусмотрен':x.scheduleUnconfirmed?' · график взносов требует проверки':''));
   case 'goals':return 'Накопительные цели:'+list(r.items,x=>'- '+x.name+' · '+fmt(x.saved)+' из '+fmt(x.target));
   case 'duplicates':return 'Подозрительные пары: '+r.count+'.'+list(r.items,x=>'- '+x.day+' · '+fmt(x.amount)+' · '+x.first+' / '+x.second)+'\n'+r.note;
   case 'preferences':return 'Сохранённые сведения:'+list(r.items,x=>'- '+String(x));
   default:return 'Результат недоступен.';
  }
 });
 return 'ИИ не смог сформулировать ответ. Ниже — проверенные данные Budget ('+(data.scope==='personal'?'личные':'семейные')+').\n\n'+sections.join('\n\n');
}

/** Exact, read-only questions only. Do not infer intent for arbitrary prompts. */
export function directAssistantReply(prompt:string,source:AssistantData,history:readonly ChatHistory[]=[]):string|undefined{
 if(source.privateView)return undefined;
 const q=normalize(prompt);
 const intent=contextualMoneyIntent(prompt,history);
 if(intent&&dateValid(source.today)){
  const {from,to}=moneyPeriodRange(source.today,intent.period);
  const r=executeAssistantTools([{tool:'transactions',type:intent.type,from,to}],source)[0];
  if('error' in r&&r.error)return r.error;
  const value=(r as Record<string,unknown>)[intent.type];
  return (intent.type==='expense'?'Расходы':'Доходы')+' за период '+from+' — '+to+' ('+(source.scope==='personal'?'личные':'семейные')+'): **'+formatAmount(value,source.currency)+'**. Внутренние переводы исключены.';
 }
 const week=/^(?:какие (?:у меня |у нас )?дела (?:на|на этой) неделе|что (?:у меня |у нас )?(?:запланировано )?на (?:этой )?неделе|планы на (?:эту )?неделю)$/u.test(q);
 const shopping=/^(?:покажи(?:те)? (?:мой |наш )?список покупок|что (?:нам |мне )?нужно купить|что (?:нам |мне )?купить по списку)$/u.test(q);
 const balance=/^(?:какой (?:у меня |у нас )?баланс|покажи(?:те)? (?:мой |наш )?баланс|сколько (?:у меня |у нас )?денег на основном счете)$/u.test(q);
 if(!week&&!shopping&&!balance)return undefined;
 if(week){
  const day=new Date(source.today+'T00:00:00Z').getUTCDay();
  const from=addDays(source.today,-((day+6)%7)),to=addDays(from,6);
  const r=executeAssistantTools([{tool:'agenda',from,to}],source)[0];
  if('error' in r&&r.error)return r.error;
  const list=(r as {items?:{total:number;shown:number;items:{title:string;day:string;time:string;kind:string}[]}}).items;
  if(!list)return 'Календарь недоступен.';
  const header='Планы на неделю '+from+' — '+to+':';
  if(!list.total)return header+'\nЗапланированных дел нет.';
  return header+'\n'+list.items.map(x=>'- '+x.day+' '+(x.time||'')+' — '+x.title).join('\n')+(list.total>list.shown?'\nПоказано '+list.shown+' из '+list.total+'.':'');
 }
 if(shopping){
  const r=executeAssistantTools([{tool:'shopping'}],source)[0];
  if('error' in r&&r.error)return r.error;
  const list=(r as {items?:{total:number;shown:number;items:{title:string;amount?:string;unit?:string}[]}}).items;
  if(!list)return 'Список покупок недоступен.';
  if(!list.total)return 'Список покупок пуст.';
  return 'Нужно купить:\n'+list.items.map(x=>'- '+x.title+(x.amount?' — '+x.amount+(x.unit?' '+x.unit:''):'')).join('\n')+(list.total>list.shown?'\nПоказано '+list.shown+' из '+list.total+'.':'');
 }
 if(!source.financialReady)return 'Финансовые данные ещё не подтверждены сервером.';
 if(source.balance===null)return 'Основной баланс пока не определён.';
 return 'Основной баланс ('+(source.scope==='personal'?'личный':'семейный')+'): **'+source.balance.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+source.currency+'**.';
}
