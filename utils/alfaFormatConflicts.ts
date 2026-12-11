import type {Transaction} from '../types';

type BankRow = Pick<Transaction,'id'|'date'|'amount'|'type'|'rawNote'|'memberId'>;
const stableId=(id:string)=>/^alfa_[a-f0-9]{40}$/i.test(id);
const normalize=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/[^\p{L}\p{N}]/gu,'');
function description(raw?:string){
  // Alfa export has been observed to change the city/merchant separator and
  // expand previously truncated merchant descriptions. Never compare edited note.
  const m=raw?.trim().match(/^([^/\\]+)([/\\])(.+)$/u);
  if(!m)return null;
  const city=normalize(m[1]),merchant=normalize(m[3]);
  return city&&merchant?{city,separator:m[2],merchant}:null;
}
function key(row:BankRow){
  const time=Date.parse(row.date),cents=Math.round(row.amount*100);
  if(!stableId(row.id)||!row.memberId?.trim()||!Number.isFinite(time)||
    !Number.isSafeInteger(cents)||cents<=0||Math.abs(row.amount*100-cents)>0.000001)return null;
  return JSON.stringify([row.memberId,time,cents,row.type]);
}
/** A conservative REVIEW candidate, never proof of equality or authority to delete. */
export function isAlfaFormatConflict(left:BankRow,right:BankRow):boolean{
  if(left.id===right.id)return false;
  const k=key(left);
  if(k===null||k!==key(right))return false;
  const a=description(left.rawNote),b=description(right.rawNote);
  if(!a||!b||a.city!==b.city||a.separator===b.separator)return false;
  if(a.merchant===b.merchant)return true;
  const [short,long]=a.merchant.length<=b.merchant.length?[a.merchant,b.merchant]:[b.merchant,a.merchant];
  // Truncation is only a candidate. Do not conflate unrelated outlets.
  return short.length>=12&&long.length-short.length<=12&&long.startsWith(short);
}
/** Ignore exact IDs and every saved row already represented in this statement.
 * Distinct purchases present in the same XLSX must not cancel each other.
 * Unmatched cross-format rows are ambiguous and must be reconciled before writes.
 */
export function findAlfaFormatConflicts(incoming:readonly BankRow[],existing:readonly BankRow[]){
  const incomingIds=new Set(incoming.map(row=>row.id)),savedIds=new Set(existing.map(row=>row.id));
  const byKey=new Map<string,BankRow[]>();
  for(const row of existing){
    if(incomingIds.has(row.id))continue;
    const k=key(row);if(k===null)continue;
    const list=byKey.get(k);if(list)list.push(row);else byKey.set(k,[row]);
  }
  return incoming.flatMap(row=>{
    if(savedIds.has(row.id))return [];
    const k=key(row);if(k===null)return [];
    const matches=(byKey.get(k)??[]).filter(saved=>isAlfaFormatConflict(saved,row));
    return matches.length?[{incomingId:row.id,existingIds:matches.map(saved=>saved.id)}]:[];
  });
}
/** Keep unrelated new operations importable; conflicts are not acknowledged.
 * Preserve exact occurrence IDs, even when the descriptions are identical. */
export function partitionAlfaFormatConflicts<T extends BankRow>(incoming:readonly T[],existing:readonly BankRow[]){
  const conflicts=findAlfaFormatConflicts(incoming,existing);
  const blockedIds=new Set(conflicts.map(conflict=>conflict.incomingId));
  return {allowed:incoming.filter(row=>!blockedIds.has(row.id)),blockedIds,conflicts};
}
export class AlfaFormatConflictError extends Error{
  readonly count:number;
  constructor(count:number){
    super('Возможные повторы из-за изменения банковского описания: '+count+'. Запись остановлена, сверьте выписку с историей.');
    this.name='AlfaFormatConflictError';
    this.count=count;
  }
}
export function assertNoAlfaFormatConflicts(incoming:readonly BankRow[],existing:readonly BankRow[]){
  const conflicts=findAlfaFormatConflicts(incoming,existing);
  if(conflicts.length)throw new AlfaFormatConflictError(conflicts.length);
}
