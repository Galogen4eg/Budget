import React, { useState, useMemo, useCallback } from 'react';
import { 
  Calendar, Remove, Add, 
  Build, ContentCopy, SearchCheck, FolderZip, DeleteSweep
} from './BudgetIcons';
import { AppSettings, Transaction } from '../types';
import { toast } from 'sonner';
import {SettingsValue,SettingsEditorDialog} from './SettingsEditors';
import {useSettingsEditorFocus} from '../hooks/useSettingsEditorFocus';

/** Константы по умолчанию для параметров финансового контура */
export const DEFAULT_INITIAL_BALANCE = 125000;
export const DEFAULT_INITIAL_BALANCE_DATE = '2024-10-01';
export const DEFAULT_SALARY_DATES: readonly number[] = [10, 25];
export const MIN_SAVINGS_PERCENT = 1;
export const MAX_SAVINGS_PERCENT = 60;
export const SAVINGS_STEP = 1;
export const TOTAL_MONTH_DAYS = 31;

export const PRESET_SAVINGS_CHIPS = [
  { val: 5, label: '5%' },
  { val: 10, label: '10%' },
  { val: 15, label: '15%' },
  { val: 20, label: '20%' },
] as const;

/**
 * Подсчет транзакций в заданном диапазоне дат (включительно).
 * Чистая функция без побочных эффектов.
 */
export function countTransactionsInRange(
  transactions: readonly Transaction[],
  startDate: string,
  endDate: string
): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(startDate+'T00:00:00').getTime();
  const end = new Date(endDate+'T23:59:59.999').getTime();
  if (isNaN(start) || isNaN(end) || start > end) return 0;

  return transactions.filter(tx => {
    const txTime = new Date(tx.date).getTime();
    return !isNaN(txTime) && txTime >= start && txTime <= end;
  }).length;
}

/**
 * Форматирование списка дней месяца для понятного отображения в UI.
 */
export function formatSalaryDaysText(days: readonly number[]): string {
  if (days.length === 0) return 'не выбрано';
  if (days.length === 1) return `${days[0]} число`;
  return `${days.join(' и ')} число`;
}

export interface BudgetSettingsSectionProps {
  settings: AppSettings;
  onUpdateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  savingsRate: number;
  setSavingsRate: (rate: number) => void;
  mode?: 'finance' | 'history' | 'all' | 'accounts' | 'rules';
  onSavePatch:(patch:Partial<AppSettings>)=>Promise<boolean>;
  disabled?:boolean;
  onlySalary?:boolean;
  omitRate?:boolean;
  transactions?: Transaction[];
  onOpenDuplicates?: () => void;
  hideUnscopedHistoryActions?: boolean;
  onDeleteTransactionsByPeriod?: (start: string, end: string) => void | Promise<void>;
}

/**
 * Компонент секции «Параметры бюджета»
 * Реализует утвержденный интерфейс прототипа:
 * 1. Базовый контур и копилка (стартовый баланс, дата начала, процент копилки, умный резерв)
 * 2. Интерактивный календарь выплат (1-31 день, пересчет суточного лимита)
 * 3. Аудит и очистка истории (поиск дублей, архивация в файл, удаление за период)
 */
