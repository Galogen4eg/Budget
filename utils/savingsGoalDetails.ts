import type { SavingsGoal } from '../types';

export function savingsGoalDetailsPatch(original:SavingsGoal,draft:SavingsGoal,server:SavingsGoal){
 if(original.id!==draft.id||original.id!==server.id||original.memberId!==server.memberId)throw new Error('Цель изменилась. Откройте её заново.');
 const target=Math.round(draft.targetAmount*100),requested=Math.round(draft.currentAmount*100),previous=Math.round(original.currentAmount*100),actual=Math.round(server.currentAmount*100);
 if(!draft.title.trim()||!Number.isSafeInteger(target)||target<=0||!Number.isSafeInteger(requested)||requested<0||!Number.isSafeInteger(actual))throw new Error('Проверьте название и суммы цели');
 if(requested!==previous&&actual!==previous)throw new Error('Сумма накоплений изменилась. Откройте цель заново.');
 return {title:draft.title.trim(),targetAmount:target/100,icon:draft.icon,color:draft.color,...(requested!==previous?{currentAmount:requested/100}:{})};
}
