// Release size (SemVer) and regression risk are distinct decisions.
export const RELEASE_PLAN_PATH='.qa/release-plan.json';
const sizes=['none','patch','minor','major'],risks=['local','related','systemic'];
const kinds=['infrastructure','development','product'];
// Only reviewed non-runtime paths may be classified as infrastructure.
const ciScripts=new Set(['scripts/budgetCiScope.mjs','scripts/navigationImpact.mjs','scripts/releasePolicy.mjs','scripts/ciDevelopmentScope.mjs','scripts/qaPresentationImpact.mjs']);
const infrastructurePath=p=>p==='AGENTS.md'||p.startsWith('.github/workflows/')||p.startsWith('tests/')||p.startsWith('docs/')||ciScripts.has(p);
const validVersion=v=>typeof v==='string'&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)&&v.split('.').every(n=>Number.isSafeInteger(Number(n))&&Number(n)<Number.MAX_SAFE_INTEGER);
const validRole=r=>r&&sizes.includes(r.size)&&risks.includes(r.risk)&&typeof r.rationale==='string'&&r.rationale.trim().length>0;
const sorted=a=>JSON.stringify([...new Set(a)].sort());
export function nextVersion(base,size){
 if(!validVersion(base)||!sizes.includes(size))throw Error('Invalid release version or size');
 const [a,b,c]=base.split('.').map(Number);
 return (size==='none'?[a,b,c]:size==='major'?[a+1,0,0]:size==='minor'?[a,b+1,0]:[a,b,c+1]).join('.');
}
export function classifyRelease({plan,baseVersion,candidateVersion,paths,eventName}){
 const fallback=reason=>({valid:false,kind:'unknown',size:'unknown',depth:'full',version:validVersion(candidateVersion)?candidateVersion:null,productRelease:false,reason});
 if(eventName!=='pull_request'||!Array.isArray(paths)||!plan||plan.schema!==1||!kinds.includes(plan.kind)||!validVersion(baseVersion)||!validVersion(candidateVersion)||!validRole(plan.bl)||!validRole(plan.arch))return fallback('unverified release classification');
 if(!Array.isArray(plan.changedPaths)||!plan.changedPaths.length||plan.changedPaths.some(p=>typeof p!=='string'||!p)||sorted(paths)!==sorted(plan.changedPaths))return fallback('release plan does not match actual diff');
 const size=sizes[Math.max(sizes.indexOf(plan.bl.size),sizes.indexOf(plan.arch.size))];
 const risk=risks[Math.max(risks.indexOf(plan.bl.risk),risks.indexOf(plan.arch.risk))];
 const infrastructureOnly=paths.every(infrastructurePath);
 if(plan.kind==='infrastructure'&&(!infrastructureOnly||size!=='none'))return fallback('infrastructure cannot contain product changes or a release bump');
 if(plan.kind!=='infrastructure'&&(infrastructureOnly||size==='none'))return fallback('product classification requires a substantive product change');
 const productRelease=plan.kind==='product';
 const version=productRelease?nextVersion(baseVersion,size):baseVersion;
 if(plan.baseVersion!==baseVersion||plan.nextVersion!==version||candidateVersion!==version)return fallback('release version mismatch');
 const depth=plan.kind==='infrastructure'||size==='major'||risk==='systemic'?'full':size==='minor'||risk==='related'?'related':'focused';
 return {valid:true,kind:plan.kind,size:plan.kind==='infrastructure'?'none':size,depth,version,productRelease,reason:'BL + ARCH maximum size and risk; product release only when explicitly designated'};
}
export function versionOnlyPackage(base,candidate){
 if(!base||!candidate||!validVersion(base.version)||!validVersion(candidate.version)||base.version===candidate.version)return false;
 const a={...base},b={...candidate};delete a.version;delete b.version;
 return JSON.stringify(a)===JSON.stringify(b);
}
