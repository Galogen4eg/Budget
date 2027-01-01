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
