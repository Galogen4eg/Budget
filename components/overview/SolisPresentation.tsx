import React,{useEffect,useLayoutEffect,useRef,useState,useId} from 'react';
import {useWarmReducedMotion} from '../../hooks/useWarmFeedback';
import {solisWeightedTrend,type SolisTrendPoint} from '../../utils/solisTrend';
import {ArrowUpRight,CalendarDays,CreditCard,ShoppingBag,Wallet} from 'lucide-react';

const opticalSurface='[data-solis-spot],.solis-surface,.solis-finance-surface,.terra-plans-calendar-surface,.terra-plans-inspector,.terra-plans-mobile-inspector,[data-plans-agenda],.terra-service-row,[data-testid=shopping-library],[data-budget-block],[data-testid=overview-history-desktop],[data-testid=overview-categories-desktop],.terra-overview-list-card,.terra-overview-chart-card,[data-testid=overview-events-desktop],[data-testid=overview-events-mobile],[data-testid=overview-shopping-card],[data-warm-month-totals],[data-heritage-plan],[data-solis-operations-view=receipts]>section,.warm-wallet-face';
export function SolisAtmosphere(){
 useSolisHighlights();
 return <div className="solis-wallpaper" data-testid="solis-wallpaper" aria-hidden="true">
   <div className="solis-horizon solis-horizon-light"/><div className="solis-horizon solis-horizon-dark"/>
   <span className="solis-orb solis-orb-a"/><span className="solis-orb solis-orb-b"/><span className="solis-orb solis-orb-c"/>
 </div>;
}

/** One authenticated-shell optical delegate, including explicitly themed portals.
 * It has no financial state and does not intercept pointer or keyboard events. */
export function useSolisHighlights(){
 useEffect(()=>{
  const root=document.documentElement,shell=document.querySelector('[data-solis-shell]');
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)'),fine=window.matchMedia('(hover:hover) and (pointer:fine)');
  let frame=0;let card:HTMLElement|null=null;let point={x:0,y:0};
  const reset=()=>{if(frame)cancelAnimationFrame(frame);frame=0;card?.style.removeProperty('--solis-mx');card?.style.removeProperty('--solis-my');card?.style.removeProperty('--solis-tilt-x');card?.style.removeProperty('--solis-tilt-y');card?.removeAttribute('data-solis-optical-active');card=null;};
  const visibility=()=>{root.dataset.solisPageHidden=String(document.hidden);reset();};
  const move=(event:PointerEvent)=>{
   if(event.pointerType!=='mouse'||!fine.matches||motion.matches||root.dataset.warmReducedMotion==='true'||document.hidden){reset();return;}
   const next=event.target instanceof Element?event.target.closest<HTMLElement>(opticalSurface):null;
   if(!next||!next.closest('[data-solis-shell],[data-solis-portal]')||next.closest('[inert]')||next.matches('[data-shopping-id],:disabled,[aria-disabled=true]')){reset();return;}
   if(card!==next){reset();card=next;}
   point={x:event.clientX,y:event.clientY};
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(!card?.isConnected){reset();return;}const tilt=card.matches('.warm-wallet-face')?card.closest<HTMLElement>('[data-solis-wallet-tilt]'):null;const box=(tilt||card).getBoundingClientRect();const x=Math.max(0,Math.min(box.width,point.x-box.left)),y=Math.max(0,Math.min(box.height,point.y-box.top));card.style.setProperty('--solis-mx',x+'px');card.style.setProperty('--solis-my',y+'px');if(tilt&&box.width>0&&box.height>0){card.style.setProperty('--solis-tilt-x',((.5-y/box.height)*12).toFixed(2)+'deg');card.style.setProperty('--solis-tilt-y',((x/box.width-.5)*14).toFixed(2)+'deg');}card.dataset.solisOpticalActive='true';});
  };
  const observer=new MutationObserver(reset);observer.observe(root,{attributes:true,attributeFilter:['class','data-warm-reduced-motion']});if(shell)observer.observe(shell,{attributes:true,attributeFilter:['data-solis-active-tab','data-solis-hub','data-solis-section','data-solis-privacy']});
  const leave=(e:PointerEvent)=>{if(!e.relatedTarget||(card?.matches('.warm-wallet-face')&&e.relatedTarget instanceof Node&&!card.contains(e.relatedTarget)))reset();};
  const focusIn=(e:FocusEvent)=>{if(card?.matches('.warm-wallet-face')&&e.target instanceof Node&&!card.contains(e.target))reset();};
  document.addEventListener('pointermove',move,{passive:true});document.addEventListener('pointerout',leave);
  document.addEventListener('pointercancel',reset);document.addEventListener('focusin',focusIn);window.addEventListener('blur',reset);motion.addEventListener('change',reset);fine.addEventListener('change',reset);document.addEventListener('visibilitychange',visibility);visibility();
  return ()=>{reset();observer.disconnect();document.removeEventListener('pointermove',move);document.removeEventListener('pointerout',leave);document.removeEventListener('pointercancel',reset);document.removeEventListener('focusin',focusIn);window.removeEventListener('blur',reset);motion.removeEventListener('change',reset);fine.removeEventListener('change',reset);document.removeEventListener('visibilitychange',visibility);delete root.dataset.solisPageHidden;};
 },[]);
}
interface Part{label:string;format:string;weight:number;kind:'free'|'mandatory'|'saving'|'manual'}
/** Presentation only: weights are derived upstream from a confirmed partition
 * of the authoritative ledger. Privacy removes this entire subtree. */
