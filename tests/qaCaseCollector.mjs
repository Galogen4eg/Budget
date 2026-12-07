import {mkdir,writeFile,appendFile} from 'node:fs/promises';
import {join} from 'node:path';

const message=error=>String(error?.message??error);
export function createQaCollector(name,{log=console.log}={}){
 const results=[];
 const add=result=>{results.push(result);log(`QA ${result.status} ${result.id}${result.error?' — '+result.error:''}`);};
 return {
  results,
  async run(id,execute,onFailure){
   const start=Date.now();
   try{await execute();add({id,status:'PASS',durationMs:Date.now()-start});return true;}
   catch(error){
    const result={id,status:'FAIL',error:message(error),stack:String(error?.stack??error),durationMs:Date.now()-start};
    if(onFailure)try{result.evidence=await onFailure(error)??[];}catch(captureError){result.captureError=message(captureError);}
    add(result);return false;
   }
  },
  block(id,reason){add({id,status:'BLOCKED',error:reason});},
  async write(dir){
   const failed=results.filter(r=>r.status==='FAIL').length,blocked=results.filter(r=>r.status==='BLOCKED').length;
   const report={name,total:results.length,passed:results.length-failed-blocked,failed,blocked,results};
   await mkdir(dir,{recursive:true});
   await writeFile(join(dir,'qa-results.json'),JSON.stringify(report,null,2)+'\n');
   const lines=[`## ${name}: ${report.passed} PASS / ${failed} FAIL / ${blocked} BLOCKED`,'',...results.filter(r=>r.status!=='PASS').map(r=>`- **${r.status}** ${r.id}: ${r.error.replace(/\s+/g,' ').slice(0,1200)}`),''];
   const summary=lines.join('\n');
   await writeFile(join(dir,'qa-summary.md'),summary+'\n');
   if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
   log(summary);return report;
  },
  assertPassed(){
   if(!results.length)throw Error('No cases executed: '+name);
   const failed=results.filter(r=>r.status!=='PASS');
   if(failed.length)throw Error(name+' — '+failed.map(r=>r.id).join(', '));
  }
 };
}
