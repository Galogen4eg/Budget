import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

// The fixture CAS endpoints accept one Parameters<> tuple; bundle/read
// probes accept positional arguments. Preserve the adapter contract exactly.
export const stage5ProbeArguments=(method,args)=>method==='categoryLimit'||method==='categoryDelete'?[args]:args;

// Called only by the existing authenticated emulator modules job, with already
// signed-in browser sessions. A second disposable family isolates these probes.
export async function runStage5CategoryPersistence({a,b,db,users,openOwner}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('Requires isolated emulators');
 const id='category-cas-'+randomUUID(),ref=db.collection('families').doc(id),outsider=db.collection('families').doc(id+'-outsider'),solo=db.collection('families').doc(id+'-solo');
 let secondOwner;
 const [ua,ub]=users.map(u=>u.uid),shared=ref.collection('config').doc('settings'),pa=ref.collection('members').doc(ua).collection('config').doc('settings'),pb=ref.collection('members').doc(ub).collection('config').doc('settings');
 const cat=(id,label,parentId)=>({id,label,color:'#4A7C59',icon:'tag',transactionType:'expense',...(parentId?{parentId}:{})});
 const bundle=[cat('qa.parent','QA bundle parent'),cat('qa.child','QA bundle child','qa.parent')];
 const invoke=(page,method,args)=>page.evaluate(({method,args})=>window.__budgetCrudTest[method](...args),{method,args:stage5ProbeArguments(method,args)});
 const exact=(actual,expected)=>assert.deepEqual(actual,expected);
 const okay=r=>assert.equal(r.ok,true,JSON.stringify(r));
 try{
  await ref.set({ownerId:ua,members:[ua,ub],budgetPolicy:'family',name:'Synthetic category CAS'});
  await outsider.set({ownerId:ua,members:[ua],budgetPolicy:'family',name:'Synthetic denied category bundle'});
  await Promise.all([ref.collection('members').doc('a').set({id:'a',userId:ua,name:'QA A',isAdmin:true}),ref.collection('members').doc('b').set({id:'b',userId:ub,name:'QA B',isAdmin:false}),shared.set({categoryBudgets:{'qa.parent':100.25,'qa.other':250.50}}),pa.set({personalCategoryBudgets:{'qa.parent':17}}),pb.set({personalCategoryBudgets:{'qa.parent':29}})]);
  okay(await invoke(a,'categoryBundle',[id,bundle]));
  exact((await ref.collection('categories').get()).docs.map(d=>[d.id,d.data()]).sort(),bundle.map(c=>[c.id,c]).sort());
  const denied=await invoke(b,'categoryBundle',[outsider.id,bundle]);
  assert.equal(denied.ok,false);assert.equal(denied.code,'permission-denied',JSON.stringify(denied));
  assert.equal((await outsider.collection('categories').get()).size,0,'Denied parent/subcategory atomic write must persist neither');
  console.log('PASS Stage5 authenticated actual batch parent+child atomic persisted/denied');
  await ref.collection('categories').doc('qa.other').set(cat('qa.other','QA other'));
  const save=(page,uid,member,scope,key,expected,next,policy='family')=>invoke(page,'categoryLimit',[id,uid,member,policy,scope,key,expected,next]);
  okay(await save(a,ua,'a','shared','qa.parent',{exists:true,value:100.25},111.37));
  const stale=await save(b,ub,'b','shared','qa.parent',{exists:true,value:100.25},999.99);
  assert.equal(stale.ok,false);assert.match(stale.message,/Лимит изменён/);
  exact((await shared.get()).data().categoryBudgets,{'qa.parent':111.37,'qa.other':250.50});
  okay(await save(b,ub,'b','shared','qa.parent',{exists:true,value:111.37},null));
  exact((await shared.get()).data().categoryBudgets,{'qa.other':250.50});
  // Dot in category ID is literal; no nested map introduced, unrelated key unchanged.
  assert.equal((await shared.get()).data().categoryBudgets.qa,undefined);
  okay(await save(a,ua,'a','personal','qa.parent',{exists:true,value:17},18.41));
  exact((await pa.get()).data().personalCategoryBudgets,{'qa.parent':18.41});
  exact((await pb.get()).data().personalCategoryBudgets,{'qa.parent':29});
  const impersonation=await save(b,ua,'a','personal','qa.parent',{exists:true,value:18.41},999);
  assert.equal(impersonation.ok,false);exact((await pa.get()).data().personalCategoryBudgets,{'qa.parent':18.41});
  const foreign=await invoke(b,'categoryLimitRead',[id,ua]);assert.equal(foreign.ok,false);assert.equal(foreign.code,'permission-denied');assert.equal(foreign.limits,undefined);
  const own=await invoke(b,'categoryLimitRead',[id,ub]);exact(own,{ok:true,exists:true,limits:{'qa.parent':29}});
  // Confirm actual persisted policy change also invalidates a previously authorized shared mutation.
  await ref.update({budgetPolicy:'personal'});
  const oldScope=await save(a,ua,'a','shared','qa.other',{exists:true,value:250.50},500);
  assert.equal(oldScope.ok,false);exact((await shared.get()).data().categoryBudgets,{'qa.other':250.50});
  const stalePersonal=await save(a,ua,'a','personal','qa.parent',{exists:true,value:18.41},777,'family');
  assert.equal(stalePersonal.ok,false);assert.match(stalePersonal.message,/Область бюджета изменилась/);exact((await pa.get()).data().personalCategoryBudgets,{'qa.parent':18.41});
  console.log('PASS Stage5 signed-in CAS conflict, key-level removal, literal dotted ID, private limit isolation and stale scope denial');
  // One owner signed in on independent browser clients. The race must serialize
  // according to Firestore's actual transaction semantics; either winner is valid.
  const soloShared=solo.collection('config').doc('settings'),soloPrivate=solo.collection('members').doc(ua).collection('config').doc('settings'),racing=cat('qa.race','QA racing category');
  await Promise.all([solo.set({ownerId:ua,members:[ua],budgetPolicy:'family',name:'Synthetic single owner race'}),solo.collection('members').doc('a').set({id:'a',userId:ua,name:'QA A',isAdmin:true}),soloShared.set({categoryBudgets:{'qa.orphan':7.01}}),soloPrivate.set({personalCategoryBudgets:{}}),solo.collection('categories').doc(racing.id).set(racing)]);
  const soloLimit=(page,key,expected,next)=>invoke(page,'categoryLimit',[solo.id,ua,'a','family','shared',key,expected,next]);
  const malformed=await soloLimit(a,racing.id,{exists:false},0.001);
  assert.equal(malformed.ok,false);assert.match(malformed.message,/Неверные параметры/);
  exact((await soloShared.get()).data().categoryBudgets,{'qa.orphan':7.01});
  assert.equal((await solo.collection('categories').doc('qa.orphan').get()).exists,false);
  okay(await soloLimit(a,'qa.orphan',{exists:true,value:7.01},null));
  exact((await soloShared.get()).data().categoryBudgets,{});
  secondOwner=await openOwner();
  const result=await Promise.all([
   invoke(a,'categoryDelete',[solo.id,ua,'a',racing]),
   soloLimit(secondOwner,racing.id,{exists:false},19.42)
  ]);
  assert.equal(result.filter(r=>r.ok).length,1,JSON.stringify(result));
  const categoryExists=(await solo.collection('categories').doc(racing.id).get()).exists;
  const finalMap=(await soloShared.get()).data().categoryBudgets;
  if(result[0].ok){assert.equal(categoryExists,false);exact(finalMap,{});assert.match(result[1].message,/Категория уже удалена/);}
  else{assert.equal(categoryExists,true);exact(finalMap,{[racing.id]:19.42});assert.match(result[0].message,/Сначала удалите лимит/);}
  console.log('PASS Stage5 actual same-owner concurrent delete/set limit: one winner, no orphan; invalid cent rejected and legacy orphan explicitly removed');

 }finally{
  // Only random test-family trees, never an actual user's records.
  await secondOwner?.close();
  await Promise.all([db.recursiveDelete(ref),db.recursiveDelete(outsider),db.recursiveDelete(solo)]);
 }
}
