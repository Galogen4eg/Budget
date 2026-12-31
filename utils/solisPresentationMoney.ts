import type {SavingsAccountProjection} from './savingsAccount.ts';
/** A view label, not a balance calculation. Respect every authoritative state. */
export function solisSavingsLabel(projection:SavingsAccountProjection,privacy:boolean,format:(value:number)=>string){
 if(privacy)return '••••••';
 if(projection.status==='unset')return 'Не настроен';
 if(projection.status==='notStarted')return 'Счёт ещё не открыт';
 if(projection.balance===null)return 'Нужна сверка';
 return format(projection.balance)+' ₽';
}
