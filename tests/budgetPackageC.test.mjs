import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const check=(budget,limits,widgets,editor,css)=>[
 ['category share uses shared precision formatter',budget.includes('overviewCategoryShare(cat.sum,monthExpense)')&&budget.includes('cat.share.label')],
 ['category actions shared in both layouts',(budget.match(/\{renderCategoryActions\(\)\}/g)||[]).length===2],
 ['category heading shared in both layouts',(budget.match(/\{renderCategoryHeading\(\)\}/g)||[]).length===2],
 ['mandatory payment row shows explicit payment status',budget.includes('data-budget-payment-status')&&budget.includes('Не оплачено')&&budget.includes('Отмечено вручную')],
 ['limit rows use adaptive amounts and existing state',limits.includes('terra-budget-limit-row')&&limits.includes('state.barWidth')&&limits.includes('parseCategoryBudgetInput(amount)')],
 ['widget settings block mutations while saving',widgets.includes('const controlsDisabled=disabled||saving;')&&!widgets.includes('disabled={disabled}')],
 ['payment editor reuses semantic actions',editor.includes('ICON_ACTION')&&editor.includes('TOOLBAR_ACTION_IDLE')&&editor.includes('terra-press')],
 ['short payment editor uses safe natural form height',css.includes('[data-testid="terra-mandatory-dialog"] > form')],
 ['retains six-block order and unfiltered family limits',budget.includes('budgetWidgetOrder(settings.widgets')&&(budget.match(/monthTransactions=\{familyMonthTransactions\}/g)||[]).length===2],
 ['privacy retains no category percentages or progress',budget.includes('!settings.privacyMode&&<CategoryShareRail percent={cat.share.percent} label={cat.share.label}')&&limits.includes("!settings.privacyMode&&<CategoryShareRail percent={state.barWidth} label={percent+'%'}")]
];
for(const [name,pass] of check(...["components/TerraBudget.tsx","components/BudgetPlanningPanel.tsx","components/BudgetWidgetSettings.tsx","components/MandatoryExpenseModal.tsx","public/terra-ui.css"].map(read)))test(name,()=>assert.ok(pass));
