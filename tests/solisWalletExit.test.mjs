import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../components/'+n+'.tsx',import.meta.url),'utf8');

test('only an explicitly dismissed same-owner, same-live-card visit can animate scrubbed wallet paint',()=>{
 const s=read('Wallet');
 assert.match(s,/codeAccess=active&&\(isOfflineMode\|\|Boolean\(user&&familyId\)\)/);
 assert.match(s,/codeScope=JSON.stringify\(\[walletFocusScope,privacyMode\]\)/);
 assert.match(s,/activeBarcodeCard\?\.scope===codeScope\?cards.find/);
 assert.match(s,/leavingBarcodeCard\?\.scope===codeScope&&cards.includes\(leavingBarcodeCard.card\)/);
 assert.match(s,/onClose=\{\(\)=>closeCode\(true\)\}/);
 assert.equal((s.match(/closeCode\(false\)/g)||[]).length,2);
 assert.match(s,/card=\{actualBarcodeCard\?\?null\}/);
 assert.match(s,/current===validBarcodeExit\?null:current/);
});

test('closing wallet chrome cannot decode or retain card data, live controls, roles or focus',()=>{
 const s=read('LoyaltyCardMobileModal'),chrome=s.slice(s.indexOf('function WalletCodeExitPaint'));
 assert.match(s,/\{open&&card&&<>/);
 assert.match(s,/\{!open&&<WalletCodeExitPaint size=\{exitSize.current\}\/>\}/);
 assert.match(s,/\{\.\.\.\(!open\?\{inert:''\}:\{\}\)\}/);
 assert.match(chrome,/data-wallet-exit-paint aria-hidden="true"/);
 assert.doesNotMatch(chrome,/<(?:button|img|input|form)|on(?:Click|Submit)=|LoyaltyCodeImage|card\.|cleanNumber|aria-pressed=|tabIndex=/);
});
