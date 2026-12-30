import test from 'node:test';
import assert from 'node:assert/strict';
import {solisSavingsLabel} from '../utils/solisPresentationMoney.ts';
const format=n=>String(n);
test('Savings cards distinguish unset, future, invalid, valid zero and deficit, and redact all amounts in privacy',()=>{
 for(const [projection,label] of [
  [{status:'unset',balance:null,reason:'x'},'Не настроен'],
  [{status:'notStarted',balance:null,reason:'x'},'Счёт ещё не открыт'],
  [{status:'invalid',balance:null,reason:'x'},'Нужна сверка'],
  [{status:'ready',balance:0},'0 ₽'],
  [{status:'overdrawn',balance:-123.45},'-123.45 ₽']
 ]){
  assert.equal(solisSavingsLabel(projection,false,format),label);
  assert.equal(solisSavingsLabel(projection,true,()=>{throw Error('private amount must not be formatted');}),'••••••');
 }
});
