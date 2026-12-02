import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatCalendarMonthTitle} from '../utils/calendarDates.ts';

const mobile=readFileSync(new URL('../components/FamilyPlansMobile.tsx',import.meta.url),'utf8');
const desktop=readFileSync(new URL('../components/FamilyPlansDesktop.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../components/EventModal.tsx',import.meta.url),'utf8');
test('calendar day cells are keyboard-accessible buttons with selected-state feedback',()=>{
 assert.match(mobile, /aria-pressed=\{isSelected\}/);
 assert.match(mobile, /aria-label=\{\x60Выбрать \$\{day\}/);
});
test('month navigation uses safe date utility on both screen sizes',()=>{
 assert.match(mobile, /shiftCalendarMonth\(currentDate, increment\)/);
 assert.match(desktop, /shiftCalendarMonth\(currentDate, dir\)/);
});
test('mobile calendar has reachable navigation and view controls',()=>{
 assert.match(mobile, /min-h-\[44px\]/);
 assert.match(mobile, /aria-pressed=\{viewMode === 'month'\}/);
 assert.match(mobile, /aria-pressed=\{viewMode === 'week'\}/);
 assert.match(mobile, /aria-pressed=\{viewMode === 'list'\}/);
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
 assert.match(mobile,/formatCalendarMonthTitle\(currentDate\)/);
});

test('desktop calendar muted labels retain semantic contrast without parent opacity',()=>{
 assert.doesNotMatch(desktop,/border border-transparent opacity-30/,'adjacent-month cell opacity dims text below accessible contrast');
 assert.match(desktop,/text-xs font-medium text-\[var\(--terra-muted\)\]/,'adjacent day number uses Terra muted token');
 assert.match(desktop,/text-xs text-\[var\(--terra-muted\)\] text-center block mt-auto capitalize/,'adjacent month label uses Terra muted token');
 assert.match(desktop,/min-h-\[44px\] w-full[^\n]*text-\[var\(--terra-muted\)\][^\n]*hover:text-\[var\(--terra-primary\)\]/,'add event button remains readable');
 assert.match(desktop,/text-xs text-\[var\(--terra-muted\)\] font-normal.*Выходной/,'weekend label remains readable');
});
