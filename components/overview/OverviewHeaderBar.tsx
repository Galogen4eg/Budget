import {TerraPeriodStepButton} from '../TerraPeriodControls';
import React from 'react';
import {AnimatePresence} from 'framer-motion';
import SolisPopoverFrame from '../SolisPopoverFrame';
import { 
  Eye, EyeOff, Plus, ChevronDown, Calendar, ChevronLeft, ChevronRight 
} from 'lucide-react';
import { AppSettings, FamilyMember } from '../../types';
import { TOOLBAR_ACTION, TOOLBAR_ACTION_IDLE, TOOLBAR_ACTION_PRIMARY, TOOLBAR_ACTION_QUIET, ICON_ACTION, PAGE_HEADING } from '../filterUiTokens';

interface OverviewHeaderBarProps {
  settings: AppSettings;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  currentMemberName: string;
  memberInitial: string;
  attention?: React.ReactNode;
  title?:string;
  externalChrome?:boolean;
  onOpenAddModal: () => void;
  onOpenBudgetReport?:()=>void;
}

export const OverviewHeaderBar: React.FC<OverviewHeaderBarProps> = ({
  settings,
  updateSettings,
  currentMemberName,
  memberInitial,
  attention,title,externalChrome=false,
  onOpenAddModal,onOpenBudgetReport
}) => {
  return (
    <header data-overview-toolbar className="terra-overview-toolbar w-full min-w-0">
      <div><h1 className={PAGE_HEADING}>{title||'Фокус'}</h1><p className="solis-overview-subtitle">Баланс, резервы и динамика расходов</p></div>
      {/* Toolbar Controls Subgrid: Auto-flowing columns pinned to the right edge */}
      {!externalChrome&&<div data-overview-toolbar-actions className="terra-overview-toolbar-actions flex flex-wrap items-center justify-end gap-2 min-w-0">
        {/* Privacy Toggle */}
        <button
          type="button"
          onClick={() => updateSettings({ privacyMode: !settings.privacyMode })}
          className={`${TOOLBAR_ACTION} ${TOOLBAR_ACTION_IDLE} !w-11 !px-0 cursor-pointer`}
          title={settings.privacyMode ? 'Показать суммы' : 'Скрыть суммы'}
          aria-label={settings.privacyMode ? 'Показать суммы' : 'Скрыть суммы'}
          aria-pressed={settings.privacyMode}
        >
          {settings.privacyMode ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>

      </div>}
      {attention}
      {externalChrome&&<div className="solis-overview-actions"><button type="button" className="solis-action-primary" onClick={onOpenAddModal}><Plus size={16}/>Операция</button>{onOpenBudgetReport&&<button type="button" className="solis-action-quiet" onClick={onOpenBudgetReport}>Отчёт месяца</button>}</div>}
    </header>
  );
};

/** Same desktop month interaction, placed with the financial summary. */
interface OverviewDesktopMonthPickerProps {
  testId?:string;
  currentMonthName: string;
  isMonthPickerOpen: boolean;
  setIsMonthPickerOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  monthOptions: { key: string; label: string; date: Date }[];
  activeMonth: Date;
  onMonthChange: (date: Date) => void;
  onStepMonth: (step: number) => void;
}
export const OverviewDesktopMonthPicker: React.FC<OverviewDesktopMonthPickerProps> = ({
  testId="overview-month-selector-desktop",currentMonthName,
  isMonthPickerOpen,
  setIsMonthPickerOpen,
  monthOptions,
  activeMonth,
  onMonthChange,
  onStepMonth
}) => (
        <div data-testid={testId} className="terra-overview-month-step flex items-center gap-1 min-w-0">
          <TerraPeriodStepButton direction={-1} onClick={()=>onStepMonth(-1)}/>
          <div className="relative min-w-0" onKeyDown={e=>{if(e.key==="Escape"&&isMonthPickerOpen){e.stopPropagation();setIsMonthPickerOpen(false);e.currentTarget.querySelector("button")?.focus();}}}>
          <button
            type="button"
            onClick={() => setIsMonthPickerOpen(prev => !prev)}
            aria-expanded={isMonthPickerOpen} aria-controls="overview-month-options"
            aria-label={`Выбрать месяц. Сейчас: ${currentMonthName}`}
            className={`${TOOLBAR_ACTION} ${TOOLBAR_ACTION_IDLE} cursor-pointer`}
          >
            <Calendar size={14} className="text-[var(--terra-primary-text)]" />
            <span className="capitalize">{currentMonthName}</span>
            <ChevronDown size={14} className={`text-graphite-muted transition-transform ${isMonthPickerOpen ? 'rotate-180' : ''}`} />
          </button>

          {isMonthPickerOpen&&<div className="fixed inset-0 z-20" onClick={()=>{setIsMonthPickerOpen(false);document.querySelector<HTMLButtonElement>('[aria-controls="overview-month-options"]')?.focus({preventScroll:true});}} aria-hidden="true"/>}
          <AnimatePresence>{isMonthPickerOpen&&<SolisPopoverFrame key="month-options" id="overview-month-options" label="Доступные месяцы" className="absolute right-0 top-full mt-2 w-48 max-h-[min(50dvh,22rem)] bg-[var(--terra-surface)] dark:bg-[var(--terra-surface)] border border-[var(--terra-border)] rounded-2xl shadow-lg z-30 py-1.5 overflow-y-auto overscroll-y-contain font-sans terra-menu">
                {monthOptions.map(m => {
                  const isSelected = 
                    m.date.getMonth() === activeMonth.getMonth() && 
                    m.date.getFullYear() === activeMonth.getFullYear();
                  return (
                    <button
                      key={m.key}
                      type="button" aria-pressed={isSelected}
                      onClick={() => {
                        onMonthChange(m.date);
                        setIsMonthPickerOpen(false);
                        const trigger=document.querySelector<HTMLButtonElement>('[aria-controls="overview-month-options"]');trigger?.focus({preventScroll:true});
                      }}
                      className={`min-h-[44px] w-full text-left px-4 py-2 text-sm font-semibold flex items-center justify-between hover:bg-[var(--terra-soft)] transition cursor-pointer ${
                        isSelected ? 'text-[var(--terra-primary-text)] font-semibold bg-[var(--terra-primary-soft)]' : 'text-[var(--terra-ink)]'
                      }`}
                    >
                      <span className="capitalize">{m.label}</span>
                      {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-[var(--terra-primary-text)]" />}
                    </button>
                  );
                })}
              </SolisPopoverFrame>}</AnimatePresence>
        </div>

          <TerraPeriodStepButton direction={1} onClick={()=>onStepMonth(1)}/>
        </div>
);

export default OverviewHeaderBar;
