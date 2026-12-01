import type { Transaction } from '../types';

type AlfaCandidate = Pick<Transaction, 'id' | 'date' | 'amount' | 'type' | 'note' | 'rawNote'> & Partial<Pick<Transaction, 'memberId'>>;

function equalKopecks(a: number, b: number): boolean {
  const left = Math.round(a * 100), right = Math.round(b * 100);
  return Number.isSafeInteger(left) && Number.isSafeInteger(right) && left === right
    && Math.abs(a * 100 - left) <= 0.000001 && Math.abs(b * 100 - right) <= 0.000001;
}
function equalNonemptyText(a: string | undefined, b: string | undefined): boolean {
  return Boolean(a?.trim()) && a === b;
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
