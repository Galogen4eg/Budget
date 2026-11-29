import {commitTelegramMessage} from './telegramInboundPersistence.js';
import {resolveTelegramActor} from './telegramInboundIdentity.js';

export class TelegramCommandError extends Error {}
const invalid=message=>{throw new TelegramCommandError(message);};
const transactionHelp='Укажите сумму, категорию и описание: /add 250,50 | Кафе | Кофе. Для дохода: /income 10000 | Зарплата | Зарплата.';
const shoppingHelp='Укажите один товар, количество и единицу: /shopping Молоко 2 л или /shopping Молоко | 2 | л.';
const linkedHelp='Связанные платежи, переводы и накопления оформляйте в Budget.';
const norm=value=>value.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU');
const part=value=>typeof value==='string'&&value.length>0&&value.length<=128&&!/[\/\x00-\x1f]/.test(value)&&value!=='.'&&value!=='..';
const text=(value,max=300)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(value);
const units=['шт','кг','уп','л','г','бут'];
const specialCategories=new Set(['savings','transfer','transfer_savings']);

export const isTelegramCommand=value=>typeof value==='string'&&/^\/(?:add|expense|income|shopping)(?:\s|$)/.test(value);

function parseAmount(raw,{money,cents}){
 if(raw.length>24||!/^(?:\d+(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(raw))invalid(transactionHelp);
 const [whole,fraction='']=raw.replace(',','.').split('.');
 const value=BigInt(whole||'0')*100n+BigInt(fraction.padEnd(2,'0'));
 if(value<=0n||value>BigInt(Number.MAX_SAFE_INTEGER))invalid(transactionHelp);
 const amount=money(Number(value));
 if(cents(amount)!==Number(value))invalid(transactionHelp);
 return amount;
}

function selectCategory(snapshot,requested,type,{categoryScope}){
 if(!Array.isArray(snapshot?.docs)||!snapshot.docs.length||snapshot.docs.length>500)invalid('Справочник категорий недоступен. Проверьте Budget.');
 const all=snapshot.docs.map(doc=>{
  const data=doc.data();
  if(!part(doc.id)||!text(data?.label,200)||(data.id!==undefined&&data.id!==doc.id)||(data.parentId!==undefined&&data.parentId!==null&&data.parentId!==''&&!part(data.parentId)))invalid('Справочник категорий требует проверки в Budget.');
  return {...data,id:doc.id};
 });
 const needle=norm(requested),matches=all.filter(c=>norm(c.id)===needle||norm(c.label)===needle);
 if(matches.length!==1)invalid('Укажите точное название или ID существующей категории.');
 const selected=matches[0],byId=new Map(all.map(c=>[c.id,c])),seen=new Set();
 for(let current=selected;current;){
  if(seen.has(current.id))invalid('Справочник категорий требует проверки в Budget.');
  if(specialCategories.has(current.id))invalid(linkedHelp);
  if(current.transactionType!==undefined&&current.transactionType!==null&&!['income','expense'].includes(current.transactionType))invalid('Справочник категорий требует проверки в Budget.');
  seen.add(current.id);
  if(!current.parentId)break;
  current=byId.get(current.parentId);
  if(!current)invalid('Справочник категорий требует проверки в Budget.');
 }
 if(categoryScope(selected,all)!==type)invalid('Категория не соответствует виду операции.');
 return selected;
}

async function checkObligations({db,read,actor,fields,mandatoryPaymentStates}){
 const familyPath='families/'+actor.familyId;
 const family=(await read(db.doc(familyPath))).data();
 const policy=family?.budgetPolicy===undefined?'family':family.budgetPolicy;
 if(!family||!['family','personal'].includes(policy))invalid('Режим бюджета не подтверждён.');
 const config=(await read(db.doc(policy==='personal'?familyPath+'/members/'+actor.uid+'/config/settings':familyPath+'/config/settings'))).data();
 if(!config)invalid('Настройки бюджета недоступны. Проверьте Budget.');
 if(fields.type!=='expense')return;
 const bills=(policy==='personal'?config.personalMandatoryExpenses:config.mandatoryExpenses)??[];
 if(!Array.isArray(bills)||bills.length>500||bills.some(b=>!part(b?.id)||typeof b.name!=='string'||!Number.isFinite(b.amount)||(b.keywords!==undefined&&(!Array.isArray(b.keywords)||b.keywords.some(k=>typeof k!=='string')))))invalid('Настройки обязательных платежей требуют проверки в Budget.');
 // Check each bill separately so an ambiguous match is also routed to the full editor.
 if(bills.some(b=>mandatoryPaymentStates([b],[{...fields,id:'candidate'}],[])[0].paidAmount>0))invalid(linkedHelp);
}

/** All domain adapters are existing Budget utilities, supplied by the production API. */
export function createTelegramCommandProcessor(domain){
 return async function process({db,context,verifyActiveAccount,now=Date.now}){
  if(typeof verifyActiveAccount!=='function')throw Error('Telegram account verifier missing');
  return commitTelegramMessage({db,context,resolveActor:async input=>{
   const actor=await resolveTelegramActor({...input,requireFreshMessage:true,now});
   if(await verifyActiveAccount(actor.uid)!==true)throw Error('Telegram link denied');
   return actor;
  },prepareRecord:async({actor,message,read})=>{
   if(!isTelegramCommand(message.text)||message.text.length>1000||/[\x00-\x1f\x7f]/.test(message.text))invalid('Неизвестный формат команды. '+transactionHelp+' '+shoppingHelp);
   const [,command,body='']=/^\/(add|expense|income|shopping)(?: +(.+))?$/.exec(message.text.trim())??[];
   if(!command)invalid(transactionHelp);
   if(command==='shopping'){
    const explicit=body.includes('|')?body.split('|').map(v=>v.trim()):null;
    const suffix=explicit?null:/^(.+?) +(\d+(?:[.,]\d+)?) +(шт|кг|уп|л|г|бут)$/.exec(body.trim());
    const [title,quantity,unit]=explicit??(suffix?suffix.slice(1):[]);
    if((explicit&&explicit.length!==3)||!text(title,200)||/[;,|]/.test(title)||(!explicit&&(/\sи\s/i.test(title)||/\d+(?:[.,]\d+)?\s*(?:шт|кг|уп|л|г|бут)(?:\s|$)/i.test(title)))||/(?:^|\s)[+-]?\d+(?:[.,]\d+)?$/.test(title)||!units.includes(unit)||typeof quantity!=='string')invalid(shoppingHelp);
    const amount=domain.parseShoppingQuantity(quantity,unit);
    if(amount===null)invalid(shoppingHelp);
    const category=domain.detectProductCategory(title);
    if(!part(category))invalid('Категория покупки недоступна.');
    return {collection:'shopping',fields:{title,amount,unit,category,completed:false,priority:'medium'}};
   }
   const values=body.split('|').map(v=>v.trim());
   if(values.length!==3||!text(values[1],200)||!text(values[2]))invalid(transactionHelp);
   const [rawAmount,requested,note]=values,type=command==='income'?'income':'expense';
   const amount=parseAmount(rawAmount,domain);
   const catalog=await read(db.collection('families/'+actor.familyId+'/categories').limit(501));
   const selected=selectCategory(catalog,requested,type,domain);
   const fields={type,amount,category:selected.id,...(selected.parentId?{subcategory:selected.label}:{}),note,rawNote:note,payee:note,date:new Date(message.date*1000).toISOString()};
   if(domain.isSavingsTransfer(fields))invalid(linkedHelp);
   await checkObligations({db,read,actor,fields,mandatoryPaymentStates:domain.mandatoryPaymentStates});
   return {collection:'transactions',fields};
  }});
 };
}
