/** A one-key category limit edit: a missing key differs from any recorded value. */
export type CategoryLimitEntry={exists:boolean;value?:unknown};
export type CategoryLimitScope='shared'|'personal';
export function categoryLimitKey(scope:CategoryLimitScope){return scope==='personal'?'personalCategoryBudgets':'categoryBudgets';}
export function categoryLimitEntry(map:unknown,id:string):CategoryLimitEntry{
 if(map==null)return {exists:false};
 if(typeof map!=='object'||Array.isArray(map))throw new Error('Сохранённые лимиты имеют неверный формат.');
 return Object.prototype.hasOwnProperty.call(map,id)?{exists:true,value:(map as Record<string,unknown>)[id]}:{exists:false};
}
export function assertCategoryLimitUnchanged(map:unknown,id:string,expected:CategoryLimitEntry){
 const current=categoryLimitEntry(map,id);
 if(current.exists!==expected.exists||current.exists&&!Object.is(current.value,expected.value))throw new Error('Лимит изменён в другой сессии. Проверьте обновлённое значение.');
}
export function replaceCategoryLimit(map:Record<string,number>|undefined,id:string,next:number|null){
 const result={...map};
 if(next===null)delete result[id];else Object.defineProperty(result,id,{value:next,enumerable:true,writable:true,configurable:true});
 return result;
}

/** Writes accept positive whole kopecks, never a silently rounded amount. */
export function validCategoryLimitWrite(value:unknown):value is number{
 if(typeof value!=='number'||!Number.isFinite(value)||value<0.01)return false;
 const kopecks=Math.round(value*100);
 return Number.isSafeInteger(kopecks)&&kopecks>0&&value===kopecks/100;
}
export function assertCategoryDeletionWithoutLimit(shared:unknown,own:unknown,id:string){
 if(categoryLimitEntry(shared,id).exists||categoryLimitEntry(own,id).exists)throw new Error('Сначала удалите лимит этой категории.');
}
