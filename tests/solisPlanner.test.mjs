import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('SOLIS calendar retains a mounted actual controller and latest navigation, no hidden editor or replay',()=>{
 const app=read('App.tsx'),controller=read('components/FamilyPlans.tsx'),css=read('components/solisPlanner.css');
 assert.match(app,/<FamilyPlans active=\{activeTab==='plans'&&!pendingHub\}/);assert.match(controller,/active&&activeEvent &&/);assert.match(controller,/previous\?\.request===request&&!previous.open\?null:previous/);assert.match(controller,/consumedFocus.current===focusEvent.request/);
 assert.match(controller,/monthIntent.current=\{currentDate:next,selectedDate:day\}/);assert.match(controller,/from===monthKey\|\|!active\|\|reduced\|\|viewMode!=='month'/);assert.match(controller,/duration:360,easing:'cubic-bezier\(.19,1,.22,1\)'/);assert.match(controller,/animation.cancel\(\);finish\(\)/);
 assert.match(css,/grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\)/);
 for(const name of ['FamilyPlansDesktop','FamilyPlansMobile']){const source=read('components/'+name+'.tsx');assert.match(source,/isOpen=\{active&&isConflictResolverOpen\}/);assert.match(source,/data-kind=\{conflictingEventIds.has\(e.id\)/);}
});
test('agenda keeps authoritative toggle and rendered native .26 mark ownership, reduced/hidden immediate',()=>{
 const s=read('components/FamilyAgendaPanel.tsx'),css=read('components/warmPlans.css');
 assert.match(s,/await onToggleTask\(event\)/);assert.match(s,/if\(!pendingTask\?\.acked\)return/);assert.match(s,/Boolean\(observed.completed\)===pendingTask.before/);assert.match(s,/move.sourceRow.contains\(owner\)/);assert.match(s,/\(\)=>onFinish\(move,node\)/);assert.match(s,/if\(reduceMotion\|\|!visibleRef.current\|\|!taskRowVisible\(move.sourceRow\)\)/);assert.doesNotMatch(s,/\?0:350/);
 assert.match(s,/generation!==focusGeneration.current\|\|scope!==currentWarmFeedbackScope\(\)/);assert.match(s,/focus!==document.body&&!focus.closest\(rowSelector\)/);assert.match(s,/taskRowVisible\(target\)&&!target.disabled/);assert.match(s,/performance.now\(\)-started<1200/);assert.match(s,/cancelTaskFocus\(\);taskPending.current=true/);
 assert.match(s,/bindSolisConfirmedCheck\(node,checked,/);assert.doesNotMatch(css,/warm-task-(?:pulse|draw)/);
});
test('calendar and code overlay retain only scrubbed motion shell, never outdated dialog or live code',()=>{
 const hook=read('hooks/useSolisModalMotion.ts');assert.match(hook,/token!==generation.current/);assert.match(hook,/duration:.26/);assert.match(hook,/duration:.36/);assert.match(hook,/else finish\(\)/);
 for(const n of ['EventModal','LoyaltyCardMobileModal']){const s=read('components/'+n+'.tsx');assert.match(s,/if\(!open&&pose.reduced\)return null/);assert.match(s,/role=\{open\?'dialog':undefined\}/);assert.match(s,n==='LoyaltyCardMobileModal'?/\{open&&card&&<>/:/\{open&&<>/);assert.match(s,/return createPortal\(/);assert.match(s,/useBodyScrollLock\(open\)/);}
 const wallet=read('components/Wallet.tsx'),service=read('components/ServicesHub.tsx'),optics=read('components/overview/SolisPresentation.tsx');assert.match(wallet,/active&&visibleBarcodeCard/);assert.match(wallet,/codeAccess&&leavingBarcodeCard\?\.scope===codeScope&&cards.includes\(leavingBarcodeCard.card\)/);assert.match(wallet,/card=\{actualBarcodeCard\?\?null\}/);assert.match(wallet,/current===validBarcodeExit\?null:current/);assert.doesNotMatch(wallet,/DEFAULT_SAMPLE_CARDS/);assert.match(service,/data-solis-home-view=\{homeView/);assert.match(optics,/card.closest<HTMLElement>\('\[data-solis-wallet-tilt\]'\)/);assert.match(optics,/\.5-y\/box.height\)\*12/);assert.match(optics,/x\/box.width-.5\)\*14/);
});

test('Wallet keeps native modal keyboard focus through actual disabled writes and restores only the same failed owner',()=>{
 const s=read('components/Wallet.tsx');
 const hold=s.slice(s.indexOf('const holdWriteFocus='),s.indexOf('useBodyScrollLock(active'));
 assert.match(hold,/!root.contains\(source\)/);assert.match(hold,/focused!==document.body&&!root.contains\(focused\)/);assert.match(hold,/root.focus\(\{preventScroll:true\}\)/);
 assert.match(hold,/hold.scope!==walletFocusScope\|\|!availableDialog\(hold.root\)/);
 assert.match(hold,/hold.owner===editingCard/);assert.match(hold,/hold.owner===cardToDelete/);assert.match(hold,/document.activeElement!==hold.root&&document.activeElement!==document.body/);
 assert.match(hold,/!previous.matches\(':disabled'\)/);assert.match(hold,/!previous.closest\('\[inert\]'\)/);
 assert.match(s,/holdWriteFocus\(editorSurface.ref.current,e.currentTarget,editingCard\);\s*mutationRef.current=true;setBusy\(true\)/);
 assert.match(s,/holdWriteFocus\(deleteSurface.ref.current,source,cardToDelete\);\s*mutationRef.current=true;setBusy\(true\)/);
 assert.equal((s.match(/catch\{\s*failedFocus.current=heldFocus;/g)||[]).length,2);
 assert.match(s,/closeEditor=\(\)=>\{if\(!mutationRef.current\)/);assert.match(s,/closeDelete=\(\)=>\{\s*if\(mutationRef.current\)return/);
});

test('Wallet denied deletion resolves the original logical card opener only after actual detached rollback',()=>{
 const s=read('components/Wallet.tsx');
 assert.match(s,/document.activeElement===node\?\{node,owner:card,scope:walletFocusScope,denied:false\}/);
 assert.match(s,/origin\?\.owner===cardToDelete&&origin.scope===walletFocusScope\)origin.denied=true/);
 assert.match(s,/origin\?\.denied&&origin.owner===cardToDelete&&origin.scope===walletFocusScope&&!origin.node.isConnected/);
 assert.match(s,/request.scope!==walletFocusScope\|\|request.node.isConnected/);
 assert.match(s,/!context.available\|\|context.scope!==request.scope/);assert.match(s,/root.closest\('\[inert\]'\)/);assert.match(s,/document.activeElement!==document.body\|\|document.querySelector\('\[aria-modal=true\]:not\(\[inert\]\)'\)/);
 assert.match(s,/el.dataset.walletCard===request.owner.id/);assert.match(s,/button\[data-wallet-delete-opener\]/);assert.match(s,/data-wallet-delete-opener aria-label="Удалить карту"/);assert.match(s,/!target.disabled&&!target.closest\('\[inert\]'\)/);
 assert.match(s,/performance.now\(\)-start<1200/);assert.match(s,/return\(\)=>cancelAnimationFrame\(frame\)/);
 assert.match(s,/\[active,cardToDelete,editingCard,activeBarcodeCard,walletFocusScope\]/);
});


test('SOLIS service grid wins lazy legacy stylesheet order without changing actual service controls',()=>{
 const css=read('components/solisPlanner.css'),service=read('components/ServicesHub.tsx');
 assert.match(css,/\[data-warm-services=true\]\[data-solis-home-view=services\] \.terra-service-grid\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\);gap:16px/);
 assert.match(css,/@media\(max-width:759px\)\{\[data-warm-services=true\]\[data-solis-home-view=services\] \.terra-service-grid\{grid-template-columns:minmax\(0,1fr\);gap:10px/);
 assert.match(service,/data-warm-services="true" data-solis-home-view=\{homeView/);
 assert.match(service,/data-purpose="service-cards-grid"/);assert.match(service,/data-service-id=\{app.id\}/);
});
