import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, publish, allowedName } from './evidence-bridge.mjs';
const meta={project:'Budget',revision:'a'.repeat(40),workflow:'11111111-2222-3333-4444-555555555555',build:'1',scope:'probe'};
const png=Buffer.from('89504e470d0a1a0a','hex');
test('safe allowlist and round trip',()=>{
 assert.equal(allowedName('probe.png','probe'),true);
 assert.equal(allowedName('phone-390-light-overview-r2-populated.png','overview'),true);
 for(const name of ['.env','../probe.png','phone-390-light-login.png','transactions.json','probe.png/../../secret']) assert.equal(allowedName(name,'overview'),false);
 const payload=Buffer.concat([png,Buffer.alloc(100000,42)]);
 const bundle=pack([{name:'probe.png',bytes:payload}],meta);
 assert.equal(bundle.manifest.files[0].size,payload.length);
 assert.equal(bundle.manifest.files[0].chunks.length,2);
 const combined=Buffer.concat(bundle.manifest.files[0].chunks.map(p=>Buffer.from(bundle.entries.find(e=>e.path===p).content,'base64')));
 assert.deepEqual(combined,payload);
 assert.throws(()=>pack([{name:'.env',bytes:Buffer.from('SECRET')}],meta));
 assert.throws(()=>pack([{name:'probe.png',bytes:Buffer.from('not PNG')}],meta));
 assert.throws(()=>pack([],meta));
 assert.throws(()=>pack([{name:'probe.png',bytes:png}],{...meta,revision:'../../bad'}));
});
test('refuse public or unexpected destination before mutation',async()=>{
 const bundle=pack([{name:'probe.png',bytes:png}],meta);
 for(const info of [{private:false,full_name:'Galogen4eg/CI-Evidence'},{private:true,full_name:'Galogen4eg/Budget'}]){
  const calls=[];
  await assert.rejects(publish(bundle,async(method,path)=>{calls.push([method,path]);return info;}),/private evidence repository/);
  assert.equal(calls.length,1);assert.equal(calls[0][0],'GET');
 }
});
test('writes a new immutable evidence ref, never source main or force updates',async()=>{
 const bundle=pack([{name:'probe.png',bytes:png}],meta); const calls=[];
 const api=async(method,path,body)=>{calls.push({method,path,body});if(method==='GET'&&path==='')return {private:true,full_name:'Galogen4eg/CI-Evidence',default_branch:'main'}; if(method==='GET')return {object:{sha:'b'.repeat(40)}}; if(path==='/git/blobs')return {sha:'c'.repeat(40)}; if(path==='/git/trees')return {sha:'d'.repeat(40)}; if(path==='/git/commits')return {sha:'e'.repeat(40)}; if(path==='/git/refs')return {ref:body.ref}; throw Error('unexpected request');};
 const r=await publish(bundle,api);
 assert.equal(r,'evidence/budget/'+meta.revision+'/'+meta.workflow+'/1');
 assert.equal(calls.at(-1).body.ref,'refs/heads/'+r);
 assert.equal(calls.filter(c=>c.method==='POST'&&c.path==='/git/refs').length,1);
 assert.equal(calls.some(c=>c.method==='PATCH'||c.method==='DELETE'),false);
 assert.equal(calls.find(c=>c.path==='/git/commits').body.parents[0],'b'.repeat(40));
});
