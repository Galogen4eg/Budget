import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const settings=readFileSync(new URL('../components/SettingsModal.tsx',import.meta.url),'utf8');
const members=readFileSync(new URL('../components/MembersSettingsSection.tsx',import.meta.url),'utf8');
const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');

test('settings do not imply unimplemented Telegram 2FA enrollment',()=>{
 assert.doesNotMatch(settings,/setIs2FAEnabled|is2FAEnabled/);
 assert.doesNotMatch(settings,/@alex_terra_user/);
 assert.match(settings,/Двухфакторная аутентификация в Budget пока не настроена/);
});
test('settings do not claim unsupported local audit encryption',()=>{
 assert.doesNotMatch(settings,/Все действия в журнале аудита шифруются локальным ключом семьи/);
});
test('family selector does not steal a profile or infer it from email',()=>{
 assert.match(members,/bindFamilyProfile\(confirmedMembers, currentUserId, targetMemberId\)/);
 assert.match(members,/familyWorkspace.policyStatus==='ready'&&familyWorkspace.membersStatus==='ready'/);
 assert.match(members,/currentFamilyId===activeFamilyId/);
 assert.match(members,/member.userId===currentUserId\|\|\(member.userId==null&&\(member.isAdmin===undefined\|\|member.isAdmin===false\)\)/);
 assert.match(members,/disabled=\{!profileTargetAllowed\(m\)\}/);
 assert.match(members,/confirmedMembers.some\(row=>row.id===targetMemberId&&profileTargetAllowed\(row\)\)/);
 assert.doesNotMatch(members,/const byEmail = members\.find/);
});

test('member profile success follows persisted Firestore write',()=>{
 assert.match(members,/await onUpdateMembers\(updated\)/);
 assert.match(app,/await updateItemsBatch\(familyId,'members',changed\)/);
 assert.doesNotMatch(app,/Failed to sync members to cloud:[^\n]*\n\s*\}/);
});
