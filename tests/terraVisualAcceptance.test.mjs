import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Terra visual acceptance is a documented prerequisite for every section',()=>{
 assert.match(read('AGENTS.md'),/docs\/ui-design-contract.md/);
 assert.match(read('docs/ui-design-contract.md'),/VA-01[\s\S]*VA-08/);
 assert.match(read('docs/ci-release-gates.md'),/Visual acceptance/);
});
test('chart semantics are separate from destructive actions and match their legends',()=>{
 const css=read('public/terra-ui.css');
 for(const role of ['income-chart','expense-chart','danger-solid','danger-hover','on-danger'])assert.match(css,new RegExp('--terra-'+role+':'));
 const chart=read('components/drilldown/DrillDownAnalyticsChart.tsx');
 assert.match(chart,/fill="var\(--terra-expense-chart\)"/);
 assert.match(chart,/fill="var\(--terra-income-chart\)"/);
 assert.match(chart,/bg-\[var\(--terra-expense-chart\)\]/);
 assert.match(chart,/bg-\[var\(--terra-income-chart\)\]/);
 assert.match(read('components/overview/OverviewExpenseChart.tsx'),/fill="var\(--terra-expense-chart\)"/);
});

test('overview theme canvas switches atomically and mobile navigation uses shared palette',()=>{
 const overview=read('components/TerraOverview.tsx');
 const canvas=overview.match(/data-testid="overview-scroll-container"[^>]+/)[0];
 assert.match(canvas,/bg-\[var\(--terra-canvas\)\]/);
 assert.doesNotMatch(canvas,/transition-colors|transition-all/);
 const nav=read('components/WarmIslandNavigation.tsx'),css=read('components/warmIsland.css');
 assert.match(nav,/aria-current=\{active\?'page':undefined\}/);
 assert.match(css,/background:var\(--bg-island\);color:var\(--text-on-dark\)/);
 assert.doesNotMatch(nav,/dark:text-green-400/);
});
test('category picker animates only its dialog surface, never the full viewport scrim or editor',()=>{
 const hook=read('hooks/useSolisModalMotion.ts');
 assert.match(hook,/closedPose=\{opacity:0,scale:\.94,y:14\}/);
 assert.match(hook,/scrim.start\(fade,solisDialogScrimTransition\)/);
 for(const name of ['Desktop','Mobile']){
  const s=read('components/'+name+'CategoryPickerModal.tsx');
  const scrim=s.split('data-solis-picker-present=')[1].split('className=')[0];
  const panel=s.split('data-terra-picker-panel=')[1].split('className=')[0];
  assert.match(scrim,/initial=\{reduced\?false:\{opacity:0\}\} animate=\{pose.scrim\}/);
  assert.doesNotMatch(scrim,/scale:|pose.panel|100%|spring/);
  assert.match(panel,/initial=\{reduced\?false:pose.closedPose\} animate=\{pose.panel\}/);
  assert.match(s,/useModalSurface\(requestClose,\{enabled:isOpen,/);
  assert.match(s,/\{isOpen&&<>/);
 }
});

test('assistant does not fabricate voice commands, file analysis or initial family balances',()=>{
 const s=read('components/AIChat.tsx');
 assert.doesNotMatch(s,/Купили фермерские яблоки и сыр на 720 рублей|Проанализируй и запиши операции|Все семейные показатели в норме/);
 assert.match(s,/if\(transcript\)setInput\(/);
 assert.match(s,/onClick=\{finishVoiceRecording\}/);
 assert.match(s,/Анализ файлов недоступен/);
 assert.match(read('components/AIChatModal.tsx'),/useModalSurface\(/);
 assert.match(read('components/AIChatModal.tsx'),/useMobileViewport\(/);
});


test('assistant respects reduced motion and does not display fake audio levels',()=>{
 const s=read('components/AIChat.tsx');
 // The conversation now follows the bottom without animated scrolling, and
 // respects manual scrolling instead of forcing the reader back to the latest answer.
 assert.match(s,/if\(el\)el\.scrollTop=el\.scrollHeight/);
 assert.match(s,/if\(stickToBottomRef\.current\)jumpToLatest\(\)/);
 assert.doesNotMatch(s,/scrollIntoView\(|behavior:\s*['"]smooth['"]/);
 assert.doesNotMatch(s,/animate-wave-[1-4]/);
 assert.match(s,/animate-spin motion-reduce:animate-none/);
 assert.doesNotMatch(s,/animate-bounce/);
 assert.match(read('index.css'),/@media \(prefers-reduced-motion: reduce\) \{\s*\.msg-in, \.animate-msg-in \{ animation: none !important; \}/);
});


test('shared motion rules cover CSS loading and interaction feedback',()=>{
 const css=read('public/terra-ui.css');
 assert.match(css,/\.animate-spin, \.animate-pulse, \.animate-bounce[^{}]*\{ animation: none !important; \}/);
 assert.match(css,/--tw-scale-x: 1 !important;\s*--tw-scale-y: 1 !important;/);
 for(const name of ['LoginScreen','PinScreen','SettingsModal']){
  const s=read('components/'+name+'.tsx');
  assert.match(s,/Boolean\(useReducedMotion\(\)\)/);
  if(name==='SettingsModal'){
   assert.match(s,/panelMotion.start\(panel,solisDialogPanelTransition\)/);
   assert.match(s,/backdropMotion.start\(backdrop,solisDialogScrimTransition\)/);
   assert.match(s,/enabled:present/);
  }else assert.match(s,/terraTransition\(reduced/);
  assert.doesNotMatch(s,/initial=\{\{[^}]*scale:/);
 }
 for(const name of ['PinScreen','SettingsModal','AIChat'])assert.doesNotMatch(read('components/'+name+'.tsx'),/\btransition-all\b/);
});

test('overview attention precedes money in both layouts and keeps native disclosure',()=>{
 const s=read('components/TerraOverview.tsx');
 const mobile=s.split('data-terra-layout="mobile"')[1].split('DESKTOP VIEW')[0];
 const desktop=s.split('<OverviewHeaderBar')[1];
 assert.ok(mobile.indexOf('{attentionCard}')>=0&&mobile.indexOf('{attentionCard}')<mobile.indexOf('data-testid="overview-balance-mobile"'));
 assert.ok(desktop.indexOf('{attentionCard}')>=0&&desktop.indexOf('{attentionCard}')<desktop.indexOf('data-testid="overview-metrics-desktop"'));
 assert.match(s,/<details data-testid="overview-attention"/);
 assert.match(s,/<summary data-overview-attention-toggle/);
 assert.match(s,/isCurrentCalendarMonth&&!settings\.privacyMode&&attentionCount>0/);
});
