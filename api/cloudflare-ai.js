import {cert,getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {initializeFirestore} from 'firebase-admin/firestore';
import cloudflare from '../functions/cloudflareAiService.cjs';
const {createCloudflareAiService,CloudflareAiError}=cloudflare;
let cache;
function productionRuntime(){
 if(cache)return cache;
 const raw=process.env.BUDGET_FIREBASE_SERVICE_ACCOUNT;
 const key=process.env.BUDGET_CLOUDFLARE_KEY_ENCRYPTION_KEY||process.env.BUDGET_GROK_KEY_ENCRYPTION_KEY||'';
 if(!raw||!/^[a-f0-9]{64}$/i.test(key))throw Error('Not configured');
 const account=JSON.parse(raw);
 if(account.project_id!=='budg-1d5e0')throw Error('Unexpected Firebase project');
 const app=getApps().find(a=>a.name==='budget-cloudflare-ai')??initializeApp({credential:cert(account),projectId:account.project_id},'budget-cloudflare-ai');
 const db=initializeFirestore(app,{preferRest:true});
 const ref=uid=>db.collection('users').doc(uid).collection('privateIntegrations').doc('cloudflareAi');
 const store={read:async uid=>(await ref(uid).get()).data(),change:async(uid,fn)=>db.runTransaction(async tx=>{const doc=ref(uid),snap=await tx.get(doc);const next=fn(snap.data());tx.set(doc,next);return next;})};
 cache={verifyToken:token=>getAuth(app).verifyIdToken(token,true),service:createCloudflareAiService({store,secret:Buffer.from(key,'hex')})};
 return cache;
}
const messages={'bad-request':'Проверьте Account ID, API Token или длину запроса.','invalid-key':'Cloudflare не принял токен или не разрешил доступ к Workers AI.','quota':'Бесплатная суточная квота Cloudflare исчерпана. Она обновится в 00:00 UTC.','rate-limit':'Запрос отправлен слишком недавно. Повторите через несколько секунд.','request-in-progress':'Предыдущий запрос ещё выполняется. Дождитесь его завершения и повторите вопрос.','upstream-rate-limit':'Cloudflare временно ограничил частоту запросов или загрузку модели. Повторите позже.','billing':'Проверьте тариф и лимиты в Cloudflare.','model-error':'Cloudflare не вернул корректный текстовый ответ.','truncated':'Ответ Cloudflare достиг лимита длины. Повторите вопрос или уточните период.','unavailable':'Сервис Cloudflare временно недоступен.','disabled':'Cloudflare AI не подключён.','changed':'Настройки изменились. Проверьте подключение заново.'};
export function createCloudflareAiHandler(runtime=productionRuntime){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const origin=req.headers?.origin;
  if(['capacitor://localhost','http://localhost','https://localhost'].includes(origin)){
   res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
  }
  if(req.method==='OPTIONS')return res.status(204).end();
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Метод не поддерживается'});}
  const token=typeof req.headers?.authorization==='string'?/^Bearer ([^\s]+)$/.exec(req.headers.authorization)?.[1]:null;
  if(!token)return res.status(401).json({error:'Войдите в Budget',code:'unauthenticated'});
  let ctx;try{ctx=runtime();}catch{return res.status(503).json({error:'На сервере Budget не настроено защищённое хранение ключей.',code:'not-configured'});}
  let user;try{user=await ctx.verifyToken(token);}catch{return res.status(401).json({error:'Войдите в Budget повторно',code:'unauthenticated'});}
  let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return res.status(400).json({error:messages['bad-request'],code:'bad-request'});}
  try{return res.status(200).json(await ctx.service(user.uid,body));}
  catch(e){if(e instanceof CloudflareAiError)return res.status(e.status).json({error:messages[e.code]??'Ошибка Cloudflare',code:e.code});return res.status(503).json({error:'Не удалось подтвердить состояние Cloudflare AI.',code:'unavailable'});}
 };
}
export default createCloudflareAiHandler();
