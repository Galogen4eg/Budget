import assert from 'node:assert/strict';
import test from 'node:test';
import { selectBudgetCiScope } from '../scripts/budgetCiScope.mjs';

const select = (paths, eventName = 'pull_request') => selectBudgetCiScope({ eventName, paths, draft:true });

test('unverified styling and other unclassified paths fail closed', () => {
  assert.equal(select(['index.css', 'public/terra-ui.css']), 'full');
  for (const path of ['components/FamilyPlansDesktop.tsx', 'utils/db.ts', 'firestore.rules',
    'contexts/AuthContext.tsx', 'api/budget-policy.js', 'package.json',
    '.github/workflows/budget-ci.yml', 'docs/ci-release-gates.md', 'some.css']) {
    assert.equal(select(['index.css', path]), 'full', path);
  }
  assert.equal(select(null), 'full');
  assert.equal(select([]), 'full');
});

test('release dispatch and main pushes always run full CI', () => {
  for (const event of ['workflow_dispatch', 'push', 'workflow_call', '']) {
    assert.equal(select(['index.css'], event), 'full');
  }
});
