import {currentWarmFeedbackScope,triggerWarmFeedback} from '../utils/warmFeedback';
import React, { useState, useMemo, useCallback, useEffect, useRef, useLayoutEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import { useModalSurface } from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {SettingsEditorDialog,SettingsDisclosure} from './SettingsEditors';
import { 
  Users, UserPlus, Mail, Check, X, 
  Trash2, Copy, AlertCircle, ChevronRight, Link as LinkIcon, 
  Send, User, CheckCircle2, Palette, Sparkles, ChevronDown, RefreshCw, ShieldAlert,
  ArrowRight
} from 'lucide-react';
import { FamilyMember, Transaction } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { toast } from 'sonner';
import { triggerHaptic } from '../utils/haptics';
import { deleteUnusedFamilyProfile, createFamilyMemberWithInvitation } from '../utils/db';
import { bindFamilyProfile } from '../utils/familyProfileBinding';

export const MIN_MEMBER_NAME_LENGTH = 2;
export const MAX_MEMBER_NAME_LENGTH = 40;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const GUEST_MODE_ID = 'guest';

export const MEMBER_PRESET_COLORS: readonly string[] = [
  '#007AFF', '#FF2D55', '#10B981', '#FF9500', 
  '#AF52DE', '#00C7BE', '#FF3B30', '#8E8E93'
];

interface MemberStats {
  readonly transactionCount: number;
  readonly totalExpense: number;
  readonly totalIncome: number;
}

export function validateMemberName(rawName: string) {
  const name = rawName.trim();
  if (name.length < MIN_MEMBER_NAME_LENGTH) {
    return { isValid: false, error: `Имя должно быть не менее ${MIN_MEMBER_NAME_LENGTH} символов` };
  }
  if (name.length > MAX_MEMBER_NAME_LENGTH) {
    return { isValid: false, error: `Имя не должно превышать ${MAX_MEMBER_NAME_LENGTH} символов` };
  }
  return { isValid: true };
}

export function validateMemberEmail(rawEmail: string) {
  const email = rawEmail.trim();
  if (!email) return { isValid: true };
  if (!EMAIL_REGEX.test(email)) {
    return { isValid: false, error: 'Введите корректный адрес электронной почты' };
  }
  return { isValid: true };
}

export function calculateMemberStats(memberId: string, transactions: readonly Transaction[]): MemberStats {
  let count = 0;
  let totalExpense = 0;
  let totalIncome = 0;
  for (const tx of transactions) {
    if (tx.memberId === memberId) {
      count++;
      if (tx.type === 'expense') {
        totalExpense += tx.amount;
      } else if (tx.type === 'income') {
        totalIncome += tx.amount;
      }
    }
  }
  return { transactionCount: count, totalExpense, totalIncome };
}

export function formatCurrencyRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(amount);
}

export interface MembersSettingsSectionProps {
  readonly members: FamilyMember[];
  readonly onUpdateMembers: (members: FamilyMember[]) => void | Promise<void>;
  readonly currentFamilyId: string | null;
  readonly transactions?: Transaction[];
  readonly householdPersonal?:boolean;
  readonly isHouseholdOwner?:boolean;
}

