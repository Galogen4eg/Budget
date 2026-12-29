import { formatBudgetMoney, sumMoney, parseBudgetTransactionDate } from '../../utils/budgetFinancialMath';
import { groupBudgetTransactions } from '../../utils/budgetUi';
import React, { useMemo } from 'react';
import { ArrowUpDown } from 'lucide-react';
import {TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE} from '../filterUiTokens';
import { Transaction, Category, FamilyMember, AppSettings } from '../../types';
import DrillDownRow from './DrillDownRow';
import {WarmFeedGroups} from './WarmFeedGroups';
import type {WarmFeedActions} from './WarmFeedRow';
import DrillDownEmpty from './DrillDownEmpty';

interface DrillDownTransactionListProps {
  transactions: Transaction[];
  categories: Category[];
  members: FamilyMember[];
  settings: AppSettings;
  sortOrder: 'newest' | 'oldest';
  onToggleSortOrder: () => void;
  onEditTransaction: (tx: Transaction) => void;
  allTransactionsCount: number;
  feedActions?:WarmFeedActions;
}

export const DrillDownTransactionList: React.FC<DrillDownTransactionListProps> = ({
  transactions,
  categories,
  members,
  settings,
  sortOrder,
  onToggleSortOrder,
  onEditTransaction,
  allTransactionsCount,feedActions
}) => {
  // Group transactions by calendar day with localized titles
  const groupedTransactionsByDate=useMemo(()=>groupBudgetTransactions(transactions,sortOrder).map(group=>{
    const date=parseBudgetTransactionDate(group.date);
    const days=['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
    const months=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    return {
      dateKey:group.date,
      dateTitle:days[date.getDay()]+', '+date.getDate()+' '+months[date.getMonth()],
      totalSpent:group.dayExpense,
      totalIncome:group.dayIncome,net:group.net,
      txs:group.transactions
    };
  }),[transactions,sortOrder]);

  return (
    <section className="lg:col-span-7 p-4 sm:p-5 flex flex-col justify-between bg-[var(--terra-surface)] h-full min-h-0 min-w-0 overflow-hidden">
      <div className="space-y-3 flex flex-col h-full min-h-0">
        
        {/* Right Header: Transactions Feed Meta & Sort Action */}
        <div className="flex items-center justify-between shrink-0 pb-1 border-b border-[#E4E0D8]/60 dark:border-white/10">
          <div className="flex items-center gap-2">
            <h3 className="font-headline font-bold text-sm text-[#2E3230] dark:text-white">
              История операций
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-[#F5F1EA] dark:bg-stone-800 text-[#68726B] dark:text-stone-300 font-bold text-[11px]">
              {transactions.length}
            </span>
          </div>

          <div className="flex items-center gap-1 text-xs text-[#68726B] dark:text-stone-400">
            <span>Сортировка:</span>
            <button 
              type="button"
              onClick={onToggleSortOrder}
              className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}
            >
              <span>{sortOrder === 'newest' ? 'Сначала новые' : 'Сначала старые'}</span>
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Timeline Stream Feed inside fixed height */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1 py-2 no-scrollbar">
          {feedActions?<WarmFeedGroups groups={groupedTransactionsByDate.map(g=>({dateKey:g.dateKey,net:g.net,txs:g.txs}))} categories={categories} members={members} privacy={settings.privacyMode===true} actions={feedActions} onEdit={onEditTransaction}/>:groupedTransactionsByDate.length === 0 ? (
            <DrillDownEmpty/>
          ) : (
            groupedTransactionsByDate.map(group => (
              <div key={group.dateKey} data-drilldown-day={group.dateKey} className="space-y-2">
                {/* Group Day Header */}
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold tracking-wider text-[#68726B] dark:text-stone-400 uppercase text-[11px]">
                    {group.dateTitle}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#F5F1EA] dark:bg-stone-800 text-[#2E3230] dark:text-stone-300 font-bold text-[11px]">
                    {settings.privacyMode?'•••':`Итого: ${sumMoney([group.totalIncome,-group.totalSpent])>0?'+':''}${formatBudgetMoney(sumMoney([group.totalIncome,-group.totalSpent]))} ₽`}
                  </span>
                </div>

                <div className="divide-y divide-[var(--terra-border)]">
                  {group.txs.map(tx=><DrillDownRow key={tx.id} tx={tx} category={categories.find(c=>c.id===tx.category)} member={members.find(m=>m.id===tx.memberId)} showMember={members.length>1} privacy={settings.privacyMode===true} onEdit={onEditTransaction}/>)}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right Column Footer */}
        <div className="pt-3 border-t border-[#E4E0D8] dark:border-white/10 flex items-center justify-between text-xs text-[#68726B] dark:text-stone-400 shrink-0">
          <span>Отображено {transactions.length} из {allTransactionsCount}</span>
        </div>

      </div>
    </section>
  );
};

export default DrillDownTransactionList;
