import assert from 'node:assert/strict';

const viewports=[[320,568],[360,800],[375,812],[390,844],[430,932],[768,1024],[1024,768],[1440,900],[1920,1080]];
export function geometryCases(section){
 assert.ok(['overview','budget'].includes(section),'unknown geometry section');
 return ['light','dark'].flatMap(theme=>viewports.map(([width,height])=>({id:`${section}-${theme}-${width}`,section,theme,width,height})));
}
const hasEvidence=files=>Array.isArray(files)&&files.length>0&&files.every(f=>typeof f==='string'&&f.endsWith('.png'));
export async function runVisualCases(cases,{execute,onFailure,log=console.log}){
 const results=[];
 for(const c of cases){
  const result={...c,status:'FAIL',screenshots:[]};
  try{
   const files=await execute(c,{recover:results.length>0&&results.at(-1).status!=='PASS'});
   assert.ok(hasEvidence(files),'missing screenshot evidence');
   result.screenshots=files;result.status='PASS';
  }catch(error){
   result.error=String(error?.message??error);
   try{result.screenshots=await onFailure(c)??[];}catch(captureError){result.captureError=String(captureError?.message??captureError);}
  }
  results.push(result);log(`VISUAL CASE ${result.status} ${c.id}${result.error?' '+result.error:''}`);
 }
 return results;
}
export function assertVisualCasesComplete(cases,results){
 const expected=cases.map(c=>c.id),actual=results.map(r=>r.id);
 assert.ok(expected.length>0&&new Set(expected).size===expected.length&&actual.length===expected.length&&new Set(actual).size===actual.length&&expected.every(id=>actual.includes(id)),'incomplete or mismatched visual case coverage');
 const failed=results.filter(r=>r.status!=='PASS'||!hasEvidence(r.screenshots));
 assert.equal(failed.length,0,'FAIL visual cases: '+failed.map(r=>r.id).join(', '));
}
