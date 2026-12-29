import React from 'react';
import {Volume2,VolumeX} from 'lucide-react';
import {toast} from 'sonner';
import {useWarmFeedback} from '../hooks/useWarmFeedback';
import {activateWarmAudio,updateWarmFeedback,warmFeedbackAvailable} from '../utils/warmFeedback';
export function WarmSoundToggle(){
 const prefs=useWarmFeedback(),enabled=prefs.soundEnabled&&prefs.volume>0,available=warmFeedbackAvailable();
 const toggle=()=>{const next=!enabled;if(!updateWarmFeedback({soundEnabled:next,...(next&&prefs.volume===0?{volume:.5}:{})})){toast.error('Не удалось сохранить звук на устройстве.');return;}if(next)activateWarmAudio();};
 return <button type="button" className="warm-sound-toggle terra-press" aria-label="Звуки интерфейса" title={available?(enabled?'Выключить звуки':'Включить звуки'):'Звук недоступен'} aria-pressed={enabled} disabled={!available} onClick={toggle}>{enabled?<Volume2 size={18} aria-hidden="true"/>:<VolumeX size={18} aria-hidden="true"/>}</button>;
}
