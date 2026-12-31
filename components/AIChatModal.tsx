import React from 'react';
import {createPortal} from 'react-dom';
import {motion,useIsPresent} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import AIChat from './AIChat';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import {useModalSurface} from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {useMobileViewport} from '../hooks/useMobileViewport';

interface AIChatModalProps {
  onClose: () => void;
  entryMode?:'smart'|'voice';
  onConfirmedAction?:()=>void;
  onOpenSettings?: () => void;
  onOpenReconciliation?: () => void;
}

const AIChatModal: React.FC<AIChatModalProps> = ({onClose,onOpenSettings,onOpenReconciliation,entryMode,onConfirmedAction}) => {
  const present=useIsPresent();
  const [wide,setWide]=React.useState(()=>window.matchMedia('(min-width:640px)').matches);
  React.useEffect(()=>{const q=window.matchMedia('(min-width:640px)'),sync=()=>setWide(q.matches);q.addEventListener('change',sync);return()=>q.removeEventListener('change',sync);},[]);
  useBodyScrollLock(present);
  useModalBackHandler(present,onClose);
  const surface=useModalSurface(onClose,{enabled:present,initialSelector:'[aria-label="Закрыть чат"]'});
  const reduced=Boolean(useReducedMotion());
  const viewport=useMobileViewport();

  const off=wide?{x:'100%',y:0,opacity:1}:{x:0,y:'100%',opacity:1};
  const on={x:0,y:0,opacity:1};
  return createPortal(
    <div data-solis-portal="true" data-solis-overlay-present={present} className="solis-ai-overlay fixed inset-0 z-[2000] flex items-end justify-end"
      style={viewport.height===null?undefined:{height:viewport.height,bottom:'auto'}}>
      <motion.div initial={reduced?false:{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
        transition={{duration:reduced?0:.26,ease:[.25,.1,.25,1]}} onClick={present?onClose:undefined} aria-hidden="true"
        className="absolute inset-0 solis-overlay-scrim"/>
      <motion.div {...surface} role={present?"dialog":undefined} aria-modal={present?"true":undefined} aria-hidden={!present||undefined} aria-label={present?"ИИ-помощник":undefined}
        data-testid={present?"terra-ai-dialog":undefined} data-solis-overlay-exit={!present?"ai":undefined} data-terra-settle-panel data-warm-smart={entryMode?'true':undefined}
        initial={reduced?false:off} animate={on} exit={reduced?on:off}
        transition={{duration:reduced?0:.42,ease:[.16,1,.3,1]}}
        className="solis-ai-drawer relative bg-[var(--terra-surface)] text-[var(--terra-ink)] w-full min-h-0 shadow-lg overflow-hidden flex flex-col"
        onClick={e=>e.stopPropagation()}>
        {present&&<AIChat entryMode={entryMode} onConfirmedAction={onConfirmedAction} onClose={onClose} onOpenSettings={onOpenSettings} onOpenReconciliation={onOpenReconciliation}/>}
      </motion.div>
    </div>,document.body
  );
};
export default AIChatModal;
