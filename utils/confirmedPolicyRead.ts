/** One bounded, read-only recovery for a silent initial watch. Never adopt cache
 * or pending local writes. Keep the live listener for subsequent policy changes. */
export const POLICY_FALLBACK_AFTER_MS=3500;
export const POLICY_DEADLINE_MS=14000;
export type PolicySnapshot<T>={metadata:{fromCache:boolean;hasPendingWrites:boolean};data():T|undefined};
export function observeConfirmedPolicy<T>(
 listen:(value:(snapshot:PolicySnapshot<T>)=>void,error:(error:Error)=>void)=>()=>void,
 read:()=>Promise<PolicySnapshot<T>>,
 onValue:(snapshot:PolicySnapshot<T>)=>void,
 onError:(error:Error)=>void,
 onInitialPending:(pending:boolean)=>void=()=>{},
 timers:{setTimeout:(fn:()=>void,delay:number)=>ReturnType<typeof setTimeout>;clearTimeout:(id:ReturnType<typeof setTimeout>)=>void}={setTimeout:(fn,delay)=>setTimeout(fn,delay),clearTimeout:id=>clearTimeout(id)}
):()=>void{
 let active=true,confirmed=false,pending=false,terminal=false,reported=false;
 let fallbackTimer:ReturnType<typeof setTimeout>|undefined,deadlineTimer:ReturnType<typeof setTimeout>|undefined;
 const clear=()=>{if(fallbackTimer!==undefined)timers.clearTimeout(fallbackTimer);if(deadlineTimer!==undefined)timers.clearTimeout(deadlineTimer);};
 const fail=(error:Error)=>{if(!active||reported)return;reported=true;onError(error);};
 const accept=(snapshot:PolicySnapshot<T>,source:'watch'|'server')=>{
  if(!active||source==='server'&&(confirmed||terminal||pending))return;
  if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){
   if(source==='watch'){pending=snapshot.metadata.hasPendingWrites;onInitialPending(pending);}
   return;
  }
  confirmed=true;pending=false;reported=false;onInitialPending(false);clear();onValue(snapshot);
 };
 fallbackTimer=timers.setTimeout(()=>{
  if(!active||confirmed||terminal||pending)return;
  void read().then(snapshot=>accept(snapshot,'server'),error=>{
   if(!active||confirmed||terminal||pending)return;
   const code=String((error as {code?:unknown})?.code??'');
   if(code==='permission-denied'||code==='unauthenticated'||code==='resource-exhausted')fail(error instanceof Error?error:new Error(String(error)));
  });
 },POLICY_FALLBACK_AFTER_MS);
 deadlineTimer=timers.setTimeout(()=>{
  if(!active||confirmed||terminal||pending)return;
  fail(Object.assign(new Error('Режим семейного бюджета не подтверждён сервером вовремя'),{code:'deadline-exceeded'}));
 },POLICY_DEADLINE_MS);
 const stop=listen(snapshot=>accept(snapshot,'watch'),error=>{if(!active)return;terminal=true;clear();onInitialPending(false);reported=false;fail(error);});
 return ()=>{active=false;clear();stop();};
}
