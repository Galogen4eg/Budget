import React,{createContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Eye,EyeOff,Moon,Sun,Sparkles} from 'lucide-react';
import {useWarmReducedMotion} from '../hooks/useWarmFeedback';
import {triggerWarmFeedback} from '../utils/warmFeedback';
import {TerraIconButton,TerraNotificationButton,TerraSettingsButton} from './TerraIconButton';
import {TerraMobileMonthPicker} from './TerraPeriodControls';
import {OverviewDesktopMonthPicker} from './overview/OverviewHeaderBar';
import {WarmSoundToggle} from './WarmSoundToggle';
import {shiftCalendarMonth} from '../utils/calendarMonthNavigation';
import {solisMonthLabel,type SolisRoute} from '../utils/solisNavigation';
export const SolisChromeContext=createContext(false);

/** One persistent lens. Only its outer box is translated/resized by CSS;
 * nested scale runs one cancellable optical pulse. No active-tab copies. */
export function SolisLens({owner,active,kind='nav'}:{owner:React.RefObject<HTMLElement>;active:string;kind?:'nav'|'mode'}){
 const reduced=useWarmReducedMotion();
 const lens=useRef<HTMLSpanElement>(null),pulse=useRef<HTMLSpanElement>(null),previous=useRef<string|null>(null);
 const animation=useRef<Animation|null>(null),positioned=useRef(false);
 useLayoutEffect(()=>{
  const node=lens.current,parent=owner.current??node?.parentElement;if(!parent||!node)return;
  const sync=()=>{
   const selected=[...parent.querySelectorAll<HTMLElement>('[data-solis-lens-target]')].find(e=>e.dataset.solisLensTarget===active);
   if(!selected||!selected.offsetWidth){node.dataset.ready='false';positioned.current=false;return;}
   if(!positioned.current)node.style.transition='none';
   node.style.transform='translate3d('+selected.offsetLeft+'px,'+selected.offsetTop+'px,0)';
   node.style.width=selected.offsetWidth+'px';node.style.height=selected.offsetHeight+'px';
   node.dataset.ready='true';
   if(!positioned.current){void node.offsetWidth;node.style.removeProperty('transition');positioned.current=true;}
  };
  sync();const observer=new ResizeObserver(sync);observer.observe(parent);
  for(const item of parent.querySelectorAll('[data-solis-lens-target]'))observer.observe(item);
  return ()=>observer.disconnect();
 },[owner,active]);
 useLayoutEffect(()=>{
  animation.current?.cancel();animation.current=null;
  if(previous.current!==null&&previous.current!==active&&!reduced&&!document.hidden&&pulse.current?.animate){
   animation.current=pulse.current.animate([{transform:'scale(1,1)',easing:'cubic-bezier(.22,1.32,.36,1)'},{transform:'scale(1.09,.92)',offset:.38,easing:'cubic-bezier(.22,1.32,.36,1)'},{transform:'scale(.98,1.03)',offset:.75,easing:'cubic-bezier(.22,1.32,.36,1)'},{transform:'scale(1,1)'}],{duration:440,easing:'linear'});
  }
  previous.current=active;
  return ()=>{animation.current?.cancel();animation.current=null;};
 },[active,reduced]);
 return <span aria-hidden="true" ref={lens} className={'solis-lens solis-lens-'+kind} data-solis-nav-lens={kind==='nav'?'true':undefined} data-solis-mode-lens={kind==='mode'?'true':undefined}><span ref={pulse}/></span>;
}

