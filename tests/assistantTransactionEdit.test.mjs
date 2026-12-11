import test from 'node:test';
import assert from 'node:assert/strict';
import {planAssistantEdit,validateAssistantEdit,assertAssistantEditUnchanged} from '../utils/assistantTransactionEdit.ts';
import {readFileSync} from 'node:fs';
const row={id:'a',memberId:'me',date:'2026-12-11',amount:120.50,type:'expense',category:'food',note:'Магнит',rawNote:'MAGNIT'};
const cats=[{id:'food',transactionType:'expense'},{id:'other',transactionType:'expense'},{id:'savings',transactionType:'expense'},{id:'salary',transactionType:'income'}];
const edit={match:{date:'2026-12-11',amount:120.50,type:'expense',term:'магнит'},patch:{category:'other',note:'Продукты'}};
test('exact own metadata edit preserves bank identity and financial fields',()=>{
 const p=planAssistantEdit(edit,[row],cats,'me');
 const after=validateAssistantEdit(p.before,p.patch,cats,'me');
 assert.deepEqual(after,{...row,category:'other',note:'Продукты'});
 assert.equal(row.note,'Магнит');
});
test('ambiguous, stale, cross-owner, linked, savings, wrong direction and amount changes rejected',()=>{
 for(const rows of [[row,{...row,id:'b'}],[{...row,memberId:'other'}],[{...row,linkedGoalId:'goal'}],[{...row,linkedExpenseId:'bill'}]])assert.throws(()=>planAssistantEdit(edit,rows,cats,'me'));
 for(const patch of [{amount:200},{date:'2026-01-01'},{rawNote:'modified'},{category:'salary'},{category:'savings'},{note:'накопительный счет'}])assert.throws(()=>planAssistantEdit({...edit,patch},[row],cats,'me'));
 assert.throws(()=>assertAssistantEditUnchanged(row,{...row,note:'changed'}));
});
test('assistant reconciliation reuses the established statement flow, not an AI deletion endpoint',()=>{
 const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),chat=readFileSync(new URL('../components/AIChat.tsx',import.meta.url),'utf8'),modal=readFileSync(new URL('../components/DuplicatesModal.tsx',import.meta.url),'utf8');
 assert.match(app,/reconciliationOnly=\{assistantReconciliation\}/);
 assert.match(app,/commitAlfaReconcile\(session\.fid/);
 assert.match(modal,/reconciliation&&!reconciliationOnly&&<button/);
 assert.match(chat,/onConfirm=\{async\(\)=>\{[\s\S]*await commitAssistantEdit/);
});

test('category edits follow the shared direction and subcategory rules',()=>{
 const catalog=[...cats,{id:'child',label:'Подкатегория',parentId:'food'},{id:'bonus',label:'Премия',parentId:'salary'}];
 const child=validateAssistantEdit(row,{category:'child'},catalog,'me');
 assert.equal(child.subcategory,'Подкатегория');
 const top=validateAssistantEdit(child,{category:'other'},catalog,'me');
 assert.equal('subcategory' in top,false);
 assert.throws(()=>validateAssistantEdit(row,{category:'bonus'},catalog,'me'));
 assert.throws(()=>validateAssistantEdit(row,{category:'transfer'},[...catalog,{id:'transfer'}],'me'));
});
