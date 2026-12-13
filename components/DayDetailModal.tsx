import {TerraDialogHeader,TerraDialogBody,TerraDialogFooter} from './TerraDialogParts';
import {TerraTransactionRow} from './TerraTransactionRow';
import {TerraEmptyState} from './TerraEmptyState';
import {TerraCloseButton} from './TerraIconButton';
import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { useModalSurface } from '../hooks/useDialogFocus';
import useModalBackHandler from '../hooks/useModalBackHandler';
import { terraTransition } from '../utils/uiMotion';
import { X, Calendar, ArrowUpRight, ArrowDownRight, Tag, Clock } from 'lucide-react';
import { Transaction, Category, FamilyMember } from '../types';
import BrandIcon from './BrandIcon';
import { getMerchantBrandKey } from '../utils/categorizer';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import { monthlyMoneyTotals, formatBudgetMoney, formatSignedBudgetMoney, parseBudgetTransactionDate } from '../utils/budgetFinancialMath';
import {ICON_ACTION,TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';

interface DayDetailModalProps {
  moneyTheme?:'light'|'dark';
  isOpen: boolean;
  onClose: () => void;
  date: Date;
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
const DayDetailModal: React.FC<DayDetailModalProps> = ({
  isOpen,
  onClose,
  date,
  transactions,
  categories,
  members,
  onEditTransaction,
  onAddTransactionForDay,
  dailySafeLimit,
  privacyMode,moneyTheme
}) => {
  useBodyScrollLock(isOpen);
  useModalBackHandler(isOpen,onClose);
  const surface=useModalSurface(onClose,{enabled:isOpen,initialSelector:'[aria-label="Закрыть детали дня"]'});
  const reduced=Boolean(useReducedMotion());

  if (!isOpen) return null;

  const dayTransactions = transactions.filter(t => {
    const d = parseBudgetTransactionDate(t.date);
    return d.getDate() === date.getDate() && 
           d.getMonth() === date.getMonth() && 
           d.getFullYear() === date.getFullYear();
  });

  const { income, expense, net } = monthlyMoneyTotals(dayTransactions);

  const dayNumber = date.getDate();
  const dayName = date.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const isToday = new Date().toDateString() === date.toDateString();

  return createPortal(
    <AnimatePresence>
      <motion.div 
        initial={reduced?false:{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }} transition={terraTransition(reduced,.18)}
        className="fixed inset-0 z-[70] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
      >
        <motion.div 
          {...surface} data-money-budget-dialog={moneyTheme?true:undefined} data-money-theme={moneyTheme} role="dialog" aria-modal="true" aria-labelledby="terra-day-detail-heading" data-testid="terra-day-detail"
          initial={reduced?false:{ y: 6, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 6, opacity: 0 }}
          transition={terraTransition(reduced,.2)}
          className="terra-overview-dialog terra-editor-shell bg-[var(--terra-surface)] text-[var(--terra-ink)] w-full max-w-xl rounded-none sm:rounded-2xl border border-[var(--terra-border)] shadow-lg flex flex-col min-h-0 h-full sm:h-auto max-h-full sm:max-h-[90dvh] overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
          onClick={(e) => e.stopPropagation()}
        >

          <TerraDialogHeader>
            <div className="min-w-0">
              <h3 id="terra-day-detail-heading" className="text-lg font-semibold font-headline text-[var(--terra-ink)] [overflow-wrap:anywhere]">{dayName.charAt(0).toUpperCase()+dayName.slice(1)}</h3>
              {isToday&&<p className="text-xs text-[var(--terra-muted)]">Сегодня</p>}
            </div>
            <TerraCloseButton label="Закрыть детали дня" onClick={onClose}/>
          </TerraDialogHeader>
          <TerraDialogBody className="space-y-2 touch-pan-y" data-testid="terra-day-detail-scroll">
            <dl className="terra-day-metrics grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 px-3 py-2 rounded-xl bg-[var(--terra-soft)] tabular-nums">
              <div className="col-span-2 sm:col-span-1 min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Результат дня</dt><dd data-testid="day-detail-net" className={`mt-1 text-base font-semibold leading-snug [overflow-wrap:anywhere] ${!privacyMode&&net<0?'text-[var(--terra-danger-text)]':'text-[var(--terra-ink)]'}`}>{formatSignedBudgetMoney(net,privacyMode,true)}</dd></div>
              <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Доходы</dt><dd data-testid="day-detail-income" className="mt-1 text-base font-semibold leading-snug [overflow-wrap:anywhere] text-[var(--terra-primary-text)]">{formatSignedBudgetMoney(income,privacyMode,true)}</dd></div>
              <div className="min-w-0"><dt className="text-xs text-[var(--terra-muted)]">Расходы</dt><dd data-testid="day-detail-expense" className="mt-1 text-base font-semibold leading-snug [overflow-wrap:anywhere]">{formatSignedBudgetMoney(-expense,privacyMode)}</dd></div>
              {dailySafeLimit!==undefined&&<div className="col-span-full flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs" data-testid="day-detail-guide"><dt className="text-[var(--terra-muted)]">Дневной ориентир</dt><dd className="font-medium tabular-nums">{privacyMode?'•••':dailySafeLimit>0?formatBudgetMoney(dailySafeLimit)+' ₽/день':'Не задан'}</dd></div>}
            </dl>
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
              <TerraEmptyState className="px-3" compact message="Трат и доходов в этот день не зафиксировано"/>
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
                    privacy={Boolean(privacyMode)} hideAccountScope={members.length<=1} onEdit={onEditTransaction}/>;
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
        </TerraDialogFooter>
      </motion.div>
    </motion.div>
  </AnimatePresence>, document.body
  );
};

export default DayDetailModal;
