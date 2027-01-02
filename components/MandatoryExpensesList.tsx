import {isFuturePaymentMonth,FUTURE_MANUAL_PAYMENT} from '../utils/manualPaymentPeriod';
import React, { useState, useMemo } from 'react';
import { Check, AlertCircle, DollarSign, Edit2, Plus, Home, CreditCard, Link2 } from 'lucide-react';
import { MandatoryExpense, Transaction, AppSettings, FamilyMember, Debt } from '../types';
import { useData } from '../contexts/DataContext';
import { mandatoryPaymentStates, sumMoney, formatBudgetMoney } from '../utils/budgetFinancialMath';
import { MemberMarker } from '../constants';
import { toast } from 'sonner';
import { 
  findLinkedDebtForExpense,
  planMandatoryDebtChanges,
  isDebtExpense, 
} from '../utils/debtPaymentSync';

interface MandatoryExpensesListProps {
  expenses: MandatoryExpense[];
  transactions: Transaction[];
  settings: AppSettings;
  currentMonth: Date;
  members: FamilyMember[];
  onEdit?: (expense: MandatoryExpense) => void;
  onAdd?: () => void;
}

type ExpenseFilterType = 'all' | 'regular' | 'debt';

/**
 * MandatoryExpensesList: Recurring bills & debt payments.
 * Distinguishes regular living expenses (utilities, internet) from debt obligations (mortgage, loans).
 */
