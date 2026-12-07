import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { navigationImpact, IMPACT_PATH } from './navigationImpact.mjs';
import { classifyRelease, versionOnlyPackage, RELEASE_PLAN_PATH } from './releasePolicy.mjs';

import { selectBudgetCiScope, selectedUnitTests, geometrySections } from './ciDevelopmentScope.mjs';
import { verifyPresentationChanges, verifyOverviewSectionChanges } from './qaPresentationImpact.mjs';
export { selectBudgetCiScope } from './ciDevelopmentScope.mjs';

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

// Read the actual merge diff independently. Never accept a caller-supplied subset.
export function getPresentationChanges({base,head,merge,cwd}){
 const paths=getPullRequestPaths({base,head,merge,cwd});
 if(!paths)return {verified:false,sections:[],reason:'unverified merge parents'};
 try{
  const before=JSON.parse(git(['show',base+':package.json'],cwd));
  const after=JSON.parse(git(['show',merge+':package.json'],cwd));
  const onlyVersion=versionOnlyPackage(before,after);
  const substantive=paths.filter(p=>p!==RELEASE_PLAN_PATH&&p!==IMPACT_PATH&&!(p==='package.json'&&onlyVersion));
  const args={paths:substantive,readPair:path=>[git(['show',base+':'+path],cwd),git(['show',merge+':'+path],cwd)]};
  const local=verifyPresentationChanges(args);
  return local.verified?local:verifyOverviewSectionChanges(args);
 }catch{return {verified:false,sections:[],reason:'unavailable exact source or package metadata'};}
}

function run() {
  const { GITHUB_EVENT_NAME: eventName, GITHUB_EVENT_PATH: eventPath,
    GITHUB_SHA: merge, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary } = process.env;
  let paths = null, basePackage=null, candidatePackage=null, draft=false, prBase=null, prHead=null;
  if (eventName === 'pull_request') {
    try {
      const { pull_request: pr } = JSON.parse(readFileSync(eventPath, 'utf8'));
      draft=pr.draft===true;prBase=pr.base.sha;prHead=pr.head.sha;
      paths = getPullRequestPaths({ base: pr.base.sha, head: pr.head.sha, merge });
      if(paths){basePackage=JSON.parse(git(['show',pr.base.sha+':package.json']));candidatePackage=JSON.parse(readFileSync('package.json','utf8'));}
    } catch {
      // Invalid or unavailable event data selects full, never fast.
    }
  }
  let handoff=null;
  if(paths?.includes(IMPACT_PATH)){try{handoff=JSON.parse(readFileSync(IMPACT_PATH,'utf8'));}catch{}}
  let plan=null;
  if(paths?.includes(RELEASE_PLAN_PATH)){try{plan=JSON.parse(readFileSync(RELEASE_PLAN_PATH,'utf8'));}catch{}}
  const versionOnly=versionOnlyPackage(basePackage,candidatePackage);
  const releasePaths=paths?.filter(p=>p!==RELEASE_PLAN_PATH&&p!==IMPACT_PATH&&!(p==='package.json'&&versionOnly));
  const release=classifyRelease({eventName,paths:releasePaths,plan,baseVersion:basePackage?.version,candidateVersion:candidatePackage?.version});
  if(eventName==='pull_request'&&basePackage&&candidatePackage&&basePackage.version!==candidatePackage.version&&(!release.valid||!release.productRelease))throw Error('Version bump requires a verified BL/ARCH product release plan: '+release.reason);
  const presentation=getPresentationChanges({base:prBase,head:prHead,merge});
  const impact=navigationImpact({eventName,paths,handoff,release,versionOnly,presentation});
  const scope=selectBudgetCiScope({eventName,paths,draft,release,impact,presentation});
  const selection=scope==='ui-local'||scope==='ui-related'?impact.selection:'all';
  const geometry=geometrySections(scope,selection).join(',');
  const depth=scope==='full'?'full':scope==='unit-development'?'unit':scope==='ui-local'?'focused':'related';
  const unitTests=selectedUnitTests(paths,scope,selection);
  const fields={profile:scope,unit_tests:unitTests.join(' '),navigation_sections:selection,geometry_sections:geometry,release_size:release.size,release_kind:release.kind,product_release:release.productRelease,qa_depth:depth,release_version:release.version??'unclassified'};
  appendFileSync(output,Object.entries(fields).map(([k,v])=>k+'='+v+'\n').join(''));
  if(summary)appendFileSync(summary,'Budget QA profile: **'+scope+'**\nProduct version: **'+fields.release_version+'**; kind: '+release.kind+'; depth: '+depth+'\nNavigation sections: '+selection+'; geometry: '+(geometry||'not applicable')+'\nPresentation proof: '+presentation.reason+'\nImpact: '+impact.reason+'\nOnly actual applicable jobs are release evidence; skipped suites are not PASS.\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
