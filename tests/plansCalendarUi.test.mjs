import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatCalendarMonthTitle} from '../utils/calendarDates.ts';

const mobile=readFileSync(new URL('../components/FamilyPlansMobile.tsx',import.meta.url),'utf8');
const desktop=readFileSync(new URL('../components/FamilyPlansDesktop.tsx',import.meta.url),'utf8');
const toolbar=readFileSync(new URL('../components/PlansCalendarToolbar.tsx',import.meta.url),'utf8');
const root=readFileSync(new URL('../components/FamilyPlans.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../components/EventModal.tsx',import.meta.url),'utf8');
test('calendar day cells are keyboard-accessible buttons with selected-state feedback',()=>{
 assert.match(mobile, /aria-pressed=\{isSelected\}/);
 assert.match(mobile, /aria-label=\{\x60Выбрать \$\{day\}/);
});
test('month navigation uses safe date utility on both screen sizes',()=>{
 assert.match(mobile, /<PlansCalendarToolbar/);
 assert.match(desktop, /<PlansCalendarToolbar/);
 assert.match(root,/shiftCalendarSelection\(previous,viewMode,delta\)/);
});
test('mobile calendar has reachable navigation and view controls',()=>{
 assert.match(mobile, /min-h-\[44px\]/);
 for(const mode of ['month','week','day','list'])assert.ok(toolbar.includes("id:'"+mode+"'"));
 assert.match(toolbar,/aria-pressed=\{viewMode===mode.id\}/);
});
test('event editor is usable on small screens with accessible actions',()=>{
 assert.match(editor, /aria-label="Закрыть редактор события"/);
 assert.match(editor, /min-h-\[44px\]/);
 assert.match(editor, /focus-visible:ring-2/);
});

test('all twelve calendar month titles preserve the Russian month name and year',()=>{
 const expected=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
 for(let month=0;month<12;month++)assert.equal(formatCalendarMonthTitle(new Date(2026,month,1)),expected[month]+' 2026');
 assert.equal(formatCalendarMonthTitle(new Date(2027,0,1)),'Январь 2027');
 assert.match(desktop,/formatCalendarMonthTitle\(currentDate\)/);
 assert.match(toolbar,/formatCalendarMonthTitle\(currentDate\)/);
});
