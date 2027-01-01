// Used exclusively by the isolated CRUD test Vite configuration.
import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,connectAuthEmulator} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache,connectFirestoreEmulator,disableNetwork,enableNetwork,doc,setDoc,getDocFromServer} from 'firebase/firestore';
import {toast} from 'sonner';
import {passiveSuccessIds} from '../../utils/terraToastScope';
if(typeof location==='undefined'||location.hostname!=='127.0.0.1')throw new Error('CRUD test Firebase must run on loopback');
const app=initializeApp({apiKey:'demo-key',projectId:'demo-budget',authDomain:'demo-budget.firebaseapp.com',appId:'demo-crud-browser'});
export const auth=getAuth(app);
connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
export const db=initializeFirestore(app,{localCache:memoryLocalCache(),ignoreUndefinedProperties:true});
connectFirestoreEmulator(db,'127.0.0.1',8080);
export const googleProvider=new GoogleAuthProvider();
export const messaging=null;

// Only the isolated fixture is aliased into the emulator bundle; never production.
Object.assign(window, {__budgetCrudTest: {
 network: (online:boolean)=>online?enableNetwork(db):disableNetwork(db),
 feedback: (kind:'success'|'error'|'warning'|'action', id:string)=>{
  const options={id,duration:60000};
  if(kind==='action')toast.success(id,{...options,action:{label:'Проверить',onClick:()=>{}}});
  else toast[kind](id,options);
 },
 feedbackState: (ids:string[])=>{
  const active=toast.getToasts().filter(t=>ids.includes(String(t.id)));
  return {active:active.map(t=>t.id),passive:passiveSuccessIds(active)};
 },
 clearFeedback: (id:string)=>toast.dismiss(id),
 // These calls use the signed-in client and the actual production write helpers,
 // not an Admin SDK or a mocked success response.
 categoryBundle:async(familyId:string,rows:import('../../types').Category[])=>{
  try{const {addItemsBatch}=await import('../../utils/db');await addItemsBatch(familyId,'categories',rows);return {ok:true};}
  catch(error){return {ok:false,code:(error as {code?:string}).code??'unknown',message:String(error)};}
 },
 categoryLimit:async(args:Parameters<typeof import('../../utils/db').saveCategoryLimit>)=>{
  try{const {saveCategoryLimit}=await import('../../utils/db');await saveCategoryLimit(...args);return {ok:true};}
  catch(error){return {ok:false,code:(error as {code?:string}).code??'unknown',message:String(error)};}
 },
 categoryDelete:async(args:Parameters<typeof import('../../utils/db').deleteCategoryWithoutLimits>)=>{
  try{const {deleteCategoryWithoutLimits}=await import('../../utils/db');await deleteCategoryWithoutLimits(...args);return {ok:true};}
  catch(error){return {ok:false,code:(error as {code?:string}).code??'unknown',message:String(error)};}
 },
 manualReserve:async(args:Parameters<typeof import('../../utils/db').saveManualReserve>)=>{
  try{const {saveManualReserve}=await import('../../utils/db');await saveManualReserve(...args);return {ok:true};}
  catch(error){return {ok:false,code:(error as {code?:string}).code??'unknown',message:String(error)};}
 },
 categoryLimitRead:async(familyId:string,uid:string)=>{
  try{const snapshot=await getDocFromServer(doc(db,'families',familyId,'members',uid,'config','settings'));return {ok:true,exists:snapshot.exists(),limits:snapshot.data()?.personalCategoryBudgets??null};}
  catch(error){return {ok:false,code:(error as {code?:string}).code??'unknown'};}
 },
 deniedWrite: async (familyId:string)=>{
  try { await setDoc(doc(db,'families',familyId,'transactions','qa-denied'),{amount:1,type:'expense'}); return 'unexpected-success'; }
  catch(error){return (error as {code?:string}).code??'unknown';}
 }
}});
