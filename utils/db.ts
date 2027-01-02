import {assertNoNewFutureManualMarks,currentManualPaymentDay} from './manualPaymentPeriod';

import { 
  collection, doc, setDoc, addDoc, updateDoc, deleteDoc, deleteField, FieldPath, getDoc, getDocFromServer,
  onSnapshot, query, orderBy, where, limit, getDocs, getDocsFromServer, writeBatch, runTransaction, arrayUnion, arrayRemove 
} from 'firebase/firestore';
import type { DocumentReference, DocumentData } from 'firebase/firestore';
import { db, auth } from '../firebase';
import {assertBulkDeletePlan,assertBulkDeleteRows,assertBulkDeleteScope,bulkDeleteOwnerIds,BULK_DELETE_STALE,BULK_DELETE_SCOPE,type BulkDeletePlan} from './bulkTransactionDelete';
import type {MaintenanceTransaction} from './transactionMaintenanceSource';
import {observeConfirmedPolicy} from './confirmedPolicyRead';
import { assertAlfaSavedOwner, verifyAlfaSavedRows } from './alfaSavedOwner';
import { nextShoppingAmount } from './shoppingAmount';
import { planShoppingCompletion,planShoppingEdit } from './warmShoppingCompletion';
import { mergeOrRestoreShoppingItems, sameShoppingProduct } from './shoppingManager';
import { planDebtExpenseLink, assertDebtLinkHistorySafe, assertDebtEditUnchanged, assertMandatoryPaymentUnchanged, projectDebtHistoryLinks,assertLinkedAmountRepairConfirmed,assertLinkedAmountBundleSafe,assertFutureManualRemovalSafe, type MandatoryPaymentSnapshot } from './debtEdit';
import { savingsGoalDetailsPatch } from './savingsGoalDetails';
import {assertSavingsAccountOpening,sameSavingsAccountOpening,savingsAccountOpeningKey,assertSavingsTransferWrite,assertSavingsTransferOpening} from './savingsAccount';
import {budgetTransactionDay} from './budgetFinancialMath';
import {manualReserveKey,validManualReserveWrite,assertManualReserveUnchanged,type ManualReserveScope} from './manualReserveMutation';
import {categoryLimitKey,assertCategoryLimitUnchanged,validCategoryLimitWrite,assertCategoryDeletionWithoutLimit,type CategoryLimitEntry,type CategoryLimitScope} from './categoryLimitMutation';
import {assertExplicitLinkSourceUnchanged,assertExplicitLinkCatalogUnchanged,planExplicitPaymentLinkEdit,assertOrdinaryEditKeepsExplicitLinks,type ExplicitPaymentLinkPlan} from './explicitPaymentLinkEdit';
import {captureTransactionEditSnapshot,STALE_TRANSACTION_EDIT,type TransactionEditSnapshot,assertTransactionEditUnchanged,assertValidEditedTransaction,assertTransactionEditScope,planEditedSubcategory,LEGACY_TRANSACTION_EDIT,TRANSACTION_EDIT_SCOPE_CHANGED,TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE,TRANSACTION_EDIT_OWNER_UNAVAILABLE,type TransactionEditIntent,type TransactionEditScope} from './transactionEditMutation';
import type {SavingsAccountOpening,SavingsAccountScope} from '../types';
import { isGoalSavingsTransfer, savingsContributionKopecks, nextSavingsGoalAmount, assertGoalDeletionSafe } from './transactionSavingsConsistency';
import { isSavingsTransfer as isSavingsTransferForRepair } from './savingsSync';
import { assertCalendarVersion, markOccurrenceSkipped } from './familyPlanEngine';
import { preparePantryMove } from './pantryMove';
import { assertBudgetPolicyOwner } from './familyBudgetPolicy';
import { prepareFamilyMemberInvitation, resolveFamilyJoinProfile, assertUnusedFamilyProfile } from './familyInvitation';
import { Transaction, AppSettings, FamilyMember, SavingsGoal, ShoppingItem, FamilyEvent, Subscription, Debt, PantryItem, MeterReading, LoyaltyCard, LearnedRule, Category, MandatoryExpense } from '../types';
import type { User as FirebaseUser } from 'firebase/auth';
import { v4 as uuidv4 } from 'uuid';

export const generateUniqueId = () => {
  return uuidv4();
};

export const logDebug = async (user: FirebaseUser | null, action: string, details: any = null, type: 'info' | 'error' = 'info') => {
    try {
        const logRef = collection(db, 'system_logs');
        await addDoc(logRef, {
            timestamp: new Date().toISOString(),
            uid: user?.uid || 'anonymous',
            email: user?.email || 'no-email',
            action,
            details: typeof details === 'object' ? JSON.stringify(details, null, 2) : String(details),
            type,
            userAgent: navigator.userAgent
        });
        console.log(`[DB-LOG] ${action}`, details);
    } catch (e) {
        console.error("Failed to write debug log to DB:", e);
    }
};

/** Opt-in metadata for workspace screens. Existing consumers keep their existing contract. */
export function subscribeToWorkspaceCollection(familyId:string,collectionName:string,onValue:(data:any[],metadata:{fromCache:boolean;hasPendingWrites:boolean})=>void,onError:(error:Error)=>void){
 if(!familyId)return ()=>{};
 return onSnapshot(collection(db,'families',familyId,collectionName),{includeMetadataChanges:true},snapshot=>{
  onValue(snapshot.docs.map(doc=>({ ...doc.data(),id:doc.id })),snapshot.metadata);
 },onError);
}
export const subscribeToCollection = (familyId: string, collectionName: string, callback: (data: any[]) => void, onError?: (error: Error)=>void) => {
  if (!familyId) return () => {};
  const q = query(collection(db, 'families', familyId, collectionName));
  return onSnapshot(q, (snapshot) => {
    const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    callback(data);
  }, (error) => {
    console.error(`Error subscribing to ${collectionName}:`, error);
    onError?.(error);
  });
};

// Keys that are specific to the user and should not be shared across the family
const USER_SPECIFIC_KEYS: (keyof AppSettings)[] = [
    'theme', 
    'privacyMode', 
    'widgets', 
    'isPinEnabled', 
    'pinCode', 
    'enabledTabs',
    'startTab', 
    'enabledServices', 
    'defaultBudgetMode',
    'personalInitialBalance',
    'personalInitialBalanceDate',
    'personalSavingsAccountOpening',
    'personalSavingsRate',
    'personalMonthlyBudget',
    'personalCategoryBudgets',
    'personalIgnoredDuplicatePairs',
    'personalEnableSmartReserve',
    'personalStartOfMonthDay',
    'personalMandatoryExpenses',
    'personalManualPaidExpenses',
    'personalManualReservedAmount', 
    'pushEnabled', 
    'fcmToken', 
    'showFeedbackTool', 
    'eventTemplate', 
    'shoppingTemplate', 
    'dayStartHour', 
    'dayEndHour', 
    'salaryDates', // Personal salary dates
    'telegramBotToken', // Personal bot settings
    'telegramChatId',
    'telegramApiUrl',
    'telegramState'
];

// Subscribe to both Shared Settings (Family) and User Settings (Member)
export type AppSettingsReadStatus='loading'|'ready'|'stale'|'pending'|'error';
export const subscribeToAppSettings = (familyId: string, userId: string, callback: (settings: AppSettings) => void, onError?: (error: Error)=>void, onReadStatus?: (status:AppSettingsReadStatus,pendingWrites:boolean)=>void) => {
  if (!familyId || !userId) return () => {};

  let sharedSettings: Partial<AppSettings> = {};
  let userSettings: Partial<AppSettings> = {};
  let sharedReady=false,userReady=false;
  // Optional read-only metadata for Family overview; the existing merged settings
  // callback, write ownership and all previous consumers remain unchanged.
  let sharedRead:AppSettingsReadStatus='loading',userRead:AppSettingsReadStatus='loading',sharedPending=false,userPending=false;
  const reportRead=()=>{const states=[sharedRead,userRead];onReadStatus?.(states.includes('error')?'error':states.includes('stale')?'stale':states.includes('pending')?'pending':states.every(status=>status==='ready')?'ready':'loading',sharedPending||userPending);};
  const readStatus=(metadata:{fromCache:boolean;hasPendingWrites:boolean}):AppSettingsReadStatus=>metadata.fromCache?'stale':metadata.hasPendingWrites?'pending':'ready';
  const selectKeys=(value:Record<string,unknown>,personal:boolean)=>Object.fromEntries(Object.entries(value).filter(([key])=>USER_SPECIFIC_KEYS.includes(key as keyof AppSettings)===personal)) as Partial<AppSettings>;

  const mergeAndCallback = () => {
      if(sharedReady&&userReady)callback({ ...sharedSettings, ...userSettings } as AppSettings);
  };

  const unsubShared = onSnapshot(doc(db, 'families', familyId, 'config', 'settings'), {includeMetadataChanges:true}, (doc) => {
    sharedRead=readStatus(doc.metadata);sharedPending=doc.metadata.hasPendingWrites;reportRead();
    if(doc.metadata.fromCache&&!sharedReady)return;
    sharedReady=true;
    sharedSettings=selectKeys(doc.data()??{},false);
    mergeAndCallback();
  },error=>{sharedRead='error';reportRead();sharedReady=false;onError?.(error);});

  const unsubUser = onSnapshot(doc(db, 'families', familyId, 'members', userId, 'config', 'settings'), {includeMetadataChanges:true}, (doc) => {
    userRead=readStatus(doc.metadata);userPending=doc.metadata.hasPendingWrites;reportRead();
    if(doc.metadata.fromCache&&!userReady)return;
    userReady=true;
    userSettings=selectKeys(doc.data()??{},true);
    mergeAndCallback();
  },error=>{userRead='error';reportRead();userReady=false;onError?.(error);});

  return () => {
      unsubShared();
      unsubUser();
  };
};


// Only explicit payment-history settings require an authoritative read. Retain
// generic historical merge semantics and all ordinary setting writes.
const historyFields=['manualPaidExpenses','personalManualPaidExpenses'] as const;
function hasHistorySettings(part:Record<string,unknown>):boolean{
 return historyFields.some(key=>part[key]!==undefined);
}
function assertSettingsHistoryPatch(previous:Record<string,unknown>|undefined,part:Record<string,unknown>,asOfDay:string):void{
 for(const key of historyFields){
  const patch=part[key] as AppSettings['manualPaidExpenses'];
  if(patch===undefined)continue;
  const old=previous?.[key] as AppSettings['manualPaidExpenses'];
  assertNoNewFutureManualMarks(old,patch,asOfDay);
  const billKey=key==='personalManualPaidExpenses'?'personalMandatoryExpenses':'mandatoryExpenses';
  const bills=(previous?.[billKey]??[]) as MandatoryExpense[];
  const next=(part[billKey]??bills) as MandatoryExpense[];
  assertFutureManualRemovalSafe(bills,next,old,patch,[],asOfDay,true);
 }
}
async function commitSettingsHistoryParts(parts:ReadonlyArray<{ref:DocumentReference;part:Record<string,unknown>}>):Promise<void>{
 await runTransaction(db,async t=>{
  const historyParts=parts.filter(({part})=>hasHistorySettings(part));
  const snapshots=await Promise.all(historyParts.map(({ref})=>t.get(ref)));
  const day=currentManualPaymentDay();
  for(let i=0;i<historyParts.length;i++)assertSettingsHistoryPatch(snapshots[i].data(),historyParts[i].part,day);
  for(const {ref,part} of parts)t.set(ref,part,{merge:true});
 });
}
// Save settings splitting them into Shared and User buckets
export const saveAppSettings = async (familyId: string, userId: string, settings: AppSettings) => {
  if (!familyId || !userId) return;

  const sharedPart: any = {};
  const userPart: any = {};

  Object.keys(settings).forEach((key) => {
      const k = key as keyof AppSettings;
      if (USER_SPECIFIC_KEYS.includes(k)) {
          userPart[k] = settings[k];
      } else {
          sharedPart[k] = settings[k];
      }
  });

  if(hasHistorySettings(sharedPart)||hasHistorySettings(userPart)){
    await commitSettingsHistoryParts([
      {ref:doc(db,'families',familyId,'config','settings'),part:sharedPart},
      {ref:doc(db,'families',familyId,'members',userId,'config','settings'),part:userPart}
    ]);
    return;
  }
  const batch = writeBatch(db);
  
  // Update Shared
  const sharedRef = doc(db, 'families', familyId, 'config', 'settings');
  batch.set(sharedRef, sharedPart, { merge: true });

  // Update User
  const userRef = doc(db, 'families', familyId, 'members', userId, 'config', 'settings');
  batch.set(userRef, userPart, { merge: true });

  await batch.commit();
};

/**
 * Commit only changed setting keys. Never resend the entire shared settings
 * document from a potentially stale family member snapshot.
 */
