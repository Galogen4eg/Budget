import {cert,getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {initializeFirestore} from 'firebase-admin/firestore';
import {issueTelegramLink,completeTelegramLink,revokeTelegramLink} from '../lib/telegramInboundIdentity.js';
import {createTelegramInboundHandler} from '../lib/telegramInboundHttp.js';
const projectId='budg-1d5e0';
let db;
function runtime(){
 if(process.env.VERCEL_ENV!=='production')throw Error('Production only');
 const account=JSON.parse(process.env.BUDGET_FIREBASE_SERVICE_ACCOUNT||'null');
 if(account?.project_id!==projectId)throw Error('Unexpected Firebase project');
 const app=getApps().find(app=>app.name==='budget-telegram-inbound')??initializeApp({credential:cert(account),projectId},'budget-telegram-inbound');
 db??=initializeFirestore(app,{preferRest:true});
 const botId=process.env.BUDGET_TELEGRAM_INBOUND_BOT_ID,secret=process.env.BUDGET_TELEGRAM_INBOUND_SECRET;
 const botUsername=process.env.BUDGET_TELEGRAM_INBOUND_BOT_USERNAME;
 const enabled=/^[A-Za-z][A-Za-z0-9_]{3,28}bot$/i.test(botUsername||'')&&process.env.BUDGET_TELEGRAM_PAIRING_ENABLED==='true'&&/^[1-9]\d{0,15}$/.test(botId||'')&&Number.isSafeInteger(Number(botId))&&/^[A-Za-z0-9_-]{32,256}$/.test(secret||'');
 return {db,enabled,botId,secret,botUsername,verifyToken:token=>getAuth(app).verifyIdToken(token,true)};
}
// Returns stored pairing state only, not current authorization to execute commands.
async function status({db,uid}){
 const state=(await db.doc('budgetTelegramAccounts/'+uid).get()).data();
 return state?.binding?'linked':state?.pending?'pending':'unlinked';
}
export default createTelegramInboundHandler(runtime,{issue:issueTelegramLink,complete:completeTelegramLink,revoke:revokeTelegramLink,status});
