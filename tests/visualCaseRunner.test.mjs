import test from 'node:test';
import assert from 'node:assert/strict';
import {geometryCases, runVisualCases, assertVisualCasesComplete} from './visualCaseRunner.mjs';

test('geometry matrix covers both themes and every required width for both sections',()=>{
 const cases=['overview','budget'].flatMap(geometryCases);
 assert.equal(cases.length,36);
 assert.equal(new Set(cases.map(c=>c.id)).size,36);
 for(const section of ['overview','budget'])for(const theme of ['light','dark'])assert.deepEqual(cases.filter(c=>c.section===section&&c.theme===theme).map(c=>c.width),[320,360,375,390,430,768,1024,1440,1920]);
});
test('one failure captures evidence and does not skip later cases, but blocks acceptance',async()=>{
 const cases=geometryCases('overview').slice(0,3),seen=[];
 const results=await runVisualCases(cases,{
  execute:async(c,{recover})=>{seen.push([c.id,recover]);if(c===cases[0])throw Error('geometry mismatch');return [c.id+'.png'];},
  onFailure:async c=>[c.id+'-failure.png'],log:()=>{}
 });
 assert.deepEqual(seen,[[cases[0].id,false],[cases[1].id,true],[cases[2].id,false]]);
 assert.deepEqual(results.map(r=>r.status),['FAIL','PASS','PASS']);
 assert.equal(results[0].error,'geometry mismatch');
 assert.deepEqual(results[0].screenshots,[cases[0].id+'-failure.png']);
 assert.throws(()=>assertVisualCasesComplete(cases,results),/FAIL/);
});
test('missing success evidence or failed diagnostic capture cannot become PASS',async()=>{
 const cases=geometryCases('budget').slice(0,2);
 const results=await runVisualCases(cases,{execute:async()=>[],onFailure:async()=>{throw Error('capture failed');},log:()=>{}});
 assert.deepEqual(results.map(r=>r.status),['FAIL','FAIL']);
 assert.equal(results[0].captureError,'capture failed');
 assert.throws(()=>assertVisualCasesComplete(cases,results),/FAIL/);
});
test('incomplete, duplicate, stale and evidence-free results fail closed',async()=>{
 const cases=geometryCases('budget').slice(0,2);
 const results=await runVisualCases(cases,{execute:async c=>[c.id+'.png'],onFailure:async()=>[],log:()=>{}});
 assert.doesNotThrow(()=>assertVisualCasesComplete(cases,results));
 assert.throws(()=>assertVisualCasesComplete(cases,results.slice(0,1)),/coverage/);
 assert.throws(()=>assertVisualCasesComplete(cases,[results[0],results[0]]),/coverage/);
 assert.throws(()=>assertVisualCasesComplete(cases,[results[0],{...results[1],id:'stale'}]),/coverage/);
 assert.throws(()=>assertVisualCasesComplete(cases,[results[0],{...results[1],screenshots:[]}]),/FAIL/);
});
