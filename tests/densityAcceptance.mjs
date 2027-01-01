import assert from 'node:assert/strict';
// Density checks measure semantic geometry, not the percentage of colored pixels.
// Intentional space in charts, touch targets, long content and empty states is not waste.
export function overviewDensityIssues(m){
 const issues=[];
 if(m.layout==='solis'){
  const {hero,period,lead,split,globalHeaderCount,monthControls,scopeButtons,scopeSelected,contextOverlap,current,todayVisible,reservePeriodMatches,moneyRows}=m;
  if(globalHeaderCount!==1||monthControls!==1||!m.toolLabelsValid)issues.push('one global SOLIS header and one actual month control required');
  if(scopeButtons!==(m.expectScope?2:0)||(scopeButtons===2&&scopeSelected!==1)||contextOverlap||(m.independent&& !m.scopeSemanticsValid))issues.push('scope controls missing, duplicated or overlapping selected period');
  if(!hero||!period||!lead)issues.push('missing actual funds hero or period surface');
  if(!m.heroHeading||!m.periodHeading||!m.amountVisible||!m.headingGeometry||!m.fundsContentFits)issues.push('primary financial heading or amount missing');
  if(current!==todayVisible||(m.independent&&(m.todayCount!==(current?1:0)||current&&!m.todayInPeriod||!m.todayScopeValid)))issues.push('daily metrics must belong to current funds scope, not archive');
  if(!reservePeriodMatches)issues.push('reserve lacks the selected month accessible label');
  if(m.overflows.some(n=>n>2))issues.push('financial surface or visible amount clipped horizontally');
  if(m.headerHitIssues.length||m.headerOverlaps.length)issues.push('global header contains obstructed or overlapping real controls');
  if(m.controlSizes.some(r=>r.width<43.999||r.height<43.999))issues.push('global financial control target too small');
  if(hero&&period&&lead){
   if(split){
    const gap=period.left-hero.right,usable=lead.width-20;
    if(Math.abs(gap-20)>2||Math.abs(hero.top-period.top)>2||(!m.independent&&Math.abs(hero.bottom-period.bottom)>2)||(m.independent&&(!Number.isFinite(lead.bottom)||Math.abs(lead.bottom-Math.max(hero.bottom,period.bottom))>2)))issues.push('SOLIS lead cards must align at the actual 20px gap');
    if(Math.abs(hero.left-lead.left)>2||Math.abs(period.right-lead.right)>2||Math.abs(hero.width-usable*7/12)>2||Math.abs(period.width-usable*5/12)>2)issues.push('SOLIS lead must use its reference 7:5 rails');
   }else{
    const gap=period.top-hero.bottom;
    if(gap < -1||(m.adjacent&&gap>22))issues.push('stacked funds and period surfaces overlap or have excess separation');
    if(Math.abs(hero.left-period.left)>2||Math.abs(hero.right-period.right)>2)issues.push('stacked SOLIS financial surfaces do not share rails');
   }
  }
  const wideRows=moneyRows.filter(r=>r.wideMonth);
  const wideLabels=['Доходы за месяц','Расходы за месяц','Результат месяца'];
  const intentionalWide=m.expectWideMonthlyRows===true&&wideRows.length===3&&wideRows.every((r,i)=>r.label===wideLabels[i]&&r.value&&r.sameLine&&r.aligned&&r.row&&r.group&&Math.abs(r.row.left-r.group.left)<=1&&Math.abs(r.row.right-r.group.right)<=1&&(!i||r.row.top>=wideRows[i-1].row.bottom-1)&&Math.abs(r.group.left-wideRows[0].group.left)<=1&&Math.abs(r.group.right-wideRows[0].group.right)<=1);
  if(m.expectWideMonthlyRows===true&&!intentionalWide)issues.push('known wide monthly totals must retain three aligned real rows');
  if(moneyRows.some(r=>r.sameLine&&r.gap>300&&!(intentionalWide&&r.wideMonth)&&!(m.independent&&r.fullWidthResult&&r.aligned)))issues.push('amounts unnecessarily detached from labels');
  if(moneyRows.some(r=>r.sameLine&&r.gap < -1))issues.push('label overlaps value');
  return issues;
 }
 const mobilePeriodFirst=m.layout==='warm-mobile-period-first';
 const [balance,period]=mobilePeriodFirst?[m.zones[1],m.zones[0]]:m.zones;
 if(m.zones.length!==2||balance?.role!=='balance'||period?.role!=='period')issues.push('funds and monthly statistics must be two distinct zones');
 if(m.monthPickerZone!=='period')issues.push('month control outside selected-period statistics');
 if(m.scopeZone!==null&&m.scopeZone!=='period')issues.push('operations scope outside selected-period statistics');
 if(m.todayZone!==(m.current?'balance':null))issues.push('daily metrics outside funds scope or visible in archive');
 if(!m.reservePeriodVisible)issues.push('reserve lacks selected-month label');
 if(balance&&period){
  if(m.layout==='split-a-plus'||m.layout==='split-a'&&(m.containerWidth??m.width)>=880){
   const gap=period.left-balance.right,usable=m.width-gap;
   if(gap<22||gap>26||Math.abs(balance.top-period.top)>2)issues.push('split funds and analytics must align without overlap');
   if(Math.abs(balance.width+period.width+gap-m.width)>2||Math.abs(balance.width-usable*(m.heritage ? .46 : .4))>2)
     issues.push(m.heritage?'Heritage requires 46/54 content rails':'split layout must use the available 40/60 content rails');
   if(m.layout==='split-a'&&m.height>Math.max(balance.height,period.height)+2)issues.push('unused vertical space outside split zones');
   if(m.balanceContentHeight!==undefined&&balance.height>m.balanceContentHeight+34)issues.push('funds card is stretched beyond its content');
  }else{
   const gap=mobilePeriodFirst?balance.top-period.bottom:period.top-balance.bottom;
   if(gap < -1||gap>16)issues.push('financial bands overlap or have excessive separation');
   if(Math.abs(balance.left-period.left)>1||Math.abs(balance.right-period.right)>1||Math.abs(balance.width-m.width)>2||Math.abs(period.width-m.width)>2)issues.push('funds and period bands do not share the content rails');
   if(m.layout!=='stack-a-plus'&&m.height>balance.height+period.height+Math.max(0,gap)+2)issues.push('unused vertical space outside financial bands');
  }
 }
 if(m.layout==='split-a-plus'||m.layout==='stack-a-plus'){
  const split=m.layout==='split-a-plus',lanes=m.lanes??[];
  if(split!==((m.containerWidth??m.width)>=880))issues.push('layout must match available content width');
  if(lanes.length!==(split?2:1)||lanes[0]?.role!==(split?'funds':'stack')||(split&&lanes[1]?.role!=='analytics'))issues.push('missing independent lanes');
  for(const lane of lanes){
   const children=lane.children;
   if(!children.length||Math.abs(children[0].top-lane.top)>2||Math.abs(children.at(-1).bottom-lane.bottom)>2)issues.push('lane contains unused outer space');
   for(const [i,child] of children.entries()){
    if(Math.abs(child.left-lane.left)>2||Math.abs(child.right-lane.right)>2)issues.push('child outside lane rails');
    if(i&&Math.abs(child.top-children[i-1].bottom-16)>2)issues.push('unused space or overlap between lane blocks');
   }
  }
  if(lanes.length&&m.height>Math.max(...lanes.map(l=>l.height))+2)issues.push('unused space outside lanes');
  if(balance&&lanes[0]&&Math.abs(balance.top-lanes[0].top)>2)issues.push('funds must start its lane');
  if(split&&period&&lanes[1]&&Math.abs(period.top-lanes[1].top)>2)issues.push('period must start its lane');
 }
 if(m.headings.length!==2||m.headings.some((top,i)=>!m.zones[i]||!Number.isFinite(top)||top-m.zones[i].top < -1||top-m.zones[i].top>32))issues.push('primary headings detached from their zones');
 if(m.width>=1040&&m.periodTitleLines!==1)issues.push('monthly heading unnecessarily wraps');
 if(m.moneyRows.some(r=>r.sameLine&&r.gap>300))issues.push('amounts unnecessarily detached from labels');
 if(m.moneyRows.some(r=>r.sameLine&&r.gap < -1))issues.push('label overlaps value');
 return issues;
}
export async function measureOverviewDensity(summary,{expectScope=true}={}){
 return summary.evaluate((el,expectScope)=>{
  const rect=x=>{const r=x.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  const textRect=x=>{const range=document.createRange();range.selectNodeContents(x);return range.getBoundingClientRect();};
  const overview=el.closest('[data-solis-overview]');
  if(overview){
   const shown=x=>Boolean(x?.getClientRects().length&&getComputedStyle(x).visibility!=='hidden'&&!x.closest('[hidden],[inert]'));
   const first=(root,selector)=>[...root.querySelectorAll(selector)].find(shown);
   const headers=[...document.querySelectorAll('[data-solis-header]')].filter(shown),header=headers[0];
   const months=header?[...header.querySelectorAll('button[aria-label^="Выбрать месяц"]')].filter(shown):[];
   const independent=overview.dataset.overviewLayoutPilot==='true';
   const scopes=header?[...header.querySelectorAll('[data-testid^=overview-scope-][role=group]')].filter(shown):[];
   const scope=independent?scopes[0]:header&&first(header,'[role=group][aria-label="Область бюджета"]');
   const scopeButtons=scope?[...scope.querySelectorAll('button')].filter(shown):[];
   const scopeSemanticsValid=!independent||(!expectScope?scopes.length===0:scopes.length===1&&scope.getAttribute('aria-label')==='Операции'&&scopeButtons.length===2&&scopeButtons.every((b,i)=>b.dataset.solisLensTarget===['family','personal'][i]&&b.textContent.trim()===['Семьи','Мои'][i]&&!b.disabled&&['true','false'].includes(b.getAttribute('aria-pressed'))));
   const hero=first(el,'.solis-hero');
   const desktop=innerWidth>=768,grid=first(el,'.solis-lead-grid');
   const trend=first(overview,'.solis-mobile-trend');
   const period=desktop?first(el,'.solis-period'):independent?first(overview,'.solis-mobile-period-pilot'):trend??first(overview,'[data-warm-month-totals]');
   const todayNodes=[...overview.querySelectorAll('[data-testid=overview-daily-desktop],[data-testid=overview-daily-mobile]')].filter(shown);
   const selectedPersonal=scopeButtons.some(b=>b.dataset.solisLensTarget==='personal'&&b.getAttribute('aria-pressed')==='true');
   const todayScopeValid=!independent||!selectedPersonal||overview.dataset.financeView!=='shared-available'||[...overview.querySelectorAll('p')].some(p=>shown(p)&&p.textContent.trim()==='Баланс и дневной ориентир остаются семейными.');
   const lead=grid??el;
   const normalize=x=>String(x??'').replace(/\s+/g,' ').replace(/^\s*·\s*/,'').replace(/\s+г\.?$/u,'').trim().toLocaleLowerCase('ru-RU');
   const monthLabel=normalize(months[0]?.getAttribute('aria-label')?.replace(/^Выбрать месяц:?\s*/u,'')||months[0]?.textContent);
   const reserve=hero?.querySelector('.terra-overview-reserve-period'),reserveLabel=normalize(reserve?.textContent);
   const amount=hero&&first(hero,'.terra-overview-main-amount');
   const accessibleAmount=amount?.querySelector('[data-warm-money-value]');
   const headerButtons=header?[...header.querySelectorAll('button')].filter(shown):[];
   const headerObjects=headerButtons.map(node=>({node,...rect(node)}));
   const headerHitIssues=headerObjects.filter(item=>{if(item.node.disabled||item.node.getAttribute('aria-disabled')==='true')return false;if(item.left< -1||item.right>innerWidth+1||item.top< -1||item.bottom>innerHeight+1)return true;return [[.5,.5],[.2,.2],[.8,.2],[.2,.8],[.8,.8]].some(([x,y])=>{const target=document.elementFromPoint(item.left+item.width*x,item.top+item.height*y);return !target||!item.node.contains(target);});}).map(item=>item.node.getAttribute('aria-label')||item.node.textContent);
   const toolLabels=header?[...header.querySelectorAll('.solis-header-tools button')].filter(shown).map(b=>b.getAttribute('aria-label')):[];
   const toolLabelsValid=toolLabels.length===6&&['AI Ассистент','Звуки интерфейса','Уведомления','Настройки'].every(x=>toolLabels.filter(y=>y===x).length===1)&&toolLabels.filter(x=>['Скрыть суммы','Показать суммы'].includes(x)).length===1&&toolLabels.filter(x=>['Тёмная тема','Светлая тема'].includes(x)).length===1;
   const heroHeading=hero&&first(hero,'[data-overview-summary-heading]'),periodHeading=period&&(first(period,'h2,h3')||first(period,'dt'));
   const attached=(heading,card)=>Boolean(heading&&card&&rect(heading).top-rect(card).top>=-1&&rect(heading).top-rect(card).top<=32);
   const funds=hero&&first(hero,'.terra-overview-funds-core'),fundsBox=funds&&rect(funds),heroBox=hero&&rect(hero);
   const fundsContentFits=Boolean(fundsBox&&heroBox&&fundsBox.top>=heroBox.top-1&&fundsBox.bottom<=heroBox.bottom+1&&fundsBox.left>=heroBox.left-1&&fundsBox.right<=heroBox.right+1);
   const headerOverlaps=[];for(let i=0;i<headerObjects.length;i++)for(let j=i+1;j<headerObjects.length;j++){const a=headerObjects[i],b=headerObjects[j];if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)headerOverlaps.push([a.node.getAttribute('aria-label')||a.node.textContent,b.node.getAttribute('aria-label')||b.node.textContent]);}
   const headerContext=header?.querySelector('.solis-header-context');
   const context=[months[0],scope].filter(Boolean).map(rect);
   const overlap=context.length===2&&Math.min(context[0].right,context[1].right)-Math.max(context[0].left,context[1].left)>1&&Math.min(context[0].bottom,context[1].bottom)-Math.max(context[0].top,context[1].top)>1;
   const soundRows=[...overview.querySelectorAll('.terra-overview-money-pair>div,.terra-overview-month-result,.terra-daily-pair>div,.solis-trend-metrics>div')].filter(shown).flatMap(row=>{
    const label=row.querySelector('dt,span'),value=row.querySelector('dd,strong');if(!shown(label)||!shown(value))return [];
    const a=textRect(label),b=textRect(value),r=rect(row),group=row.closest(independent?'.solis-actual-month .terra-overview-month-group':'.solis-desktop-totals .terra-overview-month-group[data-wide-money=true]');
    const inside=x=>x.left>=r.left-1&&x.right<=r.right+1&&x.top>=r.top-1&&x.bottom<=r.bottom+1;
    return [{gap:b.left-a.right,sameLine:Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1,wideMonth:!!group&&group.dataset.wideMoney==='true',fullWidthResult:!!group&&row.matches('.terra-overview-month-result')&&Math.abs(r.left-rect(group).left)<=1&&Math.abs(r.right-rect(group).right)<=1,label:label.textContent.trim(),value:value.textContent.trim(),row:r,group:group?rect(group):null,aligned:!!group&&row.scrollWidth<=row.clientWidth+1&&getComputedStyle(row).justifyContent==='space-between'&&inside(a)&&inside(b)&&a.right<=b.left+1&&Math.abs(a.left-r.left)<=1&&Math.abs(b.right-r.right)<=1}];
   });
   return {layout:'solis',independent,scopeSemanticsValid,todayCount:todayNodes.length,todayInPeriod:todayNodes.length===1&&Boolean(period?.contains(todayNodes[0])),todayScopeValid,split:innerWidth>=1024,adjacent:independent||desktop||Boolean(trend),hero:hero?rect(hero):null,period:period?rect(period):null,lead:rect(lead),globalHeaderCount:headers.length,toolLabelsValid,expectScope,monthControls:months.length,scopeButtons:scopeButtons.length,scopeSelected:scopeButtons.filter(b=>b.getAttribute('aria-pressed')==='true').length,contextOverlap:overlap,current:el.dataset.currentPeriod==='true',todayVisible:independent?todayNodes.length>0:!!(hero&&first(hero,'[data-testid="overview-daily-desktop"],[data-testid="overview-daily-mobile"]')),reservePeriodMatches:!!reserveLabel&&!!monthLabel&&(monthLabel.includes(reserveLabel)||reserveLabel.includes(monthLabel)),heroHeading:!!heroHeading,periodHeading:!!(periodHeading||period?.getAttribute('aria-label')),headingGeometry:attached(heroHeading,hero)&&attached(periodHeading,period),fundsContentFits,amountVisible:!!amount&&!!accessibleAmount?.textContent?.trim(),overflows:[el,hero,period,header,amount].filter(shown).map(n=>n.scrollWidth-n.clientWidth),headerHitIssues,headerOverlaps,controlSizes:headerButtons.map(rect),moneyRows:soundRows};
  }
  const areas=[...el.querySelectorAll('[data-overview-summary-zone]')];
  const zones=areas.map(e=>({...rect(e),role:e.dataset.overviewSummaryZone}));
  const headings=areas.map(e=>e.querySelector('[data-overview-summary-heading]')?.getBoundingClientRect().top??null);
  const zoneOf=selector=>el.querySelector(selector)?.closest('[data-overview-summary-zone]')?.dataset.overviewSummaryZone??null;
  const title=el.querySelector('[data-overview-summary-zone="period"] [data-overview-summary-heading]');
  const titleRange=document.createRange();if(title)titleRange.selectNodeContents(title);
  const periodTitleLines=title?new Set([...titleRange.getClientRects()].filter(r=>r.width>0).map(r=>Math.round(r.top))).size:0;
  const pairs=[...el.querySelectorAll('.terra-overview-money-pair>div,.terra-overview-month-result,.terra-daily-pair>div')].map(row=>{
   const label=row.querySelector('dt,span'),value=row.querySelector('dd,strong');
   if(!label||!value)return null;
   const a=textRect(label),b=textRect(value);
   return {width:row.getBoundingClientRect().width,gap:b.left-a.right,sameLine:Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1};
  }).filter(Boolean);
  const containerWidth=el.getBoundingClientRect().width;
  const lanes=[...el.querySelectorAll(':scope > [data-overview-lane]')].map(l=>({...rect(l),role:l.dataset.overviewLane,children:[...l.children].map(rect)}));
  return {heritage:!!el.closest('[data-heritage="overview"]'),layout:el.closest('[data-warm-kinetic=foundation]')&&el.closest('[data-terra-layout=mobile]')?'warm-mobile-period-first':el.dataset.overviewLayout,containerWidth,lanes,balanceContentHeight:el.querySelector('.terra-overview-funds-core')?.getBoundingClientRect().height,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,current:el.dataset.currentPeriod==='true',zones,headings,monthPickerZone:zoneOf('[data-testid="overview-month-selector-desktop"],[data-testid="overview-month-selector"]'),scopeZone:zoneOf('[data-testid="overview-scope-desktop"],[data-testid="overview-scope-mobile"]'),todayZone:zoneOf('[data-testid="overview-daily-desktop"],[data-testid="overview-daily-mobile"]'),reservePeriodVisible:!!el.querySelector('.terra-overview-reserve-period')?.getClientRects().length||!![...el.closest('[data-testid=overview-scroll-container]').querySelectorAll('.warm-mobile-account-details .terra-overview-reserve-period')].find(e=>e.getClientRects().length),periodTitleLines,moneyRows:pairs};
 },expectScope);
}
// The R2 ordinary monthly values live in two separate tiles. Measure actual
// text fragments against their own tile, not left edges of unrelated elements.
// Wide values retain the established strict three full-width aligned rows.
export function monthlyTileGeometryIssues(m){
 const issues=[];const rows=m.rows??[],group=m.group;
 if(!group||rows.length!==3||new Set(rows.map(r=>r.role)).size!==3)return ['missing monthly facts'];
 const [income,expense,result]=rows;
 if(rows.map(r=>r.role).join(',')!=='income,expense,result')issues.push('incorrect monthly fact order');
 const inside=(a,b)=>a&&b&&a.width>0&&a.height>0&&a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1;
 const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
 for(const row of rows){
  if(!inside(row.box,group)||row.overflow>2||!row.labels?.length||!row.values?.length||[...(row.labels??[]),...(row.values??[])].some(r=>!inside(r,row.box)))issues.push(row.role+' clipped or missing');
  if(row.labels?.some(a=>row.values?.some(b=>overlap(a,b))))issues.push(row.role+' overlapping value and label');
  if(!row.labelText?.trim()||!row.valueText?.trim())issues.push(row.role+' missing actual text');
 }
 if(m.wide){
  for(const [i,row] of rows.entries()){
   const a=row.labels?.[0],b=row.values?.[0];
   if(row.labels?.length!==1||row.values?.length!==1||!a||!b||Math.abs(row.box.left-group.left)>1||Math.abs(row.box.right-group.right)>1||Math.abs(a.left-row.box.left)>1||Math.abs(b.right-row.box.right)>1||b.left<a.right-1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1||(i>0&&row.box.top<rows[i-1].box.bottom-1))issues.push(row.role+' not an aligned wide full-width row');
  }
 }else if(m.desktop){
  if(Math.abs(income.box.top-expense.box.top)>1||Math.abs(income.box.bottom-expense.box.bottom)>1||expense.box.left<income.box.right+1||Math.abs(income.box.left-group.left)>1||Math.abs(expense.box.right-group.right)>1)issues.push('income/expense tile rails');
  if(result.box.top<Math.max(income.box.bottom,expense.box.bottom)-1||Math.abs(result.box.left-group.left)>1||Math.abs(result.box.right-group.right)>1||result.labels?.length!==1||result.values?.length!==1||result.values[0].left<result.labels[0].right-1||Math.abs(result.values[0].right-result.box.right)>1||Math.min(result.labels[0].bottom,result.values[0].bottom)-Math.max(result.labels[0].top,result.values[0].top)<=1)issues.push('result not a separate horizontally aligned row');
 }else{
  if(overlap(income.box,expense.box)||overlap(income.box,result.box)||overlap(expense.box,result.box)||result.box.top<Math.max(income.box.bottom,expense.box.bottom)-1)issues.push('mobile monthly facts overlap or result displaced');
 }
 return issues;
}
export async function measureMonthlyTileGeometry(group){
 return group.evaluate(el=>{
  const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  const fragments=node=>{if(!node)return [];const range=document.createRange();range.selectNodeContents(node);return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}));};
  const elements=[...el.querySelectorAll('[data-overview-month-money]>div,[data-testid=overview-month-result]')];
  return {desktop:innerWidth>=768,wide:innerWidth>=768&&el.dataset.wideMoney==='true',group:box(el),rows:elements.map((row,i)=>{const label=row.querySelector('dt,span'),value=row.querySelector('dd,strong');return {role:['income','expense','result'][i],box:box(row),overflow:row.scrollWidth-row.clientWidth,labelText:label?.textContent?.trim(),valueText:value?.textContent?.trim(),labels:fragments(label),values:fragments(value)};})};
 });
}
export async function assertMonthlyTileGeometry(group,label){const measured=await measureMonthlyTileGeometry(group);assert.deepEqual(monthlyTileGeometryIssues(measured),[],label+' '+JSON.stringify(measured));return measured;}

