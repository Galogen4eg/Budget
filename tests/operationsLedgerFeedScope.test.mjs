import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerFeedRows,ledgerFeedFiltered} from '../utils/budgetHistory.ts';
const categories=[{id:'food',label:'Еда'}],members=[{id:'a',name:'Аня'},{id:'b',name:'Борис'}];
const shape={category:'food',date:'2027-01-02',type:'expense',memberId:'a',note:'Заказ'};
const rows=[{...shape,id:'a2'},{...shape,id:'a1'},{...shape,id:'other',memberId:'b'},{...shape,id:'x',note:'Такси'}];
const scoped={memberId:'a',type:'expense',query:'зака',categoryId:'food',selectedDate:null};
test('expanded operations only consume authorized live rows matching every source filter, in stable order',()=>{
 assert.deepEqual(ledgerFeedRows(rows,scoped,categories,members).map(r=>r.id),['a1','a2']);
 assert.deepEqual(ledgerFeedRows([rows[2]],scoped,categories,members),[]);
 assert.deepEqual(ledgerFeedRows(rows,{...scoped,memberId:'solis-unavailable'},categories,members),[]);
 assert.deepEqual(ledgerFeedRows(rows.map(r=>({...r,category:'other'})),scoped,categories,members),[]);
 assert.equal(rows[0].id,'a2');
});
test('unfiltered scope is distinct from an empty, dated or type-specific result',()=>{
 const broad={memberId:'all',type:'all',query:'',categoryId:null,selectedDate:null};
 assert.equal(ledgerFeedFiltered(broad),false);
 for(const narrowed of [scoped,{...broad,query:'nothing'},{...broad,type:'transfer'},{...broad,selectedDate:new Date(2027,0,2)}])assert.equal(ledgerFeedFiltered(narrowed),true);
 assert.deepEqual(ledgerFeedRows(rows,{...broad,type:'transfer'},categories,members),[]);
});
