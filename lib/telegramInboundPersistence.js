import {createHash} from 'node:crypto';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const part=value=>typeof value==='string'&&value.length>0&&value.length<=128&&!/[\/\x00-\x1f]/.test(value)&&value!=='.'&&value!=='..';
const positive=value=>Number.isSafeInteger(value)&&value>0;
const supported=['transactions','shopping'];
const fieldsByCollection={transactions:['type','amount','category','subcategory','note','rawNote','date','payee'],shopping:['title','amount','unit','category','completed','priority','note']};

function messageIdentity(context){
 const {botId,update}=context??{},message=update?.message;
 const sender=message?.from?.id;
 if(typeof botId!=='string'||!/^\d{1,16}$/.test(botId)||!positive(Number(botId))||String(Number(botId))!==botId||!positive(sender)||message.from.is_bot!==false||message.chat?.type!=='private'||message.chat.id!==sender||!positive(message.message_id)||!positive(message.date)||typeof message.text!=='string'||!message.text.trim()||message.text.length>4096)throw Error('Invalid Telegram message');
 return {key:hash([botId,sender,message.message_id]),messageHash:hash([message.date,message.text])};
}
function preparedRecord(prepared,actor,id){
 const {collection,fields}=prepared??{};
 if(!supported.includes(collection)||!fields||typeof fields!=='object'||Array.isArray(fields))throw Error('Unsupported Telegram record');
 const allowed=fieldsByCollection[collection];
 const record={};
 for(const [key,value] of Object.entries(fields)){
  if(['id','memberId','userId'].includes(key))continue;
  if(!allowed.includes(key)||!['string','number','boolean'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))throw Error('Unsupported Telegram field');
  record[key]=value;
 }
 return {collection,record:{...record,id,memberId:actor.memberId,userId:actor.uid}};
}

/** Server-only persistence primitive. Not a command parser or complete financial validator.
 * resolveActor MUST be the verified identity service; prepareRecord MUST be a trusted,
 * deterministic domain adapter with no writes or side effects. It receives a read-only
 * transaction accessor so domain validation is part of the same transaction.
 * Keep receipts after editing/deleting operations. Never replay legacy queue entries.
 */
export async function commitTelegramMessage({db,context,resolveActor,prepareRecord}){
 const {key,messageHash}=messageIdentity(context);
 const recordId='tg_'+key,receiptRef=db.doc('budgetTelegramReceipts/'+key);
 return db.runTransaction(async tx=>{
  const actor=await resolveActor({db,tx,context});
  if(!actor||![actor.uid,actor.familyId,actor.memberId].every(part))throw Error('Invalid Telegram actor');
  const receipt=(await tx.get(receiptRef)).data();
  if(receipt){
   if(receipt.version!==1||receipt.uid!==actor.uid||receipt.familyId!==actor.familyId||receipt.memberId!==actor.memberId||receipt.messageHash!==messageHash||receipt.recordId!==recordId||!supported.includes(receipt.collection))throw Error('Telegram receipt conflict');
   return {status:'existing',recordId,collection:receipt.collection};
  }
  const prepared=await prepareRecord({actor:Object.freeze({...actor}),message:context.update.message,read:ref=>tx.get(ref)});
  const {collection,record}=preparedRecord(prepared,actor,recordId);
  const ref=db.doc('families/'+actor.familyId+'/'+collection+'/'+recordId);
  if((await tx.get(ref)).exists)throw Error('Telegram record conflict');
  tx.create(ref,record);
  tx.create(receiptRef,{version:1,uid:actor.uid,familyId:actor.familyId,memberId:actor.memberId,messageHash,recordId,collection});
  return {status:'created',recordId,collection};
 });
}
