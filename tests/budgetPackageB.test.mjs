import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const check=(budget,controls,detail,css)=>[
 ["native calendar buttons on both monthly grids",(budget.match(/data-budget-date-button/g)||[]).length===2&&!budget.includes('calendarScale')&&(budget.match(/selectCalendarDay\(dayNum,event\.currentTarget\)/g)||[]).length===2],
 ["calendar preserves visual anchor on day selection",budget.includes('useLayoutEffect')&&budget.includes('calendarAnchor.current')&&budget.includes('getBoundingClientRect().top')&&budget.includes('scrollTop')],
 ["history rows omit fabricated transaction time",!budget.includes("toLocaleTimeString(")&&!budget.includes(' · {time}')],
 ["history filters have persistent visible labels",controls.includes('>Тип операций</span>')&&controls.includes('>Категория</span>')],
 ["calendar headings use semantic colors",!budget.includes('className="text-[#C4A66A]">Сб')&&!budget.includes('className="text-[#D95C48]">Сб')],
 ["calendar desktop uses same exact date money map",budget.includes('const {income:dayIncome,expense:dayExpense,net:dayNet,count:dayCount}=dayStatsMap[dayNum]')],
 ["day detail uses shared accounting date parser",detail.includes('parseBudgetTransactionDate(t.date)')&&!detail.includes('new Date(t.date)')],
 ["day detail and desktop selected day format exact monetary amount",budget.includes("formatBudgetMoney(selectedDayNet)")&&!budget.includes("selectedDayNet.toLocaleString")&&detail.includes('formatSignedBudgetMoney(net,privacyMode,true)')],
 ["preserves pagination and explicit day/month history",budget.includes('historyWindow=useMemo(()=>budgetHistoryWindow(visibleHistory,historyLimit)')&&budget.includes("historyScope === 'day' ? selectedDayTransactions : monthTransactions")],
 ["short landscape day detail scrolling",css.includes('[data-testid="terra-day-detail"] > [data-testid="terra-day-detail-scroll"]')],
 ["both themes and reduced motion",css.includes('.terra-budget-calendar-cell[data-budget-date-button]')&&css.includes('prefers-reduced-motion')&&budget.includes('motion-reduce:transition-none')]
];
for(const [name,pass] of check(...["components/TerraBudget.tsx","components/BudgetHistoryControls.tsx","components/DayDetailModal.tsx","public/terra-ui.css"].map(read)))test(name,()=>assert.ok(pass));
