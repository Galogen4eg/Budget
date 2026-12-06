// A reduced profile is development evidence, never a release authorization.
const cosmetic = new Set([
  'index.css', 'terra-tailwind.css', 'public/terra-splash.css', 'public/terra-ui.css',
]);
// Reviewed unit-only test entrypoints. Helpers, browser harnesses, security,
// financial and CI gate tests are deliberately excluded.
const unitTests = new Set([
  'tests/budgetPackageC.test.mjs', 'tests/duplicatesResponsiveReview.test.mjs',
  'tests/terraModalContract.test.mjs', 'tests/terraVisualAcceptance.test.mjs',
  'tests/overviewResponsiveUi.test.mjs', 'tests/budgetResponsiveUi.test.mjs',
  'tests/shoppingResponsiveUi.test.mjs', 'tests/plansCalendarUi.test.mjs',
  'tests/terraPlanningPresentation.test.mjs', 'tests/importReviewUi.test.mjs',
]);
const planPath='.qa/release-plan.json', impactPath='.qa/navigation-impact.json';
const sections=new Set(['overview','budget','plans','shopping','chat','services','settings']);
const validSelection=value=>typeof value==='string'&&(value==='all'||(value.split(',').every(s=>sections.has(s))&&new Set(value.split(',')).size===value.split(',').length));

export function selectBudgetCiScope({eventName,paths,draft=false,release,impact}) {
  if(eventName!=='pull_request'||draft!==true||!Array.isArray(paths)||!paths.length||release?.productRelease||release?.kind==='product')return 'full';
  if(paths.every(path=>cosmetic.has(path)))return 'fast';
  if(!release?.valid||!paths.includes(planPath))return 'full';
  const changed=paths.filter(path=>path!==planPath&&path!==impactPath);
  if(!changed.length)return 'full';
  if(release.kind==='infrastructure'&&!paths.includes(impactPath)&&changed.every(path=>unitTests.has(path)))return 'unit-development';
  if(release.kind==='development'&&['focused','related'].includes(release.depth)&&paths.includes(impactPath)&&impact?.verified===true&&validSelection(impact.selection))return 'ui-development';
  return 'full';
}

export function selectedUnitTests(paths,profile) {
  if(profile!=='unit-development')return [];
  const selected=paths.filter(p=>p!==planPath);
  if(!selected.length||selected.some(p=>!unitTests.has(p)))throw Error('Unsafe unit-development selection');
  return [...new Set(selected)].sort();
}

// The aggregate job must distinguish actual success from intentional skips.
export function expectedEmulatorResults(profile) {
  const full=profile==='full', ui=profile==='ui-development';
  if(!['full','fast','ui-development','unit-development'].includes(profile))throw Error('Unknown CI profile');
  return {
    persistence:full?'success':'skipped', transaction:full?'success':'skipped',
    modules:full?'success':'skipped', navigation:full||ui?'success':'skipped',
    geometry:profile==='unit-development'?'skipped':'success',
  };
}
