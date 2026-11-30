import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {initializeApp as initializeAdmin,deleteApp as deleteAdmin} from 'firebase-admin/app';
import {initializeFirestore as initializeAdminDb} from 'firebase-admin/firestore';
import {getAuth as getAdminAuth} from 'firebase-admin/auth';
import {initializeApp,deleteApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword} from 'firebase/auth';
import {doc,collection,getDocFromServer,getDocsFromServer,setDoc,updateDoc,deleteDoc} from 'firebase/firestore';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import {createTelegramInboundApi} from '../../api/telegram-inbound.js';

const projectId='demo-budget',authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST,firestoreHost=process.env.FIRESTORE_EMULATOR_HOST;
if(!/^127\.0\.0\.1:\d+$/.test(authHost??'')||!/^127\.0\.0\.1:\d+$/.test(firestoreHost??''))throw Error('Telegram tests require loopback Auth and Firestore emulators');
const [host,port]=firestoreHost.split(':');
const secret='emulator_only_secret_12345678901234567890',botId='99';
const root='families/telegram-family',other='families/telegram-other';
const senderA=101,senderB=102,senderC=103;
const message=(sender,id,text,date=Math.floor(Date.now()/1000)+1)=>({update_id:id,message:{date,message_id:id,text,from:{id:sender,is_bot:false},chat:{id:sender,type:'private'}}});

