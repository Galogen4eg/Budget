import React,{useEffect,useRef,useState} from 'react';
import {motion,AnimatePresence,useIsPresent} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import {MoreHorizontal,Plus,X,ChevronRight,LayoutDashboard,Wallet,Calendar,ShoppingBag,MessageSquare,AppWindow,List,ChartNoAxesCombined,PenLine,Sparkles,Mic,QrCode,Barcode,CalendarPlus,Upload,CheckCircle2,AlertCircle,LoaderCircle} from 'lucide-react';
import {useModalSurface} from '../hooks/useDialogFocus';
import {useModalBackHandler} from '../hooks/useModalBackHandler';
import {MENU_TABS,type MenuTab} from '../utils/menuNavigation';
import {SOLIS_HUBS,SOLIS_HUB_LABELS,solisVisibleHubs,type SolisHub} from '../utils/solisNavigation';
import {SolisLens} from './SolisHeader';
import {triggerWarmFeedback} from '../utils/warmFeedback';
import './warmIsland.css';
import type {WarmStatus} from '../hooks/useWarmIslandStatus';
export type IslandOrigin={width:number;height:number;radius?:number;exitWidth?:number;exitHeight?:number};
const spring={type:'spring' as const,stiffness:380,damping:32,mass:.9};
const hubIcons={overview:LayoutDashboard,operations:List,finance:Wallet,home:Calendar,family:MessageSquare};
const hubShort={overview:"Обзор",operations:"Опер.",finance:"Финансы",home:"Дом",family:"Семья"};
interface Props{solisHub:SolisHub;solisLensHub:SolisHub;onHubNavigate:(hub:SolisHub)=>void;visibleTabs:MenuTab[];activeTab:string;shoppingCount:number;keyboardOpen:boolean;operationOpen:boolean;onNavigate:(id:MenuTab)=>void;onAdd:(origin:IslandOrigin)=>void;onFeed:()=>void;onFlows:()=>void;financeReady:boolean;status:WarmStatus|null;onPauseStatus:(value:boolean)=>void;onDismissStatus:()=>void;onUndo:()=>void;undoEnabled:boolean;onSmart:()=>void;onVoice:()=>void;voiceAvailable:boolean;onReceipt:()=>void;onBarcode:()=>void;onEvent:()=>void;onImport:()=>void;}
function SolisStatusFrame({reduced,statusRef,statusHeight,children,...rest}:{reduced:boolean;statusRef:React.RefObject<HTMLDivElement>;statusHeight:number}&React.ComponentProps<typeof motion.div>){
 const present=useIsPresent();
 return <motion.div {...(present?rest:{})} ref={present?statusRef:undefined} data-testid={present?"warm-island-status":undefined} data-solis-status-exit={!present?"true":undefined} aria-hidden={!present||undefined} className="warm-island-status" initial={false} animate={{opacity:1,y:0,scale:1}} exit={reduced?{opacity:0}:{opacity:0,y:10,scale:.95}} transition={{duration:reduced?0:.22,ease:'easeOut'}} style={present?undefined:{height:Math.max(44,statusHeight-3),pointerEvents:'none'}}>{present?children:null}</motion.div>;
}
export function WarmIslandNavigation({solisHub,solisLensHub,onHubNavigate,visibleTabs,activeTab,shoppingCount,keyboardOpen,operationOpen,onNavigate,onAdd,onFeed,onFlows,financeReady,status,onPauseStatus,onDismissStatus,onUndo,undoEnabled,onSmart,onVoice,voiceAvailable,onReceipt,onBarcode,onEvent,onImport}:Props){
 const reduced=Boolean(useReducedMotion());
 const navRef=useRef<HTMLElement>(null);
 const hubs=SOLIS_HUBS.filter(h=>h===solisHub||solisVisibleHubs(visibleTabs).includes(h));
 const [mode,setMode]=useState<'add'|null>(null);
 const expanded=mode!==null;
 const [closing,setClosing]=useState<{phase:'fade'|'collapse';width:number;height:number;endWidth:number;endHeight:number}|null>(null);
 const visualExpanded=expanded||closing!==null;
 const closingTimer=useRef<number|null>(null);
 const collapsedOrigin=useRef<{width:number;height:number}|null>(null);
 const surfaceRef=useRef<HTMLDivElement>(null),plusRef=useRef<HTMLButtonElement>(null);
 const statusRef=useRef<HTMLDivElement>(null),[statusHeight,setStatusHeight]=useState(52);
 const statusHover=useRef(false),statusFocus=useRef(false);const syncPause=()=>onPauseStatus(statusHover.current||statusFocus.current);
 useEffect(()=>{if(!status&&statusFocus.current)plusRef.current?.focus({preventScroll:true});statusHover.current=Boolean(!expanded&&statusRef.current?.matches(':hover'));statusFocus.current=Boolean(!expanded&&statusRef.current?.contains(document.activeElement));syncPause();},[status?.id,expanded]);
 useEffect(()=>{const el=statusRef.current;if(!el)return;const sync=()=>setStatusHeight(Math.ceil(el.offsetHeight)+3);const observer=new ResizeObserver(sync);observer.observe(el);sync();return()=>observer.disconnect();},[status?.id,expanded]);
 const restoreFrame=useRef<number|null>(null);
 const restoreOpener=()=>{
  if(restoreFrame.current!==null)cancelAnimationFrame(restoreFrame.current);
  const started=performance.now();
  const attempt=()=>{
   const active=document.activeElement,button=plusRef.current;
   if(document.querySelector('[aria-modal=true]:not([data-warm-more-panel])'))return;
   if(active&&active!==document.body&&active!==button&&!active.closest('[data-warm-more-panel]')&&active.getClientRects().length>0)return;
   if(button?.isConnected&&!button.closest('[inert]')&&button.getClientRects().length>0){button.focus({preventScroll:true});if(document.activeElement===button){restoreFrame.current=null;return;}}
   if(performance.now()-started<1200)restoreFrame.current=requestAnimationFrame(attempt);
  };
  restoreFrame.current=requestAnimationFrame(attempt);
 };
 const resetClosing=()=>{if(closingTimer.current!==null)window.clearTimeout(closingTimer.current);closingTimer.current=null;setClosing(null);setMode(null);};
 const closeImmediately=()=>{resetClosing();restoreOpener();};
 const close=()=>{
  if(closing)return;

  const bounds=surfaceRef.current?.getBoundingClientRect(),origin=collapsedOrigin.current;
  if(reduced||!bounds||!origin){closeImmediately();return;}
  setClosing({phase:'fade',width:bounds.width,height:bounds.height,endWidth:origin.width,endHeight:origin.height});
  closingTimer.current=window.setTimeout(()=>{setMode(null);setClosing(prev=>prev?{...prev,phase:'collapse'}:null);closingTimer.current=window.setTimeout(()=>{closingTimer.current=null;setClosing(null);restoreOpener();},260);},100);
 };
 useEffect(()=>()=>{if(closingTimer.current!==null)window.clearTimeout(closingTimer.current);if(restoreFrame.current!==null)cancelAnimationFrame(restoreFrame.current);},[]);
 useEffect(()=>{if(reduced&&closing){resetClosing();restoreOpener();}},[reduced]);
 const moreSurface=useModalSurface<HTMLDivElement>(close,{enabled:expanded,initialSelector:'[data-warm-more-close]'});
 useModalBackHandler(expanded,close);
 useEffect(()=>{if(keyboardOpen||operationOpen)resetClosing();},[keyboardOpen,operationOpen]);
 const hadOperation=useRef(false);
 useEffect(()=>{
  if(operationOpen){hadOperation.current=true;return;}
  if(!hadOperation.current)return;hadOperation.current=false;let frame=0;const start=performance.now();
  const restore=()=>{const button=plusRef.current;if(button&&!button.closest('[inert]')&&!document.querySelector('[data-warm-transaction-island="true"]')){button.focus({preventScroll:true});return;}if(performance.now()-start<1400)frame=requestAnimationFrame(restore);};
  frame=requestAnimationFrame(restore);return()=>cancelAnimationFrame(frame);
 },[operationOpen]);
 const chooseAction=(action:()=>void)=>{if(closing)return;closeImmediately();action();};
 const openMode=(next:'add')=>{if(closing)resetClosing();const r=surfaceRef.current?.querySelector('nav')?.getBoundingClientRect();if(r)collapsedOrigin.current={width:r.width+12,height:r.height+12};setMode(next);};
 const openAdd=()=>openMode('add');
 const add=()=>{if(closing)return;const r=surfaceRef.current?.getBoundingClientRect();if(!r)return;closeImmediately();onAdd({width:r.width,height:r.height,radius:28,exitWidth:collapsedOrigin.current?.width,exitHeight:collapsedOrigin.current?.height});};
 const action=(Icon:typeof PenLine,title:string,description:string,callback:()=>void,enabled=true,testId?:string)=><button type="button" data-testid={testId} className="warm-island-list-item warm-island-mode" disabled={!enabled} onClick={()=>chooseAction(callback)}><Icon size={20} strokeWidth={1.75} aria-hidden="true"/><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={16} aria-hidden="true"/></button>;
 return <div data-warm-island-slot data-warm-keyboard={keyboardOpen} data-warm-operation={operationOpen} data-warm-status-open={Boolean(status&&!visualExpanded)} style={{'--warm-status-height':statusHeight+'px'} as React.CSSProperties}>
  {visualExpanded&&<div className="warm-island-backdrop" onClick={close} aria-hidden="true"/>}
  <motion.div ref={surfaceRef} layout={!reduced&&!closing} animate={closing?{width:closing.phase==='fade'?closing.width:closing.endWidth,height:closing.phase==='fade'?closing.height:closing.endHeight}:undefined} transition={reduced?{duration:0}:closing?{duration:closing.phase==='fade'?0:.24,ease:'easeOut'}:spring} className="warm-island-surface" data-warm-island data-expanded={visualExpanded} data-warm-collapsing={closing?.phase} style={closing?{overflow:"hidden",borderRadius:28}:undefined} data-enabled-routes={visibleTabs.join(',')} data-current-route={activeTab} data-island-mode={mode??'collapsed'}>
   <AnimatePresence initial={false}>{status&&!visualExpanded&&<SolisStatusFrame key="actual-status" reduced={reduced} statusRef={statusRef} statusHeight={statusHeight} data-kind={status.kind} onPointerEnter={()=>{statusHover.current=true;syncPause();}} onPointerLeave={()=>{statusHover.current=false;syncPause();}} onFocus={()=>{statusFocus.current=true;syncPause();}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){statusFocus.current=false;syncPause();}}}>
    <span role="status" aria-live="polite" className="warm-island-status-text">{status.kind==='success'?<CheckCircle2 size={18}/>:status.kind==='error'?<AlertCircle size={18}/>:status.kind==='pending'?<LoaderCircle className="warm-island-pending" size={18}/>:<X size={18}/>}<span>{status.text}</span></span>
    {status.undo&&<button type="button" data-testid="warm-island-undo" disabled={!undoEnabled||status.kind==='pending'} onClick={onUndo}>Отменить запись</button>}
    {status.kind!=='pending'&&<button type="button" aria-label="Закрыть уведомление" className="warm-island-status-dismiss" onClick={()=>{onDismissStatus();plusRef.current?.focus({preventScroll:true});}}><X size={16}/></button>}
    {status.kind!=='pending'&&<span key={status.id+':'+status.revision} className="warm-island-progress" aria-hidden="true" style={{width:status.remaining/50+'%',animation:status.paused?'none':`warm-status-countdown ${status.remaining}ms linear forwards`}}/>}
   </SolisStatusFrame>}</AnimatePresence>
   <nav ref={navRef} data-terra-tabbar aria-label="Основная навигация" className="warm-island-nav solis-dock-nav" hidden={visualExpanded}>
    <SolisLens owner={navRef} active={solisLensHub}/>
    {hubs.map(hub=>{const Icon=hubIcons[hub],active=hub===solisHub;return <button key={hub} data-solis-hub-button={hub} data-solis-lens-target={hub} type="button" className="warm-island-tab solis-hub-button" aria-label={SOLIS_HUB_LABELS[hub]} aria-describedby={hub==='home'&&shoppingCount>0?'warm-shopping-count':undefined} aria-current={active?'page':undefined} onClick={()=>{if(!active)triggerWarmFeedback('switch');onHubNavigate(hub);}}>
     <span className="warm-island-icon"><Icon size={20} strokeWidth={active?2:1.75} aria-hidden="true"/>{hub==='home'&&shoppingCount>0&&<i aria-hidden="true"/>}</span><span className="solis-hub-label">{SOLIS_HUB_LABELS[hub]}</span><span className="solis-hub-short" aria-hidden="true">{hubShort[hub]}</span>
    </button>})}
    <button ref={plusRef} type="button" className="warm-island-add" data-testid="warm-island-add" aria-label="Добавить операцию" aria-haspopup="dialog" aria-expanded={mode==='add'} onClick={openAdd}><Plus size={24} strokeWidth={2.2} aria-hidden="true"/></button>
   </nav>
   {expanded&&<motion.div key="more" {...moreSurface} role="dialog" data-warm-more-panel aria-modal="true" aria-label="Добавить" className="warm-island-more" initial={reduced?false:{opacity:0,y:8}} animate={{opacity:closing?0:1,y:0}} exit={{opacity:0}} transition={{duration:reduced?0:closing?.phase==='fade'?.10:.18,delay:reduced||closing?0:.08}}>
      <header><h2>Добавить</h2><button type="button" data-warm-more-close className="warm-island-close" aria-label="Закрыть добавление" onClick={close}><motion.span initial={reduced?false:{rotate:0}} animate={{rotate:45}} transition={reduced?{duration:0}:{duration:.22}} aria-hidden="true"><Plus size={20}/></motion.span></button></header>
      <div className="warm-island-more-list">
       <button type="button" data-testid="warm-island-manual" className="warm-island-list-item warm-island-mode" disabled={!financeReady} onClick={add}><PenLine size={20} strokeWidth={1.75}/><span><strong>Ввести операцию вручную</strong><small>Доход, расход или перевод</small></span><ChevronRight size={16}/></button>
       {action(Sparkles,'Умный ввод','Подтвердите предложенное действие',onSmart,true,'warm-island-smart')}
       {action(Mic,'Голосовой ввод',voiceAvailable?'Речь в поле сообщения, без отправки':'Распознавание речи недоступно в браузере',onVoice,voiceAvailable,'warm-island-voice')}
       {action(QrCode,'QR-код чека','Реквизиты, без проверки ФНС',onReceipt,true,'warm-island-receipt')}
       {action(Barcode,'Штрихкод карты','Карты лояльности и сканирование',onBarcode,true,'warm-island-barcode')}
       {action(CalendarPlus,'Событие','Семейный календарь',onEvent,true,'warm-island-event')}
       {action(Upload,'Импорт выписки','Файл и проверка перед сохранением',onImport,financeReady,'warm-island-import')}
      </div>
    </motion.div>}
   <span id="warm-shopping-count" className="sr-only">Покупок в списке: {shoppingCount}</span>
  </motion.div>
 </div>;
}
