import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReceiptItems} from '../utils/receiptItems.ts';

test('receipt OCR parses compact item lines and preserves the printed totals in kopecks',()=>{
 const v=parseReceiptItems('КАССОВЫЙ ЧЕК\nООО МАГАЗИН\nМОЛОКО 89,90\nХЛЕБ РЖАНОЙ 45,50\nИТОГО 135,40\nНДС 10,00');
 assert.deepEqual(v,{items:[{name:'МОЛОКО',amountKopecks:8990},{name:'ХЛЕБ РЖАНОЙ',amountKopecks:4550}],totalKopecks:13540,itemsKopecks:13540,matchesTotal:true});
});
test('reads product name followed by a separate quantity × price = line and repeated purchases',()=>{
 const v=parseReceiptItems('1. ЯБЛОКИ\n1,250 × 120.00 = 150.00\n2. ЯБЛОКИ\n0,500 х 120.00 = 60.00\nИТОГ\n= 210.00\nБЕЗНАЛИЧНЫМИ 210.00');
 assert.deepEqual(v.items,[{name:'ЯБЛОКИ',amountKopecks:15000},{name:'ЯБЛОКИ',amountKopecks:6000}]);
 assert.equal(v.matchesTotal,true);
});
test('incomplete, tax or header-only text is not returned as a verified item list',()=>{
 assert.deepEqual(parseReceiptItems('28.11.2026\nФН 1234567890123456\nНДС 15.00\nСкидка 20.00\nИтого 40.00').items,[]);
 assert.equal(parseReceiptItems('ИТОГ 100.00').matchesTotal,null);
 assert.equal(parseReceiptItems('БАТОН 30.00\nИТОГО 55.00').matchesTotal,false);
 assert.equal(parseReceiptItems('БАТОН 30.00').matchesTotal,null);
});
