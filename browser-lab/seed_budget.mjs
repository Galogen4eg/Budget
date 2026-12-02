// Browser Lab DEV-06: one disposable family per session, exclusively emulator.
import {randomUUID} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw new Error('ISOLATED_EMULATORS_REQUIRED');
const admin=initializeApp({projectId:'demo-budget'},'browser-lab-'+randomUUID());
try{
 const db=getFirestore(admin),auth=getAuth(admin);
 const id=randomUUID(),email='lab-'+id+'@example.test',password='emulator-'+randomUUID();
 const user=await auth.createUser({email,password,emailVerified:true,displayName:'QA Lab'});
 const familyId='lab-'+id,family=db.collection('families').doc(familyId);
 await family.set({ownerId:user.uid,members:[user.uid],name:'Browser Lab QA',budgetPolicy:'family'});
 await db.collection('users').doc(user.uid).set({familyId,email});
 await family.collection('members').doc('a').set({id:'a',userId:user.uid,name:'QA Lab',color:'#4A7C59',isAdmin:true});
 await family.collection('members').doc(user.uid).collection('config').doc('settings').set({defaultBudgetMode:'family',startTab:'overview',theme:'light'});
 await family.collection('config').doc('settings').set({currency:'₽',familyName:'Browser Lab QA',initialBalance:5000});
 await family.collection('categories').doc('food').set({id:'food',label:'Продукты',color:'#4A7C59',icon:'tag',transactionType:'expense'});
 await family.collection('transactions').doc('imported').set({id:'imported',amount:123.45,type:'expense',category:'food',memberId:'a',userId:user.uid,date:new Date().toISOString(),note:'QA исходная операция',payee:'QA исходная операция',rawNote:'BANK ORIGINAL QA'});
 // This output is captured privately by the local Python process, never published.
 process.stdout.write(JSON.stringify({email,password,uid:user.uid,familyId}));
}finally{await deleteApp(admin)}
