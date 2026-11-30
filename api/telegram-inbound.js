import {cert,getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {initializeFirestore} from 'firebase-admin/firestore';
import {issueTelegramLink,completeTelegramLink,revokeTelegramLink} from '../lib/telegramInboundIdentity.js';
import {createTelegramInboundHandler} from '../lib/telegramInboundHttp.js';
import {createTelegramCommandProcessor} from '../lib/telegramInboundCommands.js';
import {categoryScope} from '../utils/categoryCatalog.ts';
import {isSavingsTransfer} from '../utils/savingsSync.ts';
import {parseShoppingQuantity} from '../utils/shoppingAmount.ts';
import {detectProductCategory} from '../utils/categorizer.ts';
import {cents,money,mandatoryPaymentStates} from '../utils/budgetFinancialMath.ts';
const command=createTelegramCommandProcessor({categoryScope,isSavingsTransfer,parseShoppingQuantity,detectProductCategory,cents,money,mandatoryPaymentStates});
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
 const firebaseAuth=getAuth(app);
 return {db,enabled,botId,secret,botUsername,commandsEnabled:enabled&&process.env.BUDGET_TELEGRAM_COMMANDS_ENABLED==='true',verifyToken:token=>firebaseAuth.verifyIdToken(token,true),verifyActiveAccount:async uid=>{
  try{return (await firebaseAuth.getUser(uid)).disabled===false;}catch(error){if(error?.code==='auth/user-not-found')return false;throw error;}
 }};
}
// Returns stored pairing state only, not current authorization to execute commands.
async function status({db,uid}){
 const state=(await db.doc('budgetTelegramAccounts/'+uid).get()).data();
 return state?.binding?'linked':state?.pending?'pending':'unlinked';
}
export function createTelegramInboundApi(runtimeFactory=runtime){
 return createTelegramInboundHandler(runtimeFactory,{issue:issueTelegramLink,complete:completeTelegramLink,revoke:revokeTelegramLink,status,command});
}
export default createTelegramInboundApi();
