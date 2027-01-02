import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const ci = read('.github/workflows/budget-ci.yml');
const checks = read('.github/workflows/budget-checks.yml');
const browser = read('.github/workflows/budget-browser-smoke.yml');
const settings = read('components/SettingsModal.tsx');
const scope = read('.github/workflows/budget-ci-scope.yml');
const rules = read('.github/workflows/budget-firestore-rules.yml');
const crud = read('.github/workflows/budget-firestore-crud.yml');
const release = read('.github/workflows/budget-release-validation.yml');
const ux = read('.github/workflows/budget-ux-system-audit.yml');

const ciStep=id=>{
 const block=ci.split(/^      - name: /m).find(part=>part.includes('\n        id: '+id+'\n'));
 assert.ok(block,'Missing CI step: '+id);
 return block;
};
const fullGuard=/if: always\(\) && !cancelled\(\) && steps\.install\.outcome == 'success' && needs\.scope\.outputs\.profile != 'unit-development'/;
const focusedGuard=/if: always\(\) && !cancelled\(\) && steps\.install\.outcome == 'success' && needs\.scope\.outputs\.profile == 'unit-development'/;

test('Telegram failure branch narrows discriminated result before accessing error',()=>{
 assert.match(settings,/['"]error['"] in result \? result\.error/);
 assert.doesNotMatch(settings,/toast\.error\(result\.error\)/);
});
test('authoritative CI always typechecks before either build',()=>{
 for(const workflow of [ci,checks]){
  assert.match(workflow,/pull_request:/);
  assert.match(workflow,/push:/);
  assert.match(workflow,/branches: \[main\]/);
  assert.match(workflow,/node-version: ['"]24['"]/);
 }
 const typeIndex=ci.indexOf('npx tsc --noEmit');
 const buildIndex=ci.indexOf('npm run build');
 assert.ok(typeIndex>=0 && buildIndex>typeIndex,'Budget CI must typecheck before full tests/build');
 assert.doesNotMatch(checks,/npx tsc --noEmit|npm run build/,'Budget checks must not duplicate expensive full gates');
 assert.match(checks,/tests\/familyBudgetProjection\.test\.mjs/);
 assert.match(checks,/tests\/ciWorkflowGuard\.test\.mjs/);
});

test('risk-based profiles skip only applicable suites; manual release runs all six',()=>{
 for (const workflow of [ci,rules,crud]) {
  assert.match(workflow,/uses: \.\/\.github\/workflows\/budget-ci-scope\.yml/);
  assert.match(workflow,/needs: scope/);
  assert.match(workflow,/needs: scope/);
  assert.doesNotMatch(workflow,/paths(?:-ignore)?:/);
 }
 for(const id of ['typecheck','dates','regression'])assert.match(ciStep(id),fullGuard);
 assert.match(ciStep('regression'),/if npm run build --ignore-scripts; then/);
 for(const workflow of [rules,crud])assert.match(workflow,/if: needs\.scope\.outputs\.profile == 'full' \|\| needs\.scope\.outputs\.profile == 'ui-related'/);
 assert.match(rules,/expectedRulesResult\(process\.env\.PROFILE\)/);
 assert.match(scope,/persist-credentials: false/);
 assert.match(checks,/tests\/ci\/budgetCiScopeGit\.test\.mjs/);
 assert.match(checks,/tests\/ciDevelopmentScope\.test\.mjs/);
 assert.match(ciStep('focused'),focusedGuard);
 assert.match(ci,/UNIT_TESTS: \$\{\{ needs\.scope\.outputs\.unit_tests \}\}/);
 assert.doesNotMatch(ci,/ready_for_review/);
 assert.doesNotMatch(rules,/ready_for_review/);
 assert.match(release,/workflow_dispatch:/);
 assert.match(release,/needs: \[ci, checks, browser, rules, crud, ux\]/);
 assert.match(release,/test "\$outcome" = success/);
 for (const [file, workflow] of Object.entries({
  ci, checks, 'browser-smoke': browser, 'firestore-rules': rules, 'firestore-crud': crud, 'ux-system-audit': ux,
 })) {
  assert.match(workflow,/workflow_call:/);
  assert.ok(release.includes('./.github/workflows/budget-'+file+'.yml'));
 }
});

test('browser smoke builds real preview without re-running full test suite',()=>{
 assert.match(browser,/npx vite build/);
 assert.doesNotMatch(browser,/npm run build|npx tsc --noEmit/);
 assert.match(browser,/playwright install --with-deps --only-shell chromium/);
});
test('UI browser smoke runs on every applicable profile, never a path filter',()=>{
 assert.match(browser,/pull_request:/);
 assert.match(browser,/push:/);
 assert.doesNotMatch(browser,/paths:\s*\n/);
 assert.match(browser,/tests\/budgetBrowserSmoke\.mjs/);
 assert.match(browser,/if: needs\.scope\.outputs\.profile != 'unit-development'/);
});
test('GitHub Action runtimes use maintained Node24-based versions',()=>{
 for(const workflow of [ci,checks,browser]){
  assert.match(workflow,/actions\/checkout@v5/);
  assert.match(workflow,/actions\/setup-node@v5/);
 }
 assert.match(browser,/actions\/upload-artifact@v6/);
});

test('quota guard: smoke test blocks external APIs and service workers',()=>{
 const smoke=read('tests/budgetBrowserSmoke.mjs');
 assert.match(smoke,/Browser smoke requires a loopback preview/);
 assert.match(smoke,/origin===previewOrigin\|\|\(request\.method\(\)==='GET'&&staticTypes\.get\(origin\)===request\.resourceType\(\)\)/);
 assert.match(smoke,/return allowed\?route\.continue\(\):route\.abort\(\)/);
 assert.doesNotMatch(smoke,/\['https:\/\/cdn\.tailwindcss\.com','script'\]/);
 assert.match(smoke,/runtime Tailwind CDN still present/);
 assert.doesNotMatch(smoke,/https:\/\/[^'\"\n]*firebase/);
 const pageSites=[...smoke.matchAll(/(?:const |let )?(\w+)\s*=\s*await browser\.newPage\(([^;\n]+)\);/g)];
 assert.ok(pageSites.length>=2,'Expected demo and dark browser contexts');
 assert.equal(pageSites.length,(smoke.match(/browser\.newPage\(/g)||[]).length,'Every context creation must be inspected');
 for(const [site,variable,options] of pageSites){
  assert.match(options,/serviceWorkers:\s*'block'/,variable+': service workers must be blocked');
  assert.match(smoke.slice(smoke.indexOf(site)+site.length),new RegExp('^\\s*await isolate\\('+variable+'\\);'),variable+': isolate before use');
 }
});
test('quota guard: shared financial listeners do not restart on profile discovery',()=>{
 const data=read('contexts/DataContext.tsx');
 assert.match(data,/const financialQueryMemberId=householdPersonal\?confirmedOwnMemberId:undefined/);
 assert.match(data,/const financialScope=familyId\?JSON\.stringify\(\[familyId,user\?\.uid\?\?null,policyReady,householdPersonal,financialQueryMemberId\?\?null,financialRetry\]\)/);
 assert.match(data,/\[familyId,financialScope,policyReady,householdPersonal,financialQueryMemberId\]/);
 assert.match(data,/familyId && user\?\.uid \? subscribeToGlobalRules/);
});
test('quota guard: correcting one savings row does not rescan the ledger',()=>{
 assert.doesNotMatch(settings,/await confirmExternalSavingsTransfer[^\n]*await checkReadiness/);
 assert.match(settings,/savingsLinkIssues:prev\.savingsLinkIssues\?\.filter\(row=>row\.id!==issue\.id\)/);
 assert.match(settings,/После исправления всех записей повторите проверку/);
 assert.match(settings,/!!readiness\.issues\.length/);
});
test('quota exhaustion produces explicit HTTP 429 and client cooldown',()=>{
 const api=read('api/budget-policy.js'),db=read('utils/db.ts');
 assert.match(api,/error\?\.code===8/);
 assert.match(api,/res\.status\(429\)\.json\(\{code:'firestore-quota'/);
 assert.match(db,/Date\.now\(\)<budgetPolicyRetryAt/);
 assert.match(db,/budgetPolicyRetryAt=Date\.now\(\)\+300_000/);
});

test('visual geometry runs independently and incomplete evidence cannot pass release',()=>{
 const pilot=read('tests/terraV2PilotBrowser.mjs'),harness=read('tests/fullApplicationCrudBrowser.mjs');
 assert.match(crud,/name: Verify the independent responsive geometry matrix[\s\S]*?BUDGET_CI_PROFILE:[^\n]+\s+run: [^\n]*--geometry-only --populated/);
 assert.match(crud,/name: Require visual case manifest\s+if: always\(\) && !cancelled\(\)\s+run: test -s artifacts\/terra-v2-pilot\/geometry-results.json/);
 assert.match(crud,/if-no-files-found: error/);
 assert.doesNotMatch(crud,/continue-on-error:/);
 assert.match(harness,/if\(geometryOnly\)\{\s*await runTerraGeometryPilot\(/);
 assert.match(pilot,/await runVisualCases\(cases,/);
 assert.match(pilot,/visualReview:'NOT_REVIEWED'/);
 assert.match(pilot,/await writeFile\(out\+'\/geometry-results.json'/);
 assert.match(pilot,/assertVisualCasesComplete\(cases,results\)/);
 assert.match(pilot,/assert.equal\(ledgerUnchanged,true/);
});

test('emulator suites execute independently and the aggregate fails closed',()=>{
 const jobs=Object.fromEntries([...crud.matchAll(/^  ([\w-]+):\n([\s\S]*?)(?=^  [\w-]+:\n|(?![\s\S]))/gm)].map(m=>[m[1],m[2]]));
 const expected={'persistence':'node artifacts/firestore-crud.mjs','transaction-crud':'node tests/transactionCrudBrowser.mjs','modules':'node tests/fullApplicationCrudBrowser.mjs"','navigation':'--navigation --populated','geometry':'--geometry-only --populated'};
 for(const [id,command] of Object.entries(expected)){
  assert.ok(jobs[id],id);
  assert.match(jobs[id],/needs: scope\n/,id);
  assert.ok(jobs[id].includes(command),id);
  assert.match(jobs[id],/emulators:exec/,id);
  if(id==='geometry')assert.match(jobs[id],/if: needs\.scope\.outputs\.geometry_sections != ''/,id);
  else if(id==='navigation')assert.match(jobs[id],/if: needs\.scope\.outputs\.profile != 'unit-development'/,id);
  else assert.match(jobs[id],/if: needs\.scope\.outputs\.profile == 'full' \|\| needs\.scope\.outputs\.profile == 'ui-related'/,id);
 }
 assert.match(jobs.navigation,/test -s artifacts\/terra-v2-pilot\/modal-pointer-report\.json/);
 assert.match(jobs.geometry,/test -s artifacts\/terra-v2-pilot\/geometry-results\.json/);
 const names=[...crud.matchAll(/^\s+name: (terra-v2-pilot-[\w-]+)$/gm)].map(m=>m[1]);
 assert.equal(names.length,3);assert.equal(new Set(names).size,3);
 const gate=jobs['crud-emulator'];
 assert.match(gate,/needs: \[scope, persistence, transaction-crud, modules, navigation, geometry\]/);
 assert.match(gate,/if: always\(\) && !cancelled\(\)/);
 for(const id of ['persistence','transaction-crud','modules','navigation','geometry'])assert.ok(gate.includes('needs.'+id+'.result'),id);
 assert.match(gate,/test "\$SCOPE_RESULT" = success/);
 assert.match(gate,/expectedEmulatorResults\(e\.PROFILE,e\.NAVIGATION_SECTIONS\)/);
 assert.match(gate,/assert\.deepEqual\(actual,expected/);
 for(const field of ['PERSISTENCE_RESULT','TRANSACTION_RESULT','MODULES_RESULT','NAVIGATION_RESULT','GEOMETRY_RESULT'])assert.ok(gate.includes('e.'+field),field);
 assert.doesNotMatch(crud,/continue-on-error:/);
});

test('navigation workflow consumes verified impact and full release remains fail closed',()=>{
 assert.match(scope,/navigation_sections: \$\{\{ steps\.select\.outputs\.navigation_sections \}\}/);
 assert.match(crud,/BUDGET_NAVIGATION_SECTIONS: \$\{\{ needs\.scope\.outputs\.navigation_sections \}\}/);
 assert.match(crud,/test -n "\$NAVIGATION_SECTIONS"/);
 const harness=read('tests/fullApplicationCrudBrowser.mjs'),pilot=read('tests/terraV2PilotBrowser.mjs');
 assert.match(harness,/if\(populated&&financialNavigation\)/);
 assert.match(harness,/sections:navigationSections/);
 assert.match(pilot,/completed\.length,sections\.length\*4/);
 assert.match(pilot,/modalPointerResults\.length,expected/);
 assert.match(release,/workflow_dispatch:/);
});

test('scoped UI uses real risk selection and retains the common unit/build gate',()=>{
 const regression=ciStep('regression');
 assert.match(regression,fullGuard);
 assert.match(regression,/if npm run prebuild; then/);
 assert.match(regression,/if npm run build --ignore-scripts; then/);
 assert.ok(regression.indexOf('npm run prebuild')<regression.indexOf('npm run build --ignore-scripts'));
 assert.equal((regression.match(/failed=1/g)||[]).length,2,'Either test or build failure must fail the gate');
 assert.match(regression,/exit "\$failed"/);
 assert.doesNotMatch(ci,/continue-on-error:\s*true/);
 assert.match(checks,/tests\/qaPresentationImpact\.test\.mjs/);
 assert.match(scope,/geometry_sections: \$\{\{ steps\.select\.outputs\.geometry_sections \}\}/);
 assert.match(read('scripts/budgetCiScope.mjs'),/getPresentationChanges\(\{base:prBase,head:prHead,merge\}\)/);
 assert.match(checks,/tests\/uiCiOptimization\.test\.mjs/);
 assert.match(crud,/BUDGET_CI_PROFILE: \$\{\{ needs\.scope\.outputs\.profile \}\}/);
 const harness=read('tests/fullApplicationCrudBrowser.mjs');
 assert.match(harness,/navigationDevelopmentOptions\(process\.env\.BUDGET_CI_PROFILE,navigationSelection\)/);
 assert.match(harness,/const financialNavigation=navigationOptions\.financialPrerequisites&&navigationSections\.some/);
 assert.match(harness,/extraViewports:navigationOptions\.extraLightViewports/);
 assert.match(harness,/extraViewports:navigationOptions\.extraDarkViewports/);
 assert.match(ux,/needs: scope/);
 assert.match(ux,/if: success\(\) && needs\.scope\.outputs\.profile != 'unit-development'/);
 assert.match(ux,/BUDGET_NAVIGATION_SECTIONS: \$\{\{ needs\.scope\.outputs\.navigation_sections \}\}/);
 assert.match(harness,/selectedSections:navigationSections/);
 assert.match(harness,/sections:geometrySections\(/);
 assert.match(ux,/node scripts\/auditUiSystem\.mjs/);
 assert.match(release,/UX_RESULT: \$\{\{ needs\.ux\.result \}\}/);
 assert.match(release,/for outcome in [^\n]*"\$UX_RESULT"/);
 for(const workflow of [ci,checks,browser,crud,ux]){
  assert.match(workflow,/cache: npm\s+cache-dependency-path: \|\s+package-lock\.json\s+package\.json/);
  assert.doesNotMatch(workflow,/path: node_modules/);
 }
});

test('UX audit summary uses a YAML block scalar for text containing a colon',()=>{
 assert.match(ux,/name: Record deferred system-wide browser audit\n[^\n]*\n\s+run: \|\n\s+echo "Development only:/);
});

test('all dedicated budget regressions run in the existing browser smoke job with bounded independent logs',()=>{
 const runner=read('scripts/runBudgetNativeBrowserSmoke.sh');
 assert.match(browser,/run: bash scripts\/runBudgetNativeBrowserSmoke\.sh/);
 assert.match(browser,/if: always\(\) && !cancelled\(\) && steps\.preview\.outcome == 'success' && steps\.chromium\.outcome == 'success'/);
 for(const script of ['budgetPrivacyLimitBrowser','overviewDailyPrivacyBrowser','transactionPeriodSelectionBrowser','bulkTransactionDeleteBrowser','bulkDuplicatePendingBrowser','mandatoryPaymentTotalsBrowser','futureManualPaymentBrowser','budgetHistoryDateBrowser','futureBookedPresentationBrowser']){
  assert.match(runner,new RegExp('^  '+script+'$','m'));assert.ok(read('tests/'+script+'.mjs').includes('playwright'));
 }
 assert.match(runner,/export CI=true/);
 assert.match(runner,/timeout --signal=TERM --kill-after=15s 180s/);
 assert.match(runner,/set -o pipefail/);assert.match(runner,/tee "\$evidence\/run.log"/);
 assert.match(runner,/failed=1/);assert.match(runner,/exit "\$failed"/);
 assert.match(browser,/path: artifacts\/budget-browser\//);
 assert.match(read('tests/budgetBrowserSmoke.mjs'),/button\[data-budget-date-button\]\[aria-current="date"\]/);
 assert.match(read('tests/navigationAudit.mjs'),/button\[data-budget-date-button\]\[aria-current="date"\]/);
 assert.match(read('tests/futureBookedPresentationBrowser.mjs'),/day-detail-future'\)\.innerText\(\),\/записей нет\//);
});
