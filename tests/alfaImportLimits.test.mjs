import test from 'node:test';
import assert from 'node:assert/strict';
import {ALFA_MAX_FILE_BYTES,assertAlfaFileSize,assertAlfaSheetRange,importPageWindow} from '../utils/alfaImportLimits.ts';
test('file and worksheet budgets reject oversized input without truncation',()=>{
 assert.doesNotThrow(()=>assertAlfaFileSize(ALFA_MAX_FILE_BYTES));
 assert.throws(()=>assertAlfaFileSize(0));
 assert.throws(()=>assertAlfaFileSize(ALFA_MAX_FILE_BYTES+1));
 assert.equal(assertAlfaSheetRange(100000,20,0),2000000);
 for(const args of [[100001,1,0],[1,129,0],[1,1,2000000],[0,2,0]])assert.throws(()=>assertAlfaSheetRange(...args));
});
test('large preview windows cover every row and clamp when filters reduce the list',()=>{
 const total=10001,seen=[];
 for(let page=0;page<101;page++){
  const w=importPageWindow(total,page);
  assert.ok(w.end-w.start<=100);
  for(let i=w.start;i<w.end;i++)seen.push(i);
 }
 assert.equal(seen.length,total);assert.equal(new Set(seen).size,total);
 assert.deepEqual(importPageWindow(101,99),{page:1,pages:2,start:100,end:101});
 assert.deepEqual(importPageWindow(0,5),{page:0,pages:1,start:0,end:0});
});
