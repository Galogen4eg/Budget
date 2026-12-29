import React,{useState} from 'react';
import {useWarmFeedback} from '../hooks/useWarmFeedback';
import {activateWarmAudio,updateWarmFeedback,warmFeedbackAvailable,warmHapticsAvailable,type WarmFeedbackPreferences} from '../utils/warmFeedback';
export function WarmFeedbackSettings(){
 const prefs=useWarmFeedback(),[failed,setFailed]=useState(false);
 const save=(patch:Partial<WarmFeedbackPreferences>)=>{const ok=updateWarmFeedback(patch);setFailed(!ok);if(ok&&patch.soundEnabled)activateWarmAudio();};
 const toggle=(label:string,description:string,name:'soundEnabled'|'hapticsEnabled'|'reduceMotion',disabled=false)=><button type="button" className="warm-feedback-row" role="switch" aria-label={label} aria-checked={prefs[name]} disabled={disabled} onClick={()=>save({[name]:!prefs[name]})}><span><strong>{label}</strong><small>{description}</small></span><span aria-hidden="true" className={'terra-settings-switch-track shrink-0 '+(prefs[name]?'is-on':'')}><span/></span></button>;
 return <section className="terra-settings-group" data-warm-feedback><h3>Звук и движение</h3><p className="terra-v62-lead">Настройки только для этого аккаунта на текущем устройстве.</p>
 {toggle('Звуки интерфейса',warmFeedbackAvailable()?'Короткие сигналы после действий. Без фоновой музыки.':'Звук недоступен в этом браузере.','soundEnabled',!warmFeedbackAvailable())}
 <label className="warm-feedback-volume"><span>Громкость <output>{Math.round(prefs.volume*100)}%</output></span><input aria-label="Громкость интерфейса" type="range" min="0" max="1" step=".05" value={prefs.volume} disabled={!prefs.soundEnabled} onChange={event=>save({volume:Number(event.currentTarget.value)})}/></label>
 {toggle('Виброотклик',warmHapticsAvailable()?'При поддержке устройства. Отключается при уменьшенном движении.':'Вибрация недоступна в этом браузере.','hapticsEnabled',!warmHapticsAvailable())}
 {toggle('Уменьшить движение','Без прокрутки цифр и выраженных переходов. Системное ограничение также учитывается.','reduceMotion')}
 {failed&&<p role="alert">Не удалось сохранить настройку на устройстве.</p>}</section>;
}
