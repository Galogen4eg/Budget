import { createHash } from 'node:crypto';
import { readdir, readFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const destination='Galogen4eg/CI-Evidence';
const chunkSize=90_000, maxFile=2*1024*1024, maxTotal=8*1024*1024;
const pngSignature=Buffer.from('89504e470d0a1a0a','hex');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export const allowedName=(name,scope)=>scope==='probe'?name==='probe.png':scope==='overview'&&/^(?:(?:phone-390|desktop-1440)-(?:light|dark)-(?:overview-r2-(?:populated|analytics)\.png|overview-r2-geometry\.json|failure\.png)|overview-checks\.txt)$/.test(name);
export function pack(files,meta){
 if(meta.project!=='Budget'||!/^[a-f0-9]{40}$/.test(meta.revision)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(meta.workflow)||!/^[0-9]+$/.test(meta.build)||!['probe','overview'].includes(meta.scope))throw Error('Invalid CI identity');
 if(!files.length||files.length>16)throw Error('Missing or excessive evidence files');
 const manifest={schema:1,...meta,files:[]}, entries=[], seen=new Set();let total=0;
 for(const {name,bytes} of files){
  if(!allowedName(name,meta.scope)||seen.has(name)||!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>maxFile)throw Error('Disallowed evidence file');
  if(name.endsWith('.png')&&!bytes.subarray(0,8).equals(pngSignature))throw Error('Invalid PNG');
  if(name.endsWith('.json')){const parsed=JSON.parse(bytes.toString('utf8'));if(parsed.revision!==meta.revision)throw Error('Geometry revision mismatch');}
  if(name.endsWith('.txt')&&!/^(?:# (?:tests|suites|pass|fail|cancelled|skipped|todo) \d+\n?)+$/.test(bytes.toString('utf8')))throw Error('Unexpected log contents');
  seen.add(name);total+=bytes.length;if(total>maxTotal)throw Error('Evidence size limit exceeded');
  const chunks=[];
  for(let offset=0,i=0;offset<bytes.length;offset+=chunkSize,i++){
   const path='payload/'+name+'.'+String(i).padStart(3,'0')+'.b64';chunks.push(path);
   entries.push({path,content:bytes.subarray(offset,offset+chunkSize).toString('base64')});
  }
  manifest.files.push({name,size:bytes.length,sha256:sha256(bytes),chunks});
 }
 entries.push({path:'manifest.json',content:JSON.stringify(manifest,null,2)+'\n'});
 return {manifest,entries};
}
export async function publish(bundle,api){
 const info=await api('GET','');
 if(info.private!==true||info.full_name?.toLowerCase()!==destination.toLowerCase()||!info.default_branch)throw Error('Expected private evidence repository');
 const root=await api('GET','/git/ref/heads/'+encodeURIComponent(info.default_branch));
 const parent=root.object?.sha;if(!/^[a-f0-9]{40}$/.test(parent))throw Error('Missing initial evidence repository commit');
 const tree=[];
 for(const entry of bundle.entries){
  const blob=await api('POST','/git/blobs',{content:entry.content,encoding:'utf-8'});
  tree.push({path:entry.path,mode:'100644',type:'blob',sha:blob.sha});
 }
 const created=await api('POST','/git/trees',{tree});
 const {revision,workflow,build}=bundle.manifest;
 const commit=await api('POST','/git/commits',{message:'Budget evidence '+revision.slice(0,12)+' build '+build,tree:created.sha,parents:[parent]});
 const branch='evidence/budget/'+revision+'/'+workflow+'/'+build;
 const ref=await api('POST','/git/refs',{ref:'refs/heads/'+branch,sha:commit.sha});
 if(ref.ref!=='refs/heads/'+branch)throw Error('Evidence ref not confirmed');
 return branch;
}
async function main(){
 const scope=process.argv[2];
 if(process.env.CIRCLECI!=='true'||process.env.CIRCLE_PROJECT_REPONAME!=='Budget')throw Error('Only isolated Budget CircleCI jobs may publish');
 if(scope==='overview'&&process.env.BUDGET_SMOKE_SCOPE!=='overview')throw Error('Only synthetic overview evidence may publish');
 const token=process.env.CI_EVIDENCE_TOKEN;if(!token)throw Error('CI_EVIDENCE_TOKEN is not configured');
 const dir=scope==='probe'?'artifacts/evidence-probe':'artifacts/budget-browser';
 const files=[];
 for(const name of (await readdir(dir)).sort()){
  if(!allowedName(name,scope))continue;
  const path=join(dir,name),stat=await lstat(path);
  if(!stat.isFile()||stat.size>maxFile)throw Error('Invalid evidence file');
  files.push({name,bytes:await readFile(path)});
 }
 const bundle=pack(files,{project:'Budget',revision:process.env.CIRCLE_SHA1,workflow:process.env.CIRCLE_WORKFLOW_ID,build:process.env.CIRCLE_BUILD_NUM,scope});
 const api=async(method,path,body)=>{
  const response=await fetch('https://api.github.com/repos/'+destination+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('Evidence API '+method+' HTTP '+response.status);
  return response.json();
 };
 const branch=await publish(bundle,api);
 console.log('EVIDENCE_REF '+branch+' files='+bundle.manifest.files.length);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{console.error('Evidence bridge failed: '+error.message);process.exitCode=1;});
