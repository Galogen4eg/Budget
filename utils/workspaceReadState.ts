export type WorkspaceCollection='shopping'|'pantry'|'events'|'members'|'loyalty';
export type WorkspaceStatus='loading'|'ready'|'stale'|'pending'|'error';
export type WorkspaceRead={scope:string|null;states:Record<WorkspaceCollection,WorkspaceStatus>;confirmed:Record<WorkspaceCollection,boolean>;pendingWrites:Record<WorkspaceCollection,boolean>};
export function initialWorkspaceRead(scope:string|null):WorkspaceRead{
 return {scope,states:{shopping:'loading',pantry:'loading',events:'loading',members:'loading',loyalty:'loading'},confirmed:{shopping:false,pantry:false,events:false,members:false,loyalty:false},pendingWrites:{shopping:false,pantry:false,events:false,members:false,loyalty:false}};
}
export function workspaceSnapshotStatus(metadata:{fromCache:boolean;hasPendingWrites:boolean}):WorkspaceStatus{
 return metadata.fromCache?'stale':metadata.hasPendingWrites?'pending':'ready';
}
export function updateWorkspaceRead(state:WorkspaceRead,scope:string,kind:WorkspaceCollection,status:WorkspaceStatus,pending=status==='pending'?true:status==='ready'?false:state.pendingWrites[kind]):WorkspaceRead{
 return state.scope!==scope||state.states[kind]===status&&state.pendingWrites[kind]===pending?state:{scope,states:{...state.states,[kind]:status},confirmed:{...state.confirmed,[kind]:state.confirmed[kind]||status==='ready'},pendingWrites:{...state.pendingWrites,[kind]:pending}};
}
export function workspaceStatus(state:WorkspaceRead,scope:string|null,kinds:readonly WorkspaceCollection[]):WorkspaceStatus{
 if(scope===null)return 'ready';
 if(state.scope!==scope)return 'loading';
 const statuses=kinds.map(k=>state.states[k]);
 return statuses.includes('error')?'error':statuses.includes('stale')?'stale':statuses.includes('pending')?'pending':statuses.every(s=>s==='ready')?'ready':'loading';
}
export function workspaceHasConfirmed(state:WorkspaceRead,scope:string|null,kinds:readonly WorkspaceCollection[]):boolean{
 return scope===null||state.scope===scope&&kinds.every(kind=>state.confirmed[kind]);
}
export type WorkspaceMutationSection='shopping'|'plans';
export type WorkspaceVisit={key:string;generation:number};
export function advanceWorkspaceVisit(previous:WorkspaceVisit|null,key:string):WorkspaceVisit{
 return previous?.key===key?previous:{key,generation:(previous?.generation??0)+1};
}
export type WorkspaceMutationState={scope:string|null;actorUid:string|null;liveUid:string|null;shopping:boolean;plans:boolean};
export function beginWorkspaceMutation(expectedScope:string|null,section:WorkspaceMutationSection,current:()=>WorkspaceMutationState):()=>boolean{
 const state=current();
 if(!expectedScope||state.scope!==expectedScope||!state.actorUid||state.liveUid!==state.actorUid||!state[section])throw new Error(section==='shopping'?'Список покупок не подтверждён. Дождитесь синхронизации.':'Календарь не подтверждён. Дождитесь синхронизации.');
 const actor=state.actorUid;
 return ()=>{const latest=current();return latest.scope===expectedScope&&latest.actorUid===actor&&latest.liveUid===actor;};
}

export function hasPendingWorkspaceRead(state:WorkspaceRead,scope:string|null):boolean{return Boolean(scope&&state.scope===scope&&Object.values(state.pendingWrites).some(Boolean));}