export const MembersSettingsSection: React.FC<MembersSettingsSectionProps> = ({
  members,
  onUpdateMembers,
  currentFamilyId,
  transactions = [], householdPersonal=false, isHouseholdOwner=false,
}) => {
  const { user,isOfflineMode,familyId:activeFamilyId } = useAuth();
  const {familyWorkspace}=useData();
  const currentUserEmail = user?.email || 'Локальный пользователь';
  const currentUserId = user?.uid || null;

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);

  // State for invite modal inputs
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteColor, setInviteColor] = useState(MEMBER_PRESET_COLORS[0]);
  const [isSendingInvite, setIsSendingInvite] = useState(false);
  const inviteScope=JSON.stringify([currentFamilyId,currentUserId,householdPersonal,familyWorkspace.isOwner]);
  const [inviteFailure,setInviteFailure]=useState<{scope:string;message:string}|null>(null);
  type InviteFocusHold={root:HTMLElement;previous:HTMLElement|null;scope:string};
  const inviteFailedFocus=useRef<InviteFocusHold|null>(null);
  const closeInvite=()=>{if(!isSendingInvite){inviteFailedFocus.current=null;setInviteFailure(null);setIsInviteModalOpen(false);}};
  const inviteSurface=useModalSurface(closeInvite,{enabled:isInviteModalOpen,initialSelector:"#invite-member-name"});
  useModalBackHandler(isInviteModalOpen,closeInvite);
  const inviteDialogAvailable=(root:HTMLElement|null):root is HTMLElement=>Boolean(root?.isConnected&&root.matches('[role=dialog][aria-modal=true]')&&!root.closest('[inert]')&&root.getClientRects().length&&getComputedStyle(root).visibility!=='hidden');
  // Keep the existing modal's Escape/Tab owner when a native submit button
  // is disabled by the write. Never move focus from another dialog/control.
  const holdInviteFocus=(source:HTMLElement):InviteFocusHold|null=>{
    inviteFailedFocus.current=null;
    const root=inviteSurface.ref.current;
    if(!isInviteModalOpen||!inviteDialogAvailable(root)||!root.contains(source))return null;
    const focused=document.activeElement;
    if(focused!==document.body&&!root.contains(focused))return null;
    const previous=focused instanceof HTMLElement&&focused!==root&&root.contains(focused)?focused:null;
    root.focus({preventScroll:true});
    return {root,previous,scope:inviteScope};
  };
  useLayoutEffect(()=>{
    if(isSendingInvite)return;
    const hold=inviteFailedFocus.current;inviteFailedFocus.current=null;
    if(!hold||!isInviteModalOpen||hold.scope!==inviteScope||hold.root!==inviteSurface.ref.current||!inviteDialogAvailable(hold.root))return;
    if(document.activeElement!==hold.root&&document.activeElement!==document.body)return;
    const previous=hold.previous;
    const target=previous?.isConnected&&hold.root.contains(previous)&&!previous.matches(':disabled')&&!previous.closest('[inert]')&&previous.getClientRects().length&&getComputedStyle(previous).visibility!=='hidden'?previous:hold.root;
    target.focus({preventScroll:true});
  });

  // Match existing server metadata-edit authority, not the legacy isAdmin
  // or email fields. Pending/cache reads cannot enable new edits.
  const memberEditScope=JSON.stringify([currentFamilyId,currentUserId]);
  const localMemberEditor=!currentFamilyId&&isOfflineMode;
  const memberAuthorityReady=localMemberEditor||Boolean(currentFamilyId&&currentFamilyId===activeFamilyId&&currentUserId&&familyWorkspace.policyStatus==='ready'&&familyWorkspace.membersStatus==='ready');
  const confirmedMembers=localMemberEditor?members:memberAuthorityReady?familyWorkspace.members:[];
  const confirmedJointOwner=Boolean(!localMemberEditor&&memberAuthorityReady&&familyWorkspace.isOwner&&familyWorkspace.policy==='family'&&!householdPersonal);
  const editableMember=(id:string)=>{
    const row=confirmedMembers.find(member=>member.id===id);
    return row&&(localMemberEditor||familyWorkspace.isOwner||row.userId===currentUserId)?row:null;
  };
  const memberDetailsKey=(member:FamilyMember)=>JSON.stringify([member.id,member.userId??null,member.name,member.email??null,member.color,member.avatar??null]);

  // A scoped draft is initialized only by opening (or explicitly reloading)
  // an authorized member. Optimistic snapshots/rollback never rewrite it.
  const [editName, setName] = useState('');
  const [editEmail, setEmail] = useState('');
  const [editColor, setColor] = useState(MEMBER_PRESET_COLORS[0]);
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const [isSaveToastVisible, setIsSaveToastVisible] = useState(false);
  const [memberEditSession,setMemberEditSession]=useState<{scope:string;row:FamilyMember;detailsKey:string}|null>(null);
  const [memberEditFailure,setMemberEditFailure]=useState<string|null>(null);
  const memberSavePending=useRef(false);
  const pendingMemberOpener=useRef<{scope:string;id:string}|null>(null);
  const pendingMemberId=!memberAuthorityReady&&currentFamilyId===activeFamilyId&&familyWorkspace.membersStatus==='pending'&&pendingMemberOpener.current?.scope===memberEditScope?pendingMemberOpener.current.id:null;
  // Keep the initiating button's DOM identity during a same-scope pending
  // snapshot, but scrub its label/details and all other unconfirmed rows.
  const visibleMemberRows:FamilyMember[]=memberAuthorityReady?confirmedMembers:pendingMemberId?[{id:pendingMemberId,name:'',color:MEMBER_PRESET_COLORS[0]}]:[];
  type MemberEditFocusHold={root:HTMLElement;previous:HTMLElement|null;scope:string;memberId:string};
  const memberFailedFocus=useRef<MemberEditFocusHold|null>(null);
  const selectedMember=memberEditSession?.scope===memberEditScope&&memberEditSession.row.id===editingMemberId?memberEditSession.row:null;
  useLayoutEffect(()=>{if(memberAuthorityReady&&!selectedMember)pendingMemberOpener.current=null;},[memberAuthorityReady,selectedMember]);
  const latestEditableMember=selectedMember?editableMember(selectedMember.id):null;
  const memberEditStale=Boolean(latestEditableMember&&memberEditSession&&memberDetailsKey(latestEditableMember)!==memberEditSession.detailsKey);
  const beginMemberEdit=(id:string)=>{
    if(memberSavePending.current)return;
    const row=editableMember(id);
    if(!row)return;
    memberFailedFocus.current=null;setMemberEditFailure(null);
    pendingMemberOpener.current={scope:memberEditScope,id:row.id};
    setMemberEditSession({scope:memberEditScope,row:{...row},detailsKey:memberDetailsKey(row)});
    setName(typeof row.name==='string'?row.name:'');setEmail(row.email||'');setColor(row.color||MEMBER_PRESET_COLORS[0]);setErrors({});
    setEditingMemberId(id);
  };
  const closeMemberEdit=()=>{
    if(memberSavePending.current||isDeletingMember)return;
    memberFailedFocus.current=null;setMemberEditFailure(null);setMemberEditSession(null);setEditingMemberId(null);setErrors({});
  };

  // Profile attribution must follow Firebase UID, never a display-name/email guess.
  const mappedMember = useMemo(() => (
    currentUserId ? confirmedMembers.find(m => m.userId === currentUserId) || null : null
  ), [confirmedMembers, currentUserId]);
  const canBindProfile=Boolean(memberAuthorityReady&&currentUserId&&!householdPersonal&&(localMemberEditor||familyWorkspace.policy==='family'));
  const profileTargetAllowed=(member:FamilyMember)=>member.userId===currentUserId||(member.userId==null&&(member.isAdmin===undefined||member.isAdmin===false));

  const [isBindingProfile, setIsBindingProfile] = useState(false);
  const profileBindingPending=useRef(false);
  const profileScope=JSON.stringify([currentFamilyId,currentUserId,householdPersonal,familyWorkspace.policy]);
  const profileFocusHold=useRef<{scope:string;root:HTMLElement;select:HTMLSelectElement}|null>(null);
  useLayoutEffect(()=>{
    if(isBindingProfile)return;
    const hold=profileFocusHold.current;profileFocusHold.current=null;
    if(!hold||hold.scope!==profileScope||!hold.root.isConnected||!hold.root.matches('[role=dialog][aria-modal=true][aria-label="Профиль для новых операций"]')||hold.root.closest('[inert]')||!hold.root.getClientRects().length||getComputedStyle(hold.root).visibility==='hidden')return;
    if(document.activeElement!==hold.root&&document.activeElement!==document.body)return;
    const select=hold.select;
    if(!canBindProfile&&familyWorkspace.membersStatus==='pending'&&select.isConnected){profileFocusHold.current=hold;return;}
    const target=select.isConnected&&hold.root.contains(select)&&!select.disabled&&!select.closest('[inert]')&&select.getClientRects().length&&getComputedStyle(select).visibility!=='hidden'?select:hold.root;
    target.focus({preventScroll:true});
  });

  const handleBindProfile = useCallback(async (targetMemberId: string,source:HTMLSelectElement) => {
    if (profileBindingPending.current||isBindingProfile||!canBindProfile||(!localMemberEditor&&!navigator.onLine)) return;
    if(targetMemberId===GUEST_MODE_ID?!mappedMember:!confirmedMembers.some(row=>row.id===targetMemberId&&profileTargetAllowed(row)))return;
    const feedbackScope=currentWarmFeedbackScope();
    try {
      const updated = bindFamilyProfile(confirmedMembers, currentUserId, targetMemberId);
      profileFocusHold.current=null;
      const root=source.closest<HTMLElement>('[role=dialog][aria-modal=true][aria-label="Профиль для новых операций"]');
      if(root?.isConnected&&!root.closest('[inert]')&&root.getClientRects().length&&getComputedStyle(root).visibility!=='hidden'&&(document.activeElement===source||document.activeElement===document.body)){
        // A disabled select otherwise drops native keyboard focus to BODY.
        root.focus({preventScroll:true});
        profileFocusHold.current={scope:profileScope,root,select:source};
      }
      profileBindingPending.current=true;setIsBindingProfile(true);
      await onUpdateMembers(updated);
      if(feedbackScope!==currentWarmFeedbackScope())return;
      triggerWarmFeedback("success");
      if (targetMemberId === GUEST_MODE_ID) {
        toast.success('Сессия переключена в гостевой режим');
      } else {
        const selected = confirmedMembers.find(m => m.id === targetMemberId);
        toast.success(`Профиль «${selected?.name || ''}» привязан к вашему аккаунту`);
      }
    } catch (error) {
      if(feedbackScope===currentWarmFeedbackScope())toast.error('Не удалось изменить привязку профиля. Повторите попытку.');
    } finally {
      profileBindingPending.current=false;setIsBindingProfile(false);
    }
  }, [confirmedMembers, currentUserId, onUpdateMembers, isBindingProfile, canBindProfile, localMemberEditor, mappedMember, profileScope]);

  // Handlers for name & email inputs in editor panel
  const handleNameChange = (val: string) => {
    setName(val);
    const result = validateMemberName(val);
    setErrors(prev => ({ ...prev, name: result.isValid ? undefined : result.error }));
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    const result = validateMemberEmail(val);
    setErrors(prev => ({ ...prev, email: result.isValid ? undefined : result.error }));
  };

  const handleColorChange = (newColor: string) => {
    setColor(newColor);
    triggerHaptic();
  };

  // Save member modifications
  const [isSavingMember, setIsSavingMember] = useState(false);
  useLayoutEffect(()=>{
    if(isSavingMember)return;
    const hold=memberFailedFocus.current;memberFailedFocus.current=null;
    if(!hold||hold.scope!==memberEditScope||hold.memberId!==selectedMember?.id||!hold.root.isConnected||!hold.root.matches('[role=dialog][aria-modal=true][aria-label="Редактирование участника"]')||hold.root.closest('[inert]')||!hold.root.getClientRects().length||getComputedStyle(hold.root).visibility==='hidden')return;
    if(document.activeElement!==hold.root&&document.activeElement!==document.body)return;
    const previous=hold.previous;
    if(!latestEditableMember&&familyWorkspace.membersStatus==='pending'&&previous?.isConnected){memberFailedFocus.current=hold;return;}
    const target=previous?.isConnected&&hold.root.contains(previous)&&!previous.matches(':disabled')&&!previous.closest('[inert]')&&previous.getClientRects().length&&getComputedStyle(previous).visibility!=='hidden'?previous:hold.root;
    target.focus({preventScroll:true});
  });
  const handleSaveMemberDetails = async (event:React.MouseEvent<HTMLButtonElement>) => {
    if (!editingMemberId || !selectedMember || !latestEditableMember || memberEditStale || memberSavePending.current || isSavingMember || isDeletingMember || (!localMemberEditor&&!navigator.onLine)) return;
    const nameVal = validateMemberName(editName);
    const emailVal = validateMemberEmail(editEmail);

    if (!nameVal.isValid || !emailVal.isValid) {
      setErrors({ name: nameVal.error, email: emailVal.error });
      toast.error('Проверьте правильность заполнения полей');
      return;
    }

    const feedbackScope=currentWarmFeedbackScope();
    const updated = confirmedMembers.map(m => m.id === editingMemberId ? {
      ...m,
      name: editName.trim(),
      email: editEmail.trim().toLowerCase() || undefined,
      color: editColor,
    } : m);

    memberFailedFocus.current=null;setMemberEditFailure(null);
    const root=event.currentTarget.closest<HTMLElement>('[role=dialog][aria-modal=true][aria-label="Редактирование участника"]');
    let heldFocus:MemberEditFocusHold|null=null;
    if(root?.isConnected&&!root.closest('[inert]')&&root.getClientRects().length&&getComputedStyle(root).visibility!=='hidden'){
      const focused=document.activeElement;
      if(focused===document.body||root.contains(focused)){
        const previous=focused instanceof HTMLElement&&focused!==root&&root.contains(focused)?focused:null;
        root.focus({preventScroll:true});heldFocus={root,previous,scope:memberEditScope,memberId:editingMemberId};
      }
    }
    memberSavePending.current=true;setIsSavingMember(true);
    try {
      await onUpdateMembers(updated);
      if(feedbackScope!==currentWarmFeedbackScope())return;
      triggerWarmFeedback("success");
      setIsSaveToastVisible(true);
      setMemberEditSession(null);setEditingMemberId(null);
      toast.success('Профиль участника успешно обновлен!');
      setTimeout(() => setIsSaveToastVisible(false), 2500);
    } catch (error) {
      console.error('Failed to save family member details:',error);
      if(feedbackScope!==currentWarmFeedbackScope())return;
      memberFailedFocus.current=heldFocus;
      const denied=typeof error==='object'&&error!==null&&'code' in error&&['permission-denied','firestore/permission-denied'].includes(String(error.code));
      setMemberEditFailure(denied?'Нет прав на сохранение профиля. Ваши изменения сохранены в форме. Проверьте доступ и повторите попытку.':'Не удалось сохранить профиль. Ваши изменения сохранены в форме. Повторите попытку.');
    } finally {
      memberSavePending.current=false;setIsSavingMember(false);
    }
  };

  // Delete family member profile
  const [isDeletingMember,setIsDeletingMember]=useState(false);
  const handleDeleteMember = async () => {
    if (!editingMemberId || !selectedMember || !latestEditableMember || memberEditStale || isDeletingMember || isSavingMember || !confirmedJointOwner || !navigator.onLine) return;
    if (confirmedMembers.length <= 1 || !currentFamilyId) {
      toast.error('Удаление недоступно без активной семьи или для единственного участника');
      return;
    }
    const target=latestEditableMember;
    if(!target)return;
    if(target.userId || target.isAdmin || target.email || transactions.some(t=>t.memberId===target.id)){
      toast.error('Профиль связан с аккаунтом, приглашением или историей. Удаление недоступно.');
      return;
    }
    if(!window.confirm(`Удалить неиспользуемый профиль «${target.name}»?`))return;
    const feedbackScope=currentWarmFeedbackScope();
    setIsDeletingMember(true);
    try {
      await deleteUnusedFamilyProfile(currentFamilyId,target.id);
      if(feedbackScope!==currentWarmFeedbackScope())return;
      triggerWarmFeedback("remove");
      toast.success('Неиспользуемый профиль удалён');
      setEditingMemberId(null);
    } catch(error){
      if(feedbackScope===currentWarmFeedbackScope())toast.error(error instanceof Error?error.message:'Не удалось удалить профиль');
    } finally {setIsDeletingMember(false);}
  };

  // Create new user/participant profile
  const handleCreateNewMember = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(!confirmedJointOwner||isSendingInvite||!navigator.onLine)return;
    const nameVal = validateMemberName(inviteName);
    const emailVal = validateMemberEmail(inviteEmail);

    if (!nameVal.isValid) {
      toast.error(nameVal.error || 'Некорректное имя');
      return;
    }
    if (!emailVal.isValid) {
      toast.error(emailVal.error || 'Некорректный e-mail');
      return;
    }

    const feedbackScope=currentWarmFeedbackScope();
    const newId = Math.random().toString(36).substring(2, 11);
    const newMember: FamilyMember = {
      id: newId,
      name: inviteName.trim(),
      email: inviteEmail.trim().toLowerCase() || undefined,
      color: inviteColor,
    };

    if (!currentFamilyId) {
      toast.error('Для приглашения нужен активный семейный аккаунт');
      return;
    }

    setInviteFailure(null);
    const heldFocus=holdInviteFocus(e.currentTarget);
    setIsSendingInvite(true);
    try {
      await createFamilyMemberWithInvitation(currentFamilyId, newMember, confirmedMembers);
      if(feedbackScope!==currentWarmFeedbackScope())return;
      triggerWarmFeedback("success");
      // Firestore subscription updates the shared member list on both devices.
      toast.success(inviteEmail.trim()
        ? 'Участник и приглашение сохранены. Второй пользователь увидит его при входе с указанным email; письмо не отправляется.'
        : 'Профиль участника сохранён в семье');
      setIsInviteModalOpen(false);
      setInviteName('');
      setInviteEmail('');
      setEditingMemberId(null);
    } catch (err) {
      console.error('Failed to create family member invitation:', err);
      if(feedbackScope!==currentWarmFeedbackScope())return;
      inviteFailedFocus.current=heldFocus;
      const denied=typeof err==='object'&&err!==null&&'code' in err&&['permission-denied','firestore/permission-denied'].includes(String(err.code));
      setInviteFailure({scope:inviteScope,message:denied
        ? 'Нет доступа для создания участника. Данные в форме сохранены. Проверьте права в семье и повторите попытку.'
        : 'Не удалось сохранить участника. Данные в форме сохранены. Повторите попытку.'});
    } finally {
      setIsSendingInvite(false);
    }
  };

  return (
    <div className="terra-members-workspace w-full max-w-full min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Участники семьи</h3><button type="button" disabled={memberAuthorityReady&&!confirmedJointOwner} aria-disabled={!confirmedJointOwner||undefined} onClick={()=>{if(!confirmedJointOwner)return;setInviteFailure(null);setIsInviteModalOpen(true);}} className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] text-sm font-semibold flex items-center gap-2 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><UserPlus size={18}/> Пригласить участника</button></div>
      
      {/* ──────────────────────────────────────────────────────────── */}
      {/* DESKTOP PC LAYOUT (lg and up) */}
      {/* ──────────────────────────────────────────────────────────── */}
      <div className="terra-members-compact terra-v62-members space-y-3">
        
        {/* Card: Ваш профиль в семье */}
        <SettingsDisclosure title="Профиль для новых операций" description={!memberAuthorityReady?'Данные не подтверждены':mappedMember?mappedMember.name:'Гостевой режим'} icon={<User size={18}/>} busy={isBindingProfile}>
          <div className="flex items-center gap-3">
            <div 
              className="terra-settings-glyph w-9 h-9 flex items-center justify-center font-semibold text-base shrink-0" aria-hidden="true"
              style={{'--settings-glyph-color':mappedMember?.color || '#4A7C59'} as React.CSSProperties}
            >
              {mappedMember ? mappedMember.name.slice(0, 2).toUpperCase() : 'Г'}
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-[10px] font-bold tracking-wider text-gray-400 dark:text-gray-500 uppercase block">
                Ваша текущая роль
              </span>
              <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                {!memberAuthorityReady?'Данные не подтверждены':mappedMember ? mappedMember.name : 'Гость / Наблюдатель'}
              </p>
            </div>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            Новые операции можно сохранять только после привязки вашего аккаунта к участнику семьи.
          </p>
          
          <div className="flex flex-col gap-1.5 pt-1">
            <label className="text-[10px] font-bold tracking-wider text-gray-400 dark:text-gray-500 uppercase">
              Сменить активный профиль:
            </label>
            <div className="relative w-full">
              <select 
                aria-label="Профиль для новых операций" value={!memberAuthorityReady?'':mappedMember ? mappedMember.id : GUEST_MODE_ID}
                onChange={(e) => void handleBindProfile(e.target.value,e.currentTarget)}
                    disabled={isBindingProfile||!canBindProfile}
                className="w-full min-h-[46px] appearance-none bg-gray-50 dark:bg-[#18191C] text-gray-900 dark:text-white border border-gray-200/50 dark:border-white/5 text-xs sm:text-sm font-bold rounded-xl px-3.5 pr-10 focus:outline-none focus:bg-gray-100 dark:focus:bg-[#1E2023] transition-colors cursor-pointer"
              >
                {!memberAuthorityReady?<option value="">Подтверждение данных…</option>:<>
                  {confirmedMembers.map(m => (
                    <option key={m.id} value={m.id} disabled={!profileTargetAllowed(m)}>
                      {m.name} {mappedMember?.id === m.id ? '(Вы)' : ''}
                    </option>
                  ))}
                  <option value={GUEST_MODE_ID}>Гостевой режим</option>
                </>}
              </select>
              <ChevronDown size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
          </div>
        </SettingsDisclosure>

        {/* Section: Список участников */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                Список участников
              </h3>
              <span className="text-xs text-[var(--terra-muted)]">
                {memberAuthorityReady?confirmedMembers.length:'—'}
              </span>
            </div>
            
          </div>

          {!memberAuthorityReady&&<p role="status" className="text-sm text-[var(--terra-muted)]">Данные участников не подтверждены. Дождитесь актуальной загрузки.</p>}
          <div className="space-y-3">
            {visibleMemberRows.map(m => {
              const stats = calculateMemberStats(m.id, transactions);
              const isSelected = selectedMember?.id === m.id;
              const initials = m.name ? m.name.charAt(0).toUpperCase() : 'У';
              const editable=Boolean(editableMember(m.id));
              const accessLabel=memberAuthorityReady&&confirmedMembers.some(row=>row.id===m.id)?'Только просмотр':'Доступ не подтверждён';

              return (
                <button type="button" aria-pressed={isSelected} aria-label={!memberAuthorityReady?'Подтверждение данных профиля':editable?`Редактировать участника: ${m.name}`:`Участник: ${m.name}. ${accessLabel}`}
                  key={m.id} data-family-member-id={memberAuthorityReady?m.id:undefined} data-member-editable={editable} disabled={memberAuthorityReady&&!editable} aria-disabled={!memberAuthorityReady||undefined}
                  onClick={() => {
                    if(!editable)return;
                    triggerHaptic();beginMemberEdit(m.id);
                  }}
                  className="terra-member-row w-full text-left min-h-[56px] py-3 cursor-pointer disabled:cursor-default transition-colors motion-reduce:transition-none"
                >
                  {!memberAuthorityReady?<span className="text-sm text-[var(--terra-muted)]">Подтверждение данных профиля…</span>:<div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div 
                        className="terra-settings-glyph w-9 h-9 font-semibold text-base flex items-center justify-center shrink-0" aria-hidden="true"
                        style={{'--settings-glyph-color':m.color || '#4A7C59'} as React.CSSProperties}
                      >
                        {initials}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="terra-settings-member-name text-base font-semibold">
                            {m.name}
                          </span>
                          {mappedMember?.id === m.id && (
                            <span className="text-xs font-medium text-[var(--terra-muted)]">
                              Это вы
                            </span>
                          )}
                          {!editable&&<span className="text-xs font-medium text-[var(--terra-muted)]">{accessLabel}</span>}
                        </div>
                        <span className="text-[11px] text-gray-400 dark:text-gray-500 truncate mt-0.5">
                          {m.email || 'Локальный профиль'} · Операций: {stats.transactionCount}
                        </span>
                      </div>
                    </div>
                  </div>}

                </button>
              );
            })}
          </div>
        </section>

        {/* Card: Панель параметров участника (Mobile version of the drawer) */}
        <AnimatePresence>{selectedMember && (
          <SettingsEditorDialog title="Редактирование участника" busy={isSavingMember||isDeletingMember} onClose={closeMemberEdit}><div className="terra-settings-group">
            <div className="flex flex-col">
              <h3 className="text-base font-semibold text-[var(--terra-ink)]">Редактирование участника</h3>
              <span className="text-xs text-gray-400 dark:text-gray-500 font-semibold">
                {latestEditableMember?`Редактируется: ${selectedMember.name}`:'Данные профиля не подтверждены'}
              </span>
            </div>

            {!isSavingMember&&!isDeletingMember&&!latestEditableMember&&<p role="status" className="text-sm text-[var(--terra-muted)]">Доступ для редактирования сейчас не подтверждён. Изменения в форме сохранены.</p>}
            {!isSavingMember&&!isDeletingMember&&memberEditStale&&<div role="alert" data-testid="family-member-edit-stale" className="rounded-xl bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)] p-3 text-sm space-y-2">Профиль изменился в другой сессии. Проверьте сохранённые данные перед повторным редактированием.
              <button type="button" onClick={()=>beginMemberEdit(selectedMember.id)} className="min-h-[44px] px-3 rounded-xl border border-[var(--terra-border)] font-semibold">Загрузить сохранённые данные</button>
            </div>}
            <div className={latestEditableMember?"flex flex-col gap-3.5":"hidden"} aria-hidden={!latestEditableMember||undefined}>
              {/* Displayed Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Отображаемое имя
                </label>
                <input 
                  type="text"
                  aria-label="Отображаемое имя" value={latestEditableMember?editName:''} disabled={isSavingMember||isDeletingMember||!latestEditableMember}
                  onChange={e => handleNameChange(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 bg-gray-50 dark:bg-[#18191C] text-gray-900 dark:text-white border border-gray-200 dark:border-white/5 text-xs sm:text-sm font-semibold rounded-xl focus:outline-none focus:bg-gray-100 dark:focus:bg-[#1E2023] transition-colors"
                />
                {errors.name && (
                  <p className="text-[11px] text-red-500 flex items-center gap-1 pt-0.5">
                    <AlertCircle size={11} />
                    <span>{errors.name}</span>
                  </p>
                )}
              </div>

              {/* Email Invitation */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Email для приглашения
                </label>
                <input 
                  type="email"
                  aria-label="Email для приглашения" value={latestEditableMember?editEmail:''} disabled={isSavingMember||isDeletingMember||!latestEditableMember}
                  onChange={e => handleEmailChange(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 bg-gray-50 dark:bg-[#18191C] text-gray-900 dark:text-white border border-gray-200 dark:border-white/5 text-xs sm:text-sm rounded-xl focus:outline-none focus:bg-gray-100 dark:focus:bg-[#1E2023] transition-colors"
                />
                {errors.email && (
                  <p className="text-[11px] text-red-500 flex items-center gap-1 pt-0.5">
                    <AlertCircle size={11} />
                    <span>{errors.email}</span>
                  </p>
                )}
              </div>

              {/* Swatches color picker */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Цветовой маркер
                </label>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 py-1">
                  {MEMBER_PRESET_COLORS.map(c => {
                    const isSelected = Boolean(latestEditableMember)&&editColor.toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => handleColorChange(c)} disabled={isSavingMember||isDeletingMember||!latestEditableMember}
                        className={`h-9 rounded-xl transition-all cursor-pointer flex items-center justify-center relative ${
                          isSelected 
                            ? 'ring-2 ring-offset-2 ring-[#4A7C59] scale-102 border-2 border-white dark:border-[#202225]' 
                            : 'opacity-85 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c }}
                      >
                        {isSelected && <Check size={16} className="text-white drop-shadow-xs" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Actions list */}
            <div className="flex flex-col gap-3 pt-2">
              {/* Delete profile */}
              <button 
                type="button"
                onClick={handleDeleteMember}
                       disabled={isDeletingMember || isSavingMember || !confirmedJointOwner || !latestEditableMember || memberEditStale}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 text-red-500 font-bold text-xs py-2 px-2 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl transition-colors cursor-pointer"
              >
                <Trash2 size={16} />
                <span>Удалить профиль</span>
              </button>

              {memberEditFailure&&<p role="alert" data-testid="family-member-edit-error" className="rounded-xl bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)] p-3 text-sm break-words">{memberEditFailure}</p>}
              <div className="grid grid-cols-2 gap-2">
                <button 
                  type="button"
                  onClick={closeMemberEdit} disabled={isSavingMember||isDeletingMember}
                  className="min-h-[44px] px-4 py-2.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10 text-gray-700 dark:text-gray-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Отменить
                </button>
                <button 
                  type="button"
                  onClick={handleSaveMemberDetails}
                         disabled={isSavingMember||isDeletingMember||!latestEditableMember||memberEditStale}
                  className="min-h-[44px] min-w-0 px-2 py-2.5 bg-[#4A7C59] hover:bg-[#3d6749] text-white text-xs font-bold rounded-xl transition-colors whitespace-normal break-words flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check size={14} className="shrink-0"/>
                  <span className="min-w-0 [overflow-wrap:anywhere]">Сохранить участника</span>
                </button>
              </div>
            </div>
          </div></SettingsEditorDialog>
        )}</AnimatePresence>
      </div>

      {/* ──────────────────────────────────────────────────────────── */}
      {/* MODULAR INVITE MEMBER DIALOG */}
      {/* ──────────────────────────────────────────────────────────── */}
      {createPortal(<AnimatePresence>
        {isInviteModalOpen && (
          <div data-solis-portal="true" className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              {...inviteSurface} role="dialog" aria-modal="true" aria-label="Приглашение участника" aria-busy={isSendingInvite}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="terra-invite-dialog w-full max-w-md h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[90dvh] bg-[var(--terra-surface)] rounded-none sm:rounded-2xl p-4 sm:p-5 shadow-2xl border-0 sm:border border-gray-200 dark:border-white/10 space-y-4 overflow-y-auto no-scrollbar pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
            >
              <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-white/5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#4A7C59] flex items-center justify-center">
                    <UserPlus size={18} />
                  </div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white font-headline">
                    Приглашение участника
                  </h3>
                </div>
                <button 
                  type="button" 
                  onClick={closeInvite} disabled={isSendingInvite} aria-label="Закрыть приглашение"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateNewMember} className="space-y-4 pt-1">
                <div className="space-y-1">
                  <label htmlFor="invite-member-name" className="block text-sm font-medium">
                    Имя участника <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="invite-member-name" type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Например: Мария"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#18191C] border border-gray-200 dark:border-white/10 text-xs sm:text-sm font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4A7C59]"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="invite-member-email" className="block text-sm font-medium">
                    Email для приглашения (необязательно)
                  </label>
                  <p className="text-xs text-[var(--terra-muted)]">Приглашение появится при входе с этим email. Письмо не отправляется.</p>
                  <input
                    id="invite-member-email" type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="maria@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-[#18191C] border border-gray-200 dark:border-white/10 text-xs sm:text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4A7C59]"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                    Цвет маркера участника
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {MEMBER_PRESET_COLORS.map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setInviteColor(c)} aria-pressed={inviteColor===c} aria-label={`Цвет участника ${MEMBER_PRESET_COLORS.indexOf(c)+1}`}
                        className={`min-h-[44px] rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                          inviteColor === c 
                            ? 'ring-2 ring-offset-2 ring-[#4A7C59] scale-102 border-2 border-white dark:border-[#202225]' 
                            : 'opacity-85 hover:opacity-100 hover:scale-101'
                        }`}
                        style={{ backgroundColor: c }}
                      >
                        {inviteColor === c && <Check size={15} className="text-white" />}
                      </button>
                    ))}
                  </div>
                </div>

                {inviteFailure?.scope===inviteScope&&<p role="alert" data-testid="family-invite-error" className="rounded-xl bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)] p-3 text-sm break-words">{inviteFailure.message}</p>}
                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeInvite} disabled={isSendingInvite}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 text-xs font-bold transition-all cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={isSendingInvite || !confirmedJointOwner || !inviteName.trim()}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] font-semibold text-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isSendingInvite ? 'Приглашение...' : 'Создать участника'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,document.body)}
    </div>
  );
};

export default MembersSettingsSection;
