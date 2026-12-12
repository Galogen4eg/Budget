import React from 'react';
import {ChevronRight} from 'lucide-react';

type ButtonProps=React.ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'primary'|'secondary'|'quiet'|'icon'};
export const MoneyButton=React.forwardRef<HTMLButtonElement,ButtonProps>(
 ({variant='quiet',className='',type='button',...props},ref)=><button {...props} type={type} ref={ref} className={['money-control','money-'+(variant==='icon'?'icon-button':variant),className].filter(Boolean).join(' ')}/>);
MoneyButton.displayName='MoneyButton';

export function MoneyPanel({title,action,children,className='',id}:{title:string;action?:React.ReactNode;children:React.ReactNode;className?:string;id?:string}){
 return <section className={'money-section '+className} aria-label={title} data-money-panel={id}><div className="money-section-head"><h2>{title}</h2>{action}</div>{children}</section>;
}
export function MoneyEmpty({title,children}:{title:string;children?:React.ReactNode}){
 return <div className="money-empty"><h3>{title}</h3>{children&&<div className="money-muted">{children}</div>}</div>;
}
export function MoneyLinkRow({title,subtitle,value,icon,onClick}:{title:string;subtitle?:string;value?:React.ReactNode;icon:React.ReactNode;onClick:()=>void}){
 return <button type="button" className="money-record money-link-row" onClick={onClick}><span className="money-row-icon">{icon}</span><span className="money-row-copy"><strong>{title}</strong>{subtitle&&<small>{subtitle}</small>}</span><span className="money-row-end">{value??<ChevronRight size={17} aria-hidden="true"/>}</span></button>;
}