export const saveAppSettingsPatch = async (
  familyId: string, userId: string, changes: Partial<AppSettings>
) => {
  if (!familyId || !userId) throw new Error('Family or user ID is missing');
  const sharedPart: Record<string, unknown> = {};
  const userPart: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    (USER_SPECIFIC_KEYS.includes(key as keyof AppSettings) ? userPart : sharedPart)[key] = value;
  }
  if(hasHistorySettings(sharedPart)||hasHistorySettings(userPart)){
    const parts=[];
    if(Object.keys(sharedPart).length)parts.push({ref:doc(db,'families',familyId,'config','settings'),part:cleanForFirestore(sharedPart)});
    if(Object.keys(userPart).length)parts.push({ref:doc(db,'families',familyId,'members',userId,'config','settings'),part:cleanForFirestore(userPart)});
    await commitSettingsHistoryParts(parts);
    return;
  }
  const batch = writeBatch(db);
  if (Object.keys(sharedPart).length) {
    batch.set(doc(db,'families',familyId,'config','settings'),cleanForFirestore(sharedPart),{merge:true});
  }
  if (Object.keys(userPart).length) {
    batch.set(doc(db,'families',familyId,'members',userId,'config','settings'),cleanForFirestore(userPart),{merge:true});
  }
  if (Object.keys(sharedPart).length || Object.keys(userPart).length) await batch.commit();
};

/** One explicit map-key mutation, with confirmed policy and compare-and-set. */
export async function saveCategoryLimit(
 familyId:string,uid:string,memberId:string,householdPolicy:'family'|'personal',
 scope:CategoryLimitScope,id:string,expected:CategoryLimitEntry,next:number|null
):Promise<void>{
 if(!familyId||!uid||!memberId||!id||auth.currentUser?.uid!==uid||householdPolicy==='personal'&&scope!=='personal'||next!==null&&!validCategoryLimitWrite(next))throw new Error('Неверные параметры лимита или область бюджета.');
 const key=categoryLimitKey(scope);
 const ref=scope==='personal'?doc(db,'families',familyId,'members',uid,'config','settings'):doc(db,'families',familyId,'config','settings');
 await runTransaction(db,async t=>{
  const family=await t.get(doc(db,'families',familyId));
  const profile=await t.get(doc(db,'families',familyId,'members',memberId));
  const current=await t.get(ref);
  const category=next===null?null:await t.get(doc(db,'families',familyId,'categories',id));
  if(category&&!category.exists())throw new Error('Категория уже удалена. Обновите список.');
  if(auth.currentUser?.uid!==uid||!family.exists()||!family.data().members?.includes(uid)||(family.data().budgetPolicy??'family')!==householdPolicy||!profile.exists()||profile.data().userId!==uid)throw new Error('Область бюджета изменилась.');
  assertCategoryLimitUnchanged(current.data()?.[key],id,expected);
  // FieldPath treats ids containing dots literally. Never replace the whole map.
  if(next===null){
   if(expected.exists&&current.exists())t.update(ref,new FieldPath(key,id),deleteField());
  }else if(current.exists())t.update(ref,new FieldPath(key,id),next);
  else t.set(ref,{[key]:{[id]:next}});
 });
}

/**
 * Serialize category deletion against simultaneous scoped category-limit writes.
 * Only one actual household account is allowed; no other member's private reads.
 * Other dependencies are still conservatively checked by the existing caller.
 */
export async function deleteCategoryWithoutLimits(familyId:string,uid:string,memberId:string,expected:Category):Promise<void>{
 if(!familyId||!uid||!memberId||!expected.id||auth.currentUser?.uid!==uid)throw new Error('Область бюджета изменилась.');
 const ref=doc(db,'families',familyId,'categories',expected.id);
 await runTransaction(db,async t=>{
  const family=await t.get(doc(db,'families',familyId));
  if(auth.currentUser?.uid!==uid||!family.exists()||family.data().ownerId!==uid||(family.data().budgetPolicy??'family')!=='family'||!Array.isArray(family.data().members)||family.data().members.length!==1||family.data().members[0]!==uid)throw new Error('Удаление общей категории доступно только владельцу одиночного бюджета.');
  const profile=await t.get(doc(db,'families',familyId,'members',memberId));
  const category=await t.get(ref);
  const shared=await t.get(doc(db,'families',familyId,'config','settings'));
  const personal=await t.get(doc(db,'families',familyId,'members',uid,'config','settings'));
  if(auth.currentUser?.uid!==uid||!profile.exists()||profile.data().userId!==uid||!category.exists())throw new Error('Категория или личный профиль изменились.');
  const stored=category.data();
  if(stored.label!==expected.label||(stored.parentId??null)!==(expected.parentId??null)||(stored.transactionType??null)!==(expected.transactionType??null))throw new Error('Категория изменена в другой сессии.');
  assertCategoryDeletionWithoutLimit(shared.data()?.categoryBudgets,personal.data()?.personalCategoryBudgets,expected.id);
  t.delete(ref);
 });
}

/** Confirm one manual reserve field using the same scope and amount observed by the editor. */
export async function saveManualReserve(
 familyId:string,uid:string,memberId:string,householdPolicy:'family'|'personal',
 scope:ManualReserveScope,expected:unknown,next:number
):Promise<void>{
 if(!familyId||!uid||!memberId||auth.currentUser?.uid!==uid||!['shared','personal'].includes(scope)||householdPolicy==='personal'&&scope!=='personal'||!validManualReserveWrite(next))throw new Error('Неверные параметры резерва или область бюджета.');
 const key=manualReserveKey(scope);
 const ref=scope==='personal'?doc(db,'families',familyId,'members',uid,'config','settings'):doc(db,'families',familyId,'config','settings');
 await runTransaction(db,async t=>{
  const family=await t.get(doc(db,'families',familyId));
  const profile=await t.get(doc(db,'families',familyId,'members',memberId));
  const current=await t.get(ref);
  if(auth.currentUser?.uid!==uid||!family.exists()||!family.data().members?.includes(uid)||(family.data().budgetPolicy??'family')!==householdPolicy||!profile.exists()||profile.data().userId!==uid)throw new Error('Область бюджета изменилась.');
  assertManualReserveUnchanged(current.data()?.[key],expected);
  if(current.exists())t.update(ref,{[key]:next});
  else t.set(ref,{[key]:next});
 });
}

/** Replace one coherent opening map; reject a stale draft. */
export async function saveSavingsAccountOpening(
 familyId:string,uid:string,scope:SavingsAccountScope,
 expected:SavingsAccountOpening|null|undefined,next:SavingsAccountOpening
):Promise<void>{
 if(!familyId||!uid||auth.currentUser?.uid!==uid||!['shared','personal'].includes(scope))throw new Error('Аккаунт или область бюджета изменились');
 assertSavingsAccountOpening(next,budgetTransactionDay(new Date().toISOString())??'');
 const familyRef=doc(db,'families',familyId);
 const key=savingsAccountOpeningKey(scope);
 const ref=scope==='personal'?doc(db,'families',familyId,'members',uid,'config','settings'):doc(db,'families',familyId,'config','settings');
 await runTransaction(db,async t=>{
  const family=await t.get(familyRef);
  if(auth.currentUser?.uid!==uid||!family.exists()||!family.data().members?.includes(uid)||
     (scope==='shared'&&family.data().budgetPolicy==='personal'))throw new Error('Область бюджета изменилась');
  const current=await t.get(ref);
  const stored=current.data()?.[key] as SavingsAccountOpening|null|undefined;
  if(!sameSavingsAccountOpening(stored,expected))throw new Error('Остаток изменён в другой сессии. Загрузите сохранённые значения и повторите.');
  if(current.exists())t.update(ref,{[key]:next});
  else t.set(ref,{[key]:next});
 });
}

/**
 * Atomically store shared mandatory obligations and their linked debt state.
 * Missing debt documents abort the whole commit. No optimistic UI update.
 */
export const commitMandatoryPaymentBundle = async (
  familyId: string,
  userId: string,
  changes: Pick<AppSettings, 'mandatoryExpenses' | 'manualPaidExpenses'>,
  debtChanges: ReadonlyArray<{id: string; changes: Partial<Debt>;expected?:Debt}>,
  expected?:MandatoryPaymentSnapshot
): Promise<void> => {
  if (!familyId || !userId) throw new Error('Family or user ID is missing');
  const uniqueIds = new Set<string>();
  for (const item of debtChanges) {
    if (!item.id || uniqueIds.has(item.id)) throw new Error('Invalid or duplicate debt ID');
    uniqueIds.add(item.id);
  }
  const configRef = doc(db, 'families', familyId, 'config', 'settings');
  await runTransaction(db, async transaction => {
    const debtRefs = debtChanges.map(item => doc(db,'families',familyId,'debts',item.id));
    // Firestore transactions require every read to occur before any write.
    const config = await transaction.get(configRef);
    const existingDebts = await Promise.all(debtRefs.map(ref => transaction.get(ref)));
    const storedExpenses=config.data()?.mandatoryExpenses??[];
    if(!Array.isArray(storedExpenses))throw new Error('Список обязательных платежей повреждён');
    if(expected)assertMandatoryPaymentUnchanged(expected,storedExpenses,config.data()?.manualPaidExpenses);
    const asOfDay=currentManualPaymentDay();
    assertNoNewFutureManualMarks(config.data()?.manualPaidExpenses,changes.manualPaidExpenses,asOfDay);
    assertFutureManualRemovalSafe(storedExpenses,changes.mandatoryExpenses,config.data()?.manualPaidExpenses,changes.manualPaidExpenses,existingDebts.filter(d=>d.exists()).map(d=>({stored:{...d.data(),id:d.id} as Debt,changes:debtChanges.find(c=>c.id===d.id)!.changes})),asOfDay);
    assertDebtLinkHistorySafe(storedExpenses,changes.mandatoryExpenses,config.data()?.manualPaidExpenses,[],changes.manualPaidExpenses);
    for (let i=0; i<existingDebts.length; i++) {
      if (!existingDebts[i].exists()) throw new Error('Связанный долг удалён. Обновите данные и повторите.');
      if(expected||debtChanges[i].expected)assertDebtEditUnchanged(debtChanges[i].expected??null,{...existingDebts[i].data(),id:debtChanges[i].id} as Debt,'Данные долга изменились. Повторите действие.');
      if(expected)assertLinkedAmountBundleSafe(storedExpenses,changes.mandatoryExpenses,config.data()?.manualPaidExpenses,changes.manualPaidExpenses,{...existingDebts[i].data(),id:debtChanges[i].id} as Debt,debtChanges[i].changes,asOfDay);
    }
    const paid=changes.manualPaidExpenses??{};
    if(!expected||Object.keys(paid).length||JSON.stringify(changes.mandatoryExpenses)!==JSON.stringify(expected.mandatoryExpenses))transaction.set(configRef, cleanForFirestore({mandatoryExpenses:changes.mandatoryExpenses,...(Object.keys(paid).length?{manualPaidExpenses:paid}:{})}), {merge: true});
    for (let i=0; i<debtChanges.length; i++) {
      if(Object.keys(debtChanges[i].changes).length)transaction.update(debtRefs[i],cleanForFirestore(debtChanges[i].changes));
    }
  });
};

/** Atomic create/edit of a debt and its reciprocal mandatory-expense link. */
export async function commitDebtEdit(familyId:string,uid:string,personalMemberId:string|undefined,debt:Debt,creating:boolean,expected:Debt|null,expectedSettings?:MandatoryPaymentSnapshot,confirmAmountRepair=false):Promise<void>{
  if(!familyId||!uid||auth.currentUser?.uid!==uid||!debt.id)throw new Error('Семейный профиль недоступен');
  const familyRef=doc(db,'families',familyId);
  const configRef=personalMemberId?doc(db,'families',familyId,'members',uid,'config','settings'):doc(db,'families',familyId,'config','settings');
  const debtRef=doc(db,'families',familyId,'debts',debt.id);
  await runTransaction(db,async tx=>{
    const family=await tx.get(familyRef);
    const data=family.data();
    if(!data?.members?.includes(uid)||(data.budgetPolicy??'family')!==(personalMemberId?'personal':'family'))throw new Error('Режим бюджета изменился. Повторите действие.');
    if(personalMemberId){
      const profile=await tx.get(doc(db,'families',familyId,'members',personalMemberId));
      if(profile.data()?.userId!==uid||debt.memberId!==personalMemberId)throw new Error('Личный долг недоступен');
    }
    const config=await tx.get(configRef);
    const previous=await tx.get(debtRef);
    if(creating?previous.exists():!previous.exists())throw new Error(creating?'Долг уже существует. Обновите список.':'Долг удалён. Обновите список.');
    if(previous.exists()&&(previous.data()?.memberId??null)!==(debt.memberId??null))throw new Error('Владелец долга изменился. Обновите список.');
    if(!creating)assertDebtEditUnchanged(expected,{...previous.data(),id:debt.id} as Debt);
    const field=personalMemberId?'personalMandatoryExpenses':'mandatoryExpenses';
    const stored=config.data()?.[field];
    if(personalMemberId&&!Array.isArray(stored))throw new Error('Личные платежи ещё не перенесены');
    if(stored!==undefined&&!Array.isArray(stored))throw new Error('Список обязательных платежей повреждён');
    const expenses=(stored??[]) as AppSettings['mandatoryExpenses'];
    const paidField=personalMemberId?'personalManualPaidExpenses':'manualPaidExpenses';
    if(expectedSettings)assertMandatoryPaymentUnchanged(expectedSettings,expenses,config.data()?.[paidField]);
    assertLinkedAmountRepairConfirmed(expenses,creating?null:{...previous.data(),id:debt.id} as Debt,debt,confirmAmountRepair);
    const updated=planDebtExpenseLink(expenses,debt);
    assertDebtLinkHistorySafe(projectDebtHistoryLinks(expenses,creating?null:{...previous.data(),id:debt.id} as Debt),projectDebtHistoryLinks(updated,debt),config.data()?.[paidField]);
    if(personalMemberId&&updated.some(e=>e.memberId!==personalMemberId))throw new Error('Обязательный платёж принадлежит другому участнику');
    // Only change the link list; never overwrite concurrently updated payment history.
    if(updated.some((e,i)=>e!==expenses[i]))tx.set(configRef,cleanForFirestore({[field]:updated}),{merge:true});
    if(creating)tx.set(debtRef,cleanForFirestore(debt));
    else tx.update(debtRef,{...cleanForFirestore(debt)});
  });
}

