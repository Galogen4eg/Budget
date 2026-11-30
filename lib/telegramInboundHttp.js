import {timingSafeEqual} from 'node:crypto';
import {isTelegramCommand,TelegramCommandError} from './telegramInboundCommands.js';
const fail=(res,status,code)=>res.status(status).json({ok:false,code});
const accepted=res=>res.status(200).json({ok:true});
const denied=error=>error?.message==='Telegram link denied';
function secretMatches(a,b){
 if(typeof a!=='string'||typeof b!=='string'||!/^[A-Za-z0-9_-]{32,256}$/.test(b)||a.length!==b.length)return false;
 const left=Buffer.from(a),right=Buffer.from(b);
 return left.length===right.length&&timingSafeEqual(left,right);
}
function parseBody(raw){
 if(typeof raw==='string'&&Buffer.byteLength(raw)>65536)throw Error('body');
 const value=typeof raw==='string'?JSON.parse(raw):raw;
 if(!value||typeof value!=='object'||Array.isArray(value)||Buffer.byteLength(JSON.stringify(value))>65536)throw Error('body');
 return value;
}
export function createTelegramInboundHandler(runtime,actions){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const mode=req.query?.mode;
  if(mode!==undefined&&mode!=='webhook')return fail(res,400,'INVALID_MODE');
  const webhook=mode==='webhook';
  if(!(webhook?['POST']:['GET','POST','DELETE']).includes(req.method))return fail(res,405,'METHOD_NOT_ALLOWED');
  const token=typeof req.headers?.authorization==='string'?/^Bearer ([^\s]+)$/.exec(req.headers.authorization)?.[1]:null;
  if(!webhook&&(!token||token.length>8192))return fail(res,401,'AUTH_REQUIRED');
  let ctx;
  try{ctx=runtime();}catch{return fail(res,503,'UNAVAILABLE');}
  if(webhook){
   if(!ctx.enabled)return fail(res,503,'UNAVAILABLE');
   const header=req.headers?.['x-telegram-bot-api-secret-token'];
   if(!secretMatches(header,ctx.secret))return fail(res,403,'FORBIDDEN');
   let update;
   try{update=parseBody(req.body);}catch{return fail(res,400,'INVALID_BODY');}
   const message=update.message,id=message?.from?.id;
   if(!Number.isSafeInteger(id)||id<=0||message.from.is_bot!==false||message.chat?.type!=='private'||message.chat.id!==id)return accepted(res);
   const match=typeof message.text==='string'?/^\/link ([A-Za-z0-9_-]{32})$/.exec(message.text):null;
   const context={botId:ctx.botId,secret:ctx.secret,header,update};
   const reply=text=>res.status(200).json({method:'sendMessage',chat_id:id,text});
   if(match){
    try{
     await actions.complete({db:ctx.db,code:match[1],context});
     return reply(ctx.commandsEnabled===true?'Telegram привязан. /add 250,50 | Кафе | Кофе; /income 10000 | Зарплата | Зарплата; /shopping Молоко 2 л.':'Telegram привязан. Входящие операции пока отключены.');
    }catch(error){return denied(error)?accepted(res):fail(res,503,'TEMPORARY_FAILURE');}
   }
   if(ctx.commandsEnabled!==true||!isTelegramCommand(message.text))return accepted(res);
   try{
    const result=await actions.command({db:ctx.db,context,verifyActiveAccount:ctx.verifyActiveAccount});
    if(result?.status==='existing')return reply('Эта команда уже обработана. Новая запись не создана.');
    if(result?.status==='created'&&result.collection==='transactions')return reply('Операция сохранена в Budget.');
    if(result?.status==='created'&&result.collection==='shopping')return reply('Товар добавлен в список покупок.');
    return fail(res,503,'TEMPORARY_FAILURE');
   }catch(error){
    if(denied(error)||error?.message==='Invalid Telegram message')return accepted(res);
    if(error instanceof TelegramCommandError)return reply(error.message);
    if(['Telegram receipt conflict','Telegram record conflict'].includes(error?.message))return reply('Не удалось подтвердить команду. Проверьте записи в Budget.');
    return fail(res,503,'TEMPORARY_FAILURE');
   }
  }
  let uid;
  try{uid=(await ctx.verifyToken(token)).uid;if(typeof uid!=='string'||!uid||uid.length>128||uid.includes('/')||uid==='.'||uid==='..')throw Error('auth');}catch{return fail(res,401,'AUTH_REQUIRED');}
  if(!ctx.enabled&&req.method!=='DELETE')return fail(res,503,'UNAVAILABLE');
  try{
   if(req.method==='GET')return res.status(200).json({state:await actions.status({db:ctx.db,uid}),commandsEnabled:ctx.commandsEnabled===true});
   if(req.method==='DELETE'){await actions.revoke({db:ctx.db,uid});return accepted(res);}
   let data;
   try{data=parseBody(req.body);}catch{return fail(res,400,'INVALID_BODY');}
   if(Object.keys(data).length!==1||typeof data.familyId!=='string'||!data.familyId)return fail(res,400,'INVALID_BODY');
   const result=await actions.issue({db:ctx.db,uid,familyId:data.familyId,botId:ctx.botId});
   return res.status(200).json({...result,botUsername:ctx.botUsername});
  }catch(error){return denied(error)?fail(res,403,'LINK_DENIED'):fail(res,503,'TEMPORARY_FAILURE');}
 };
}
