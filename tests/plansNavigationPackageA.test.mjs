import test from 'node:test';
import assert from 'node:assert/strict';
import {shiftCalendarSelection,normalizeCalendarMemberFilter} from '../utils/calendarMonthNavigation.ts';
import {formatLocalCalendarDate} from '../utils/calendarDates.ts';
const key=formatLocalCalendarDate;
test('calendar selection clamps monthly and list navigation, preserves local day/week boundaries',()=>{
 assert.equal(key(shiftCalendarSelection(new Date(2028,0,31),'month',1)),'2028-02-29');
 assert.equal(key(shiftCalendarSelection(new Date(2027,2,31),'list',-1)),'2027-02-28');
 assert.equal(key(shiftCalendarSelection(new Date(2026,11,31),'day',1)),'2027-01-01');
 assert.equal(key(shiftCalendarSelection(new Date(2027,0,3),'week',-1)),'2026-12-27');
 const original=new Date(2026,11,31);shiftCalendarSelection(original,'day',1);
 assert.equal(key(original),'2026-12-31');
});
test('calendar filter remains valid for current family and safely falls back when a member disappears',()=>{
 for(const id of ['all','common','a','b'])assert.equal(normalizeCalendarMemberFilter(id,['a','b']),id);
 assert.equal(normalizeCalendarMemberFilter('a',['b']),'all');
 assert.equal(normalizeCalendarMemberFilter('common',['b']),'all');
});