export function SolisAllocation({parts}:{parts:readonly Part[]}){
 return <section className="solis-allocation" aria-label="Распределение средств" data-testid="solis-allocation">
  <div className="solis-allocation-heading"><h3>Распределение средств</h3><span>Резерв не является расходом</span></div>
  <div className="solis-allocation-rail" aria-hidden="true">{parts.map(p=><span key={p.kind} data-kind={p.kind} style={{'--solis-part':p.weight+'%'} as React.CSSProperties}/>)}</div>
  <dl>{parts.map(p=><div key={p.kind}><dt><i data-kind={p.kind}/>{p.label}</dt><dd>{p.format}</dd></div>)}</dl>
 </section>;
}
type Action={testState?:string;label:string;value:string;detail:string;onClick:()=>void};
export function SolisActions({mandatory,savings,shopping,calendar,group}:{mandatory:Action;savings:Action;shopping?:Action;calendar?:Action;group?:'finance'|'planning'}){
 const actions=[{...mandatory,kind:'mandatory',Icon:CreditCard},{...savings,kind:'saving',Icon:Wallet},
  ...(shopping?[{...shopping,kind:'shopping',Icon:ShoppingBag}]:[]),...(calendar?[{...calendar,kind:'calendar',Icon:CalendarDays}]:[])];
 const selected=actions.filter(a=>!group||(group==='finance'?['mandatory','saving'].includes(a.kind):['shopping','calendar'].includes(a.kind)));
 if(!selected.length)return null;
 return <section data-testid={group==='planning'?'solis-planning-cards':'solis-action-cards'} className="solis-actions" data-solis-action-group={group} aria-label={group==='finance'?'Платежи и накопительный счёт':group==='planning'?'Покупки и календарь':'Быстрые разделы'}>
  {selected.map(({kind,Icon,label,value,detail,onClick,testState})=><button type="button" className="solis-surface solis-action" data-solis-spot key={kind} onClick={onClick} data-testid={'solis-action-'+kind}>
   <span className="solis-action-top"><span>{label}</span><span className="solis-action-icon" data-kind={kind}><Icon size={18} aria-hidden="true"/></span></span>
   {testState?<span className="solis-action-value" data-testid={testState}><strong>{value}</strong></span>:<strong>{value}</strong>}<span className="solis-action-detail">{detail}<ArrowUpRight size={14} aria-hidden="true"/></span>
  </button>)}
 </section>;
}

