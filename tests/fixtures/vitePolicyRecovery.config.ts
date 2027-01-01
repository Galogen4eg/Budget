import {defineConfig,mergeConfig} from 'vite';
import base from './viteCrud.config';
// Isolated emulator-only fault injection at the policy snapshot delivery boundary.
// Real Firestore subscription and getDocFromServer are preserved; never a production plugin.
export default defineConfig(mergeConfig(base as any,{plugins:[{name:'qa-policy-callback-fault',enforce:'pre',transform(code:string,id:string){
 if(!id.endsWith('/utils/db.ts'))return;
 const original='return observeConfirmedPolicy((value,error)=>onSnapshot(ref,{includeMetadataChanges:true},value,error),()=>getDocFromServer(ref),snapshot=>{';
 if(!code.includes(original))throw new Error('Policy fault injection target changed');
 return code.replace(original,`return observeConfirmedPolicy((value,error)=>onSnapshot(ref,{includeMetadataChanges:true},snapshot=>{const qa=(window as any).__qaPolicyRecovery;if(qa){qa.watchCallbacks++;if(qa.holdWatch)return;}value(snapshot);},error),()=>{const qa=(window as any).__qaPolicyRecovery;if(qa){qa.fallbackCalls++;if(qa.holdFallback)return new Promise<any>(()=>{});}return getDocFromServer(ref);},snapshot=>{`);
}}]}));
