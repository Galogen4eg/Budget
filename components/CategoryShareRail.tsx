import React from 'react';
import {WarmFlowRail} from './drilldown/WarmFlowRail';
import type {WarmCategoryComparison} from '../utils/warmFlows';

type LimitProgress={accessibleName:string;valueText:string;fillClass:string};
type Props={percent:number;label:string;tint?:string;overview?:boolean;limit?:LimitProgress;warm?:boolean;warmIndex?:number;warmComparison?:WarmCategoryComparison};

/** Shared visual anatomy for a share or a limit, with distinct financial semantics. */
export function CategoryShareRail({percent,label,tint,overview=false,limit,warm=false,warmIndex,warmComparison}:Props){
  if(warm&&!limit)return <WarmFlowRail share={percent} label={label} index={warmIndex} comparison={warmComparison}/>;
  const color=tint&&/^#[\da-f]{3}([\da-f]{3})?$/i.test(tint)?tint:'#858078';
  const style={width:percent+'%',...(limit?{}:overview?{'--terra-category-tint':color}:{backgroundColor:tint?`color-mix(in srgb, ${color} 65%, var(--terra-ink))`:'var(--terra-primary-text)'})} as React.CSSProperties;
  return <span data-category-share-rail data-category-limit-rail={limit?'':undefined} className="flex min-w-0 items-center gap-2">
    <span data-category-share-track data-testid={limit?'category-limit-progress':undefined}
      aria-hidden={limit?undefined:true} role={limit?'progressbar':undefined}
      aria-label={limit?.accessibleName} aria-valuemin={limit?0:undefined} aria-valuemax={limit?100:undefined} aria-valuenow={limit?percent:undefined} aria-valuetext={limit?.valueText}
      className={'block min-w-0 flex-1 rounded-full bg-[var(--terra-soft)] overflow-hidden '+(limit?'h-2':'h-1')}>
      <span data-category-share-fill data-overview-category-fill={overview?'':undefined} className={'block h-full rounded-full '+(limit?'transition-[width] duration-200 motion-reduce:transition-none '+limit.fillClass:(overview?'terra-category-fill ':'')+'terra-progress')} style={style}/>
    </span>
    <span data-category-share data-category-limit-percent={limit?'':undefined} data-overview-category-percent={overview?'':undefined} className="shrink-0 min-w-[3.5em] text-right whitespace-nowrap text-xs text-[var(--terra-muted)] tabular-nums">{label}</span>
  </span>;
}
