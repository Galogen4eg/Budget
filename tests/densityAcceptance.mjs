import assert from 'node:assert/strict';
// Density checks measure semantic geometry, not the percentage of colored pixels.
// Intentional space in charts, touch targets, long content and empty states is not waste.
export function overviewDensityIssues(m){
 const issues=[];
 if(m.width>=1040&&m.current){
  if(m.zones.length!==3||m.zones.some((z,i)=>i>0&&(Math.abs(z.top-m.zones[0].top)>1||z.left<m.zones[i-1].right-1)))issues.push('wide current-month summary must use one row of three independent zones');
  if(m.headings.length!==3||Math.max(...m.headings)-Math.min(...m.headings)>1)issues.push('summary headings not aligned');
  if(m.zones.length===3&&m.height>Math.max(...m.zones.map(z=>z.height))+2)issues.push('unused vertical space below summary zones');
 }
 if(m.width>=1040&&m.moneyRows.some(r=>r.width>402||r.gap>300))issues.push('amounts unnecessarily detached from labels');
 if(m.moneyRows.some(r=>r.gap < -1&&r.sameLine))issues.push('label overlaps value');
 return issues;
}
export async function measureOverviewDensity(summary){
 return summary.evaluate(el=>{
  const rect=x=>{const r=x.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  const textRect=x=>{const range=document.createRange();range.selectNodeContents(x);return range.getBoundingClientRect();};
  const zones=[...el.querySelectorAll('[data-overview-summary-zone]')].map(rect);
  const headings=[...el.querySelectorAll('[data-overview-summary-heading]')].map(e=>e.getBoundingClientRect().top);
  const pairs=[...el.querySelectorAll('.terra-overview-money-pair>div,.terra-overview-month-result,.terra-daily-pair>div')].map(row=>{
   const label=row.querySelector('dt,span'),value=row.querySelector('dd,strong');
   if(!label||!value)return null;
   const a=textRect(label),b=textRect(value);
   return {width:row.getBoundingClientRect().width,gap:b.left-a.right,sameLine:Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1};
  }).filter(Boolean);
  return {width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,current:el.dataset.currentPeriod==='true',zones,headings,moneyRows:pairs};
 });
}
export async function assertOverviewDensity(summary,label){
 const m=await measureOverviewDensity(summary),issues=overviewDensityIssues(m);
 console.log('DENSITY OVERVIEW '+label+' '+JSON.stringify({m,issues}));
 assert.equal(issues.length,0,label+' '+issues.join('; '));
 return m;
}
export function dayDensityIssues(m){
 const issues=[];
 if(!m.mobile&&m.width>577)issues.push('day dialog too wide');
 if(m.rows.some(r=>r.height-r.content>17.1))issues.push('transaction row has excess vertical space');
 if(m.guideGap!==null&&(m.guideGap>12||m.guideGap < -1))issues.push('daily guide label/value separated');
 if(m.rows.length&&m.visibleRows<1)issues.push('no complete transaction row visible initially');
 return issues;
}
export async function measureDayDensity(dialog,mobile){
 return dialog.evaluate((el,mobile)=>{
  const box=e=>e.getBoundingClientRect();
  const body=el.querySelector('[data-terra-dialog-body]'),bodyRect=box(body);
  const rows=[...el.querySelectorAll('[data-terra-transaction-row]')].map(e=>{
   const r=box(e),icon=box(e.querySelector('[data-terra-transaction-icon]')),title=box(e.querySelector('[data-terra-transaction-title]')),meta=box(e.querySelector('[data-terra-transaction-meta]')),amount=box(e.querySelector('[data-terra-transaction-amount]'));
   return {height:r.height,content:Math.max(icon.height,meta.bottom-title.top,amount.height),visible:r.top>=bodyRect.top-1&&r.bottom<=bodyRect.bottom+1};
  });
  const guide=el.querySelector('[data-testid="day-detail-guide"]');
  let guideGap=null;
  if(guide){const a=box(guide.querySelector('dt')),b=box(guide.querySelector('dd'));if(Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)guideGap=b.left-a.right;}
  return {mobile,width:box(el).width,height:box(el).height,summaryHeight:box(el.querySelector('.terra-day-metrics')).height,bodyHeight:bodyRect.height,visibleRows:rows.filter(r=>r.visible).length,rows,guideGap};
 },mobile);
}
