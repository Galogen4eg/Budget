import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { findAlfaHeaderRow, normalizeAlfaHeader, findAlfaTypeColumn } from '../utils/alfaHeaders.ts';
import { classifyAlfaDirection } from '../utils/alfaDirection.ts';
const keys={date:['дата','date','операци','день','время'],amount:['сумма','amount','sum','приход','расход','rub','руб','платёж']};
const actual=['Дата операции','Дата проводки','Название счета','Номер счета','Название карты','Номер карты','Описание операции','Сумма','Валюта','Статус','Категория','MCC код','Тип','','Комментарий','Кэшбэк','Тип кэшбэка'];
for (const bookType of ['xlsx','biff8']) test('prefer bank table over misleading preamble: '+bookType,()=>{
 const rows=[['Дата формирования выписки','Сумма операций'],[],actual,['30.11.2026','','','','','','Покупка',100,'RUB','','','5411','Расход'],['30.11.2026','','','','','','Возврат',200,'RUB','','','','Доход']];
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Выписка');
 const loaded=XLSX.read(XLSX.write(book,{type:'buffer',bookType}),{type:'buffer'});
 const data=XLSX.utils.sheet_to_json(loaded.Sheets['Выписка'],{header:1,raw:false,defval:''});
 const idx=findAlfaHeaderRow(data,{},keys);
 assert.equal(idx,2);
 const headers=data[idx].map(normalizeAlfaHeader);
 const col=findAlfaTypeColumn(headers);
 assert.equal(col,12);
 assert.deepEqual(data.slice(idx+1).map(row=>classifyAlfaDirection(row[col],Number(row[7]),headers[7],true)),['expense','income']);
});
test('normalize formatting in type heading without guessing direction',()=>{
 const headers=['Дата','Сумма','\uFEFFТип\u00A0  операции\u200B'].map(normalizeAlfaHeader);
 assert.equal(findAlfaTypeColumn(headers),2);
 assert.equal(classifyAlfaDirection('Доход',100,headers[1],true),'income');
 assert.throws(()=>classifyAlfaDirection('',100,headers[1],true),/Импорт остановлен/);
});
test('legacy exact header and genuinely ambiguous positive amount remain safe',()=>{
 const rows=[['Дата формирования','Сумма операций'],['Дата','Сумма','Описание'],['30.11.2026',100,'Неизвестно']];
 assert.equal(findAlfaHeaderRow(rows,{},keys),1);
 assert.equal(findAlfaTypeColumn(rows[1].map(normalizeAlfaHeader)),-1);
 assert.throws(()=>classifyAlfaDirection('',100,'сумма',false),/Импорт остановлен/);
});
test('configured header names remain supported',()=>{
 assert.equal(findAlfaHeaderRow([['Когда','Величина','Тип']],{date:'Когда',amount:'Величина'},keys),0);
});

test('parser uses header recognition without removing import guards', async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../utils/alfaParser.ts',import.meta.url),'utf8');
 assert.match(source,/findAlfaHeaderRow\(json, mapping, keywords\)/);
 assert.match(source,/\.map\(normalizeAlfaHeader\)/);
 assert.match(source,/findAlfaTypeColumn\(headers\)/);
 assert.match(source,/Возможная операция перед заголовком/);
 assert.match(source,/assertAlfaFileSize\(file.size\)/);
 assert.match(source,/planAlfaDuplicates\(allParsedTransactions,existingTransactions\)/);
});
