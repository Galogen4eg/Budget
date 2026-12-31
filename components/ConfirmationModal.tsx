import { useModalSurface } from '../hooks/useDialogFocus';
import React, { useState } from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import { X, AlertTriangle } from 'lucide-react';

interface ConfirmationModalProps {
  owner?:'self'|'parent';
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  details?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
}

const ConfirmationContents: React.FC<ConfirmationModalProps & ModalVisitPhase> = ({
  present,onMotionExit,
  onClose,
  onConfirm,
  title,
  message,
  details,
  confirmText = 'Подтвердить',
  cancelText = 'Отмена',
  isDestructive = true
}) => {
  const [loading, setLoading] = useState(false);
  const [error,setError]=useState('');
  const surface=useModalSurface(()=>{if(!loading)onClose();},{enabled:present,initialSelector:'[data-confirm-cancel]'});

  const pose=useSolisModalMotion(present,onMotionExit,surface.ref);
  const handleConfirm = async () => {
    if(!present||loading)return;
    setError('');setLoading(true);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      console.error(e);setError('Не удалось выполнить действие. Попробуйте снова.');
    } finally {
      setLoading(false);
    }
  };

  return (
        <div data-solis-portal="true" data-solis-overlay-present={present} aria-hidden={!present||undefined} {...(!present?{inert:''}:{})} className={"fixed inset-0 z-[4000] flex items-center justify-center p-4"+(!present?" pointer-events-none":"")}>
          <motion.div initial={pose.reduced?false:{opacity:0}} animate={pose.scrim}
            onClick={present&&!loading?onClose:undefined} aria-hidden="true" className="absolute inset-0 bg-black/40"/>
          <motion.div {...surface} role={present?"alertdialog":undefined} aria-modal={present?"true":undefined} aria-label={present?title:undefined} aria-busy={present?loading:undefined}
            initial={pose.reduced?false:pose.closedPose} animate={pose.panel} data-solis-modal-surface="confirmation"
            style={!present?{height:pose.closedHeight}:undefined}
            className="terra-confirm-shell bg-[var(--terra-surface)] text-[var(--terra-ink)] border border-[var(--terra-border)] rounded-2xl shadow-lg max-w-sm w-full max-h-[90dvh] overflow-y-auto relative z-10 flex flex-col p-4 space-y-3"
          >
            {present&&<>{/* Header Icon & Title */}
            <div className="flex items-start gap-3.5">
              <div className={`p-2.5 rounded-2xl shrink-0 ${
                isDestructive 
                  ? 'bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)]' 
                  : 'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)]'
              }`}>
                <AlertTriangle size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-headline font-semibold text-[var(--terra-ink)] leading-snug">
                  {title}
                </h3>
                <p className="text-sm text-[var(--terra-muted)] mt-1 leading-relaxed">
                  {message}
                </p>
              </div>
              <button 
                type="button" onClick={onClose} disabled={loading}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--terra-muted)] rounded-xl hover:bg-[var(--terra-soft)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                aria-label="Закрыть"
              >
                <X size={16} />
              </button>
            </div>

            {details&&<div className="min-w-0">{details}</div>}
            {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
            {/* Buttons Row */}
            <div className="flex flex-wrap items-center gap-2 pt-1 justify-end">
              <button
                type="button"
                onClick={onClose} data-confirm-cancel
                disabled={loading}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-graphite dark:text-gray-300 bg-gray-50 hover:bg-gray-100 dark:bg-white/5 dark:hover:bg-white/10 border border-gray-200 dark:border-white/5 rounded-xl transition cursor-pointer disabled:opacity-50"
              >
                {cancelText}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={loading}
                className={`min-h-[44px] px-4 py-2 text-sm font-semibold rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5 ${
                  isDestructive
                    ? 'bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)] disabled:opacity-50'
                    : 'bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] hover:bg-[var(--terra-primary-hover)] disabled:opacity-50'
                }`}
              >
                {loading && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />}
                <span>{confirmText}</span>
              </button>
            </div>
            </>}
          </motion.div>
        </div>

  );
};

export const ConfirmationModal:React.FC<ConfirmationModalProps>=(props)=>{
 const visit=<SolisModalVisit>{phase=><ConfirmationContents {...props} {...phase}/>}</SolisModalVisit>;
 return props.owner==='parent'?visit:<AnimatePresence>{props.isOpen&&visit}</AnimatePresence>;
};
