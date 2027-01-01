import type {Category} from '../types';
export function categoryMutationKey(familyId:string|null,uid:string|undefined,category:Category):string{
 return JSON.stringify([familyId,uid??null,category.parentId??'',category.transactionType??'expense',category.label.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU')]);
}
/** A retry cannot claim a different not-yet-persisted ID for the same category. */
export function beginCategoryWrite(pending:Set<string>,key:string,categoryId:string,acknowledgedId:string|undefined):()=>void{
 if(pending.has(key)||acknowledgedId&&acknowledgedId!==categoryId)throw new Error('Такая категория уже сохраняется или существует.');
 pending.add(key);return()=>pending.delete(key);
}
