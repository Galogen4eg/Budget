import test from 'node:test';
import assert from 'node:assert/strict';
import { moneyPilotEnabled, moneyMonthRows, moneyJournalRows } from '../utils/moneyPilot.ts';
import { monthlyMoneyTotals } from '../utils/budgetFinancialMath.ts';

const rows = [
 {id:'income',date:'2026-12-01',type:'income',amount:1000.11,category:'salary',memberId:'a',note:'Зарплата'},
 {id:'food',date:'2026-12-09',type:'expense',amount:150.22,category:'food',memberId:'a',note:'Продукты'},
 {id:'transfer',date:'2026-12-08',type:'expense',amount:200.12,category:'saving',memberId:'a',note:'Накопления',savingsAccountScope:'personal'},
 {id:'previous',date:'2026-11-30',type:'expense',amount:99,category:'food',memberId:'a',note:'Прошлый месяц'},
 {id:'bad',date:'invalid',type:'expense',amount:99,category:'food',memberId:'a',note:'Некорректная дата'}
];
const cats=[{id:'food',label:'Питание'}],members=[{id:'a',name:'Анна'}];
test('pilot opt-in requires explicit development or preview capability',()=>{
 assert.equal(moneyPilotEnabled(false,'?money=1'),false);
 assert.equal(moneyPilotEnabled(true,'?money=0'),false);
 assert.equal(moneyPilotEnabled(true,'?money=1'),true);
 assert.equal(moneyPilotEnabled(true,''),false);
});
test('month selection uses existing date rules and never mutates scoped inputs',()=>{
 const scoped=rows.filter(r=>r.id!=='income');
 const month=moneyMonthRows(scoped,new Date(2026,11,1));
 assert.deepEqual(month.map(r=>r.id),['food','transfer']);
 assert.deepEqual(scoped.map(r=>r.id),['food','transfer','previous','bad']);
});
test('journal distinguishes internal transfer from expenses and uses category search',()=>{
 const month=moneyMonthRows(rows,new Date(2026,11,1));
 assert.deepEqual(moneyJournalRows(month,'expense','',cats,members).map(r=>r.id),['food']);
 assert.deepEqual(moneyJournalRows(month,'transfer','',cats,members).map(r=>r.id),['transfer']);
 assert.deepEqual(moneyJournalRows(month,'all','питание',cats,members).map(r=>r.id),['food']);
 assert.deepEqual(moneyJournalRows(month,'all','150.22',cats,members),[]);
});
test('existing money totals exclude internal transfers and keep kopecks',()=>{
 const month=moneyMonthRows(rows,new Date(2026,11,1));
 assert.deepEqual(monthlyMoneyTotals(month),{income:1000.11,expense:150.22,net:849.89});
});
