import React from 'react';

/** Structural parts only: each dialog keeps its portal, focus trap and close/save logic. */
type PartProps=React.HTMLAttributes<HTMLElement>;
export function TerraDialogHeader({className='',children,align='center',...props}:PartProps&{align?:'center'|'start'}){
 return <header {...props} data-terra-dialog-header className={['terra-editor-header flex min-w-0 justify-between gap-2 px-3 sm:px-4 py-2 border-b border-[var(--terra-border)] bg-[var(--terra-surface)] shrink-0',align==='start'?'items-start':'items-center',className].filter(Boolean).join(' ')}>{children}</header>;
}

type BodyProps=React.HTMLAttributes<HTMLDivElement>&{padding?:'content'|'list'};
export const TerraDialogBody=React.forwardRef<HTMLDivElement,BodyProps>(
 ({padding='content',className='',children,...props},ref)=><div {...props} ref={ref} data-terra-dialog-body className={['terra-dialog-body flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-y-contain',padding==='list'?'px-3 sm:px-4':'p-3 sm:p-4',className].filter(Boolean).join(' ')}>{children}</div>);
TerraDialogBody.displayName='TerraDialogBody';

export function TerraDialogFooter({className='',children,layout='actions',...props}:PartProps&{layout?:'actions'|'split'|'stack'}){
 return <footer {...props} data-terra-dialog-footer className={['terra-overview-dialog-footer min-w-0 shrink-0 p-3 sm:px-4 border-t border-[var(--terra-border)] bg-[var(--terra-surface)]',layout==='stack'?'space-y-2':'flex flex-wrap items-center gap-2 '+(layout==='split'?'justify-between':'justify-end'),className].filter(Boolean).join(' ')}>{children}</footer>;
}
