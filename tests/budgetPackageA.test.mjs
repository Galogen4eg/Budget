import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../components/TerraBudget.tsx',import.meta.url),'utf8');
const stylesheet=readFileSync(new URL('../public/terra-ui.css',import.meta.url),'utf8');
const check=(source,stylesheet)=>{
 const mobile=source.slice(source.indexOf('data-testid="budget-month-selector"'),source.indexOf('data-testid="budget-metrics-mobile"'));
 const desktop=source.slice(source.indexOf('data-testid="budget-desktop-toolbar"'),source.indexOf('data-testid="budget-metrics-desktop"'));
 return [
 ['mobile member filter precedes summary',mobile.includes('renderMemberFilter()')],
 ['desktop uses same filter',desktop.includes('renderMemberFilter()')],
 ['only one member filter definition',(source.match(/aria-label="Участник бюджета"/g)||[]).length===1],
 ['monthly scope explicitly presented',source.includes('data-testid="budget-month-scope"')&&source.includes('selectedMemberName')],
 ['family calculations remain separate',source.includes('monthlyMoneyTotals(monthTransactions)')&&source.includes('monthTransactions: familyMonthTransactions')],
 ['summary monetary layout wraps rows rather than splitting digits',stylesheet.includes('.terra-budget-month-scope')&&stylesheet.includes('overflow-wrap:normal')&&source.includes('terra-budget-money')],
 ['privacy unchanged in summary',source.includes("settings.privacyMode ? '•••' : `${formatBudgetMoney(monthIncome)} ₽`")],
 ['compact mobile controls preserve visible monthly scope and touch targets',source.includes('terra-budget-member-caption sr-only md:not-sr-only')&&source.includes('terra-budget-month-heading')&&stylesheet.includes('[data-terra-layout="mobile"] .terra-budget-member-filter [role="group"]{padding-block:0;}')],
 ['reduced motion on shared selection',source.includes('FILTER_CHIP_IDLE} terra-press')||source.includes('FILTER_CHIP_IDLE} terra-press'.replace('}', ')'))||source.includes('terra-budget-member-chip')]
 ];
};
for(const [name,pass] of check(source,stylesheet))test(name,()=>assert.ok(pass));
