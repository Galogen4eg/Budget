// Conservative impact routing: BL declares the change, QA independently checks
// the diff and may widen the selection. Shared/unknown paths fail closed.
import {RELEASE_PLAN_PATH} from './releasePolicy.mjs';
export const NAVIGATION_SECTIONS=Object.freeze(['overview','budget','plans','shopping','chat','services','settings']);
export const IMPACT_PATH='.qa/navigation-impact.json';
const coverage=Object.freeze({
 'components/FamilyChat.tsx':['chat'],
 'components/FamilyPlans.tsx':['overview','plans'],
 'components/FamilyPlansMobile.tsx':['overview','plans'],
 'components/FamilyPlansDesktop.tsx':['overview','plans'],
 'components/ShoppingList.tsx':['overview','shopping'],
 'components/ShoppingListMobile.tsx':['overview','shopping'],
 'components/ShoppingListDesktop.tsx':['overview','shopping'],
 'components/TerraOverview.tsx':['overview','budget'],
 'components/overview/OverviewHeaderBar.tsx':['overview','budget'],
 'components/TerraBudget.tsx':['overview','budget'],
 'components/DayDetailModal.tsx':['overview','budget'],
 'components/TerraTransactionRow.tsx':['overview','budget'],
 'components/ServicesHub.tsx':['services'],
 'tests/overviewResponsiveUi.test.mjs':['overview','budget'],
 'tests/terraV2OverviewPilot.test.mjs':['overview','budget'],
 'tests/budgetResponsiveUi.test.mjs':['overview','budget'],
 'tests/shoppingResponsiveUi.test.mjs':['overview','shopping'],
 'tests/plansCalendarUi.test.mjs':['overview','plans'],
});
const strings=value=>Array.isArray(value)&&value.every(v=>typeof v==='string'&&v.trim().length>0);
const sorted=values=>[...new Set(values)].sort();
const validSections=values=>strings(values)&&values.every(v=>NAVIGATION_SECTIONS.includes(v));
export function parseNavigationSections(value='all'){
 if(value==='all')return [...NAVIGATION_SECTIONS];
 const sections=value.split(',');
 if(!validSections(sections)||!sections.length||new Set(sections).size!==sections.length)throw Error('Invalid navigation section selection: '+value);
 return NAVIGATION_SECTIONS.filter(s=>sections.includes(s));
}
export function navigationImpact({eventName,paths,handoff,release,versionOnly=false,presentation=null}){
 const all=reason=>({selection:'all',reason,verified:false});
 if(eventName!=='pull_request'||!strings(paths)||!paths.includes(IMPACT_PATH))return all('no verified PR impact handoff');
 if(!release?.valid||!['focused','related'].includes(release.depth)||!paths.includes(RELEASE_PLAN_PATH))return all('release classification requires full navigation');
 const changed=paths.filter(p=>p!==IMPACT_PATH&&p!==RELEASE_PLAN_PATH&&!(p==='package.json'&&versionOnly));
 const local=presentation?.verified===true&&validSections(presentation.sections)&&presentation.sections.length>0;
 if(!changed.length||(!local&&changed.some(p=>!Object.hasOwn(coverage,p))))return all('shared or unmapped path');
 if(!handoff||handoff.version!==1||handoff.risk!=='local-ui'||!strings(handoff.changedPaths)||JSON.stringify(sorted(changed))!==JSON.stringify(sorted(handoff.changedPaths)))return all('stale or invalid BL handoff');
 if(!validSections(handoff.directSections)||!handoff.directSections.length||!validSections(handoff.regressionSections)||!strings(handoff.acceptance)||!handoff.acceptance.length||typeof handoff.rationale!=='string'||!handoff.rationale.trim())return all('incomplete BL handoff');
 const required=new Set(local?presentation.sections:changed.flatMap(p=>coverage[p]));
 const declared=new Set([...handoff.directSections,...handoff.regressionSections]);
 // QA can add scenarios but cannot narrow the dependency map.
 if([...required].some(s=>!declared.has(s)))return all('BL handoff omits a mapped regression');
 const selected=NAVIGATION_SECTIONS.filter(s=>declared.has(s));
 return {selection:selected.length===NAVIGATION_SECTIONS.length?'all':selected.join(','),reason:'verified exact changed paths and BL impact coverage',verified:true};
}
export function navigationAuditSection(id){
 const name=id.replace(/^BUTTON-/,'').replace(/^MATRIX-/,'');
 if(name==='NAV-01-sidebar-toggle')return 'global';
 if(name.startsWith('NAV-')&&NAVIGATION_SECTIONS.includes(name.slice(4)))return name.slice(4);
 const prefixes={OVR:'overview',BUD:'budget',PLN:'plans',SHP:'shopping',CHAT:'chat',CHT:'chat',SVC:'services',SRV:'services',SET:'settings',GLOBAL:'overview'};
 const section=prefixes[name.split('-')[0]];
 if(!section)throw Error('Unmapped navigation scenario: '+id);
 return section;
}
export function expectedModalPointerSamples(sections){return 2*((sections.includes('overview')?8:0)+(sections.includes('settings')?1:0));}
