import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const denied=()=>new Error('Telegram link denied');
const part=value=>typeof value==='string'&&value.length>0&&value.length<=128&&!/[\/\x00-\x1f]/.test(value)&&value!=='.'&&value!=='..';
const bot=value=>typeof value==='string'&&/^[1-9]\d{0,15}$/.test(value)&&Number.isSafeInteger(Number(value));
const token=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{32}$/.test(value);
const digest=(botId,code)=>createHash('sha256').update(botId+'\0'+code).digest('hex');
const accountRef=(db,uid)=>db.doc('budgetTelegramAccounts/'+uid);
const challengeRef=(db,key)=>db.doc('budgetTelegramChallenges/'+key);
const senderRef=(db,botId,senderId)=>db.doc('budgetTelegramSenders/'+botId+'_'+senderId);
const pendingKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

// Only server configuration may supply botId and secret; header and update are untrusted.
function verifiedSender(context){
 const {botId,secret,header,update}=context??{};
 if(!bot(botId)||typeof secret!=='string'||!/^[A-Za-z0-9_-]{32,256}$/.test(secret)||typeof header!=='string'||header.length!==secret.length)throw denied();
 const a=Buffer.from(header),b=Buffer.from(secret);
 if(a.length!==b.length||!timingSafeEqual(a,b))throw denied();
 const message=update?.message,id=message?.from?.id;
 if(!Number.isSafeInteger(id)||id<=0||message.from.is_bot!==false||message.chat?.type!=='private'||message.chat.id!==id)throw denied();
 return {botId,senderId:String(id)};
}

// Both UID membership and exactly one linked profile are checked in the same transaction.
async function membership(db,tx,uid,familyId){
 if(!part(uid)||!part(familyId))throw denied();
 const user=await tx.get(db.doc('users/'+uid));
 const family=await tx.get(db.doc('families/'+familyId));
 if(user.data()?.familyId!==familyId||!Array.isArray(family.data()?.members)||!family.data().members.includes(uid))throw denied();
 const profiles=await tx.get(db.collection('families/'+familyId+'/members').where('userId','==',uid).limit(2));
 if(profiles.docs.length!==1||!part(profiles.docs[0].id))throw denied();
 return {uid,familyId,memberId:profiles.docs[0].id};
}
const sameActor=(a,b)=>a?.uid===b?.uid&&a?.familyId===b?.familyId&&a?.memberId===b?.memberId;
const sameBinding=(a,b)=>sameActor(a,b)&&a?.botId===b?.botId&&a?.senderId===b?.senderId&&a?.boundAt===b?.boundAt;

// uid must come from verified Firebase authentication, never the request body.
export async function issueTelegramLink({db,uid,familyId,botId,now=Date.now}){
 if(!bot(botId))throw denied();
 const code=randomBytes(24).toString('base64url'),key=digest(botId,code);
 return db.runTransaction(async tx=>{
  const actor=await membership(db,tx,uid,familyId),ref=accountRef(db,uid);
  const account=(await tx.get(ref)).data(),challenge=challengeRef(db,key);
  if(account?.binding||(await tx.get(challenge)).exists)throw denied();
  const expiresAt=now()+600000;
  if(pendingKey(account?.pending))tx.delete(challengeRef(db,account.pending));
  tx.set(challenge,{...actor,botId,expiresAt});
  tx.set(ref,{pending:key});
  return {code,expiresAt};
 });
}

export async function completeTelegramLink({db,code,context,now=Date.now}){
 const sender=verifiedSender(context);
 if(!token(code))throw denied();
 const key=digest(sender.botId,code),challenge=challengeRef(db,key);
 return db.runTransaction(async tx=>{
  const pending=(await tx.get(challenge)).data();
  if(!pending||pending.botId!==sender.botId||!Number.isSafeInteger(pending.expiresAt)||now()>=pending.expiresAt)throw denied();
  const actor=await membership(db,tx,pending.uid,pending.familyId);
  if(!sameActor(actor,pending))throw denied();
  const account=accountRef(db,actor.uid),state=(await tx.get(account)).data();
  const reverse=senderRef(db,sender.botId,sender.senderId);
  if(state?.pending!==key||state?.binding||(await tx.get(reverse)).exists)throw denied();
  const binding={...actor,...sender,boundAt:now()};
  tx.set(account,{binding});
  tx.set(reverse,binding);
  tx.delete(challenge);
  return actor;
 });
}

// uid comes from verified Firebase authentication. Revocation also works after leaving a family.
export async function revokeTelegramLink({db,uid}){
 if(!part(uid))throw denied();
 return db.runTransaction(async tx=>{
  const account=accountRef(db,uid),state=(await tx.get(account)).data();
  const binding=state?.binding;
  let reverse=null;
  if(binding?.uid===uid&&bot(binding.botId)&&bot(binding.senderId)){
   const candidate=senderRef(db,binding.botId,binding.senderId);
   if(sameBinding(binding,(await tx.get(candidate)).data()))reverse=candidate;
  }
  if(reverse)tx.delete(reverse);
  if(pendingKey(state?.pending))tx.delete(challengeRef(db,state.pending));
  tx.delete(account);
 });
}

// Future command handlers must call this inside their authoritative write transaction.
// A successful standalone lookup is not permission to write later in a separate transaction.
export async function resolveTelegramActor({db,tx,context,requireFreshMessage=false,now=Date.now}){
 const sender=verifiedSender(context);
 const binding=(await tx.get(senderRef(db,sender.botId,sender.senderId))).data();
 if(!binding||binding.botId!==sender.botId||binding.senderId!==sender.senderId||!part(binding.uid))throw denied();
 const account=(await tx.get(accountRef(db,binding.uid))).data();
 if(!sameBinding(binding,account?.binding))throw denied();
 const actor=await membership(db,tx,binding.uid,binding.familyId);
 if(!sameActor(actor,binding))throw denied();
 if(requireFreshMessage){
  const seconds=context.update.message.date,stamp=seconds*1000,current=now();
  if(!Number.isSafeInteger(binding.boundAt)||binding.boundAt<=0||!Number.isSafeInteger(seconds)||!Number.isSafeInteger(stamp)||stamp<=binding.boundAt||stamp<current-15*60000||stamp>current+60000)throw denied();
 }
 return actor;
}
