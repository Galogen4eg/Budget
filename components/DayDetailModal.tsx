import {TerraDialogHeader,TerraDialogBody,TerraDialogFooter} from './TerraDialogParts';
import {TerraTransactionRow} from './TerraTransactionRow';
import {TerraEmptyState} from './TerraEmptyState';
import {TerraCloseButton} from './TerraIconButton';
import React from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import { createPortal } from 'react-dom';
import { useModalSurface } from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import { X, Calendar, ArrowUpRight, ArrowDownRight, Tag, Clock } from 'lucide-react';
import { Transaction, Category, FamilyMember } from '../types';
import BrandIcon from './BrandIcon';
import { getMerchantBrandKey } from '../utils/categorizer';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import { monthlyMoneyTotals, formatBudgetMoney, formatSignedBudgetMoney, parseBudgetTransactionDate, budgetTransactionDay, isFutureBudgetTransaction, isSavingsAccountTransfer, sumMoney } from '../utils/budgetFinancialMath';
import {ICON_ACTION,TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

interface DayDetailModalProps {
  owner?:'self'|'parent';
  isOpen: boolean;
  onClose: () => void;
  date: Date;
  asOfDay:string;
  transactions: Transaction[];
  categories: Category[];
  members: FamilyMember[];
  onEditTransaction: (tx: Transaction) => void;
  onAddTransactionForDay: () => void;
  dailySafeLimit?: number;
  privacyMode: boolean;
}

/**
 * DayDetailModal: Detailed view of a single day's financial report matching the user mockup.
 * Displays income, expenses, daily balance, list of operations with member badges and quick receipt entry.
 */
const DayDetailContents: React.FC<DayDetailModalProps & ModalVisitPhase> = ({
  present,onMotionExit,
  onClose,
  date,
  asOfDay,
  transactions,
  categories,
  members,
  onEditTransaction,
  onAddTransactionForDay,
  dailySafeLimit,
  privacyMode
}) => {
  useBodyScrollLock(present);
  useModalBackHandler(present,onClose);
  const surface=useModalSurface(onClose,{enabled:present,initialSelector:'[aria-label="Закрыть детали дня"]'});
  const pose=useSolisModalMotion(present,onMotionExit,surface.ref);

  const dayTransactions = transactions.filter(t => {
    const d = parseBudgetTransactionDate(t.date);
    return d.getDate() === date.getDate() && 
           d.getMonth() === date.getMonth() && 
           d.getFullYear() === date.getFullYear();
  });

  const { income, expense, net } = monthlyMoneyTotals(dayTransactions);

  const future=isFutureBudgetTransaction(date.toISOString(),asOfDay);
  const futureDeposits=future?sumMoney(dayTransactions.filter(tx=>tx.type==='expense'&&isSavingsAccountTransfer(tx)).map(tx=>tx.amount)):0;
  const futureWithdrawals=future?sumMoney(dayTransactions.filter(tx=>tx.type==='income'&&isSavingsAccountTransfer(tx)).map(tx=>tx.amount)):0;
  const dayName = date.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const isToday = budgetTransactionDay(date.toISOString())===asOfDay;

  return createPortal(
    <div data-solis-portal="true" data-solis-overlay-present={present} aria-hidden={!present||undefined} {...(!present?{inert:''}:{})} className={"fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"+(!present?" pointer-events-none":"")}>
      <motion.div initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={present?onClose:undefined} aria-hidden="true" className="absolute inset-0 bg-black/40"/>
      <motion.div
          {...surface} role={present?"dialog":undefined} aria-modal={present?"true":undefined} aria-labelledby={present?"terra-day-detail-heading":undefined} data-testid={present?"terra-day-detail":undefined}
          initial={pose.reduced?false:pose.closedPose} animate={pose.panel} data-solis-modal-surface="day"
          style={!present?{height:pose.closedHeight}:undefined}
          className="relative terra-overview-dialog terra-editor-shell bg-[var(--terra-surface)] text-[var(--terra-ink)] w-full max-w-xl rounded-none sm:rounded-2xl border border-[var(--terra-border)] shadow-lg flex flex-col min-h-0 h-full sm:h-auto max-h-full sm:max-h-[90dvh] overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
          onClick={(e) => e.stopPropagation()}
        >

          {present&&<><TerraDialogHeader>
            <div className="min-w-0">
              <h3 id="terra-day-detail-heading" className="text-lg font-semibold font-headline text-[var(--terra-ink)] [overflow-wrap:anywhere]">{dayName.charAt(0).toUpperCase()+dayName.slice(1)}</h3>
              {isToday&&<p className="text-xs text-[var(--terra-muted)]">Сегодня</p>}
              {future&&<p data-testid="day-detail-future" className="text-xs text-[var(--terra-muted)]">{dayTransactions.length?'Будущие записи не входят в факт.':'Будущий день · записей нет.'}</p>}
            </div>
            <TerraCloseButton label="Закрыть детали дня" onClick={onClose}/>
          </TerraDialogHeader>
          <TerraDialogBody className="space-y-2 touch-pan-y" data-testid="terra-day-detail-scroll">
            {(!future||dayTransactions.length>0)&&<dl className="terra-day-metrics grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 px-3 py-2 rounded-xl bg-[var(--terra-soft)] tabular-nums">
              <div className="col-span-2 sm:col-span-1 min-w-0"><dt className="text-xs text-[var(--terra-muted)]">{future?'Внесённый итог дня':'Результат дня'}</dt><dd data-testid="day-detail-net" className={`mt-1 text-base font-semibold leading-snug [overflow-wrap:anywhere] ${!privacyMode&&net<0?'text-[var(--terra-danger-text)]':'text-[var(--terra-ink)]'}`}>{formatSignedBudgetMoney(net,privacyMode,true)}</dd></div>
              <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">{future?'Внесённые доходы':'Доходы'}</dt><dd data-testid="day-detail-income" className="mt-1 text-base font-semibold leading-snug [overflow-wrap:anywhere] text-[var(--terra-primary-text)]">{formatSignedBudgetMoney(income,privacyMode,true)}</dd></div>
              <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">{future?'Внесённые расходы':'Расходы'}</dt><dd data-testid="day-detail-expense" className="mt-1 text-base font-semibold leading-snug [overflow-wrap:anywhere]">{formatSignedBudgetMoney(-expense,privacyMode)}</dd></div>
              {future&&(futureDeposits!==0||futureWithdrawals!==0)&&<div className="col-span-full grid grid-cols-2 gap-2 text-xs" data-testid="day-detail-future-transfers"><div className="min-w-0"><dt className="text-[var(--terra-muted)]">В накопления</dt><dd className="font-medium [overflow-wrap:anywhere]">{privacyMode?'•••':formatBudgetMoney(futureDeposits)+' ₽'}</dd></div><div className="min-w-0"><dt className="text-[var(--terra-muted)]">Из накоплений</dt><dd className="font-medium [overflow-wrap:anywhere]">{privacyMode?'•••':formatBudgetMoney(futureWithdrawals)+' ₽'}</dd></div></div>}
              {dailySafeLimit!==undefined&&!future&&<div className="col-span-full flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs" data-testid="day-detail-guide"><dt className="text-[var(--terra-muted)]">Утренний ориентир</dt><dd className="font-medium tabular-nums">{privacyMode?'•••':formatBudgetMoney(dailySafeLimit)+' ₽/день'}</dd>{!privacyMode&&<dd className="w-full text-[var(--terra-muted)]" title="Ориентир не хранится как отдельный утренний снимок.">Расчёт на начало дня по текущим настройкам.</dd>}</div>}
            </dl>}
        {/* Transactions list */}
        <section aria-labelledby="terra-day-operations-heading" className="min-w-0 space-y-1">
            <div className="flex items-baseline justify-between gap-2 px-3">
              <h4 id="terra-day-operations-heading" className="text-sm font-semibold text-[var(--terra-ink)]">
                Операции за {date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
              </h4>
              <span className="text-xs tabular-nums text-[var(--terra-muted)] font-medium">
                {dayTransactions.length}
              </span>
            </div>

            {dayTransactions.length === 0 ? (
              <TerraEmptyState className="px-3" compact message={future?"Будущих записей на этот день нет":"Трат и доходов в этот день не зафиксировано"}/>
            ) : (
              <div data-testid="terra-day-operations" className="terra-day-operations space-y-0.5">
                {dayTransactions.map(tx => {
                  const category = categories.find(c => c.id === tx.category);
                  const member = members.find(m => m.id === tx.memberId);
                  // Keep the original as title when it is the only description.
                  // Otherwise the unabridged bank original is available in the existing editor.
                  const displayTitle = tx.payee || tx.note || tx.rawNote || category?.label || 'Операция';
                  return <TerraTransactionRow key={tx.id} tx={tx} category={category} title={displayTitle}
                    detail={[tx.type==='income'?'Доход':'Расход',members.length>1?member?.name:undefined,category?.label].filter(Boolean).join(' · ')}
                    future={isFutureBudgetTransaction(tx.date,asOfDay)} privacy={Boolean(privacyMode)} hideAccountScope={members.length<=1} onEdit={onEditTransaction}/>;
                })}
              </div>
            )}
        </section>

          </TerraDialogBody>
        {/* Footer with Actions */}
        <TerraDialogFooter>
          <button 
            onClick={onAddTransactionForDay}
            type="button" className={TOOLBAR_ACTION+" "+TOOLBAR_ACTION_PRIMARY+" terra-press"}
          >
            + Добавить операцию
          </button>
          
          <button 
            onClick={onClose}
            type="button" className={TOOLBAR_ACTION+" "+TOOLBAR_ACTION_IDLE}
          >
            Закрыть
          </button>
        </TerraDialogFooter></>}
      </motion.div>
    </div>, document.body
  );
};

const DayDetailModal:React.FC<DayDetailModalProps>=(props)=>{
 const visit=<SolisModalVisit>{phase=><DayDetailContents {...props} {...phase}/>}</SolisModalVisit>;
 return props.owner==='parent'?visit:<AnimatePresence>{props.isOpen&&visit}</AnimatePresence>;
};
export default DayDetailModal;
