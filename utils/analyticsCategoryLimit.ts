import {cents,money} from './budgetFinancialMath.ts';

type LimitScope={
 categoryId:string|null;
 categories:readonly {id:string}[];
 budgets?:Readonly<Record<string,number>>;
 month?:Date;
 selectedDate?:Date|null;
 merchantName?:string;
 payeeFilter:string|null;
 matchesBudgetScope:boolean;
};

/** A monthly category limit is meaningful only for the complete matching ledger and category. */
export function resolveAnalyticsCategoryLimit(scope:LimitScope):{applicable:boolean;limit:number|null}{
 const {categoryId,categories,budgets,month,selectedDate,merchantName,payeeFilter,matchesBudgetScope}=scope;
 if(!matchesBudgetScope||!month||!Number.isFinite(month.getTime())||selectedDate||merchantName||payeeFilter!==null||!categoryId||categoryId==='uncategorized'||!categories.some(c=>c.id===categoryId))return {applicable:false,limit:null};
 const raw=budgets?.[categoryId];
 const value=typeof raw==='number'&&Number.isFinite(raw)&&Number.isSafeInteger(cents(raw))&&cents(raw)>0?money(cents(raw)):null;
 return {applicable:true,limit:value};
}
