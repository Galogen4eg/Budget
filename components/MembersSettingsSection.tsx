import {currentWarmFeedbackScope,triggerWarmFeedback} from '../utils/warmFeedback';
import React, { useState, useMemo, useCallback, useEffect } from 'react';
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
  const { user } = useAuth();
  const currentUserEmail = user?.email || 'Локальный пользователь';
  const currentUserId = user?.uid || null;

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);

  // State for invite modal inputs
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteColor, setInviteColor] = useState(MEMBER_PRESET_COLORS[0]);
  const [isSendingInvite, setIsSendingInvite] = useState(false);
  const closeInvite=()=>{if(!isSendingInvite)setIsInviteModalOpen(false);};
  const inviteSurface=useModalSurface(closeInvite,{enabled:isInviteModalOpen,initialSelector:"#invite-member-name"});
  useModalBackHandler(isInviteModalOpen,closeInvite);

  // States for selected editing member
  const [editName, setName] = useState('');
  const [editEmail, setEmail] = useState('');
  const [editColor, setColor] = useState(MEMBER_PRESET_COLORS[0]);
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const [isSaveToastVisible, setIsSaveToastVisible] = useState(false);

  // Load editing member fields
  const selectedMember = useMemo(() => {
    return members.find(m => m.id === editingMemberId) || null;
  }, [members, editingMemberId]);

  useEffect(() => {
    if (selectedMember) {
      setName(selectedMember.name);
      setEmail(selectedMember.email || '');
      setColor(selectedMember.color || MEMBER_PRESET_COLORS[0]);
      setErrors({});
    }
  }, [selectedMember, editingMemberId]);

  // Profile attribution must follow Firebase UID, never a display-name/email guess.
  const mappedMember = useMemo(() => (
    currentUserId ? members.find(m => m.userId === currentUserId) || null : null
  ), [members, currentUserId]);

  const [isBindingProfile, setIsBindingProfile] = useState(false);

  const handleBindProfile = useCallback(async (targetMemberId: string) => {
    if (isBindingProfile||householdPersonal) return;
    const feedbackScope=currentWarmFeedbackScope();
    try {
      const updated = bindFamilyProfile(members, currentUserId, targetMemberId);
      setIsBindingProfile(true);
      await onUpdateMembers(updated);
      if(feedbackScope===currentWarmFeedbackScope())triggerWarmFeedback("success");
      if (targetMemberId === GUEST_MODE_ID) {
        toast.success('Сессия переключена в гостевой режим');
      } else {
        const selected = members.find(m => m.id === targetMemberId);
        toast.success(`Профиль «${selected?.name || ''}» привязан к вашему аккаунту`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось привязать профиль');
    } finally {
      setIsBindingProfile(false);
    }
  }, [members, currentUserId, onUpdateMembers, isBindingProfile, householdPersonal]);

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
  const handleSaveMemberDetails = async () => {
    if (!editingMemberId || isSavingMember || isDeletingMember) return;
    const nameVal = validateMemberName(editName);
    const emailVal = validateMemberEmail(editEmail);

    if (!nameVal.isValid || !emailVal.isValid) {
      setErrors({ name: nameVal.error, email: emailVal.error });
      toast.error('Проверьте правильность заполнения полей');
      return;
    }

    const feedbackScope=currentWarmFeedbackScope();
    const updated = members.map(m => m.id === editingMemberId ? {
      ...m,
      name: editName.trim(),
      email: editEmail.trim().toLowerCase() || undefined,
      color: editColor,
    } : m);

    setIsSavingMember(true);
    try {
      await onUpdateMembers(updated);
      if(feedbackScope===currentWarmFeedbackScope())triggerWarmFeedback("success");
      setIsSaveToastVisible(true);
      setEditingMemberId(null);
      toast.success('Профиль участника успешно обновлен!');
      setTimeout(() => setIsSaveToastVisible(false), 2500);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось сохранить профиль участника');
    } finally {
      setIsSavingMember(false);
    }
  };

  // Delete family member profile
  const [isDeletingMember,setIsDeletingMember]=useState(false);
  const handleDeleteMember = async () => {
    if (!editingMemberId || isDeletingMember || isSavingMember || householdPersonal || !isHouseholdOwner) return;
    if (members.length <= 1 || !currentFamilyId) {
      toast.error('Удаление недоступно без активной семьи или для единственного участника');
      return;
    }
    const target=members.find(m=>m.id===editingMemberId);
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
      if(feedbackScope===currentWarmFeedbackScope())triggerWarmFeedback("remove");
      toast.success('Неиспользуемый профиль удалён');
      setEditingMemberId(null);
    } catch(error){
      toast.error(error instanceof Error?error.message:'Не удалось удалить профиль');
    } finally {setIsDeletingMember(false);}
  };

  // Create new user/participant profile
  const handleCreateNewMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if(householdPersonal||!isHouseholdOwner||isSendingInvite)return;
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

    setIsSendingInvite(true);
    try {
      await createFamilyMemberWithInvitation(currentFamilyId, newMember, members);
      if(feedbackScope===currentWarmFeedbackScope())triggerWarmFeedback("success");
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
      toast.error(err instanceof Error ? err.message : 'Не удалось сохранить участника и приглашение');
    } finally {
      setIsSendingInvite(false);
    }
  };

  return (
    <div className="terra-members-workspace w-full max-w-full min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-semibold">Участники семьи</h3><button type="button" disabled={householdPersonal||!isHouseholdOwner} onClick={()=>setIsInviteModalOpen(true)} className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] text-sm font-semibold flex items-center gap-2 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><UserPlus size={18}/> Пригласить участника</button></div>
      
      {/* ──────────────────────────────────────────────────────────── */}
      {/* DESKTOP PC LAYOUT (lg and up) */}
      {/* ──────────────────────────────────────────────────────────── */}
      <div className="terra-members-compact terra-v62-members space-y-3">
        
        {/* Card: Ваш профиль в семье */}
        <SettingsDisclosure title="Профиль для новых операций" description={mappedMember?mappedMember.name:'Гостевой режим'} icon={<User size={18}/>} busy={isBindingProfile}>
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
                {mappedMember ? mappedMember.name : 'Гость / Наблюдатель'}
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
                aria-label="Профиль для новых операций" value={mappedMember ? mappedMember.id : GUEST_MODE_ID}
                onChange={(e) => void handleBindProfile(e.target.value)}
                    disabled={isBindingProfile||householdPersonal}
                className="w-full min-h-[46px] appearance-none bg-gray-50 dark:bg-[#18191C] text-gray-900 dark:text-white border border-gray-200/50 dark:border-white/5 text-xs sm:text-sm font-bold rounded-xl px-3.5 pr-10 focus:outline-none focus:bg-gray-100 dark:focus:bg-[#1E2023] transition-colors cursor-pointer"
              >
                {members.map(m => (
                  <option key={m.id} value={m.id} disabled={Boolean(m.userId && m.userId !== currentUserId)}>
                    {m.name} {mappedMember?.id === m.id ? '(Вы)' : ''}
                  </option>
                ))}
                <option value={GUEST_MODE_ID}>Гостевой режим</option>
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
                {members.length}
              </span>
            </div>
            
          </div>

          <div className="space-y-3">
            {members.map(m => {
              const stats = calculateMemberStats(m.id, transactions);
              const isSelected = editingMemberId === m.id;
              const initials = m.name ? m.name.charAt(0).toUpperCase() : 'У';

              return (
                <button type="button" aria-pressed={isSelected} aria-label={`Редактировать участника: ${m.name}`}
                  key={m.id}
                  onClick={() => {
                    triggerHaptic();
                    setEditingMemberId(m.id);
                  }}
                  className="terra-member-row w-full text-left min-h-[56px] py-3 cursor-pointer transition-colors motion-reduce:transition-none"
                >
                  <div className="flex items-start justify-between gap-3">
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
                        </div>
                        <span className="text-[11px] text-gray-400 dark:text-gray-500 truncate mt-0.5">
                          {m.email || 'Локальный профиль'} · Операций: {stats.transactionCount}
                        </span>
                      </div>
                    </div>
                  </div>

                </button>
              );
            })}
          </div>
        </section>

        {/* Card: Панель параметров участника (Mobile version of the drawer) */}
        {selectedMember && (
          <SettingsEditorDialog title="Редактирование участника" busy={isSavingMember||isDeletingMember} onClose={()=>setEditingMemberId(null)}><div className="terra-settings-group">
            <div className="flex flex-col">
              <h3 className="text-base font-semibold text-[var(--terra-ink)]">Редактирование участника</h3>
              <span className="text-xs text-gray-400 dark:text-gray-500 font-semibold">
                Редактируется: {selectedMember.name}
              </span>
            </div>

            <div className="flex flex-col gap-3.5">
              {/* Displayed Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Отображаемое имя
                </label>
                <input 
                  type="text"
                  aria-label="Отображаемое имя" value={editName}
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
                  aria-label="Email для приглашения" value={editEmail}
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
                    const isSelected = editColor.toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => handleColorChange(c)}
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
                       disabled={isDeletingMember || isSavingMember || householdPersonal || !isHouseholdOwner}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-1.5 text-red-500 font-bold text-xs py-2 px-2 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl transition-colors cursor-pointer"
              >
                <Trash2 size={16} />
                <span>Удалить профиль</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button 
                  type="button"
                  onClick={() => {
                    setEditingMemberId(null);setErrors({});
                  }}
                  className="min-h-[44px] px-4 py-2.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10 text-gray-700 dark:text-gray-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Отменить
                </button>
                <button 
                  type="button"
                  onClick={handleSaveMemberDetails}
                         disabled={isSavingMember}
                  className="min-h-[44px] min-w-0 px-2 py-2.5 bg-[#4A7C59] hover:bg-[#3d6749] text-white text-xs font-bold rounded-xl transition-colors whitespace-normal break-words flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check size={14} className="shrink-0"/>
                  <span className="min-w-0 [overflow-wrap:anywhere]">Сохранить участника</span>
                </button>
              </div>
            </div>
          </div></SettingsEditorDialog>
        )}
      </div>

      {/* ──────────────────────────────────────────────────────────── */}
      {/* MODULAR INVITE MEMBER DIALOG */}
      {/* ──────────────────────────────────────────────────────────── */}
      {createPortal(<AnimatePresence>
        {isInviteModalOpen && (
          <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs">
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
                    disabled={isSendingInvite || householdPersonal || !isHouseholdOwner || !inviteName.trim()}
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
