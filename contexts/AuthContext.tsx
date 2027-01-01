import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  User, 
  onAuthStateChanged, 
  signInAnonymously, 
  signInWithPopup, 
  signInWithRedirect, 
  getRedirectResult,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification
} from 'firebase/auth';
import { auth, googleProvider, messaging } from '../firebase';
import { onMessage } from 'firebase/messaging';
import { disableCalendarPush } from '../utils/calendarPush';
import { getOrInitUserFamily, getPendingFamilyInvitation, joinFamily } from '../utils/db';
import { toast } from 'sonner';

interface AuthContextType {
  user: User | null;
  familyId: string | null;
  loading: boolean;
  isOfflineMode: boolean;
  loginWithGoogle: (targetFamilyId?: string) => Promise<void>;
  loginAnonymously: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string, familyId?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  enterDemoMode: () => void;
  logout: () => Promise<void>;
  retryMembership: () => void;
}

const AuthContext = createContext<AuthContextType>({ 
    user: null, 
    familyId: null, 
    loading: true, 
    isOfflineMode: false,
    loginWithGoogle: async () => {},
    loginAnonymously: async () => {},
    loginWithEmail: async () => {},
    registerWithEmail: async () => {},
    resetPassword: async () => {},
    enterDemoMode: () => {},
    logout: async () => {},
    retryMembership: () => {}
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [familyId, setFamilyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [membershipRetry, setMembershipRetry] = useState(0);
  const retryMembership = () => {
    if (loading || familyId || isOfflineMode || !user?.uid || auth.currentUser?.uid !== user.uid) return;
    setLoading(true);
    setMembershipRetry(value => value + 1);
  };

  useEffect(() => {
    if(!user?.uid || !messaging) return;
    // FCM delivers foreground data messages to the page rather than the SW.
    // This listener must stay active in every Budget section, not just Plans.
    return onMessage(messaging, payload => {
      const body=payload.data?.body;
      if(typeof body==='string' && body) toast.info(body);
    });
  },[user?.uid]);

  const enterDemoMode = () => {
      const mockUser = {
          uid: 'demo-local-user',
          displayName: 'Демо Пользователь',
          email: 'demo@local',
          isAnonymous: true,
          getIdToken: async () => 'mock',
          photoURL: null
      } as unknown as User;

      setUser(mockUser);
      setFamilyId(null);
      setIsOfflineMode(true);
      setLoading(false);
  };

  useEffect(() => {
    let generation=0;
    let unsubscribe: (() => void) | undefined;
    let isMounted = true;

    // Never expose a guessed family while Firestore membership is unresolved.
    // The loading state is cleared only after the auth callback finishes.

    // Run getRedirectResult in background without blocking onAuthStateChanged
    if (membershipRetry === 0) getRedirectResult(auth).catch((e) => {
      console.warn("Background redirect auth check:", e);
    });

    try {
      unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        const run=++generation;
        const active=()=>isMounted&&generation===run&&auth.currentUser?.uid===currentUser?.uid;
        if(!active())return;
        if(!currentUser){
          setUser(null);setFamilyId(null);setIsOfflineMode(false);setLoading(false);
          try{localStorage.removeItem('cached_familyId');}catch{}
          return;
        }
        setLoading(true);setUser(currentUser);setFamilyId(null);setIsOfflineMode(false);
        const publish=(fid:string)=>{
          if(!active())return;
          setFamilyId(fid);setIsOfflineMode(false);setLoading(false);
          try{localStorage.setItem('cached_familyId',fid);}catch{}
        };
        // Explicit join requests retain priority; ordinary invitation discovery
        // is not part of the critical path for an already signed-in account.
        let pendingFid:string|null=null;
        try{pendingFid=localStorage.getItem('pending_join_family');}catch{}
        try{
          if(pendingFid&&active()){
            if(window.confirm('Присоединиться к указанному семейному пространству? Для доступа требуется приглашение на email вашего аккаунта.')){
              try{
                await joinFamily(currentUser,pendingFid);
                if(!active())return;
                toast.success('Вы присоединились к семейному пространству');
              }catch(e){if(active())toast.error('Не удалось присоединиться к семейному пространству.');}
            }
            if(!active())return;
            try{localStorage.removeItem('pending_join_family');}catch{}
          }
          const fid=await getOrInitUserFamily(currentUser, active);
          if(!active())return;
          publish(fid);
          // Let React mount the verified workspace before nonessential work.
          if(!pendingFid)void (async()=>{
            try{
              const invitation=await getPendingFamilyInvitation(currentUser);
              if(!active()||!invitation||invitation.familyId===fid)return;
              const key='dismissed_family_invite_'+currentUser.uid+'_'+invitation.familyId;
              if(sessionStorage.getItem(key)==='1')return;
              if(!window.confirm('Вас пригласили в общее семейное пространство. Присоединиться? Ваши прежние данные не будут перенесены автоматически.')){
                sessionStorage.setItem(key,'1');return;
              }
              if(!active())return;
              setLoading(true);setFamilyId(null);
              try{
                await joinFamily(currentUser,invitation.familyId);
                if(!active())return;
                publish(await getOrInitUserFamily(currentUser, active));
              }catch(e){
                if(!active())return;
                // Re-read authoritative membership; do not restore an assumed family.
                try{publish(await getOrInitUserFamily(currentUser, active));}
                catch{if(active()){setFamilyId(null);setLoading(false);}}
                if(active())toast.error('Не удалось обработать приглашение.');
              }
            }catch(e){if(active())console.warn('Background family invitation unavailable',e);}
          })();
        }catch(e){
          if(!active())return;
          console.error('Family initialization failed',e);
          setFamilyId(null);setLoading(false);
        }
      });
    } catch (err) {
      console.error("Failed to attach auth listener:", err);
      if (isMounted) {
        setLoading(false);
      }
    }

    return () => {
      isMounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [membershipRetry]);

  const loginWithGoogle = async (targetFamilyId?: string) => {
      if (targetFamilyId?.trim()) {
          localStorage.setItem('pending_join_family', targetFamilyId.trim());
      }
      
      try {
          await signInWithPopup(auth, googleProvider);
      } catch (error: any) {
          const errorCode = error?.code || '';
          
          if (errorCode === 'auth/popup-closed-by-user' || errorCode === 'auth/cancelled-popup-request') {
              toast.info('Вход через Google отменён');
              localStorage.removeItem('pending_join_family');
              return;
          }

          if (errorCode === 'auth/unauthorized-domain') {
              toast.error(
                `Домен (${window.location.hostname}) не авторизован в Firebase Console. Добавьте его в Firebase Console -> Authentication -> Settings -> Authorized domains или используйте вход по Email.`
              );
              localStorage.removeItem('pending_join_family');
              return;
          }

          if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(errorCode)) {
              try {
                  await signInWithRedirect(auth, googleProvider);
              } catch (redirectErr: any) {
                  toast.error(`Не удалось перенаправить: ${redirectErr.message}`);
                  localStorage.removeItem('pending_join_family');
              }
          } else {
              toast.error(`Ошибка входа Google: ${error.message || errorCode}`);
              localStorage.removeItem('pending_join_family');
          }
      }
  };

  const loginWithEmail = async (email: string, pass: string) => {
      setLoading(true);
      try {
          await signInWithEmailAndPassword(auth, email, pass);
          toast.success('С возвращением!');
      } catch (e: any) {
          setLoading(false);
          throw e;
      }
  };

  const registerWithEmail = async (email: string, pass: string, targetFamilyId?: string) => {
      setLoading(true);
      try {
          const res = await createUserWithEmailAndPassword(auth, email, pass);
          if (targetFamilyId && targetFamilyId.trim()) {
              localStorage.setItem('pending_join_family',targetFamilyId.trim());
              try{await sendEmailVerification(res.user);toast.info('Подтвердите email по письму, затем войдите повторно для присоединения к семье.');}
              catch{toast.error('Аккаунт создан. Отправьте письмо подтверждения в настройках семьи.');}
          } else {
              toast.success('Добро пожаловать!');
          }
      } catch (e: any) {
          let msg = 'Ошибка при регистрации';
          if (e.code === 'auth/email-already-in-use') msg = 'Этот email уже занят';
          if (e.code === 'auth/weak-password') msg = 'Слишком слабый пароль (мин. 6 симв.)';
          setLoading(false);
          throw new Error(msg);
      }
  };

  const resetPassword = async (email: string) => {
      if (!email.trim()) {
          toast.error('Введите ваш email');
          return;
      }
      try {
          await sendPasswordResetEmail(auth, email.trim());
          toast.success(`Ссылка для сброса/задания пароля отправлена на ${email}`);
      } catch (e: any) {
          toast.error(`Ошибка отправки: ${e.message || 'Не удалось отправить письмо'}`);
      }
  };

  const loginAnonymously = async () => {
      setLoading(true);
      try {
          await signInAnonymously(auth);
      } catch (e: any) {
          enterDemoMode();
      }
  };

  const logout = async () => {
      if(user?.uid) {
        try { await disableCalendarPush(user.uid); }
        catch(error) {
          console.warn('Unable to unregister push before sign out',error);
          toast.error('Не удалось отписать устройство от push. Проверьте соединение при следующем входе.');
        }
      }
      await signOut(auth);
      setUser(null);
      setFamilyId(null);
      setIsOfflineMode(false);
  };

  return (
    <AuthContext.Provider value={{ 
        user, familyId, loading, isOfflineMode, 
        loginWithGoogle, loginAnonymously, loginWithEmail, registerWithEmail, 
        resetPassword, enterDemoMode, logout, retryMembership
    }}>
      {children}
    </AuthContext.Provider>
  );
};