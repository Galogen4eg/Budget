import type {Transaction} from '../types';

export type MaintenanceTransaction={id:string;memberId?:string;date?:unknown;[key:string]:unknown};
type LocalSnapshot={rows:MaintenanceTransaction[];normalized:Transaction[]};

// Preserve the original local payload on hydration/reload. A deliberately
// changed local field is reflected, but normalization alone is never a write
// to the maintenance source. Existing normalized ledger remains unchanged.
export function reconcileLocalMaintenanceRows(source:LocalSnapshot,current:readonly Transaction[]):MaintenanceTransaction[]{
 const byObject=new Map(source.normalized.map((row,index)=>[row,source.rows[index]]));
 const originals=new Map(source.normalized.map((row,index)=>[row.id,{row,raw:source.rows[index]}]));
 return current.map(row=>{
  if(byObject.has(row))return byObject.get(row)!;
  const original=originals.get(row.id);
  if(!original||!original.raw)return {...row};
  if(original.row===row)return original.raw;
  const raw={...original.raw};
  const before=original.row as unknown as Record<string,unknown>,after=row as unknown as Record<string,unknown>;
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
   if(Object.is(before[key],after[key])||JSON.stringify(before[key])===JSON.stringify(after[key]))continue;
   if(Object.hasOwn(after,key))raw[key]=after[key];else delete raw[key];
  }
  return raw;
 });
}
export function maintenanceRowsForScope(input:{snapshot:{scope:string;rows:MaintenanceTransaction[]}|null;scope:string;confirmed:boolean;personal:boolean;ownerId?:string}):{ready:boolean;rows:MaintenanceTransaction[]}{
 if(!input.confirmed||!input.snapshot||input.snapshot.scope!==input.scope||input.personal&&!input.ownerId)return {ready:false,rows:[]};
 return {ready:true,rows:input.personal?input.snapshot.rows.filter(row=>row?.memberId===input.ownerId):input.snapshot.rows};
}
