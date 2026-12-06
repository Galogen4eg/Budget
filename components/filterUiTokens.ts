/** Shared mobile/desktop Terra filter primitives.
 * The rail scrolls as one unit; chips must never shrink or wrap internally.
 */
export const FILTER_RAIL = 'flex w-full max-w-full min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain touch-pan-x no-scrollbar py-1';
export const FILTER_CHIP = 'inline-flex min-h-[44px] flex-none shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold leading-tight transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)]';
export const FILTER_CHIP_ACTIVE = 'bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]';
export const FILTER_CHIP_IDLE = 'bg-[var(--terra-soft)] text-[var(--terra-ink)] hover:bg-[var(--terra-primary-soft)]';

/** Section cards: no gradient, large drop shadow or arbitrary radius. */
export const SURFACE_SHELL = 'rounded-2xl border border-[var(--terra-border)] bg-[var(--terra-surface)] min-w-0';
export const SURFACE_CARD = SURFACE_SHELL + ' p-4 sm:p-5';
export const PAGE_HEADING = 'font-headline text-xl sm:text-2xl font-bold tracking-tight text-[var(--terra-ink)]';
export const SECTION_HEADING = 'font-headline text-lg font-bold leading-tight text-[var(--terra-ink)]';

/** Shared 44px toolbar actions and calm dashboard surfaces. */
export const TOOLBAR_ACTION = 'inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] disabled:opacity-50 disabled:cursor-not-allowed';
export const TOOLBAR_ACTION_IDLE = 'bg-[var(--terra-soft)] text-[var(--terra-ink)] hover:bg-[var(--terra-primary-soft)]';
export const TOOLBAR_ACTION_QUIET = 'text-[var(--terra-muted)] hover:text-[var(--terra-ink)] hover:bg-[var(--terra-soft)]';
export const TOOLBAR_ACTION_PRIMARY = 'bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] hover:bg-[var(--terra-primary-hover)]';
export const DASHBOARD_CARD = SURFACE_CARD + ' min-w-0';
export const CHART_TOOLTIP = 'bg-[var(--terra-surface)] text-[var(--terra-ink)] border border-[var(--terra-border)] px-3 py-2 rounded-xl text-xs pointer-events-none shadow-sm';

export const CHART_READOUT = 'min-h-[44px] flex flex-wrap content-center items-baseline gap-x-3 gap-y-1 py-1 text-xs text-[var(--terra-muted)]';

/** Native controls share geometry and semantic focus/feedback. */
export const ICON_ACTION = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)] disabled:opacity-50 disabled:cursor-not-allowed';

/** Shared native fields. Padding is supplied by the plain/search field variant. */
export const FIELD_CONTROL = 'min-h-[44px] min-w-0 w-full rounded-xl border border-[var(--terra-control-border)] bg-[var(--terra-surface)] py-2 text-sm text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50 disabled:cursor-not-allowed';
