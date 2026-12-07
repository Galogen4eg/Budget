import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { getPullRequestPaths, selectBudgetCiScope, getPresentationChanges } from '../../scripts/budgetCiScope.mjs';
import { navigationImpact, IMPACT_PATH } from '../../scripts/navigationImpact.mjs';
import { RELEASE_PLAN_PATH } from '../../scripts/releasePolicy.mjs';

test('verified merge diff uses both exact parents and detects renames out of critical paths', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'budget-scope-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'main');
  git('config', 'user.email', 'budget-test@example.org');
  git('config', 'user.name', 'Budget test');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.hooksPath', join(cwd, 'no-hooks'));
  writeFileSync(join(cwd, 'firestore.rules'), 'example\n');
  git('add', '.'); git('commit', '-m', 'base'); const base = git('rev-parse', 'HEAD');
  git('checkout', '-b', 'candidate');
  git('mv', 'firestore.rules', 'index.css'); git('commit', '-m', 'rename'); const head = git('rev-parse', 'HEAD');
  git('checkout', 'main'); git('merge', '--no-ff', 'candidate', '-m', 'merge'); const merge = git('rev-parse', 'HEAD');
  const select = paths => selectBudgetCiScope({ eventName: 'pull_request', paths, draft:true });
  const paths = getPullRequestPaths({ base, head, merge, cwd });
  assert.deepEqual(paths.sort(), ['firestore.rules', 'index.css']);
  assert.equal(select(paths), 'full');
  assert.equal(getPullRequestPaths({ base, head: base, merge, cwd }), null);
  assert.equal(getPullRequestPaths({ base, head, merge: 'invalid', cwd }), null);

  git('checkout', '-b', 'pure-css'); writeFileSync(join(cwd, 'index.css'), 'body {}\n');
  git('add', 'index.css'); git('commit', '-m', 'css'); const cssHead = git('rev-parse', 'HEAD');
  git('checkout', 'main'); git('merge', '--no-ff', 'pure-css', '-m', 'css merge');
  assert.equal(select(getPullRequestPaths({ base: merge, head: cssHead, merge: git('rev-parse', 'HEAD'), cwd })), 'full');
});

test('local proof reads the entire exact Git merge diff, not an asserted subset', t=>{
 const cwd=mkdtempSync(join(tmpdir(),'budget-presentation-'));t.after(()=>rmSync(cwd,{force:true,recursive:true}));
 const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git('init','-b','main');git('config','user.email','budget-test@example.org');git('config','user.name','Budget test');git('config','commit.gpgsign','false');git('config','core.hooksPath',join(cwd,'no-hooks'));
 mkdirSync(join(cwd,'components'));mkdirSync(join(cwd,'public'));mkdirSync(join(cwd,'.qa'));
 const write=(path,data)=>writeFileSync(join(cwd,path),data);
 const css='/* qa-scope:overview-summary:begin */\n[data-terra-editorial="overview"] .metric{gap:4px}\n/* qa-scope:overview-summary:end */\n';
 write('package.json',JSON.stringify({version:'0.1.5',dependencies:{react:'18'}}));write('public/terra-ui.css',css);write('firestore.rules','unchanged');git('add','.');git('commit','-m','base');const base=git('rev-parse','HEAD');
 git('checkout','-b','local');write('public/terra-ui.css',css.replace('4px','8px'));write('package.json',JSON.stringify({version:'0.1.6',dependencies:{react:'18'}}));write('.qa/release-plan.json','{}');write('.qa/navigation-impact.json','{}');git('add','.');git('commit','-m','local');const head=git('rev-parse','HEAD');
 git('checkout','main');git('merge','--no-ff','local','-m','merge');const merge=git('rev-parse','HEAD');
 assert.deepEqual(getPresentationChanges({base,head,merge,cwd}).sections,['overview']);
 assert.equal(getPresentationChanges({base,head:base,merge,cwd}).verified,false);
 git('checkout','-b','protected');write('public/terra-ui.css',css.replace('4px','12px'));write('firestore.rules','changed');git('add','.');git('commit','-m','protected');const protectedHead=git('rev-parse','HEAD');git('checkout','main');git('merge','--no-ff','protected','-m','merge');
 assert.equal(getPresentationChanges({base:merge,head:protectedHead,merge:git('rev-parse','HEAD'),cwd}).verified,false);
});

test('exact merge supports a scoped visual-helper revision without allowing shared runner or financial changes', t=>{
 const cwd=mkdtempSync(join(tmpdir(),'budget-section-scope-'));t.after(()=>rmSync(cwd,{force:true,recursive:true}));
 const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git('init','-b','main');git('config','user.email','budget-test@example.org');git('config','user.name','Budget test');git('config','commit.gpgsign','false');git('config','core.hooksPath',join(cwd,'no-hooks'));
 for(const dir of ['public','tests','utils','.qa'])mkdirSync(join(cwd,dir));
 const write=(path,data)=>writeFileSync(join(cwd,path),data);
 const css='/* qa-scope:overview-summary:begin */\n[data-terra-editorial="overview"] .metric{gap:4px}\n/* qa-scope:overview-summary:end */\n';
 const pilot='shared setup\nasync function overviewGeometryCase OLD\n// Isolated geometry matrix: shared runner';
 write('package.json',JSON.stringify({version:'0.1.6',dependencies:{react:'18'}}));write('public/terra-ui.css',css);write('tests/terraV2PilotBrowser.mjs',pilot);write('utils/budgetFinancialMath.ts','unchanged');git('add','.');git('commit','-m','base');const base=git('rev-parse','HEAD');
 git('checkout','-b','visual');write('public/terra-ui.css',css.replace('4px','8px'));write('tests/terraV2PilotBrowser.mjs',pilot.replace('OLD','NEW'));git('add','.');git('commit','-m','visual');const head=git('rev-parse','HEAD');git('checkout','main');git('merge','--no-ff','visual','-m','merge');const merge=git('rev-parse','HEAD');
 const presentation=getPresentationChanges({base,head,merge,cwd});
 assert.deepEqual(presentation.sections,['overview']);
 const paths=[...getPullRequestPaths({base,head,merge,cwd}),RELEASE_PLAN_PATH,IMPACT_PATH];
 const release={valid:true,kind:'product',depth:'related'};
 const handoff={version:1,risk:'local-ui',changedPaths:paths.filter(p=>p!==RELEASE_PLAN_PATH&&p!==IMPACT_PATH),directSections:['overview'],regressionSections:[],rationale:'bounded view regression',acceptance:['scoped browser checks']};
 const impact=navigationImpact({eventName:'pull_request',paths,handoff,release,presentation});
 assert.equal(selectBudgetCiScope({eventName:'pull_request',paths,release,impact,presentation}),'ui-local');
 git('checkout','-b','unsafe');write('public/terra-ui.css',css.replace('4px','12px'));write('utils/budgetFinancialMath.ts','changed');git('add','.');git('commit','-m','unsafe');const unsafe=git('rev-parse','HEAD');git('checkout','main');git('merge','--no-ff','unsafe','-m','merge');
 assert.equal(getPresentationChanges({base:merge,head:unsafe,merge:git('rev-parse','HEAD'),cwd}).verified,false);
});
