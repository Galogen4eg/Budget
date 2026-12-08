type StorageLike=Pick<Storage,'getItem'|'setItem'>;
const namespace='budget.wallet-pins.v1:';

export function walletPinKey(userId:string|undefined,familyId:string|null,isOfflineMode:boolean):string|null{
 if(userId&&familyId)return namespace+JSON.stringify([userId,familyId]);
 return isOfflineMode?namespace+'demo':null;
}

export function readWalletPins(storage:StorageLike|null,key:string|null):string[]{
 if(!key)return [];
 try{
  const raw=storage?.getItem(key);
  if(!raw||raw.length>65536)return [];
  const parsed:unknown=JSON.parse(raw);
  return Array.isArray(parsed)?[...new Set(parsed.filter((v):v is string=>typeof v==='string'&&v.length>0&&v.length<=250))]:[];
 }catch{return [];}
}

export function writeWalletPins(storage:StorageLike|null,key:string|null,ids:readonly string[]):boolean{
 if(!key||!storage)return false;
 try{storage.setItem(key,JSON.stringify(ids));return true;}catch{return false;}
}

export function orderWalletPins<T extends {id:string}>(cards:readonly T[],ids:readonly string[]):T[]{
 const pinned=new Set(ids);
 return [...cards.filter(c=>pinned.has(c.id)),...cards.filter(c=>!pinned.has(c.id))];
}
