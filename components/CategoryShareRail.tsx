import React from 'react';

/** A financial share is always read beside its progress track, never on a separate line. */
export function CategoryShareRail({percent,label,tint,overview=false}:{percent:number;label:string;tint?:string;overview?:boolean}){
  const color=tint&&/^#[\da-f]{3}([\da-f]{3})?$/i.test(tint)?tint:'#858078';
  const style={width:percent+'%',...(overview?{'--terra-category-tint':color}:{backgroundColor:'var(--terra-primary-text)'})} as React.CSSProperties;
  return <span data-category-share-rail className="flex min-w-0 items-center gap-2">
    <span data-category-share-track aria-hidden="true" className="block min-w-0 flex-1 h-1 rounded-full bg-[var(--terra-soft)] overflow-hidden">
      <span data-category-share-fill data-overview-category-fill={overview?'':undefined} className={(overview?'terra-category-fill ':'')+'block h-full rounded-full terra-progress'} style={style}/>
    </span>
    <span data-category-share data-overview-category-percent={overview?'':undefined} className="shrink-0 min-w-[3.5em] text-right whitespace-nowrap text-xs text-[var(--terra-muted)] tabular-nums">{label}</span>
  </span>;
}
