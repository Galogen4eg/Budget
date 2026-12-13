import React, { useEffect, useRef, useState } from 'react';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { useModalSurface } from './useDialogFocus';
import { useModalBackHandler } from './useModalBackHandler';

type Options = {
  itemId?: string;
  draft: readonly (string | number | boolean)[];
  onClose: () => void;
  busy?: boolean;
};

// Only the Money editor of an existing row participates. Do not change add/legacy flows.
export function useMoneyShoppingEditor({ itemId, draft, onClose, busy = false }: Options) {
  const active = itemId !== undefined;
  const [confirming, setConfirming] = useState(false);
  const original = useRef<string | null>(null);
  const current = JSON.stringify(draft);
  useEffect(() => {
    if (!active) {
      original.current = null;
      setConfirming(false);
    } else if (original.current === null) {
      original.current = current;
    }
  }, [active, current]);

  function requestClose() {
    if (busy) return false;
    if (active && original.current !== null && current !== original.current) {
      setConfirming(true);
      return false;
    }
    onClose();
    return true;
  }
  const surface = useModalSurface(requestClose, { enabled: active, initialSelector: '[data-shopping-editor-name]' });
  // The prompt is a state of this editor, not another browser history entry.
  // Back on the prompt resumes the same draft; Continue must not leave a stale step.
  useModalBackHandler(active, () => {
    if (confirming) {
      setConfirming(false);
      return false;
    }
    return requestClose();
  }, true, { releaseRootOnClose: true });

  // A touch on the row background, or a move to another aisle, can leave no live opener.
  useEffect(() => {
    if (itemId === undefined) return;
    const shell = surface.ref.current?.closest('[data-money-workspace-shell="shopping"]');
    return () => {
      requestAnimationFrame(() => {
        if (!shell?.isConnected || document.activeElement !== document.body) return;
        const row = shell.querySelector<HTMLElement>(`[data-shopping-id="${CSS.escape(itemId)}"] .terra-shopping-copy`);
        (row ?? shell.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
      });
    };
  }, [itemId, surface.ref]);

  return {
    active,
    requestClose,
    dialog: active ? { ...surface, role: 'dialog', 'aria-modal': true, 'aria-label': 'Редактировать товар' } : {},
    prompt: active && <ConfirmationModal
      isOpen={confirming}
      title="Отменить изменения товара?"
      message="Если выйти сейчас, изменения не сохранятся."
      cancelText="Продолжить редактирование"
      confirmText="Выйти без сохранения"
      onClose={() => setConfirming(false)}
      onConfirm={onClose}
    />,
  };
}
