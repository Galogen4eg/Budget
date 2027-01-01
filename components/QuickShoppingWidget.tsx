import {QUICK_SHOPPING_CLARIFY} from '../utils/quickShoppingParser';
import {WarmShoppingMark} from './TerraShoppingRowParts';
import type {WarmShoppingCompletion} from '../hooks/useWarmShoppingCompletion';
import { TerraEmptyState } from './TerraEmptyState';
import React from 'react';
import { ChevronRight, Plus, Check } from 'lucide-react';
import { ShoppingItem } from '../types';
import { DASHBOARD_CARD, SECTION_HEADING, TOOLBAR_ACTION_PRIMARY, ICON_ACTION } from './filterUiTokens';

export interface QuickShoppingWidgetProps {
  activeShoppingItems: ShoppingItem[];
  displayShoppingItems: any[];
  newShoppingTitle: string;
  setNewShoppingTitle: (val: string) => void;
  isAddingShopping: boolean;
  pendingShoppingIds?: readonly string[];
  completion:WarmShoppingCompletion;
  handleToggleShopping: (item: any) => Promise<void>;
  handleAddShoppingInline: (e: React.FormEvent) => Promise<void>;
  onNavigateTab: (tabId: string) => void;
  liveParsedShopping?: {title:string;amount:string|number;unit:string}[];
  desktop?:boolean;
  ready?:boolean;
  confirmed?:boolean;
}

