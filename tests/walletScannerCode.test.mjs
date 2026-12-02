import test from 'node:test';
import assert from 'node:assert/strict';
import {generateLoyaltyCode,normalizeLoyaltyCode} from '../utils/loyaltyCode.ts';

test('EAN-8 produces a real SVG and preserves leading zeroes',()=>{
 const result=generateLoyaltyCode('01234565','ean8');
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.payload,'01234565');
 assert.equal(result.format,'ean8');
 assert.match(result.svg,/<svg\b/);
});
test('EAN-8 accepts formatted digits but rejects bad length and checksum',()=>{
 assert.equal(normalizeLoyaltyCode('0123 4565','ean8'),'01234565');
 for(const value of ['01234566','1234567','123456789','0123456x'])
  assert.equal(generateLoyaltyCode(value,'ean8').ok,false,value);
});
test('QR and Code 128 payloads remain unchanged including whitespace',()=>{
 for(const format of ['qr','code128']){
  const value=' 00123 ABC ';
  const result=generateLoyaltyCode(value,format);
  assert.equal(result.ok,true);
  assert.equal(result.payload,value);
 }
});
