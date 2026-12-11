import {cert,getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {initializeFirestore} from 'firebase-admin/firestore';
import control from '../functions/alfaSyncControl.cjs';
const {createAlfaSyncControl,SyncError}=control;
let cached;
function productionRuntime(){
 if(cached)return cached;
 const account=JSON.parse(process.env.BUDGET_FIREBASE_SERVICE_ACCOUNT||'{}');
 if(account.project_id!=='budg-1d5e0')throw Error('Not configured');
 const app=getApps().find(a=>a.name==='budget-alfa-sync')??initializeApp({credential:cert(account),projectId:account.project_id},'budget-alfa-sync');
 const db=initializeFirestore(app,{preferRest:true});
 const ref=uid=>db.collection('users').doc(uid).collection('privateIntegrations').doc('alfaSync');
 const store={read:async uid=>(await ref(uid).get()).data(),change:async(uid,fn)=>db.runTransaction(async tx=>{const target=ref(uid),snap=await tx.get(target);const next=fn(snap.data());tx.set(target,next);return next;})};
 return cached={verifyToken:token=>getAuth(app).verifyIdToken(token,true),service:createAlfaSyncControl({store})};
}
const errors={'bad-request':'Некорректный запрос синхронизации.','unauthenticated':'Не удалось подтвердить подключение.','busy':'Синхронизация уже выполняется или ожидает запуска.','not-paired':'Подключите Windows-исполнитель.','task-unavailable':'Задача Windows недоступна или отключена. Проверьте компьютер.','stale-job':'Запрос уже завершён или истёк.'};
export function createAlfaSyncHandler(runtime=productionRuntime){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const origin=req.headers?.origin;
  if(['capacitor://localhost','http://localhost','https://localhost'].includes(origin)){
   res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
  }
  if(req.method==='OPTIONS')return res.status(204).end();
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Метод не поддерживается'});}
  const m=typeof req.headers?.authorization==='string'?/^(Bearer|AlfaAgent) ([^\s]+)$/.exec(req.headers.authorization):null;
  if(!m)return res.status(401).json({error:errors.unauthenticated});
  let ctx;try{ctx=runtime();}catch{return res.status(503).json({error:'Сервис синхронизации не настроен.'});}
  try{
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
   if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>4096)return res.status(400).json({error:errors['bad-request']});
   if(m[1]==='AlfaAgent')return res.status(200).json(await ctx.service.agent(m[2],body));
   let user;try{user=await ctx.verifyToken(m[2]);}catch{return res.status(401).json({error:errors.unauthenticated});}
   return res.status(200).json(await ctx.service.user(user.uid,body));
  }catch(e){if(e instanceof SyncError)return res.status(e.status).json({code:e.code,error:errors[e.code]??'Ошибка синхронизации.'});return res.status(503).json({error:'Не удалось подтвердить состояние синхронизации.'});}
 };
}
export default createAlfaSyncHandler();