export const MandatoryExpensesList: React.FC<MandatoryExpensesListProps> = ({ 
  expenses, 
  transactions, 
  settings, 
  currentMonth, 
  members, 
  onEdit, 
  onAdd 
}) => {
  const [filterType, setFilterType] = useState<ExpenseFilterType>('all');
  const [updatingPaidId, setUpdatingPaidId] = useState<string | null>(null);
  const { updateMandatoryPaymentBundle, debts, financialSettings, transactions:allTransactions,budgetToday } = useData();

  const currentMonthKey = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`;
  const futureManualBlocked=isFuturePaymentMonth(currentMonthKey,budgetToday);
  const isCurrentMonthNow = useMemo(() => {
    const today = new Date();
    return today.getMonth() === currentMonth.getMonth() && today.getFullYear() === currentMonth.getFullYear();
  }, [currentMonth]);

  // Toggle Manual Paid Status with bidirectional Debt sync
  const toggleManualPaid = async (e: React.MouseEvent, expenseId: string) => {
    e.stopPropagation();
    if (updatingPaidId) return;
    const monthIds = financialSettings.manualPaidExpenses?.[currentMonthKey] || [];
    const paid = !monthIds.includes(expenseId);
    const nextMonthIds = paid ? [...monthIds, expenseId] : monthIds.filter(id => id !== expenseId);
    setUpdatingPaidId(expenseId);
    try {
      const {debtChanges,balanceRestored}=planMandatoryDebtChanges([expenseId],debts,allTransactions,financialSettings,currentMonth,paid,budgetToday);
      await updateMandatoryPaymentBundle({
        mandatoryExpenses:financialSettings.mandatoryExpenses || [],
        manualPaidExpenses:{[currentMonthKey]:nextMonthIds}
      },debtChanges);
      if(balanceRestored===false)toast.info('Отметка снята без изменения остатка. При необходимости уточните остаток в редакторе долга.');
    } catch (error) {
      toast.error(error instanceof Error?error.message:'Не удалось сохранить отметку оплаты. Изменения отменены.');
    } finally {setUpdatingPaidId(null);}
  };

  // Process and compute stats
  const { processedExpenses, totalPaid, totalBudget, regularBudget, debtBudget, regularPaid, debtPaid } = useMemo(() => {
    const targetYear = currentMonth.getFullYear();
    const targetMonth = currentMonth.getMonth();

    const monthTransactions = transactions.filter(t => {
      if (t.type !== 'expense') return false;
      const d = new Date(t.date);
      return d.getMonth() === targetMonth && d.getFullYear() === targetYear;
    });

    const linkedExpenses = (expenses || []).map(expense => {
      const debt=findLinkedDebtForExpense(expense,debts);
      return {...expense, linkedDebtId: expense.linkedDebtId || debt?.id};
    });
    const allocation = mandatoryPaymentStates(
      linkedExpenses, monthTransactions, settings.manualPaidExpenses?.[currentMonthKey] || []
    );
    const byId = new Map(allocation.map(status => [status.id,status]));
    const processed = (expenses || []).map(expense => {
      const isDebt = isDebtExpense(expense);
      const linkedDebt = findLinkedDebtForExpense(expense, debts);
      const status = byId.get(expense.id)!;
      const paidAmount = status.paidAmount;
      const isAutoPaid = status.isPaid && !status.isManuallyPaid;
      const isManuallyPaid = status.isManuallyPaid;
      const isPaidViaLinkedDebt = isCurrentMonthNow && Boolean(linkedDebt?.paidThisMonth);
      // A debt-card flag alone must not erase the family's unpaid reserve.
      const isPaid = status.isPaid;

      const progress = expense.amount > 0 ? Math.min(100, (paidAmount / expense.amount) * 100) : 0;
      const today = new Date();
      const isOverdue = !isPaid && isCurrentMonthNow && today.getDate() > (expense.day || 1);

      return { 
        ...expense, 
        isDebt,
        linkedDebt,
        paidAmount, 
        isPaid, 
        isAutoPaid, 
        isManuallyPaid, 
        isPaidViaLinkedDebt,
        progress, 
        isOverdue 
      };
    }).sort((a, b) => {
      if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
      return (a.day || 0) - (b.day || 0);
    });

    let budgetSum = 0;
    let paidSum = 0;
    let regBudget = 0;
    let regPaid = 0;
    let dBudget = 0;
    let dPaid = 0;

    processed.forEach(e => {
      budgetSum += e.amount;
      const itemPaid = Math.min(e.paidAmount, e.amount); // Only persisted transactions, not manual acknowledgements.
      paidSum += itemPaid;

      if (e.isDebt) {
        dBudget += e.amount;
        dPaid += itemPaid;
      } else {
        regBudget += e.amount;
        regPaid += itemPaid;
      }
    });

    return { 
      processedExpenses: processed, 
      totalPaid: sumMoney([paidSum]),
      totalBudget: sumMoney([budgetSum]),
      regularBudget: sumMoney([regBudget]),
      debtBudget: sumMoney([dBudget]),
      regularPaid: sumMoney([regPaid]),
      debtPaid: sumMoney([dPaid])
    };
  }, [expenses, transactions, currentMonth, settings.manualPaidExpenses, currentMonthKey, debts, isCurrentMonthNow]);

  // Filter items based on active tab
  const visibleExpenses = useMemo(() => {
    if (filterType === 'regular') return processedExpenses.filter(e => !e.isDebt);
    if (filterType === 'debt') return processedExpenses.filter(e => e.isDebt);
    return processedExpenses;
  }, [processedExpenses, filterType]);

  const regularCount = processedExpenses.filter(e => !e.isDebt).length;
  const debtCount = processedExpenses.filter(e => e.isDebt).length;

  return (
    <div className="bg-white dark:bg-[#1C1C1E] p-5 md:p-6 rounded-3xl border border-surface-border dark:border-white/10 shadow-sm w-full flex flex-col h-auto">
      
      {/* Header */}
      <div className="flex justify-between items-start mb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FDF2F2] dark:bg-red-950/40 text-[#E05252] dark:text-red-400 flex items-center justify-center shrink-0">
            <DollarSign size={17} />
          </div>
          <div>
            <h3 className="text-sm font-headline font-bold text-graphite dark:text-white uppercase tracking-wide leading-none">
              Обязательные платежи
            </h3>
            <span className="text-[10px] md:text-xs font-mono font-bold text-gray-400 dark:text-gray-500 block mt-1">
              По операциям: {formatBudgetMoney(totalPaid)} / {formatBudgetMoney(totalBudget)} ₽
            </span>
          </div>
        </div>

        {onAdd && (
          <button 
            onClick={onAdd}
            className="w-11 h-11 bg-[#FAF8F5] dark:bg-[#252528] text-graphite dark:text-white rounded-xl flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[#2C2C2E] border border-surface-border dark:border-white/5 transition-colors shadow-xs cursor-pointer"
            title="Добавить обязательный платеж"
            aria-label="Добавить обязательный платеж"
          >
            <Plus size={16} />
          </button>
        )}
      </div>

      {/* Разграничение бюджетов: Бытовые vs Долги */}
      <div className="grid grid-cols-2 gap-2 mb-3 text-[11px] font-medium">
        <div className="p-2 rounded-xl bg-[#FAF8F5] dark:bg-white/5 border border-stone-200/60 dark:border-white/5 flex items-center gap-2">
          <Home size={13} className="text-[#4A7C59] shrink-0" />
          <div className="min-w-0">
            <div className="text-[9px] uppercase tracking-wider text-stone-400">Бытовые</div>
            <div className="font-bold text-stone-800 dark:text-stone-200 truncate">
              {formatBudgetMoney(regularPaid)} / {formatBudgetMoney(regularBudget)} ₽
            </div>
          </div>
        </div>

        <div className="p-2 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/30 flex items-center gap-2">
          <CreditCard size={13} className="text-[#8C3A3A] dark:text-rose-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[9px] uppercase tracking-wider text-amber-700 dark:text-amber-400">Долги и кредиты</div>
            <div className="font-bold text-stone-800 dark:text-stone-200 truncate">
              {formatBudgetMoney(debtPaid)} / {formatBudgetMoney(debtBudget)} ₽
            </div>
          </div>
        </div>
      </div>

      {/* Вкладки-фильтры: Все / Бытовые / Долги */}
      <div className="flex items-center gap-1.5 p-1 bg-stone-100 dark:bg-stone-800/60 rounded-xl mb-3">
        <button
          type="button"
          onClick={() => setFilterType('all')}
          className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            filterType === 'all'
              ? 'bg-white dark:bg-[#252528] text-stone-900 dark:text-white shadow-xs'
              : 'text-stone-500 hover:text-stone-800 dark:text-gray-400'
          }`}
        >
          Все ({processedExpenses.length})
        </button>

        <button
          type="button"
          onClick={() => setFilterType('regular')}
          className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
            filterType === 'regular'
              ? 'bg-white dark:bg-[#252528] text-[#4A7C59] dark:text-emerald-400 shadow-xs'
              : 'text-stone-500 hover:text-stone-800 dark:text-gray-400'
          }`}
        >
          <Home size={12} />
          <span>Бытовые ({regularCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterType('debt')}
          className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
            filterType === 'debt'
              ? 'bg-white dark:bg-[#252528] text-[#8C3A3A] dark:text-rose-400 shadow-xs'
              : 'text-stone-500 hover:text-stone-800 dark:text-gray-400'
          }`}
        >
          <CreditCard size={12} />
          <span>Долги ({debtCount})</span>
        </button>
      </div>

      {/* Expense List */}
      <div className="space-y-2.5">
        {visibleExpenses.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center text-gray-400">
            <span className="text-xs font-mono font-bold uppercase tracking-wider">
              {filterType === 'debt' ? 'Нет долговых платежей' : filterType === 'regular' ? 'Нет бытовых платежей' : 'Список пуст'}
            </span>
          </div>
        ) : (
          visibleExpenses.map(expense => {
            const assignedMember = members.find(m => m.id === expense.memberId);
            
            return (
              <div 
                key={expense.id} 
                className={`relative flex items-center justify-between gap-2 p-3 rounded-2xl border transition-all group ${
                  expense.isPaid 
                    ? 'bg-[#FAF8F5]/60 dark:bg-[#252528]/40 border-transparent opacity-75 hover:opacity-100' 
                    : expense.isDebt
                      ? 'bg-white dark:bg-[#252528] border-amber-200/60 dark:border-amber-900/30 hover:border-amber-300 shadow-xs'
                      : 'bg-white dark:bg-[#252528] border-surface-border dark:border-white/5 hover:border-gray-300 dark:hover:border-white/15 shadow-xs'
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  {/* Checkbox / Day Button */}
                  <button
                    onClick={(e) => void toggleManualPaid(e, expense.id)}
                    type="button"
                    disabled={Boolean(updatingPaidId) || (expense.isAutoPaid && !expense.isManuallyPaid)||(futureManualBlocked&&!expense.isManuallyPaid)}
                    aria-label={expense.isManuallyPaid ? 'Снять ручную отметку оплаты' : expense.isAutoPaid ? 'Оплачено операцией' : 'Отметить платёж оплаченным вручную'}
                    className={`w-11 h-11 disabled:opacity-60 rounded-xl flex items-center justify-center shrink-0 border transition-all active:scale-95 cursor-pointer ${
                      expense.isPaid 
                        ? 'bg-[#4A7C59] border-[#4A7C59] text-white shadow-xs' 
                        : expense.isOverdue
                          ? 'bg-[#FDF2F2] dark:bg-red-950/40 border-[#FADCDD] dark:border-red-900/40 text-[#E05252]'
                          : expense.isDebt
                            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40 text-[#8C3A3A] dark:text-rose-400 hover:border-[#4A7C59]'
                            : 'bg-[#FAF8F5] dark:bg-[#2C2C2E] border-surface-border dark:border-white/10 text-graphite-muted hover:border-[#4A7C59] hover:text-[#4A7C59]'
                    }`}
                    title={futureManualBlocked&&!expense.isManuallyPaid?FUTURE_MANUAL_PAYMENT:expense.isManuallyPaid ? "Снять ручную отметку" : expense.isAutoPaid ? "Закрыто операцией" : "Отметить вручную"}
                  >
                    {expense.isPaid ? <Check size={16} strokeWidth={2.5} /> : <span className="text-xs font-headline font-bold">{expense.day}</span>}
                  </button>

                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button type="button" disabled={!onEdit}
                        onClick={() => onEdit?.(expense)}
                        aria-label={`Редактировать обязательный платёж: ${expense.name}`}
                        className={`min-h-[44px] inline-flex items-center text-left text-xs font-bold truncate rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${expense.isPaid ? 'text-gray-400 line-through' : 'text-graphite dark:text-white'}`}>
                        {expense.name || (expense as any).title || 'Обязательный платёж'}
                      </button>

                      {/* Бейдж типа: Долг / Бытовой */}
                      {expense.isDebt ? (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-300 flex items-center gap-1">
                          <CreditCard size={10} />
                          <span>Долг</span>
                        </span>
                      ) : (
                        <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-white/10 text-stone-600 dark:text-gray-300 flex items-center gap-1">
                          <Home size={10} />
                          <span>Услуга</span>
                        </span>
                      )}

                      {assignedMember && !expense.isPaid && (
                        <div className="scale-75 origin-left">
                          <MemberMarker member={assignedMember} size="sm" />
                        </div>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      {expense.isOverdue && !expense.isPaid && (
                        <span className="text-[9px] font-mono font-bold text-[#E05252] uppercase tracking-wider flex items-center gap-1">
                          <AlertCircle size={10} /> Просрочено
                        </span>
                      )}
                      {!expense.isOverdue && !expense.isPaid && (
                        <span className="text-[10px] font-mono text-gray-400 dark:text-gray-500">
                          до {expense.day}-го числа
                        </span>
                      )}
                      {expense.isPaid && (
                        <span className="text-[9px] font-mono font-bold text-[#4A7C59] dark:text-green-400 bg-[#EAF2EC] dark:bg-[#4A7C59]/20 px-1.5 py-0.5 rounded">
                          {expense.isAutoPaid ? 'Операция' : 'Вручную'}
                        </span>
                      )}

                      {/* Информация о связанном долге */}
                      {expense.linkedDebt && (
                        <span className="text-[9px] font-medium text-stone-500 dark:text-stone-400 flex items-center gap-1 truncate max-w-[170px]" title={`Связан с долгом: ${expense.linkedDebt.name}`}>
                          <Link2 size={10} className="shrink-0 text-amber-600 dark:text-amber-400" />
                          <span className="truncate">{expense.linkedDebt.name}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                
                <div className="text-right flex items-center gap-2.5 pl-2">
                  <div className="flex flex-col items-end">
                    <span className={`text-xs md:text-sm font-headline font-bold tabular-nums ${expense.isPaid ? 'text-gray-400' : 'text-graphite dark:text-white'}`}>
                      {expense.amount.toLocaleString('ru-RU')} ₽
                    </span>
                    
                    {!expense.isPaid && expense.progress > 0 && (
                      <div className="w-12 h-1 bg-gray-100 dark:bg-white/10 rounded-full mt-1 overflow-hidden">
                        <div className="h-full bg-[#4A7C59]" style={{ width: `${expense.progress}%` }} />
                      </div>
                    )}
                    
                    {!expense.isPaid && expense.paidAmount > 0 && (
                      <span className="text-[8px] font-mono font-bold text-[#4A7C59]">
                        по операциям: {formatBudgetMoney(expense.paidAmount)} ₽
                      </span>
                    )}
                  </div>
                  {onEdit && (
                    <div className="text-gray-300 dark:text-gray-600 opacity-0 group-hover:opacity-100 transition-opacity p-1">
                      <Edit2 size={13} />
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default MandatoryExpensesList;