export const BudgetSettingsSection: React.FC<BudgetSettingsSectionProps> = ({
  settings,
  onUpdateSetting,
  savingsRate,
  setSavingsRate,
  mode = 'all', onSavePatch, disabled=false, onlySalary=false, omitRate=false,
  transactions = [],
  onOpenDuplicates,
  hideUnscopedHistoryActions=false,
  onDeleteTransactionsByPeriod,
}) => {
  const initialBalance = settings.initialBalance ?? DEFAULT_INITIAL_BALANCE;
  const initialDate = settings.initialBalanceDate || DEFAULT_INITIAL_BALANCE_DATE;
  const smartReserve = settings.enableSmartReserve ?? true;
  const salaryDates = settings.salaryDates && settings.salaryDates.length > 0 
    ? settings.salaryDates 
    : [...DEFAULT_SALARY_DATES];

  const localDate=(date:Date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const [archiveStart, setArchiveStart] = useState(()=>{const today=new Date();return localDate(new Date(today.getFullYear(),today.getMonth(),1));});
  const [archiveEnd, setArchiveEnd] = useState(()=>localDate(new Date()));
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting,setIsDeleting]=useState(false);
  const deletePending=React.useRef(false);
  const duplicatesDescriptionId=React.useId();
  const validRange=Boolean(archiveStart&&archiveEnd&&archiveStart<=archiveEnd);

  const [salaryEditing,setSalaryEditing]=useState(false);
  const [salaryDraft,setSalaryDraft]=useState<number[]>([]);
  const [salaryBusy,setSalaryBusy]=useState(false);
  const [salaryError,setSalaryError]=useState('');
  const [salaryBase,setSalaryBase]=useState('');
  const salaryFocus=useSettingsEditorFocus<HTMLButtonElement>(salaryEditing);
  const confirmFocus=useSettingsEditorFocus<HTMLButtonElement>(isConfirmingDelete);
  const salaryStale=salaryEditing&&salaryBase!==JSON.stringify(salaryDates);
  const beginSalary=()=>{setSalaryDraft([...salaryDates]);setSalaryBase(JSON.stringify(salaryDates));setSalaryError('');setSalaryEditing(true);};
  const toggleSalaryDay = (day:number)=>setSalaryDraft(prev=>prev.includes(day)?prev.filter(n=>n!==day):[...prev,day].sort((a,b)=>a-b));
  const [dataAction,setDataAction]=useState<'export'|'delete'|null>(null);
  const saveSalary=async()=>{
    if(salaryBusy||disabled||salaryStale||!salaryDraft.length)return;
    setSalaryBusy(true);setSalaryError('');
    try{if(await onSavePatch({salaryDates:salaryDraft})){setSalaryEditing(false);}else setSalaryError('Не удалось сохранить дни выплаты.');}
    finally{setSalaryBusy(false);}
  };
  const matchedCount = useMemo(() => {
    return countTransactionsInRange(transactions, archiveStart, archiveEnd);
  }, [transactions, archiveStart, archiveEnd]);

  const handleArchiveExport = useCallback(() => {
    if (!archiveStart || !archiveEnd || archiveStart > archiveEnd) {
      toast.error('Укажите корректный период для архивации');
      return;
    }
    const filtered = transactions.filter(t => countTransactionsInRange([t],archiveStart,archiveEnd)===1);
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `terra-archive-${archiveStart}-${archiveEnd}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Архивировано операций: ${filtered.length}`);
  }, [archiveStart, archiveEnd, transactions]);

  const handleDeletePeriod = useCallback(async () => {
    if (!archiveStart || !archiveEnd || archiveStart > archiveEnd) {
      toast.error('Укажите корректный диапазон дат');
      return;
    }
    if (!onDeleteTransactionsByPeriod||deletePending.current) return;
    deletePending.current=true;setIsDeleting(true);
    try {
      await onDeleteTransactionsByPeriod(archiveStart, archiveEnd);
      setIsConfirmingDelete(false);setDataAction(null);
    } catch(error) { toast.error(error instanceof Error?error.message:'Удаление не выполнено'); }
    finally {deletePending.current=false;setIsDeleting(false);}
  }, [archiveStart, archiveEnd, onDeleteTransactionsByPeriod]);

  const rangeFields=<div className="terra-settings-field-grid grid gap-2">
    <label className="terra-v62-field">С<input type="date" aria-label="Начало периода" disabled={isDeleting} value={archiveStart} onChange={e => {setArchiveStart(e.target.value);setIsConfirmingDelete(false);}}/></label>
    <label className="terra-v62-field">По<input type="date" aria-label="Конец периода" disabled={isDeleting} value={archiveEnd} onChange={e => {setArchiveEnd(e.target.value);setIsConfirmingDelete(false);}}/></label>
   </div>;
  return <div className="terra-settings-stack w-full min-w-0 pb-2 font-body text-[var(--terra-ink)]">
   {mode !== 'history' && mode !== 'rules' && <SettingsValue protectDraft label="Начальный баланс" description="Общий основной счёт" value={initialBalance} date={initialDate} dateLabel="Дата начала учета" onSaveDate privacy={Boolean(settings.privacyMode)} disabled={disabled} onSave={(n,d)=>onSavePatch({initialBalance:n,initialBalanceDate:d})}/>}
   {mode !== 'history' && mode !== 'accounts' && <>
    {!onlySalary&&<section className="terra-settings-group"><h3>Резерв и отчисления</h3>
      {!omitRate&&<SettingsValue label="Процент отчислений в копилку" description="Учитывается при расчёте резерва с доходов." value={savingsRate} suffix="%" min={MIN_SAVINGS_PERCENT} max={MAX_SAVINGS_PERCENT} disabled={disabled} onSave={n=>onSavePatch({savingsRate:n})}/>}
      <div className="terra-v62-row"><div className="min-w-0 flex-1"><h4>Авторезерв обязательных платежей</h4><p>Учитывает регулярные счета при расчёте свободного остатка.</p></div>
        <button type="button" onClick={()=>onUpdateSetting('enableSmartReserve',!smartReserve)} disabled={disabled} className="terra-settings-switch min-w-[44px] min-h-[44px] flex items-center justify-center" role="switch" aria-checked={smartReserve} aria-label="Включить авторезерв"><span aria-hidden="true" className={`terra-settings-switch-track ${smartReserve?'is-on':''}`}><span/></span></button>
      </div>
    </section>}
    <section className="terra-settings-group"><h3>Календарь выплат</h3>
     <div className="terra-v62-row"><div className="min-w-0 flex-1"><h4>Дни зарплаты</h4><p>Для расчёта дневного лимита.</p></div><strong className="text-sm tabular-nums">{formatSalaryDaysText(salaryDates)}</strong>
      {!salaryEditing&&<button type="button" className="terra-v62-text-action" disabled={disabled} aria-label="Изменить дни зарплаты" ref={salaryFocus.trigger} onClick={beginSalary}>Изменить</button>}
     </div>
     {salaryEditing&&<div className="terra-v62-inline-editor" aria-busy={salaryBusy} onKeyDown={event=>{
       if(event.key!=='Escape'||event.nativeEvent.isComposing)return;
       event.preventDefault();event.stopPropagation();
       if(!salaryBusy)setSalaryEditing(false);
      }}>
      <div className="terra-settings-salary-grid grid gap-1" role="group" aria-label="Дни выплаты зарплаты">{Array.from({length:TOTAL_MONTH_DAYS},(_,i)=>i+1).map(day=><button key={day} ref={day===1?salaryFocus.field:undefined} type="button" aria-label={'День выплаты: '+day} aria-pressed={salaryDraft.includes(day)} disabled={salaryBusy||disabled} className="terra-v62-day" onClick={()=>toggleSalaryDay(day)}>{day}</button>)}</div>
      {salaryStale&&!salaryBusy&&<p role="alert">Дни изменились в другой сессии. Откройте редактор снова.</p>}
      {salaryError&&<p role="alert">{salaryError}</p>}
      {!salaryDraft.length&&<p role="status">Выберите хотя бы один день.</p>}
      <div className="terra-v62-actions"><button type="button" className="terra-v62-secondary" onClick={()=>setSalaryEditing(false)} disabled={salaryBusy}>Отмена</button><button type="button" className="terra-v62-primary" disabled={salaryBusy||disabled||salaryStale||!salaryDraft.length} onClick={()=>void saveSalary()}>Сохранить дни</button></div>
     </div>}
    </section>
   </>}
   {(mode === 'history' || mode === 'all') && <>
    <p className="terra-v62-lead">Проверка истории и управление сохранёнными операциями.</p>
    {!hideUnscopedHistoryActions&&<section className="terra-settings-group"><h3>Проверка истории</h3><button type="button" className="terra-v62-row terra-v62-action-row" onClick={onOpenDuplicates} disabled={!onOpenDuplicates} aria-label="Найти дубли" aria-describedby={duplicatesDescriptionId}><span className="min-w-0 flex-1 text-left"><strong>Найти дубли</strong><span id={duplicatesDescriptionId} className="terra-v62-description">Просмотр возможных повторов без автоматического удаления</span></span><SearchCheck size={18}/></button></section>}
    <section className="terra-settings-group"><h3>Экспорт</h3><button type="button" className="terra-v62-row terra-v62-action-row" aria-expanded={dataAction==='export'} onClick={()=>{if(!isDeleting){setDataAction(dataAction==='export'?null:'export');setIsConfirmingDelete(false);}}}><span className="min-w-0 flex-1 text-left"><strong>Экспорт операций</strong><span className="terra-v62-description">JSON-файл за выбранный период</span></span><FolderZip size={18}/></button></section>
    {!hideUnscopedHistoryActions&&<section className="terra-settings-group"><h3>Удаление данных</h3><button type="button" className="terra-v62-row terra-v62-action-row terra-v62-danger" aria-expanded={dataAction==='delete'} disabled={isDeleting||!onDeleteTransactionsByPeriod} onClick={()=>{setDataAction(dataAction==='delete'?null:'delete');setIsConfirmingDelete(false);}}><span className="min-w-0 flex-1 text-left"><strong>Удалить операции за период</strong><span className="terra-v62-description">Выбор дат и отдельное подтверждение</span></span><DeleteSweep size={18}/></button></section>}
    {dataAction&&(dataAction==='export'||!hideUnscopedHistoryActions)&&<SettingsEditorDialog title={dataAction==='export'?'Период экспорта':'Период удаления'} busy={isDeleting} onClose={()=>{setDataAction(null);setIsConfirmingDelete(false);}}><section className="terra-settings-group terra-v62-inline-editor">
      {rangeFields}
      <p role="status" className="text-sm">{validRange?`Операций за период: ${matchedCount}`:'Проверьте диапазон дат.'}</p>
      {dataAction==='export'?<button type="button" className="terra-v62-primary" onClick={handleArchiveExport} disabled={!validRange||isDeleting}>Экспортировать JSON</button>:isConfirmingDelete?<div className="space-y-2"><p role="alert" className="text-sm text-[var(--terra-danger-text)]">Будут удалены операции за выбранный период: {matchedCount}. Экспортируйте их перед удалением.</p><div className="terra-v62-actions"><button type="button" className="terra-v62-secondary" ref={confirmFocus.field} disabled={isDeleting} onClick={()=>setIsConfirmingDelete(false)}>Отмена</button><button type="button" className="terra-v62-danger-button" disabled={isDeleting||!validRange||matchedCount===0} onClick={()=>void handleDeletePeriod()}>{isDeleting?'Удаление…':`Удалить (${matchedCount})?`}</button></div></div>:<button type="button" className="terra-v62-danger-button" ref={confirmFocus.trigger} onClick={()=>setIsConfirmingDelete(true)} disabled={!validRange||matchedCount===0||!onDeleteTransactionsByPeriod}>Очистить историю за период</button>}
    </section></SettingsEditorDialog>}
    <p className="text-sm text-[var(--terra-muted)]">{hideUnscopedHistoryActions?'Экспортируются только отображаемые операции.':'Перед удалением сохраните копию операций.'} Банковский импорт и его правила не изменяются.</p>
   </>}
  </div>;
};

export default BudgetSettingsSection;
