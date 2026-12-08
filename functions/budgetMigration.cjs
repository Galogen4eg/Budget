'use strict';
// Server migration engine. All inputs come from transaction snapshots, never the caller.
function partition(expenses, paid, memberIds) {
  const buckets = new Map(memberIds.map(id=>[id,{mandatoryExpenses:[],manualPaidExpenses:{}}]));
  const owners = new Map();
  for (const e of expenses) {
    if (!e.id || owners.has(e.id) || !buckets.has(e.memberId)) throw new Error('Invalid obligation ownership');
    owners.set(e.id,e.memberId);
    buckets.get(e.memberId).mandatoryExpenses.push({...e});
  }
  for (const [month, ids] of Object.entries(paid)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Array.isArray(ids)) throw new Error('Invalid payment history');
    for (const id of new Set(ids)) {
      if (!owners.has(id)) throw new Error('Unassigned payment history');
      (buckets.get(owners.get(id)).manualPaidExpenses[month] ??= []).push(id);
    }
  }
  return buckets;
}
// Old versions may leave paid markers after the obligation itself was deleted.
// Preserve them in the server-only archive, never assign them to a random member.
function separateHistoricalPayments(expenses,paid){
 const known=new Set(expenses.map(e=>e.id)),active={},orphan={};
 if(!paid||typeof paid!=='object'||Array.isArray(paid))throw new Error('Invalid payment history');
 for(const [month,ids] of Object.entries(paid)){
   if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!id))throw new Error('Invalid payment history');
   const current=ids.filter(id=>known.has(id)),old=ids.filter(id=>!known.has(id));
   if(current.length)active[month]=current;
   if(old.length)orphan[month]=old;
 }
 return {active,orphan};
}
function merge(documents, memberIds) {
  const expected=new Set(memberIds), seen=new Set(), expenses=[], paid={}, ids=new Set();
  for (const d of documents) {
    if (!expected.has(d.memberId)||seen.has(d.memberId)||!Array.isArray(d.mandatoryExpenses)) throw new Error('Missing or duplicate member document');
    seen.add(d.memberId);
    const own=new Set();
    for(const e of d.mandatoryExpenses) {
      if(!e.id||e.memberId!==d.memberId||ids.has(e.id))throw new Error('Conflicting obligation ownership');
      ids.add(e.id);own.add(e.id);expenses.push({...e});
    }
    for(const [month, entries] of Object.entries(d.manualPaidExpenses||{})){
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Array.isArray(entries)||entries.some(id=>!own.has(id)))throw new Error('Invalid personal payment history');
      (paid[month]??=[]).push(...new Set(entries));
    }
  }
  if(seen.size!==expected.size)throw new Error('Missing member document');
  return {mandatoryExpenses:expenses,manualPaidExpenses:paid};
}
// Shared balances and limits are independent from personal balances and limits.
// Preserve the prior family configuration, never infer an opening balance from transactions.
const SHARED_SAFE=new Set(['familyName','currency','geminiApiKey','autoSendEventsToTelegram','alfaMapping']);
const SHARED_FINANCE=['initialBalance','initialBalanceDate','savingsAccountOpening','savingsRate','targetMonthlyBudget','manualReservedAmount','categoryBudgets','mandatoryExpenses','manualPaidExpenses','ignoredDuplicatePairs','enableSmartReserve','startOfMonthDay'];
function findFinancialLinkIssues(links,expenses){
 if(!links)return [];
 const bills=new Map(expenses.map(e=>[e.id,e]));
 const debts=new Map(links.debts.map(d=>[d.id,d]));
 const rows=[];
 for(const t of links.transactions){
   for(const [field,targets] of [['linkedExpenseId',bills],['linkedDebtId',debts]]){
     const id=t[field];if(!id)continue;
     const target=targets.get(id);
     if(target&&target.memberId!==t.memberId)rows.push({id:t.id,field,targetId:id,owner:t.memberId,targetOwner:target.memberId,title:String(t.note||t.category||t.id),targetTitle:String(target.name||target.title||id),amount:t.amount,date:t.date});
   }
 }
 return rows;
}
// Read-only diagnostics for live obligation/debt links. Keep migration validation unchanged.
function findObligationDebtIssues(links,expenses){
 if(!links)return [];
 const debts=new Map(links.debts.map(d=>[d.id,d]));
 const bills=new Map(expenses.map(e=>[e.id,e]));
 const rows=[];
 const inspect=(kind,record,field,targets)=>{
   const targetId=record[field];if(!targetId)return;
   const target=targets.get(targetId);
   if(target&&target.memberId===record.memberId)return;
   rows.push({kind,id:record.id,targetId,reason:target?'owner':'missing',
    owner:record.memberId??null,targetOwner:target?.memberId??null,
    title:String(record.name||record.title||record.id).slice(0,180),
    targetTitle:target?String(target.name||target.title||target.id).slice(0,180):null});
 };
 for(const e of expenses)inspect('obligation',e,'linkedDebtId',debts);
 for(const d of links.debts)inspect('debt',d,'linkedExpenseId',bills);
 return rows;
}
function countHistoricalLinks(links,expenses){
 if(!links)return 0;
 const bills=new Set(expenses.map(e=>e.id)),debts=new Set(links.debts.map(d=>d.id));
 return links.transactions.reduce((n,t)=>n+Number(Boolean(t.linkedExpenseId&&!bills.has(t.linkedExpenseId)))+Number(Boolean(t.linkedDebtId&&!debts.has(t.linkedDebtId))),0);
}
function isSavingsTransfer(t){
 const note=(String(t.note||'')+' '+String(t.rawNote||'')).toLowerCase();
 return Boolean(t.linkedGoalId||['savings','transfer_savings'].includes(t.category)||['накопительный счет','накопительный счёт','на накопительный','пополнение копилки','в копилку','копилка','накопления','сберегательный счет','сберегательный счёт','пополнение вклада','вклад','сбережения'].some(word=>note.includes(word)));
}
function findSavingsLinkIssues(links){
 if(!links)return [];
 const goals=new Map(links.goals.map(g=>[g.id,g]));
 const rows=[];
 for(const t of links.transactions){
   if(t.savingsAccountScope==='shared'||t.savingsAccountScope==='personal')continue;
   if(!isSavingsTransfer(t))continue;
   // A confirmed historical bank transfer is not a Terra goal contribution.
   if(t.externalSavingsConfirmed===true&&!t.linkedGoalId)continue;
   const targetId=t.linkedGoalId||null,target=goals.get(targetId);
   const reason=!targetId?'missing':!target?'deleted':target.memberId!==t.memberId?'owner':null;
   if(!reason)continue;
   rows.push({id:t.id,reason,targetId,owner:t.memberId??null,targetOwner:target?.memberId??null,title:String(t.note||t.rawNote||t.category||t.id),targetTitle:target?String(target.title||target.name||target.id):null,amount:Number.isFinite(t.amount)?t.amount:null,date:typeof t.date==='string'?t.date:null,availableGoals:reason==='owner'||!t.memberId?[]:links.goals.filter(g=>g.memberId===t.memberId).map(g=>({id:g.id,title:String(g.title||g.name||g.id)}))});
 }
 return rows;
}
function validateLinks(links,expenses){
 if(!links)return;
 if(findSavingsLinkIssues(links).length)throw new Error('Savings goal link missing or belongs to another owner');
 const debts=new Map(links.debts.map(d=>[d.id,d]));
 const bills=new Map(expenses.map(e=>[e.id,e]));
 for(const t of links.transactions){
   if(t.linkedExpenseId&&bills.has(t.linkedExpenseId)&&bills.get(t.linkedExpenseId).memberId!==t.memberId)throw new Error('Transaction obligation belongs to another owner');
   if(t.linkedDebtId&&debts.has(t.linkedDebtId)&&debts.get(t.linkedDebtId).memberId!==t.memberId)throw new Error('Transaction debt belongs to another owner');
 }
 for(const e of expenses)if(e.linkedDebtId&&debts.get(e.linkedDebtId)?.memberId!==e.memberId)throw new Error('Obligation debt belongs to another owner or is missing');
 for(const d of links.debts)if(d.linkedExpenseId&&bills.get(d.linkedExpenseId)?.memberId!==d.memberId)throw new Error('Debt obligation belongs to another owner or is missing');
}
function prepareTransition({family,actor,target,profiles,configs,shared,records,archive,unsupported=[],links}){
 if(!actor||family.ownerId!==actor||!Array.isArray(family.members)||!family.members.includes(actor))throw new Error('Only household owner may change budget policy');
 if(!['family','personal'].includes(target))throw new Error('Invalid target');
 const current=family.budgetPolicy??'family';
 if(!['family','personal'].includes(current))throw new Error('Invalid stored policy');
 if(current===target)return {policy:current,noChange:true};
 const uids=[...new Set(family.members)];
 if(uids.length!==family.members.length||uids.length===0)throw new Error('Invalid membership');
 const linked=uids.map(uid=>{
   const matches=profiles.filter(p=>p.userId===uid);
   if(matches.length!==1)throw new Error('Ambiguous member profile');
   return {uid,id:matches[0].id};
 });
 const ids=linked.map(p=>p.id);
 if(new Set(ids).size!==ids.length||ids.some(id=>!id))throw new Error('Invalid member IDs');
 if(records.some(row=>!ids.includes(row.memberId)))throw new Error('Financial record without linked owner');
 if(target==='personal'){
   if(links?.transactions.some(t=>t.savingsAccountScope==='shared'))throw new Error('Shared savings transfers require reconciliation before changing budget policy');
   if(unsupported.length)throw new Error('Unsupported financial collections require migration: '+unsupported.join(', '));
   const removeShared=Object.keys(shared).filter(key=>!SHARED_SAFE.has(key));
   const userPatches=Object.create(null);
   const {active,orphan}=separateHistoricalPayments(shared.mandatoryExpenses??[],shared.manualPaidExpenses??{});
   if(Object.hasOwn(shared,'__set12OrphanPaid'))throw new Error('Reserved archive field in shared settings');
   const buckets=partition(shared.mandatoryExpenses??[],active,ids);
   validateLinks(links,shared.mandatoryExpenses??[]);
   for(const p of linked){
     const config=configs[p.uid];
     if(!config||!Number.isFinite(config.personalInitialBalance))throw new Error('Personal opening missing');
     const b=buckets.get(p.id);
     userPatches[p.uid]={personalMandatoryExpenses:b.mandatoryExpenses,personalManualPaidExpenses:b.manualPaidExpenses};
   }
   return {policy:target,userPatches,archive:{...Object.fromEntries(removeShared.filter(k=>!['mandatoryExpenses','manualPaidExpenses'].includes(k)).map(k=>[k,shared[k]])),...(Object.keys(orphan).length?{__set12OrphanPaid:orphan}:{})},removeShared,historicalLinkCount:countHistoricalLinks(links,shared.mandatoryExpenses??[]),archivedPaymentCount:Object.values(orphan).reduce((sum,entries)=>sum+entries.length,0)};
 }
 if(!archive||typeof archive!=='object')throw new Error('Missing shared settings archive');
 const merged=merge(linked.map(p=>({memberId:p.id,mandatoryExpenses:configs[p.uid]?.personalMandatoryExpenses,manualPaidExpenses:configs[p.uid]?.personalManualPaidExpenses})),ids);
 const {__set12OrphanPaid:oldPaid={},...sharedArchive}=archive;
 const historical=separateHistoricalPayments(merged.mandatoryExpenses,oldPaid);
 if(Object.keys(historical.active).length)throw new Error('Исторический ID платежа использован повторно; возврат заблокирован');
 for(const [month,entries] of Object.entries(historical.orphan))merged.manualPaidExpenses[month]=[...(merged.manualPaidExpenses[month]??[]),...entries];
 return {policy:target,sharedPatch:{...sharedArchive,...merged}};
}
// Diagnostic records are only returned by the authorized joint-mode preflight.
function findUnownedFinancialRecords({family,profiles,links,shared}){
 const ids=[];
 for(const uid of family.members){
   const matched=profiles.filter(p=>p.userId===uid);
   if(matched.length!==1||!matched[0].id)return [];
   ids.push(matched[0].id);
 }
 if(new Set(ids).size!==ids.length)return [];
 const rows=[];
 for(const [kind,records] of Object.entries({...links,mandatoryExpenses:shared.mandatoryExpenses??[]})){
   for(const row of records){
     if(ids.includes(row.memberId)||typeof row.id!=='string'||!row.id)continue;
     const title=String(row.title||row.name||row.note||row.category||row.id).slice(0,180);
     const amount=row.amount??row.currentBalance??row.currentAmount;
     rows.push({kind,id:row.id,owner:typeof row.memberId==='string'?row.memberId:null,title,...(typeof (row.date??row.nextPaymentDate)==='string'?{date:row.date??row.nextPaymentDate}:{}),...(Number.isFinite(amount)?{amount}:{})});
   }
 }
 return rows;
}
module.exports={partition,merge,prepareTransition,SHARED_FINANCE,findUnownedFinancialRecords,findFinancialLinkIssues,findSavingsLinkIssues,findObligationDebtIssues};
