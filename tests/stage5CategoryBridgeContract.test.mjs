import test from 'node:test';
import assert from 'node:assert/strict';
import {stage5ProbeArguments} from './stage5CategoryPersistenceBrowser.mjs';

test('Stage5 Auth fixture adapter passes exact CAS tuples, bundle/read positional arguments',()=>{
 const captured=[];
 const production=(...args)=>captured.push(args);
 // Mirror the real fixture bridge shapes, not a network/write success.
 const bridge={categoryLimit:args=>production(...args),categoryDelete:args=>production(...args),
  categoryBundle:(family,rows)=>production(family,rows),categoryLimitRead:(family,uid)=>production(family,uid)};
 const cases=[
  ['categoryLimit',['cat-family','qa-owner','a','family','shared','qa.parent',{exists:true,value:100.25},111.37]],
  ['categoryDelete',['cat-family','qa-owner','a',{id:'qa.parent'}]],
  ['categoryBundle',['cat-family',[{id:'qa.parent'},{id:'qa.child',parentId:'qa.parent'}]]],
  ['categoryLimitRead',['cat-family','qa-owner']]
 ];
 for(const [method,args] of cases)bridge[method](...stage5ProbeArguments(method,args));
 assert.deepEqual(captured,cases.map(([,args])=>args));
});
