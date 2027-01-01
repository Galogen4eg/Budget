/** A late ACK may discard only its own pending transition. */
export function removeExactShoppingTransition<T>(entries:Map<string,T>,id:string,expected?:T):T|undefined{
 const entry=entries.get(id);
 if(!entry||expected&&entry!==expected)return undefined;
 entries.delete(id);
 return entry;
}
