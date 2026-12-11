import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildAlfaPreview} from '../utils/alfaPreview.ts';
const id=n=>'alfa_'+String(n).padStart(40,'0');
const row=(n,fields={})=>({id:id(n),memberId:'m',date:'2026-12-01T11:00:00',type:'expense',amount:100,category:'food',note:'Shop '+n,...fields});
test('preview separates exact duplicates, queued rows, uncertain and internal transfers',()=>{
 const auto={uid:'u',rule:{familyId:'f',accountHash:'a'.repeat(64),accountSuffix:'1234',scope:'personal'}};
 const input=[row(1),row(2),row(3),row(4,{rawNote:'Между своими счетами',category:'transfer',savingsAccountScope:'personal'}),row(5,{rawNote:'Между своими счетами',category:'savings'})];
 const before=JSON.stringify(input);
 const plan=buildAlfaPreview(input,[row(1)],[row(2)],[{id:'food',transactionType:'expense'}],'m',auto);
 assert.deepEqual(plan.map(x=>x.kind),['duplicate','queued','new','transfer','review']);
 assert.equal(JSON.stringify(input),before);
 assert.deepEqual(buildAlfaPreview([],[],[],[],'m'),[]);
});
test('single-file installer embeds exactly the reviewed agent and never downloads code',()=>{
 const setup=readFileSync(new URL('../public/Budget-AlfaSync-Setup.cmd',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const original=readFileSync(new URL('../scripts/windows/AlfaSyncAgent.ps1',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const [launcher,payload]=setup.split('\n### BUDGET_AGENT_PAYLOAD ###\n');
 assert.equal(payload.trimEnd(),original.trimEnd());
 assert.match(launcher,/exit \/b/);
 assert.doesNotMatch(launcher,/Invoke-WebRequest|Invoke-RestMethod|curl|irm\s/i);
 assert.match(launcher,/-File \$temp -Install/);
});
