import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('registered main and nested dialogs share focus management and names',()=>{
 for(const name of ['AddTransactionModal','EventModal','SettingsModal','ConfirmationModal','ImportModal','ReserveDetailsModal','DrillDownModal','DrillDownMobile','DesktopCategoryPickerModal','MobileCategoryPickerModal','UnrecognizedAnalyzerModal','MandatoryExpenseModal','AIChatModal']){
  const code=read('components/'+name+'.tsx');
  assert.match(code,/useModalSurface\(/,name);
  if(['DrillDownModal','DrillDownMobile','UnrecognizedAnalyzerModal'].includes(name)){
   const desktop=name!=='DrillDownMobile';
   assert.match(code,desktop?/role=\{open\?'dialog':undefined\}/:/role=\{closing\?undefined:'dialog'\}/);
   assert.match(code,desktop?/aria-modal=\{open\|\|undefined\}/:/aria-modal=\{closing\?undefined:true\}/);
   continue;
  }
  assert.match(code,name==='MandatoryExpenseModal'?/role=\{present\?"dialog":undefined\}/:name==='ConfirmationModal'?/role=\{present\?"alertdialog":undefined\}/:name==='ReserveDetailsModal'?/role=\{active\?'dialog':undefined\}/:['DesktopCategoryPickerModal','MobileCategoryPickerModal'].includes(name)?/role=\{isOpen\?'dialog':undefined\}/:name==='AddTransactionModal'?/role=\{solisDrawer&&!present\?undefined:"dialog"\}/:['AIChatModal','SettingsModal'].includes(name)?/role=\{present\?"dialog":undefined\}/:/role="(?:alert)?dialog"/,name);
  assert.match(code,name==='MandatoryExpenseModal'?/aria-modal=\{present\?"true":undefined\}/:name==='ConfirmationModal'?/aria-modal=\{present\?"true":undefined\}/:name==='ReserveDetailsModal'?/aria-modal=\{active\?'true':undefined\}/:['DesktopCategoryPickerModal','MobileCategoryPickerModal'].includes(name)?/aria-modal=\{isOpen\?'true':undefined\}/:name==='AddTransactionModal'?/aria-modal=\{solisDrawer&&!present\?undefined:"true"\}/:['AIChatModal','SettingsModal'].includes(name)?/aria-modal=\{present\?"true":undefined\}/:/aria-modal="true"/,name);
 }
 const ai=read('components/AIChatModal.tsx');assert.match(ai,/enabled:present/);assert.match(ai,/\{present&&<AIChat/);assert.match(ai,/aria-hidden=\{!present\|\|undefined\}/);const settings=read('components/SettingsModal.tsx');assert.match(settings,/enabled:present/);assert.match(settings,/\{present&&<><Terra|\{present&&<>\{showMobileMenu/);assert.match(read('App.tsx'),/AnimatePresence key=\{tabScope\+':settings'\}/);
 assert.match(read('components/ImportModal.tsx'),/return createPortal\(/);
});
test('nested category control is a real button and browser test verifies retained draft',()=>{
 const code=read('components/AddTransactionModal.tsx'),audit=read('tests/navigationAudit.mjs');
 assert.match(code,/<button type="button" aria-label="Выбрать категорию" aria-haspopup="dialog"/);
 assert.match(audit,/escape only nested category picker/);
 assert.match(audit,/Draft lost when returning from category picker/);
 assert.match(audit,/Focus not restored to editor trigger/);
});

test('editors and confirmation avoid viewport-scale animation and use shared keyboard viewport',()=>{
 for(const name of ['AddTransactionModal','EventModal','MandatoryExpenseModal','AIChatModal'])assert.match(read('components/'+name+'.tsx'),/useMobileViewport\(/,name);
 const confirm=read('components/ConfirmationModal.tsx');assert.doesNotMatch(confirm,/scale:\s*0\.95/);assert.match(confirm,/useSolisModalMotion\(present,onMotionExit,surface.ref\)/);assert.match(confirm,/role=\{present\?"alertdialog":undefined\}/);
 const tx=read('components/AddTransactionModal.tsx');assert.match(tx,/<button type="button" aria-label="Исполнитель"/);assert.match(tx,/<button type="button" aria-label=\{initialTransaction\?\'Изменить явную связь\':\'Привязать к платежу\'\}/);
});

test('manual reserve has explicit save and no implicit blur commit',()=>{
 const s=read('components/ReserveDetailsModal.tsx');
 assert.doesNotMatch(s,/onBlur=\{handleManualBlur\}/);
 assert.match(s,/aria-label="Сохранить ручной резерв"/);
 assert.match(s,/onClick=\{saveManualDraft\}/);
 assert.match(s,/useMobileViewport\(/);
});

test('mandatory payment dialog has one focus owner so the opener is captured before input focus',()=>{
 const s=read('components/MandatoryExpenseModal.tsx');
 assert.match(s,/useModalSurface\(requestClose,\{enabled:present,initialSelector:/);
 assert.doesNotMatch(s,/<input\b[^>]*\bautoFocus\b/s);
});

test('transaction selector transitions do not shift full-width mobile content sideways',()=>{
 const s=read('components/AddTransactionModal.tsx');
 for(const key of ['assignee','monthly']){
  const panel=s.split('key="'+key+'"')[1].split('className=')[0];
  assert.match(panel,/initial=\{reducedMotion\?false:\{opacity:0\}\}/);
  assert.match(panel,/animate=\{\{opacity:1\}\}/);
  assert.doesNotMatch(panel,/\bx:|\bscale:/);
 }
});


test('legacy goal, duplicate and loyalty windows share focus and accessible dialog semantics',()=>{
 for(const name of ['GoalModal','DuplicatesModal','LoyaltyCardMobileModal']){
  const s=read('components/'+name+'.tsx');
  assert.match(s,/useModalSurface\(/,name);
  if(name==='LoyaltyCardMobileModal'){
   assert.match(s,/role=\{open\?'dialog':undefined\}/);assert.match(s,/aria-modal=\{open\?'true':undefined\}/);assert.match(s,/useBodyScrollLock\(open\)/);assert.match(s,/\{open&&card&&<>/);assert.match(s,/enabled:open/);
  }else if(name==='DuplicatesModal'){
   assert.match(s,/role=\{present\?"dialog":undefined\}/);assert.match(s,/aria-modal=\{present\?"true":undefined\}/);assert.match(s,/useBodyScrollLock\(present\)/);assert.match(s,/enabled:present/);
  }else if(name==='GoalModal'){
   assert.match(s,/role=\{present\?'dialog':undefined\}/);assert.match(s,/aria-modal=\{present\?'true':undefined\}/);assert.match(s,/useBodyScrollLock\(present\)/);assert.match(s,/enabled:present/);
  }else{assert.match(s,/role="dialog"/,name);assert.match(s,/aria-modal="true"/,name);assert.match(s,/useBodyScrollLock\(true\)/,name);}
 }
 assert.match(read('components/GoalModal.tsx'),/if\(!busy\)onClose\(\)/);
 assert.match(read('components/DuplicatesModal.tsx'),/if\(!deleting&&!deletePending.current&&!isIgnoring&&!ignorePending.current&&!reconcileBusy\)onClose\(\)/);
});
test('all category lists use the shared precise percentage label',()=>{
 const s=read('components/overview/OverviewCategoriesModal.tsx');
 assert.match(s,/overviewCategoryShare\(item.amount,total\).label/);
 assert.doesNotMatch(s,/\{item.percent\}%/);
});


test('wallet surface redirects focus to its actual code button and duplicates preserve settings',()=>{
 const wallet=read('components/Wallet.tsx');
 assert.match(wallet,/<button type="button" data-wallet-code-trigger onClick=/);
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/wallet surface opener focus not restored/);
 assert.equal((wallet.match(/data-wallet-code-trigger\s+onClick/g)||[]).length,1);
 assert.match(read('App.tsx'),/onOpenDuplicates=\{\(\)=>openDuplicateReview\(false\)\}/);
 assert.match(read('App.tsx'),/onOpenReconciliation=\{\(\)=>\{if\(settings.privacyMode\)return;setIsAIChatOpen\(false\);setIslandAiMode\(null\);openDuplicateReview\(true\);\}\}/);
});


test('wallet grid and list expose identical accessible edit and delete actions',()=>{
 const wallet=read('components/Wallet.tsx');
 for(const name of ['Редактировать карту','Удалить карту']){
  assert.equal(wallet.split('aria-label="'+name+'"').length-1,1,name);
  assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/for\(const mode of \['Сетка','Список'\]\)/);
 }
});


test('savings goal editor has a reachable settings entry and a portal',()=>{
 assert.match(read('components/SettingsModal.tsx'),/aria-label="Накопительные цели"/);
 assert.match(read('App.tsx'),/onEditGoal=\{goal=>/);
 assert.match(read('components/GoalModal.tsx'),/return createPortal\(/);
});

test('goal editor uses visible field labels, keyboard viewport, accessible choices and semantic actions',()=>{
 const s=read('components/GoalModal.tsx');
 assert.match(s,/useMobileViewport\(/);
 assert.match(s,/aria-pressed=\{icon===i\}/);
 assert.match(s,/aria-pressed=\{color===c\}/);
 assert.match(s,/TOOLBAR_ACTION_PRIMARY/);
 assert.match(s,/role="alert"/);
 assert.doesNotMatch(s,/transition-all|active:scale/);
});
test('loyalty card no longer invents numbers or claims a working scanner and awaits copy',()=>{
 const s=read('components/LoyaltyCardMobileModal.tsx');
 assert.doesNotMatch(s,/778900012345|0000 0000 0000|Яркость: 100%|оптимизирован для бесконтактных/);
 assert.match(s,/await navigator.clipboard.writeText/);
 assert.match(s,/aria-pressed=\{isMaxBrightness\}/);
});

test('wallet edit and delete surfaces share focus, keyboard viewport and semantic controls',()=>{
 const s=read('components/Wallet.tsx');
 assert.match(s,/useModalSurface\(closeEditor/);
 assert.match(s,/useModalSurface\(closeDelete/);
 assert.match(s,/useMobileViewport\(/);
 assert.match(s,/role="alertdialog" aria-modal="true"/);
 assert.match(s,/aria-label="Закрыть редактор карты"/);
 assert.match(s,/htmlFor="wallet-number"/);
 assert.match(s,/aria-pressed=\{isSelected\}/);
});

test('passive success notifications cannot intercept navigation but actionable notifications remain interactive',()=>{
 const css=read('public/terra-ui.css');
 assert.match(css,/\[data-sonner-toast\]\[data-type="success"\]:not\(:has\(button,a,\[role="button"\],input,select,textarea\)\)\s*\{\s*pointer-events:\s*none/);
 assert.match(read('tests/overviewPersonalizationBrowser.mjs'),/Passive toast intercepts navigation/);
});

test('Terra toast offset reserves mobile header and settings header space',()=>{
 const css=read('public/terra-ui.css');
 assert.match(css,/\[data-terra-shell\] \[data-sonner-toaster\]\[data-y-position="top"\]\s*\{\s*top:calc\(112px \+ env\(safe-area-inset-top,0px\)\)/);
 assert.match(css,/body:has\(\[data-terra-settings\]\[aria-modal="true"\]\)/);
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/Wallet inline success overlaps controls/);
});
test('all wallet editor placeholders use semantic muted color and browser contrast gate',()=>{
 const s=read('components/Wallet.tsx');
 assert.doesNotMatch(s,/placeholder:text-stone-400/);
 assert.equal((s.match(/placeholder:text-\[var\(--terra-muted\)\]/g)||[]).length,6);
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/pair\.ratio>=4\.5&&pair\.opacity===1/);
});

test('wallet form field foreground, background and placeholder change theme without color interpolation',()=>{
 const editor=read('components/Wallet.tsx').split('data-testid="terra-wallet-editor"')[1];
 const fields=[...editor.matchAll(/className="(w-full min-w-0 h-11 [^"]*)"/g)];
 assert.equal(fields.length,6);
 for(const [,classes] of fields){
  assert.match(classes,/bg-\[var\(--terra-soft\)\]/);
  assert.match(classes,/text-\[var\(--terra-ink\)\]/);
  assert.match(classes,/\btransition-none\b/);
  assert.doesNotMatch(classes,/bg-stone-|dark:bg-|text-stone-|\btransition-colors\b/);
 }
});

test('wallet and category creation feedback stays in its own screen without global success toast',()=>{
 const wallet=read('components/Wallet.tsx');
 assert.match(wallet,/setSaveStatus\('Карта сохранена'\)/);
 assert.match(wallet,/role="status" data-testid="wallet-save-status"/);
 assert.doesNotMatch(wallet,/toast\.success\('Карта сохранена'\)/);
 for(const name of ['DesktopCategoryPickerModal','MobileCategoryPickerModal']){
  const s=read('components/'+name+'.tsx');
  assert.match(s,/setCategorySaveStatus\(createdCount/);
  assert.match(s,/role="status" data-testid="category-save-status"/);
  assert.match(s,/useEffect\(\(\)=>\{setCategorySaveStatus\(''\);\},\[isOpen\]\)/);
  assert.doesNotMatch(s,/toast\.success\(createdCount/);
  assert.match(s,/toast\.error\('Не удалось сохранить категорию в Firebase'\)/);
 }
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/Category success leaked beyond its dialog/);
});

test('shared toaster retires passive successes on new modal or tab without dismissing all messages',()=>{
 const app=read('App.tsx');
 const toaster=read('components/TerraToaster.tsx');
 assert.match(app,/<TerraToaster scope=\{JSON.stringify\(\[tabScope,activeTab\]\)\}/);
 assert.match(toaster,/for\(const id of passiveSuccessIds\(toast\.getToasts\(\)\)\)toast\.dismiss\(id\)/);
 assert.doesNotMatch(toaster,/\buseSonner\b/);
 assert.match(toaster,/Array\.from\(next\)\.some\(node=>!previous\.has\(node\)\)/);
 assert.doesNotMatch(toaster,/toast\.dismiss\(\)/);
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/Previous limit success remains over mobile category picker/);
 assert.match(read('tests/fullApplicationCrudBrowser.mjs'),/Previous limit success survives tab change/);
});

test('canonical Terra controls are used by migrated editors without duplicating close styles',()=>{
 for(const [name,label] of [["EventModal","Закрыть редактор события"],["ImportModal","Закрыть модальное окно"],["DuplicatesModal","Закрыть проверку дублей"],["GoalModal","Закрыть редактор цели"],["MandatoryExpenseModal","Закрыть"]]){
  const s=read('components/'+name+'.tsx');
  assert.match(s,/import \{TerraCloseButton\} from/);
  assert.ok(s.includes('<TerraCloseButton')&&s.includes('label="'+label+'"'),name);
 }
 const imp=read('components/ImportModal.tsx'),du=read('components/DuplicatesModal.tsx');
 assert.match(imp,/<TerraSearchField type="search" label="Поиск по выписке"/);
 assert.match(imp,/<TerraSelect aria-label=\{'Цель перевода:/);
 assert.match(imp,/<TerraDialogBody data-testid="import-scroll"/);
 for(const part of ['Header','Body','Footer'])assert.ok(du.includes('<TerraDialog'+part),part);
 assert.equal((read('components/GoalModal.tsx').match(/<TerraInput\b/g)||[]).length,3);
 assert.match(read('components/EventModal.tsx'),/<TerraInput\s+id="event-title-input"/);
});

test('SOLIS Settings exit has one explicit owner and detaches after actual visuals complete',()=>{
 const source=read('components/SettingsModal.tsx'),browser=read('tests/solisSettingsPresenceBrowser.mjs');
 assert.match(source,/const \[present,safeToRemove\]=usePresence\(\)/);
 assert.match(source,/<PresenceContext\.Provider value=\{null\}>/);
 assert.match(source,/generation!==presenceGeneration\.current/);
 assert.match(source,/Promise\.all\(\[\s*backdropMotion\.start[\s\S]*?panelMotion\.start[\s\S]*?\]\)\.then\(complete/);
 assert.match(source,/if\(reduced\)\{[\s\S]*?backdropMotion\.set\(backdrop\);panelMotion\.set\(panel\);[\s\S]*?complete\(\)/);
 assert.match(browser,/portal\.waitFor\(\{state:'detached'/);
 assert.match(browser,/x\.role===null&&x\.pointer==='none'&&x\.text===0&&x\.controls===0/);
});
