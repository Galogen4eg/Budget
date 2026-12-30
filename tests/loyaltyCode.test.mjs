import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateLoyaltyCode,normalizeLoyaltyCode } from '../utils/loyaltyCode.ts';
test('standard local SVG for Code 128, EAN-13 and QR; payload remains exact',()=>{
 for(const [format,payload] of [['code128','1234567890'],['ean13','5901234123457'],['qr','QA 0123 / test']]){
  const result=generateLoyaltyCode(payload,format);
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.payload,payload);
  assert.match(result.svg,/<svg\b/);assert.match(result.svg,/viewBox=/);
 }
 assert.equal(normalizeLoyaltyCode('AB 12','code128'),'AB 12');
 assert.equal(normalizeLoyaltyCode(' QA  ','qr'),' QA  ');
 assert.equal(normalizeLoyaltyCode('5901 234123457','ean13'),'5901234123457');
});
test('reject invalid EAN checksum, empty input, unsupported formats and unrepresentable payload',()=>{
 for(const [format,payload] of [['ean13','5901234123458'],['ean13','590123412345'],['qr',''],['code128','тест'],['other','123'],['qr','x'.repeat(1025)]])assert.equal(generateLoyaltyCode(payload,format).ok,false);
});
test('every wallet presentation uses the local image; no external barcode endpoints or fake bars',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const name of ['Wallet','WalletWidget','LoyaltyCardMobileModal']){
  const source=read('components/'+name+'.tsx');
  assert.match(source,/LoyaltyCodeImage/);
  assert.doesNotMatch(source,/qrserver\.com|barcode\.tec-it\.com|charCodeAt\(|778920345519|Готов к сканированию/);
 }
 assert.match(read('components/LoyaltyCodeImage.tsx'),/data:image\/svg\+xml/);
});

test('SVG encoder uses the platform-independent package with the same runtime and TypeScript entry',()=>{
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 assert.equal(pkg.dependencies['@bwip-js/generic'],'4.11.4');
 assert.equal(pkg.dependencies['bwip-js'],undefined);
});


test('Wallet reveal gives actual EAN-13 modules more room while preserving every other code display',()=>{
 const source=readFileSync(new URL('../components/LoyaltyCardMobileModal.tsx',import.meta.url),'utf8');
 assert.match(source,/<LoyaltyCodeImage code=\{cleanNumber\} format=\{card.barcodeFormat\|\|'code128'\} height=\{card.barcodeFormat==='ean13'\?144:112\}\/>/);
});
