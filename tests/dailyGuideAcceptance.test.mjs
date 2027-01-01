import assert from 'node:assert/strict';import test from 'node:test';
import {dailyGuideExpectation,dailyGuideAnnouncementIssues} from './dailyGuideAcceptance.mjs';
const verify=(guide,spent,status,other)=>{const expected=dailyGuideExpectation(guide,spent);assert.deepEqual(dailyGuideAnnouncementIssues(expected,status),[]);assert.ok(dailyGuideAnnouncementIssues(expected,other).length);return expected;};
test('known zero guide with outside-reserve spend announces exact excess but no fabricated denominator',()=>{
 const result=verify('0 ₽','1\u00a0511,64 ₽','Дневной ориентир: Превышение: 1 511,64 ₽','');assert.equal(result.amount,151164);assert.equal(result.progress,false);assert.equal(result.over,true);
 assert.ok(dailyGuideAnnouncementIssues(result,'Дневной ориентир: Превышение: 1 511,63 ₽').length);
 verify('0 ₽','0 ₽','','Дневной ориентир: Осталось 0 ₽');
});
test('known, exact exhaustion, unknown, masking and malformed text are different states',()=>{
 verify('300 ₽','200,01 ₽','Дневной ориентир: Осталось 99,99 ₽','Дневной ориентир: Осталось 100 ₽');
 verify('300 ₽','300 ₽','Дневной ориентир: Осталось 0 ₽','Дневной ориентир: Превышение: 0 ₽');
 verify('300 ₽','300,01 ₽','Дневной ориентир: Превышение: 0,01 ₽','Дневной ориентир: Осталось 0 ₽');
 verify('—','—','','Дневной ориентир: Осталось 0 ₽');verify('••••••','••••••','','Дневной ориентир: Превышение: 100 ₽');
 assert.deepEqual(dailyGuideAnnouncementIssues(dailyGuideExpectation('—','—'),'Дневной ориентир: Ориентир недоступен в личном режиме.'),[]);
 assert.throws(()=>dailyGuideExpectation('—','100 ₽'));assert.throws(()=>dailyGuideExpectation('oops','0 ₽'));assert.throws(()=>dailyGuideExpectation('−1 ₽','0 ₽'));
});
