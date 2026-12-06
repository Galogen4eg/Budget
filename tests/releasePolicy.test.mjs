import test from 'node:test';
import assert from 'node:assert/strict';
import {nextVersion,classifyRelease,versionOnlyPackage} from '../scripts/releasePolicy.mjs';
const role=(size,risk)=>({size,risk,rationale:'reviewed dependency and behavior'});
const plan=(bl,arch,nextVersion)=>({schema:1,kind:'product',baseVersion:'0.0.1',nextVersion,changedPaths:['components/FamilyChat.tsx'],bl,arch});
const decide=p=>classifyRelease({plan:p,eventName:'pull_request',paths:['components/FamilyChat.tsx'],baseVersion:'0.0.1',candidateVersion:p?.nextVersion});
test('release size and risk are independent; take greater assessment',()=>{
 assert.deepEqual(['patch','minor','major'].map(s=>nextVersion('1.2.3',s)),['1.2.4','1.3.0','2.0.0']);
 assert.equal(decide(plan(role('patch','local'),role('patch','local'),'0.0.2')).depth,'focused');
 assert.equal(decide(plan(role('patch','local'),role('patch','systemic'),'0.0.2')).depth,'full');
 assert.equal(decide(plan(role('minor','local'),role('patch','related'),'0.1.0')).depth,'related');
 assert.equal(decide(plan(role('patch','local'),role('major','local'),'1.0.0')).depth,'full');
});
test('invalid plans and stale versions cannot narrow QA',()=>{
 const p=plan(role('patch','local'),role('patch','local'),'0.0.2');
 assert.equal(decide({...p,nextVersion:'0.1.0'}).valid,false);
 assert.equal(decide({...p,changedPaths:['wrong']}).depth,'full');
 assert.equal(decide({...p,arch:{size:'patch',risk:'unknown'}}).depth,'full');
 assert.equal(decide(null).depth,'full');
 assert.equal(classifyRelease({plan:p,eventName:'workflow_dispatch',paths:p.changedPaths,baseVersion:'0.0.1',candidateVersion:'0.0.2'}).depth,'full');
 assert.equal(classifyRelease({plan:p,eventName:'pull_request',paths:p.changedPaths,baseVersion:'0.0.0',candidateVersion:'0.0.2'}).valid,false);
});
test('only version metadata can be excluded from changed-path routing',()=>{
 assert.equal(versionOnlyPackage({version:'0.0.1',dependencies:{a:'1'}},{version:'0.0.2',dependencies:{a:'1'}}),true);
 assert.equal(versionOnlyPackage({version:'0.0.1',dependencies:{a:'1'}},{version:'0.0.2',dependencies:{a:'2'}}),false);
 assert.equal(versionOnlyPackage({version:'0.0.1'},{version:'0.0.1'}),false);
});

test('CI-only revision keeps the product version despite full QA',()=>{
 const paths=['.github/workflows/budget-ci-scope.yml','scripts/releasePolicy.mjs','tests/releasePolicy.test.mjs','docs/ci-release-gates.md'];
 const p={schema:1,kind:'infrastructure',baseVersion:'0.0.1',nextVersion:'0.0.1',changedPaths:paths,bl:role('none','local'),arch:role('none','systemic')};
 const classify=(plan=p,candidateVersion='0.0.1',changed=paths)=>classifyRelease({plan,baseVersion:'0.0.1',candidateVersion,paths:changed,eventName:'pull_request'});
 const result=classify();
 assert.equal(result.valid,true);
 assert.equal(result.productRelease,false);
 assert.equal(result.kind,'infrastructure');
 assert.equal(result.size,'none');
 assert.equal(result.version,'0.0.1');
 assert.equal(result.depth,'full');
 assert.equal(classify({...p,nextVersion:'0.1.0'},'0.1.0').valid,false);
 assert.equal(classify({...p,kind:'product',bl:role('minor','local'),arch:role('minor','systemic'),nextVersion:'0.1.0'},'0.1.0').valid,false);
 assert.equal(classify({...p,changedPaths:['components/FamilyChat.tsx']},'0.0.1',['components/FamilyChat.tsx']).valid,false);
});
test('development revisions use risk-based QA without advancing product versions',()=>{
 const p={...plan(role('patch','local'),role('patch','local'),'0.0.1'),kind:'development'};
 const result=decide(p);
 assert.equal(result.valid,true);
 assert.equal(result.version,'0.0.1');
 assert.equal(result.productRelease,false);
 assert.equal(result.depth,'focused');
 assert.equal(decide({...p,nextVersion:'0.0.2'}).valid,false);
 const release=decide({...p,kind:'product',nextVersion:'0.0.2'});
 assert.equal(release.valid,true);
 assert.equal(release.productRelease,true);
 assert.equal(release.version,'0.0.2');
});
