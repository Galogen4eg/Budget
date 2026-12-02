import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveLoyaltyScan} from '../utils/loyaltyScan.ts';

test('decoder formats map without changing payload',()=>{
 for(const [name,format,payload] of [['EAN_8','ean8','01234565'],['EAN_13','ean13','5901234123457'],['CODE_128','code128',' 00123 ABC '],['QR_CODE','qr',' 00123 Привет ']]){
  assert.deepEqual(resolveLoyaltyScan(payload,name),{ok:true,format,payload});
 }
});
test('unknown or unrepresentable decoded content never silently changes format',()=>{
 for(const [value,name] of [['123','AZTEC'],['123','UPC_A'],['123',''],['01234566','EAN_8'],['5901234123458','EAN_13'],['тест','CODE_128'],['','QR_CODE'],['x'.repeat(1025),'QR_CODE']]){
  const result=resolveLoyaltyScan(value,name);
  assert.equal(result.ok,false,name);
  assert.equal(typeof result.error,'string');
 }
});
