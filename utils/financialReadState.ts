export type FinancialCollection = 'transactions' | 'goals' | 'debts';
export type FinancialReadStatus = 'loading' | 'ready' | 'stale' | 'pending' | 'error';
export type FinancialReadState = { scope: string | null; collections: Record<FinancialCollection, FinancialReadStatus>; pendingWrites:Record<FinancialCollection,boolean> };
export function financialSnapshotStatus(metadata:{fromCache:boolean;hasPendingWrites:boolean}):FinancialReadStatus {
 return metadata.fromCache?'stale':metadata.hasPendingWrites?'pending':'ready';
}
export function initialFinancialRead(scope: string | null): FinancialReadState {
 return {scope,collections:{transactions:'loading',goals:'loading',debts:'loading'},pendingWrites:{transactions:false,goals:false,debts:false}};
}
export function updateFinancialRead(state: FinancialReadState, scope: string, collection: FinancialCollection, status: FinancialReadStatus, pending=status==='pending'?true:status==='ready'?false:state.pendingWrites[collection]): FinancialReadState {
 if(state.scope!==scope||state.collections[collection]===status&&state.pendingWrites[collection]===pending)return state;
 return {...state,collections:{...state.collections,[collection]:status},pendingWrites:{...state.pendingWrites,[collection]:pending}};
}
export function financialReadStatus(state: FinancialReadState, scope: string | null, settingsReady: boolean): FinancialReadStatus {
 if(scope===null)return 'ready';
 if(state.scope!==scope)return 'loading';
 const statuses=Object.values(state.collections);
 if(statuses.includes('error'))return 'error';
 if(statuses.includes('stale'))return 'stale';
 if(statuses.includes('pending'))return 'pending';
 return settingsReady&&statuses.every(s=>s==='ready')?'ready':'loading';
}

export const FINANCIAL_SLOW_READ_MS=8000;
export type FinancialWaitStage='policy'|'settings'|'profile'|'collections';
export function financialWaitStage(policyReady:boolean,settingsReady:boolean,needsProfile:boolean):FinancialWaitStage{
 return !policyReady?'policy':!settingsReady?'settings':needsProfile?'profile':'collections';
}

/** Do not infer pending-write absence from aggregate status: error/stale win. */
export function hasPendingFinancialReads(state:FinancialReadState,scope:string|null):boolean {
 return Boolean(scope&&state.scope===scope&&Object.values(state.pendingWrites).some(Boolean));
}

/** A loaded collection is not a confirmed financial workspace when its
 * settings, policy, or required personal identity are still unconfirmed.
 * Local-demo flow intentionally remains separate from authenticated data. */
export function confirmedFinancialReadStatus(input:{
 local:boolean;records:FinancialReadStatus;settings:FinancialReadStatus|'local';policyReady:boolean;policyPending:boolean;
 personalScope:boolean;membersStatus:FinancialReadStatus|'local';ownerConfirmed:boolean;
}):FinancialReadStatus{
 if(input.local)return input.records;
 const status:FinancialReadStatus[]=[input.records,input.settings==='local'?'loading':input.settings,input.policyPending?'pending':input.policyReady?'ready':'loading'];
 if(input.personalScope)status.push(input.membersStatus==='local'?'loading':input.membersStatus,input.ownerConfirmed?'ready':'loading');
 for(const condition of ['error','stale','pending','loading'] as const)if(status.includes(condition))return condition;
 return 'ready';
}

/** Only positively identified local cosmetic intents can retain a last-confirmed
 * financial projection while settings metadata is pending. Unknown, cached,
 * changed, or mixed intents fail closed. No result validates a financial write. */
const SAFE_PRESENTATION_SETTINGS=new Set(['theme','widgets','enabledTabs','startTab']);
export function financialSettingsReadStatus<T extends object>(
 status:FinancialReadStatus|'local',confirmed:T|null,loaded:T,
 patches:Iterable<Partial<T>>
):FinancialReadStatus|'local'{
 const intents=[...patches];
 if(status!=='pending')return status;
 if(!confirmed||!intents.length||intents.some(patch=>Object.keys(patch).some(key=>!SAFE_PRESENTATION_SETTINGS.has(key))))return status;
 const strip=(value:T)=>Object.fromEntries(Object.entries(value).filter(([key])=>!SAFE_PRESENTATION_SETTINGS.has(key)).sort(([a],[b])=>a.localeCompare(b)));
 return JSON.stringify(strip(confirmed))===JSON.stringify(strip(loaded))?'ready':'pending';
}

/** Central write classification; unknown preference fields are not finance keys. */
const FINANCIAL_SETTINGS_KEYS=new Set(['initialBalance','initialBalanceDate','savingsAccountOpening','personalSavingsAccountOpening','personalInitialBalance','personalInitialBalanceDate','savingsRate','personalSavingsRate','personalMonthlyBudget','targetMonthlyBudget','personalCategoryBudgets','categoryBudgets','personalIgnoredDuplicatePairs','ignoredDuplicatePairs','personalEnableSmartReserve','enableSmartReserve','personalStartOfMonthDay','startOfMonthDay','personalMandatoryExpenses','mandatoryExpenses','personalManualPaidExpenses','manualPaidExpenses','personalManualReservedAmount','manualReservedAmount','salaryDates','currency']);
export function requiresConfirmedFinancialSettingsWrite(patch:object):boolean{
 return Object.keys(patch).some(key=>FINANCIAL_SETTINGS_KEYS.has(key));
}
