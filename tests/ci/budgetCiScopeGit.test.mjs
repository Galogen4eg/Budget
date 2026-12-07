import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { getPullRequestPaths, selectBudgetCiScope } from '../../scripts/budgetCiScope.mjs';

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
  assert.equal(select(getPullRequestPaths({ base: merge, head: cssHead, merge: git('rev-parse', 'HEAD'), cwd })), 'fast');
});
