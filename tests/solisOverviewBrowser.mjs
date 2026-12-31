// Stage 1 visual/behavior acceptance. A loopback-only installed demo fixture,
// no network calls to Firebase, no real financial operations, no product seeds.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
const baseURL=process.env.BUDGET_SMOKE_URL||'http://127.0.0.1:4173';
assert.ok(['127.0.0.1','localhost','[::1]'].includes(new URL(baseURL).hostname));
const b=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
const out=process.env.BUDGET_SOLIS_OUTPUT||'artifacts/solis-stage1';await fs.mkdir(out,{recursive:true});
try{for(const width of [320,390,1440])for(const theme of ['dark','light']){
 const page=await b.newPage({viewport:{width,height:width===320?700:width===390?844:900},hasTouch:width<1024,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const root=page.getByTestId('overview-scroll-container');
  await page.addInitScript(({theme})=>{
    const now=new Date();
    const day=(offset)=>new Date(now.getFullYear(),now.getMonth(),Math.max(1,now.getDate()-offset),12).toISOString();
    const rows=[
      ['salary',142800,'income','salary','m1','Зарплата',6],
      ['food1',2450.50,'expense','food','m1','Продукты',0],
      ['transport1',650,'expense','transport','m2','Транспорт',1],
      ['food2',3240.25,'expense','food','m2','Супермаркет',2],
      ['food3',725.75,'expense','food','m1','Продукты',3],
      ['transport2',1800,'expense','transport','m1','Такси',4],
      ['food4',3125,'expense','food','m2','Покупки',5]
    ].map(([id,amount,type,category,memberId,note,offset])=>({id:'qa-r2-'+id,amount,type,category,memberId,note,date:day(offset)}));
    const state=sessionStorage.getItem('qa-overview-r3-state')||'populated';
    const archived={...rows[1],date:new Date(now.getFullYear(),now.getMonth()-1,15,12).toISOString()};
    localStorage.setItem('local_transactions',JSON.stringify(state==='empty'?[archived]:state==='few'?[rows[1]]:rows));
    const purchases=Array.from({length:6},(_,i)=>({id:'qa-r3-shop-'+i,title:i===0?'Средство для мытья посуды':i===1?'Молоко':'Покупка '+i,amount:i===0?'2':'1',unit:'шт',completed:state==='empty',memberId:'m1',priority:'medium',category:'other'}));
    localStorage.setItem('local_shopping',JSON.stringify(state==='few'?purchases.slice(0,1):purchases));
    localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:false,theme,initialBalance:35000,categoryBudgets:{food:4000,transport:5000},
      savingsAccountOpening:{amount:125000,date:day(6).slice(0,10)}}));
    localStorage.setItem('theme',theme);
    const original=window.matchMedia.bind(window);
    window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
  },{theme});
  await page.goto(baseURL,{waitUntil:'domcontentloaded',timeout:45000});
  await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:30000});
  await root.waitFor({state:'visible',timeout:15000});
  await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,theme==='dark',{timeout:15000});
  const family=page.getByRole('button',{name:'Семейный',exact:true}).filter({visible:true});
  await family.waitFor({state:'visible'});
  if(await family.getAttribute('aria-pressed')!=='true')await family.click();


 const tag=width+'-'+theme,visible=selector=>root.locator(selector+':visible').first();
 await page.evaluate(()=>document.fonts.ready);
 const measure=()=>page.evaluate(()=>{
  const root=document.querySelector('[data-solis-overview]'),screen=el=>!!el.getClientRects().length;
  const box=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return{pos:[r.x,r.y,r.width,r.height],scroll:el.scrollWidth,client:el.clientWidth,bg:s.background,blur:s.backdropFilter,radius:s.borderRadius,color:s.color,font:s.fontSize};};
  const hero=[...root.querySelectorAll('.solis-hero')].filter(screen).map(box);
  const controls=[...document.querySelectorAll('[data-solis-header] button')].filter(screen).map(el=>({label:el.getAttribute('aria-label')||el.textContent,...box(el)}));
  return {root:box(root),hero,controls,screenWidth:innerWidth,screenScroll:document.documentElement.scrollWidth,
    privacy:root.getAttribute('data-warm-private'),orbs:[...document.querySelectorAll('.solis-orb')].map(e=>[getComputedStyle(e).animationName,getComputedStyle(e).transform]),
    dock:box(document.querySelector('.warm-island-surface')),headings:[...root.querySelectorAll('h1')].filter(screen).map(n=>n.textContent)};
 });
 const g=await measure();assert.equal(g.hero.length,1,tag+' visible hero');assert.equal(g.hero[0].radius,'24px');assert.match(g.hero[0].blur,/blur\(32px\)/);
 assert.ok(g.root.scroll<=g.root.client+2&&g.screenScroll<=g.screenWidth+2,tag+' overflow');
 for(const c of g.controls){assert.ok(c.pos[2]>=43.99&&c.pos[3]>=43.99,tag+' inaccessible control '+JSON.stringify(c));assert.ok(c.pos[0]>=-2&&c.pos[0]+c.pos[2]<=width+2,tag+' clipped control '+JSON.stringify(c));}
 assert.equal(g.headings.length,1,tag+' redundant main headings');
 assert.ok(g.orbs.length===3&&g.orbs.every(x=>x[0]==='none'),tag+' reduced-motion orbs');assert.match(g.dock.blur,/blur\(30px\)/);
 const hero=visible('.solis-hero'),allocation=hero.getByTestId('solis-allocation');
 const amount=await hero.locator('[data-warm-money-value]').innerText();
 assert.match(amount,/₽/);await allocation.waitFor({state:'visible'});
 const cards=visible('.solis-actions');assert.equal(await cards.getByRole('button').count(),4);
 assert.match(await cards.getByTestId('solis-action-saving').innerText(),/125[\s ]000/);
 const pair=root.getByTestId('solis-lower-pair').filter({visible:true});
 const history=root.getByTestId(width<768?'overview-history-mobile':'overview-history-desktop');
 const category=root.getByTestId(width<768?'overview-categories-mobile':'overview-categories-desktop');
 const limits=category.getByTestId('solis-category-limits');
 assert.equal(await limits.getByRole('progressbar').count(),2,tag+' actual limits');
 assert.equal(await limits.getByRole('progressbar').first().getAttribute('aria-valuenow'),'100',tag+' limit clamp');
 if(width===1440){
  await pair.scrollIntoViewIfNeeded();
  const a=await history.boundingBox(),b=await category.boundingBox();
  assert.ok(a&&b&&Math.abs(a.y-b.y)<2&&b.x>=a.x+a.width+16,tag+' lower pair overlaps');
  assert.ok(Math.abs(a.width/b.width-7/5)<.05,tag+' wrong lower ratio');
 }else{
  assert.equal(await pair.count(),0);assert.ok((await category.boundingBox()).y>(await history.boundingBox()).y,tag+' mobile stack order');
 }
 await page.screenshot({path:out+'/lower-'+tag+'.png',animations:'disabled'});
 await root.evaluate(e=>{e.scrollTop=0;});
 const ledger=await page.evaluate(()=>localStorage.getItem('local_transactions'));
 await page.screenshot({path:out+'/actual-'+tag+'.png',animations:'disabled'});
 await fs.writeFile(out+'/actual-'+tag+'.json',JSON.stringify(g));
 const hide=page.getByRole('button',{name:'Скрыть суммы',exact:true}).filter({visible:true});await hide.click();
 await page.waitForFunction(()=>document.querySelector('[data-solis-overview]').getAttribute('data-warm-private')==='true');
 assert.equal(await root.getByTestId('solis-allocation').count(),0,tag+' reserve chart leaks');
 assert.equal(await root.locator('.solis-trend svg').count(),0,tag+' trend leaks');
 assert.equal(await root.getByTestId('solis-category-limits').count(),0,tag+' category limits leak');
 assert.equal(await root.locator('[data-warm-money-value]').count(),0,tag+' money digits leak');
 assert.match(await cards.getByTestId('solis-action-saving').innerText(),/••••••/);
 await page.screenshot({path:out+'/private-'+tag+'.png',animations:'disabled'});
 await page.getByRole('button',{name:'Показать суммы',exact:true}).filter({visible:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-solis-overview]').getAttribute('data-warm-private')==='false');
 assert.equal(await hero.locator('[data-warm-money-value]').innerText(),amount);
 const limit=root.getByTestId('warm-limit-toggle').filter({visible:true});
 await limit.click();await root.getByTestId('warm-limit-exact').filter({visible:true}).fill('12345');
 await root.getByTestId('warm-limit-panel').filter({visible:true}).getByRole('button',{name:'Отмена',exact:true}).click();
 assert.equal(await limit.getAttribute('aria-expanded'),'false');
 await cards.getByTestId('solis-action-mandatory').click();
 await page.getByTestId('terra-reserve-dialog').waitFor({state:'visible'});
 await page.keyboard.press('Escape');await page.getByTestId('terra-reserve-dialog').waitFor({state:'hidden'});
 await cards.getByTestId('solis-action-shopping').click();await page.locator('[data-tab-panel=shopping]').waitFor({state:'visible'});
 assert.equal(await page.getByTestId('solis-wallpaper').count(),0,tag+' hidden route animation');
 await page.locator('nav').getByRole('button',{name:'Фокус',exact:true}).filter({visible:true}).first().click();await root.waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>localStorage.getItem('local_transactions')),ledger,tag+' ledger changed');
 assert.deepEqual(errors,[],tag+' JS errors');
 if(width===1440){
  await page.emulateMedia({reducedMotion:'no-preference'});
  const orb=page.locator('.solis-orb-a');const x=await orb.evaluate(e=>getComputedStyle(e).transform);
  await page.waitForTimeout(1000);
  assert.notEqual(await orb.evaluate(e=>getComputedStyle(e).transform),x,tag+' ambient motion absent');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.solis-orb-a')).animationName==='none');
 }
 console.log('PASS SOLIS',tag,'glass, geometry, controls, privacy, reserve, draft cancellation, real navigation, ledger unchanged');await page.close();
}
 for(const width of [390,1440]){
  const page=await b.newPage({viewport:{width,height:900},hasTouch:width<1024,serviceWorkers:'block',reducedMotion:'reduce'});
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
  await page.addInitScript(()=>{
   const now=new Date(),date=now.toISOString();
   localStorage.setItem('local_transactions',JSON.stringify([{id:'qa-only',amount:123.45,type:'expense',category:'food',memberId:'m1',date}]));
   localStorage.setItem('local_settings',JSON.stringify({theme:'light',defaultBudgetMode:'family',initialBalance:1000,widgets:[
    {id:'recent_transactions',isVisible:true,overviewOrder:0},
    {id:'month_chart',isVisible:true,overviewOrder:1},
    {id:'category_analysis',isVisible:true,overviewOrder:2},
    {id:'shopping',isVisible:false,overviewOrder:3},
    {id:'week_events',isVisible:false,overviewOrder:4}
   ]}));
   const original=matchMedia.bind(window);
   window.matchMedia=q=>{const m=original(q);return q==='(display-mode: standalone)'?new Proxy(m,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):m;};
  });
  await page.goto(baseURL);await page.getByRole('button',{name:/Локальный демо-режим/}).click();
  const root=page.getByTestId('overview-scroll-container');await root.waitFor({state:'visible'});
  const expected=['overview-history-','overview-chart-','overview-categories-'].map(prefix=>prefix+(width<768?'mobile':'desktop'));
  await page.waitForFunction(ids=>ids.every(id=>[...document.querySelectorAll('[data-testid="'+id+'"]')].some(e=>e.getClientRects().length)),expected);
  const observed=await root.evaluate((el,ids)=>[...el.querySelectorAll('[data-testid]')].filter(e=>ids.includes(e.dataset.testid)&&e.getClientRects().length).map(e=>e.dataset.testid),expected);
  assert.deepEqual(observed,expected,'explicit order '+width);assert.equal(await root.getByTestId('solis-lower-pair').count(),0);
  if(width===1440){
   const stack=root.locator('[data-overview-lane=stack]:visible'),parent=root.getByTestId('overview-metrics-desktop').filter({visible:true});
   const a=await stack.boundingBox(),b=await parent.boundingBox();
   assert.ok(a&&b&&Math.abs(a.width-b.width)<=2,'explicit order leaves empty lane');
  }

  assert.equal(await root.getByTestId('overview-shopping-card').count(),0);assert.equal(await root.getByTestId('solis-action-shopping').count(),0);
  await page.close();console.log('PASS SOLIS explicit order & hidden shopping/events',width);
 }
}
finally{await b.close()}