test('Telegram HTTP + real Auth, Firestore transactions, rules and production domain adapters',{timeout:180000},async t=>{
 const admin=initializeAdmin({projectId},'telegram-emulator-admin');
 const db=initializeAdminDb(admin,{preferRest:false}),firebaseAuth=getAdminAuth(admin);
 let env,server,base,enabled=true,commandsEnabled=true;
 const apps=[];
 try{
  env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),rules:readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8')}});
  await env.clearFirestore();
  const handler=createTelegramInboundApi(()=>({db,enabled,commandsEnabled:enabled&&commandsEnabled,botId,secret,botUsername:'Budget_test_bot',verifyToken:token=>firebaseAuth.verifyIdToken(token,true),verifyActiveAccount:async uid=>{
   try{return (await firebaseAuth.getUser(uid)).disabled===false;}catch(error){if(error?.code==='auth/user-not-found')return false;throw error;}
  }}));
  server=createServer(async(req,res)=>{
   try{
    let body='';for await(const chunk of req)body+=chunk;
    req.body=body;req.query=Object.fromEntries(new URL(req.url,'http://127.0.0.1').searchParams);
    res.status=code=>{res.statusCode=code;return res;};
    res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
    await handler(req,res);
   }catch{res.statusCode=500;res.end('{}');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port+'/api/telegram-inbound';
  async function actor(label){
   const app=initializeApp({apiKey:'demo-key',projectId,authDomain:projectId+'.firebaseapp.com',appId:'demo-telegram'},'telegram-'+label+'-'+Date.now());apps.push(app);
   const auth=initializeAuth(app,{persistence:inMemoryPersistence});connectAuthEmulator(auth,'http://'+authHost,{disableWarnings:true});
   const {user}=await createUserWithEmailAndPassword(auth,label+'-'+Date.now()+'@example.test','emulator-only-password');
   return {uid:user.uid,token:()=>user.getIdToken(),client:env.authenticatedContext(user.uid).firestore()};
  }
  const [a,b,c]=await Promise.all(['a','b','c'].map(actor));
  const batch=db.batch();
  const rows={
   ['users/'+a.uid]:{familyId:'telegram-family'},['users/'+b.uid]:{familyId:'telegram-family'},['users/'+c.uid]:{familyId:'telegram-other'},
   [root]:{ownerId:a.uid,members:[a.uid,b.uid],budgetPolicy:'family'},
   [other]:{ownerId:c.uid,members:[c.uid],budgetPolicy:'family'},
   [root+'/members/a']:{id:'a',userId:a.uid,name:'A',isAdmin:true},
   [root+'/members/b']:{id:'b',userId:b.uid,name:'B',isAdmin:false},
   [other+'/members/c']:{id:'c',userId:c.uid,name:'C',isAdmin:true},
   [root+'/config/settings']:{currency:'₽',mandatoryExpenses:[{id:'bill',name:'Интернет',amount:800}]},
   [other+'/config/settings']:{currency:'₽',mandatoryExpenses:[]},
   [root+'/members/'+a.uid+'/config/settings']:{personalMandatoryExpenses:[]},
   [root+'/members/'+b.uid+'/config/settings']:{personalMandatoryExpenses:[{id:'personal',name:'Подписка',amount:100}]},
  };
  for(const path of [root,other])for(const cat of [{id:'food',label:'Продукты'},{id:'cafe',label:'Кафе',parentId:'food'},{id:'salary',label:'Зарплата'},{id:'savings',label:'Накопления'}])rows[path+'/categories/'+cat.id]=cat;
  for(const [path,data] of Object.entries(rows))batch.set(db.doc(path),data);
  await batch.commit();
  async function call(method,account,body){
   const response=await fetch(base,{method,headers:{...(account?{Authorization:'Bearer '+await account.token()}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   assert.equal(response.headers.get('cache-control'),'no-store');return {status:response.status,body:await response.json()};
  }
  async function webhook(update,header=secret){
   const response=await fetch(base+'?mode=webhook',{method:'POST',headers:{'Content-Type':'application/json','x-telegram-bot-api-secret-token':header},body:JSON.stringify(update)});
   assert.equal(response.headers.get('cache-control'),'no-store');return {status:response.status,body:await response.json()};
  }
  const issue=async(account,familyId)=>{const r=await call('POST',account,{familyId});assert.equal(r.status,200);assert.match(r.body.code,/^[A-Za-z0-9_-]{32}$/);assert.equal(r.body.botUsername,'Budget_test_bot');return r.body.code;};
  const link=async(code,id)=>webhook(message(id,1,'/link '+code));
  const count=async path=>(await db.collection(path).get()).size;
  const receiptCount=()=>count('budgetTelegramReceipts');
  const silent=r=>assert.deepEqual(r,{status:200,body:{ok:true}});
  const success=(r,pattern)=>{assert.equal(r.status,200);assert.equal(r.body.method,'sendMessage');assert.match(r.body.text,pattern);};
  let codeA,codeB,codeC,expense,expenseId;
  await t.test('authenticated issuance and one-time, private sender binding',async()=>{
   assert.equal((await call('POST',null,{familyId:'telegram-family'})).status,401);
   assert.equal((await call('POST',a,{familyId:'telegram-other'})).status,403);
   assert.equal((await call('POST',c,{familyId:'telegram-family'})).status,403);
   assert.equal((await call('POST',a,{familyId:'telegram-family',uid:b.uid})).status,400);
   codeA=await issue(a,'telegram-family');codeB=await issue(b,'telegram-family');codeC=await issue(c,'telegram-other');
   assert.equal((await call('GET',a)).body.state,'pending');
   assert.equal((await webhook(message(senderA,1,'/link '+codeA),'wrong')).status,403);
   const group=message(senderA,1,'/link '+codeA);group.message.chat.type='group';silent(await webhook(group));
   success(await link(codeA,senderA),/Telegram привязан/);
   silent(await link(codeA,senderA));
   silent(await link(codeB,senderA));
   success(await link(codeB,senderB),/Telegram привязан/);
   success(await link(codeC,senderC),/Telegram привязан/);
   for(const account of [a,b,c])assert.deepEqual((await call('GET',account)).body,{state:'linked',commandsEnabled:true});
   commandsEnabled=false;assert.deepEqual((await call('GET',a)).body,{state:'linked',commandsEnabled:false});commandsEnabled=true;
   assert.equal(await count('budgetTelegramChallenges'),0);
  });
  await t.test('duplicate HTTP deliveries use real transaction retries, precise money and correct family/owner',async()=>{
   expense=message(senderA,2,'/add 250,05 | Кафе | Кофе');
   const results=await Promise.all([webhook(expense),webhook(expense),webhook(expense)]);
   assert.equal(results.filter(r=>r.body.text==='Операция сохранена в Budget.').length,1,JSON.stringify(results));
   assert.equal(results.filter(r=>r.body.text?.includes('уже обработана')).length,2,JSON.stringify(results));
   const snapshot=await db.collection(root+'/transactions').get();assert.equal(snapshot.size,1);
   expenseId=snapshot.docs[0].id;
   const data=snapshot.docs[0].data();
   assert.deepEqual(data,{id:expenseId,userId:a.uid,memberId:'a',type:'expense',amount:250.05,category:'cafe',subcategory:'Кафе',note:'Кофе',rawNote:'Кофе',payee:'Кофе',date:new Date(expense.message.date*1000).toISOString()});
   assert.equal(await receiptCount(),1);
   success(await webhook(message(senderB,2,'/income 10000 | Зарплата | Зарплата')),/Операция сохранена/);
   success(await webhook(message(senderC,2,'/add 1,01 | food | Хлеб')),/Операция сохранена/);
   assert.equal(await count(root+'/transactions'),2);assert.equal(await count(other+'/transactions'),1);
   assert.equal((await db.collection(other+'/transactions').get()).docs[0].data().userId,c.uid);
   assert.equal((await getDocsFromServer(collection(b.client,root+'/transactions'))).size,2);
   await assertFails(getDocsFromServer(collection(c.client,root+'/transactions')));
  });
  await t.test('actual shopping classifier and quantity; no fake price or expense',async()=>{
   const milk=message(senderB,3,'/shopping Молоко 1,25 л');
   success(await webhook(milk),/Товар добавлен/);
   success(await webhook(milk),/уже обработана/);
   const snapshot=await db.collection(root+'/shopping').get();assert.equal(snapshot.size,1);
   assert.deepEqual(snapshot.docs[0].data(),{id:snapshot.docs[0].id,title:'Молоко',amount:'1.25',unit:'л',category:'dairy',completed:false,priority:'medium',memberId:'b',userId:b.uid});
   assert.equal(await count(root+'/transactions'),2);
  });
  await t.test('invalid, stale, revoked, disabled and restricted commands never write',async()=>{
   const before=await receiptCount();
   for(const [id,text,pattern] of [[4,'/add 1.001 | food | Хлеб',/Укажите сумму/],[5,'/add 1 | salary | Хлеб',/не соответствует/],[6,'/add 1 | savings | Хлеб',/Связанные платежи/],[7,'/add 1 | food | Интернет',/Связанные платежи/],[8,'/shopping Молоко | 0 | л',/Укажите один товар/]])success(await webhook(message(senderA,id,text)),pattern);
   silent(await webhook(message(senderA,9,'/add 1 | food | Хлеб',Math.floor(Date.now()/1000)-3600)));
   silent(await webhook(message(999,10,'/add 1 | food | Хлеб')));
   commandsEnabled=false;silent(await webhook(message(senderA,11,'/add 1 | food | Хлеб')));commandsEnabled=true;
   await firebaseAuth.updateUser(c.uid,{disabled:true});
   silent(await webhook(message(senderC,12,'/add 1 | food | Хлеб')));
   await firebaseAuth.updateUser(c.uid,{disabled:false});
   assert.equal(await receiptCount(),before);assert.equal(await count(root+'/transactions'),2);
  });
  await t.test('server-only binding and receipt collections deny all client access',async()=>{
   const pending=await call('DELETE',c);assert.equal(pending.status,200);
   await issue(c,'telegram-other'); // leave a real pending challenge for access tests
   for(const name of ['budgetTelegramAccounts','budgetTelegramSenders','budgetTelegramChallenges','budgetTelegramReceipts']){
    const snapshot=await db.collection(name).get();assert(snapshot.size>0,name);
    const id=snapshot.docs[0].id;
    for(const client of [a.client,b.client,c.client]){
     const ref=doc(client,name,id);
     await assertFails(getDocFromServer(ref));await assertFails(getDocsFromServer(collection(client,name)));
     await assertFails(setDoc(doc(client,name,'forged'),{uid:a.uid}));
     await assertFails(updateDoc(ref,{uid:b.uid}));await assertFails(deleteDoc(ref));
    }
   }
  });
  await t.test('personal mode respects current owner and settings; deletion never recreates receipt',async()=>{
   await db.doc(root).update({budgetPolicy:'personal'});
   await assertFails(getDocFromServer(doc(b.client,root+'/transactions/'+expenseId)));
   assert.equal((await getDocFromServer(doc(a.client,root+'/transactions/'+expenseId))).data().amount,250.05);
   const before=await receiptCount();
   success(await webhook(message(senderB,13,'/add 10 | food | Подписка')),/Связанные платежи/);
   success(await webhook(message(senderB,14,'/add 10 | food | Интернет')),/Операция сохранена/);
   const own=await db.collection(root+'/transactions').where('memberId','==','b').get();assert.equal(own.size,2);
   await deleteDoc(doc(a.client,root+'/transactions/'+expenseId));
   success(await webhook(expense),/уже обработана/);
   assert.equal((await db.doc(root+'/transactions/'+expenseId).get()).exists,false);
   assert.equal(await receiptCount(),before+1);
   assert.equal((await call('DELETE',a)).status,200);
   silent(await webhook(expense));silent(await webhook(message(senderA,15,'/add 1 | food | Хлеб')));
   assert.equal(await receiptCount(),before+1);
   enabled=false;assert.equal((await call('GET',b)).status,503);
   assert.equal((await call('DELETE',b)).status,200);
  });
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  await Promise.all(apps.map(app=>deleteApp(app)));
  await env?.cleanup();await deleteAdmin(admin);
 }
});
