import React,{useEffect,useRef,useState} from 'react';
import {motion} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import {MoreHorizontal,Plus,X,ChevronRight,LayoutDashboard,Wallet,Calendar,ShoppingBag,MessageSquare,AppWindow,List,ChartNoAxesCombined,PenLine,Sparkles,Mic,QrCode,Barcode,CalendarPlus,Upload,CheckCircle2,AlertCircle,LoaderCircle} from 'lucide-react';
import {useModalSurface} from '../hooks/useDialogFocus';
import {useModalBackHandler} from '../hooks/useModalBackHandler';
import {MENU_TABS,type MenuTab} from '../utils/menuNavigation';
import {triggerWarmFeedback} from '../utils/warmFeedback';
import './warmIsland.css';
import type {WarmStatus} from '../hooks/useWarmIslandStatus';
export type IslandOrigin={width:number;height:number;radius?:number;exitWidth?:number;exitHeight?:number};
const icons={overview:LayoutDashboard,budget:Wallet,plans:Calendar,shopping:ShoppingBag,chat:MessageSquare,services:AppWindow};
const label=(id:MenuTab)=>id==='overview'?'Фокус':MENU_TABS.find(tab=>tab.id===id)!.label;
const spring={type:'spring' as const,stiffness:380,damping:32,mass:.9};
const pillSpring={type:'spring' as const,stiffness:460,damping:34,mass:1};
interface Props{visibleTabs:MenuTab[];activeTab:string;shoppingCount:number;keyboardOpen:boolean;operationOpen:boolean;onNavigate:(id:MenuTab)=>void;onAdd:(origin:IslandOrigin)=>void;onFeed:()=>void;onFlows:()=>void;financeReady:boolean;status:WarmStatus|null;onPauseStatus:(value:boolean)=>void;onDismissStatus:()=>void;onUndo:()=>void;undoEnabled:boolean;onSmart:()=>void;onVoice:()=>void;voiceAvailable:boolean;onReceipt:()=>void;onBarcode:()=>void;onEvent:()=>void;onImport:()=>void;}
export function WarmIslandNavigation({visibleTabs,activeTab,shoppingCount,keyboardOpen,operationOpen,onNavigate,onAdd,onFeed,onFlows,financeReady,status,onPauseStatus,onDismissStatus,onUndo,undoEnabled,onSmart,onVoice,voiceAvailable,onReceipt,onBarcode,onEvent,onImport}:Props){
 const reduced=Boolean(useReducedMotion());
 const [compact,setCompact]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(max-width:767px)').matches);
 const [mode,setMode]=useState<'more'|'add'|null>(null);
 const expanded=mode!==null;
 const [closing,setClosing]=useState<{phase:'fade'|'collapse';width:number;height:number;endWidth:number;endHeight:number}|null>(null);
 const visualExpanded=expanded||closing!==null;
 const closingTimer=useRef<number|null>(null),finalOpener=useRef<'add'|'more'>('more');
 const collapsedOrigin=useRef<{width:number;height:number}|null>(null);
 const surfaceRef=useRef<HTMLDivElement>(null),plusRef=useRef<HTMLButtonElement>(null),moreRef=useRef<HTMLButtonElement>(null);
 const statusRef=useRef<HTMLDivElement>(null),[statusHeight,setStatusHeight]=useState(52);
 const statusHover=useRef(false),statusFocus=useRef(false);const syncPause=()=>onPauseStatus(statusHover.current||statusFocus.current);
 useEffect(()=>{if(!status&&statusFocus.current)plusRef.current?.focus({preventScroll:true});statusHover.current=Boolean(!expanded&&statusRef.current?.matches(':hover'));statusFocus.current=Boolean(!expanded&&statusRef.current?.contains(document.activeElement));syncPause();},[status?.id,expanded]);
 useEffect(()=>{const el=statusRef.current;if(!el)return;const sync=()=>setStatusHeight(Math.ceil(el.offsetHeight)+3);const observer=new ResizeObserver(sync);observer.observe(el);sync();return()=>observer.disconnect();},[status?.id,expanded]);
 const restoreFrame=useRef<number|null>(null);
 const restoreOpener=()=>{
  if(restoreFrame.current!==null)cancelAnimationFrame(restoreFrame.current);
  const started=performance.now(),opener=finalOpener.current;
  const attempt=()=>{
   const active=document.activeElement,button=(opener==='add'?plusRef:moreRef).current;
   if(document.querySelector('[aria-modal=true]:not([data-warm-more-panel])'))return;
   if(active&&active!==document.body&&active!==button&&!active.closest('[data-warm-more-panel]')&&active.getClientRects().length>0)return;
   if(button?.isConnected&&!button.closest('[inert]')&&button.getClientRects().length>0){button.focus({preventScroll:true});if(document.activeElement===button){restoreFrame.current=null;return;}}
   if(performance.now()-started<1200)restoreFrame.current=requestAnimationFrame(attempt);
  };
  restoreFrame.current=requestAnimationFrame(attempt);
 };
 const resetClosing=()=>{if(closingTimer.current!==null)window.clearTimeout(closingTimer.current);closingTimer.current=null;setClosing(null);setMode(null);};
 const closeImmediately=()=>{finalOpener.current=mode==='add'?'add':'more';resetClosing();restoreOpener();};
 const close=()=>{
  if(closing)return;
  finalOpener.current=mode==='add'?'add':'more';
  const bounds=surfaceRef.current?.getBoundingClientRect(),origin=collapsedOrigin.current;
  if(reduced||!bounds||!origin){closeImmediately();return;}
  setClosing({phase:'fade',width:bounds.width,height:bounds.height,endWidth:origin.width,endHeight:origin.height});
  closingTimer.current=window.setTimeout(()=>{setMode(null);setClosing(prev=>prev?{...prev,phase:'collapse'}:null);closingTimer.current=window.setTimeout(()=>{closingTimer.current=null;setClosing(null);restoreOpener();},260);},100);
 };
 useEffect(()=>()=>{if(closingTimer.current!==null)window.clearTimeout(closingTimer.current);if(restoreFrame.current!==null)cancelAnimationFrame(restoreFrame.current);},[]);
 useEffect(()=>{if(reduced&&closing){resetClosing();restoreOpener();}},[reduced]);
 const moreSurface=useModalSurface<HTMLDivElement>(close,{enabled:expanded,initialSelector:'[data-warm-more-close]'});
 useModalBackHandler(expanded,close);
 useEffect(()=>{const media=window.matchMedia('(max-width:767px)');const sync=()=>setCompact(media.matches);media.addEventListener('change',sync);sync();return()=>media.removeEventListener('change',sync);},[]);
 useEffect(()=>{if(keyboardOpen||operationOpen)resetClosing();},[keyboardOpen,operationOpen]);
 const hadOperation=useRef(false);
 useEffect(()=>{
  if(operationOpen){hadOperation.current=true;return;}
  if(!hadOperation.current)return;hadOperation.current=false;let frame=0;const start=performance.now();
  const restore=()=>{const button=plusRef.current;if(button&&!button.closest('[inert]')&&!document.querySelector('[data-warm-transaction-island="true"]')){button.focus({preventScroll:true});return;}if(performance.now()-start<1400)frame=requestAnimationFrame(restore);};
  frame=requestAnimationFrame(restore);return()=>cancelAnimationFrame(frame);
 },[operationOpen]);
 const primary=compact?visibleTabs.slice(0,4):visibleTabs,overflow=visibleTabs.slice(primary.length);
 const moreActive=overflow.includes(activeTab as MenuTab)||(!visibleTabs.includes(activeTab as MenuTab)&&MENU_TABS.some(tab=>tab.id===activeTab));
 const navigate=(id:MenuTab)=>{if(closing)return;if(id!==activeTab)triggerWarmFeedback('switch');if(expanded)close();onNavigate(id);};
 const chooseAction=(action:()=>void)=>{if(closing)return;closeImmediately();action();};
 const openMode=(next:'add'|'more')=>{if(closing)return;const r=surfaceRef.current?.querySelector('nav')?.getBoundingClientRect();if(r)collapsedOrigin.current={width:r.width+12,height:r.height+12};setMode(next);};
 const openAdd=()=>openMode('add');
 const add=()=>{if(closing)return;const r=surfaceRef.current?.getBoundingClientRect();if(!r)return;closeImmediately();onAdd({width:r.width,height:r.height,radius:28,exitWidth:collapsedOrigin.current?.width,exitHeight:collapsedOrigin.current?.height});};
 const action=(Icon:typeof PenLine,title:string,description:string,callback:()=>void,enabled=true,testId?:string)=><button type="button" data-testid={testId} className="warm-island-list-item warm-island-mode" disabled={!enabled} onClick={()=>chooseAction(callback)}><Icon size={20} strokeWidth={1.75} aria-hidden="true"/><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={16} aria-hidden="true"/></button>;
 const section=(id:MenuTab,inMore=false)=>{const Icon=icons[id],active=activeTab===id;return <button key={id} type="button" data-warm-route={id} aria-label={label(id)} aria-current={active?'page':undefined} aria-describedby={id==='shopping'&&shoppingCount>0?'warm-shopping-count':undefined} className={inMore?'warm-island-list-item':'warm-island-tab'} onClick={()=>navigate(id)}>
  {!inMore&&active&&<motion.span layoutId="nav-pill" className="warm-island-active" transition={reduced?{duration:0}:pillSpring} aria-hidden="true"/>}
  <span className="warm-island-icon"><Icon size={20} strokeWidth={active?2.2:1.75} aria-hidden="true"/>{id==='shopping'&&shoppingCount>0&&<i aria-hidden="true"/>}</span><span>{label(id)}</span>{inMore&&<ChevronRight size={16} aria-hidden="true"/>}
 </button>;};
 return <div data-warm-island-slot data-warm-keyboard={keyboardOpen} data-warm-operation={operationOpen} data-warm-status-open={Boolean(status&&!visualExpanded)} style={{'--warm-status-height':statusHeight+'px'} as React.CSSProperties}>
  {visualExpanded&&<div className="warm-island-backdrop" onClick={close} aria-hidden="true"/>}
  <motion.div ref={surfaceRef} layout={!reduced&&!closing} animate={closing?{width:closing.phase==='fade'?closing.width:closing.endWidth,height:closing.phase==='fade'?closing.height:closing.endHeight}:undefined} transition={reduced?{duration:0}:closing?{duration:closing.phase==='fade'?0:.24,ease:'easeOut'}:spring} className="warm-island-surface" data-warm-island data-expanded={visualExpanded} data-warm-collapsing={closing?.phase} style={closing?{overflow:"hidden",borderRadius:28}:undefined} data-enabled-routes={visibleTabs.join(',')} data-current-route={activeTab} data-island-mode={mode??'collapsed'}>
   {status&&!visualExpanded&&<div ref={statusRef} data-testid="warm-island-status" data-kind={status.kind} className="warm-island-status" onPointerEnter={()=>{statusHover.current=true;syncPause();}} onPointerLeave={()=>{statusHover.current=false;syncPause();}} onFocus={()=>{statusFocus.current=true;syncPause();}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){statusFocus.current=false;syncPause();}}}>
    <span role="status" aria-live="polite" className="warm-island-status-text">{status.kind==='success'?<CheckCircle2 size={18}/>:status.kind==='error'?<AlertCircle size={18}/>:status.kind==='pending'?<LoaderCircle className="warm-island-pending" size={18}/>:<X size={18}/>}<span>{status.text}</span></span>
    {status.undo&&<button type="button" data-testid="warm-island-undo" disabled={!undoEnabled||status.kind==='pending'} onClick={onUndo}>Отменить запись</button>}
    {status.kind!=='pending'&&<button type="button" aria-label="Закрыть уведомление" className="warm-island-status-dismiss" onClick={()=>{onDismissStatus();plusRef.current?.focus({preventScroll:true});}}><X size={16}/></button>}
    {status.kind!=='pending'&&<span key={status.id+':'+status.revision} className="warm-island-progress" aria-hidden="true" style={{width:status.remaining/50+'%',animation:status.paused?'none':`warm-status-countdown ${status.remaining}ms linear forwards`}}/>}
   </div>}
   <nav data-terra-tabbar aria-label="Основная навигация" className="warm-island-nav" hidden={visualExpanded}>
    {primary.map(id=>section(id))}
    <button ref={moreRef} type="button" className="warm-island-tab" aria-label="Ещё" aria-expanded={expanded} aria-current={moreActive?'page':undefined} title={moreActive?'Текущий раздел: '+label(activeTab as MenuTab):undefined} aria-haspopup="dialog" data-warm-more-active={moreActive} onClick={()=>openMode('more')}>
     {moreActive&&<motion.span layoutId="nav-pill" className="warm-island-active" transition={reduced?{duration:0}:pillSpring} aria-hidden="true"/>}<span className="warm-island-icon"><MoreHorizontal size={20} aria-hidden="true"/></span><span>{moreActive?label(activeTab as MenuTab):'Ещё'}</span>
    </button>
    <button ref={plusRef} type="button" className="warm-island-add" data-testid="warm-island-add" aria-label="Добавить операцию" aria-haspopup="dialog" aria-expanded={mode==='add'} onClick={openAdd}><Plus size={24} strokeWidth={2.2} aria-hidden="true"/></button>
   </nav>
   {expanded&&<motion.div key="more" {...moreSurface} role="dialog" data-warm-more-panel aria-modal="true" aria-label={mode==='add'?'Добавить':'Дополнительные разделы'} className="warm-island-more" initial={reduced?false:{opacity:0,y:8}} animate={{opacity:closing?0:1,y:0}} exit={{opacity:0}} transition={{duration:reduced?0:closing?.phase==='fade'?.10:.18,delay:reduced||closing?0:.08}}>
      <header><h2>{mode==='add'?'Добавить':'Разделы'}</h2><button type="button" data-warm-more-close className="warm-island-close" aria-label={mode==='add'?'Закрыть добавление':'Закрыть разделы'} onClick={close}>{mode==="add"?<motion.span initial={reduced?false:{rotate:0}} animate={{rotate:45}} transition={reduced?{duration:0}:{duration:.22}} aria-hidden="true"><Plus size={20}/></motion.span>:<X size={20}/>}</button></header>
      <div className="warm-island-more-list">{mode==='add'?<>
       <button type="button" data-testid="warm-island-manual" className="warm-island-list-item warm-island-mode" disabled={!financeReady} onClick={add}><PenLine size={20} strokeWidth={1.75}/><span><strong>Ввести операцию вручную</strong><small>Доход, расход или перевод</small></span><ChevronRight size={16}/></button>
       {action(Sparkles,'Умный ввод','Подтвердите предложенное действие',onSmart,true,'warm-island-smart')}
       {action(Mic,'Голосовой ввод',voiceAvailable?'Речь в поле сообщения, без отправки':'Распознавание речи недоступно в браузере',onVoice,voiceAvailable,'warm-island-voice')}
       {action(QrCode,'QR-код чека','Реквизиты, без проверки ФНС',onReceipt,true,'warm-island-receipt')}
       {action(Barcode,'Штрихкод карты','Карты лояльности и сканирование',onBarcode,true,'warm-island-barcode')}
       {action(CalendarPlus,'Событие','Семейный календарь',onEvent,true,'warm-island-event')}
       {action(Upload,'Импорт выписки','Файл и проверка перед сохранением',onImport,financeReady,'warm-island-import')}
      </>:<>{(compact?overflow:[]).map(id=>section(id,true))}
       <button type="button" className="warm-island-list-item" disabled={!financeReady} onClick={()=>chooseAction(onFeed)}><List size={20} strokeWidth={1.75} aria-hidden="true"/><span>Лента</span><ChevronRight size={16} aria-hidden="true"/></button>
       <button type="button" className="warm-island-list-item" disabled={!financeReady} onClick={()=>chooseAction(onFlows)}><ChartNoAxesCombined size={20} strokeWidth={1.75} aria-hidden="true"/><span>Потоки</span><ChevronRight size={16} aria-hidden="true"/></button></>}
      </div>
    </motion.div>}
   <span id="warm-shopping-count" className="sr-only">Покупок в списке: {shoppingCount}</span>
  </motion.div>
 </div>;
}
