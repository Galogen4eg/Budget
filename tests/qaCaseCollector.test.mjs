import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createQaCollector} from './qaCaseCollector.mjs';

test('collects independent failures, captures evidence, runs later cases and rejects at the end',async()=>{
 const qa=createQaCollector('test',{log:()=>{}}),seen=[];
 assert.equal(await qa.run('first',()=>{seen.push(1);throw Error('first defect');},()=>['first.png']),false);
 assert.equal(await qa.run('second',()=>{seen.push(2);}),true);
 assert.equal(await qa.run('third',()=>{seen.push(3);throw Error('third defect');},()=>{throw Error('capture failed');}),false);
 qa.block('dependent','missing prerequisite');
 assert.deepEqual(seen,[1,2,3]);
 assert.deepEqual(qa.results.map(r=>r.status),['FAIL','PASS','FAIL','BLOCKED']);
 assert.equal(qa.results[0].error,'first defect');
 assert.deepEqual(qa.results[0].evidence,['first.png']);
 assert.equal(qa.results[2].captureError,'capture failed');
 const dir=await mkdtemp(join(tmpdir(),'budget-qa-'));
 await qa.write(dir);
 const report=JSON.parse(await readFile(join(dir,'qa-results.json'),'utf8'));
 assert.equal(report.failed,2);assert.equal(report.blocked,1);assert.equal(report.passed,1);
 assert.throws(()=>qa.assertPassed(),/first, third, dependent/);
});
test('all successful cases pass; empty collector cannot pass',async()=>{
 const qa=createQaCollector('test',{log:()=>{}});
 assert.throws(()=>qa.assertPassed(),/No cases/);
 await qa.run('ok',()=>{});qa.assertPassed();
});
