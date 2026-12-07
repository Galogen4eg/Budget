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

// Keep shared UI contracts and the verified section regressions in every scoped run.
const commonUiTests=['terraModalContract','terraVisualAcceptance','dashboardUiRelease','unifiedTerraDesign','uxSystemRules'];
const sectionUiTests={
  overview:['overviewResponsiveUi'],
  budget:['budgetResponsiveUi','budgetHistoryIteration68','budgetPackageC','duplicatesResponsiveReview','terraPlanningPresentation'],
  plans:['plansCalendarUi'], shopping:['shoppingResponsiveUi'],
  chat:[],services:[],settings:[],
};
export function selectedUnitTests(paths,profile,selection='all') {
  if(profile==='ui-development'){
    if(!validSelection(selection)||!Array.isArray(paths))throw Error('Unsafe UI development selection');
    const chosen=selection==='all'?[...sections]:selection.split(',');
    const tests=[...new Set([...commonUiTests,...chosen.flatMap(s=>sectionUiTests[s])].map(name=>'tests/'+name+'.test.mjs'))].sort();
    if(paths.some(p=>p.startsWith('tests/')&&!tests.includes(p)))throw Error('Changed test missing from UI development selection');
    return tests;
  }
  if(profile!=='unit-development')return [];
  const selected=paths.filter(p=>p!==planPath);
  if(!selected.length||selected.some(p=>!unitTests.has(p)))throw Error('Unsafe unit-development selection');
  return [...new Set(selected)].sort();
}

// Only the workflow's verified UI-development profile may shorten inventory.
// Direct changes to Overview/Budget map to budget as a required regression,
// so keep financial prerequisites whenever that section is selected.
export function navigationDevelopmentOptions(profile,selection){
  const reduced=profile==='ui-development'&&validSelection(selection)&&selection!=='all';
  return {
    reduced,
    financialPrerequisites:!reduced||selection.split(',').includes('budget'),
    extraLightViewports:reduced?[[320,568],[360,800],[430,932],[1024,768]]:[[320,568],[360,800],[375,812],[768,1024],[1024,768],[1280,800],[1920,1080]],
    extraDarkViewports:reduced?[[320,568],[360,800],[390,844],[430,932],[1024,768]]:[[360,800],[375,812],[390,844],[768,1024],[1024,768],[1280,800],[1920,1080]],
  };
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
