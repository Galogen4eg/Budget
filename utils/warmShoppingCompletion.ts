import type {ShoppingItem} from '../types.ts';
/** Compare only completion semantics; quantity/assignee and other fields are never replaced. */
export function planShoppingCompletion(current:ShoppingItem,expected:ShoppingItem,target:boolean,stamp:number){
 if(current.id!==expected.id)throw new Error('Товар больше недоступен.');
 const completed=Boolean(current.completed),before=Boolean(expected.completed);
 if(completed===target)return {changed:false,completed,completedAt:current.completedAt??null};
 if(completed!==before||(current.completedAt??null)!==(expected.completedAt??null))throw new Error('Статус изменился на другом устройстве. Повторите действие.');
 return {changed:true,completed:target,completedAt:target?stamp:null};
}

/** Only form fields intentionally changed relative to the opening snapshot are eligible to write. */
export function planShoppingEdit(current:ShoppingItem,expected:ShoppingItem,proposed:ShoppingItem):Partial<ShoppingItem>{
 if(current.id!==expected.id||proposed.id!==expected.id)throw new Error('Товар больше недоступен.');
 const norm=(value:ShoppingItem,key:'title'|'amount'|'unit'|'category'|'priority'|'memberId')=>{
  if(key==='amount'){const n=Number(String(value.amount||'1').replace(',','.'));return Number.isFinite(n)&&n>0?String(n):'1';}
  if(key==='unit')return value.unit||'шт';if(key==='category')return value.category||'dairy';if(key==='priority')return value.priority||'medium';return value[key]||'';
 };
 const patch:Partial<ShoppingItem>={};
 const groups=[['title'],['amount','unit'],['category'],['priority'],['memberId']] as const;
 for(const group of groups){
  if(group.every(k=>norm(expected,k)===norm(proposed,k)))continue;
  if(group.every(k=>norm(current,k)===norm(proposed,k)))continue;
  if(group.some(k=>norm(current,k)!==norm(expected,k)))throw new Error('Товар изменился на другом устройстве. Откройте редактор заново.');
  for(const key of group)Object.assign(patch,{[key]:norm(proposed,key)});
 }
 return patch;
}
