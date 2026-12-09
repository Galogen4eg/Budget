import {budgetTransactionMonth,parseBudgetTransactionDate,isSavingsAccountTransfer} from './budgetFinancialMath.ts';

export function moneyPilotEnabled(available:boolean,search:string):boolean {
  return available && new URLSearchParams(search).get('money')==='1';
}

export function moneyMonthRows<T extends {date:string}>(rows:readonly T[],month:Date):T[]{
  const key=String(month.getFullYear())+'-'+String(month.getMonth()+1).padStart(2,'0');
  return rows.filter(row=>budgetTransactionMonth(row.date)===key)
    .sort((a,b)=>parseBudgetTransactionDate(b.date).getTime()-parseBudgetTransactionDate(a.date).getTime());
}

export type MoneyJournalType='all'|'expense'|'income'|'transfer';
type JournalRow={type:string;note?:string;rawNote?:string;payee?:string;category:string;subcategory?:string;memberId:string;savingsAccountScope?:unknown};

export function moneyJournalRows<T extends JournalRow>(rows:readonly T[],type:MoneyJournalType,search:string,categories:readonly {id:string;label:string}[],members:readonly {id:string;name:string}[]):T[]{
  const categoryNames=new Map(categories.map(c=>[c.id,c.label]));
  const memberNames=new Map(members.map(m=>[m.id,m.name]));
  const normalize=(value:string)=>value.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').trim();
  const words=normalize(search).split(/\s+/).filter(Boolean);
  return rows.filter(row=>{
    const kind=isSavingsAccountTransfer(row)?'transfer':row.type;
    if(type!=='all'&&type!==kind)return false;
    const haystack=normalize([row.note,row.rawNote,row.payee,categoryNames.get(row.category),categoryNames.get(row.subcategory??''),memberNames.get(row.memberId)].filter(Boolean).join(' '));
    return words.every(word=>haystack.includes(word));
  });
}

/** Presentation routes, not financial sources or stored preferences. */
export type MoneyView='money'|'journal'|'accounts'|'goals'|'debts';
export type MoneyBudgetArea='plan'|'calendar'|'payments'|'reports';
export const MONEY_BUDGET_TITLES:Record<MoneyBudgetArea,string>={plan:'План месяца',calendar:'Календарь расходов',payments:'Обязательные платежи',reports:'Аналитика расходов'};
