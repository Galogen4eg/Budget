import assert from 'node:assert/strict';
const owners={
 overview:'[data-testid="overview-scroll-container"]',
 budget:'[data-terra-layout]',
 plans:'[data-testid="plans-scroll-container"]',
 shopping:'[data-testid="shopping-scroll-container"]',
 chat:'[data-testid="chat-messages-scroll-container"]',
 services:'[data-testid="services-scroll-container"]'
};
export function scrollEvidenceIssues(state){
 if(!state||!Number.isFinite(state.top)||!Number.isFinite(state.max)||!Number.isFinite(state.clientHeight)||state.clientHeight<=0||state.max<0||!['top','latest'].includes(state.position))return ['missing/invalid scroll evidence'];
 const expected=state.position==='latest'?state.max:0;
 return Math.abs(state.top-expected)>2?['wrong initial scroll position']:[];
}
export async function readFirstScreen(owner,position){
 return owner.evaluate((el,position)=>{const r=el.getBoundingClientRect();return {position,top:el.scrollTop,max:Math.max(0,el.scrollHeight-el.clientHeight),clientHeight:el.clientHeight,owner:el.getAttribute('data-testid')||el.getAttribute('data-terra-layout'),rect:{x:r.x,y:r.y,w:r.width,h:r.height}};},position);
}
export async function prepareFirstScreen(panel,section){
 assert.ok(owners[section],'unknown screen owner '+section);
 const candidates=panel.locator(owners[section]).filter({visible:true});
 assert.equal(await candidates.count(),1,section+' ambiguous/missing scroll owner');
 const owner=candidates.first(),position=section==='chat'?'latest':'top';
 await owner.evaluate(async(el,position)=>{
  await document.fonts.ready;
  el.scrollTop=position==='latest'?el.scrollHeight:0;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 },position);
 const evidence=await readFirstScreen(owner,position);
 assert.deepEqual(scrollEvidenceIssues(evidence),[],section+' '+JSON.stringify(evidence));
 return {owner,position,evidence};
}
