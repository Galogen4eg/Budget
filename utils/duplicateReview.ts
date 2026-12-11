import type { Transaction } from '../types';
import {isAlfaFormatConflict} from './alfaFormatConflicts.ts';

type Candidate = Pick<Transaction,'id'|'date'|'amount'|'type'|'note'|'rawNote'|'memberId'>;
const stableAlfaId=(id:string)=>/^alfa_[a-f0-9]{40}$/i.test(id);
const clean=(value?:string)=>(value||'').trim().toLocaleLowerCase('ru-RU');
/** Candidate ONLY: never proof of duplication or permission to delete. */
export function isPotentialDuplicate(left:Candidate,right:Candidate):boolean{
  if(left.id===right.id)return false;
  // Household members can make indistinguishable purchases; never suggest
  // deleting one person's transaction as a duplicate of another's.
  if(!left.memberId?.trim()||!right.memberId?.trim()||left.memberId!==right.memberId)return false;
  // Stable IDs are hashes of mutable export fields, not immutable bank IDs.
  // Only the observed cross-format signature opens MANUAL review; identical
  // same-format purchases remain distinct, with no automatic deletion.
  if(stableAlfaId(left.id)&&stableAlfaId(right.id))return isAlfaFormatConflict(left,right);
  const a=new Date(left.date).getTime(),b=new Date(right.date).getTime();
  if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>86400000)return false;
  if(Math.round(left.amount*100)!==Math.round(right.amount*100)||left.type!==right.type)return false;
  const note1=clean(left.note),note2=clean(right.note);
  const raw1=clean(left.rawNote),raw2=clean(right.rawNote);
  return Boolean((note1&&note1===note2)||(raw1&&raw1===raw2));
}

/** Never delete every row of a group or a stale/out-of-review selection. */
export function isDuplicateSelectionSafe(groups:readonly {items:readonly {id:string}[]}[],selected:ReadonlySet<string>):boolean{
  const available=new Set(groups.flatMap(group=>group.items.map(item=>item.id)));
  for(const id of selected)if(!available.has(id))return false;
  return groups.every(group=>group.items.some(item=>!selected.has(item.id)));
}
