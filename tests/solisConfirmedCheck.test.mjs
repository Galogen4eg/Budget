import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindSolisConfirmedCheck} from '../utils/solisConfirmedCheck.ts';

function controller(selected=true,allow=true){
  const node=new EventTarget();let owned=allow,completions=0,visible=true;
  const cleanup=bindSolisConfirmedCheck(node,selected,()=>owned,()=>{if(owned){completions++;owned=false;}},()=>visible);
  return {node,cleanup,stale(){owned=false},hide(){visible=false},count:()=>completions,
    emit(type,name){const e=new Event('animation'+type);Object.defineProperty(e,'animationName',{value:name});node.dispatchEvent(e);}};
}
for(const selected of [true,false])test('confirmed '+(selected?'check':'uncheck')+' releases only on the owned spring',()=>{
 const name=selected?'solis-check-on':'solis-check-off',wrong=selected?'solis-check-off':'solis-check-on',a=controller(selected);
 a.emit('end',name);a.emit('start',wrong);a.emit('end',wrong);assert.equal(a.count(),0);
 a.emit('start',name);a.emit('end','warm-shopping-check-draw');assert.equal(a.count(),0);
 a.emit('end',name);assert.equal(a.count(),1);a.emit('end',name);assert.equal(a.count(),1);a.cleanup();
});
test('native interrupt settles owned row; stale row or foreign animation cannot settle newer intent',()=>{
 for(const stale of [false,true]){const a=controller();a.emit('start','solis-check-on');a.emit('cancel','solis-check-off');assert.equal(a.count(),0);
 if(stale)a.stale();a.emit('cancel','solis-check-on');assert.equal(a.count(),stale?0:1);a.cleanup();}
});
test('detaching a confirmed mark finishes it without a fabricated visual pulse',async()=>{
 const a=controller();a.hide();a.cleanup();await new Promise(queueMicrotask);assert.equal(a.count(),1);
 const b=controller(false,false);b.hide();b.cleanup();await new Promise(queueMicrotask);assert.equal(b.count(),0);
});
test('SOLIS checkbox uses reference geometry; established checked state, OS and chosen reduced modes never replay',()=>{
 const css=readFileSync('components/solisConfirmedCheck.css','utf8');
 assert.match(css,/\[data-solis-check=on\]\{transform:scale\(1\.06\)/);
 assert.match(css,/@media \(prefers-reduced-motion:no-preference\)/);assert.match(css,/html:not\(\[data-warm-reduced-motion=true\]\) \[data-solis-check\]\[data-solis-check-moving=true\]/);
 assert.match(css,/transition:background-color \.2s ease,border-color \.2s ease/);
 assert.match(css,/260ms;animation-timing-function:cubic-bezier\(\.22,1\.32,\.36,1\)/);
 assert.doesNotMatch(css,/scale\(\.86\)|stroke-dashoffset/);
});
