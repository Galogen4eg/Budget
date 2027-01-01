import React, { useState, useMemo, useCallback } from 'react';
import {AnimatePresence} from 'framer-motion';
import { 
  Calendar, Remove, Add, 
  Build, ContentCopy, SearchCheck, FolderZip, DeleteSweep
} from './BudgetIcons';
import { AppSettings, Transaction } from '../types';
import { toast } from 'sonner';
import {SettingsValue,SettingsEditorDialog} from './SettingsEditors';
import type {BulkDeleteReview} from '../utils/bulkTransactionDelete';
import type {MaintenanceTransaction} from '../utils/transactionMaintenanceSource';
import {selectTransactionPeriod} from '../utils/transactionPeriodSelection';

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
  return selectTransactionPeriod(transactions,startDate,endDate).selected.length;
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
  transactions?: MaintenanceTransaction[];
  historyReady?:boolean;
  onOpenDuplicates?: () => void;
  hideUnscopedHistoryActions?: boolean;
  onPreparePeriodDeletion?: (start: string,end: string)=>BulkDeleteReview;
  periodDeleteUnavailable?:string;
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
  transactions = [],historyReady=true,
  onOpenDuplicates,
  hideUnscopedHistoryActions=false,
  onPreparePeriodDeletion,periodDeleteUnavailable,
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
  const [deleteReview,setDeleteReview]=useState<BulkDeleteReview|null>(null);
  const isConfirmingDelete=Boolean(deleteReview);
  const setIsConfirmingDelete=(value:false)=>setDeleteReview(null);
  const [isDeleting,setIsDeleting]=useState(false);
  const deletePending=React.useRef(false);
  const historyMounted=React.useRef(false);React.useLayoutEffect(()=>{historyMounted.current=true;return()=>{historyMounted.current=false;};},[]);
  React.useEffect(()=>{if(deleteReview&&!deleteReview.isCurrent()){setDeleteReview(null);deletePending.current=false;setIsDeleting(false);}},[deleteReview,onPreparePeriodDeletion]);
  const duplicatesDescriptionId=React.useId();
  const periodSelection=useMemo(()=>selectTransactionPeriod(transactions,archiveStart,archiveEnd),[transactions,archiveStart,archiveEnd]);
  const validRange=historyReady&&periodSelection.valid;

  const [salaryEditing,setSalaryEditing]=useState(false);
  const [salaryDraft,setSalaryDraft]=useState<number[]>([]);
  const [salaryBusy,setSalaryBusy]=useState(false);
  const [salaryError,setSalaryError]=useState('');
  const [salaryBase,setSalaryBase]=useState('');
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
  const matchedCount=periodSelection.selected.length;

  const handleArchiveExport = useCallback(() => {
    if (!validRange) {
      toast.error('Укажите корректный период для архивации');
      return;
    }
    const filtered = periodSelection.selected;
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `terra-archive-${archiveStart}-${archiveEnd}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Архивировано операций: ${filtered.length}`);
  }, [archiveStart, archiveEnd, periodSelection, validRange]);

  const beginDeletePeriod=()=>{
    if(!validRange||!matchedCount||!onPreparePeriodDeletion)return;
    try{setDeleteReview(onPreparePeriodDeletion(archiveStart,archiveEnd));}
    catch(error){toast.error(error instanceof Error?error.message:'Не удалось подготовить удаление.');}
  };
  const handleDeletePeriod = async () => {
    if(!deleteReview||!deleteReview.canCommit||deletePending.current)return;
    deletePending.current=true;setIsDeleting(true);
    try {
      const result=await deleteReview.commit();
      if(result==='committed'&&historyMounted.current&&deleteReview.isScopeCurrent()){setDeleteReview(null);setDataAction(null);}
    } catch(error) { if(!historyMounted.current||!deleteReview.isScopeCurrent())return;setDeleteReview(null);toast.error(error instanceof Error?error.message:'Удаление не выполнено'); }
    finally {if(historyMounted.current&&deleteReview.isScopeCurrent()){deletePending.current=false;setIsDeleting(false);}}
  };

  const rangeFields=<div className="terra-settings-field-grid grid gap-2">
    <label className="terra-v62-field">С<input type="date" aria-label="Начало периода" disabled={isDeleting} value={archiveStart} onChange={e => {setArchiveStart(e.target.value);setIsConfirmingDelete(false);}}/></label>
    <label className="terra-v62-field">По<input type="date" aria-label="Конец периода" disabled={isDeleting} value={archiveEnd} onChange={e => {setArchiveEnd(e.target.value);setIsConfirmingDelete(false);}}/></label>
   </div>;
  return <div className="terra-settings-stack w-full min-w-0 pb-2 font-body text-[var(--terra-ink)]">
   {mode !== 'history' && mode !== 'rules' && <SettingsValue label="Начальный баланс" description="Общий основной счёт" value={initialBalance} date={initialDate} dateLabel="Дата начала учета" onSaveDate privacy={Boolean(settings.privacyMode)} disabled={disabled} onSave={(n,d)=>onSavePatch({initialBalance:n,initialBalanceDate:d})}/>}
   {mode !== 'history' && mode !== 'accounts' && <>
    {!onlySalary&&<section className="terra-settings-group"><h3>Резерв и отчисления</h3>
      {!omitRate&&<SettingsValue label="Процент отчислений в копилку" description="Учитывается при расчёте резерва с доходов." value={savingsRate} suffix="%" min={MIN_SAVINGS_PERCENT} max={MAX_SAVINGS_PERCENT} disabled={disabled} onSave={n=>onSavePatch({savingsRate:n})}/>}
      <div className="terra-v62-row"><div className="min-w-0 flex-1"><h4>Авторезерв обязательных платежей</h4><p>Учитывает регулярные счета при расчёте свободного остатка.</p></div>
        <button type="button" onClick={()=>onUpdateSetting('enableSmartReserve',!smartReserve)} disabled={disabled} className="terra-settings-switch min-w-[44px] min-h-[44px] flex items-center justify-center" role="switch" aria-checked={smartReserve} aria-label="Включить авторезерв"><span aria-hidden="true" className={`terra-settings-switch-track ${smartReserve?'is-on':''}`}><span/></span></button>
      </div>
    </section>}
    <section className="terra-settings-group"><h3>Календарь выплат</h3>
     <div className="terra-v62-row"><div className="min-w-0 flex-1"><h4>Дни зарплаты</h4><p>Для расчёта дневного лимита.</p></div><strong className="text-sm tabular-nums">{formatSalaryDaysText(salaryDates)}</strong>
      {!salaryEditing&&<button type="button" className="terra-v62-text-action" disabled={disabled} aria-label="Изменить дни зарплаты" onClick={beginSalary}>Изменить</button>}
     </div>
     {salaryEditing&&<div className="terra-v62-inline-editor" aria-busy={salaryBusy}>
      <div className="terra-settings-salary-grid grid gap-1" role="group" aria-label="Дни выплаты зарплаты">{Array.from({length:TOTAL_MONTH_DAYS},(_,i)=>i+1).map(day=><button key={day} type="button" aria-label={'День выплаты: '+day} aria-pressed={salaryDraft.includes(day)} disabled={salaryBusy||disabled} className="terra-v62-day" onClick={()=>toggleSalaryDay(day)}>{day}</button>)}</div>
      {salaryStale&&!salaryBusy&&<p role="alert">Дни изменились в другой сессии. Откройте редактор снова.</p>}
      {salaryError&&<p role="alert">{salaryError}</p>}
      {!salaryDraft.length&&<p role="status">Выберите хотя бы один день.</p>}
      <div className="terra-v62-actions"><button type="button" className="terra-v62-secondary" onClick={()=>setSalaryEditing(false)} disabled={salaryBusy}>Отмена</button><button type="button" className="terra-v62-primary" disabled={salaryBusy||disabled||salaryStale||!salaryDraft.length} onClick={()=>void saveSalary()}>Сохранить дни</button></div>
     </div>}
    </section>
   </>}
   {(mode === 'history' || mode === 'all') && <>
    <p className="terra-v62-lead">Проверка истории и управление сохранёнными операциями.</p>{!historyReady&&<p role="status">Дождитесь подтверждения истории операций.</p>}
    {!hideUnscopedHistoryActions&&<section className="terra-settings-group"><h3>Проверка истории</h3><button type="button" className="terra-v62-row terra-v62-action-row" onClick={onOpenDuplicates} disabled={!onOpenDuplicates} aria-label="Найти дубли" aria-describedby={duplicatesDescriptionId}><span className="min-w-0 flex-1 text-left"><strong>Найти дубли</strong><span id={duplicatesDescriptionId} className="terra-v62-description">Просмотр возможных повторов без автоматического удаления</span></span><SearchCheck size={18}/></button></section>}
    <section className="terra-settings-group"><h3>Экспорт</h3><button type="button" className="terra-v62-row terra-v62-action-row" aria-expanded={dataAction==='export'} disabled={!historyReady||isDeleting} onClick={()=>{if(!isDeleting){setDataAction(dataAction==='export'?null:'export');setIsConfirmingDelete(false);}}}><span className="min-w-0 flex-1 text-left"><strong>Экспорт операций</strong><span className="terra-v62-description">JSON-файл за выбранный период</span></span><FolderZip size={18}/></button></section>
    {!hideUnscopedHistoryActions&&<section className="terra-settings-group"><h3>Удаление данных</h3><button type="button" className="terra-v62-row terra-v62-action-row terra-v62-danger" aria-expanded={dataAction==='delete'} disabled={isDeleting||!historyReady||!onPreparePeriodDeletion} onClick={()=>{setDataAction(dataAction==='delete'?null:'delete');setIsConfirmingDelete(false);}}><span className="min-w-0 flex-1 text-left"><strong>Удалить операции за период</strong><span className="terra-v62-description">{periodDeleteUnavailable||"Выбор дат и отдельное подтверждение"}</span></span><DeleteSweep size={18}/></button></section>}
    <AnimatePresence>{dataAction&&(dataAction==='export'||!hideUnscopedHistoryActions)&&<SettingsEditorDialog key={dataAction} title={dataAction==='export'?'Период экспорта':'Период удаления'} busy={isDeleting} onClose={()=>{setDataAction(null);setIsConfirmingDelete(false);}}><section className="terra-settings-group terra-v62-inline-editor">
      <h3>{dataAction==='export'?'Период экспорта':'Период удаления'}</h3>{rangeFields}
      <p role="status" className="text-sm">{!historyReady?'Дождитесь подтверждения истории операций.':validRange?`Операций за период: ${matchedCount}`:'Проверьте диапазон дат.'}</p>
      {deleteReview&&deleteReview.count!==matchedCount&&<p role="status">История обновилась. В подтверждение входят только ранее выбранные {deleteReview.count} операций.</p>}
      {validRange&&periodSelection.excludedDateCount>0&&<p className="text-sm text-[var(--terra-muted)]">Без однозначной даты: {periodSelection.excludedDateCount} из доступной истории. Эти операции не войдут в выбранный период.</p>}
      {dataAction==='delete'&&matchedCount>450&&<p role="alert">Выберите меньший период (до 450 операций).</p>}
      {dataAction==='export'?<button type="button" className="terra-v62-primary" onClick={handleArchiveExport} disabled={!validRange||isDeleting}>Экспортировать JSON</button>:isConfirmingDelete?<div className="space-y-2"><p role="alert" className="text-sm text-[var(--terra-danger-text)]">Будут удалены операции за выбранный период: {deleteReview?.count}. Экспортируйте их перед удалением.</p>{!deleteReview?.canCommit&&<p>В демонстрационном режиме удаление недоступно.</p>}<div className="terra-v62-actions"><button type="button" className="terra-v62-secondary" disabled={isDeleting} onClick={()=>setIsConfirmingDelete(false)}>Отмена</button><button type="button" className="terra-v62-danger-button" disabled={isDeleting||!deleteReview?.canCommit||!historyReady} onClick={()=>void handleDeletePeriod()}>{isDeleting?'Удаление…':`Удалить (${deleteReview?.count})?`}</button></div></div>:<button type="button" className="terra-v62-danger-button" onClick={beginDeletePeriod} disabled={!validRange||matchedCount===0||matchedCount>450||!onPreparePeriodDeletion}>Очистить историю за период</button>}
    </section></SettingsEditorDialog>}</AnimatePresence>
    <p className="text-sm text-[var(--terra-muted)]">{hideUnscopedHistoryActions?'Экспортируются только отображаемые операции.':'Перед удалением сохраните копию операций.'} Банковский импорт и его правила не изменяются.</p>
   </>}
  </div>;
};

export default BudgetSettingsSection;
