import React from 'react';

type EmptyProps=React.HTMLAttributes<HTMLDivElement>&{
 message:React.ReactNode;detail?:React.ReactNode;compact?:boolean;align?:'start'|'center';
};

/** Empty data only. Loading, stale, pending and error states retain their separate owners. */
export function TerraEmptyState({message,detail,compact=false,align='start',children,className='',...props}:EmptyProps){
 return <div {...props} data-terra-empty-state className={['min-w-0 max-w-full [overflow-wrap:anywhere]',compact?'py-1':'px-3 py-4',align==='center'?'text-center':'text-left',className].filter(Boolean).join(' ')}>
  <div role="status" className="space-y-1">
   <p className="text-sm leading-snug text-[var(--terra-muted)]">{message}</p>
   {detail&&<p className="text-xs leading-relaxed text-[var(--terra-muted)]">{detail}</p>}
  </div>
  {children&&<div className={'flex flex-wrap gap-2 mt-1 '+(align==='center'?'justify-center':'justify-start')}>{children}</div>}
 </div>;
}
