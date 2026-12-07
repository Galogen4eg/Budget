import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSettingAmount} from '../utils/settingsValueDraft.ts';
test('money accepts comma, spaces and signed opening balances without rounding extra digits',()=>{
 assert.equal(parseSettingAmount('12 345,67'),12345.67);
 assert.equal(parseSettingAmount('-20,01'),-20.01);
 assert.equal(parseSettingAmount('0'),0);
 for(const v of ['','1e3','1.234','12x','NaN','999999999999999999999'])assert.equal(parseSettingAmount(v),null,v);
});
test('scope limits remain explicit',()=>{
 assert.equal(parseSettingAmount('0',1,60),null);
 assert.equal(parseSettingAmount('60',1,60),60);
 assert.equal(parseSettingAmount('100',0,100),100);
 assert.equal(parseSettingAmount('-1',0,100),null);
 assert.equal(parseSettingAmount('101',0,100),null);
});
