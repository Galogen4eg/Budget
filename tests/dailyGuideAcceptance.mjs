import assert from 'node:assert/strict';
import {assertDailyPairGeometry} from './densityAcceptance.mjs';
const normalize=text=>String(text??'').replace(/\s+/gu,' ').trim();
function kopecks(text){
 const value=normalize(text).replace(/ /g,'');
 const match=value.match(/^([−-]?)(\d+)(?:,(\d{1,2}))?₽$/u);
 if(!match)return null;
 const result=Number(match[2])*100+Number((match[3]??'').padEnd(2,'0'));
 return Number.isSafeInteger(result)?(match[1]?-result:result):null;
}
/** Independent expected accessible announcement from actual displayed guide/spend.
 * Do not turn unavailable or masked text into 0, and do not invent a percentage
 * for a known zero allowance. A positive expense against zero is real excess. */
export function dailyGuideExpectation(guideText,spentText){
 const g=normalize(guideText),s=normalize(spentText),guide=kopecks(g),spent=kopecks(s);
 if(guide===null||spent===null){
  if(/^•+$/u.test(g)&&/^•+$/u.test(s))return {kind:'private',guide:null,spent:null,progress:false,over:false,amount:null};
  if(g==='—'&&s==='—')return {kind:'unknown',guide:null,spent:null,progress:false,over:false,amount:null};
  throw Error('Invalid or mixed daily facts: '+JSON.stringify([g,s]));
 }
 if(guide<0||spent<0)throw Error('Negative daily facts');
 const over=spent>guide;
 return {kind:guide===0?'zero':'known',guide,spent,progress:guide>0,over,amount:guide===0&&!over?null:Math.abs(guide-spent)};
}
export function dailyGuideAnnouncementIssues(expected,statusText){
 const status=normalize(statusText),issues=[];
 if(expected.amount===null){
  const restricted=expected.kind==='unknown'||expected.kind==='private';
  if(status!==''&&!(restricted&&status==='Дневной ориентир: Ориентир недоступен в личном режиме.'))issues.push('Unavailable/masked/unused zero allowance must not announce an amount');
 }else{
  const prefix=expected.over?'Дневной ориентир: Превышение: ':'Дневной ориентир: Осталось ';
  if(!status.startsWith(prefix)||kopecks(status.slice(prefix.length))!==expected.amount)issues.push('Incorrect daily threshold or exact kopeck amount');
 }
 return issues;
}
export async function assertDailyGuidePresentation(daily,label){
 const facts=daily.locator('dl dd');assert.equal(await facts.count(),2,label+' exact guide facts');
 const expected=dailyGuideExpectation(...await facts.allTextContents());
 const live=daily.getByTestId('overview-daily-live-status');assert.equal(await live.count(),1,label+' unique daily live status');assert.equal(await live.getAttribute('role'),'status');assert.equal(await live.getAttribute('aria-atomic'),'true');
 assert.deepEqual(dailyGuideAnnouncementIssues(expected,await live.textContent()),[],label+' '+JSON.stringify({expected,status:await live.textContent()}));
 const progress=daily.getByRole('progressbar');assert.equal(await progress.count(),Number(expected.progress),label+' exact daily progress availability');
 if(expected.progress){
  assert.equal(await progress.getAttribute('aria-valuemin'),'0');assert.equal(await progress.getAttribute('aria-valuemax'),'100');
  const actual=Number(await progress.getAttribute('aria-valuenow'));assert.ok(Number.isFinite(actual)&&Math.abs(actual-Math.min(100,expected.spent/expected.guide*100))<.001,label+' actual capped usage');assert.match(await progress.getAttribute('aria-valuetext'),/использовано$/);
 }
 const basis=daily.getByTestId('overview-guide-basis'),factual=daily.getByTestId('overview-today-factual');
 assert.equal(await basis.count(),Number(expected.kind==='known'||expected.kind==='zero'),label+' explain only confirmed morning guide');
 assert.equal(await factual.count(),Number(expected.kind!=='private'),label+' factual total available without exposing private data');
 const zero=daily.getByText('Утренний ориентир равен нулю. Текущий доступный остаток показан отдельно.',{exact:true});assert.equal(await zero.count(),Number(expected.kind==='zero'),label+' distinguish zero from unavailable');
 assert.equal(await daily.getByRole('button',{name:'Настройки бюджета',exact:true}).count(),Number(expected.over),label+' genuine excess action');
 if(expected.kind==='known'&&expected.spent===0){
  // The screen-reader-only morning number is intentionally represented by the
  // exact visible remaining amount; the other real metric retains full rails.
  const pair=await daily.locator('dl').evaluate(el=>({firstHidden:el.children[0].classList.contains('sr-only'),secondHidden:el.children[1].classList.contains('sr-only'),width:el.clientWidth,secondOverflow:el.children[1].scrollWidth-el.children[1].clientWidth,secondWidth:el.children[1].getBoundingClientRect().width}));
  assert.equal(pair.firstHidden,true,label+' intentional nonduplicated guide');assert.equal(pair.secondHidden,false);assert.ok(pair.secondWidth>0&&pair.secondWidth<=pair.width+1&&pair.secondOverflow<=1,label+' visible daily row clips');
 }else await assertDailyPairGeometry(daily.locator('dl'),label);
 return expected;
}