// Legacy support wrapper (deprecated for direct use in components)
export const saveSettings = async (familyId: string, settings: AppSettings) => {
    // This function assumes it receives the FULL settings object but doesn't know the USER ID context for splitting properly if called directly without userId.
    // However, for backward compatibility or when userId is unknown (rare), we might dump to shared. 
    // Ideally, avoid using this export and use saveAppSettings with userId.
    const sharedRef = doc(db, 'families', familyId, 'config', 'settings');
    if(hasHistorySettings(settings as unknown as Record<string,unknown>)){
      await commitSettingsHistoryParts([{ref:sharedRef,part:settings as unknown as Record<string,unknown>}]);
      return;
    }
    await setDoc(sharedRef, settings, { merge: true });
};

export const subscribeToGlobalRules = (callback: (rules: LearnedRule[]) => void) => {
  const q = query(collection(db, 'global_rules'));
  return onSnapshot(q, (snapshot) => {
    const rules = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as LearnedRule));
    callback(rules);
  }, (error) => {
    console.warn("Global rules subscription failed:", error);
    callback([]);
  });
};

export const addGlobalRule = async (rule: LearnedRule) => {
  const ruleId = rule.keyword.toLowerCase().trim().replace(/[\/\s\.]/g, '_');
  try {
      await setDoc(doc(db, 'global_rules', ruleId), rule);
  } catch (e) {
      console.warn("Failed to save global rule:", e);
  }
};

export const createInvitation = async (familyId: string, email: string, memberId: string) => {
    if (!email) return;
    const cleanEmail = email.toLowerCase().trim();
    await setDoc(doc(db, 'invitations', cleanEmail), {
        familyId,
        placeholderMemberId: memberId,
        email: cleanEmail,
        createdAt: new Date().toISOString()
    });
};

/**
 * Create the member profile and its email invitation atomically.
 * No local success state should be shown until the batch is acknowledged.
 */
export const createFamilyMemberWithInvitation = async (
  familyId: string,
  member: FamilyMember,
  existingMembers: readonly FamilyMember[]
): Promise<void> => {
  const prepared = prepareFamilyMemberInvitation(familyId, member, existingMembers);
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'families', familyId, 'members', prepared.member.id),
    cleanForFirestore(prepared.member)
  );
  if (prepared.invitation) {
    batch.set(
      doc(db, 'invitations', prepared.invitation.email),
      { ...prepared.invitation, createdAt: new Date().toISOString() }
    );
  }
  await batch.commit();
};

export const getPendingFamilyInvitation = async (user: FirebaseUser): Promise<{ familyId: string } | null> => {
  if (!user.email||!user.emailVerified) return null;
  const email = user.email.trim().toLowerCase();
  const invitation = await getDoc(doc(db, 'invitations', email));
  if (!invitation.exists()) return null;
  const familyId = invitation.data().familyId;
  if (typeof familyId !== 'string' || !familyId.trim()) {
    throw new Error('Некорректное приглашение в семейное пространство');
  }
  return { familyId: familyId.trim() };
};

export const checkFamilyExists = async (familyId: string): Promise<boolean> => {
    if (!familyId) return false;
    const famRef = doc(db, 'families', familyId);
    const snap = await getDoc(famRef);
    return snap.exists();
};

// Only retry read-only, server-authoritative membership lookups. A family must
// never be synthesized from a failed, cached or stale-owner lookup.
const MEMBERSHIP_READ_TIMEOUT_MS = 8000;
const MEMBERSHIP_BACKOFF_MS = [300, 800] as const;
const assertMembershipActive = (active: () => boolean) => {
  if (!active()) throw new Error('Membership request no longer active');
};
const membershipReadError = (code: string) => Object.assign(new Error('Membership read unavailable'), { code });
async function readMembershipDoc(ref: DocumentReference<DocumentData>, active: () => boolean) {
  for (let attempt = 0; ; attempt++) {
    assertMembershipActive(active);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const snap = await Promise.race([
        getDocFromServer(ref),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(membershipReadError('deadline-exceeded')), MEMBERSHIP_READ_TIMEOUT_MS);
        })
      ]);
      assertMembershipActive(active);
      if (snap.metadata?.fromCache || snap.metadata?.hasPendingWrites) throw membershipReadError('unavailable');
      return snap;
    } catch (error) {
      assertMembershipActive(active);
      const code = (error as {code?: unknown})?.code;
      if (attempt >= MEMBERSHIP_BACKOFF_MS.length || !['unavailable', 'deadline-exceeded', 'aborted'].includes(String(code))) throw error;
    } finally { if (timer !== undefined) clearTimeout(timer); }
    await new Promise<void>(resolve => setTimeout(resolve, MEMBERSHIP_BACKOFF_MS[attempt]));
  }
}

export const getOrInitUserFamily = async (user: FirebaseUser, active: () => boolean = () => true): Promise<string> => {
  assertMembershipActive(active);
  // Diagnostic writes are best effort; a queued write must not hold up the
  // verified membership read. logDebug handles its own errors.
  void logDebug(user, 'getOrInitUserFamily_START', { email: user.email });

  const userRef = doc(db, 'users', user.uid);
  const userSnap = await readMembershipDoc(userRef, active);
  const existingFamilyId = userSnap.exists() ? userSnap.data().familyId as string | undefined : undefined;

  // Do not switch families merely because someone created an invitation.
  // AuthContext asks the signed-in user for explicit consent before joining.

  if (existingFamilyId) return existingFamilyId;

  const defaultFamilyId = user.uid;
  const familyRef = doc(db, 'families', defaultFamilyId);
  const famSnap = await readMembershipDoc(familyRef, active);
  assertMembershipActive(active);
  const batch = writeBatch(db);
  batch.set(userRef, {
    email: user.email,
    familyId: defaultFamilyId,
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString()
  }, { merge: true });
  if (!famSnap.exists()) {
    batch.set(familyRef, { ownerId: user.uid, name: 'Моя семья', createdAt: new Date().toISOString(), members: [user.uid] });
    const newMember: FamilyMember = { id: user.uid, userId: user.uid, name: user.displayName || 'Пользователь', color: '#007AFF', avatar: user.photoURL || undefined, isAdmin: true };
    batch.set(doc(db, 'families', defaultFamilyId, 'members', user.uid), newMember);
    batch.set(doc(db, 'families', defaultFamilyId, 'config', 'settings'), { currency: '₽', familyName: 'Моя семья' });
  }
  assertMembershipActive(active);
  await batch.commit();
  assertMembershipActive(active);
  return defaultFamilyId;
};

export const joinFamily = async (user: FirebaseUser, targetFamilyId: string) => {
  if (!targetFamilyId || !user) throw new Error('ID семьи или пользователь не определены');

  const cleanFamilyId = targetFamilyId.trim();
  await user.reload();
  await user.getIdToken(true);
  const familyRef = doc(db, 'families', cleanFamilyId);
  const userRef = doc(db, 'users', user.uid);

  // Do not silently create a new empty family when a join code is mistyped.
  const familySnap = await getDoc(familyRef);
  if (!familySnap.exists()) throw new Error('Семейное пространство не найдено. Проверьте ID.');

  const cleanEmail = user.email?.toLowerCase().trim();
  const inviteRef = cleanEmail&&user.emailVerified ? doc(db, 'invitations', cleanEmail) : null;
  const inviteSnap = inviteRef ? await getDoc(inviteRef) : null;
  const invitation = inviteSnap?.exists() && inviteSnap.data().familyId === cleanFamilyId
    ? inviteSnap.data() : null;

  // An arbitrary family ID is not an invitation. Existing members may rejoin;
  // new members must have an invitation addressed to their signed-in email.
  const isExistingMember = Array.isArray(familySnap.data().members) &&
    familySnap.data().members.includes(user.uid);
  if (!invitation && !isExistingMember) {
    if(!user.emailVerified)throw new Error('Подтвердите email перед присоединением к семье');
    throw new Error('Для присоединения требуется приглашение на email этого аккаунта.');
  }

  // Reuse the placeholder created when the invitation was issued.
  const memberCandidates:FamilyMember[]=[];
  if(isExistingMember){
    const linked=await getDocs(query(collection(db,'families',cleanFamilyId,'members'),where('userId','==',user.uid)));
    memberCandidates.push(...linked.docs.map(s=>({...s.data(),id:s.id} as FamilyMember)));
  }
  if(invitation){
    if(typeof invitation.placeholderMemberId!=='string'||!invitation.placeholderMemberId)throw new Error('Некорректное приглашение');
    const invited=await getDoc(doc(db,'families',cleanFamilyId,'members',invitation.placeholderMemberId));
    if(invited.exists()&&!memberCandidates.some(m=>m.id===invited.id))memberCandidates.push({...invited.data(),id:invited.id} as FamilyMember);
  }
  const selected=resolveFamilyJoinProfile(memberCandidates,user.uid,invitation?.placeholderMemberId||null);
  const memberId=selected.id;
  const memberRef=doc(db,'families',cleanFamilyId,'members',memberId);
  const batch = writeBatch(db);

  batch.update(familyRef, { members: arrayUnion(user.uid) });
  batch.set(userRef, {
    email: user.email,
    familyId: cleanFamilyId,
    updatedAt: new Date().toISOString()
  }, { merge: true });

  const member: FamilyMember = {
    id: memberId,
    userId: user.uid,
    name: selected.name || user.displayName || 'Участник',
    color: selected.color || '#34C759',
    isAdmin: Boolean(selected.isAdmin || familySnap.data().ownerId===user.uid)
  };
  if (user.photoURL) member.avatar = user.photoURL;
  batch.set(memberRef, member, { merge: true });
  if (invitation && inviteRef) batch.delete(inviteRef);

  try {
    // All membership writes succeed together, or none is applied.
    await batch.commit();
  } catch (e: any) {
    console.error('Family join failed:', e);
    if (e.code === 'permission-denied') {
      throw new Error('Доступ к семье запрещён правилами Firestore. Проверьте приглашение и права доступа.');
    }
    throw e;
  }
};

export const migrateFamilyData = async (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;

    const collectionsToMigrate = [
        'transactions', 'shopping', 'pantry', 'events', 
        'goals', 'members', 'categories', 'rules', 
        'knowledge', 'debts', 'projects', 'loyalty', 'wishlist'
    ];

    const settingsRef = doc(db, 'families', sourceId, 'config', 'settings');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
        await setDoc(doc(db, 'families', targetId, 'config', 'settings'), settingsSnap.data());
    }

    for (const collName of collectionsToMigrate) {
        const sourceColl = collection(db, 'families', sourceId, collName);
        const snapshot = await getDocs(sourceColl);
        
        if (snapshot.empty) continue;

        const docs = snapshot.docs;
        for (let i = 0; i < docs.length; i += 450) {
            const batch = writeBatch(db);
            const chunk = docs.slice(i, i + 450);
            
            chunk.forEach(d => {
                const targetRef = doc(db, 'families', targetId, collName, d.id);
                batch.set(targetRef, d.data());
            });
            
            await batch.commit();
        }
    }
};

/**
 * Recursively cleans an object for Firestore storage:
 * - Replaces NaN or infinite numbers with 0
 * - Strips undefined fields
 * - Converts plain objects and arrays recursively
 */
export const cleanForFirestore = <T = any>(obj: T): T => {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'number') {
    return (Number.isFinite(obj) ? obj : 0) as any;
  }
  if (Array.isArray(obj)) {
    return obj.map(cleanForFirestore) as any;
  }
  if (typeof obj === 'object') {
    const cleaned: any = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value === undefined) continue;
      cleaned[key] = cleanForFirestore(value);
    }
    return cleaned;
  }
  return obj;
};

/**
 * Saving a transaction and its savings-account contribution must use the latest
 * Firestore documents. runTransaction retries if another family member edits
 * the same transaction or savings goal concurrently.
 */