interface Props{
 route:SolisRoute;month:Date;onMonthChange:(date:Date)=>void;showScope:boolean;
 mode:'family'|'personal';onModeChange:(mode:'family'|'personal')=>void;
 privacy:boolean;onPrivacy:()=>void;theme:'light'|'dark';onTheme:()=>void;
 onOpenAI:()=>void;onNotifications:()=>void;onSettings:()=>void;
}
export function SolisHeader({route,month,onMonthChange,showScope,mode,onModeChange,privacy,onPrivacy,theme,onTheme,onOpenAI,onNotifications,onSettings}:Props){
 const [compact,setCompact]=useState(()=>window.matchMedia('(max-width:767px)').matches);
 const [open,setOpen]=useState(false);const modeRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{const q=window.matchMedia('(max-width:767px)'),sync=()=>{setCompact(q.matches);setOpen(false);};q.addEventListener('change',sync);return()=>q.removeEventListener('change',sync);},[]);
 useEffect(()=>setOpen(false),[route.tab,route.section]);
 useEffect(()=>{const shortcut=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey&&!e.shiftKey&&!e.repeat&&!e.defaultPrevented&&!(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable=true]'))&&!document.querySelector('[aria-modal=true]')){e.preventDefault();onOpenAI();}};window.addEventListener('keydown',shortcut);return()=>window.removeEventListener('keydown',shortcut);},[onOpenAI]);
 const finance=route.tab==='overview'||(route.tab==='budget'&&['txs','limits','payments','savings','analytics','dashboard'].includes(route.section)),prefix=route.tab==='overview'?'overview':'budget';
 const options=Array.from({length:7},(_,i)=>{const d=shiftCalendarMonth(new Date(),1-i);return{key:d.getFullYear()+'-'+d.getMonth(),date:d,label:solisMonthLabel(d)};});
 const change=(step:number)=>onMonthChange(shiftCalendarMonth(month,step));
 return <header className="solis-header" data-solis-header aria-label="Контекст приложения">
  <div className="solis-header-inner">
   <div className="solis-brand" aria-label="SOLIS"><span className="solis-brand-emblem" aria-hidden="true"/><span className="solis-brand-text">SOLIS</span></div>
   {finance&&<div className="solis-header-context">
    {showScope&&route.tab==='overview'&&<span className="solis-overview-filter-label">Операции:</span>}
    {showScope&&<div ref={modeRef} className="solis-scope-control" role="group" aria-label={route.tab==='overview'?'Операции':'Область бюджета'} data-testid={compact?'overview-scope-mobile':'overview-scope-desktop'}>
      <SolisLens owner={modeRef} active={mode} kind="mode"/>
      {(['family','personal'] as const).map(item=><button type="button" key={item} data-solis-lens-target={item} aria-pressed={mode===item} onClick={()=>{if(mode!==item){onModeChange(item);triggerWarmFeedback('switch');}}}>{route.tab==='overview'?(item==='family'?'Семьи':'Мои'):(item==='family'?'Семейный':'Личный')}</button>)}
    </div>}
    {compact?<TerraMobileMonthPicker label={solisMonthLabel(month)} testId={prefix+'-month-selector'} controlsId={'solis-'+prefix+'-months'} open={open} setOpen={setOpen} onPrevious={()=>change(-1)} onNext={()=>change(1)} onCurrent={()=>onMonthChange(new Date())}
      options={options.map(item=>({...item,selected:item.date.getFullYear()===month.getFullYear()&&item.date.getMonth()===month.getMonth(),onSelect:()=>onMonthChange(item.date)}))}/>:
      <OverviewDesktopMonthPicker testId={prefix+'-month-selector-desktop'} currentMonthName={solisMonthLabel(month)} activeMonth={month} monthOptions={options} isMonthPickerOpen={open} setIsMonthPickerOpen={setOpen} onMonthChange={onMonthChange} onStepMonth={change}/>}
   </div>}
   <div className="solis-header-tools">
    <button type="button" className="solis-ai-prompt" aria-label="AI Ассистент" aria-keyshortcuts="Control+K Meta+K" onClick={onOpenAI}><Sparkles size={18} aria-hidden="true"/><span>Спросить AI…</span><kbd>Ctrl K</kbd></button>
    <TerraIconButton label={privacy?'Показать суммы':'Скрыть суммы'} aria-pressed={privacy} onClick={onPrivacy}>{privacy?<EyeOff size={18}/>:<Eye size={18}/>}</TerraIconButton>
    <TerraIconButton label={theme==='dark'?'Светлая тема':'Тёмная тема'} onClick={onTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</TerraIconButton>
    <WarmSoundToggle/>
    <TerraNotificationButton onClick={onNotifications} descriptionId="solis-unread-count"/>
    <TerraSettingsButton onClick={onSettings} desktop/>
   </div>
  </div>
 </header>;
}
