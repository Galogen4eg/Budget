// Scope is a risk decision, independent of SemVer and draft/ready status.
const unitTests = new Set([
 'tests/budgetPackageC.test.mjs','tests/duplicatesResponsiveReview.test.mjs',
 'tests/terraModalContract.test.mjs','tests/terraVisualAcceptance.test.mjs',
 'tests/overviewResponsiveUi.test.mjs','tests/budgetResponsiveUi.test.mjs',
 'tests/shoppingResponsiveUi.test.mjs','tests/plansCalendarUi.test.mjs',
 'tests/terraPlanningPresentation.test.mjs','tests/importReviewUi.test.mjs',
]);
const planPath='.qa/release-plan.json',impactPath='.qa/navigation-impact.json';
const sections=new Set(['overview','budget','plans','shopping','chat','services','settings']);
const isScoped=p=>p==='ui-local'||p==='ui-related';
const validSelection=s=>typeof s==='string'&&s!=='all'&&s.split(',').every(x=>sections.has(x))&&new Set(s.split(',')).size===s.split(',').length;
export function selectBudgetCiScope({eventName,paths,draft=false,release,impact,presentation}){
 if(eventName!=='pull_request'||!Array.isArray(paths)||!paths.length||!release?.valid||!paths.includes(planPath))return 'full';
 const changed=paths.filter(p=>p!==planPath&&p!==impactPath);
 if(!changed.length)return 'full';
 if(draft&&release.kind==='infrastructure'&&!paths.includes(impactPath)&&changed.every(p=>unitTests.has(p)))return 'unit-development';
 if(!['development','product'].includes(release.kind)||!['focused','related'].includes(release.depth)||!paths.includes(impactPath)||impact?.verified!==true||!validSelection(impact.selection))return 'full';
 // The independently verified source proof is the only permission to skip functional suites.
 if(presentation?.verified===true&&Array.isArray(presentation.sections)&&presentation.sections.length&&presentation.sections.every(s=>impact.selection.split(',').includes(s)))return 'ui-local';
 return 'ui-related';
}
export function selectedUnitTests(paths,profile){
 if(profile!=='unit-development')return [];
 const selected=paths.filter(p=>p!==planPath);
 if(!selected.length||selected.some(p=>!unitTests.has(p)))throw Error('Unsafe unit-development selection');
 return [...new Set(selected)].sort();
}
export function geometrySections(profile,selection='all'){
 if(profile==='full')return ['overview','budget'];
 if(profile==='unit-development')return [];
 if(!isScoped(profile)||!validSelection(selection))throw Error('Unsafe geometry selection');
 return ['overview','budget'].filter(s=>selection.split(',').includes(s));
}
// All applicable UI states still run on both themes. Only extra unrelated inventory is removed.
export function navigationDevelopmentOptions(profile,selection){
 const reduced=isScoped(profile)&&validSelection(selection);
 return {
  reduced,
  financialPrerequisites:!reduced||(profile==='ui-related'&&selection.split(',').some(s=>s==='overview'||s==='budget')),
  extraLightViewports:reduced?[[320,568],[360,800],[430,932],[768,1024],[1024,768],[1920,1080]]:[[320,568],[360,800],[375,812],[768,1024],[1024,768],[1280,800],[1920,1080]],
  extraDarkViewports:reduced?[[320,568],[360,800],[390,844],[430,932],[768,1024],[1024,768],[1920,1080]]:[[360,800],[375,812],[390,844],[768,1024],[1024,768],[1280,800],[1920,1080]],
 };
}
export function expectedEmulatorResults(profile,selection='all'){
 if(!['full','ui-local','ui-related','unit-development'].includes(profile))throw Error('Unknown CI profile');
 const functional=profile==='full'||profile==='ui-related';
 const status=b=>b?'success':'skipped';
 return {persistence:status(functional),transaction:status(functional),modules:status(functional),navigation:status(profile!=='unit-development'),geometry:status(geometrySections(profile,selection).length>0)};
}
export function expectedRulesResult(profile){
 if(!['full','ui-local','ui-related','unit-development'].includes(profile))throw Error('Unknown CI profile');
 return profile==='full'||profile==='ui-related'?'success':'skipped';
}