export async function updateSavingsGoalDetails(familyId:string,uid:string,original:SavingsGoal,draft:SavingsGoal,owner?:string){
 if(!familyId||!uid||auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился');
 const ref=doc(db,'families',familyId,'goals',original.id);
 await runTransaction(db,async tx=>{
  if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился');
  const snapshot=await tx.get(ref);
  if(!snapshot.exists())throw new Error('Накопительная цель удалена');
  const server=snapshot.data() as SavingsGoal;
  if(owner&&server.memberId!==owner)throw new Error('Цель принадлежит другому участнику');
  tx.update(ref,savingsGoalDetailsPatch(original,draft,server));
 });
}

/** Dedicated link-only mutation. Query is a preflight membership/catalog check;
 * web Firestore cannot transactionally query a collection. Reread all known debt
 * docs and the entire authoritative config in the transaction. Canonical app
 * link writers update that config atomically; arbitrary rogue-client phantoms
 * cannot be proved absent, so unsupported legacy graph shapes stay blocked. */
export async function commitExplicitPaymentLinkEdit(input:{
 familyId:string;uid:string;ownerId:string;householdPersonal:boolean;source:Transaction;expectedSettings:MandatoryPaymentSnapshot;expectedDebts:readonly Debt[];plan:ExplicitPaymentLinkPlan;
},assertScope:()=>void):Promise<void>{
 const {familyId,uid,ownerId,householdPersonal,source,expectedSettings,expectedDebts,plan}=input;
 const check=()=>{assertScope();if(auth.currentUser?.uid!==uid||!familyId||!ownerId||source.memberId!==ownerId)throw new Error('Профиль изменился. Откройте операцию заново.');};
 check();
 if(expectedDebts.length>100)throw new Error('Список долгов слишком велик для безопасной сверки.');
 const debtsCollection=collection(db,'families',familyId,'debts');
 const readable=householdPersonal?query(debtsCollection,where('memberId','==',ownerId),limit(101)):query(debtsCollection,limit(101));
 const complete=await getDocsFromServer(readable);check();
 if(complete.size>100)throw new Error('Список долгов слишком велик для безопасной сверки.');
 const serverDebts=complete.docs.map(row=>({...row.data(),id:row.id} as Debt));
 assertExplicitLinkCatalogUnchanged(expectedDebts,serverDebts);
 const familyRef=doc(db,'families',familyId),memberRef=doc(db,'families',familyId,'members',ownerId);
 const configRef=householdPersonal?doc(db,'families',familyId,'members',uid,'config','settings'):doc(db,'families',familyId,'config','settings');
 const sourceRef=doc(db,'families',familyId,'transactions',source.id);
 const billField=householdPersonal?'personalMandatoryExpenses':'mandatoryExpenses',markField=householdPersonal?'personalManualPaidExpenses':'manualPaidExpenses';
 await runTransaction(db,async transaction=>{
  check();
  const [family,member,config,saved,...debtSnapshots]=await Promise.all([
    transaction.get(familyRef),transaction.get(memberRef),transaction.get(configRef),transaction.get(sourceRef),
    ...serverDebts.map(debt=>transaction.get(doc(debtsCollection,debt.id)))
  ]);
  check();
  const policy=family.data()?.budgetPolicy??'family';
  if(!family.exists()||!family.data()?.members?.includes(uid)||policy!==(householdPersonal?'personal':'family')||!member.exists()||member.data()?.userId!==uid||!saved.exists())throw new Error('Профиль или операция недоступны.');
  const current={...saved.data(),id:saved.id} as Transaction;
  assertExplicitLinkSourceUnchanged(source,current);
  const storedBills=config.data()?.[billField],history=config.data()?.[markField];
  if(!Array.isArray(storedBills))throw new Error('Каталог обязательств недоступен.');
  assertMandatoryPaymentUnchanged(expectedSettings,storedBills,history);
  if(debtSnapshots.some(row=>!row.exists()))throw new Error('Список долгов изменился. Откройте операцию заново.');
  const actualDebts=debtSnapshots.map(row=>({...row.data(),id:row.id} as Debt));
  assertExplicitLinkCatalogUnchanged(expectedDebts,actualDebts);
  const verified=planExplicitPaymentLinkEdit({source:current,targetBillId:plan.next?.billId??null,bills:storedBills,debts:actualDebts,manualPaidExpenses:history,ownerId,asOfDay:budgetTransactionDay(new Date().toISOString())??''});
  if(JSON.stringify(verified)!==JSON.stringify(plan))throw new Error('Назначение операции изменилось. Подтвердите его заново.');
  check();
  transaction.update(sourceRef,{linkedExpenseId:verified.patch.linkedExpenseId??deleteField(),linkedDebtId:verified.patch.linkedDebtId??deleteField()});
 });
 check();
 const verified=await getDocFromServer(sourceRef);check();
 if(!verified.exists())throw new Error('Результат сохранения не подтверждён. Проверьте историю операций.');
 const actual={...verified.data(),id:verified.id} as Transaction;
 // Verify all original fields except the two intentionally changed links.
 const expectedAfter={...source,linkedExpenseId:plan.patch.linkedExpenseId??undefined,linkedDebtId:plan.patch.linkedDebtId??undefined};
 try{assertExplicitLinkSourceUnchanged(expectedAfter,actual);}catch{throw new Error('Изменение отправлено, но результат сверки изменился. Проверьте историю операций.');}
}

export const saveTransactionWithGoal = async (
  familyId: string, transaction: Transaction, isEdit: boolean, goal?: SavingsGoal, idempotentInternalImport=false,editIntent?:TransactionEditIntent,editAuth?:{scope:TransactionEditScope;assertCurrent:()=>void;allowNewGoal?:boolean}
) => {
  if (!familyId) throw new Error('No family ID');
  const txRef=doc(db,'families',familyId,'transactions',transaction.id);
  if(idempotentInternalImport&&(isEdit||!transaction.savingsAccountScope||!/^alfa_[a-f0-9]{40}$/.test(transaction.id)))throw new Error('Некорректный внутренний импорт');
  const guardEdit=()=>{if(editAuth){editAuth.assertCurrent();if(auth.currentUser?.uid!==editAuth.scope.uid)throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);}};
  guardEdit();
  return runTransaction(db,async tx=>{
    guardEdit();
    const saved=await tx.get(txRef);
    if(idempotentInternalImport&&saved.exists()){
      assertAlfaSavedOwner(saved.data(),transaction.memberId);
      if(saved.data().savingsAccountScope!==transaction.savingsAccountScope)throw new Error('Операция уже сохранена с другим назначением; требуется сверка');
      return false;
    }
    if(isEdit && !saved.exists())throw new Error('Операция была удалена другим пользователем');
    if(!isEdit && saved.exists())throw new Error('Операция уже существует');
    const previous=saved.exists()?{...saved.data(),id:saved.id} as Transaction:null;
    if(editAuth){
      assertValidEditedTransaction(transaction);
      if(!previous&&transaction.userId!==undefined&&transaction.userId!==editAuth.scope.uid)throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);
        const scope=editAuth.scope;
        const ids=[...new Set([scope.actorMemberId,(previous??transaction).memberId,transaction.memberId])];
        if(ids.some(id=>typeof id!=='string'||!id||id.length>1500||id.includes('/')||id==='.'||id==='..'))throw new Error(TRANSACTION_EDIT_OWNER_UNAVAILABLE);
        const [familySnap,...profileSnaps]=await Promise.all([tx.get(doc(db,'families',familyId)),...ids.map(id=>tx.get(doc(db,'families',familyId,'members',id)))]);
        const profiles=new Map(profileSnaps.map((snap,i)=>[ids[i],snap.exists()?snap.data():undefined]));
        guardEdit();assertTransactionEditScope(scope,auth.currentUser?.uid,familySnap.data(),profiles.get(scope.actorMemberId),previous??transaction,transaction,profiles);
      }
    let subcategoryEdit:ReturnType<typeof planEditedSubcategory>={kind:'preserve'};
    if(isEdit&&previous){
      if(!editIntent)throw new Error(LEGACY_TRANSACTION_EDIT);
      assertTransactionEditUnchanged(editIntent.expected,previous);
      assertValidEditedTransaction(transaction);
      assertOrdinaryEditKeepsExplicitLinks(previous,transaction);
      if(previous.userId!==transaction.userId)throw new Error(LEGACY_TRANSACTION_EDIT);
      if(previous.memberId!==transaction.memberId&&(previous.linkedExpenseId||previous.linkedDebtId||previous.linkedGoalId))throw new Error('Владелец связанной операции не может быть изменён без сверки.');
      const catalog:Category[]=[];
      if(editIntent.subcategoryTouched){
        let id:string|undefined=transaction.category;const seen=new Set<string>();
        while(id){
          if(typeof id!=='string'||id.length>1500||id.includes('/')||id==='.'||id==='..'||seen.has(id)||seen.size>=16)throw new Error('Категория операции изменилась. Выберите её заново.');
          seen.add(id);const category=await tx.get(doc(db,'families',familyId,'categories',id));
          if(!category.exists()||typeof category.data().label!=='string'||!category.data().label.trim())throw new Error('Категория операции изменилась. Выберите её заново.');
          const value={...category.data(),id:category.id} as Category;catalog.push(value);id=value.parentId;
        }
      }
      subcategoryEdit=planEditedSubcategory(previous,transaction,editIntent.subcategoryTouched,catalog,editIntent.categoryChoice);
      guardEdit();
    }
    assertSavingsTransferWrite(previous,transaction);
    if(transaction.savingsAccountScope!==undefined){
      const uid=auth.currentUser?.uid;
      if(!uid)throw new Error('Аккаунт изменился');
      const scope=transaction.savingsAccountScope;
      const configRef=scope==='personal'?doc(db,'families',familyId,'members',uid,'config','settings'):doc(db,'families',familyId,'config','settings');
      const [familySnap,memberSnap,configSnap]=await Promise.all([
        tx.get(doc(db,'families',familyId)),
        tx.get(doc(db,'families',familyId,'members',transaction.memberId)),
        tx.get(configRef)
      ]);
      const household=familySnap.data(),ownerUid=memberSnap.data()?.userId;
      if(auth.currentUser?.uid!==uid||!household?.members?.includes(uid)||!ownerUid||!household.members.includes(ownerUid)||
         (scope==='personal'&&ownerUid!==uid)||(scope==='shared'&&household.budgetPolicy==='personal'))
        throw new Error('Накопительный счёт недоступен');
      assertSavingsTransferOpening(transaction,configSnap.data()?.[savingsAccountOpeningKey(scope)],budgetTransactionDay(new Date().toISOString())??'');
    }
    if(transaction.externalSavingsConfirmed===true&&(previous?.externalSavingsConfirmed!==true||previous.linkedGoalId||transaction.linkedGoalId))throw new Error('Подтвердите внешний перевод в настройках семьи.');
    const before=savingsContributionKopecks(previous);
    const after=savingsContributionKopecks(transaction);
    const exactMoney=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&Number.isSafeInteger(Math.round(value*100))&&Math.abs(value*100-Math.round(value*100))<=0.000001;
    if(editAuth){
      for(const row of [previous,transaction]){
        if(!row||(!isGoalSavingsTransfer(row)&&!row.linkedGoalId))continue;
        if(!isGoalSavingsTransfer(row)||!exactMoney(row.amount)||row.amount<=0||Math.round(row.amount*100)<1||!['income','expense'].includes(row.type))
          throw new Error('Некорректная сумма или связь перевода. Сначала выполните сверку.');
        const id=row.linkedGoalId;
        if(typeof id!=='string'||!id||id.length>1500||id.includes('/')||id==='.'||id==='..')
          throw new Error('Перевод не привязан к накопительной цели. Сначала выполните сверку.');
      }
    }
    const previousGoalId=previous?.linkedGoalId || (!editAuth&&before!==0?goal?.id:undefined);
    const nextGoalId=transaction.linkedGoalId || (!editAuth&&after!==0?goal?.id:undefined);
    if(before!==0&&!previousGoalId)throw new Error('Не удалось определить накопительную цель предыдущей операции');
    if(after!==0&&!nextGoalId)throw new Error('Для перевода в накопления необходимо выбрать цель');
    const adjustments=new Map<string,number>();
    if(previousGoalId&&before)adjustments.set(previousGoalId,-before);
    if(nextGoalId&&after)adjustments.set(nextGoalId,(adjustments.get(nextGoalId)||0)+after);
    const goalSnapshots=await Promise.all([...adjustments.keys()].map(async goalId=>{
      const ref=doc(db,'families',familyId,'goals',goalId);
      return {goalId,ref,snapshot:await tx.get(ref)};
    }));
    guardEdit();
    // A prior goal missing from the authoritative snapshot is a conflict, not
    // permission to recreate it from stale editor state (including zero delta).
    if(isEdit&&previous?.linkedGoalId&&goalSnapshots.some(item=>item.goalId===previous.linkedGoalId&&!item.snapshot.exists()))throw new Error('Накопительная цель удалена другим пользователем');
    for(const {goalId,ref,snapshot} of goalSnapshots){
      const delta=adjustments.get(goalId)!;
      if(editAuth){
        const scope=editAuth.scope;
        const isNew=editAuth.allowNewGoal&&nextGoalId===goalId&&goalId!==previousGoalId&&goal?.id===goalId;
        if(!Number.isSafeInteger(delta))throw new Error('Некорректный остаток накопительной цели. Сохранение отменено.');
        if(snapshot.exists()){
          if(isNew)throw new Error('Накопительная цель уже существует. Откройте операцию заново.');
          const actual=snapshot.data() as SavingsGoal;
          if(scope.displayScope==='own'&&actual.memberId!==scope.actorMemberId)
            throw new Error('Накопительная цель недоступна в текущем режиме. Сначала выполните сверку.');
          if(!exactMoney(actual.currentAmount)||actual.currentAmount<0||!Number.isSafeInteger(Math.round(actual.currentAmount*100)+delta))
            throw new Error('Некорректный остаток накопительной цели. Сохранение отменено.');
        }else{
          if(!isNew||!goal)throw new Error('Накопительная цель удалена другим пользователем');
          if(scope.displayScope==='own'&&goal.memberId!==scope.actorMemberId)
            throw new Error('Накопительная цель недоступна в текущем режиме. Сначала выполните сверку.');
          if(!exactMoney(goal.currentAmount)||goal.currentAmount<0)
            throw new Error('Некорректный остаток накопительной цели. Сохранение отменено.');
        }
      }
      if(delta===0)continue;
      if(!snapshot.exists()){
        if(!goal||goal.id!==goalId||delta<0)throw new Error('Накопительная цель удалена другим пользователем');
        tx.set(ref,cleanForFirestore({...goal,currentAmount:nextSavingsGoalAmount(0,0,delta)}));
      }else{
        const current=snapshot.data() as SavingsGoal;
        tx.update(ref,{currentAmount:nextSavingsGoalAmount(current.currentAmount,0,delta)});
      }
    }
    if(isEdit){
      const {id:_id,subcategory:_subcategory,...updates}=transaction;
      // Omitted fields and untouched legacy subcategory stay unchanged. Only a
      // confirmed explicit catalog choice may set/remove subcategory metadata.
      tx.update(txRef,{...cleanForFirestore(updates),...(subcategoryEdit.kind==='set'?{subcategory:subcategoryEdit.value}:subcategoryEdit.kind==='delete'?{subcategory:deleteField()}:{}),...(!transaction.linkedGoalId&&previous?.linkedGoalId?{linkedGoalId:deleteField()}:{}),...(transaction.externalSavingsConfirmed!==true&&previous?.externalSavingsConfirmed===true?{externalSavingsConfirmed:deleteField()}:{})});
    }else tx.set(txRef,cleanForFirestore(transaction));
    guardEdit();
    return true;
  });
};

