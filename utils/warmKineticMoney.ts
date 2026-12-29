import {cents,money} from './budgetFinancialMath.ts';

/** Accept exact ruble input; no implicit clamping or per-frame re-rounding. */
export function parseWarmMonthlyTarget(raw:string):number|null{
  const text=raw.trim();
  if(text.length>32||!/^\d+(?:[.,]\d{1,2})?$/.test(text))return null;
  const [whole,fraction='']=text.replace(',','.').split('.');
  const exact=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
  if(exact>BigInt(Number.MAX_SAFE_INTEGER))return null;
  const amount=money(Number(exact));
  return cents(amount)===Number(exact)?amount:null;
}

/** The existing household-personal provider maps targetMonthlyBudget itself.
 * Shared-policy personal display is distinct and must explicitly use personalMonthlyBudget.
 * A family user's personal-history filter is not authorization to edit the family target. */
export function warmMonthlyTargetPatch(amount:number,mode:{householdPersonal:boolean;personalDisplayOnly:boolean;budgetMode:'family'|'personal'}):{targetMonthlyBudget:number}|{personalMonthlyBudget:number}|null{
  if(amount<0||!Number.isFinite(amount)||!Number.isSafeInteger(cents(amount))||money(cents(amount))!==amount)return null;
  if(mode.householdPersonal)return {targetMonthlyBudget:amount};
  if(mode.personalDisplayOnly)return {personalMonthlyBudget:amount};
  if(mode.budgetMode==='family')return {targetMonthlyBudget:amount};
  return null;
}

/** Preserve existing Russian formatter output. Group keys follow significance
 * from the right so 999 -> 1 000 keeps the comparable three digit components. */
export function rollingMoneyGroups(formatted:string):Array<{key:string;tokens:Array<{key:string;char:string;digit:boolean;delay:number}>}>{
  const groups=formatted.split(/\s+/u), allDigits=Array.from(formatted).filter(ch=>/\d/u.test(ch)).length;
  let index=0,wholeRemaining=Array.from(formatted.split(',')[0]).filter(ch=>/\d/u.test(ch)).length;
  let fractionIndex=-1;
  return groups.map((group,i)=>({key:'group-'+(groups.length-1-i),tokens:Array.from(group).map((char,j)=>{
    if(char===','){fractionIndex=0;return {key:'decimal',char,digit:false,delay:0};}
    const digit=/^\d$/u.test(char);
    if(!digit)return {key:'symbol-'+j,char,digit:false,delay:0};
    const key=fractionIndex<0?'whole-'+(--wholeRemaining):'fraction-'+(fractionIndex++);
    const delay=(allDigits-1-index++)*22;
    return {key,char,digit:true,delay};
  })}));
}
