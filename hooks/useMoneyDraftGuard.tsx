import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { useModalBackHandler } from './useModalBackHandler';

type Guard = {
  active: boolean;
  snapshot: () => unknown;
  onClose: () => void;
  busy: () => boolean;
  title: string;
  closeChild?: () => boolean;
  onResume?: () => void;
};

// One history owner per opt-in Money editor. Never store draft contents in history.
export function useMoneyDraftGuard({active,snapshot,onClose,busy,title,closeChild,onResume}:Guard) {
  const initial = useRef<string | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const [confirming,setConfirming] = useState(false);
  const [leaving,setLeaving] = useState(false);
  const restore = useRef(false);

  useLayoutEffect(() => {
    if (!active) {
      initial.current = null;
      pending.current = null;
      restore.current = false;
      setConfirming(false);
      setLeaving(false);
      return;
    }
    // Read once per opening, after the form (including uncontrolled inputs) mounts.
    initial.current = JSON.stringify(snapshot());
  }, [active]);

  function resume() {
    restore.current = true;
    setConfirming(false);
  }
  function discard() {
    if (busy() || !pending.current) return;
    setConfirming(false);
    setLeaving(true);
  }
  function tryLeave(next: () => void) {
    if (!active) { next(); return true; }
    if (leaving || busy()) return false;
    if (confirming) { resume(); return false; }
    if (closeChild?.()) return false;
    pending.current = next;
    if (JSON.stringify(snapshot()) !== initial.current) {
      setConfirming(true);
      return false;
    }
    setLeaving(true);
    return true;
  }
  const requestClose = () => tryLeave(onClose);
  useModalBackHandler(active && !leaving, requestClose, true, {releaseRootOnClose:true});
  useEffect(() => {
    if (leaving) {
      // Let the confirmation restore focus and the editor release its own entry first.
      const next = pending.current;
      pending.current = null;
      restore.current = false;
      // Keep history disarmed through the exit animation.
      if (active && !busy()) next?.();
      else if (active) setLeaving(false);
    } else if (active && !confirming && restore.current) {
      pending.current = null;
      restore.current = false;
      onResume?.();
    }
  }, [active,leaving,confirming]);

  const prompt = active && createPortal(
    <ConfirmationModal isOpen={confirming} title={title}
      message="Если выйти сейчас, изменения не сохранятся."
      cancelText="Продолжить редактирование" confirmText="Не сохранять"
      onClose={resume} onConfirm={discard}/>, document.body);
  return {requestClose,tryLeave,confirming,resume,discard,prompt,title};
}