/** User-facing editor: exact snapshot compare with actual profile/scope and
 * the existing atomic goal transaction. The low-level persistence fixture
 * exercises the same compare-and-set without an authenticated UI. */
export async function saveOrdinaryTransactionEdit(familyId:string,transaction:Transaction,intent:TransactionEditIntent,scope:TransactionEditScope,assertCurrent:()=>void,goal?:SavingsGoal,allowNewGoal=false){
  assertCurrent();
  if(intent.subcategoryTouched&&!intent.categoryChoice)throw new Error('Категория операции изменилась. Выберите её заново.');
  await saveTransactionWithGoal(familyId,transaction,true,goal,false,intent,{scope,assertCurrent,allowNewGoal});
  try{assertCurrent();if(auth.currentUser?.uid!==scope.uid)throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);}
  catch{throw new Error(TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE);}
}



/** Scoped manual creation (including quick add/repeat). Bank imports retain
 * their original idempotent API and are never routed through this entry point. */
export async function saveOrdinaryTransactionAdd(familyId:string,transaction:Transaction,scope:TransactionEditScope,assertCurrent:()=>void,goal?:SavingsGoal,allowNewGoal=false){
  assertCurrent();
  await saveTransactionWithGoal(familyId,transaction,false,goal,false,undefined,{scope,assertCurrent,allowNewGoal});
  try{assertCurrent();if(auth.currentUser?.uid!==scope.uid)throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);}
  catch{throw new Error(TRANSACTION_EDIT_CONFIRMED_OLD_SCOPE);}
}

/**
 * Remove a transaction and reverse its saved contribution atomically,
 * preventing another family member's recent savings deposit from being lost.
 */
export const deleteTransactionWithGoal = async (
  familyId: string,transactionId: string,_legacyGoal?: SavingsGoal,
  confirmation?: {expected:TransactionEditSnapshot;scope:TransactionEditScope;assertCurrent:()=>void}
) => {
  if(!familyId)throw new Error('No family ID');
  const guard=()=>{
    if(!confirmation)return;
    confirmation.assertCurrent();
    if(auth.currentUser?.uid!==confirmation.scope.uid)throw new Error(TRANSACTION_EDIT_SCOPE_CHANGED);
  };
  guard();
  const txRef=doc(db,'families',familyId,'transactions',transactionId);
  return runTransaction(db,async tx=>{
    guard();
    const saved=await tx.get(txRef);
    guard();
    // An acknowledged absence is idempotent: never reverse a goal twice.
    if(!saved.exists())return false;
    const previous={...saved.data(),id:saved.id} as Transaction;
    if(confirmation){
      const {expected,scope}=confirmation;
      // Exact content, not just amount or the current listener's version. Keep
      // previously removable legacy rows removable if their content is unchanged.
      if(expected.id!==previous.id || captureTransactionEditSnapshot(previous).fingerprint!==expected.fingerprint)
        throw new Error(STALE_TRANSACTION_EDIT);
      const ids=[...new Set([scope.actorMemberId,previous.memberId])];
      if(ids.some(id=>typeof id!=='string'||!id||id.length>1500||id.includes('/')||id==='.'||id==='..'))throw new Error(TRANSACTION_EDIT_OWNER_UNAVAILABLE);
      const [familySnap,...members]=await Promise.all([tx.get(doc(db,'families',familyId)),...ids.map(id=>tx.get(doc(db,'families',familyId,'members',id)))]);
      const profiles=new Map(ids.map((id,i)=>[id,members[i].data()]));
      guard();assertTransactionEditScope(scope,auth.currentUser?.uid,familySnap.data(),profiles.get(scope.actorMemberId),previous,previous,profiles);
    }
    // A heuristic match detects risky legacy rows, not their destination.
    // Never use a caller's inferred/first goal to reverse a historical payment.
    if(isGoalSavingsTransfer(previous)||previous.linkedGoalId){
      const goalId=previous.linkedGoalId;
      if(typeof goalId!=='string'||!goalId||goalId.length>1500||goalId.includes('/')||goalId==='.'||goalId==='..')
        throw new Error('Нельзя удалить перевод без привязанной накопительной цели');
      const exactMoney=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&Number.isSafeInteger(Math.round(value*100))&&Math.abs(value*100-Math.round(value*100))<=0.000001;
      if(!isGoalSavingsTransfer(previous)||!exactMoney(previous.amount)||previous.amount<=0||Math.round(previous.amount*100)<1||!['income','expense'].includes(previous.type))
        throw new Error('Некорректная сумма или связь перевода. Сначала выполните сверку.');
      const before=savingsContributionKopecks(previous);
      const goalRef=doc(db,'families',familyId,'goals',goalId),goalSnap=await tx.get(goalRef);
      guard();
      if(!goalSnap.exists())throw new Error('Накопительная цель не найдена: удаление отменено');
      const serverGoal=goalSnap.data() as SavingsGoal;
      if(confirmation?.scope.displayScope==='own'&&serverGoal.memberId!==confirmation.scope.actorMemberId)
        throw new Error('Накопительная цель недоступна в текущем режиме. Сначала выполните сверку.');
      if(!exactMoney(serverGoal.currentAmount)||serverGoal.currentAmount<0||!Number.isSafeInteger(Math.round(serverGoal.currentAmount*100)-before))
        throw new Error('Некорректный остаток накопительной цели. Удаление отменено.');
      // Existing goal accounting clamps a negative result to zero. Preserve
      // that established rule; never clamp or coerce malformed evidence.
      tx.update(goalRef,{currentAmount:nextSavingsGoalAmount(serverGoal.currentAmount,before,0)});
    }
    guard();
    tx.delete(txRef);
    return true;
  });
};

/**
 * Apply a relative shopping amount change against the latest server document.
 * Firestore retries the transaction if another family member changed it meanwhile.
 */
export const adjustShoppingAmount = async (
  familyId: string,
  itemId: string,
  delta: number,
  minimum = 1
): Promise<string> => {
  if (!familyId || !itemId) throw new Error('No family or shopping item ID');
  return runTransaction(db, async transaction => {
    const ref = doc(db, 'families', familyId, 'shopping', itemId);
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('Shopping item no longer exists');
    const amount = nextShoppingAmount(snapshot.data().amount, delta, minimum);
    transaction.update(ref, { amount });
    return amount;
  });
};

/** Acknowledge one intended status, preserving every unrelated field and guarding stale/duplicate actions. */
export const setShoppingCompletion=async(familyId:string,uid:string,expected:ShoppingItem,target:boolean)=>{
 if(!familyId||!uid||auth.currentUser?.uid!==uid||!expected.id)throw new Error('Семейный аккаунт недоступен');
 const ref=doc(db,'families',familyId,'shopping',expected.id),stamp=Date.now();
 return runTransaction(db,async tx=>{
  if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился');
  const snap=await tx.get(ref);
  if(!snap.exists())throw new Error('Товар больше недоступен.');
  const current={...snap.data(),id:snap.id} as ShoppingItem;
  const plan=planShoppingCompletion(current,expected,target,stamp);
  if(plan.changed)tx.update(ref,{completed:plan.completed,completedAt:plan.completedAt});
  return {...plan,item:{...current,completed:plan.completed,completedAt:plan.completedAt}};
 });
};

/** CAS only on intentionally edited fields; never overwrite completion, note, owner or unrelated quantity. */
export const saveShoppingEdit=async(familyId:string,uid:string,expected:ShoppingItem,proposed:ShoppingItem)=>{
 if(!familyId||!uid||auth.currentUser?.uid!==uid||!expected.id)throw new Error('Семейный аккаунт недоступен');
 const ref=doc(db,'families',familyId,'shopping',expected.id);
 return runTransaction(db,async tx=>{
  if(auth.currentUser?.uid!==uid)throw new Error('Аккаунт изменился');
  const snap=await tx.get(ref);if(!snap.exists())throw new Error('Товар больше недоступен.');
  const current={...snap.data(),id:snap.id} as ShoppingItem,patch=planShoppingEdit(current,expected,proposed);
  if(Object.keys(patch).length)tx.update(ref,patch);return {...current,...patch};
 });
};

/** Move an item into the pantry atomically, avoiding duplicate or lost items on failure. */
export const moveShoppingToPantry = async (
  familyId: string, shoppingId: string, pantryItem: PantryItem
): Promise<void> => {
  if (!familyId || !shoppingId) throw new Error('Семья или товар не найдены');
  const shoppingRef = doc(db, 'families', familyId, 'shopping', shoppingId);
  const pantryRef = doc(db, 'families', familyId, 'pantry', pantryItem.id);
  await runTransaction(db, async tx => {
    const [shoppingSnap, pantrySnap] = await Promise.all([
      tx.get(shoppingRef), tx.get(pantryRef)
    ]);
    if (pantrySnap.exists()) throw new Error('Запись кладовой уже существует');
    const actual = preparePantryMove(
      shoppingSnap.exists() ? { ...shoppingSnap.data(), id: shoppingSnap.id } as ShoppingItem : null,
      pantryItem
    );
    tx.set(pantryRef, cleanForFirestore(actual));
    tx.delete(shoppingRef);
  });
};

export const addItem = async (familyId: string, collectionName: string, item: any) => {
  if (!familyId) throw new Error("No family ID");
  const id = item.id || generateUniqueId();
  const cleanItem = cleanForFirestore(item);
  const savedItem = { ...cleanItem, id };
  await setDoc(doc(db, 'families', familyId, collectionName, id), savedItem);
  return savedItem;
};

/**
 * Restore missing built-in merchant categories without ever replacing an
 * existing family's customized category document. Safe under concurrent tabs.
 */
export const createCategoriesIfMissing = async (familyId: string, categories: Category[]): Promise<number> => {
  if (!familyId || categories.length === 0) return 0;
  let created = 0;
  // Keep Firestore traffic bounded on initial login.
  for (let i = 0; i < categories.length; i += 5) {
    const batch = categories.slice(i, i + 5);
    const results = await Promise.all(batch.map(category =>
      runTransaction(db, async tx => {
        const ref = doc(db, 'families', familyId, 'categories', category.id);
        const snapshot = await tx.get(ref);
        if (snapshot.exists()) return false;
        tx.set(ref, cleanForFirestore(category));
        return true;
      })
    ));
    created += results.filter(Boolean).length;
  }
  return created;
};