export async function assertOverviewDensity(summary,label,{expectWideMonthlyRows=false}={}){
 const m=await measureOverviewDensity(summary);m.expectWideMonthlyRows=expectWideMonthlyRows;const issues=overviewDensityIssues(m);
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


export function chatDensityIssues(m){
 const issues=[];
 if(!m.received.length)issues.push('missing received message fixture');
 if(m.received.some(r=>r.target.w<43.999||r.target.h<43.999))issues.push('reaction target too small');
 if(m.received.some(r=>r.paint.h>32||r.paint.h<1))issues.push('reaction painted shell not compact');
 if(m.received.some(r=>r.target.x<r.bubble.right-1||Math.abs(r.target.y+r.target.h/2-r.bubble.y-r.bubble.h/2)>1))issues.push('reaction must be inline beside bubble');
 if(m.received.some(r=>r.height>Math.max(r.heading.h+Math.max(r.bubble.h,r.target.h)+4,36)+1))issues.push('unnecessary received-message vertical space');
 if(m.visibleMessages<1)issues.push('no fully visible messages');
 return issues;
}
export async function measureChatDensity(feed){
 return feed.evaluate(el=>{
  const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
  const frame=box(el),messages=[...el.querySelectorAll('[data-chat-message-id]')];
  const received=messages.filter(e=>e.dataset.chatDirection==='received').map(e=>({
   height:box(e).h,heading:box(e.querySelector('[data-chat-message-heading]')),
   bubble:box(e.querySelector('[data-chat-bubble]')),target:box(e.querySelector('[aria-label="Реакция сердце"]')),
   paint:box(e.querySelector('[data-chat-reaction-paint]'))
  }));
  return {received,totalMessages:messages.length,visibleMessages:messages.filter(e=>{const r=box(e);return r.y>=frame.y-1&&r.bottom<=frame.bottom+1;}).length,scrollTop:el.scrollTop,clientHeight:el.clientHeight,scrollHeight:el.scrollHeight};
 });
}

/** Daily metrics may share a row or stack; neither mode may overlap or clip. */
export function dailyPairGeometryIssues({width,wide,rects,minColumn=128,gap=8,mobilePeriodStack=false}){
 if(!Number.isFinite(width)||width<=0||!Array.isArray(rects)||rects.length!==2||rects.some(r=>!r||!['top','bottom','left','right','width','height','overflow'].every(k=>Number.isFinite(r[k]))||r.width<=0||r.height<=0))return ['missing daily geometry'];
 const [a,b]=rects,issues=[];
 if(!mobilePeriodStack&&!wide&&width>=2*minColumn+gap){
  if(Math.abs(a.top-b.top)>1||a.right>b.left+1)issues.push('daily metrics must share a non-overlapping row');
  if(Math.abs(a.width-b.width)>1)issues.push('daily columns not aligned');
 }else{
  if(a.bottom>b.top+1)issues.push('daily stacked rows overlap');
  if(Math.abs(a.left-b.left)>1||Math.abs(a.right-b.right)>1)issues.push('daily stacked rows not aligned');
  if(mobilePeriodStack&&(Math.abs(a.width-width)>1||Math.abs(b.width-width)>1||Math.abs(b.top-a.bottom-gap)>1))issues.push('mobile daily rows must fill shared rails with their actual gap');
 }
 if(a.overflow>1||b.overflow>1)issues.push('daily metric text overflow');
 return issues;
}
export async function assertDailyPairGeometry(pair,label){
 const m=await pair.evaluate(el=>({width:el.getBoundingClientRect().width,wide:el.dataset.wideMoney==='true',mobilePeriodStack:Boolean(el.closest('.solis-mobile-period-pilot'))&&innerWidth<768,minColumn:8*parseFloat(getComputedStyle(document.documentElement).fontSize),gap:parseFloat(getComputedStyle(el).columnGap)||0,rects:[...el.children].map(c=>({...c.getBoundingClientRect().toJSON(),overflow:c.scrollWidth-c.clientWidth}))}));
 assert.deepEqual(dailyPairGeometryIssues(m),[],label+' '+JSON.stringify(m));
 return m;
}
