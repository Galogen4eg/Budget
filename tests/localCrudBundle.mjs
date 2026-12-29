import {existsSync,readFileSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
/** CI default builds normally. Local resource-constrained QA may reuse one
 * immutable fixture bundle from the exact current checkout; never production. */
export function localCrudBundle(){
 const provided=process.env.BUDGET_CRUD_PREBUILT_DIR;
 if(provided){
  const dir=resolve(provided),rel=relative(process.cwd(),dir);
  if(!/^dist-[a-zA-Z0-9._-]+$/.test(rel)||!existsSync(resolve(dir,'index.html')))throw Error('Invalid isolated prebuilt fixture bundle');
  const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  const proof=JSON.parse(readFileSync(resolve(dir,'qa-build-proof.json'),'utf8'));
  if(proof.sha!==sha||proof.config!=='tests/fixtures/viteCrud.config.ts')throw Error('Prebuilt fixture does not match exact current source');
  return dir;
 }
 const dir='dist-crud-test';
 const result=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/fixtures/viteCrud.config.ts','--outDir',dir],{stdio:'inherit',timeout:240000});
 if(result.error||result.status!==0)throw Error('Isolated CRUD production bundle build failed: '+(result.error?.message??result.signal??result.status));
 return dir;
}