/** Recompute shopping additions against current known matching documents.
 * Reject changed identity, deletion or purchase state rather than restoring stale data.
 * Concurrent creation without a known matching ID is a separate identity problem.
 */
export const saveShoppingMerge = async (
  familyId: string,
  observed: readonly ShoppingItem[],
  incoming: Parameters<typeof mergeOrRestoreShoppingItems>[1],
  memberId: string
): Promise<ReturnType<typeof mergeOrRestoreShoppingItems>> => {
  if (!familyId) throw new Error('No family ID');
  const intents = incoming.filter(item => item.title.trim()).map(item => ({ ...item, id: generateUniqueId() }));
  const candidates = [...new Map(observed.filter(item => intents.some(intent => sameShoppingProduct(item,intent))).map(item => [item.id,item])).values()];
  if (candidates.length + intents.length > 400) throw new Error('Слишком много товаров для одной операции (максимум 400)');
  if (!intents.length) return mergeOrRestoreShoppingItems([],[],memberId);
  return runTransaction(db, async tx => {
    const current = await Promise.all(candidates.map(async item => {
      const snap = await tx.get(doc(db,'families',familyId,'shopping',item.id));
      if (!snap.exists()) throw new Error('Список покупок изменился. Повторите добавление.');
      const latest = { ...snap.data(), id: snap.id } as ShoppingItem;
      if (!sameShoppingProduct(item,latest) || Boolean(item.completed) !== Boolean(latest.completed) || (item.completed && item.completedAt !== latest.completedAt)) {
        throw new Error('Список покупок изменился. Повторите добавление.');
      }
      return latest;
    }));
    const result = mergeOrRestoreShoppingItems(current,intents,memberId);
    const newRefs = result.itemsToAddInDb.map(item => doc(db,'families',familyId,'shopping',item.id));
    const newSnapshots = await Promise.all(newRefs.map(ref => tx.get(ref)));
    if (newSnapshots.some(snap => snap.exists())) throw new Error('Идентификатор товара уже существует. Повторите добавление.');
    for (const item of result.itemsToUpdateInDb) {
      tx.update(doc(db,'families',familyId,'shopping',item.id), { ...cleanForFirestore(item) });
    }
    result.itemsToAddInDb.forEach((item,index) => tx.set(newRefs[index], cleanForFirestore(item)));
    return result;
  });
};

export const addItemsBatch = async (familyId: string, collectionName: string, items: any[]) => {
  if (!familyId || items.length === 0) return [];
  if(collectionName==='transactions'&&items.some(item=>item.savingsAccountScope!==undefined))throw new Error('Внутренние переводы требуют отдельной подтверждённой записи');
  const chunkSize = 400;
  const savedItems: any[] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach(item => {
      const id = item.id || generateUniqueId();
      const docRef = doc(db, 'families', familyId, collectionName, id);
      const cleanItem = cleanForFirestore(item);
      const saved = { ...cleanItem, id };
      savedItems.push(saved);
      batch.set(docRef, saved);
    });
    await batch.commit();
  }
  return savedItems;
};

/**
 * Firestore transactions provide atomic create-if-absent semantics for AlfaSync.
 * A retry never overwrites a previously categorized transaction.
 * Each document is committed independently so a partial failure can be retried.
 */
export const addAlfaItemsIdempotent = async (familyId: string, items: Transaction[]): Promise<Transaction[]> => {
  if (!familyId) throw new Error('No family ID');
  const created: Transaction[] = [];
  if(items.some(item=>item.savingsAccountScope!==undefined))throw new Error('Внутренние переводы требуют отдельного подтверждённого импорта');
  for (const item of items) {
    if (!/^alfa_[a-f0-9]{40}$/.test(item.id)) throw new Error('Invalid Alfa transaction ID');
    const ref = doc(db, 'families', familyId, 'transactions', item.id);
    const wasCreated = await runTransaction(db, async tx => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        assertAlfaSavedOwner(existing.data(),item.memberId);
        return false;
      }
      tx.set(ref, cleanForFirestore(item));
      return true;
    });
    if (wasCreated) created.push(item);
  }
  return created;
};

/**
 * Import one savings transaction and apply its effect to the latest savings
 * account in the SAME Firestore transaction. Import retries are idempotent.
 * The caller must explicitly resolve/choose a goal, never infer a goal from
 * a stale local balance at commit time.
 */
export const addImportedSavingsItemIdempotent = async (
  familyId: string, item: Transaction, goal: SavingsGoal
): Promise<boolean> => {
  if(!familyId || !item.id || !goal?.id)throw new Error('Не указана семья, операция или накопительная цель');
  if(item.savingsAccountScope!==undefined||item.linkedGoalId!==goal.id||item.externalSavingsConfirmed===true||!item.memberId||goal.memberId!==item.memberId)throw new Error('Накопительная цель операции не совпадает с выбранной или принадлежит другому участнику');
  const txRef=doc(db,'families',familyId,'transactions',item.id);
  const goalRef=doc(db,'families',familyId,'goals',goal.id);
  return runTransaction(db,async transaction=>{
    const [existing,savedGoal]=await Promise.all([transaction.get(txRef),transaction.get(goalRef)]);
    if(existing.exists()){
      assertAlfaSavedOwner(existing.data(),item.memberId);
      return false;
    }
    const completeItem={...item,linkedGoalId:goal.id};
    const contribution=savingsContributionKopecks(completeItem);
    if(!contribution)throw new Error('Операция не является переводом в накопления');
    if(!savedGoal.exists())throw new Error('Накопительная цель удалена. Импорт перевода отменён.');
    const current=savedGoal.data() as SavingsGoal;
    if(current.memberId!==item.memberId)throw new Error('Владелец накопительной цели изменился. Повторите проверку.');
    transaction.update(goalRef,{
      currentAmount:nextSavingsGoalAmount(current.currentAmount,0,contribution)
    });
    transaction.set(txRef,cleanForFirestore(completeItem));
    return true;
  });
};

/** Verify an all-duplicate statement against the server before acknowledging cleanup. */
export const areAlfaItemsSavedOnServer = async (familyId: string, ids: string[], memberId: string): Promise<boolean> => {
  if (!familyId) return false;
  return verifyAlfaSavedRows(ids,memberId,async chunk=>{
    const snapshots=await Promise.all(chunk.map(id=>
      getDocFromServer(doc(db,'families',familyId,'transactions',id))
    ));
    return snapshots.map(snapshot=>snapshot.exists()?snapshot.data():undefined);
  });
};

export const updateItem = async (familyId: string, collectionName: string, id: string, updates: any) => {
  if (!familyId) return;
  const docRef = doc(db, 'families', familyId, collectionName, id);
  const cleanUpdates = cleanForFirestore(updates);
  await updateDoc(docRef, cleanUpdates);
};

/** Synchronize only the email field of the currently bound member; never rename or rebind. */
export async function syncOwnMemberEmail(familyId:string,memberId:string,uid:string,email:string):Promise<void>{
 if(!familyId||!memberId||!uid||!email||auth.currentUser?.uid!==uid||auth.currentUser.email!==email)throw new Error('Аккаунт изменился');
 const ref=doc(db,'families',familyId,'members',memberId);
 await runTransaction(db,async tx=>{
   if(auth.currentUser?.uid!==uid||auth.currentUser.email!==email)throw new Error('Аккаунт изменился');
   const snap=await tx.get(ref);
   if(!snap.exists()||snap.data().userId!==uid)throw new Error('Привязка участника изменилась');
   if(snap.data().email!==email)tx.update(ref,{email});
 });
}

export const updateItemsBatch = async (familyId: string, collectionName: string, items: any[]) => {
    if (!familyId || items.length === 0) return;
    const chunkSize = 450;
    for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        chunk.forEach(item => {
            const docRef = doc(db, 'families', familyId, collectionName, item.id);
            const cleanItem = cleanForFirestore(item);
            batch.set(docRef, cleanItem, { merge: true });
        });
        await batch.commit();
    }
};

export const deleteItem = async (familyId: string, collectionName: string, id: string) => {
  if (!familyId) return;
  await deleteDoc(doc(db, 'families', familyId, collectionName, id));
};

export const deleteItemsBatch = async (familyId: string, collectionName: string, ids: string[]) => {
  if (!familyId || ids.length === 0) return;
  const chunkSize = 450; 
  for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach(id => {
          const ref = doc(db, 'families', familyId, collectionName, id);
          batch.delete(ref);
      });
      await batch.commit();
  }
};

/** Exact confirmed maintenance selection, never an unscoped batch. */
export async function commitBulkTransactionDeletion(familyId:string,plan:BulkDeletePlan,assertCurrent:()=>void):Promise<number>{
  assertBulkDeletePlan(plan);
  if(!familyId||familyId!==plan.scope.familyId||auth.currentUser?.uid!==plan.scope.uid)throw Error(BULK_DELETE_SCOPE);
  assertCurrent();
  return runTransaction(db,async tx=>{
    assertCurrent();if(auth.currentUser?.uid!==plan.scope.uid)throw Error(BULK_DELETE_SCOPE);
    const ownerIds=bulkDeleteOwnerIds(plan);
    const [familySnap,...profiles]=await Promise.all([tx.get(doc(db,'families',familyId)),...ownerIds.map(id=>tx.get(doc(db,'families',familyId,'members',id)))]);
    assertBulkDeleteScope(plan,auth.currentUser?.uid,familySnap.data(),new Map(profiles.map((profile,i)=>[ownerIds[i],profile.exists()?profile.data():undefined])));
    const snapshots=await Promise.all(plan.records.map(item=>tx.get(doc(db,'families',familyId,'transactions',item.id))));
    if(snapshots.some(item=>!item.exists()))throw Error(BULK_DELETE_STALE);
    assertBulkDeleteRows(plan,snapshots.map(item=>({...item.data(),id:item.id}) as MaintenanceTransaction));
    assertCurrent();if(auth.currentUser?.uid!==plan.scope.uid)throw Error(BULK_DELETE_SCOPE);
    for(const id of plan.selected)tx.delete(doc(db,'families',familyId,'transactions',id));
    return plan.selected.length;
  });
}

/**
 * Атомарный перевод средств между счетами и сохранение транзакции
 */
export const executeAtomicTransfer = async (
  familyId: string,
  transferTransaction: Transaction,
  updatedAccounts?: { sourceId: string; sourceBalance: number; destId: string; destBalance: number }
) => {
  if (!familyId) throw new Error("No family ID");
  const batch = writeBatch(db);
  
  const txId = transferTransaction.id || generateUniqueId();
  const txRef = doc(db, 'families', familyId, 'transactions', txId);
  const cleanTx = cleanForFirestore({ ...transferTransaction, id: txId });
  batch.set(txRef, cleanTx);

  if (updatedAccounts) {
    const sourceRef = doc(db, 'families', familyId, 'accounts', updatedAccounts.sourceId);
    batch.set(sourceRef, { balance: updatedAccounts.sourceBalance }, { merge: true });

    const destRef = doc(db, 'families', familyId, 'accounts', updatedAccounts.destId);
    batch.set(destRef, { balance: updatedAccounts.destBalance }, { merge: true });
  }

  await batch.commit();
  return { ...cleanTx, id: txId };
};

/** Serialized event writes prevent one device overwriting another device's edits. */
export async function saveFamilyPlanEvent(
  familyId: string, next: FamilyEvent, expected: FamilyEvent | null
): Promise<void> {
  if(!familyId) throw new Error('Семейный аккаунт недоступен');
  const ref=doc(db,'families',familyId,'events',next.id);
  await runTransaction(db,async tx=>{
    const current=await tx.get(ref);
    const existing=current.exists()?{...current.data(),id:current.id} as FamilyEvent:null;
    assertCalendarVersion(expected,existing);
    tx.set(ref,cleanForFirestore(next));
  });
}

export async function deleteFamilyPlanEvent(
  familyId:string,id:string,expected:FamilyEvent|null
):Promise<void>{
  if(!familyId)throw new Error('Семейный аккаунт недоступен');
  const ref=doc(db,'families',familyId,'events',id);
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    const current=snap.exists()?{...snap.data(),id:snap.id} as FamilyEvent:null;
    assertCalendarVersion(expected,current);
    if(!current)throw new Error('Событие уже удалено');
    tx.delete(ref);
  });
}

/** Detach just one occurrence while keeping the rest of the series intact. */
export async function saveFamilyPlanOccurrence(
  familyId:string,parent:FamilyEvent,sourceDate:string,replacement:FamilyEvent|null
):Promise<void>{
  const parentRef=doc(db,'families',familyId,'events',parent.id);
  const overrideRef=replacement?doc(db,'families',familyId,'events',`${parent.id}::${sourceDate}`):null;
  await runTransaction(db,async tx=>{
    const parentSnap=await tx.get(parentRef);
    const stored=parentSnap.exists()?{...parentSnap.data(),id:parentSnap.id} as FamilyEvent:null;
    assertCalendarVersion(parent,stored);
    if(!stored)throw new Error('Серия событий удалена');
    const existingOverride=overrideRef?await tx.get(overrideRef):null;
    if(existingOverride?.exists())throw new Error('Этот экземпляр уже изменён на другом устройстве');
    tx.update(parentRef,{recurrenceExceptions:markOccurrenceSkipped(stored,sourceDate).recurrenceExceptions});
    if(replacement&&overrideRef)tx.set(overrideRef,cleanForFirestore({
      ...replacement,id:overrideRef.id,seriesId:undefined,occurrenceDate:undefined,recurrence:'none'
    }));
  });
}


