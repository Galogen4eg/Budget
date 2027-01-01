import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../components/TerraBudget.tsx',import.meta.url),'utf8');
const stylesheet=readFileSync(new URL('../public/terra-ui.css',import.meta.url),'utf8');
const check=(source,stylesheet)=>{
 const mobile=source.slice(source.indexOf('data-testid="budget-metrics-mobile"'),source.indexOf("{renderBudgetBlocks('mobile'"));
 const memberClass=source.match(/<select aria-label="Участник бюджета"[\s\S]*?className="([^"]+)"/)?.[1]||'';
 const desktop=source.slice(source.indexOf('data-testid="budget-desktop-toolbar"'),source.indexOf('data-testid="budget-metrics-desktop"'));
 return [
 ['mobile member filter is inside summary before amounts',mobile.includes('renderMemberFilter()')&&mobile.indexOf('renderMemberFilter()')<mobile.indexOf('family-daily-limit-mobile')],
 ['desktop uses same filter',desktop.includes('renderMemberFilter()')],
 ['only one member filter definition',(source.match(/aria-label="Участник бюджета"/g)||[]).length===1],
 ['monthly scope explicitly presented',source.includes('data-testid="budget-month-scope"')&&source.includes('selectedMemberName')],
 ['family calculations remain separate',source.includes('monthlyMoneyTotals(actualMonthTransactions)')&&source.includes('monthTransactions: familyMonthTransactions')],
 ['summary monetary layout wraps rows rather than splitting digits',stylesheet.includes('.terra-budget-month-scope')&&stylesheet.includes('overflow-wrap:normal')&&source.includes('terra-budget-money')],
 ['privacy unchanged in summary',source.includes("settings.privacyMode ? '•••' : <NoOrphanMoney formatted={formatBudgetMoney(monthIncome)}/>")],
 ['compact mobile controls preserve visible monthly scope and touch targets',source.includes('const canSelectMember=!personalOnly&&members.length>1')&&source.includes('renderMemberFilter=()=>canSelectMember?')&&source.includes('terra-budget-month-heading')&&memberClass.includes('min-h-[44px]')&&memberClass.includes('min-w-[44px]')],
 ['reduced motion on shared selection',memberClass.includes('motion-reduce:transition-none')&&stylesheet.includes('.terra-editorial-member select{transition:none;}')]
 ];
};
for(const [name,pass] of check(source,stylesheet))test(name,()=>assert.ok(pass));
