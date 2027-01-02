import type {Transaction} from '../types';
import type {MaintenanceTransaction} from './transactionMaintenanceSource';
import {archiveTransactionDay,selectTransactionPeriod,validTransactionPeriod} from './transactionPeriodSelection.ts';
import {captureTransactionEditSnapshot} from './transactionEditMutation.ts';
import {isPotentialDuplicate,isDuplicateSelectionSafe} from './duplicateReview.ts';
import {isSavingsTransfer} from './savingsSync.ts';

export const BULK_DELETE_LIMIT='Слишком большой выбор. Выберите меньший период или меньше дублей (до 450 операций и 500 проверяемых записей).';
export const BULK_DELETE_STALE='История изменилась. Откройте проверку заново: ничего не удалено.';
export const BULK_DELETE_PROTECTED='Есть связанные платежи или переводы. Удалите их отдельно после сверки.';
export const BULK_DELETE_SCOPE='Профиль или режим изменился. Откройте проверку заново.';
export const BULK_DELETE_WITNESS='Для каждой удаляемой записи должен остаться непосредственно совпадающий дубль. Измените выбор.';
export const BULK_DELETE_LEGACY='Есть операции с некорректными исходными данными. Проверьте их отдельно.';
export type BulkDeleteScope={familyId:string;uid:string;actorMemberId:string;policy:'family'|'personal';displayScope:'all'|'own'};
type Fingerprint={id:string;memberId:string;fingerprint:string};
type Relation={selectedId:string;witnessId:string;anchorId:string};
export type BulkDeletePlan={scope:BulkDeleteScope;selected:readonly string[];records:readonly Fingerprint[];mode:'period'|'duplicates';range?:{start:string;end:string};relations:readonly Relation[]};
export type BulkDeleteReview={count:number;canCommit:boolean;isCurrent:()=>boolean;isScopeCurrent:()=>boolean;commit:()=>Promise<'committed'|'superseded'>};
const supportedId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=1500&&!id.includes('/')&&id!=='.'&&id!=='..';
const hasLink=(raw:unknown)=>raw!==undefined&&raw!==null&&raw!=='';
const isText=(raw:unknown)=>raw==null||typeof raw==='string';
function assertOrdinaryRaw(row:MaintenanceTransaction){
 if(hasLink(row.linkedGoalId)||hasLink(row.linkedDebtId)||hasLink(row.linkedExpenseId)||row.savingsAccountScope!=null||row.externalSavingsConfirmed!=null&&row.externalSavingsConfirmed!==false||row.category==='transfer'||isSavingsTransfer(row as unknown as Transaction))throw Error(BULK_DELETE_PROTECTED);
 if(!supportedId(row.id)||!supportedId(row.memberId)||!archiveTransactionDay(row.date))throw Error(BULK_DELETE_LEGACY);
}
export function duplicateReviewRows(rows:readonly MaintenanceTransaction[]):Transaction[]{
 // Display only raw candidates the existing matcher can evaluate without
 // normalizing a sign, type or fabricated legacy date.
 return rows.filter(row=>row&&supportedId(row.id)&&supportedId(row.memberId)&&typeof row.amount==='number'&&Number.isFinite(row.amount)&&row.amount>0&&(row.type==='income'||row.type==='expense')&&archiveTransactionDay(row.date)&&isText(row.note)&&isText(row.rawNote)) as unknown as Transaction[];
}
const snapshot=(row:MaintenanceTransaction):Fingerprint=>{
 if(!supportedId(row.id)||!supportedId(row.memberId))throw Error(BULK_DELETE_LEGACY);
 return {...captureTransactionEditSnapshot(row as unknown as Transaction),memberId:row.memberId};
};
const matches=(left:MaintenanceTransaction,right:MaintenanceTransaction)=>duplicateReviewRows([left,right]).length===2&&isPotentialDuplicate(left as unknown as Transaction,right as unknown as Transaction);
const uniqueRows=(rows:readonly MaintenanceTransaction[])=>{
 const map=new Map<string,MaintenanceTransaction>();
 for(const row of rows){if(!row||!supportedId(row.id))continue;if(map.has(row.id))throw Error(BULK_DELETE_STALE);map.set(row.id,row);}
 return map;
};
export function bulkDeleteOwnerIds(plan:BulkDeletePlan):string[]{return [...new Set([plan.scope.actorMemberId,...plan.records.map(row=>row.memberId)])];}
export function assertBulkDeletePlan(plan:BulkDeletePlan){
 if(!supportedId(plan.scope.familyId)||!supportedId(plan.scope.uid)||!supportedId(plan.scope.actorMemberId)||!['family','personal'].includes(plan.scope.policy)||!['all','own'].includes(plan.scope.displayScope)||plan.scope.policy==='personal'&&plan.scope.displayScope!=='own')throw Error(BULK_DELETE_SCOPE);
 if(!plan.selected.length||plan.selected.length>450||plan.records.length+bulkDeleteOwnerIds(plan).length+1>500)throw Error(BULK_DELETE_LIMIT);
 const selected=new Set(plan.selected),records=new Map(plan.records.map(row=>[row.id,row]));
 if(selected.size!==plan.selected.length||records.size!==plan.records.length||plan.records.some(row=>!supportedId(row.id)||!supportedId(row.memberId)||typeof row.fingerprint!=='string')||plan.selected.some(id=>!records.has(id)))throw Error(BULK_DELETE_STALE);
 if(plan.scope.displayScope==='own'&&plan.records.some(row=>row.memberId!==plan.scope.actorMemberId))throw Error(BULK_DELETE_SCOPE);
 if(plan.mode==='period'){
  if(plan.scope.policy!=='family'||plan.scope.displayScope!=='all')throw Error(BULK_DELETE_SCOPE);
  if(!plan.range||!validTransactionPeriod(plan.range.start,plan.range.end)||plan.relations.length||selected.size!==records.size)throw Error(BULK_DELETE_STALE);
 }else if(plan.mode==='duplicates'){
  if(plan.range||plan.relations.length!==selected.size||new Set(plan.relations.map(r=>r.selectedId)).size!==selected.size)throw Error(BULK_DELETE_STALE);
  const related=new Set<string>();
  for(const r of plan.relations){if(!selected.has(r.selectedId)||selected.has(r.witnessId)||!records.has(r.witnessId)||!records.has(r.anchorId))throw Error(BULK_DELETE_WITNESS);related.add(r.selectedId);related.add(r.witnessId);related.add(r.anchorId);}
  if(related.size!==records.size)throw Error(BULK_DELETE_STALE);
 }else throw Error(BULK_DELETE_STALE);
}
function freeze(plan:BulkDeletePlan):BulkDeletePlan{
 assertBulkDeletePlan(plan);
 return Object.freeze({...plan,scope:Object.freeze({...plan.scope}),range:plan.range&&Object.freeze({...plan.range}),selected:Object.freeze([...plan.selected]),records:Object.freeze(plan.records.map(row=>Object.freeze({...row}))),relations:Object.freeze(plan.relations.map(row=>Object.freeze({...row})))});
}
export function planPeriodDeletion(rows:readonly MaintenanceTransaction[],start:string,end:string,scope:BulkDeleteScope):BulkDeletePlan{
 const selection=selectTransactionPeriod(rows,start,end);
 if(!selection.valid)throw Error(BULK_DELETE_STALE);
 const selected=selection.selected;
 if(!selected.length||selected.length>450)throw Error(BULK_DELETE_LIMIT);
 selected.forEach(assertOrdinaryRaw);
 return freeze({scope,mode:'period',range:{start,end},selected:selected.map(row=>row.id),records:selected.map(snapshot),relations:[]});
}
export function planDuplicateDeletion(rows:readonly MaintenanceTransaction[],groups:readonly {key:string;items:readonly {id:string}[]}[],selectedIds:readonly string[],scope:BulkDeleteScope,ignoredPairs:readonly string[]=[]):BulkDeletePlan{
 const selected=new Set(selectedIds);
 if(!selected.size||selectedIds.length>450)throw Error(BULK_DELETE_LIMIT);
 if(selected.size!==selectedIds.length||!isDuplicateSelectionSafe(groups,selected))throw Error(BULK_DELETE_WITNESS);
 const byId=uniqueRows(rows),recordIds=new Set<string>(),relations:Relation[]=[];
 const ignored=new Set(ignoredPairs);const allowedPair=(a:MaintenanceTransaction,b:MaintenanceTransaction)=>!ignored.has([a.id,b.id].sort().join('_'))&&matches(a,b);
 for(const id of selected){
  const row=byId.get(id),group=groups.find(g=>g.items.some(item=>item.id===id)),anchor=group&&byId.get(group.key);
  if(!row||!anchor||!group||!group.items.some(item=>item.id===anchor.id))throw Error(BULK_DELETE_STALE);
  assertOrdinaryRaw(row);
  const witness=group.items.map(item=>byId.get(item.id)).find(item=>item&&!selected.has(item.id)&&allowedPair(row,item)&&(anchor.id===item.id||allowedPair(anchor,item)));
  if(!witness||row.id!==anchor.id&&!allowedPair(anchor,row))throw Error(BULK_DELETE_WITNESS);
  recordIds.add(row.id);recordIds.add(witness.id);recordIds.add(anchor.id);
  relations.push({selectedId:row.id,witnessId:witness.id,anchorId:anchor.id});
 }
 return freeze({scope,mode:'duplicates',selected:[...selected],records:[...recordIds].map(id=>snapshot(byId.get(id)!)),relations});
}
export function assertBulkDeleteScope(plan:BulkDeletePlan,liveUid:string|undefined,family:{members?:unknown;budgetPolicy?:unknown}|undefined,profiles:ReadonlyMap<string,{userId?:unknown}|undefined>){
 const {scope}=plan;
 if(liveUid!==scope.uid||!Array.isArray(family?.members)||!family.members.includes(scope.uid)||(family.budgetPolicy??'family')!==scope.policy||profiles.get(scope.actorMemberId)?.userId!==scope.uid)throw Error(BULK_DELETE_SCOPE);
 for(const id of bulkDeleteOwnerIds(plan)){
  const profile=profiles.get(id);
  if(!profile||profile.userId!=null&&(!supportedId(profile.userId)||!family.members.includes(profile.userId)))throw Error(BULK_DELETE_SCOPE);
 }
}
export function assertBulkDeleteRows(plan:BulkDeletePlan,rows:readonly MaintenanceTransaction[]){
 assertBulkDeletePlan(plan);
 const byId=uniqueRows(rows);
 if(byId.size!==plan.records.length)throw Error(BULK_DELETE_STALE);
 for(const expected of plan.records){
  const live=byId.get(expected.id);
  if(!live||live.memberId!==expected.memberId||snapshot(live).fingerprint!==expected.fingerprint)throw Error(BULK_DELETE_STALE);
 }
 for(const id of plan.selected){
  const row=byId.get(id)!;assertOrdinaryRaw(row);
  if(plan.mode==='period'&&selectTransactionPeriod([row],plan.range!.start,plan.range!.end).selected.length!==1)throw Error(BULK_DELETE_STALE);
 }
 for(const relation of plan.relations){
  const selected=byId.get(relation.selectedId)!,witness=byId.get(relation.witnessId)!,anchor=byId.get(relation.anchorId)!;
  if(!matches(selected,witness)||anchor.id!==selected.id&&!matches(anchor,selected)||anchor.id!==witness.id&&!matches(anchor,witness))throw Error(BULK_DELETE_WITNESS);
 }
}
