export type ManualReserveScope='shared'|'personal';
export type ManualReserveSnapshot={token:string;scope:ManualReserveScope;expected:unknown};
export function manualReserveKey(scope:ManualReserveScope){return scope==='personal'?'personalManualReservedAmount':'manualReservedAmount';}
/** Existing absent reserve default is zero in both settings projections. */
export function manualReserveExpected(value:unknown):unknown{return value===undefined?0:value;}
export function validManualReserveWrite(value:unknown):value is number{
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return false;
 const cents=Math.round(value*100);
 return Number.isSafeInteger(cents)&&value===cents/100;
}
export function assertManualReserveUnchanged(stored:unknown,expected:unknown){
 if(!Object.is(manualReserveExpected(stored),manualReserveExpected(expected)))throw new Error('Ручной резерв изменён в другой сессии. Проверьте сохранённую сумму.');
}
export function sameManualReserveSnapshot(a:ManualReserveSnapshot|undefined,b:ManualReserveSnapshot|undefined):boolean{
 return !a||!b?a===b:a.token===b.token&&a.scope===b.scope&&Object.is(a.expected,b.expected);
}
