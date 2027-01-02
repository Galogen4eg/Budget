import type { Transaction } from '../types';

type AlfaCandidate = Pick<Transaction, 'id' | 'date' | 'amount' | 'type' | 'note' | 'rawNote'> & Partial<Pick<Transaction, 'memberId'>>;

function equalKopecks(a: number, b: number): boolean {
  const left = Math.round(a * 100), right = Math.round(b * 100);
  return Number.isSafeInteger(left) && Number.isSafeInteger(right) && left === right
    && Math.abs(a * 100 - left) <= 0.000001 && Math.abs(b * 100 - right) <= 0.000001;
}
function equalNonemptyText(a: string | undefined, b: string | undefined): boolean {
  return typeof a==='string' && typeof b==='string' && Boolean(a.trim()) && a===b;
}

/**
 * Bank-issued stable IDs are authoritative. Approximate matching is retained
 * only for older/manual transactions without the stable Alfa ID, so two real
 * purchases with identical merchant, amount and timestamp aren't discarded.
 */
export function isAlfaOperationDuplicate(
  existing: readonly AlfaCandidate[],
  incoming: AlfaCandidate
): boolean {
  return existing.some(saved => {
    if (saved.id === incoming.id) return true;
    if (saved.id.startsWith('alfa_') && incoming.id.startsWith('alfa_')) {
      return false;
    }
    // Known different owners cannot be matched by an approximate fingerprint.
    if (saved.memberId && incoming.memberId && saved.memberId !== incoming.memberId) return false;
    const existingTime = new Date(saved.date).getTime();
    const incomingTime = new Date(incoming.date).getTime();
    return Number.isFinite(existingTime) && Number.isFinite(incomingTime)
      && Math.abs(existingTime - incomingTime) < 2000
      && equalKopecks(saved.amount, incoming.amount)
      && saved.type === incoming.type
      && (equalNonemptyText(saved.rawNote, incoming.rawNote) || equalNonemptyText(saved.note, incoming.note));
  });
}

/** Bank IDs use constant-time lookup. Legacy matches preserve the old predicate. */
export function createAlfaDuplicateLookup(existing:readonly AlfaCandidate[]){
 const ids=new Set(existing.map(row=>row.id));
 const bySecond=new Map<number,AlfaCandidate[]>();
 for(const row of existing){
  if(row.id.startsWith('alfa_'))continue;
  const time=new Date(row.date).getTime();if(!Number.isFinite(time))continue;
  const second=Math.floor(time/1000);
  const bucket=bySecond.get(second);
  if(bucket)bucket.push(row);else bySecond.set(second,[row]);
 }
 return (incoming:AlfaCandidate)=>{
  if(ids.has(incoming.id))return true;
  if(!incoming.id.startsWith('alfa_'))return isAlfaOperationDuplicate(existing,incoming);
  const second=Math.floor(new Date(incoming.date).getTime()/1000);
  if(!Number.isFinite(second))return false;
  for(let offset=-2;offset<=2;offset++)if(isAlfaOperationDuplicate(bySecond.get(second+offset)??[],incoming))return true;
  return false;
 };
}

/** Classify the entire statement before eliminating any row. A legacy record
 * is not a bank ID and can account for at most one otherwise unmatched row. */
export function planAlfaDuplicates(incoming:readonly AlfaCandidate[],saved:readonly AlfaCandidate[]){
 const savedIds=new Set(saved.map(r=>r.id));
 const exact=new Set(incoming.filter(r=>savedIds.has(r.id)).map(r=>r.id));
 const legacy=new Set<string>(), ambiguous=new Set<string>();
 const historic=saved.filter(r=>!r.id.startsWith('alfa_'));
 if(!historic.length)return {exact,legacy,ambiguous};
 const unmatched=incoming.filter(r=>!exact.has(r.id));
 type Point={time:number,row:AlfaCandidate};
 // At most two distinct witnesses are needed to prove ambiguity in either
 // direction; indexed time ranges avoid Cartesian scans on large equal groups.
 function keys(row:AlfaCandidate,scopes:(string|null)[]){
  if(typeof row.amount!=='number'||!Number.isFinite(row.amount))return [];
  const cents=Math.round(row.amount*100);
  if(!Number.isSafeInteger(cents)||!equalKopecks(row.amount,row.amount))return [];
  const result:string[]=[];
  for(const scope of scopes)for(const field of ['rawNote','note'] as const){
   const value=row[field];if(typeof value==='string'&&value.trim())result.push(JSON.stringify([row.type,cents,scope,field,value]));
  }
  return result;
 }
 function index(rows:readonly AlfaCandidate[]){
  const buckets=new Map<string,Point[]>();
  for(const row of rows){
   const time=Date.parse(row.date);if(!Number.isFinite(time))continue;
   for(const k of keys(row,[row.memberId||'',null])){
    let list=buckets.get(k);if(!list)buckets.set(k,list=[]);list.push({time,row});
   }
  }
  for(const list of buckets.values())list.sort((a,b)=>a.time-b.time);
  return (row:AlfaCandidate)=>{
   const at=Date.parse(row.date),res=new Map<string,AlfaCandidate>();
   if(!Number.isFinite(at))return [];
   for(const k of keys(row,row.memberId?[row.memberId,'']:[null])){
    const list=buckets.get(k);if(!list)continue;
    let lo=0,hi=list.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(list[mid].time<=at-2000)lo=mid+1;else hi=mid;}
    for(let i=lo;i<list.length&&list[i].time<at+2000;i++){
     res.set(list[i].row.id,list[i].row);if(res.size===2)return [...res.values()];
    }
   }
   return [...res.values()];
  };
 }
 const lookup=index(historic),reverse=index(unmatched);
 for(const row of unmatched){
  const witnesses=lookup(row);if(!witnesses.length)continue;
  const one=witnesses[0];
  if(witnesses.length===1&&row.memberId&&row.memberId===one.memberId&&reverse(one).length===1)legacy.add(row.id);
  else ambiguous.add(row.id);
 }
 return {exact,legacy,ambiguous};
}

/**
 * Server checks still decide existing/queued/unverified. Ambiguous business
 * evidence may neither stage a financial row nor satisfy a whole-file ACK.
 */
export function admitAlfaReviewRows<T extends AlfaCandidate,P extends {row:T}>(rows:readonly T[],saved:readonly AlfaCandidate[],plan:readonly P[],formatBlockedIds:ReadonlySet<string>){
 const duplicates=planAlfaDuplicates(rows,saved),blockedIds=new Set(formatBlockedIds);
 for(const id of duplicates.ambiguous)blockedIds.add(id);
 const duplicate=(row:T)=>duplicates.exact.has(row.id)||duplicates.legacy.has(row.id);
 const candidates=plan.filter(({row})=>!blockedIds.has(row.id)&&!duplicate(row));
 return {candidates,allowed:rows.filter(r=>!blockedIds.has(r.id)),blockedIds};
}

export class AlfaLegacyReviewError extends Error{
 constructor(){super('В истории появились возможные повторы. Откройте XLSX заново для сверки.');this.name='AlfaLegacyReviewError';}
}
