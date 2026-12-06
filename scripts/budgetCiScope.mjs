import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { navigationImpact, IMPACT_PATH } from './navigationImpact.mjs';

// Only known presentation assets get the fast profile. Unknown files, source
// code, CI, tests, dependencies, and configuration always get full coverage.
const cosmetic = new Set([
  'index.css', 'terra-tailwind.css', 'public/terra-splash.css', 'public/terra-ui.css',
]);

export function selectBudgetCiScope({ eventName, paths }) {
  return eventName === 'pull_request' && Array.isArray(paths) && paths.length > 0
    && paths.every(path => cosmetic.has(path)) ? 'fast' : 'full';
}

const sha = /^[a-f0-9]{40}$/;
const git = (args, cwd) => execFileSync('git', args, {
  cwd, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
});

export function getPullRequestPaths({ base, head, merge, cwd }) {
  if (![base, head, merge].every(value => typeof value === 'string' && sha.test(value))) return null;
  try {
    // Reject stale/surprising checkout refs; do not make a shallow or partial
    // comparison on a different commit than the candidate being tested.
    if (git(['rev-parse', 'HEAD', 'HEAD^1', 'HEAD^2'], cwd).trim() !== [merge, base, head].join('\n')) return null;
    return git(['diff', '--name-only', '--no-renames', '-z', base, merge, '--'], cwd)
      .split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

function run() {
  const { GITHUB_EVENT_NAME: eventName, GITHUB_EVENT_PATH: eventPath,
    GITHUB_SHA: merge, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary } = process.env;
  let paths = null;
  if (eventName === 'pull_request') {
    try {
      const { pull_request: pr } = JSON.parse(readFileSync(eventPath, 'utf8'));
      paths = getPullRequestPaths({ base: pr.base.sha, head: pr.head.sha, merge });
    } catch {
      // Invalid or unavailable event data selects full, never fast.
    }
  }
  const scope = selectBudgetCiScope({ eventName, paths });
  let handoff=null;
  if(paths?.includes(IMPACT_PATH)){try{handoff=JSON.parse(readFileSync(IMPACT_PATH,'utf8'));}catch{}}
  const impact=navigationImpact({eventName,paths,handoff});
  appendFileSync(output, `profile=${scope}\nnavigation_sections=${impact.selection}\n`);
  if (summary) appendFileSync(summary, `Budget CI profile: **${scope}**\nNavigation sections: **${impact.selection}** (${impact.reason})\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
