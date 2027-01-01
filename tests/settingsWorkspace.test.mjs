import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('settings show actual account identity and no fictional category composition',()=>{
 const s=read('components/SettingsModal.tsx'),c=read('components/CategoriesSettings.tsx');
 assert.doesNotMatch(s,/926\) •••|14 октября 2023|Администратор пространства|Пароль надежно зашифрован/);
 assert.match(s,/currentUser\?\.phoneNumber/);
 assert.match(s,/currentUser\?\.metadata\?\.creationTime/);
 assert.doesNotMatch(c,/width: '60%'|width: '25%'|width: '15%'/);
 assert.match(c,/settings-categories-count/);
});
test('settings layout uses workspace width and invites independent of layout',()=>{
 const f=read('components/MembersSettingsSection.tsx'),css=read('public/terra-ui.css'),s=read('components/SettingsModal.tsx');
 assert.equal((f.match(/setIsInviteModalOpen\(true\)/g)||[]).length,1);
 assert.ok(f.indexOf('setIsInviteModalOpen(true)')<f.indexOf('className="terra-members-compact'));
 assert.match(s,/data-settings-section=\{currentSection.id\}/);
 assert.match(css,/\.terra-members-workspace,\.terra-categories-workspace\{container-type:inline-size/);
 assert.match(css,/\.terra-settings-salary-grid\{grid-template-columns:repeat\(auto-fill,minmax\(44px,1fr\)\)/);
});
test('history deletion range is explicit and changing it clears confirmation',()=>{
 const s=read('components/BudgetSettingsSection.tsx');
 assert.match(s,/Операций за период: \$\{matchedCount\}/);
 assert.match(s,/setArchiveStart\(e.target.value\);setIsConfirmingDelete\(false\)/);
 assert.match(s,/setArchiveEnd\(e.target.value\);setIsConfirmingDelete\(false\)/);
 assert.match(s,/deletePending.current=true/);
 assert.match(s,/setDeleteReview\(onPreparePeriodDeletion\(archiveStart,archiveEnd\)\)/);
 assert.match(s,/await deleteReview.commit\(\)/);
});

test('settings separate actual scope and do not show member expense totals in profile management',()=>{
 const s=read('components/SettingsModal.tsx'),f=read('components/MembersSettingsSection.tsx');
 assert.match(s,/const sharedAllowed=!householdPersonal&&!hideSharedBudget/);
 assert.match(s,/scope==='shared'\?commonFields:personalFields/);
 assert.doesNotMatch(f,/formatCurrencyRub\(stats.totalExpense\)/);
 assert.match(s,/terra-settings-switch-track shrink-0/);
});

test('mobile category editor and rule search use actual form and group data',()=>{
 const s=read('components/CategoriesSettings.tsx');
 assert.match(s,/mobile-category-editor/);assert.match(s,/await onUpdateCategories\(updated\)/);assert.match(s,/visibleRules.map/);assert.match(s,/SettingsEditorDialog/);assert.doesNotMatch(s,/\bprompt\(/);assert.match(s,/Правила не найдены/);assert.match(s,/savePending.current=true/);
});
test('integration configuration and diagnostic confirmation stay distinct',()=>{
 const s=read('components/SettingsModal.tsx');assert.match(s,/telegram-config-status/);assert.match(s,/gemini-config-status/);assert.match(s,/syncAttempt/);assert.match(s,/confirmedSync.pending\?/);
});

test('savings settings expose permitted scopes, show saved opening values and edit only on request',()=>{
 const modal=read('components/SettingsModal.tsx'), savings=read('components/SavingsAccountSettings.tsx');
 const finance=read('components/BudgetSettingsSection.tsx');
 assert.ok(modal.includes("householdPersonal||hideSharedBudget?['personal']:['shared','personal']"));
 assert.match(modal,/savingsScopes\.map\(savingsScope=>/);
 assert.match(savings,/data-testid="savings-account-opening-summary"/);
 assert.match(savings,/opening\?formatBudgetMoney\(opening.amount\)/);
 assert.match(savings,/editing&&!privacy&&<form/);
 assert.match(savings,/await onSave\(base,next!\)/);
 assert.match(savings,/setEditing\(false\);setStatus\('Начальный остаток сохранён\.'\)/);
 assert.match(savings,/stale\|\|!changed/);
 assert.match(modal,/>Основной баланс</);
 assert.match(finance,/>Резерв и отчисления</);
});

test('V6.1 groups all twelve destinations without decorative icon backplates',()=>{
 const modal=read('components/SettingsModal.tsx'), css=read('public/terra-ui.css'), category=read('components/CategoriesSettings.tsx');
 const nav=modal.slice(modal.indexOf('const SECTIONS:'),modal.indexOf('const ToggleSwitch'));
 assert.deepEqual([...nav.matchAll(/\{ id:'([^']+)'/g)].map(m=>m[1]),['accounts','bank-accounts','budget','goals','categories','account','family','appearance','navigation','integrations','data','diagnostics']);
 assert.match(modal,/case 'accounts':\s*case 'budget':/);
 assert.match(modal,/case 'goals':/);
 assert.match(modal,/mode=\{isAccounts\?'accounts':'rules'\}/);
 assert.match(css,/\.terra-settings-nav-row\[aria-current="page"\]\{background:transparent/);
 assert.match(css,/\.terra-settings-glyph\{[\s\S]*?background:transparent;border:0;border-radius:0/);
 assert.equal((category.match(/className="terra-settings-glyph w-8 h-8/g)||[]).length,1);
 assert.match(category,/<CategoryGlyph cat=\{cat\}/);
});

test('Settings profile and member glyphs stay unpainted; flat rows use inset focus',()=>{
 const modal=read('components/SettingsModal.tsx'), css=read('public/terra-ui.css'), members=read('components/MembersSettingsSection.tsx');
 assert.match(modal,/terra-settings-profile-icon[^>]*><User size=\{28\}/);
 assert.match(css,/\.terra-settings-profile-icon\{[^}]*background:transparent;[^}]*border-radius:0;box-shadow:none/);
 assert.match(css,/\.terra-member-row\[aria-pressed="true"\]\{color:var\(--terra-primary-text\);background:transparent/);
 assert.match(css,/\.terra-member-row\):focus-visible\{[^}]*outline-offset:-2px/);
 assert.equal((members.match(/terra-settings-glyph w-9 h-9/g)||[]).length,2);
 assert.match(members,/useState<string \| null>\(null\)/);
 assert.match(members,/<SettingsEditorDialog title="Редактирование участника"/);
});

test('V6.2 editors only open on request and use acknowledged persistence',()=>{
 const s=read('components/SettingsModal.tsx'),e=read('components/SettingsEditors.tsx'),c=read('components/CategoriesSettings.tsx'),d=read('contexts/DataContext.tsx');
 assert.match(s,/data-settings-design="v6.2"/);
 assert.match(s,/await onUpdate\(patch\);[\s\S]*?return true;/);
 assert.match(e,/if\(await onSave\(amount,onSaveDate\?day:undefined\)\)/);
 assert.match(e,/useModalSurface\(close,\{enabled:present\}\)/);
 assert.match(e,/useModalBackHandler\(present,close\)/);
 assert.match(c,/await onUpdateRules\(previous=>/);
 assert.match(d,/if\(householdPersonal\)await deletePersonalItem\(familyId,user.uid,'rules',id\)/);
 assert.match(d,/else await deleteItem\(familyId,'rules',id\)/);
});
