// The row may regroup only after the actual mounted, acknowledged mark finishes.
// Neither a descendant animation nor an unrelated/browser-stale event owns it.
export function bindSolisConfirmedCheck(node:HTMLElement, checked:boolean,
  claim:()=>boolean, finish:()=>void, stillVisible:()=>boolean) {
  const name=checked?'solis-check-on':'solis-check-off';
  const ours=(event:AnimationEvent)=>event.target===node&&event.animationName===name;
  let owned=claim(),started=false;
  const start=(event:AnimationEvent)=>{if(ours(event)&&claim()){owned=true;started=true;}};
  const end=(event:AnimationEvent)=>{if(owned&&started&&ours(event))finish();};
  const cancel=(event:AnimationEvent)=>{if(owned&&ours(event))finish();};
  node.addEventListener('animationstart',start);
  node.addEventListener('animationend',end);
  node.addEventListener('animationcancel',cancel);
  return ()=>{
    node.removeEventListener('animationstart',start);node.removeEventListener('animationend',end);node.removeEventListener('animationcancel',cancel);
    if(owned)queueMicrotask(()=>{if(!stillVisible())finish();});
  };
}
