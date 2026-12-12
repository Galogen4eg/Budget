import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarNotificationHtml,alfaImportNotificationHtml} from '../lib/telegramNotificationCopy.js';
const when=Date.parse('2026-12-12T13:00:00Z');
const event={kind:'event',id:'a',title:'Вокал',date:'2026-12-12',lead:60};
test('scheduled notification includes exact local start, natural date and hour',()=>{
  assert.equal(calendarNotificationHtml(event,when,'Europe/Moscow'),'Budget · Напоминание\n<b>Вокал</b>\n\n12 декабря, суббота · 17:00\nНапоминание: за 1 час');
});
test('zero lead, minutes, hours, days and cross-midnight use scheduled occurrence',()=>{
  assert.match(calendarNotificationHtml({...event,lead:0},when,'Europe/Moscow'),/16:00\nНапоминание: на момент начала/);
  assert.match(calendarNotificationHtml({...event,lead:21},when,'Europe/Moscow'),/за 21 минуту/);
  assert.match(calendarNotificationHtml({...event,lead:1501,date:'2026-12-13'},when,'Europe/Moscow'),/13 декабря, воскресенье · 17:01\nНапоминание: за 1 день 1 час 1 минуту/);
});
test('payment reminder does not imply a time-of-day deadline',()=>{
  const text=calendarNotificationHtml({...event,kind:'payment',title:'Оплатить: Свет',lead:1440},when,'Europe/Moscow');
  assert.match(text,/<b>Свет<\/b>/);
  assert.match(text,/Срок: 12 декабря, суббота/);
  assert.doesNotMatch(text,/\d{2}:\d{2}/);
});
test('HTML escaping and old schedule fallback',()=>{
  const text=calendarNotificationHtml({...event,title:'<b>A & B</b>'},undefined,'Europe/Moscow');
  assert.match(text,/&lt;b&gt;A &amp; B&lt;\/b&gt;/);
  assert.doesNotMatch(text,/\d{2}:\d{2}/);
});
test('Alfa report prioritizes actionable review and preserves independent counts',()=>{
  const text=alfaImportNotificationHtml({created:0,existing:475,unverified:36,deferred:0},3);
  assert.equal(text,'<b>Импорт Альфа-Банка</b>\n\nНовых операций нет, 475 уже учтено.\n\n<b>Требуется внимание</b>\n3 операции ожидают разбора.\n36 строк без подтверждения.\n\n<a href="https://budget-omega-jade.vercel.app/">Открыть Budget</a>');
  assert.doesNotMatch(text,/выписок с ошибкой/);
});
test('zero counts are omitted and singular and plural forms remain accurate',()=>{
  assert.match(alfaImportNotificationHtml({created:1,existing:0,unverified:1,deferred:2},1),/Добавлено 1 новая операция\.\n\n<b>Требуется внимание<\/b>\n1 операция ожидает разбора\.\n1 строка без подтверждения\.\n2 выписки с ошибкой\./);
  const clean=alfaImportNotificationHtml({created:12,existing:0,unverified:0,deferred:0},0);
  assert.match(clean,/Добавлено 12 новых операций/);
  assert.doesNotMatch(clean,/Требуется внимание|0 уже учтено/);
});
