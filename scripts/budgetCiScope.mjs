import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { navigationImpact, IMPACT_PATH } from './navigationImpact.mjs';
import { classifyRelease, versionOnlyPackage, RELEASE_PLAN_PATH } from './releasePolicy.mjs';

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
  let paths = null, basePackage=null, candidatePackage=null;
  if (eventName === 'pull_request') {
    try {
      const { pull_request: pr } = JSON.parse(readFileSync(eventPath, 'utf8'));
      paths = getPullRequestPaths({ base: pr.base.sha, head: pr.head.sha, merge });
      if(paths){basePackage=JSON.parse(git(['show',pr.base.sha+':package.json']));candidatePackage=JSON.parse(readFileSync('package.json','utf8'));}
    } catch {
      // Invalid or unavailable event data selects full, never fast.
    }
  }
  const scope = selectBudgetCiScope({ eventName, paths });
  let handoff=null;
  if(paths?.includes(IMPACT_PATH)){try{handoff=JSON.parse(readFileSync(IMPACT_PATH,'utf8'));}catch{}}
  let plan=null;
  if(paths?.includes(RELEASE_PLAN_PATH)){try{plan=JSON.parse(readFileSync(RELEASE_PLAN_PATH,'utf8'));}catch{}}
  const versionOnly=versionOnlyPackage(basePackage,candidatePackage);
  const releasePaths=paths?.filter(p=>p!==RELEASE_PLAN_PATH&&p!==IMPACT_PATH&&!(p==='package.json'&&versionOnly));
  const release=classifyRelease({eventName,paths:releasePaths,plan,baseVersion:basePackage?.version,candidateVersion:candidatePackage?.version});
  if(eventName==='pull_request'&&basePackage&&candidatePackage&&basePackage.version!==candidatePackage.version&&(!release.valid||!release.productRelease))throw Error('Version bump requires a verified BL/ARCH product release plan: '+release.reason);
  const impact=navigationImpact({eventName,paths,handoff,release,versionOnly});
  appendFileSync(output, `profile=${scope}\nnavigation_sections=${impact.selection}\nrelease_size=${release.size}\nrelease_kind=${release.kind}\nproduct_release=${release.productRelease}\nqa_depth=${impact.selection==='all'?'full':release.depth}\nrelease_version=${release.version??'unclassified'}\n`);
  if (summary) appendFileSync(summary, `Budget CI profile: **${scope}**\nProduct version: **${release.version??'unclassified'}**; change kind: **${release.kind}**; size assessment: **${release.size}**; product release: **${release.productRelease?'yes':'no'}**; navigation QA depth: **${impact.selection==='all'?'full':release.depth}**\nNavigation sections: **${impact.selection}** (${impact.reason})\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
