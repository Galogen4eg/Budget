import React from 'react';
import {Search,X,Mic} from 'lucide-react';
import {FIELD_CONTROL} from './filterUiTokens';
import {TerraIconButton} from './TerraIconButton';

type InputProps=React.InputHTMLAttributes<HTMLInputElement>&{inset?:'plain'|'search'};
export const TerraInput=React.forwardRef<HTMLInputElement,InputProps>(
 ({inset='plain',className='',...props},ref)=><input {...props} ref={ref} className={[FIELD_CONTROL,inset==='search'?'pl-9 pr-12':'px-3',className].filter(Boolean).join(' ')}/>);
TerraInput.displayName='TerraInput';

export const TerraSelect=React.forwardRef<HTMLSelectElement,React.SelectHTMLAttributes<HTMLSelectElement>>(
 ({className='',...props},ref)=><select {...props} ref={ref} className={[FIELD_CONTROL,'px-3',className].filter(Boolean).join(' ')}/>);
TerraSelect.displayName='TerraSelect';

type SearchProps=Pick<React.InputHTMLAttributes<HTMLInputElement>,'placeholder'|'autoFocus'|'onKeyDown'|'disabled'|'id'|'name'|'autoComplete'> & {
 label:string;value:string;onValueChange:(value:string)=>void;type?:'text'|'search';clearLabel?:string;onVoice?:()=>void;voiceLabel?:string;className?:string;
};

/** One search appearance and clear action; filtering, scope and voice remain caller-owned. */
export function TerraSearchField({label,value,onValueChange,type='text',clearLabel='Очистить поиск',onVoice,voiceLabel='Надиктовать список голосом',className='',...inputProps}:SearchProps){
 const input=React.useRef<HTMLInputElement>(null);
 const clear=()=>{onValueChange('');input.current?.focus({preventScroll:true});};
 return <div data-terra-search-field className={'relative min-w-0 w-full '+className}>
  <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--terra-muted)]"/>
  <TerraInput {...inputProps} ref={input} type={type} inputMode="search" inset="search" aria-label={label} value={value}
   onChange={event=>onValueChange(event.target.value)} className="terra-search-input"/>
  {value?<TerraIconButton label={clearLabel} onClick={clear} disabled={inputProps.disabled} className="absolute right-0 top-1/2 -translate-y-1/2"><X size={16} aria-hidden="true"/></TerraIconButton>:
   onVoice?<TerraIconButton label={voiceLabel} onClick={onVoice} disabled={inputProps.disabled} className="absolute right-0 top-1/2 -translate-y-1/2"><Mic size={16} aria-hidden="true"/></TerraIconButton>:null}
 </div>;
}
