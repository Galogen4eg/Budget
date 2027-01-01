import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectFamilyWorkspace,hasConfirmedPersonalOpening} from '../utils/solisFamilyScope.ts';
import {solisCanonical,solisHubDefault} from '../utils/solisNavigation.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const rows=[{id:'owner-profile',userId:'owner',name:'Owner',color:'#006666'},{id:'member-profile',userId:'member',name:'Member',color:'#224466',isAdmin:true},{id:'unlinked',name:'Unlinked',color:'#999999',email:'synthetic@example.invalid',isAdmin:true}];
const base={familyId:'family',actorUid:'member',memberScope:'family:member',workspaceScope:'workspace-member',loadedMembersScope:'family:member',readScope:'workspace-member',policy:{familyId:'family',actorUid:'member',ownerUid:'owner',policy:'family'},policyError:false,members:{scope:'workspace-member',status:'ready',rows}};
test('Family hub default space keeps direct chat route and persisted canonical ID',()=>{
 assert.deepEqual(solisCanonical('chat'),{hub:'family',section:'chat',tab:'chat'});
 assert.deepEqual(solisHubDefault('family',['chat','overview']),{hub:'family',section:'space',tab:'chat'});
 assert.equal(solisHubDefault('family',['overview']),null);
 const app=read('App.tsx');assert.match(app,/solisRoute.section==='space'&&<SolisFamilyWorkspace/);assert.match(app,/FamilyChat active=\{activeTab==='chat'&&solisRoute.section==='chat'&&!pendingHub\}/);assert.match(app,/data-solis-section-button="chat"[^>]+onClick=\{\(\)=>goSolis\(solisCanonical\('chat'\)\)\}/);
});
test('Family scope uses verified owner UID, never spoofed member admin/email or prior owner',()=>{
 const view=selectFamilyWorkspace(base);assert.equal(view.policyStatus,'ready');assert.equal(view.ownerMemberId,'owner-profile');assert.equal(view.ownMemberId,'member-profile');assert.equal(view.isOwner,false);assert.equal(view.members.length,3);
 const actualOwner=selectFamilyWorkspace({...base,actorUid:'owner',memberScope:'family:owner',loadedMembersScope:'family:owner',policy:{...base.policy,actorUid:'owner'}});assert.equal(actualOwner.isOwner,true);
 const guest=selectFamilyWorkspace({...base,actorUid:'unknown',memberScope:'family:unknown',loadedMembersScope:'family:unknown',policy:{...base.policy,actorUid:'unknown'}});assert.equal(guest.ownMemberId,null);assert.equal(guest.isOwner,false);
});
test('Unconfirmed and previous scopes never surface member rows or prior owner',()=>{
 for(const status of ['loading','pending','stale','error']){const view=selectFamilyWorkspace({...base,members:{...base.members,status}});assert.equal(view.membersStatus,status);assert.deepEqual(view.members,[]);assert.equal(view.ownerMemberId,null);}
 for(const change of [{memberScope:'family:previous'},{loadedMembersScope:'family:previous'},{readScope:'old'},{workspaceScope:'new'},{members:{...base.members,scope:'old'}}])assert.deepEqual(selectFamilyWorkspace({...base,...change}).members,[]);
 const next=selectFamilyWorkspace({...base,familyId:'other',actorUid:'other'});assert.equal(next.policyStatus,'loading');assert.equal(next.isOwner,false);assert.deepEqual(next.members,[]);
 const error=selectFamilyWorkspace({...base,policyError:true});assert.equal(error.policy,null);assert.equal(error.isOwner,false);
 const local=selectFamilyWorkspace({...base,familyId:null});assert.equal(local.policyStatus,'local');assert.equal(local.membersStatus,'local');assert.deepEqual(local.members,[]);
});
test('Summary only consumes authoritative member read and explicitly known personal opening',()=>{
 const data=read('contexts/DataContext.tsx'),view=read('components/SolisFamilyWorkspace.tsx'),db=read('utils/db.ts');
 assert.match(data,/ownerUid:value.ownerUid/);assert.match(db,/sharedRead=readStatus\(doc.metadata\);sharedPending=doc.metadata.hasPendingWrites;reportRead\(\)/);assert.match(db,/userRead=readStatus\(doc.metadata\);userPending=doc.metadata.hasPendingWrites;reportRead\(\)/);assert.match(data,/familySettingsRead.status!=='ready'\?familySettingsRead.status/);assert.match(view,/disabled=\{!membersReady\}/);assert.match(data,/metadata.fromCache\?'stale':metadata.hasPendingWrites\?'pending':'ready';setFamilyMemberView/);
 assert.match(data,/hasConfirmedPersonalOpening\(familySettingsStatus,familyWorkspace.ownMemberId,linkedMemberId,baseSettings.personalInitialBalance\)/);
 assert.equal(hasConfirmedPersonalOpening('ready','m1','m1',0),true);assert.equal(hasConfirmedPersonalOpening('ready','m1','m1',undefined),false);assert.equal(hasConfirmedPersonalOpening('ready','m1','m2',10),false);assert.equal(hasConfirmedPersonalOpening('pending','m1','m1',10),false);
 assert.match(view,/membersReady\?familyWorkspace.members.filter\(member=>!ownOnly\|\|member.id===familyWorkspace.ownMemberId\)/);
 assert.match(view,/policyReady&&familySettingsStatus==='ready'&&financialDataStatus==='ready'/);
 assert.match(view,/!ownOnly\|\|familyPersonalOpeningKnown/);assert.match(view,/privacy\?'•••'/);
 assert.doesNotMatch(view,/member\.email|member\.isAdmin|startOfMonthDay|sendTelegram|getMe\(/);
});
test('Chat confirmed snapshot only, real hidden drafts and privacy-safe current receipt portal',()=>{
 const chat=read('components/FamilyChat.tsx');assert.match(chat,/if\(metadata.fromCache\|\|metadata.hasPendingWrites\)return/);assert.match(chat,/if\(active&&scope\)setOpenedScope\(scope\)/);
 assert.match(chat,/currentScopeRef.current!==scope/);assert.match(chat,/activeRef.current&&activeTopicRef.current===topicId&&!searchingRef.current&&followChat.current/);assert.match(chat,/setLoadError\(true\);setChatPending\(false\);setLoadedScope\(null\);setMessagesMap\(INITIAL_MESSAGES_MAP\);setTopics\(INITIAL_TOPICS\);setReceiptDialog\(null\)/);assert.match(chat,/!active\|\|hold.scope!==scope\|\|hold.topicId!==activeTopicId/);assert.match(chat,/document.activeElement!==hold.row&&document.activeElement!==document.body/);
 assert.match(chat,/document.activeElement===sendButton.current\)composerRef.current\?\.focus/);
 assert.match(chat,/latest\?\.type==='receipt'\?'Прикреплённый чек'/);assert.match(chat,/privacy&&isSearching\?filterChatMessages\(currentMessages.map/);
 assert.match(chat,/currentMessages.find\(message=>message.id===receiptDialog.id&&message.type==='receipt'\)/);
 assert.match(chat,/role=\{open\?'dialog':undefined\}/);assert.match(chat,/\{open&&<>/);assert.match(chat,/data-solis-chat-receipt-dialog/);assert.match(chat,/useBodyScrollLock\(open\)/);assert.match(chat,/return createPortal\(/);
 assert.doesNotMatch(chat,/Чек учтен|Трата внесена в бюджет/);
});


test('Family entry motion uses committed actor/route key and is consumed without replay on live reduction',()=>{
 const app=read('App.tsx'),hook=read('hooks/useSolisFamilyEntry.ts'),css=read('components/solisFamily.css');
 assert.match(app,/familyMotionKey=JSON.stringify\(\[tabScope,solisRoute.hub,solisRoute.section,activeTab\]\)/);assert.match(app,/formerFamilyEntry.scope===tabScope&&formerFamilyEntry.tab==='chat'&&activeTab==='chat'/);assert.match(app,/committedFamilyEntry.current=familyMotionEntry/);
 assert.match(hook,/if\(entryKey.current!==key\)/);assert.match(hook,/else if\(!active\|\|reduced\|\|motionBlocked\(\)\)stop\(\)/);assert.match(hook,/data-family-last-stagger/);assert.match(hook,/animationend/);assert.match(hook,/animationcancel/);assert.match(hook,/visibilitychange/);
 assert.match(css,/\[data-family-stagger-enter=true\] .solis-family-stagger\{animation:solis-family-stagger-in .52s/);assert.match(css,/calc\(18ms \+ var\(--solis-family-index,0\)\*52ms\)/);assert.match(css,/\[data-family-section-enter=true\]\{animation:solis-sub-in .38s/);
});


test('Actual chat controls and receipt details use local SVG icons without material-font ligature fallback',()=>{
 const chat=read('components/FamilyChat.tsx');assert.doesNotMatch(chat,/material-symbols-outlined|>check_circle<|>medication<|>arrow_forward<|>done_all</);
 for(const icon of ['Receipt','Tag','ArrowRight','CheckCheck'])assert.match(chat,new RegExp('<'+icon+' size=\\{\\d+\\} aria-hidden="true"'));
 assert.match(chat,/aria-label="Реакция сердце"/);assert.match(chat,/Отправлено/);
});


test('Desktop Family cards use aligned reference pairs and compact spacing without changing mobile action targets',()=>{
 const css=read('components/solisFamily.css');assert.match(css,/@media\(min-width:1024px\)\{[\s\S]*?\.solis-family-row\{align-items:stretch;\}/);
 assert.match(css,/\.solis-family-card\{padding:18px;gap:12px;\}/);assert.match(css,/\.solis-family-avatar,\.solis-family-integration-icon\{width:36px;height:36px/);
 assert.match(read('components/solisOperations.css'),/min-height:44px/);
});


test('Persistent Family parent consumes one true committed .46 entrance, other hub rules unchanged',()=>{
 const app=read('App.tsx'),hook=read('hooks/useSolisFamilyEntry.ts'),css=read('components/solisShell.css');
 assert.match(app,/useSolisFamilyParentEntry\(familyEntryKey,activeTab==='chat'&&!pendingHub&&!isAuthLoading&&Boolean\(user\|\|isOfflineMode\),!familySectionMotion\)/);
 assert.match(app,/ref=\{familyParentEntry.ref\} data-family-parent-enter=\{familyParentEntry.parentEnter\?'true':'false'\} data-tab-panel="chat"/);
 assert.match(hook,/event.target===node&&event.animationName==='solis-view-in'/);assert.match(hook,/began.current!==latest.current.key/);assert.match(hook,/!active\|\|!requested\|\|reduced\|\|motionBlocked\(\)\)stop\(\)/);
 assert.match(hook,/entry.key===key&&entry.enter&&active&&requested&&!reduced&&!motionBlocked\(\)/);
 assert.match(css,/\[data-tab-panel=chat\]\[data-family-parent-enter=true\].flex\{animation:solis-view-in .46s cubic-bezier\(.19,1,.22,1\) backwards;\}/);
 assert.match(css,/\[data-tab-panel\]\[data-solis-parent-enter=true\].flex/);
 assert.match(css,/\[data-tab-panel=chat\].flex:not\(\[data-family-parent-enter=true\]\)\{animation:none;\}/);
});

test('Invite-only write focus stays with the real active modal, denial has friendly visible inline error',()=>{
 const source=read('components/MembersSettingsSection.tsx');
 assert.match(source,/const heldFocus=holdInviteFocus\(e.currentTarget\);\s*setIsSendingInvite\(true\)/);
 assert.match(source,/root\.contains\(source\)/);assert.match(source,/root\.focus\(\{preventScroll:true\}\);\s*return \{root,previous,scope:inviteScope\}/);
 assert.match(source,/hold.scope!==inviteScope\|\|hold.root!==inviteSurface.ref.current/);
 assert.match(source,/document.activeElement!==hold.root&&document.activeElement!==document.body/);
 assert.match(source,/previous\?\.isConnected&&hold.root.contains\(previous\)&&!previous.matches\(':disabled'\)/);
 assert.match(source,/await createFamilyMemberWithInvitation\(currentFamilyId, newMember, confirmedMembers\)/);
 assert.match(source,/inviteFailedFocus.current=heldFocus/);
 assert.match(source,/inviteFailure\?\.scope===inviteScope&&<p role="alert" data-testid="family-invite-error"/);
 assert.doesNotMatch(source,/Failed to create family member invitation:', err\);\s*toast.error\(err/);
});

test('Profile binding keeps the existing active dialog focus through the disabled native select without stealing',()=>{
 const source=read('components/MembersSettingsSection.tsx');
 assert.match(source,/const updated = bindFamilyProfile\(confirmedMembers, currentUserId, targetMemberId\)/);
 assert.match(source,/source.closest<HTMLElement>\('\[role=dialog\]\[aria-modal=true\]\[aria-label="Профиль для новых операций"\]'\)/);
 assert.match(source,/root\.focus\(\{preventScroll:true\}\);\s*profileFocusHold.current=\{scope:profileScope,root,select:source\};\s*\}\s*profileBindingPending.current=true;setIsBindingProfile\(true\)/);
 assert.match(source,/hold.scope!==profileScope/);assert.match(source,/select.isConnected&&hold.root.contains\(select\)&&!select.disabled/);
 assert.match(source,/document.activeElement!==hold.root&&document.activeElement!==document.body/);
 assert.match(source,/onChange=\{\(e\) => void handleBindProfile\(e.target.value,e.currentTarget\)\}/);
});

test('Member details edit authority matches confirmed owner or own UID, never spoofed admin and no personal-policy ban',()=>{
 const source=read('components/MembersSettingsSection.tsx'),rules=read('firestore.rules');
 assert.match(rules,/\(owner\(fid\) \|\| resource.data.get\('userId',''\) == request.auth.uid\)[\s\S]*?affectedKeys\(\).hasOnly\(\['name','email','avatar','color'\]\)/);
 assert.match(source,/localMemberEditor=!currentFamilyId&&isOfflineMode/);
 assert.match(source,/familyWorkspace.policyStatus==='ready'&&familyWorkspace.membersStatus==='ready'/);
 assert.match(source,/row&&\(localMemberEditor\|\|familyWorkspace.isOwner\|\|row.userId===currentUserId\)/);
 assert.match(source,/data-member-editable=\{editable\} disabled=\{memberAuthorityReady&&!editable\}/);
 assert.match(source,/'Только просмотр':'Доступ не подтверждён'/);
 assert.match(source,/if \(!editingMemberId \|\| !selectedMember \|\| !latestEditableMember \|\| memberEditStale/);
});

test('Member details draft stays scoped to explicitly opened confirmed row; stale review and failed write own visible focus',()=>{
 const source=read('components/MembersSettingsSection.tsx');
 assert.match(source,/memberEditSession\?\.scope===memberEditScope&&memberEditSession.row.id===editingMemberId/);
 assert.match(source,/setMemberEditSession\(\{scope:memberEditScope,row:\{\.\.\.row\},detailsKey:memberDetailsKey\(row\)\}\)/);
 assert.doesNotMatch(source,/\[selectedMember, editingMemberId\]/);
 assert.match(source,/memberDetailsKey\(latestEditableMember\)!==memberEditSession.detailsKey/);
 assert.match(source,/data-testid="family-member-edit-stale"/);
 assert.match(source,/onClick=\{\(\)=>beginMemberEdit\(selectedMember.id\)\}/);
 assert.match(source,/const updated = confirmedMembers.map/);
 assert.match(source,/root.focus\(\{preventScroll:true\}\);heldFocus=\{root,previous,scope:memberEditScope,memberId:editingMemberId\}/);
 assert.match(source,/memberSavePending.current=true;setIsSavingMember\(true\)/);
 assert.match(source,/hold.scope!==memberEditScope\|\|hold.memberId!==selectedMember\?\.id/);
 assert.match(source,/memberFailedFocus.current=heldFocus/);
 assert.match(source,/data-testid="family-member-edit-error"/);
 assert.match(source,/onClick=\{closeMemberEdit\} disabled=\{isSavingMember\|\|isDeletingMember\}/);
 assert.match(source,/disabled=\{isSavingMember\|\|isDeletingMember\|\|!latestEditableMember\|\|memberEditStale\}/);
});

test('Family Settings consumes only current confirmed roster and existing rule-approved joint binding and invite',()=>{
 const source=read('components/MembersSettingsSection.tsx'),app=read('App.tsx'),settings=read('components/SettingsModal.tsx');
 assert.match(source,/currentFamilyId===activeFamilyId&&currentUserId&&familyWorkspace.policyStatus==='ready'&&familyWorkspace.membersStatus==='ready'/);
 assert.match(source,/confirmedMembers=localMemberEditor\?members:memberAuthorityReady\?familyWorkspace.members:\[\]/);
 assert.match(source,/visibleMemberRows.map/);assert.match(source,/confirmedMembers.map\(m => \(/);
 assert.match(source,/profileTargetAllowed=\(member:FamilyMember\)=>member.userId===currentUserId\|\|\(member.userId==null&&\(member.isAdmin===undefined\|\|member.isAdmin===false\)\)/);
 assert.match(source,/canBindProfile=Boolean\(memberAuthorityReady&&currentUserId&&!householdPersonal&&\(localMemberEditor\|\|familyWorkspace.policy==='family'\)\)/);
 assert.match(source,/bindFamilyProfile\(confirmedMembers, currentUserId, targetMemberId\)/);
 assert.match(source,/confirmedJointOwner=Boolean\(!localMemberEditor&&memberAuthorityReady&&familyWorkspace.isOwner&&familyWorkspace.policy==='family'&&!householdPersonal\)/);
 assert.match(source,/await createFamilyMemberWithInvitation\(currentFamilyId, newMember, confirmedMembers\)/);
 assert.match(source,/value=\{latestEditableMember\?editName:''\}/);assert.match(source,/value=\{latestEditableMember\?editEmail:''\}/);
 assert.match(source,/pendingMemberId\?\[\{id:pendingMemberId,name:''/);assert.match(source,/aria-disabled=\{!memberAuthorityReady\|\|undefined\}/);
 assert.match(app,/if\(tabScopeRef.current!==tabScope\)throw new Error\('Семейный аккаунт изменился'\);[\s\S]*?await updateItemsBatch\(familyId, 'members', m\);[\s\S]*?if\(tabScopeRef.current!==tabScope\)return;\s*setMembers\(m\)/);
 assert.match(settings,/await onJoinFamily\(targetId\);\s*\} catch \(e: any\) \{\s*toast.error\('Не удалось подключиться к семейному пространству/);
});
