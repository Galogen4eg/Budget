import React, { useMemo } from 'react';
import { Transaction, FamilyMember, Category } from '../types';
import {TerraTransactionRow} from './TerraTransactionRow';
import {TerraSelect} from './TerraFields';
import { formatBudgetMoney,isSavingsAccountTransfer } from '../utils/budgetFinancialMath';
import { groupBudgetTransactions } from '../utils/budgetUi';
import { getTransferDetails } from '../utils/categorizer';

interface BudgetDesktopProps {
  transactions: Transaction[];
  categories: Category[];
  members: FamilyMember[];
  onEdit: (tx: Transaction) => void;
  privacyMode: boolean;
  isModal?: boolean;
  onCategoryChange?: (txId: string, newCategoryId: string) => void;
}

/**
 * BudgetDesktop: Desktop list view for transactions grouped by day.
 * Implements the Terra design system matching the user screenshot.
 */
const BudgetDesktop: React.FC<BudgetDesktopProps> = ({ 
  transactions, categories, members, onEdit, privacyMode, isModal, onCategoryChange 
}) => {
  const groupedTransactions = useMemo(() => groupBudgetTransactions(transactions), [transactions]);

  return (
    <div className="space-y-5 pb-4">
      {groupedTransactions.length === 0 ? (
        <div className="text-center py-20 text-gray-400 font-bold text-sm uppercase tracking-widest">
          Операций не найдено
        </div>
      ) : (
        groupedTransactions.map((group) => {
          const isPositiveDay = group.net > 0;
          return (
            <div key={group.date} className="space-y-2.5">
              {/* Day Header matching screenshot */}
              <div className="flex items-center justify-between px-1 py-1.5 sticky top-0 z-40 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-md rounded-xl">
                <span className="text-xs font-mono font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                  {new Date(`${group.date}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })}
                </span>
                <span className={`text-[11px] font-headline font-bold px-2.5 py-0.5 rounded-lg ${
                  isPositiveDay 
                    ? 'text-[#4A7C59] bg-[#EAF2EC] dark:bg-[#4A7C59]/15 dark:text-green-400' 
                    : 'text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-white/5'
                }`}>
                  {privacyMode ? '•••' : `${isPositiveDay ? '+' : ''}${formatBudgetMoney(group.net)}`}
                </span>
              </div>

              {/* Transactions Grid/List */}
              <div className={`${isModal ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3' : 'grid grid-cols-1 gap-2.5'} relative z-0`}>
                {group.transactions.map(tx => {
                  const category = categories.find(c => c.id === tx.category);
                  const member = members.find(m => m.id === tx.memberId);
                  const displayTitle = tx.note || category?.label || 'Операция';
                  const transferDetails=getTransferDetails(tx.note,tx.rawNote,tx.category);
                  return <div key={tx.id} className="min-w-0">
                    <TerraTransactionRow comfortable tx={tx} category={category} title={displayTitle}
                      detail={[onCategoryChange?'':category?.label,member?.name].filter(Boolean).join(' · ')}
                      rawNote={tx.rawNote!==displayTitle?tx.rawNote:undefined}
                      annotation={transferDetails.isTransfer?<span className="self-start text-xs font-medium text-[var(--terra-muted)]">{transferDetails.badgeLabel}</span>:undefined}
                      privacy={privacyMode} onEdit={onEdit}/>
                    {onCategoryChange&&!isSavingsAccountTransfer(tx)&&<div className="min-w-0 pl-11 pr-1 pb-2">
                      <TerraSelect value={tx.category} onChange={event=>onCategoryChange(tx.id,event.target.value)} aria-label={`Категория операции: ${displayTitle}`}>
                        {categories.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
                      </TerraSelect>
                    </div>}
                  </div>;
                })}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

export default BudgetDesktop;