/** Hard deletion is limited to unused, unbound profiles without an invitation. */
export async function deleteUnusedFamilyProfile(familyId:string,memberId:string):Promise<void>{
  if(!familyId||!memberId)throw new Error('Семейное пространство недоступно');
  const ref=doc(db,'families',familyId,'members',memberId);
  const snap=await getDocFromServer(ref);
  if(!snap.exists())throw new Error('Профиль не найден');
  assertUnusedFamilyProfile({...snap.data(),id:snap.id} as FamilyMember,false);
  const containsReference=(value:unknown):boolean=>{
    if(value===memberId)return true;
    if(Array.isArray(value))return value.some(containsReference);
    if(value&&typeof value==='object')return Object.values(value).some(containsReference);
    return false;
  };
  const collections=['transactions','shopping','pantry','events','goals','debts','projects','loyalty','wishlist','rules'];
  for(const name of collections){
    const records=await getDocs(collection(db,'families',familyId,name));
    if(records.docs.some(record=>containsReference(record.data())))throw new Error('У профиля есть связанные записи. Удаление недоступно.');
  }
  const settings=await getDocFromServer(doc(db,'families',familyId,'config','settings'));
  if(settings.exists()&&containsReference(settings.data()))throw new Error('У профиля есть связанные настройки.');
  await runTransaction(db,async tx=>{
    const current=await tx.get(ref);
    if(!current.exists())throw new Error('Профиль не найден');
    assertUnusedFamilyProfile({...current.data(),id:current.id} as FamilyMember,false);
    tx.delete(ref);
  });
}


/** Household budget policy is independent of editable member preferences.
 * This client transaction must also be enforced by deployed Firestore rules.
 */
export function subscribeToHouseholdBudgetPolicy(
  familyId:string,
  onValue:(value:{ownerUid:string;policy:'family'|'personal'})=>void,
  onError:(error:Error)=>void,
  onInitialPending?:(pending:boolean)=>void
):()=>void {
  const ref=doc(db,'families',familyId);
  return observeConfirmedPolicy((value,error)=>onSnapshot(ref,{includeMetadataChanges:true},value,error),()=>getDocFromServer(ref),snapshot=>{
    const data=snapshot.data();
    if(!data||typeof data.ownerId!=='string'||!data.ownerId){
      onError(new Error('Владелец семьи не определён'));
      return;
    }
    if(data.budgetPolicy!==undefined&&data.budgetPolicy!=='family'&&data.budgetPolicy!=='personal'){
      onError(new Error('Неизвестный режим семейного бюджета'));
      return;
    }
    onValue({ownerUid:data.ownerId,policy:data.budgetPolicy==='personal'?'personal':'family'});
  },onError,onInitialPending);
}

type HouseholdBudgetChangeResult={policy:'family'|'personal';enabled:boolean;issues:string[];warnings?:string[];linkIssues?:BudgetLinkIssue[];savingsLinkIssues?:SavingsLinkIssue[];ownershipIssues?:BudgetOwnershipIssue[]};
let budgetPolicyRetryAt=0;
const requestHouseholdBudgetPolicy=async(familyId:string,actorUid:string,target:'family'|'personal',preview:boolean):Promise<HouseholdBudgetChangeResult>=>{
  if(!familyId||!actorUid||auth.currentUser?.uid!==actorUid)throw new Error('Семейный аккаунт недоступен');
  if(Date.now()<budgetPolicyRetryAt)throw new Error('Квота Firestore исчерпана. Повторные запросы временно приостановлены. Если достигнут суточный лимит, дождитесь его обновления.');
  const token=await auth.currentUser.getIdToken();
  const response=await fetch('/api/budget-policy',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({familyId,target,preview})});
  const result=await response.json().catch(()=>null);
  if(!response.ok){
    if(response.status===429&&result?.code==='firestore-quota')budgetPolicyRetryAt=Date.now()+300_000;
    if(response.status===504||response.status===408)throw new Error(preview?'Проверка заняла слишком много времени. Данные не изменены. Повторите проверку.':'Сервер не успел подтвердить переход. Проверьте текущий режим перед повтором.');
    throw new Error(typeof result?.error==='string'?result.error:'Сервер SET-12 недоступен (HTTP '+response.status+').');
  }
  if(!result||!['family','personal'].includes(result.policy)||typeof result.enabled!=='boolean'||!Array.isArray(result.issues))throw new Error('Сервер вернул некорректный ответ');
  return result as HouseholdBudgetChangeResult;
};
export async function saveHouseholdBudgetPolicy(familyId:string,actorUid:string,policy:'family'|'personal'):Promise<void>{
  const result=await requestHouseholdBudgetPolicy(familyId,actorUid,policy,false);
  if(result.policy!==policy||result.issues.length)throw new Error('Сервер не подтвердил изменение режима');
}
export function previewHouseholdBudgetPolicy(familyId:string,actorUid:string,target:'family'|'personal'){
  return requestHouseholdBudgetPolicy(familyId,actorUid,target,true);
}


/** Scoped listener: no unfiltered fallback for a missing personal identity. */
export function subscribeToScopedFinancialCollection(
  familyId:string,collectionName:'transactions'|'goals'|'debts',
  policy:'family'|'personal',memberId:string|undefined,
  onValue:(records:any[],metadata:{fromCache:boolean;hasPendingWrites:boolean})=>void,onError:(error:Error)=>void
):()=>void{
  if(!familyId||(policy==='personal'&&!memberId)){onError(new Error('Финансовая область недоступна'));return ()=>{};}
  const ref=collection(db,'families',familyId,collectionName);
  const scoped=policy==='personal'?query(ref,where('memberId','==',memberId)):query(ref);
  return onSnapshot(scoped,{includeMetadataChanges:true},snapshot=>{
    onValue(snapshot.docs.map(record=>({...record.data(),id:record.id})),snapshot.metadata);
  },onError);
}


/** Explicitly attribute an old shared record without moving it or changing amounts.
 * Only the household owner may do this, and only in shared mode.
 * Deployed Firestore rules must enforce the same conditions.
 */
export type BudgetLinkIssue={id:string;field:'linkedExpenseId'|'linkedDebtId'|'linkedGoalId';targetId:string;owner:string;targetOwner:string;title:string;targetTitle:string;amount?:number;date?:string};
export type SavingsLinkIssue={id:string;reason:'missing'|'deleted'|'owner';targetId:string|null;owner:string|null;targetOwner:string|null;title:string;targetTitle:string|null;amount:number|null;date:string|null;availableGoals:{id:string;title:string}[]};
export type BudgetOwnershipIssue={kind:'transactions'|'goals'|'debts'|'subscriptions'|'mandatoryExpenses';id:string;owner:string|null;title:string;date?:string;amount?:number};
export async function assignLegacyFinancialOwner(
  familyId:string, actorUid:string, kind:BudgetOwnershipIssue['kind'], recordId:string, memberId:string, expectedOwner:string|null=null
):Promise<void>{
  if(!familyId||!recordId||!memberId||!actorUid||auth.currentUser?.uid!==actorUid)throw new Error('Не указаны данные назначения владельца');
  if(!['transactions','goals','debts','subscriptions','mandatoryExpenses'].includes(kind))throw new Error('Недопустимый тип записи');
  const familyRef=doc(db,'families',familyId);
  const recordRef=kind==='mandatoryExpenses'?doc(db,'families',familyId,'config','settings'):doc(db,'families',familyId,kind,recordId);
  const memberRef=doc(db,'families',familyId,'members',memberId);
  await runTransaction(db,async tx=>{
    const family=await tx.get(familyRef);
    const record=await tx.get(recordRef);
    const member=await tx.get(memberRef);
    const familyData=family.data();
    assertBudgetPolicyOwner(familyData?.ownerId,actorUid);
    if((familyData?.budgetPolicy??'family')!=='family')throw new Error('Назначение доступно только в совместном режиме');
    const uid=member.data()?.userId;
    if(typeof uid!=='string'||!uid||!familyData?.members?.includes(uid))throw new Error('Участник не привязан к семейному аккаунту');
    if(!record.exists())throw new Error('Запись не найдена');
    const expenses=kind==='mandatoryExpenses'?record.data().mandatoryExpenses:undefined;
    const matches=Array.isArray(expenses)?expenses.filter(e=>e.id===recordId):[];
    if(kind==='mandatoryExpenses'&&matches.length!==1)throw new Error('Платёж не найден или имеет повторяющийся ID');
    const row=kind==='mandatoryExpenses'?matches[0]:record.data();
    const previous=typeof row.memberId==='string'?row.memberId:null;
    if(previous!==expectedOwner)throw new Error('Владелец изменился. Повторите проверку.');
    if(previous){
      if(previous.includes('/'))throw new Error('Некорректный ID владельца. Обратитесь к администратору.');
      const old=await tx.get(doc(db,'families',familyId,'members',previous));
      if(old.exists()&&familyData?.members?.includes(old.data().userId))throw new Error('У записи уже есть подтверждённый владелец');
    }
    if(kind==='mandatoryExpenses')tx.update(recordRef,{mandatoryExpenses:expenses.map((e:any)=>e.id===recordId?{...e,memberId}:e)});
    else tx.update(recordRef,{memberId});
  });
}


/** Server-read preflight, not a security boundary and not permission to activate.
 * No financial values or member identities are returned to the UI.
 */
export async function inspectPersonalBudgetReadiness(familyId:string,actorUid:string):Promise<HouseholdBudgetChangeResult>{
  return previewHouseholdBudgetPolicy(familyId,actorUid,'personal');
}


/** Diagnostic listener for the family document only; metadata never contains financial values. */
export function subscribeToFamilySyncStatus(familyId:string,onValue:(status:{fromCache:boolean;pending:boolean;confirmedAt?:number;error?:string})=>void):()=>void{
  return onSnapshot(doc(db,'families',familyId),{includeMetadataChanges:true},snapshot=>{
    const {fromCache,hasPendingWrites:pending}=snapshot.metadata;
    if(!snapshot.exists()){
      onValue({fromCache,pending,error:'Семейное пространство не подтверждено'});
      return;
    }
    onValue({fromCache,pending,...(!fromCache&&!pending?{confirmedAt:Date.now()}:{})});
  },error=>onValue({fromCache:false,pending:false,error:error.code==='permission-denied'?'Нет доступа к семейному пространству':'Не удалось подтвердить соединение с Firebase'}));
}


