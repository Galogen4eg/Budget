import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('reference modal channels remain independent and cannot publish an obsolete exit',()=>{
 const s=read('hooks/useSolisModalMotion.ts');
 assert.match(s,/ease:\[number,number,number,number\]=\[\.25,\.1,\.25,1\]/);
 assert.match(s,/spring:\[number,number,number,number\]=\[\.22,1\.32,\.36,1\]/);
 assert.match(s,/solisDialogPanelTransition=\{duration:\.36,ease:spring,opacity:\{duration:\.22,ease\}\}/);
 assert.match(s,/solisDialogScrimTransition=\{duration:\.26,ease\}/);
 assert.match(s,/closedPose=\{opacity:0,scale:\.94,y:14\}/);
 assert.match(s,/if\(reduced\).*finish\(\)/);
 assert.match(s,/token!==generation.current/);
});
test('goal and reserve use a new editable visit after interruption, immediately scrub inactive contents, and expose no inactive focus target',()=>{
 for(const [name,v] of [['GoalModal','present'],['ReserveDetailsModal','active']]){
  const s=read('components/'+name+'.tsx');
  assert.match(s,/useSolisModalMotion\(/);
  assert.ok(s.includes(`role={${v}?'dialog':undefined}`));assert.ok(s.includes(`{...(!${v}?{inert:''}:{})}`));assert.ok(s.includes(`{${v}&&<><TerraDialogHeader>`));
  assert.ok(s.includes(`<SolisModalVisit>{phase=><${name}Contents`));
 }
 const visit=read('components/SolisModalVisit.tsx');
 assert.match(visit,/usePresence\(\)/);assert.match(visit,/PresenceContext.Provider value=\{null\}/);
 assert.match(visit,/visit.key\+\(open\?1:0\)/);
 assert.match(read('components/TerraOverview.tsx'),/<AnimatePresence>\{catalogReady&&isReserveModalOpen && \(/);
});
