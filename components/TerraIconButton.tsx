import React from 'react';
import {Bell,Settings,X} from 'lucide-react';
import {useData} from '../contexts/DataContext';
import {usePendingReviewCount} from '../contexts/PendingReviewCountContext';
import {ICON_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_QUIET,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

type IconProps=Omit<React.ButtonHTMLAttributes<HTMLButtonElement>,'aria-label'> & {
 label:string; tone?:'quiet'|'idle'|'primary'|'danger'|'pending'; mobileOnly?:boolean;
};
export const TerraIconButton=React.forwardRef<HTMLButtonElement,IconProps>(
 ({label,tone='quiet',mobileOnly=false,className='',type='button',title=label,...props},ref)=><button
 {...props} ref={ref} type={type} title={title} aria-label={label}
 className={[ICON_ACTION,tone==='primary'?TOOLBAR_ACTION_PRIMARY:tone==='idle'?TOOLBAR_ACTION_IDLE:tone==='danger'?'bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)]':tone==='pending'?'bg-[var(--terra-pending-soft)] text-[var(--terra-pending-text)]':TOOLBAR_ACTION_QUIET,'terra-press',mobileOnly?'md:hidden':'',className].filter(Boolean).join(' ')}
 />);
TerraIconButton.displayName='TerraIconButton';

export const TerraCloseButton=React.forwardRef<HTMLButtonElement,Pick<IconProps,'label'|'onClick'|'disabled'|'className'|'tone'>>(
 ({label='Закрыть',tone='idle',...props},ref)=><TerraIconButton {...props} ref={ref} label={label} tone={tone}><X size={18} aria-hidden="true"/></TerraIconButton>);
TerraCloseButton.displayName='TerraCloseButton';

export function TerraNotificationButton({onClick,mobileOnly=false,descriptionId}:{onClick:()=>void;mobileOnly?:boolean;descriptionId?:string}){
 const {notifications=[]}=useData();
 const pendingReviewCount=usePendingReviewCount();
 const unread=notifications.filter(n=>!n.isRead).length;
 const notificationCount=unread+(pendingReviewCount>0?1:0);
 const generatedId=React.useId();
 const unreadDescriptionId=descriptionId??generatedId;
 return <TerraIconButton label="Уведомления" onClick={onClick} mobileOnly={mobileOnly} className="relative" aria-describedby={notificationCount>0?unreadDescriptionId:undefined}>
  <Bell size={18} aria-hidden="true"/>
  {notificationCount>0&&<><span data-terra-unread-indicator aria-hidden="true" className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[var(--terra-danger-text)]"/><span id={unreadDescriptionId} className="sr-only">Уведомлений: {notificationCount}, операций на разбор: {pendingReviewCount}</span></>}
 </TerraIconButton>;
}
export function TerraSettingsButton({onClick,mobileOnly=false,desktop=false}:{onClick:()=>void;mobileOnly?:boolean;desktop?:boolean}){
 return <TerraIconButton label={desktop?'Настройки':'Настройки и профиль'} onClick={onClick} mobileOnly={mobileOnly}><Settings size={18} strokeWidth={2.2} aria-hidden="true"/></TerraIconButton>;
}
