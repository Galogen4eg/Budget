import type {FamilyMember} from '../types';

export type FamilyPolicyRead={familyId:string;actorUid:string;ownerUid:string;policy:'family'|'personal'};
export type FamilyMemberRead={scope:string;status:'loading'|'ready'|'pending'|'stale'|'error';rows:FamilyMember[]};
export type FamilyWorkspaceView={policy:'family'|'personal'|null;policyStatus:'ready'|'loading'|'error'|'local';membersStatus:FamilyMemberRead['status']|'local';members:FamilyMember[];isOwner:boolean;ownerMemberId:string|null;ownMemberId:string|null};

/** Read-only summary of independently confirmed household policy and member snapshot.
 * Existing settings/financial and household write paths keep their original ownership. */
export function selectFamilyWorkspace({familyId,actorUid,memberScope,workspaceScope,loadedMembersScope,readScope,policy,policyError,members}:{familyId:string|null;actorUid:string|undefined;memberScope:string|null;workspaceScope:string|null;loadedMembersScope:string|null;readScope:string|null;policy:FamilyPolicyRead|null;policyError:boolean;members:FamilyMemberRead|null}):FamilyWorkspaceView {
 if(!familyId)return {policy:null,policyStatus:'local',membersStatus:'local',members:[],isOwner:false,ownerMemberId:null,ownMemberId:null};
 const currentPolicy=!policyError&&actorUid&&policy?.familyId===familyId&&policy.actorUid===actorUid?policy:null;
 const currentMembers=actorUid&&memberScope===familyId+':'+actorUid&&workspaceScope&&readScope===workspaceScope&&members?.scope===workspaceScope?members:null;
 const membersStatus=currentMembers?.status==='ready'&&loadedMembersScope!==memberScope?'loading':currentMembers?.status??'loading';
 const rows=membersStatus==='ready'?currentMembers?.rows??[]:[];
 return {policy:currentPolicy?.policy??null,policyStatus:currentPolicy?'ready':policyError?'error':'loading',membersStatus,members:rows,isOwner:Boolean(currentPolicy&&currentPolicy.ownerUid===actorUid),
  ownerMemberId:currentPolicy?rows.find(row=>row.userId===currentPolicy.ownerUid)?.id??null:null,ownMemberId:actorUid?rows.find(row=>row.userId===actorUid)?.id??null:null};
}

/** No guessed zero for a separate or locally hidden shared budget. */
export function hasConfirmedPersonalOpening(status:string,ownMemberId:string|null,linkedMemberId:string|undefined,value:unknown):boolean {
 return status==='ready'&&Boolean(ownMemberId&&ownMemberId===linkedMemberId)&&typeof value==='number'&&Number.isFinite(value);
}
