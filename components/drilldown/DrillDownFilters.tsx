import React from 'react';
import {Search,X} from 'lucide-react';
import {FILTER_RAIL,FILTER_CHIP,FILTER_CHIP_ACTIVE,FILTER_CHIP_IDLE,ICON_ACTION} from '../filterUiTokens';

interface Props{
 searchQuery:string;
 setSearchQuery:(query:string)=>void;
 typeFilter:'all'|'expense'|'income';
 setTypeFilter:(type:'all'|'expense'|'income')=>void;
 count:number;
 privacy:boolean;
}
export default function DrillDownFilters({searchQuery,setSearchQuery,typeFilter,setTypeFilter,count,privacy}:Props){
 return <div className="min-w-0 space-y-2" data-testid="drilldown-filters">
  <div className="relative min-w-0 flex items-center">
   <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 text-[var(--terra-muted)]"/>
   <input type="text" aria-label="Поиск по операциям" value={searchQuery} onChange={event=>setSearchQuery(event.target.value)} placeholder={privacy?'Поиск по названию':'Название или сумма'} className="w-full min-h-[44px] min-w-0 pl-9 pr-12 rounded-xl bg-[var(--terra-surface)] border border-[var(--terra-control-border)] text-sm text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"/>
   {searchQuery&&<button type="button" aria-label="Очистить поиск операций" onClick={()=>setSearchQuery('')} className={ICON_ACTION+' absolute right-0 text-[var(--terra-muted)] hover:text-[var(--terra-ink)]'}><X size={16} aria-hidden="true"/></button>}
  </div>
  <div role="group" aria-label="Тип операций в реестре" className={FILTER_RAIL}>
   {(['all','expense','income'] as const).map(type=><button type="button" key={type} aria-pressed={typeFilter===type} onClick={()=>setTypeFilter(type)} className={FILTER_CHIP+' '+(typeFilter===type?FILTER_CHIP_ACTIVE:FILTER_CHIP_IDLE)}>{type==='all'?`Все (${count})`:type==='expense'?'Расход':'Доход'}</button>)}
  </div>
 </div>;
}