/** Personal payment writes never touch the family settings document. */
export async function commitPersonalMandatoryPaymentBundle(
  familyId:string,userId:string,memberId:string,
  changes:Pick<AppSettings,'mandatoryExpenses'|'manualPaidExpenses'>,
  debtChanges:ReadonlyArray<{id:string;changes:Partial<Debt>;expected?:Debt}>,
  expected?:MandatoryPaymentSnapshot
):Promise<void>{
  if(!familyId||!memberId||!userId||auth.currentUser?.uid!==userId)throw new Error('Личный профиль недоступен');
  const ids=new Set<string>();
  for(const expense of changes.mandatoryExpenses){
    if(!expense.id||ids.has(expense.id)||expense.memberId!==memberId)throw new Error('Некорректный владелец или ID обязательного платежа');
    ids.add(expense.id);
  }
  const paid=changes.manualPaidExpenses??{};
  for(const [month,entries] of Object.entries(paid)){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||entries.some(id=>!ids.has(id)))throw new Error('Некорректная история оплаты');
  }
  if(new Set(debtChanges.map(d=>d.id)).size!==debtChanges.length||debtChanges.some(d=>!d.id||('memberId' in d.changes&&d.changes.memberId!==memberId)))throw new Error('Некорректное изменение долга');
  const familyRef=doc(db,'families',familyId);
  const memberRef=doc(db,'families',familyId,'members',memberId);
  const configRef=doc(db,'families',familyId,'members',userId,'config','settings');
  const debtRefs=debtChanges.map(d=>doc(db,'families',familyId,'debts',d.id));
  await runTransaction(db,async tx=>{
    const family=await tx.get(familyRef);
    const profile=await tx.get(memberRef);
    const config=await tx.get(configRef);
    const debts=await Promise.all(debtRefs.map(ref=>tx.get(ref)));
    if(family.data()?.budgetPolicy!=='personal'||!family.data()?.members?.includes(userId)||profile.data()?.userId!==userId)throw new Error('Личный режим или профиль не подтверждён');
    if(!Array.isArray(config.data()?.personalMandatoryExpenses))throw new Error('Личные платежи ещё не перенесены');
    if(expected)assertMandatoryPaymentUnchanged(expected,config.data()!.personalMandatoryExpenses,config.data()?.personalManualPaidExpenses);
    const asOfDay=currentManualPaymentDay();
    assertNoNewFutureManualMarks(config.data()?.personalManualPaidExpenses,paid,asOfDay);
    assertFutureManualRemovalSafe(config.data()!.personalMandatoryExpenses,changes.mandatoryExpenses,config.data()?.personalManualPaidExpenses,paid,debts.filter(d=>d.exists()).map(d=>({stored:{...d.data(),id:d.id} as Debt,changes:debtChanges.find(c=>c.id===d.id)!.changes})),asOfDay);
    assertDebtLinkHistorySafe(config.data()!.personalMandatoryExpenses,changes.mandatoryExpenses,config.data()?.personalManualPaidExpenses,[],paid);
    for(let i=0;i<debts.length;i++){
      const debt=debts[i];
      if(!debt.exists()||debt.data()?.memberId!==memberId)throw new Error('Связанный долг недоступен');
      if(expected||debtChanges[i].expected)assertDebtEditUnchanged(debtChanges[i].expected??null,{...debt.data(),id:debtChanges[i].id} as Debt,'Данные долга изменились. Повторите действие.');
      if(expected)assertLinkedAmountBundleSafe(config.data()!.personalMandatoryExpenses,changes.mandatoryExpenses,config.data()?.personalManualPaidExpenses,paid,{...debt.data(),id:debtChanges[i].id} as Debt,debtChanges[i].changes,asOfDay);
    }
    const mergedPaid={...(config.data()?.personalManualPaidExpenses??{}),...paid} as Record<string,string[]>;
    for(const entries of Object.values(mergedPaid)){
      if(!Array.isArray(entries)||entries.some(id=>!ids.has(id)))throw new Error('Сначала устраните связанные отметки оплаты');
    }
    if(!expected||Object.keys(paid).length||JSON.stringify(changes.mandatoryExpenses)!==JSON.stringify(expected.mandatoryExpenses))tx.set(configRef,cleanForFirestore({personalMandatoryExpenses:changes.mandatoryExpenses,personalManualPaidExpenses:mergedPaid}),{merge:true});
    for(let i=0;i<debtChanges.length;i++)if(Object.keys(debtChanges[i].changes).length)tx.update(debtRefs[i],cleanForFirestore(debtChanges[i].changes));
  });
}


export function subscribeToPersonalCollection(familyId:string,uid:string,kind:'rules'|'knowledge',callback:(data:any[])=>void){
 if(!familyId||auth.currentUser?.uid!==uid){callback([]);return ()=>{};}
 return onSnapshot(collection(db,'families',familyId,'members',uid,kind),snap=>callback(snap.docs.map(d=>({...d.data(),id:d.id}))),()=>callback([]));
}
export async function savePersonalItems(familyId:string,uid:string,kind:'rules'|'knowledge',items:ReadonlyArray<{id:string}>){
 if(!familyId||auth.currentUser?.uid!==uid)throw new Error('Личный профиль недоступен');
 for(let i=0;i<items.length;i+=450){
   const batch=writeBatch(db);
   for(const item of items.slice(i,i+450))batch.set(doc(db,'families',familyId,'members',uid,kind,item.id),cleanForFirestore(item));
   await batch.commit();
 }
}
export async function deletePersonalItem(familyId:string,uid:string,kind:'rules'|'knowledge',id:string){
 if(!familyId||auth.currentUser?.uid!==uid)throw new Error('Личный профиль недоступен');
 await deleteDoc(doc(db,'families',familyId,'members',uid,kind,id));
}

/** Explicit repair: never alter amounts, dates, or links silently. */
export async function alignLinkedTransactionOwner(familyId:string,actorUid:string,issue:BudgetLinkIssue){
 if(auth.currentUser?.uid!==actorUid||!familyId||!issue.id||!['linkedExpenseId','linkedDebtId','linkedGoalId'].includes(issue.field))throw new Error('Некорректные данные');
 const familyRef=doc(db,'families',familyId);
 const txRef=doc(db,'families',familyId,'transactions',issue.id);
 const targetRef=issue.field==='linkedExpenseId'?doc(db,'families',familyId,'config','settings'):doc(db,'families',familyId,issue.field==='linkedGoalId'?'goals':'debts',issue.targetId);
 await runTransaction(db,async t=>{
  const [family,transaction,target]=await Promise.all([t.get(familyRef),t.get(txRef),t.get(targetRef)]);
  const f=family.data(),row=transaction.data();
  assertBudgetPolicyOwner(f?.ownerId,actorUid);
  if((f?.budgetPolicy??'family')!=='family')throw new Error('Доступно только в совместном режиме');
  const matches=issue.field==='linkedExpenseId'?(target.data()?.mandatoryExpenses??[]).filter((e:any)=>e.id===issue.targetId):[target.data()].filter(Boolean);
  if(matches.length!==1||row?.memberId!==issue.owner||row?.[issue.field]!==issue.targetId||matches[0]?.memberId!==issue.targetOwner)throw new Error('Записи изменились. Повторите проверку.');
  const member=await t.get(doc(db,'families',familyId,'members',issue.targetOwner));
  if(!f?.members?.includes(member.data()?.userId)||!member.data()?.userId)throw new Error('Владелец не подтверждён');
  t.update(txRef,{memberId:issue.targetOwner});
 });
}

/** Metadata repair only: the administrator confirms the goal already includes this historical transfer. */
export async function restoreMissingSavingsLink(familyId:string,actorUid:string,issue:SavingsLinkIssue,goalId:string){
 if(auth.currentUser?.uid!==actorUid||!familyId||!issue.id||!issue.owner||!goalId||!['missing','deleted'].includes(issue.reason)||!issue.availableGoals.some(g=>g.id===goalId))throw new Error('Некорректные данные');
 const owner=issue.owner;
 const familyRef=doc(db,'families',familyId);
 const rowRef=doc(db,'families',familyId,'transactions',issue.id);
 const goalRef=doc(db,'families',familyId,'goals',goalId);
 const memberRef=doc(db,'families',familyId,'members',owner);
 const previousRef=issue.targetId?doc(db,'families',familyId,'goals',issue.targetId):null;
 await runTransaction(db,async t=>{
   const [family,transaction,goal,member]=await Promise.all([t.get(familyRef),t.get(rowRef),t.get(goalRef),t.get(memberRef)]);
   const previous=previousRef?await t.get(previousRef):null;
   const f=family.data(),row=transaction.data();
   assertBudgetPolicyOwner(f?.ownerId,actorUid);
   if((f?.budgetPolicy??'family')!=='family')throw new Error('Доступно только в совместном режиме');
   if(!row||row.memberId!==owner||(row.linkedGoalId||null)!==issue.targetId||(Number.isFinite(row.amount)?row.amount:null)!==issue.amount||(typeof row.date==='string'?row.date:null)!==issue.date||row.externalSavingsConfirmed===true||!isSavingsTransferForRepair(row)||previous?.exists()||goal.data()?.memberId!==owner||!member.data()?.userId||!f?.members?.includes(member.data()?.userId))throw new Error('Записи изменились. Повторите проверку.');
   t.update(rowRef,{linkedGoalId:goalId});
 });
}

/** Confirm an unlinked bank transfer without creating a goal or altering its balance. */
export async function confirmExternalSavingsTransfer(familyId:string,actorUid:string,issue:SavingsLinkIssue){
 if(auth.currentUser?.uid!==actorUid||!familyId||!issue.id||!issue.owner||issue.reason!=='missing'||issue.targetId!==null)throw new Error('Некорректные данные');
 const owner=issue.owner;
 const familyRef=doc(db,'families',familyId);
 const rowRef=doc(db,'families',familyId,'transactions',issue.id);
 const memberRef=doc(db,'families',familyId,'members',owner);
 await runTransaction(db,async t=>{
   const [family,transaction,member]=await Promise.all([t.get(familyRef),t.get(rowRef),t.get(memberRef)]);
   const f=family.data(),row=transaction.data();
   assertBudgetPolicyOwner(f?.ownerId,actorUid);
   if((f?.budgetPolicy??'family')!=='family')throw new Error('Доступно только в совместном режиме');
   if(!row||row.memberId!==owner||row.linkedGoalId||(Number.isFinite(row.amount)?row.amount:null)!==issue.amount||(typeof row.date==='string'?row.date:null)!==issue.date||!isSavingsTransferForRepair(row)||!member.data()?.userId||!f?.members?.includes(member.data()?.userId))throw new Error('Записи изменились. Повторите проверку.');
   if(row.externalSavingsConfirmed!==true)t.update(rowRef,{externalSavingsConfirmed:true});
 });
}

/** Read at most one reference, not the entire ledger. Goal document version is
 * revalidated by the transaction if another linked transfer updates its balance. */
export async function deleteUnlinkedSavingsGoal(familyId:string,goalId:string,personalMemberId?:string):Promise<void>{
 if(!familyId||!goalId)throw new Error('Накопительная цель недоступна');
 const ref=doc(db,'families',familyId,'goals',goalId);
 const source=collection(db,'families',familyId,'transactions');
 const references=personalMemberId?query(source,where('memberId','==',personalMemberId),where('linkedGoalId','==',goalId),limit(1)):query(source,where('linkedGoalId','==',goalId),limit(1));
 await runTransaction(db,async tx=>{
   const goal=await tx.get(ref);
   if(!goal.exists())throw new Error('Цель уже удалена');
   if(personalMemberId&&goal.data().memberId!==personalMemberId)throw new Error('Цель принадлежит другому участнику');
   const linked=await getDocsFromServer(references);
   assertGoalDeletionSafe(goalId,linked.docs.map(row=>row.data() as Transaction));
   tx.delete(ref);
 });
}

/** One atomic field transform, no extra document read. */
export async function setChatHeart(familyId:string,messageId:string,uid:string,active:boolean):Promise<void>{
 if(!familyId||!messageId||!uid||auth.currentUser?.uid!==uid)throw new Error('Семейный чат недоступен');
 await updateDoc(doc(db,'families',familyId,'chat',messageId),{heartUsers:active?arrayUnion(uid):arrayRemove(uid)});
}

/** A narrow compare-and-delete compensation for a freshly acknowledged *own*
 * ordinary manual row. Never use the broader delete/reversal path for this. */
export async function undoConfirmedManualOperation(token:import('./warmIslandUndo').WarmUndoToken,assertCurrent:()=>void):Promise<'deleted'|'missing'|'conflict'>{
 const {warmOrdinaryOwnTransaction,sameWarmRow,matchesWarmObligation,warmOrdinaryCategory}=await import('./warmIslandUndo');
 const {familyId,uid,memberId,snapshot,personalPolicy}=token;
 if(!warmOrdinaryOwnTransaction(snapshot,uid,memberId))throw new Error('Операция не подходит для отмены');
 const check=()=>{assertCurrent();if(auth.currentUser?.uid!==uid||!navigator.onLine)throw new Error('Нет подтверждения аккаунта или сети');};
 check();
 return runTransaction(db,async tx=>{
  check();const ref=doc(db,'families',familyId,'transactions',snapshot.id);
  const [familySnap,userSnap,memberSnap,settingsSnap,ownSettings,saved]=await Promise.all([
   tx.get(doc(db,'families',familyId)),tx.get(doc(db,'users',uid)),tx.get(doc(db,'families',familyId,'members',memberId)),tx.get(doc(db,'families',familyId,'config','settings')),tx.get(doc(db,'families',familyId,'members',uid,'config','settings')),tx.get(ref)
  ]);
  check();const family=familySnap.data();
  if(!family?.members?.includes(uid)||userSnap.data()?.familyId!==familyId||memberSnap.data()?.userId!==uid||Boolean(family.budgetPolicy==='personal')!==personalPolicy)return 'conflict';
  if(!saved.exists())return 'missing';
  const current=saved.data() as Transaction;
  if(!warmOrdinaryOwnTransaction(current,uid,memberId)||!sameWarmRow(snapshot,current)||matchesWarmObligation(current,settingsSnap.data()?.mandatoryExpenses)||matchesWarmObligation(current,ownSettings.data()?.personalMandatoryExpenses)||matchesWarmObligation(current,ownSettings.data()?.mandatoryExpenses))return 'conflict';
  const ancestry:Array<{id:string;parentId?:string;label?:string}>=[];let categoryId:string|undefined=current.category;
  while(categoryId){if(ancestry.length>=8||ancestry.some(c=>c.id===categoryId)||categoryId.includes('/'))return 'conflict';const category=await tx.get(doc(db,'families',familyId,'categories',categoryId));if(!category.exists())return 'conflict';const data=category.data();ancestry.push({id:categoryId,parentId:data.parentId,label:data.label});categoryId=typeof data.parentId==='string'&&data.parentId?data.parentId:undefined;}
  if(!warmOrdinaryCategory(current.category,ancestry))return 'conflict';
  check();tx.delete(ref);return 'deleted';
 });
}
