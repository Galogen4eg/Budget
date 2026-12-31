import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('each category share and limit variant uses the same canonical visual rail, hidden in privacy',()=>{
 const rail=read('components/CategoryShareRail.tsx');
 for(const [path,guard] of [
  ['components/TerraOverview.tsx','!settings.privacyMode&&<CategoryShareRail'],
  ['components/TerraBudget.tsx','!settings.privacyMode&&<CategoryShareRail'],
  ['components/overview/OverviewCategoriesModal.tsx','!privacyMode&&<span className="w-full"><CategoryShareRail'],
  ['components/BudgetPlanningPanel.tsx','!settings.privacyMode&&<CategoryShareRail']
 ]){
  const s=read(path);
  assert.ok(s.includes(guard),path+' must reuse the private-safe shared rail');
  assert.doesNotMatch(s,/data-category-share-track|data-category-share-fill|data-category-limit-percent/);
 }
 assert.equal((rail.match(/data-category-share-track\b/g)||[]).length,1);
 assert.equal((rail.match(/data-category-share-fill\b/g)||[]).length,1);
 assert.match(rail,/flex min-w-0 items-center gap-2/);
 assert.match(rail,/shrink-0 min-w-\[3\.5em\] text-right whitespace-nowrap/);
 assert.match(rail,/aria-valuenow=\{limit\?percent:undefined\}/);
});
test('UX contract and focused audit are present, separate from ordinary release gates',()=>{
 const doc=read('docs/ui-design-contract.md');
 for(let i=17;i<=25;i++)assert.ok(doc.includes('VA-'+i),'missing VA-'+i);
 const workflow=read('.github/workflows/budget-ux-system-audit.yml');
 assert.match(workflow,/workflow_dispatch:/);
 assert.match(workflow,/--ux-system-audit --populated/);
 assert.match(workflow,/node scripts\/auditUiSystem\.mjs/);
 assert.match(workflow,/artifacts\/ux-system\//);
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/await runUxSystemAudit\(/);
});

test('mobile, chat and desktop notification and settings actions share one implementation',()=>{
 const actions=read('components/TerraIconButton.tsx');
 assert.match(actions,/const notificationCount=unread\+\(pendingReviewCount>0\?1:0\)/);
 assert.match(actions,/aria-describedby=\{notificationCount>0\?unreadDescriptionId:undefined\}/);
 assert.match(actions,/data-terra-unread-indicator/);
 assert.match(actions,/React\.forwardRef<HTMLButtonElement/);
 for(const path of ['components/TerraMobileHeader.tsx','components/FamilyChat.tsx','components/SolisHeader.tsx']){
  const s=read(path);
  assert.match(s,/<TerraNotificationButton\b/,path);
  assert.match(s,/<TerraSettingsButton\b/,path);
  assert.doesNotMatch(s,/<Bell\b/,path);
 }
 for(const path of ['components/DayDetailModal.tsx','components/ReserveDetailsModal.tsx','components/overview/OverviewCategoriesModal.tsx','components/NotificationsModal.tsx','components/SettingsModal.tsx','components/AddTransactionModal.tsx']){
  assert.match(read(path),/<TerraCloseButton\b/,path);
 }
 assert.match(read('components/NotificationsModal.tsx'),/<TerraCloseButton ref=\{closeRef\}/);
 assert.match(read('components/ReserveDetailsModal.tsx'),/<TerraCloseButton[^>]+disabled=\{busy\}/);
 assert.match(read('components/AddTransactionModal.tsx'),/<TerraCloseButton[^>]+disabled=\{isSubmitting\}/);
});


test('period stepping and compact month picker have canonical owners without sharing data scope',()=>{
 const controls=read('components/TerraPeriodControls.tsx');
 assert.match(controls,/<TerraIconButton\b/);
 assert.match(controls,/direction===-1\?/);
 assert.match(controls,/aria-expanded=\{open\}/);
 assert.match(controls,/aria-controls=\{controlsId\}/);
 assert.match(controls,/aria-pressed=\{option.selected\}/);
 assert.match(controls,/focus\(\{preventScroll:true\}\)/);
 for(const path of ['components/TerraOverview.tsx','components/TerraBudget.tsx']){
  assert.match(read(path),/<TerraMobileMonthPicker\b/,path);
 }
 for(const path of ['components/TerraBudget.tsx','components/overview/OverviewHeaderBar.tsx','components/FamilyPlansMobile.tsx','components/FamilyPlansDesktop.tsx']){
  assert.ok((read(path).match(/<TerraPeriodStepButton\b/g)||[]).length>=2,path);
 }
 assert.match(read('components/FamilyPlansMobile.tsx'),/changeMonth\(-1\)/);
 assert.match(read('components/FamilyPlansDesktop.tsx'),/changeDate\(-1\)/);
 assert.match(read('components/TerraBudget.tsx'),/shiftCalendarMonth\(currentMonth, -1\)/);
});


test('search fields and history selects have a single styling owner',()=>{
 const field=read('components/TerraFields.tsx'),tokens=read('components/filterUiTokens.ts');
 assert.match(tokens,/FIELD_CONTROL = '[^']*min-h-\[44px\][^']*focus-visible:ring/);
 assert.match(field,/React\.forwardRef<HTMLInputElement/);
 assert.match(field,/React\.forwardRef<HTMLSelectElement/);
 assert.match(field,/<TerraInput\b/);
 assert.match(field,/<TerraIconButton\b/);
 assert.match(field,/focus\(\{preventScroll:true\}\)/);
 for(const path of ['components/BudgetHistoryControls.tsx','components/ShoppingListMobile.tsx','components/ShoppingListDesktop.tsx','components/FamilyChat.tsx','components/SettingsModal.tsx','components/TransactionHistory.tsx']){
  assert.match(read(path),/<TerraSearchField\b/,path);
 }
 assert.equal((read('components/BudgetHistoryControls.tsx').match(/<TerraSelect\b/g)||[]).length,2);
 assert.equal((read('components/TransactionHistory.tsx').match(/<TerraSearchField\b/g)||[]).length,2);
});


test('financial lists use one row with a native edit action and canonical private money presentation',()=>{
 const row=read('components/TerraTransactionRow.tsx');
 assert.match(row,/<button type="button"/);
 assert.match(row,/aria-label=\{\x60Редактировать операцию: \$\{title\}\x60\}/);
 assert.match(row,/formatBudgetMoney\(tx.amount\)/);
 assert.match(row,/privacy\?'•••':/);
 assert.match(row,/data-terra-transaction-icon/);
 assert.match(row,/data-terra-transaction-amount/);
 assert.match(row,/min-h-\[48px\]/);
 for(const path of ['components/TerraOverview.tsx','components/TerraBudget.tsx','components/DayDetailModal.tsx','components/drilldown/DrillDownRow.tsx','components/BudgetMobile.tsx','components/BudgetDesktop.tsx']){
  const source=read(path);
  assert.match(source,/<TerraTransactionRow\b/,path);
  assert.doesNotMatch(source,/toLocaleTimeString\(/,path);
 }
 for(const path of ['components/BudgetMobile.tsx','components/BudgetDesktop.tsx']){
  const source=read(path);
  assert.match(source,/onCategoryChange\(tx.id,/);
  assert.match(source,/<TerraSelect\b/);
  assert.doesNotMatch(source,/role="button"\s+tabIndex/);
 }
});


test('financial and notification dialogs share structural parts without moving their focus owners',()=>{
 const parts=read('components/TerraDialogParts.tsx');
 assert.match(parts,/<header\b/);
 assert.match(parts,/<footer\b/);
 assert.match(parts,/data-terra-dialog-body/);
 assert.match(parts,/flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-y-contain/);
 for(const path of ['components/DayDetailModal.tsx','components/ReserveDetailsModal.tsx','components/AddTransactionModal.tsx','components/overview/OverviewCategoriesModal.tsx','components/NotificationsModal.tsx']){
  const source=read(path);
  assert.match(source,/<TerraDialogHeader\b/,path);
  assert.match(source,/<TerraDialogBody\b/,path);
  assert.match(source,path.endsWith('AddTransactionModal.tsx')?/role=\{solisDrawer&&!present\?undefined:"dialog"\} aria-modal=\{solisDrawer&&!present\?undefined:"true"\}/ :path.endsWith('ReserveDetailsModal.tsx')?/role=\{active\?'dialog':undefined\} aria-modal=\{active\?'true':undefined\}/:path.endsWith('OverviewCategoriesModal.tsx')?/role=\{present\?'dialog':undefined\} aria-modal=\{present\?'true':undefined\}/:(path.endsWith('NotificationsModal.tsx')||path.endsWith('DayDetailModal.tsx'))?/role=\{present\?"dialog":undefined\} aria-modal=\{present\?"true":undefined\}/:/role="dialog" aria-modal="true"/,path);
  assert.match(source,/useModalSurface\(|useDialogFocus\(/,path);
 }
 for(const path of ['components/DayDetailModal.tsx','components/ReserveDetailsModal.tsx','components/AddTransactionModal.tsx']){
  assert.match(read(path),/<TerraDialogFooter\b/,path);
 }
 const note=read('components/NotificationsModal.tsx');assert.match(note,/enabled:present/);assert.match(note,/\{present&&<><TerraDialogHeader/);
 assert.match(read('components/AddTransactionModal.tsx'),/onClick=\{handleSave\}/);
 assert.match(read('components/AddTransactionModal.tsx'),/onClickCapture=\{e=>\{if\(mutationPending.current\)/);
 assert.match(read('components/ReserveDetailsModal.tsx'),/onClick=\{handlePay\}/);
});
test('shopping, plan and settings editors use shared dialog regions',()=>{
 for(const name of ['ShoppingListMobile','ShoppingListDesktop','EventModal','GoalModal','SettingsModal']){
  const source=read('components/'+name+'.tsx');
  for(const part of ['Header','Body','Footer'])assert.ok(source.includes('<TerraDialog'+part),name+' missing '+part);
 }
 const mobile=read('components/ShoppingListMobile.tsx');
 assert.match(mobile,/<form onSubmit=\{\(e\) => handleSaveModalItem\(e, false\)\}[\s\S]*?<TerraDialogBody[\s\S]*?<\/TerraDialogBody>[\s\S]*?<TerraDialogFooter[\s\S]*?type="submit"[\s\S]*?<\/TerraDialogFooter>[\s\S]*?<\/form>/);
 assert.match(read('components/EventModal.tsx'),/<TerraDialogBody ref=\{eventScrollRef\}/);
});
test('native checks and input-backed switches share semantic styling',()=>{
 const css=read('public/terra-ui.css');
 assert.match(css,/input\.terra-checkbox\[type="checkbox"\]\{appearance:auto;width:20px;height:20px;[^}]*accent-color:var\(--terra-primary-solid\)/);
 assert.match(css,/\.terra-checkbox:focus-visible\{/);
 assert.match(css,/\.terra-switch-input:checked\+\.terra-settings-switch-track\{/);
 assert.match(css,/\.terra-switch-input:focus-visible\+\.terra-settings-switch-track\{/);
 assert.match(css,/\.terra-switch-input:disabled\+\.terra-settings-switch-track\{/);
 for(const name of ['SettingsModal','EventModal','ImportModal','ReserveDetailsModal','BudgetWidgetSettings']){
  assert.match(read('components/'+name+'.tsx'),/className="terra-checkbox"/,name);
 }
 const shopping=read('components/ShoppingListDesktop.tsx'),warm=read('components/warmShoppingServices.css');assert.match(shopping,/<input type="checkbox"[^\n]*data-warm-shopping-toggle[^\n]*className="warm-shopping-native"/);assert.match(warm,/\.warm-shopping-toggle:focus-visible,\.warm-shopping-toggle:focus-within/);assert.match(warm,/\.warm-shopping-check\{width:22px;height:22px/);
 for(const name of ['AddTransactionModal','ShoppingListMobile','ShoppingListDesktop']){
  const source=read('components/'+name+'.tsx');
  assert.match(source,/<input\b[^>]*type="checkbox"[\s\S]*?className="sr-only terra-switch-input"\s*\/>\s*<span aria-hidden="true" className="terra-settings-switch-track"><span\/><\/span>/,name);
 }
});

test('empty data states share compact semantic presentation without mixing error and loading',()=>{
 const empty=read('components/TerraEmptyState.tsx'),tokens=read('components/filterUiTokens.ts');
 assert.match(empty,/data-terra-empty-state/);
 assert.match(empty,/role="status"/);
 assert.match(empty,/compact\?'py-1':'px-3 py-4'/);
 assert.match(empty,/overflow-wrap:anywhere/);
 assert.doesNotMatch(empty,/min-h-|py-10|py-16|shadow|border-dashed/);
 assert.match(tokens,/SURFACE_CARD = SURFACE_SHELL \+/);
 for(const name of ['TerraOverview','TerraBudget','ShoppingListMobile','ShoppingListDesktop','FamilyPlansDesktop','FamilyPlansMobile','FamilyAgendaPanel','TransactionHistory','QuickShoppingWidget','NotificationsModal','drilldown/DrillDownEmpty','Wallet']){
  assert.match(read('components/'+name+'.tsx'),/<TerraEmptyState\b/,name);
 }
 assert.doesNotMatch(read('components/FinancialDataState.tsx'),/<TerraEmptyState/);
 for(const name of ['ShoppingListMobile','ShoppingListDesktop'])assert.match(read('components/'+name+'.tsx'),/SURFACE_SHELL\+' divide-y/);
});

test('transaction anatomy and pointer states have a dedicated browser acceptance contract',()=>{
 const row=read('components/TerraTransactionRow.tsx'),css=read('public/terra-ui.css'),audit=read('tests/uxSystemAuditBrowser.mjs'),day=read('components/DayDetailModal.tsx');
 assert.match(row,/data-terra-transaction-meta/);
 assert.doesNotMatch(row,/hover:bg-/);
 assert.match(css,/grid-template-areas:"icon title amount" "icon meta amount"/);
 assert.match(css,/@media\(hover:hover\) and \(pointer:fine\)\{\s*\.terra-transaction-row:hover/);
 assert.match(css,/\.terra-transaction-row:active/);
 assert.match(css,/\.terra-day-operations>\.terra-transaction-row\{padding-inline:12px/);
 assert.match(day,/data-testid="terra-day-operations"/);
 assert.match(audit,/await control\.hover\(\)/);
 assert.match(audit,/await page\.mouse\.down\(\)/);
 assert.match(audit,/await page\.mouse\.up\(\)/);
 assert.match(audit,/pointer cancellation unexpectedly closed day detail/);
 assert.match(audit,/safe\.x\+safe\.width\/2,safe\.y\+safe\.height\/2/);
 assert.match(audit,/await control\.focus\(\)/);
 assert.match(audit,/prefix\+'-day-detail'/);
 assert.match(audit,/transactionGeometry\(rows/);
 assert.match(audit,/Pointer or transaction geometry acceptance failed/);
});

test('modal pointer checks reuse real pilot dialog journeys with explicit coverage',()=>{
 const pilot=read('tests/terraV2PilotBrowser.mjs');
 assert.match(pilot,/await control\.hover\(\)/);
 assert.match(pilot,/await page\.mouse\.move\(0,0\)/);
 assert.match(pilot,/appearance not restored/);
 assert.match(pilot,/modalPointerResults\.length,18/);
 assert.match(pilot,/modal-pointer-report\.json/);
 for(const id of ['notifications-filter','notifications-selected','transaction-close','transaction-category','event-close','reserve-close','reserve-disabled','category-clear','settings-disabled'])assert.ok(pilot.includes("'"+id+"-'+label"),id);
});

test('wide browser geometry follows the centered transaction group contract',()=>{
 const pilot=read('tests/terraV2PilotBrowser.mjs');
 assert.match(pilot,/Math\.abs\(center\(box\.amount\)-center\(box\.titleGroup\)\)<=2/);
 assert.equal((pilot.match(/row\.amountCenterDelta<=2/g)||[]).length,2);
 assert.match(pilot,/Math\.abs\(center\(box\.icon\)-center\(box\.titleGroup\)\)<=2/);
 assert.match(read('tests/uxSystemAuditBrowser.mjs'),/v\.amountCenterDelta>2\|\|v\.iconDelta>2/);
 assert.match(pilot,/Math\.max\(a\.right,meta\.right\)/);
});

test('shared toolbar hover is pointer-only and excludes disabled actions',()=>{
 const tokens=read('components/filterUiTokens.ts'),css=read('public/terra-ui.css'),pilot=read('tests/terraV2PilotBrowser.mjs');
 for(const [role,style] of [['IDLE','idle'],['QUIET','quiet'],['PRIMARY','primary']]){
  const line=tokens.split('\n').find(l=>l.startsWith('export const TOOLBAR_ACTION_'+role+' ='));
  assert.ok(line&&line.includes('terra-action-'+style),role);
  assert.doesNotMatch(line,/hover:/,role);
  assert.ok(css.includes('.terra-action-'+style+':not(:disabled):not([aria-disabled="true"]):hover'),role);
 }
 assert.match(css,/@media \(hover: hover\) and \(pointer: fine\)\{\s*\.terra-action-idle/);
 assert.match(pilot,/disabled appearance changes on hover/);
 assert.match(pilot,/pointer transition not observed/);
 assert.match(pilot,/enabled close hover feedback missing/);
 assert.match(pilot,/assert\.equal\(problems\.length,0/);
});

test('density acceptance measures rendered summary and dialog, and blocks release on known waste',()=>{
 const audit=read('tests/uxSystemAuditBrowser.mjs'),geometry=read('tests/terraV2PilotBrowser.mjs'),profiles=read('tests/visualDataProfilesBrowser.mjs'),day=read('components/DayDetailModal.tsx'),css=read('public/terra-ui.css');
 assert.match(audit,/measureOverviewDensity\(/);
 assert.match(audit,/measureDayDensity\(/);
 assert.match(audit,/densityInventory/);
 assert.match(audit,/f\.rule==='VA-28'&&f\.severity==='FAIL'/);
 assert.match(geometry,/await assertOverviewDensity\(financialSummary,label\)/);
 assert.match(profiles,/await assertOverviewDensity\(/);
 assert.match(css,/\[data-overview-financial-summary\]\[data-terra-grid="summary"\]\[data-current-period\]>.terra-overview-summary-zone\{\s*grid-column:1\/-1/);
 assert.match(day,/w-full max-w-xl/);
 assert.doesNotMatch(day,/TerraTransactionRow comfortable/);
});
