import type { Category, LearnedRule, Transaction } from '../types';
import {isCategoryForType} from './categoryCatalog.ts';
import {isSavingsTransfer} from './savingsSync.ts';
import {learnedRuleChangesSavings} from './importSafety.ts';

export type LearnedRuleScope={familyId:string;uid:string;memberId:string;policy:'family'|'personal';displayScope:'all'|'own'};
export type LearnedRuleApplication=LearnedRuleScope&{rule:LearnedRule;candidateIds:readonly string[]};
export type LearnedRulePatch={category?:string;note?:string;subcategory?:string|null};
export type LearnedRuleDecision={status:'unchanged'|'skipped'|'missing'}|{status:'changed';patch:LearnedRulePatch};
export type LearnedRuleResult={changed:number;unchanged:number;missing:number;skipped:number;denied:number;unprocessed:number};
export const emptyLearnedRuleResult=():LearnedRuleResult=>({changed:0,unchanged:0,missing:0,skipped:0,denied:0,unprocessed:0});
export const validLearnedRuleId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=1500&&!v.includes('/')&&v!=='.'&&v!=='..';
export function assertLearnedRuleScope(input:LearnedRuleScope,uid:string|undefined,family:{members?:unknown;budgetPolicy?:unknown}|undefined,profile:{userId?:unknown}|undefined){
 if(!validLearnedRuleId(input.familyId)||!validLearnedRuleId(input.uid)||!validLearnedRuleId(input.memberId)||uid!==input.uid||!['family','personal'].includes(input.policy)||!['all','own'].includes(input.displayScope)||input.policy==='personal'&&input.displayScope!=='own'||!Array.isArray(family?.members)||!family.members.includes(uid)||(family.budgetPolicy??'family')!==input.policy||profile?.userId!==uid)throw new Error('Область бюджета изменилась.');
}
export function assertLearnedRule(rule:LearnedRule){
 if(!validLearnedRuleId(rule.id)||!validLearnedRuleId(rule.categoryId)||typeof rule.keyword!=='string'||!rule.keyword.trim()||rule.keyword.length>500||rule.cleanName!==undefined&&(typeof rule.cleanName!=='string'||rule.cleanName.length>500))throw new Error('Некорректное правило категории.');
}
export function learnedRuleCandidateIds(rows:readonly Transaction[],rule:LearnedRule,scope:Pick<LearnedRuleScope,'displayScope'|'memberId'>):string[]{
 const keyword=rule.keyword.trim().toLowerCase();if(!keyword)return [];
 return [...new Set(rows.filter(row=>validLearnedRuleId(row.id)&&row.memberId&&(scope.displayScope==='all'||row.memberId===scope.memberId)&&typeof (row.rawNote||row.note)==='string'&&(row.rawNote||row.note).toLowerCase().includes(keyword)).map(row=>row.id))];
}
export function planLearnedRuleRow(current:Transaction|null,rule:LearnedRule,categories:readonly Category[],scope:Pick<LearnedRuleScope,'displayScope'|'memberId'>):LearnedRuleDecision{
 if(!current)return {status:'missing'};
 if(!current.memberId||scope.displayScope==='own'&&current.memberId!==scope.memberId)return {status:'skipped'};
 const raw=current.rawNote||current.note;
 if(typeof raw!=='string'||!raw.toLowerCase().includes(rule.keyword.trim().toLowerCase())||!isCategoryForType(rule.categoryId,categories,current.type))return {status:'unchanged'};
 const category=categories.find(c=>c.id===rule.categoryId)!;
 const after={...current,category:rule.categoryId,note:rule.cleanName||current.note,subcategory:category.parentId?category.label:undefined};
 // A user only asked to remember a category rule; no silent mutation of
 // protected transfers, goal/project relationships, or explicit payment links.
 if(isSavingsTransfer(current)||isSavingsTransfer(after)||learnedRuleChangesSavings(current,after)||current.linkedGoalId||current.linkedExpenseId||current.linkedDebtId||current.projectId||current.externalSavingsConfirmed===true||current.savingsAccountScope!==undefined)return {status:'skipped'};
 const patch:LearnedRulePatch={};
 if(current.category!==after.category)patch.category=after.category;
 if(current.note!==after.note)patch.note=after.note;
 if(current.subcategory!==after.subcategory)patch.subcategory=after.subcategory??null;
 return Object.keys(patch).length?{status:'changed',patch}:{status:'unchanged'};
}