export type SolisTrendReveal={token:string;owner:"mobile"|"desktop"|null;phase:"waiting"|"active"|"settled"};
/** Render both actual observed values and explicitly named weighted smoothing.
 * The visible plot owns one reveal, never an off-screen timer. */
export function SolisTrend({points,average,guide,privateMode,format,periodKey,estimate,owner,reveal,setReveal}:{points:readonly SolisTrendPoint[];average:number;guide:number|null;privateMode:boolean;format:(v:number)=>string;periodKey:string;estimate?:{balance:number;spending:number};owner:"mobile"|"desktop";reveal:SolisTrendReveal;setReveal:React.Dispatch<React.SetStateAction<SolisTrendReveal>>}){
 const reduced=Boolean(useWarmReducedMotion()),plotRef=useRef<SVGSVGElement>(null),id=useId().replace(/:/g,'');
 const valid=points.length>0&&points.some(p=>p.amount!==0);
 const [plotWidth,setPlotWidth]=useState(300);
 useLayoutEffect(()=>{const node=plotRef.current;if(!node)return;const sync=()=>{if(node.clientWidth>0)setPlotWidth(node.clientWidth);};sync();const observer=new ResizeObserver(sync);observer.observe(node);return()=>observer.disconnect();},[valid,privateMode]);
 const token=periodKey+'|'+points.map(p=>p.label+':'+p.amount).join('|');
 const phase=privateMode||reduced||!valid?'settled':reveal.token===token?(reveal.phase==='active'&&reveal.owner!==owner?'waiting':reveal.phase):'waiting';
 const latestToken=useRef(token);latestToken.current=token;
 // A user preference can remove the active chart before animationend. Release
 // that presentation owner; showing the same dataset again cannot replay it.
 useEffect(()=>()=>{setReveal(previous=>previous.token===latestToken.current&&previous.owner===owner&&previous.phase==='active'?{token:previous.token,owner:null,phase:'settled'}:previous);},[owner,setReveal]);
 useLayoutEffect(()=>{
  if(privateMode||reduced||!valid){setReveal(previous=>previous.token===token&&previous.phase==='settled'?previous:{token,owner:null,phase:'settled'});return;}
  const node=plotRef.current;if(!node)return;
  if(reveal.token===token&&(reveal.phase==='settled'||reveal.phase==='active'&&reveal.owner!==owner))return;
  let started=reveal.token===token&&reveal.phase==='active'&&reveal.owner===owner;
  const finish=()=>setReveal(previous=>previous.token===token&&previous.phase==='active'&&previous.owner===owner?{token,owner:null,phase:'settled'}:previous);
  const start=()=>{if(started||document.hidden)return;started=true;setReveal(previous=>previous.token===token&&previous.phase!=='waiting'?previous:{token,owner,phase:'active'});};
  const observer=new IntersectionObserver(entries=>{const entry=entries[0];if(entry?.isIntersecting&&entry.intersectionRatio>=.25)start();else if(started)finish();},{root:node.closest('[data-testid=overview-scroll-container]'),threshold:[0,.25]});
  observer.observe(node);
  const visibility=()=>{if(document.hidden&&started)finish();else if(!document.hidden){observer.unobserve(node);observer.observe(node);}};
  document.addEventListener('visibilitychange',visibility);
  return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',visibility);};
 // The observer is bound to the authoritative dataset, not each render/scroll.
 },[token,privateMode,reduced,valid,owner,reveal.token,reveal.phase,reveal.owner,setReveal]);
 if(privateMode)return <section className="solis-trend"><h3>Динамика расходов</h3><p>Суммы скрыты</p></section>;
 const smooth=solisWeightedTrend(points),max=Math.max(.01,...points.map(p=>p.amount),...smooth),base=102;
 const y=(n:number)=>base-88*n/max;
 const pointsFor=(values:readonly number[])=>values.map((v,i)=>({x:values.length===1?plotWidth/2:8+(plotWidth-16)*i/(values.length-1),y:y(v)}));
 const lineFor=(coords:ReturnType<typeof pointsFor>)=>coords.map((p,i)=>{if(!i)return 'M'+p.x+' '+p.y;const prev=coords[i-1],mid=(prev.x+p.x)/2;return 'C'+mid+' '+prev.y+' '+mid+' '+p.y+' '+p.x+' '+p.y;}).join(' ');
 const coords=pointsFor(points.map(p=>p.amount)),smoothed=pointsFor(smooth),line=lineFor(coords),smoothLine=lineFor(smoothed);
 const area=(cs:typeof coords,l:string)=>cs.length?'M'+cs[0].x+' '+base+' '+l.replace('M','L')+' L'+cs.at(-1)?.x+' '+base+' Z':'';
 return <section className="solis-trend" aria-label="Фактические обычные расходы за последние прошедшие дни" data-testid="solis-trend">
  <h3>Динамика расходов</h3><p title="Без переводов, связанных обязательных, долговых и проектных операций">Наблюдения за {points.length||0} дней · без переводов и обязательных платежей</p>
  {points.length>0?<><dl className="solis-trend-metrics"><div><dt>Среднее в день</dt><dd>{format(average)} ₽</dd></div><div><dt>{estimate?(estimate.balance<0?'Прогноз дефицита':'Прогноз остатка'):'Утренний ориентир'}</dt><dd data-negative={Boolean(estimate&&estimate.balance<0)}>{estimate?format(estimate.balance)+' ₽':guide!==null?format(guide)+' ₽':'Не рассчитан'}</dd></div></dl>{estimate&&<p className="solis-estimate-detail"><strong>Прогноз до конца месяца</strong> · Оценка расходов: {format(estimate.spending)} ₽ · по текущему темпу, без будущих доходов и внесённых будущих расходов</p>}
  {valid?<><div className="solis-trend-legend"><span><i/>Фактические расходы</span><span><i/>Сглаживание 3 дней</span></div><svg ref={plotRef} viewBox={`0 0 ${plotWidth} 114`} role="img" aria-label="Фактические расходы и сглаживание трёх дней" aria-describedby={id+'description'}>
   <desc id={id+'description'}>{points.map((p,i)=>p.label+': фактические расходы '+format(p.amount)+' ₽, сглаженная величина '+format(smooth[i])+' ₽').join('; ')}</desc>
   <defs><linearGradient id={id+'actual'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--solis-wave-1)" stopOpacity=".30"/><stop offset="1" stopColor="var(--solis-wave-1)" stopOpacity="0"/></linearGradient><linearGradient id={id+'smooth'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--solis-wave-2)" stopOpacity=".22"/><stop offset="1" stopColor="var(--solis-wave-2)" stopOpacity="0"/></linearGradient></defs>
   <path d={'M8 '+base+'H'+(plotWidth-8)} className="solis-trend-baseline"/>
   {average>0&&<path d={'M8 '+y(average)+'H'+(plotWidth-8)} className="solis-trend-guide"/>}
   <g key={token} data-solis-trend-reveal={phase} onAnimationEnd={e=>{if(e.animationName==='solis-trend-reveal')setReveal(previous=>previous.token===token&&previous.owner===owner?{token,owner:null,phase:'settled'}:previous);}}>
    <path d={area(smoothed,smoothLine)} fill={'url(#'+id+'smooth)'} data-solis-trend-area="smooth"/><path d={area(coords,line)} fill={'url(#'+id+'actual)'} data-solis-trend-area="actual"/>
    <path d={smoothLine} className="solis-trend-line solis-trend-smooth" data-solis-trend-line="smooth"/><path d={line} className="solis-trend-line" data-solis-trend-line="actual"/>
    <circle cx={coords.at(-1)?.x} cy={coords.at(-1)?.y} r={3.5} className="solis-trend-dot"/>
   </g>
  </svg><div className="solis-trend-dates"><span>{points[0].label}</span><span>{points.at(-1)?.label}</span></div></>:<p className="solis-trend-empty">Обычных расходов в эти дни нет.</p>}</>:<p className="solis-trend-empty">В выбранном месяце ещё нет прошедших дней.</p>}
 </section>;
}
