import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('editor preserves empty time and reminder absence and passes an opening snapshot to writes',()=>{
 const editor=read('components/EventModal.tsx');
 assert.match(editor,/event\?\.time \?\? prefill\?\.time/);
 assert.match(editor,/event \? \(event.reminders\|\|\[\]\) : \[60\]/);
 assert.match(editor,/await onSave\(data,baseSeries\)/);
 assert.match(editor,/await onDelete\(event.id,editScope,baseSeries\)/);
 for(const path of ['components/FamilyPlans.tsx','App.tsx']){
  const source=read(path);
  assert.match(source,/expected===undefined\?/);
  assert.match(source,/expected\?:FamilyEvent\|null/);
 }
 assert.match(read('App.tsx'),/await handleSaveEvent\(e,expected\)/);
 assert.match(read('App.tsx'),/await handleDeleteEvent\(id,scope,expected\)/);
});
test('conflict resolver routes changes through event editor rather than committing unverified mutations',()=>{
 const resolver=read('components/ConflictResolverModal.tsx');
 assert.match(resolver,/eventOverlap\(eventA,eventB\)/);
 assert.match(resolver,/onOpenEvent\(event\)/);
 assert.doesNotMatch(resolver,/onUpdateEvent|handleApply/);
});
