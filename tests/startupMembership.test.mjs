import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../utils/db.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function membershipFixture(getDoc, { timers = { setTimeout, clearTimeout }, writes = false } = {}) {
  const calls = [];
  const telemetryErrors = [];
  let rejectTelemetry;
  const telemetry = new Promise((_, reject) => { rejectTelemetry = reject; });
  const firestore = {
    collection: (_, name) => name,
    doc: (_, ...path) => path.join('/'),
    addDoc: path => { calls.push(['addDoc', path]); return telemetry; },
    getDoc: () => { throw new Error('membership must use server read, not cache'); },
    getDocFromServer: path => { calls.push(['getDocFromServer', path]); return getDoc(path); },
    writeBatch: () => {
      if (!writes) throw new Error('an existing membership must not be written');
      return { set(path) { calls.push(['set', path]); }, async commit() { calls.push(['commit']); } };
    },
  };
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: name => name === 'firebase/firestore' ? firestore : name === '../firebase' ? { db: {} } : {},
    ...timers,
    navigator: { userAgent: 'test' },
    console: { log() {}, error(...args) { telemetryErrors.push(args); } },
  });
  return { read: exports.getOrInitUserFamily, calls, rejectTelemetry, telemetryErrors };
}

test('existing family lookup does not wait for a pending diagnostic write', { timeout: 1000 }, async () => {
  const f = membershipFixture(async () => ({ exists: () => true, data: () => ({ familyId: 'verified-family' }) }));
  const result = f.read({ uid: 'synthetic-user', email: 'synthetic@example.test' });
  assert.deepEqual(f.calls, [['addDoc', 'system_logs'], ['getDocFromServer', 'users/synthetic-user']]);
  assert.equal(await result, 'verified-family');
  f.rejectTelemetry(new Error('diagnostics unavailable'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.telemetryErrors.length, 1, 'diagnostic rejection is handled');
});

test('the verified family read is still awaited and its errors still propagate', { timeout: 1000 }, async () => {
  const expected = Object.assign(new Error('Firestore permission denied'),{code:'permission-denied'});
  let rejectMembership;
  const membership = new Promise((_, reject) => { rejectMembership = reject; });
  const f = membershipFixture(() => membership);
  let settled = false;
  const result = f.read({ uid: 'synthetic-user' }).finally(() => { settled = true; });
  assert.deepEqual(f.calls, [['addDoc', 'system_logs'], ['getDocFromServer', 'users/synthetic-user']]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false, 'do not expose a family before the real read settles');
  rejectMembership(expected);
  await assert.rejects(result, error => error === expected);
  assert.equal(f.calls.filter(([kind])=>kind==='getDocFromServer').length,1);
});

const serverSnap=(familyId,metadata={fromCache:false,hasPendingWrites:false})=>({exists:()=>Boolean(familyId),data:()=>({familyId}),metadata});
const unavailable=()=>Object.assign(new Error('temporary network failure'),{code:'unavailable'});
const fastTimers={setTimeout:(fn,delay)=>setTimeout(fn,delay>=8000?50:0),clearTimeout};
test('transient membership read retries; cached and pending snapshots never publish', async()=>{
 let attempts=0;
 const f=membershipFixture(async()=>{
  attempts++;if(attempts===1)throw unavailable();
  if(attempts===2)return serverSnap('stale',{fromCache:true,hasPendingWrites:false});
  return serverSnap('verified-family');
 },{timers:fastTimers});
 assert.equal(await f.read({uid:'a'}),'verified-family');assert.equal(attempts,3);
 assert.deepEqual(f.calls.filter(([k])=>k==='getDocFromServer').map(([,p])=>p),['users/a','users/a','users/a']);
});
test('persistent unavailable and pending writes stop after three server reads',async()=>{
 const f=membershipFixture(async()=>serverSnap('pending',{fromCache:false,hasPendingWrites:true}),{timers:fastTimers});
 await assert.rejects(f.read({uid:'a'}),error=>error.code==='unavailable');
 assert.equal(f.calls.filter(([k])=>k==='getDocFromServer').length,3);
});
test('a hanging network is bounded without writing or accepting stale responses',async()=>{
 const f=membershipFixture(()=>new Promise(()=>{}),{timers:fastTimers});
 await assert.rejects(f.read({uid:'a'}),error=>error.code==='deadline-exceeded');
 assert.equal(f.calls.filter(([k])=>k==='getDocFromServer').length,3);
});
test('owner change during backoff stops all subsequent reads and writes',async()=>{
 let active=true;
 const f=membershipFixture(async()=>{active=false;throw unavailable();},{timers:fastTimers});
 await assert.rejects(f.read({uid:'a'},()=>active),/no longer active/);
 assert.equal(f.calls.filter(([k])=>k==='getDocFromServer').length,1);
});
test('new family creation requires server-proven absence and commits exactly once',async()=>{
 const f=membershipFixture(async()=>serverSnap(null),{writes:true,timers:fastTimers});
 assert.equal(await f.read({uid:'new-owner'}),'new-owner');
 assert.deepEqual(f.calls.filter(([k])=>k==='getDocFromServer').map(([,p])=>p),['users/new-owner','families/new-owner']);
 assert.deepEqual(f.calls.filter(([k])=>k==='set').map(([,p])=>p),['users/new-owner','families/new-owner','families/new-owner/members/new-owner','families/new-owner/config/settings']);
 assert.equal(f.calls.filter(([k])=>k==='commit').length,1);
});


const authSource=readFileSync(new URL('../contexts/AuthContext.tsx',import.meta.url),'utf8');
const authJs=ts.transpileModule(authSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function authFixture(){
 const states=[],effects=[],calls=[],storage=new Map(),auth={currentUser:null};
 let listener,disposed=false;
 const reads=new Map(),invitations=new Map();
 const react={createContext:()=>({Provider:'provider'}),useContext:()=>null,useState:initial=>{const i=states.length;states.push(initial);return [initial,value=>{states[i]=typeof value==='function'?value(states[i]):value;}];},useEffect:fn=>effects.push(fn),createElement:()=>null};
 const dependencies={react,'firebase/auth':{getRedirectResult:async()=>null,onAuthStateChanged:(_,cb)=>{listener=cb;return ()=>{disposed=true;};}},'../firebase':{auth,messaging:null},'../utils/db':{
 getOrInitUserFamily:user=>{calls.push(['membership',user.uid]);return reads.get(user.uid).promise;},
 getPendingFamilyInvitation:user=>{calls.push(['invitation',user.uid]);return invitations.get(user.uid).promise;},
 joinFamily:()=>{throw Error('unexpected family write');}
 },sonner:{toast:{error(){},success(){}}}};
 const exports={};
 runInNewContext(authJs,{exports,require:name=>dependencies[name]??{},console:{warn(){},error(){}},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},sessionStorage:{getItem:()=>null,setItem(){}},window:{confirm(){throw Error('unexpected confirmation');}}});
 exports.AuthProvider({children:null});
 const stop=effects.map(fn=>fn());
 const start=uid=>{const user=uid?{uid,email:uid+'@example.test',emailVerified:true}:null;auth.currentUser=user;if(uid){reads.set(uid,deferred());invitations.set(uid,deferred());}return listener(user);};
 return {states,calls,reads,invitations,start,close:()=>stop.forEach(fn=>fn?.())};
}
test('real AuthProvider startup does not wait for a stalled invitation lookup', {timeout:1000}, async()=>{
 const f=authFixture();
 const pending=f.start('a');
 assert.deepEqual(f.calls,[['membership','a']]);
 assert.equal(f.states[2],true);
 f.reads.get('a').resolve('verified-family');
 await pending;
 assert.equal(f.states[1],'verified-family');
 assert.equal(f.states[2],false);
 assert.equal(f.states[3],false);
 assert.deepEqual(f.calls,[['membership','a'],['invitation','a']]);
 f.invitations.get('a').reject(new Error('slow network'));await Promise.resolve();
 assert.equal(f.states[1],'verified-family');
 f.close();
});
test('failed membership never switches to demo; stale prior-user response is ignored', {timeout:1000}, async()=>{
 const f=authFixture();
 const prior=f.start('a'),next=f.start('b');
 f.reads.get('a').resolve('old-family');await prior;
 assert.equal(f.states[1],null);assert.equal(f.states[2],true);
 f.reads.get('b').reject(new Error('unavailable'));await next;
 assert.equal(f.states[0].uid,'b');assert.equal(f.states[1],null);assert.equal(f.states[2],false);assert.equal(f.states[3],false);
 assert.deepEqual(f.calls,[['membership','a'],['membership','b']]);
 f.close();
});
