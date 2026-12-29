import {triggerWarmFeedback} from '../../utils/warmFeedback';
import React,{useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {useWarmReducedMotion as useReducedMotion} from '../../hooks/useWarmFeedback';
import {ChevronRight} from 'lucide-react';
import {boundWarmMagnet,nearestWarmDay,warmDueSummary,warmMagnetInfluence,warmWaveLayout,warmWaveTooltipX,type WarmWaveDue,type WarmWavePoint} from '../../utils/warmFiscalWave';

interface Props{
 points:WarmWavePoint[];
 guide:number;
 dues:WarmWaveDue[];
 formatAmount:(value:number)=>string;
 onPointSelect:(point:WarmWavePoint)=>void;
 onOpenDues:()=>void;
}

/** One full-size slider surface serves all days. The painted capsule widths
 * can remain narrow without pretending 31 individual tiny tap targets fit.
 * A separate real details button preserves the old day-detail action. */
export function WarmFiscalWave({points,guide,dues,formatAmount,onPointSelect,onOpenDues}:Props){
 const [compactPlot,setCompactPlot]=useState(()=>window.matchMedia("(max-width:320px)").matches);
 useEffect(()=>{const q=window.matchMedia("(max-width:320px)"),sync=()=>setCompactPlot(q.matches);q.addEventListener("change",sync);sync();return()=>q.removeEventListener("change",sync);},[]);
 const plotHeight=compactPlot?100:140;
 const layout=useMemo(()=>warmWaveLayout(points,guide,plotHeight),[points,guide,plotHeight]);
 const reducedMotion=useReducedMotion();
 const today=points.findIndex(p=>p.isCurrent),lastElapsed=points.reduce((last,p,index)=>p.isFuture?last:index,-1);
 const defaultIndex=Math.max(0,today>=0?today:lastElapsed);
 const [cursor,setCursor]=useState(defaultIndex);
 const [pinned,setPinned]=useState<number|null>(null);
 const [hovering,setHovering]=useState(false),[keyboardTooltip,setKeyboardTooltip]=useState(false);
 const [visiblePulse,setVisiblePulse]=useState(false);
 const plotRef=useRef<HTMLDivElement>(null),bandRef=useRef<HTMLDivElement>(null),tooltipRef=useRef<HTMLDivElement>(null);
 const inFlight=useRef<number|null>(null),pointerX=useRef(0),touchStart=useRef<{x:number;y:number}|null>(null),dragged=useRef(false);
 const selected=Math.max(0,Math.min(points.length-1,pinned??cursor));
 const active=points[selected];
 const selectedDues=active?dues.filter(d=>d.day===active.dateObj.getDate()):[];
 const selectedDueSummary=warmDueSummary(selectedDues);
 const showTooltip=Boolean(active&&(hovering||keyboardTooltip||pinned!==null));
 const dueByDay=useMemo(()=>new Map(points.map((point,index)=>[index,dues.filter(d=>d.day===point.dateObj.getDate())])),[points,dues]);
 const centers=useCallback(()=>{
  const band=bandRef.current;
  return band?[...band.querySelectorAll<HTMLElement>('[data-warm-wave-day]')].map(e=>{const r=e.getBoundingClientRect();return r.left+r.width/2;}):[];
 },[]);
 const clearMagnet=useCallback(()=>{
  if(inFlight.current!==null){cancelAnimationFrame(inFlight.current);inFlight.current=null;}
  const band=bandRef.current;if(!band)return;
  band.dataset.magnetLive='false';
  for(const bar of band.querySelectorAll<HTMLElement>('.warm-wave-ink')){
   bar.style.setProperty('--magnet-lift','0px');bar.style.setProperty('--magnet-scale-x','1');bar.style.setProperty('--magnet-scale-y','1');
  }
 },[]);
 const animatePointer=useCallback((x:number)=>{
  pointerX.current=x;
  if(inFlight.current!==null)return;
  inFlight.current=requestAnimationFrame(()=>{
    inFlight.current=null;
    const band=bandRef.current;if(!band)return;
    const at=centers(),index=nearestWarmDay(pointerX.current,at);
    if(index>=0)setCursor(index);
    band.dataset.magnetLive=reducedMotion?'false':'true';
    if(reducedMotion)return;
    const bars=band.querySelectorAll<HTMLElement>('.warm-wave-ink');
    for(let i=0;i<bars.length;i++){
     const bar=layout.bars[i],bounds=band.getBoundingClientRect(),width=bars[i].offsetWidth;
     const maxScaleX=width>0?Math.min(at[i]-bounds.left,bounds.right-at[i])*2/width:1;
     const effect=boundWarmMagnet(warmMagnetInfluence(pointerX.current-at[i]),{height:bar.height,topRoom:layout.baselineY-bar.height,negative:bar.negative,negativeRoom:layout.negativeHeight,maxScaleX});
     bars[i].style.setProperty('--magnet-lift',effect.lift+'px');
     bars[i].style.setProperty('--magnet-scale-x',String(effect.scaleX));
     bars[i].style.setProperty('--magnet-scale-y',String(effect.scaleY));
    }
  });
 },[centers,reducedMotion,layout]);
 useEffect(()=>()=>{if(inFlight.current!==null)cancelAnimationFrame(inFlight.current);},[]);
 useEffect(()=>{if(reducedMotion)clearMagnet();},[reducedMotion,clearMagnet]);
 useEffect(()=>{
  let inView=false;
  const sync=()=>setVisiblePulse(inView&&document.visibilityState==='visible');
  const observer=new IntersectionObserver(entries=>{inView=entries[0]?.isIntersecting??false;sync();});
  if(plotRef.current)observer.observe(plotRef.current);
  document.addEventListener('visibilitychange',sync);
  return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',sync);};
 },[]);
 useLayoutEffect(()=>{
  if(!showTooltip)return;
  const plot=plotRef.current,tip=tooltipRef.current;if(!plot||!tip)return;
  const position=()=>{
   const center=(centers()[selected]??0)-plot.getBoundingClientRect().left;
   tip.style.left=warmWaveTooltipX(center,plot.clientWidth,tip.offsetWidth)+'px';
  };
  position();const observer=new ResizeObserver(position);observer.observe(plot);observer.observe(tip);
  return ()=>observer.disconnect();
 },[showTooltip,selected,centers,active?.amount,selectedDueSummary.count]);
 const amountText=(point:WarmWavePoint)=>{
  const formatted=formatAmount(Math.abs(point.amount))+' ₽';
  if(point.isFuture&&point.amount!==0)return 'Будущая запись: '+(point.amount<0?'−':'')+formatted;
  if(point.isFuture)return 'Будущий день';
  if(point.amount<0)return 'Корректировка расхода: −'+formatted;
  if(point.amount===0)return 'Расходов нет · '+formatted;
  return '−'+formatted+(guide>0&&point.amount>guide?' · выше ориентира':'');
 };
 const describe=(point:WarmWavePoint)=>{
  const matching=dues.filter(d=>d.day===point.dateObj.getDate());
  const summary=warmDueSummary(matching);
  return [point.fullLabel||point.label,amountText(point),summary.count?'Будущие обязательные платежи: '+summary.count+', '+formatAmount(summary.amount)+' ₽':null].filter(Boolean).join(' · ');
 };
 const selectIndex=(index:number)=>{
  const next=Math.max(0,Math.min(points.length-1,index));
  if(next!==selected)triggerWarmFeedback("tick");setCursor(next);setPinned(null);setKeyboardTooltip(true);
 };
 if(!active)return null;
 return <div data-warm-wave className="warm-wave" data-wave-count={points.length} style={{"--wave-band-height":plotHeight+"px"} as React.CSSProperties}>
  <div ref={plotRef} className="warm-wave-interaction" role="slider" tabIndex={0} aria-label="Выбрать день на графике расходов"
    aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={selected+1} aria-valuetext={describe(active)}
    data-testid="warm-wave-selector"
    onFocus={()=>setKeyboardTooltip(true)} onBlur={()=>setKeyboardTooltip(false)}
    onKeyDown={e=>{
     let next:number|null=null;
     if(e.key==='ArrowRight'||e.key==='ArrowUp')next=selected+1;
     else if(e.key==='ArrowLeft'||e.key==='ArrowDown')next=selected-1;
     else if(e.key==='Home')next=0;
     else if(e.key==='End')next=points.length-1;
     else if(e.key==='PageUp')next=selected+7;
     else if(e.key==='PageDown')next=selected-7;
     if(next!==null){e.preventDefault();selectIndex(next);return;}
     if(e.key==='Enter'||e.key===' '){e.preventDefault();setPinned(prev=>prev===selected?null:selected);setKeyboardTooltip(true);}
     if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setPinned(null);setHovering(false);setKeyboardTooltip(false);clearMagnet();}
    }}
    onPointerDown={e=>{dragged.current=false;touchStart.current=e.pointerType==='touch'?{x:e.clientX,y:e.clientY}:null;}}
    onPointerMove={e=>{
      if(e.pointerType==='touch'&&touchStart.current){
       const dx=Math.abs(e.clientX-touchStart.current.x),dy=Math.abs(e.clientY-touchStart.current.y);
       if(dx<6||dx<=dy)return;
       dragged.current=true;
      }
      setHovering(true);animatePointer(e.clientX);
    }}
    onPointerUp={e=>{touchStart.current=null;if(e.pointerType==='touch'){setHovering(false);clearMagnet();}}}
    onPointerCancel={()=>{touchStart.current=null;setHovering(false);clearMagnet();}}
    onPointerLeave={()=>{touchStart.current=null;setHovering(false);clearMagnet();}}
    onClick={e=>{
      if(dragged.current){dragged.current=false;return;}
      const index=nearestWarmDay(e.clientX,centers());if(index<0)return;
      if(index!==selected)triggerWarmFeedback("tick");setCursor(index);setPinned(prev=>prev===index?null:index);
    }}>
   <div ref={bandRef} className="warm-wave-band" data-magnet-live="false" aria-hidden="true">
    {layout.guideBottom!==null&&<div className="warm-wave-guide" data-warm-wave-guide style={{bottom:layout.guideBottom+'px'}}/>}
    {layout.negativeHeight>0&&<div className="warm-wave-zero-line" style={{bottom:layout.negativeHeight+'px'}}/>}
    {points.map((point,index)=>{
     const bar=layout.bars[index],dayDues=dueByDay.get(index)||[];
     return <div key={point.dateObj.getTime()} className="warm-wave-day" data-warm-wave-day={point.dateObj.getDate()}
       data-wave-state={bar.state} data-wave-amount={bar.amount} data-wave-selected={showTooltip&&index===selected}
       data-wave-pinned={pinned===index}>
      <span className="warm-wave-ink" data-wave-negative={bar.negative} style={{height:bar.height+'px',bottom:bar.negative?undefined:layout.negativeHeight+'px',top:bar.negative?layout.baselineY+'px':undefined}}/>
      {dayDues.length>0&&<span className="warm-wave-beacon" data-warm-wave-beacon={dayDues.length} data-playing={visiblePulse&&!reducedMotion}/>}
     </div>;
    })}
   </div>
   <div className="warm-wave-ticks" aria-hidden="true">
    {points.map((point,index)=>index===0||index===6||index===13||index===20||index===points.length-1?<span key={index} style={{left:(index+.5)/points.length*100+'%'}}>{point.label}</span>:null)}
   </div>
   {showTooltip&&<div ref={tooltipRef} className="warm-wave-tooltip" aria-hidden="true" data-testid="overview-chart-readout" data-active="true" data-wave-pinned={pinned!==null}>
    <span>{active.fullLabel||active.label}</span><strong>{amountText(active)}</strong>
    {selectedDueSummary.count>0&&<span>{selectedDues.slice(0,2).map(d=>d.name).join(', ')}{selectedDues.length>2?' · ещё '+(selectedDues.length-2):''} · {formatAmount(selectedDueSummary.amount)} ₽</span>}
   </div>}
  </div>
  <div className="warm-wave-actions">
   <span className="warm-wave-selected-label" aria-hidden="true">{active.fullLabel||active.label}{pinned!==null?' · закреплено':''}</span>
   {selectedDueSummary.count>0&&<button type="button" className="terra-press" onClick={onOpenDues} aria-label={'Открыть обязательные платежи на '+(active.fullLabel||active.label)} data-testid="warm-wave-dues-action">Платежи {selectedDueSummary.count}</button>}
   <button type="button" className="terra-press" onClick={()=>onPointSelect(active)} aria-label={'Открыть операции за '+(active.fullLabel||active.label)} data-testid="warm-wave-details">День <ChevronRight size={14} aria-hidden="true"/></button>
  </div>
 </div>;
}
