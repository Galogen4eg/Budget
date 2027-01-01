import {clickIslandRoute,waitForSolisEntry} from './islandNavigation.mjs';
import {assertOverviewDensity,measureOverviewDensity,overviewDensityIssues} from './densityAcceptance.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {makeVisualDataProfiles} from './fixtures/visualDataProfiles.mjs';
const visible=locator=>locator.filter({visible:true}).first();
const out='artifacts/terra-v2-pilot';
const money=cents=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:Math.abs(cents)%100?2:0,maximumFractionDigits:2}).format(cents/100)+' ₽';
const norm=text=>text.replace(/[\s\u00a0\u202f]+/g,' ').trim();
async function replace(db,collection,records){
 const old=await collection.get();
 for(let i=0;i<old.docs.length;i+=400){const batch=db.batch();for(const doc of old.docs.slice(i,i+400))batch.delete(doc.ref);await batch.commit();}
 for(let i=0;i<records.length;i+=400){const batch=db.batch();for(const doc of records.slice(i,i+400))batch.set(collection.doc(doc.id),doc.data);await batch.commit();}
}
async function assertMoney(page,selector,expected,label,positiveNet=false){
 const wants=expected.map((value,i)=>norm((positiveNet&&i===2&&value>0?'+':'')+money(value)));
 try{
  await page.waitForFunction(({selector,wants})=>{
   const root=[...document.querySelectorAll(selector)].find(el=>el.getClientRects().length&&!el.closest('[hidden],[inert]'));
   const actual=root?[...root.querySelectorAll('dd')].map(el=>el.textContent.replace(/[\s\u00a0\u202f]+/g,' ').trim()):[];
   return wants.every((want,i)=>actual[i]===want);
  },{selector,wants},{timeout:20000});
 }catch(error){console.error('VISUAL PROFILE TOTALS '+label+' '+JSON.stringify({wants,actual:await page.locator(selector).filter({visible:true}).first().locator('dd').allTextContents()}));throw error;}
}
async function inspect(page,root,label){
 const geometry=await root.evaluate(el=>{
  const cards=[...el.querySelectorAll('.terra-layout-surface')].filter(n=>n.getClientRects().length);
  return {overflow:el.scrollWidth-el.clientWidth,cards:cards.map(n=>({id:n.dataset.testid||'',overflow:n.scrollWidth-n.clientWidth})),
   headings:[...el.querySelectorAll('[data-overview-section-head] h3')].filter(n=>n.getClientRects().length).map(n=>({text:n.textContent,height:n.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(n).lineHeight)}))};
 });
 assert.ok(geometry.overflow<=2,label+' page overflow '+JSON.stringify(geometry));
 for(const card of geometry.cards)assert.ok(card.overflow<=2,label+' card overflow '+JSON.stringify(card));
 console.log('VISUAL PROFILE GEOMETRY '+label+' '+JSON.stringify(geometry));
 await page.evaluate(async()=>{await document.fonts.ready;});
 await page.screenshot({path:out+'/profile-'+label+'.png',animations:'disabled'});
}
// Exercise the real drilldown for each synthetic data class, not only its overview card.
export async function inspectAnalytics(page,trigger,{label,width,expected,elapsedDays,future=false}){
 const mobile=width<768;
 await trigger.click();
 const dialog=page.getByTestId('transaction-drilldown');
 await dialog.waitFor({state:'visible'});
 await visible(dialog.getByRole('button',{name:mobile?'Аналитика и график трат':'Аналитика и графики трат',exact:true})).click();
 await page.waitForFunction(()=>document.querySelector('[data-testid="transaction-drilldown"]')?.getAttribute('data-view')==='analytics');
 const chart=dialog.getByTestId(mobile?'terra-analytics-mobile':'terra-analytics-desktop');
 await chart.waitFor({state:'visible'});
 const expense=dialog.getByTestId('drilldown-expense-total'),income=dialog.getByTestId('analytics-income-amount'),average=dialog.getByTestId('analytics-daily-amount');
 const readCents=text=>Math.round(Number(norm(text).replace(/[^0-9,.-]/g,'').replace(',','.'))*100);
 assert.equal(readCents(await expense.innerText()),expected.expenseCents,label+' expense');
 assert.equal(readCents(await income.innerText()),expected.incomeCents,label+' income');
 if(elapsedDays===0)assert.equal(norm(await average.innerText()),'—',label+' no elapsed average');
 else assert.equal(readCents(await average.innerText()),Math.round(expected.expenseCents/elapsedDays),label+' exact daily average');
 assert.equal(await chart.getByTestId('analytics-future-amounts').count(),future?1:0,label+' future label');
 const summary=dialog.getByRole('region',{name:'Сводка аналитики'});
 await summary.scrollIntoViewIfNeeded();
 await inspect(page,summary,label+'-analytics-summary');
 for(const el of [expense,income,average]){
  const g=await el.evaluate(n=>({client:n.clientWidth,scroll:n.scrollWidth,text:n.textContent}));
  assert.ok(g.scroll<=g.client+2,label+' KPI amount clipped '+JSON.stringify(g));
 }
 const series=chart.getByRole('group',{name:'Состав графика'});
 const plot=chart.getByTestId('drilldown-chart');
 // Both single-series views must distinguish zero from real data.
 for(const [name,total] of [['Расходы',expected.expenseCents],['Доходы',expected.incomeCents],['Все',expected.expenseCents+expected.incomeCents]]){
  await series.getByRole('button',{name,exact:true}).click();
  await plot.scrollIntoViewIfNeeded();
  if(total===0){
   await plot.getByText('Нет операций этого типа',{exact:true}).waitFor({state:'visible'});
   assert.equal(await plot.locator('.recharts-wrapper').count(),0,label+' zero series drew bars '+name);
   const emptyGeometry=await plot.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,textHeight:el.querySelector('[role="status"]')?.getBoundingClientRect().height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth}));
   assert.ok(emptyGeometry.height<=44&&emptyGeometry.scrollWidth<=emptyGeometry.clientWidth+1,label+' empty plot wasted height '+name+' '+JSON.stringify(emptyGeometry));
   assert.equal(await chart.getByTestId('analytics-chart-readout').count(),0,label+' empty readout '+name);
  }else{
   await plot.locator('.recharts-bar-rectangle path').first().waitFor({state:'attached'});
   if(total===1){
    const ticks=plot.locator('[data-terra-money-tick]');
    await ticks.first().waitFor({state:'visible'});
    assert.deepEqual((await ticks.allTextContents()).map(norm).sort(),['0','0,01'],label+' one-kopeck axis labels '+name);
   }
   const disclosure=chart.locator('summary').filter({hasText:'Значения графика'});
   await disclosure.click();
   const values=chart.getByTestId('analytics-values');
   await values.waitFor({state:'visible'});
   const rows=await values.getByRole('button').evaluateAll(nodes=>nodes.map(n=>[...n.querySelectorAll(':scope > span')].map(s=>s.textContent||'')));
   if(name!=='Доходы')assert.equal(rows.reduce((sum,row)=>sum+readCents(row[1]),0),expected.expenseCents,label+' chart expense '+name);
   if(name!=='Расходы')assert.equal(rows.reduce((sum,row)=>sum+readCents(row[name==='Все'?2:1]),0),expected.incomeCents,label+' chart income '+name);
   await disclosure.click();
  }
  if(name==='Все'||(name==='Расходы'&&total===0))await inspect(page,chart,label+'-analytics-'+(name==='Все'?'all':'empty-expense'));
 }
 const categories=chart.getByRole('region',{name:'Категории и получатели'});
 if(expected.expenseCents===0){
  await categories.getByText('За выбранный период расходов нет',{exact:true}).waitFor({state:'visible'});
 }else{
  const toggles=categories.getByTestId('analytics-category-toggle');
  const toggle=toggles.first();
  const panelId=await toggle.getAttribute('aria-controls');
  assert.ok(panelId,label+' category panel id');
  await toggle.click();
  const panel=categories.locator('[id="'+panelId+'"]');
  const payees=panel.getByTestId('analytics-payee-row');
  await payees.first().waitFor({state:'visible'});
  // Playwright visibility does not imply Framer Motion has finished expanding.
  // Wait for the actual painted height, opacity and every recipient row.
  await page.waitForFunction(id=>{
   const panel=document.getElementById(id),body=panel?.firstElementChild;
   if(!body||panel.getAttribute('aria-hidden')!=='false'||Number(getComputedStyle(body).opacity)<0.99)return false;
   const box=body.getBoundingClientRect();
   const rows=[...body.querySelectorAll('[data-testid="analytics-payee-row"]')];
   return rows.length>0&&body.scrollHeight<=body.clientHeight+1&&rows.every(row=>{
    const r=row.getBoundingClientRect();
    return r.top>=box.top-1&&r.bottom<=box.bottom+1&&row.scrollHeight<=row.clientHeight+1&&row.scrollWidth<=row.clientWidth+1;
   });
  },panelId);
  if(width===320&&label.startsWith('large-and-long')){
   const row=await payees.first().evaluate(el=>({name:el.firstElementChild.getBoundingClientRect().toJSON(),amount:el.lastElementChild.getBoundingClientRect().toJSON()}));
   assert.ok(row.amount.top>=row.name.bottom-1,label+' narrow recipient amount must follow full-width name '+JSON.stringify(row));
  }
  await payees.first().scrollIntoViewIfNeeded();
  await inspect(page,categories,label+'-analytics-recipients');
 }
 if(mobile)await dialog.getByRole('button',{name:'Назад к операциям',exact:true}).click();
 await dialog.getByRole('button',{name:mobile?'Закрыть или вернуться назад':'Закрыть',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 console.log('PASS ANALYTICS PROFILE '+label+' exact sums, elapsed average, empty series and responsive geometry');
}

/** Selected future-month operation is booked, not factual cash or spending. */
export async function assertFutureActualBudget(page,label){
 const panel=page.locator('[data-tab-panel="budget"]');
 const totals='[data-tab-panel="budget"] [data-testid="budget-month-totals"]';
 await assertMoney(page,totals,[0,0,0],label+' budget actual',true);
 const visibleTotals=visible(page.locator(totals));
 await visibleTotals.getByText('Будущий период',{exact:true}).waitFor({state:'visible'});
 const note=visibleTotals.getByText(/^Будущие записи не входят в факт:/);
 await note.waitFor({state:'visible'});
 assert.equal(norm(await note.innerText()),'Будущие записи не входят в факт: доходы 0 ₽, расходы 123,45 ₽',label+' recorded budget amount');
 return panel;
}
export async function assertFutureActualOverview(page,label){
 const panel=page.locator('[data-tab-panel="overview"]');
 await assertMoney(page,'[data-tab-panel="overview"] [data-overview-month-money]',[0,0],label+' overview actual');
 const net=visible(panel.getByTestId('overview-month-result')).locator('strong');
 await net.waitFor({state:'visible'});
 assert.equal(norm(await net.innerText()),'0 ₽',label+' actual net');
 const note=visible(panel.getByTestId('overview-future-booked'));
 await note.waitFor({state:'visible'});
 assert.equal(norm(await note.innerText()),'Будущие записи не входят в факт: доходы 0 ₽, расходы 123,45 ₽',label+' recorded overview amount');
 // The monthly report also separates future booked operations from factual totals.
 await visible(panel.getByRole('button',{name:'Отчёт месяца',exact:true})).click();
 const report=page.getByRole('dialog',{name:'Месячный финансовый отчёт'});
 await report.waitFor({state:'visible'});
 for(const key of ['income','expense'])assert.equal(norm(await report.getByTestId('solis-report-'+key).innerText()),'0 ₽',label+' report fact '+key);
 assert.equal(norm(await report.getByTestId('solis-report-future-expense').innerText()),'123,45 ₽',label+' report booked expense');
 await report.getByRole('button',{name:'Закрыть отчёт'}).click();await report.waitFor({state:'hidden'});
 return panel;
}

export async function runVisualDataProfiles(page,{db,family,settingsRef,members,now,sections=['overview']}){
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw new Error('Visual profile test requires both isolated emulators');
 if(!family.id.startsWith('crud-'))throw new Error('Expected disposable test family');
 const rows=family.collection('transactions'),categories=family.collection('categories');
 const shopping=family.collection('shopping'),events=family.collection('events');
 const snapshots=await Promise.all([rows,shopping,events].map(async collection=>(await collection.get()).docs.map(doc=>({id:doc.id,data:doc.data()}))));
 const [originalRows,originalShopping,originalEvents]=snapshots;
 const originalSettings=(await settingsRef.get()).data();
 const profiles=makeVisualDataProfiles({now,members});
 const profileCategories=profiles.flatMap(p=>p.categories);
 const beforeCategory=new Map();
 for(const cat of profileCategories){const ref=categories.doc(cat.id);const old=await ref.get();beforeCategory.set(cat.id,old.exists?old.data():null);}
 await mkdir(out,{recursive:true});
 try{
  for(const cat of profileCategories)await categories.doc(cat.id).set(cat);
  for(const profile of profiles){
   await replace(db,rows,profile.transactions.map(data=>({id:data.id,data})));
   await replace(db,shopping,profile.shopping.map(data=>({id:data.id,data})));
   await replace(db,events,profile.events.map(data=>({id:data.id,data})));
   await page.reload({waitUntil:'domcontentloaded'});
   const nav=page.locator('nav');
   await page.locator('[data-terra-tabbar] [data-solis-hub-button=overview]').waitFor({state:'visible',timeout:60000});
   for(const theme of ['light','dark']){
    await settingsRef.set({theme,privacyMode:false,defaultBudgetMode:'family'},{merge:true});
    await page.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme);
    for(const [width,height] of [[320,568],[390,844],[1440,900]]){
     await page.setViewportSize({width,height});
     const suffix=width<768?'mobile':'desktop';
     await clickIslandRoute(page,'Фокус');
     await waitForSolisEntry(page);
     const overview=page.locator('[data-tab-panel="overview"]');
     await assertMoney(page,'[data-tab-panel="overview"] [data-overview-month-money]',[profile.expected.incomeCents,profile.expected.expenseCents],profile.id+' overview');
     const label=profile.id+'-'+theme+'-'+width;
     const net=profile.expected.incomeCents-profile.expected.expenseCents;
     const netText=norm((net>0?'+':'')+money(net));
     await page.waitForFunction(want=>[...document.querySelectorAll('[data-testid="overview-month-result"] strong')].some(el=>el.getClientRects().length&&el.textContent.replace(/[\s\u00a0\u202f]+/g,' ').trim()===want),netText);
     const historyRows=overview.getByTestId('overview-history-'+suffix).locator('[data-overview-history-row]');
     for(const row of await historyRows.all()){const box=await row.boundingBox();assert.ok(box.height>=47.999,label+' short history row');}

     await overview.getByTestId('overview-scroll-container').evaluate(el=>el.scrollTop=0);
     await page.evaluate(async()=>{await document.fonts.ready;});
     const amounts=await overview.locator('.terra-overview-main-amount,[data-overview-month-money] dd').filter({visible:true}).evaluateAll(nodes=>nodes.map(el=>{
       const visual=el.querySelector('.warm-money-visual'),exact=el.querySelector('[data-warm-money-value]');
       if(visual&&exact){
        const groups=[...visual.querySelectorAll('.warm-money-group')],rect=visual.getBoundingClientRect();
        const inside=(inner,outer)=>inner.left>=outer.left-1&&inner.right<=outer.right+1&&inner.top>=outer.top-1&&inner.bottom<=outer.bottom+1;
        const maskFit=groups.every(g=>[...g.querySelectorAll('.warm-digit-mask')].every(mask=>{const r=mask.getBoundingClientRect();return getComputedStyle(mask).overflow==='hidden'&&inside(r,g.getBoundingClientRect());}));
        const currency=visual.querySelector('.warm-rolling-currency'),last=groups.at(-1),currencyFit=Boolean(currency&&last?.contains(currency)&&inside(currency.getBoundingClientRect(),last.getBoundingClientRect()));
        return {text:exact.textContent,rolling:true,maskFit,currencyFit,groupsFit:groups.length>0&&groups.every(g=>inside(g.getBoundingClientRect(),rect)&&getComputedStyle(g).whiteSpace==='nowrap'),lines:groups.map(g=>g.getBoundingClientRect()).map(r=>({top:r.top,bottom:r.bottom})),width:el.clientWidth,scrollWidth:el.scrollWidth};
       }
       const range=document.createRange();range.selectNodeContents(el);
       return {text:el.textContent,lines:[...range.getClientRects()].filter(r=>r.width>0).map(r=>({top:r.top,bottom:r.bottom})),width:el.clientWidth,scrollWidth:el.scrollWidth};
     }));
     for(const amount of amounts){
       assert.ok(amount.scrollWidth<=amount.width+2,label+' money overflow '+JSON.stringify(amount));
       if(amount.rolling){assert.match(norm(amount.text),/^-?[\d\s,]+ ₽$/);assert.ok(amount.maskFit&&amount.currencyFit&&amount.groupsFit,label+' visible rolling groups or currency orphan '+JSON.stringify(amount));}
       else assert.ok(amount.lines.every(line=>Math.abs(line.top-amount.lines[0].top)<=1),label+' money wrapped '+JSON.stringify(amount));
     }
     if(width<768){
       const order=await overview.locator('[data-terra-grid="mobile"]>section').filter({visible:true}).evaluateAll(nodes=>nodes.map(el=>el.dataset.testid));
       const required=['overview-balance-mobile','overview-history-mobile','overview-categories-mobile','overview-chart-mobile'];
       const indices=required.map(id=>order.indexOf(id));
       assert.ok(indices.every((index,i)=>index>=0&&(!i||index>indices[i-1])),label+' SOLIS default mobile block order '+JSON.stringify(order));
       const stream=overview.locator('[data-terra-grid="mobile"]').filter({visible:true});
       const gap=width<=360?8:12;
       // Read all rects in a single paint: the route itself can translate during entrance.
       const sample=await stream.evaluate(el=>{
        const boxes=[...el.children].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().height>0&&['static','relative','sticky'].includes(getComputedStyle(n).position));
        return {rowGap:parseFloat(getComputedStyle(el).rowGap),blocks:boxes.map(n=>{const r=n.getBoundingClientRect();return {id:n.dataset.testid||n.getAttribute('aria-label')||n.tagName,top:r.top,bottom:r.bottom};})};
       });
       const {blocks}=sample;
       assert.equal(sample.rowGap,gap,label+' responsive stream gap '+JSON.stringify(sample));
       const summary=blocks.find(b=>b.id==='overview-balance-mobile'),attention=overview.getByTestId('overview-attention').filter({visible:true}),attentionRect=await attention.count()?await attention.boundingBox():null;
       const preview=await overview.locator('.solis-mobile-trend').filter({visible:true}).boundingBox(),history=await overview.getByTestId('overview-history-mobile').boundingBox();
       assert.ok(preview&&history&&preview.y>=summary.bottom-1&&preview.y+preview.height<=history.y+1,label+' actual preview must precede history');
       assert.ok(summary,label+' measured balance');
       if(attentionRect){
        assert.ok(attentionRect.y+attentionRect.height<=summary.top,label+' attention must precede balance');
        const intro=await overview.locator('.solis-mobile-intro').filter({visible:true}).boundingBox();
        assert.ok(intro&&Math.abs(summary.top-(intro.y+intro.height)-gap)<=1,label+' gap between primary intro and balance '+JSON.stringify(sample));
       }
       for(let i=1;i<blocks.length;i++)assert.ok(Math.abs(blocks[i].top-blocks[i-1].bottom-gap)<=1,label+' gap before '+blocks[i].id+' '+JSON.stringify(sample));
       if(width===390&&profile.id==='skewed'&&!attentionRect){
        const chart=await overview.locator('.solis-mobile-trend h3').filter({visible:true}).boundingBox();
        const header=await page.locator('[data-solis-header]').filter({visible:true}).first().boundingBox();
        assert.ok(chart&&chart.y+chart.height<=height-56&&chart.y>=header.y+header.height,label+' actual forecast heading outside initial viewport '+JSON.stringify(chart));
        const full=overview.getByTestId('overview-chart-mobile');await full.scrollIntoViewIfNeeded();const hit=await full.getByRole('group',{name:'Период динамики расходов'}).getByRole('button').first().evaluate(e=>{const r=e.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!t&&e.contains(t);});assert.ok(hit,label+' full chart remains physically reachable');await stream.evaluate(el=>el.closest('[data-testid=overview-scroll-container]').scrollTop=0);
       }
     }
     if(width>=768)await assertOverviewDensity(overview.getByTestId('overview-metrics-desktop'),label+'-profile',{expectWideMonthlyRows:profile.id==='large-and-long'});
     await inspect(page,visible(overview.locator('[data-terra-layout="'+suffix+'"]')),label+'-overview');
     const category=overview.getByTestId('overview-categories-'+suffix);
     await category.scrollIntoViewIfNeeded();
     const bars=[];
     // SOLIS rail tracks can be translucent glass over an actual ambient
     // backdrop. Compare the rendered interior pixels, not uncomposited RGB.
     for(const fill of await category.locator('[data-overview-category-fill]').all()){
       await fill.scrollIntoViewIfNeeded();
       const original=await fill.evaluate(e=>({width:e.style.width,paintedWidth:e.getBoundingClientRect().width,trackWidth:e.parentElement.getBoundingClientRect().width,share:e.closest('[data-category-share-rail]')?.querySelector('[data-overview-category-percent]')?.textContent,row:e.closest('[data-category-share-rail]')?.parentElement?.textContent}));
       const percent=parseFloat(original.width),expectedWidth=original.trackWidth*percent/100,layoutUnit=1/64;
       // Actual nonzero amounts below a Chromium layout unit must not be
       // rounded up to a misleading visual minimum. The exact percentage and
       // accessible label survive even when no physical pixel can represent it.
       assert.ok(percent>0&&Number.isFinite(expectedWidth)&&expectedWidth>0,label+' nonzero category share vanished');
       assert.ok(Math.abs(original.paintedWidth-expectedWidth)<=layoutUnit+0.000001&&(expectedWidth<layoutUnit||original.paintedWidth>0),label+' actual share width inaccurate '+JSON.stringify({original,expectedWidth}));
       if(percent<1)assert.equal(original.share,'<1%',label+' tiny category share label');
       const tinyMissing=profile.id==='large-and-long'&&norm(original.row??'').startsWith('Без категории');
       if(tinyMissing){
         const truePercent=100*100/profile.expected.expenseCents;
         assert.ok(Math.abs(percent-truePercent)<=truePercent*1e-5,label+' true one-ruble share must not be visually inflated');
         assert.match(norm(original.row),/Без категории\s*1 ₽<1%/u,label+' genuine one-ruble tiny category amount and label');
       }
       try{
         // Visual-only probe exposes equal areas even for a 100% fill or a
         // subpixel share, without touching its true percentage/data/label.
         await fill.evaluate(e=>{e.style.width='50%';});
         const box=await fill.evaluate(e=>new Promise((resolve,reject)=>{
           let stable=0,last='',started=performance.now();
           const tick=()=>{const r=e.getBoundingClientRect(),t=e.parentElement.getBoundingClientRect(),next=JSON.stringify([r.x,r.y,r.width,r.height,t.x,t.y,t.width,t.height]);
             const running=e.getAnimations().some(a=>(a.playState==='running'||a.pending)&&Number.isFinite(a.effect?.getComputedTiming().endTime));stable=next===last&&!running?stable+1:0;last=next;
             if(stable>=2&&Math.abs(r.width-t.width/2)<=1)return resolve({x:t.x,y:t.y,w:t.width,h:t.height});
             if(performance.now()-started>2000)return reject(Error('Actual category rail did not settle'));requestAnimationFrame(tick);
           };requestAnimationFrame(tick);
         }));
         const screenshot=await page.screenshot({scale:'css',animations:'allow'});
         const bar=await page.evaluate(async({png,box,width})=>{
           const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0));const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
           const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();
           const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
           const y=Math.floor(box.y+box.h/2),radius=Math.min(2,Math.floor(box.w/25));
           const color=fraction=>{const x=Math.floor(box.x+box.w*fraction);if(y<0||y>=canvas.height||x-radius<0||x+radius>=canvas.width)throw Error('Rail interior pixel outside viewport');const pixels=Array.from({length:radius*2+1},(_,i)=>Array.from(ctx.getImageData(x-radius+i,y,1,1).data));return [0,1,2].map(channel=>median(pixels.map(p=>p[channel])));};
           const luminosity=channels=>channels.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
           const fills=[.2,.35].map(color),tracks=[.65,.8].map(color);
           const contrasts=fills.flatMap(a=>tracks.map(b=>{const x=luminosity(a),y=luminosity(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}));return {contrast:Math.min(...contrasts),width,fills,tracks};
         },{png:screenshot.toString('base64'),box,width:parseFloat(original.width)});
         bars.push({...bar,tinyMissing});assert.ok(bar.contrast>=3,label+' actual painted category bar contrast '+JSON.stringify(bar));assert.ok(bar.width>0,label+' nonzero category share vanished');
       }finally{
         await fill.evaluate((e,width)=>{e.style.width=width;},original.width);
         assert.equal(await fill.evaluate(e=>e.style.width),original.width,label+' visual probe must restore exact share');
       }
     }
     if(profile.id==='large-and-long')assert.equal(bars.filter(b=>b.tinyMissing).length,1,label+' exact tiny missing-category row');
     if(profile.id==='skewed')assert.ok(bars.length>=6,label+' expected six preview categories');
     const heading=category.getByRole('heading',{name:'Категории',exact:true});
     if(width>=390&&width<768){const lines=await heading.evaluate(el=>el.getBoundingClientRect().height/parseFloat(getComputedStyle(el).lineHeight));assert.ok(lines<=1.05,label+' category heading wraps unnecessarily');}

     await page.screenshot({path:out+'/profile-'+label+'-categories.png',animations:'disabled'});
     const chart=overview.getByTestId('overview-chart-'+suffix);
     await visible(chart.getByRole('button',{name:'Месяц',exact:true})).click();
     await chart.scrollIntoViewIfNeeded();
     await page.mouse.move(1,1);
     await page.waitForFunction(()=>[...document.querySelectorAll('.terra-chart-rail>button[aria-pressed="false"]')].filter(el=>el.getClientRects().length).every(el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'),null,{timeout:3000});
     const controls=await chart.getByRole('group',{name:'Период динамики расходов'}).getByRole('button').evaluateAll(nodes=>nodes.map(el=>{const box=el.getBoundingClientRect(),css=getComputedStyle(el);return {w:box.width,h:box.height,pressed:el.getAttribute('aria-pressed'),background:css.backgroundColor}}));
     assert.equal(controls.length,3,label+' scale controls');
     for(const control of controls){assert.ok(control.w>=43.999&&control.h>=43.999&&control.h<=48,label+' incorrect scale target '+JSON.stringify(control));}
     assert.ok(controls.filter(c=>c.pressed==='false').every(c=>c.background==='rgba(0, 0, 0, 0)'),label+' inactive controls compete with selected period');
     if(profile.id==='empty'||profile.id==='income-only'){
       assert.equal(await chart.locator('[data-overview-chart-metrics]').count(),0,label+' empty chart repeats zero metrics');
       const plotHeight=(await chart.getByTestId('overview-chart-plot').boundingBox()).height;
       assert.ok(plotHeight<=44,label+' empty chart wastes plot space '+plotHeight);
     }
     if(width<768){
       const header=page.locator('[data-solis-header]').filter({visible:true}).first();
       const actions=await header.locator('.solis-header-tools button').evaluateAll(nodes=>nodes.map(el=>{const box=el.getBoundingClientRect(),hit=[[.5,.5],[.2,.2],[.8,.2],[.2,.8],[.8,.8]].every(([x,y])=>el.contains(document.elementFromPoint(box.x+x*box.width,box.y+y*box.height)));return {w:box.width,h:box.height,label:el.getAttribute('aria-label'),disabled:el.disabled||el.getAttribute('aria-disabled')==='true',hit};}));
       assert.equal(actions.length,6,label+' six real global mobile actions');
       for(const action of actions){assert.ok(action.w>=43.999&&action.h>=43.999&&action.w<=44.001&&action.h<=44.001&&(action.disabled||action.hit),label+' physical header target '+JSON.stringify(action));}
       assert.ok((await header.boundingBox()).height<=112,label+' excessive two-row SOLIS header height');
       // Measures one actual selected period and two scopes, no overlap, no clip
       // and exact six named tool owners after scrolling back to the real hero.
       const summary=overview.getByTestId('overview-balance-mobile');const density=await measureOverviewDensity(summary);assert.deepEqual(overviewDensityIssues(density),[],label+' native global mobile context '+JSON.stringify(density));
     }
     if(profile.expected.expenseCents>0){
       const tableButton=chart.getByRole('button',{name:'Таблица',exact:true});
       assert.equal(await tableButton.getAttribute('aria-pressed'),'false',label+' table selected by default');
       await tableButton.click();
       await chart.locator('[data-overview-chart-metrics]').waitFor({state:'visible'});
       const table=chart.getByTestId('overview-chart-values');
       const tableBox=await table.boundingBox(),budgetLink=await chart.getByRole('button',{name:'К бюджету'}).boundingBox();
       assert.ok(tableBox.y>=budgetLink.y+budgetLink.height-1,label+' chart table overlaps budget link');
       assert.equal(await table.evaluate(el=>getComputedStyle(el).overflowY),'visible',label+' nested chart table scrolling');
       assert.doesNotMatch(await table.innerText(),/Будущий период/);
       await inspect(page,chart,label+'-chart-details');
       await chart.getByRole('button',{name:'График',exact:true}).click();
       await chart.locator('[data-overview-chart-metrics]').waitFor({state:'hidden'});
     }
     await inspect(page,chart,label+'-month-chart');
     if(profile.id==='empty'||profile.id==='income-only')assert.equal(await chart.locator('.recharts-bar-rectangle path').count(),0,label+' chart must not invent expenses');
     if(profile.id==='kopeck')assert.ok(await chart.locator('.recharts-bar-rectangle path').count()>0,label+' one kopeck must have a graph');
     await visible(chart.getByRole('button',{name:'День',exact:true})).click();
     const shop=visible(overview.getByTestId('overview-shopping-card'));
     await shop.scrollIntoViewIfNeeded();
     const expectedShop=Math.min(4,profile.shopping.length);
     await page.waitForFunction(({count})=>[...document.querySelectorAll('[data-testid="overview-shopping-card"]')].some(el=>el.getClientRects().length&&el.querySelectorAll('button[aria-label^="Отметить покупку"]').length===count),{count:expectedShop});
     if(profile.id==='large-and-long'){
       const controls=shop.getByRole('button',{name:/^Отметить покупку/});
       for(const button of await controls.all()){
        const box=await button.boundingBox();assert.ok(box.width>=43.999&&box.height>=43.999,label+' shopping touch target');
       }
       const rows=await controls.evaluateAll(nodes=>nodes.map(n=>{const p=n.parentElement;return {height:p.getBoundingClientRect().height,padding:parseFloat(getComputedStyle(p).paddingTop)+parseFloat(getComputedStyle(p).paddingBottom)}}));
       assert.ok(rows.every(row=>row.padding<=8),label+' excess shopping row padding');
     }
     await inspect(page,shop,label+'-shopping');
     const eventCard=overview.getByTestId('overview-events-'+suffix);
     if(profile.events.length){
      await eventCard.waitFor({state:'visible'});await eventCard.scrollIntoViewIfNeeded();
      assert.equal(await eventCard.getByRole('button',{name:/^Открыть событие:/}).count(),Math.min(3,profile.events.length),label+' event preview count');
      await inspect(page,eventCard,label+'-events');
     }else await eventCard.waitFor({state:'hidden'});
     if(profile.id==='large-and-long'&&width===390){
      const history=overview.getByTestId('overview-history-'+suffix);
      const edit=history.getByRole('button',{name:/^Редактировать операцию: Очень длинное синтетическое/});
      await edit.click();
      const editor=page.getByRole('dialog',{name:'Редактирование операции',exact:true});
      await editor.waitFor({state:'visible'});await inspect(page,editor,label+'-long-operation-editor');
      await visible(editor.getByRole('button',{name:'Закрыть модальное окно',exact:true})).click();
      await editor.waitFor({state:'hidden'});
      assert.equal(await edit.evaluate(el=>document.activeElement===el),true,label+' editor focus return');
     }
     // The existing fixtures contain no future records, so current-month expenses
     // are all elapsed. The browser uses the same advancing UTC clock as the fixture.
     await inspectAnalytics(page,visible(overview.getByRole('button',{name:'Аналитика всех категорий',exact:true})),{
       label,width,expected:profile.expected,elapsedDays:now.getUTCDate()
     });
     if(sections.includes('budget')){
     await clickIslandRoute(page,'Бюджет');
     const budget=page.locator('[data-tab-panel="budget"]');
     await assertMoney(page,'[data-tab-panel="budget"] [data-testid="budget-month-totals"]',[profile.expected.incomeCents,profile.expected.expenseCents,profile.expected.incomeCents-profile.expected.expenseCents],profile.id+' budget',true);
     const layout=visible(budget.locator('[data-terra-layout="'+suffix+'"]'));
     await layout.evaluate(el=>el.scrollTop=0);
     await inspect(page,layout,label+'-budget');
     }
     console.log('PASS VISUAL PROFILE '+label+' exact monthly totals and geometry');
    }
   }
  }
  if(sections.includes('budget')){
  // One future-only month, separate from the six established visual profiles.
  const nextMonth=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,5,12));
  const futureRow={...profiles.find(p=>p.id==='kopeck').transactions[0],id:'qa-visual-future-only',date:nextMonth.toISOString(),amount:123.45,note:'Будущая учебная операция',payee:'Будущая учебная операция'};
  await replace(db,rows,[{id:futureRow.id,data:futureRow}]);
  await page.setViewportSize({width:1440,height:900});
  // Keep the authenticated, initialized session. Reloading here can let the
  // asynchronous startup-tab effect override navigation before settings arrive.
  // Wait for the real transaction subscription to reflect the new fixture.
  const nav=page.locator('nav');
  await clickIslandRoute(page,'Бюджет');
  const budget=page.locator('[data-tab-panel="budget"]');
  const toolbar=page.locator('[data-solis-header]');
  await toolbar.waitFor({state:'visible',timeout:60000});
  const totals='[data-tab-panel="budget"] [data-testid="budget-month-totals"]';
  await assertMoney(page,totals,[0,0,0],'future fixture current month',true);
  await toolbar.getByRole('button',{name:'Следующий месяц',exact:true}).click();
  await assertFutureActualBudget(page,'future month');
  for(const theme of ['light','dark']){
   await settingsRef.set({theme,privacyMode:false,defaultBudgetMode:'family'},{merge:true});
   await page.waitForFunction(t=>document.documentElement.classList.contains('dark')===(t==='dark'),theme);
   for(const [width,height] of [[320,568],[1440,900]]){
    await page.setViewportSize({width,height});
    const label='future-only-'+theme+'-'+width;
    await clickIslandRoute(page,'Бюджет');
    await assertFutureActualBudget(page,label);
    // Category analysis launched from the Budget/Overview factual views is
    // actual-only. The booked future amount remains visible separately above.
    await inspectAnalytics(page,visible(budget.getByRole('button',{name:'Аналитика трат',exact:true})),{
      label:label+'-budget',width,expected:{incomeCents:0,expenseCents:0},elapsedDays:0,future:false
    });
    await clickIslandRoute(page,'Фокус');
    const overview=await assertFutureActualOverview(page,label);
    await inspectAnalytics(page,visible(overview.getByRole('button',{name:'Аналитика всех категорий',exact:true})),{
      label:label+'-overview',width,expected:{incomeCents:0,expenseCents:0},elapsedDays:0,future:false
    });
   }
  }
  // Recorded future row has not vanished or been rewritten by factual filtering.
  const storedFuture=(await rows.doc(futureRow.id).get()).data();
  assert.equal(storedFuture?.date,futureRow.date);assert.equal(storedFuture?.amount,123.45);assert.equal(storedFuture?.type,futureRow.type);
  // Restore the original month after testing both responsive layouts.
  await clickIslandRoute(page,'Бюджет');
  await toolbar.getByRole('button',{name:'Предыдущий месяц',exact:true}).click();
  await assertMoney(page,totals,[0,0,0],'return from future month',true);
  await visible(page.locator(totals)).getByText(/^Будущие записи не входят в факт:/).waitFor({state:'hidden'});
  await visible(page.locator(totals)).getByText('Будущий период',{exact:true}).waitFor({state:'hidden'});
  console.log('PASS future recorded 123.45 separately; both factual views and actual analyses remain zero');
  }
 }finally{
  await replace(db,rows,originalRows);
  await replace(db,shopping,originalShopping);
  await replace(db,events,originalEvents);
  for(const [id,data] of beforeCategory){const ref=categories.doc(id);if(data)await ref.set(data);else await ref.delete();}
  if(originalSettings)await settingsRef.set(originalSettings);
  await page.setViewportSize({width:1440,height:900});
 }
}
