import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatCalendarMonthTitle,calendarEventCountLabel} from '../utils/calendarDates.ts';

const mobile=readFileSync(new URL('../components/FamilyPlansMobile.tsx',import.meta.url),'utf8');
const desktop=readFileSync(new URL('../components/FamilyPlansDesktop.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../components/EventModal.tsx',import.meta.url),'utf8');
test('calendar day cells are keyboard-accessible buttons with selected-state feedback',()=>{
 assert.match(mobile, /aria-pressed=\{isSelected\}/);
 assert.match(mobile, /aria-label=\{\x60Выбрать \$\{day\}/);
});
test('month navigation uses safe date utility on both screen sizes',()=>{
 const controller=readFileSync(new URL('../components/FamilyPlans.tsx',import.meta.url),'utf8');
 assert.match(mobile,/const changeMonth=stepMonth/);assert.match(desktop,/const changeDate=stepMonth/);
 assert.match(controller,/shiftCalendarMonth\(previous.currentDate,direction\)/);
 assert.match(controller,/selectedDayInMonth\(previous.selectedDate,next\)/);
 assert.match(controller,/monthIntent.current=\{currentDate:next,selectedDate:day\}/);
});
test('mobile calendar has reachable navigation and view controls',()=>{
 assert.match(mobile, /min-h-\[44px\]/);
 assert.match(mobile, /<select aria-label="Вид календаря" value=\{viewMode\}/);
 for(const mode of ['month','week','day','list'])assert.ok(mobile.includes('<option value="'+mode+'">'),mode);
 assert.match(mobile,/setViewMode\(value\)/);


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
 const css=readFileSync(new URL('../public/terra-ui.css',import.meta.url),'utf8');
 assert.match(css,/\.terra-calendar-day\[data-current-month="false"\] \.terra-calendar-day-select\{color:var\(--terra-muted\);\}/);
 assert.match(desktop,/aria-label="Добавить событие" className="min-h-\[44px\][^"]*text-\[var\(--terra-on-primary\)\]/,'primary add event remains readable');
 assert.match(desktop,/data-weekend=\{isWeekend\}/);
 assert.match(css,/\.terra-calendar-day\[data-weekend="true"\][^{]*\{background:var\(--terra-soft\);\}/);
 assert.doesNotMatch(desktop,/>Выходной<\/span>/,'do not repeat weekend labels');
});

test('calendar participant selection survives a layout switch; day actions are native and separate from event actions',()=>{
 const parent=readFileSync(new URL('../components/FamilyPlans.tsx',import.meta.url),'utf8');
 assert.match(parent,/const \[filterMemberId,setFilterMemberId\]=useState<string>\('all'\)/);
 assert.match(parent,/filterMemberId,setFilterMemberId,/);
 for(const s of [desktop,mobile]){
  assert.match(s,/filterMemberId:string/);
  assert.match(s,/<select aria-label="Участник планов" value=\{filterMemberId\} onChange=\{e=>setFilterMemberId\(e.target.value\)\}/);
  assert.doesNotMatch(s,/const \[filterMemberId, setFilterMemberId\]/);
 }
 assert.match(desktop,/<button type="button" aria-label=\{\x60Выбрать дату \$\{dateStr\}\x60\}/);
 assert.doesNotMatch(desktop,/role="button"\s+tabIndex=/);
 assert.match(mobile,/aria-current=\{isToday\?'date':undefined\}/);
});


test('restored calendar count and reminder editor contract',()=>{
 for(const [n,label] of [[0,'0 событий'],[1,'1 событие'],[2,'2 события'],[5,'5 событий'],[11,'11 событий'],[21,'21 событие'],[24,'24 события']])assert.equal(calendarEventCountLabel(n),label);
 assert.match(mobile,/calendarEventCountLabel\(weekAllEvents.length\)/);
 assert.match(mobile,/calendarEventCountLabel\(monthStats.total\)/);
 assert.ok(editor.indexOf('id="event-title-input"')<editor.indexOf('>Повторять'));
 assert.match(editor, /<select aria-label="Повторять" value=\{recurrence\}/);
 for(const name of ['Количество для напоминания','Единица времени напоминания','Закрыть настройку напоминания'])assert.ok(editor.includes('aria-label="'+name+'"'),name);
 assert.match(editor,/aria-label=\{\x60Удалить напоминание:/);
});

test('calendar day counts remain visible and accessible without changing date selection names',()=>{
 for(const [source,prefix] of [[desktop,'desktop'],[mobile,'mobile']]){
  for(const period of ['month','week']){
   const id='plans-'+prefix+'-'+period+'-count-';
   assert.ok(source.includes('aria-describedby={`'+id+'${dateStr}`}'),id+' description');
   assert.ok(source.includes('id={`'+id+'${dateStr}`}'),id+' target');
  }
  assert.ok(source.includes('calendarEventCountLabel(dayEvents.length)'));
 }
 assert.match(mobile,/data-plans-day-count/);
 assert.match(desktop,/onClick=\{\(\)=>openSelectedDay\(dateObj\)\}/);
 assert.match(desktop,/id="plans-selected-day-desktop" tabIndex=\{-1\}/);
});