export const QuickShoppingWidget: React.FC<QuickShoppingWidgetProps> = ({
  activeShoppingItems,
  displayShoppingItems,
  newShoppingTitle,
  setNewShoppingTitle,
  isAddingShopping,
  pendingShoppingIds=[],completion,
  handleToggleShopping,
  handleAddShoppingInline,
  onNavigateTab,
  liveParsedShopping=[],
  desktop=false,ready=true,confirmed=true,
}) => {
  const [composerOpen,setComposerOpen]=React.useState(false);
  const composerId=React.useId();
  const openComposerRef=React.useRef<HTMLButtonElement>(null);
  const restoreComposerFocus=React.useRef(false);
  React.useEffect(()=>{if(!composerOpen&&restoreComposerFocus.current){restoreComposerFocus.current=false;openComposerRef.current?.focus({preventScroll:true});}},[composerOpen]);
  return (
    <section data-testid="overview-shopping-card" data-warm-quick-shopping="true" className={`${DASHBOARD_CARD} terra-layout-surface space-y-2`}>
      <div data-overview-section-head className="terra-overview-section-head flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className={SECTION_HEADING}>
            Список покупок
          </h3>
          {ready&&activeShoppingItems.length>0&&<span className="text-[var(--terra-muted)] text-xs font-medium tabular-nums">
            {activeShoppingItems.length}
          </span>}
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('shopping')}
          aria-label="Открыть все покупки" data-testid="overview-shopping-link" data-warm-shopping-fallback
          className="terra-overview-link min-h-[44px] shrink-0 flex items-center gap-1 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-sm font-semibold text-[var(--terra-primary-text)] hover:bg-[var(--terra-soft)] transition-colors cursor-pointer"
        >
          <span>Все</span>
          <ChevronRight size={14} />
        </button>
      </div>

      {!ready&&<p role="status" data-testid="overview-shopping-pending" className="text-sm text-[var(--terra-muted)]">{confirmed?'Последний подтверждённый список. Идёт синхронизация.':'Список покупок пока не подтверждён.'}</p>}
      <div className="divide-y divide-[var(--terra-border)]">
        {ready&&displayShoppingItems.length === 0 && (
          <TerraEmptyState compact message="Список пуст"/>
        )}
        {(confirmed?displayShoppingItems:[]).slice(0, 4).map((item, idx) => (
          <div 
            key={item.id ? `mob-shop-${item.id}` : `mob-shop-idx-${idx}`} data-shopping-id={item.id} data-warm-shopping-moving={completion.moving(item.id)} data-warm-shopping-checked={completion.checked(item)}
            className="terra-overview-shopping-row px-1 py-1 grid grid-cols-[44px_minmax(0,1fr)_minmax(44px,28%)] min-w-0 items-center gap-2"
          >
              <button
                type="button"
                onClick={() => handleToggleShopping(item as any)}
                disabled={!ready||pendingShoppingIds.includes(item.id)}
                aria-busy={pendingShoppingIds.includes(item.id)}
                data-warm-shopping-toggle aria-pressed={completion.checked(item)}
                aria-label={`Отметить покупку «${item.title}» как ${completion.checked(item) ? 'невыполненную' : 'выполненную'}`}
                className="relative w-11 h-11 shrink-0 flex items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] hover:bg-[var(--terra-soft)] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              >
                <WarmShoppingMark checked={completion.checked(item)} moving={completion.moving(item.id)} lifecycle={completion.motionLifecycle(item.id)}/>
              </button>
              <span data-shopping-title className={`text-sm min-w-0 break-words font-medium ${completion.checked(item) ? 'line-through text-[var(--terra-muted)]' : 'text-[var(--terra-ink)]'}`}>
                {item.title}
              </span>
            <span className="text-sm min-w-0 text-right [overflow-wrap:anywhere] font-medium tabular-nums text-[var(--terra-muted)]">
              {item.amount ? `${String(item.amount).replace('.', ',')} ${item.unit || 'шт'}` : '1 шт'}
            </span>
          </div>
        ))}
      </div>

      {ready&&displayShoppingItems.length>4&&<button type="button" onClick={()=>onNavigateTab('shopping')} className="min-h-[44px] text-sm font-semibold text-[var(--terra-primary-text)] w-full text-left px-1 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">Ещё {displayShoppingItems.length-4} · Все покупки <ChevronRight size={14} className="inline" aria-hidden="true"/></button>}
      {!composerOpen&&!isAddingShopping&&<button ref={openComposerRef} type="button" data-warm-shopping-fallback disabled={!ready} aria-expanded={false} aria-controls={composerId} onClick={()=>setComposerOpen(true)} className="terra-editorial-text-action"><Plus size={16} aria-hidden="true"/>Добавить покупку</button>}
      {(composerOpen||isAddingShopping)&&<form id={composerId} 
        onSubmit={handleAddShoppingInline} 
        className="grid grid-cols-[minmax(0,1fr)_44px] gap-2 items-center"
      >
        <input 
          type="text"
          autoFocus={composerOpen}
          value={newShoppingTitle}
          onChange={(e) => setNewShoppingTitle(e.target.value)}
          placeholder="Добавить покупку…"
          disabled={isAddingShopping||!ready}
          aria-label="Название новой покупки"
          className="text-base min-h-[44px] min-w-0 w-full px-3 rounded-xl border border-[var(--terra-control-border)] bg-[var(--terra-surface)] text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
        />
        <button
          type="submit"
          disabled={!ready||!newShoppingTitle.trim() || isAddingShopping || !liveParsedShopping.length}
          aria-busy={isAddingShopping}
          aria-label={desktop?"Добавить в список покупок":"Добавить покупку"}
          className={ICON_ACTION+" "+TOOLBAR_ACTION_PRIMARY+" terra-press"}
        >
          {isAddingShopping?<span className="w-4 h-4 rounded-full border-2 border-current border-r-transparent animate-spin motion-reduce:animate-none" aria-hidden="true"/>:<Plus size={18} strokeWidth={2.4} aria-hidden="true"/>}
        </button>
        {!isAddingShopping&&<button type="button" onClick={()=>{restoreComposerFocus.current=true;setComposerOpen(false);}} className="terra-editorial-text-action col-span-2">Свернуть</button>}
      </form>}
      {isAddingShopping&&<p role="status" className="text-xs text-[var(--terra-muted)]">Добавление покупок…</p>}
      {newShoppingTitle.trim()&&!liveParsedShopping.length&&<p role="status" data-solis-shopping-clarify className="text-xs text-[var(--terra-offline-text)]">{QUICK_SHOPPING_CLARIFY}</p>}
      {liveParsedShopping.length>0&&<div data-testid="overview-shopping-preview" className="divide-y divide-[var(--terra-border)] text-xs text-[var(--terra-muted)]" aria-label="Предпросмотр покупок">{liveParsedShopping.map((item,index)=><div key={index} className="flex items-baseline justify-between gap-2 py-1.5"><span className="min-w-0 [overflow-wrap:anywhere]">{item.title}</span><span className="shrink-0 tabular-nums">{String(item.amount).replace('.', ',')} {item.unit}</span></div>)}</div>}
    </section>
  );
};

export default QuickShoppingWidget;
