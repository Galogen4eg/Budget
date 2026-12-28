import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';

// Real Budget React + existing local demo. Never connect to live financial data.
const baseURL='http://127.0.0.1:4174';
const child=spawn('npm',['run','preview','--','--host','127.0.0.1','--port','4174','--strictPort','--outDir','dist-money'],{stdio:'inherit',shell:process.platform==='win32'});
let browser;
const failures=[];
let passed=0;
const artifacts='artifacts/budget-browser/money-pilot';

const editorContrast=(locator,pseudo=null,channel='color')=>locator.evaluate((node,{pseudo,channel})=>{
 const channels=value=>(value.match(/[0-9.]+/g)??[]).map(Number);
 const luminance=rgb=>rgb.slice(0,3).map(value=>value/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
   .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const stack=[];
 for(let el=channel==='backgroundColor'?node.parentElement:node;el;el=el.parentElement){
   const rgb=channels(getComputedStyle(el).backgroundColor);
   stack.push(rgb);
   if(rgb.length===3||rgb[3]===1)break;
 }
 let background=stack.pop();
 if(!background||background.length<3||(background[3]??1)!==1)throw Error('Missing opaque background');
 while(stack.length){
   const layer=stack.pop(),alpha=layer[3]??1;
   background=background.slice(0,3).map((value,index)=>value*(1-alpha)+layer[index]*alpha);
 }
 const style=getComputedStyle(node,pseudo);
 const foreground=channels(style[channel]);
 if(![3,4].includes(foreground.length)||Number(style.opacity)!==1||
    (foreground.length===4&&foreground[3]!==1))throw Error('Contrast requires an opaque foreground');
 const [hi,lo]=[luminance(background),luminance(foreground)].sort((a,b)=>b-a);
 return (hi+.05)/(lo+.05);
},{pseudo,channel});
const verifyHeritageFonts=async(page,label)=>{
 const samples=[
  {family:'Terra Literata',descriptor:'650 25px "Terra Literata"',text:'Обзор 1 509,77 ₽'},
  {family:'Terra Nunito Sans',descriptor:'500 14px "Terra Nunito Sans"',text:'Семейный 1 509,77 ₽'}
 ];
 const loaded=await page.evaluate(async samples=>{
  const result=await Promise.all(samples.map(async sample=>{
   const faces=await document.fonts.load(sample.descriptor,sample.text);
   return {...sample,faces:faces.map(face=>({family:face.family,status:face.status,weight:face.weight,unicodeRange:face.unicodeRange}))};
  }));
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return result;
 },samples);
 const cdp=await page.context().newCDPSession(page);
 const rendered=[];
 try{
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const {root}=await cdp.send('DOM.getDocument',{depth:0});
  for(const sample of [
   {selector:'[data-money-pilot] h1.money-heritage-title',family:'Literata'},
   {selector:'[data-money-pilot] .money-scope-segments button[aria-pressed="true"]',family:'Nunito Sans'},
   {selector:'[data-money-pilot] .money-balance-hero>strong',family:'Literata'}
  ]){
   await page.locator(sample.selector).waitFor({state:'visible'});
   const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:sample.selector});
   assert.ok(nodeId,label+' visible font sample '+sample.selector);
   const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
   rendered.push({...sample,fonts});
  }
 }finally{await cdp.detach();}
 await writeFile(artifacts+'/'+label+'-heritage-fonts.json',JSON.stringify({loaded,rendered},null,2));
 for(const sample of loaded)assert.ok(sample.faces.length>0&&sample.faces.every(face=>face.status==='loaded'),label+' local Cyrillic/Latin font faces loaded '+JSON.stringify(sample));
 for(const sample of rendered){
  const used=sample.fonts.filter(font=>font.glyphCount>0);
  assert.ok(used.length>0&&used.every(font=>font.isCustomFont&&font.familyName.toLowerCase().includes(sample.family.toLowerCase())),label+' actual rendered Heritage glyphs '+JSON.stringify(sample));
 }
};

const waitServer=async()=>{
 for(let i=0;i<60;i++){
  try{if((await fetch(baseURL,{signal:AbortSignal.timeout(1500)})).ok)return;}catch{}
  await new Promise(r=>setTimeout(r,500));
 }
 throw new Error('Money preview server not ready');
};
try{
 await waitServer();
 await mkdir(artifacts,{recursive:true});
 browser=await chromium.launch();
 for(const [width,height,customized] of [[320,640,false],[390,844,false],[568,320,false],[768,1024,false],[950,900,false],[1024,768,false],[1440,900,false],[768,1024,true]]){
  for(const theme of customized?['light']:['light','dark']){
   const privacy=width===390&&theme==='dark';
   const label=width+'-'+theme+(customized?'-personalized':'');
   const page=await browser.newPage({viewport:{width,height},colorScheme:theme,hasTouch:width<768,isMobile:width<768});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const consoleErrors=[];
   page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text().slice(0,1200));});
   // Permit only loopback assets, no external data, Firebase, or AI endpoints.
   await page.route('**/*',route=>new URL(route.request().url()).origin===baseURL?route.continue():route.abort());
   await page.addInitScript(({theme,privacy,customized})=>{
    const now=new Date();
    const day=offset=>new Date(now.getFullYear(),now.getMonth(),Math.max(1,now.getDate()-offset),12).toISOString();
    const rows=[
     {id:'qa-money-income',amount:1000.11,type:'income',category:'salary',memberId:'m1',note:'QA зарплата',date:day(0)},
     {id:'qa-money-food',amount:150.22,type:'expense',category:'food',memberId:'m1',note:'QA продукты',date:day(0)},
     {id:'qa-money-family',amount:20,type:'expense',category:'food',memberId:'m2',note:'QA семейная покупка',linkedExpenseId:'qa-bill',date:day(1)},
     {id:'qa-money-transfer',amount:200.12,type:'expense',category:'saving',memberId:'m1',note:'QA накопления',savingsAccountScope:'personal',date:day(0)}
    ];
    localStorage.setItem('local_transactions',JSON.stringify(rows));
    localStorage.setItem('local_shopping',JSON.stringify([false,true].map((completed,index)=>({
      id:'qa-money-shopping-'+index,title:completed?'QA куплено':'QA товар',amount:'1',unit:'шт',completed,memberId:'m1',priority:'medium',category:'other'
    }))));
    localStorage.setItem('local_loyalty',JSON.stringify([{id:'qa-money-loyalty',name:'QA карта',number:'123456789012',barcodeFormat:'code128',category:'groceries',icon:'ShoppingBag',color:'#11685A'}]));
    localStorage.setItem('local_goals',JSON.stringify([
      {id:'qa-money-goal',memberId:'m1',title:'QA отпуск',targetAmount:1000,currentAmount:125.55,icon:'Plane',color:'#11685A'},
      {id:'qa-money-goal-done',memberId:'m2',title:'QA покупка',targetAmount:200,currentAmount:250,icon:'Gift',color:'#586965'},
      {id:'qa-money-goal-invalid',title:'QA старая цель',targetAmount:0,currentAmount:0,icon:'Target',color:'#586965'}
    ]));
    localStorage.setItem('local_members',JSON.stringify([
     {id:'m1',name:'QA участник 1',userId:'demo-local-user',color:'#11685A'},
     {id:'m2',name:'QA участник 2',userId:'qa-other',color:'#586965'}
    ]));
    localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:privacy,theme,initialBalance:1000,categoryBudgets:{food:500},mandatoryExpenses:[{id:'qa-bill',name:'Интернет',amount:140,day:15,remind:false},{id:'qa-paid',name:'Оплаченный счёт',amount:200,day:1,remind:false}],manualPaidExpenses:{[now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')]:['qa-paid']},...(customized?{enabledTabs:['overview','shopping'],widgets:[{id:'recent_transactions',overviewOrder:0,isVisible:true},{id:'month_chart',overviewOrder:1,isVisible:true},{id:'category_analysis',overviewOrder:2,isVisible:false},{id:'shopping',overviewOrder:3,isVisible:true},{id:'week_events',overviewOrder:4,isVisible:false}]}:{}),enableSmartReserve:true,savingsRate:0,manualReservedAmount:0,savingsAccountOpening:{amount:500,date:day(0).slice(0,10)},personalSavingsAccountOpening:{amount:300,date:day(0).slice(0,10)}}));
    localStorage.setItem('theme',theme);
    const original=window.matchMedia.bind(window);
    window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
   },{theme,privacy,customized});
   try{
    await page.goto(baseURL,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:30000});
    const enter=page.getByTestId('money-pilot-enter');
    await enter.waitFor({state:'visible',timeout:15000});
    assert.equal(await page.locator('[data-money-pilot]').count(),0,label+' legacy is default');
    await enter.click();
    const root=page.locator('[data-money-pilot]');
    await page.locator('[data-money-pilot], .terra-boot-error').first().waitFor({state:'visible',timeout:30000});
    assert.equal(await page.locator('.terra-boot-error').count(),0,label+' React startup error '+JSON.stringify({errors,consoleErrors:consoleErrors.slice(-8)}));
    await root.waitFor({state:'visible'});
    await page.waitForFunction(t=>document.querySelector('[data-money-pilot]')?.getAttribute('data-money-theme')===t,theme);
    await verifyHeritageFonts(page,label);
    const checkGeometry=async()=>{
     const issue=await root.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const small=[...el.querySelectorAll('button,input,select')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&(b.width<43.5||b.height<43.5);}).map(e=>e.getAttribute('aria-label')||e.textContent?.trim()||e.tagName);
      return {overflow:el.scrollWidth-el.clientWidth,documentOverflow:document.documentElement.scrollWidth-innerWidth,clipped:r.right>innerWidth+2||r.left< -2,small};
     });
     assert.ok(issue.overflow<=2&&issue.documentOverflow<=2&&!issue.clipped,label+' horizontal geometry '+JSON.stringify(issue));
     assert.deepEqual(issue.small,[],label+' touch targets');
    };
    const financeNav=root.locator('.money-heritage-budget-nav nav');
    const mainNav=root.getByRole('navigation',{name:width<1024?'Основная навигация Money':'Основные разделы Money',exact:true});
    const routeKeys={'Сводка':'money','Журнал':'journal','Счета':'accounts','Цели':'goals','Долги':'debts'};
    const budgetKeys={'План':'plan','Календарь':'calendar','Обязательства':'payments','Аналитика':'reports'};
    const openFinance=async(name)=>{
      if(budgetKeys[name]){
        if(await root.getAttribute('data-heritage-section')!=='budget'){
          const budget=mainNav.getByRole('button',{name:'Бюджет',exact:true});
          if(await budget.isVisible())await budget.click();
          else{await root.getByRole('button',{name:'Действия и настройки Money'}).click();await root.getByRole('group',{name:'Другие разделы'}).getByRole('button',{name:'Бюджет',exact:true}).click();}
        }
        await financeNav.getByRole('button',{name,exact:true}).click();
      }else{
        const main=mainNav.getByRole('button',{name:name==='Сводка'?'Обзор':name,exact:true});
        if(await main.isVisible())await main.click();
        else{await root.getByRole('button',{name:'Действия и настройки Money'}).click();await root.getByRole('group',{name:'Финансовые разделы'}).getByRole('button',{name,exact:true}).click();}
      }
    };
    const activeFinance=async(name)=>budgetKeys[name]?await financeNav.getByRole('button',{name,exact:true}).getAttribute('aria-current'):(await root.getAttribute('data-heritage-section')===routeKeys[name]?'page':null);
    if(width<1024){
      assert.ok(await mainNav.isVisible(),label+' primary mobile navigation');
      assert.equal(await mainNav.getByRole('button',{name:'Обзор',exact:true}).getAttribute('aria-current'),'page');
      assert.equal(await financeNav.isVisible(),false,label+' no duplicate finance navigation on overview');
      await openFinance('Журнал');assert.equal(await activeFinance('Журнал'),'page');
      await openFinance('Сводка');assert.equal(await activeFinance('Сводка'),'page');
    }
    const scope=root.getByRole('group',{name:'Область операций',exact:true});
    const setScope=async(value)=>{
      const selected=scope.getByRole('button',{name:value==='family'?'Семейный':'Личный',exact:true});
      await selected.click();
      assert.equal(await selected.getAttribute('aria-pressed'),'true');
      assert.equal(await scope.locator('button[aria-pressed="true"]').count(),1);
    };
    await setScope('family');
    if(width<=390||height<=420){
      for(const value of ['family','personal']){
        await setScope(value);
        const geometry=await scope.locator('button').evaluateAll(buttons=>buttons.map(el=>{const b=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);const t=range.getBoundingClientRect();return {width:b.width,height:b.height,fits:t.left>=b.left-1&&t.right<=b.right+1&&t.top>=b.top-1&&t.bottom<=b.bottom+1};}));
        assert.ok(geometry.every(g=>g.width>=43.5&&g.height>=43.5&&g.fits),label+' full scope labels and 44px targets '+JSON.stringify(geometry));
      }
      await setScope('family');
    }
    const inViewport=locator=>locator.evaluate(el=>{
      const r=el.getBoundingClientRect(),s=el.closest('.money-scroll').getBoundingClientRect();
      return r.top>=Math.max(0,s.top)-1&&r.bottom<=Math.min(innerHeight,s.bottom)+1;
    });
    const result=root.locator('.money-result strong');
    assert.match(await result.innerText(),privacy?/^•••$/:/829,89/);
    const available=root.getByTestId('money-available-hero');
    assert.match(await available.innerText(),privacy?/^•••$/:/1\s*509,77/);
    assert.match(await root.getByTestId('money-main-hero').innerText(),privacy?/^•••$/:/1\s*629,77/);
    assert.match(await root.getByTestId('money-savings-hero').innerText(),privacy?/^•••$/:/500 ₽/);
    assert.match(await root.getByTestId('money-hero-reserve').innerText(),privacy?/^•••$/:/120 ₽/);
    assert.equal(await root.evaluate(el=>getComputedStyle(el).getPropertyValue('--money-canvas').trim()),theme==='dark'?'#1C241E':'#F4F0E7');
    if(privacy)assert.equal(await root.locator('.money-bar').count(),0,label+' hidden chart');
    assert.equal(await page.locator('[data-terra-sidebar]:visible,[data-terra-tabbar]:visible').count(),0,label+' no duplicate legacy navigation');
    if(customized){
      assert.equal(await root.locator('[data-heritage-layout="custom"]').count(),1,label+' saved widget order retained');
      assert.deepEqual(await root.locator('[data-money-widget]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-money-widget'))),['recent_transactions','month_chart','shopping']);
      assert.equal(await root.locator('[data-money-panel="category_analysis"]').count(),0);
      assert.equal(await root.locator('.money-main-nav').getByRole('button',{name:'Планы',exact:true}).count(),0);
      const menu=root.getByRole('button',{name:'Действия и настройки Money'});
      await menu.click();
      const hidden=root.getByRole('group',{name:'Другие разделы'});
      await hidden.getByRole('button',{name:'Бюджет',exact:true}).waitFor();
      await hidden.getByRole('button',{name:'Планы',exact:true}).waitFor();
      await hidden.getByRole('button',{name:'Сервисы',exact:true}).waitFor();
      await page.screenshot({path:artifacts+'/'+label+'-catalog.png',animations:'disabled'});
      await page.keyboard.press('Escape');
    }else assert.equal(await root.locator('[data-heritage-layout="default"] .money-chart-section').count(),1,label+' chart belongs to Heritage overview');
    const plan=root.locator('[data-money-panel="plan"]');
    await plan.getByRole('heading',{name:'План месяца'}).waitFor({state:'visible'});
    assert.match(await plan.innerText(),/Продукты/);
    const recents=root.locator('[data-money-panel="recent_transactions"]');
    assert.equal(await recents.locator('[data-money-row]').count(),4,label+' overview recent rows');
    const obligations=root.locator('[data-money-panel="obligations"]');
    const due=obligations.getByRole('button',{name:/Интернет/});
    assert.match(await due.innerText(),/Частично оплачено/);
    if(!privacy)assert.match(await due.innerText(),/120 ₽/);
    else assert.doesNotMatch(await due.innerText(),/120 ₽/);
    assert.equal(await obligations.getByRole('button',{name:/Оплаченный счёт/}).count(),0,label+' paid obligation not shown as outstanding');
    assert.match(await obligations.innerText(),/Оплачено: 1 из 2/);
    if(customized){
      await root.getByRole('button',{name:'Предыдущий месяц',exact:true}).click();
      assert.match(await obligations.innerText(),/Оплачено: 0 из 2/,label+' selected month does not inherit manual paid state');
      await root.getByRole('button',{name:'Следующий месяц',exact:true}).click();
      assert.match(await obligations.innerText(),/Оплачено: 1 из 2/);
    }
    const accounts=root.locator('[data-money-panel="accounts"]');
    await accounts.getByRole('button',{name:/Счета и остатки/}).waitFor({state:'visible'});
    if(width===768){
      assert.ok(await accounts.evaluate(el=>el.getBoundingClientRect().width>=330),label+' tablet accounts column');
      for(const row of await accounts.locator('.money-row-copy strong').all()){
        assert.ok(await row.evaluate(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)*3+2),label+' readable account labels');
      }
    }
    assert.doesNotMatch(await accounts.innerText(),/1\s*509|1\s*629|500 ₽/,label+' overview does not repeat balance figures');
    if(!privacy){
      await setScope('personal');
      assert.match(await root.getByTestId('money-hero-scope').innerText(),/Семейные счета/);
      assert.match(await root.getByTestId('money-main-hero').innerText(),/1\s*629,77/);
      assert.match(await root.getByTestId('money-savings-hero').innerText(),/500 ₽/);
      await setScope('family');
      const availableBefore=await available.innerText();
      await root.getByRole('button',{name:'Предыдущий месяц',exact:true}).click();
      assert.equal(await available.innerText(),availableBefore,label+' current balance independent of report month');
      await root.getByRole('button',{name:'Следующий месяц',exact:true}).click();
    }
    // Contract §§4–5: the default overview is evidence before selection changes.
    await root.locator('.money-scroll').evaluate(el=>el.scrollTop=0);
    if(height<=420)assert.ok(await inViewport(available),label+' available balance visible without vertical scroll');
    if(width>=390){
      const heading=root.locator('.money-chart-section h2');
      assert.ok(await heading.evaluate(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)+2),label+' chart heading is compact');
    }
    const composition=await root.evaluate(el=>{
      const box=selector=>el.querySelector(selector)?.getBoundingClientRect();
      const hero=box('.money-balance-hero'),metrics=box('.money-heritage-metrics'),plan=box('[data-money-panel="plan"]'),chart=box('.money-chart-section');
      return {hero:hero?.toJSON(),metrics:metrics?.toJSON(),plan:plan?.toJSON(),chart:chart?.toJSON(),font:getComputedStyle(el.querySelector('.money-balance-hero>strong')).fontFamily};
    });
    assert.match(composition.font,/Literata/,label+' Heritage heading font family');
    if(!customized&&width>=1024)assert.ok(composition.hero.right<composition.metrics.left&&Math.abs(composition.hero.top-composition.metrics.top)<3&&composition.plan.top>=composition.hero.bottom&&composition.chart.top>=composition.metrics.bottom,label+' approved independent columns '+JSON.stringify(composition));
    if(!customized&&width<768)assert.ok(composition.hero.bottom<=composition.metrics.top&&composition.metrics.bottom<=composition.plan.top&&composition.plan.bottom<=composition.chart.top,label+' approved mobile hierarchy');
    await page.screenshot({path:artifacts+'/'+label+'-overview.png',animations:'disabled'});
    if(!privacy&&!customized&&width<768&&height>420){
      const readout=root.locator('.money-chart-readout');
      await readout.scrollIntoViewIfNeeded();
      const access=await readout.evaluate(el=>{
        const scroll=el.closest('.money-scroll'),nav=el.closest('[data-heritage-shell]').querySelector('.money-bottom-nav'),r=el.getBoundingClientRect(),s=scroll.getBoundingClientRect(),n=nav.getBoundingClientRect();
        const button=el.querySelector('button'),b=button.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
        return {top:r.top,bottom:r.bottom,scrollTop:scroll.scrollTop,scrollBounds:{top:s.top,bottom:s.bottom},navTop:n.top,hit:!!hit&&button.contains(hit)};
      });
      await writeFile(artifacts+'/'+label+'-chart-readout-geometry.json',JSON.stringify(access,null,2));
      assert.ok(access.top>=access.scrollBounds.top-1&&access.bottom<=Math.min(access.scrollBounds.bottom,access.navTop)+1&&access.hit,label+' chart readout reachable above navigation '+JSON.stringify(access));
      await page.screenshot({path:artifacts+'/'+label+'-chart-readout-reachable.png',animations:'disabled'});
      await root.locator('.money-scroll').evaluate(el=>el.scrollTop=0);
    }
    if(!customized&&height>420){
      const nav=root.getByRole('navigation',{name:'Финансовая навигация'});
      await openFinance('Счета');
      const pageAccounts=root.locator('[data-money-accounts]');
      await pageAccounts.waitFor({state:'visible'});
      assert.equal(await activeFinance('Счета'),'page');
      assert.ok(await pageAccounts.getByRole('heading',{name:'Счета и остатки',exact:true}).isVisible());
      const primary=pageAccounts.getByTestId('money-main-balance');
      const savings=pageAccounts.getByTestId('money-current-savings');
      const own=pageAccounts.getByTestId('money-personal-savings');
      await primary.waitFor({state:'visible'});
      if(privacy){
        assert.equal(await primary.innerText(),'•••');
        assert.equal(await savings.innerText(),'•••');
        assert.equal(await own.innerText(),'•••');
        assert.equal(await pageAccounts.getByRole('button',{name:'Пополнить',exact:true}).isEnabled(),false);
      }else{
        assert.match(await primary.innerText(),/1\s*629,77/);
        assert.match(await savings.innerText(),/500 ₽/);
        assert.match(await own.innerText(),/500,12/);
        assert.match(await pageAccounts.getByTestId('money-account-reserve').innerText(),/120 ₽/);
        assert.equal(await pageAccounts.locator('[data-money-account-transfer="qa-money-transfer"]').count(),1);
      }
      // I-03 account-specific layout regression: normal monetary values stay on one line.
      const amountsFit=await pageAccounts.locator('.money-account-card .money-data-line>strong').evaluateAll(nodes=>nodes.every(el=>{
        const range=document.createRange();range.selectNodeContents(el);
        const lines=new Set(Array.from(range.getClientRects()).filter(r=>r.width>0).map(r=>Math.round(r.top)));
        return lines.size<=1&&el.scrollWidth<=el.clientWidth+1;
      }));
      assert.ok(amountsFit,label+' account amounts stay together');
      const stacksFit=await pageAccounts.locator('.money-account-stack').evaluateAll(nodes=>nodes.length===2&&nodes.every(el=>{
        const [first,second]=el.children;
        if(!first||!second)return false;
        const gap=parseFloat(getComputedStyle(el).rowGap);
        return Math.abs(second.getBoundingClientRect().top-first.getBoundingClientRect().bottom-gap)<=2;
      }));
      assert.ok(stacksFit,label+' accounts independent stacks have no empty grid-row gap');
      await page.screenshot({path:artifacts+'/'+label+'-accounts.png',animations:'disabled'});
      if(!privacy){
        await pageAccounts.getByRole('button',{name:'Пополнить',exact:true}).click();
        const transfer=page.getByRole('dialog',{name:'Новая операция',exact:true});
        await transfer.waitFor({state:'visible'});
        assert.equal(await transfer.getByLabel('Направление перевода').inputValue(),'expense');
        await page.screenshot({path:artifacts+'/'+label+'-accounts-transfer.png',animations:'disabled'});
        await transfer.getByRole('button',{name:'Закрыть модальное окно'}).click();
        await transfer.waitFor({state:'hidden'});
        await pageAccounts.getByRole('button',{name:'Снять',exact:true}).click();
        await transfer.waitFor({state:'visible'});
        assert.equal(await transfer.getByLabel('Направление перевода').inputValue(),'income');
        await transfer.getByRole('button',{name:'Закрыть модальное окно'}).click();
        await transfer.waitFor({state:'hidden'});
      }
      await pageAccounts.getByRole('button',{name:'Настроить остатки',exact:true}).click();
      const settingsDialog=page.getByRole('dialog',{name:'Настройки',exact:true});
      await settingsDialog.waitFor({state:'visible'});
      await settingsDialog.getByRole('group',{name:'Общий накопительный счёт',exact:true}).waitFor({state:'visible'});
      await page.screenshot({path:artifacts+'/'+label+'-accounts-settings.png',animations:'disabled'});
      await page.keyboard.press('Escape');
      await settingsDialog.waitFor({state:'hidden'});
      await openFinance('Цели');
      const goalPage=root.locator('[data-money-goals]');
      await goalPage.waitFor({state:'visible'});
      assert.equal(await activeFinance('Цели'),'page');
      assert.equal(await goalPage.locator('[data-money-goal]').count(),3);
      const goal=goalPage.locator('[data-money-goal="qa-money-goal"]');
      assert.match(await goal.locator('[data-money-goal-current]').innerText(),privacy?/^•••$/:/125,55/);
      assert.match(await goal.locator('[data-money-goal-target]').innerText(),privacy?/^•••$/:/1\s*000/);
      if(privacy){
        assert.equal(await goalPage.getByRole('progressbar').count(),0);
        assert.equal(await goalPage.getByRole('button',{name:/Редактировать цель:/}).count(),0);
      }else{
        assert.ok(Math.abs(Number(await goal.getByRole('progressbar').getAttribute('aria-valuenow'))-12.555)<1e-8);
        assert.match(await goal.innerText(),/\b12%/);
        assert.equal(await goalPage.locator('[data-money-goal="qa-money-goal-done"]').getByRole('progressbar').getAttribute('aria-valuenow'),'100');
        assert.equal(await goalPage.locator('[data-money-goal="qa-money-goal-invalid"]').getByRole('progressbar').count(),0);
      }
      await checkGeometry();
      await page.screenshot({path:artifacts+'/'+label+'-goals.png',animations:'disabled'});
      await goalPage.getByRole('button',{name:'Перейти к счетам'}).click();
      await pageAccounts.waitFor({state:'visible'});
      await openFinance('Долги');
      const debtPage=root.locator('[data-money-debts]');
      await debtPage.getByRole('heading',{name:'Мои долги',exact:true}).waitFor({state:'visible'});
      assert.equal(await activeFinance('Долги'),'page');
      assert.equal(await page.locator('[data-tab-panel="services"]:visible').count(),0);
      assert.equal(await debtPage.getByRole('region',{name:'Сводка по долгам'}).isVisible(),true);
      await checkGeometry();
      await page.screenshot({path:artifacts+'/'+label+'-debts.png',animations:'disabled'});
      await debtPage.getByRole('button',{name:'Добавить долг',exact:true}).click();
      const debtDialog=debtPage.getByRole('dialog',{name:'Новый долг',exact:true});
      await debtDialog.waitFor({state:'visible'});
      const debtMode=debtDialog.getByRole('group',{name:'Расчёт взноса'});
      assert.equal(await debtMode.getByRole('button',{name:'Вручную'}).getAttribute('aria-pressed'),'true');
      const modeStyles=await debtMode.getByRole('button').evaluateAll(nodes=>nodes.map(el=>({
        background:getComputedStyle(el).backgroundColor,outline:getComputedStyle(el).boxShadow
      })));
      assert.notDeepEqual(modeStyles[0],modeStyles[1],label+' debt mode shows selected state');

      await page.screenshot({path:artifacts+'/'+label+'-debts-editor.png',animations:'disabled'});
      await debtDialog.getByRole('button',{name:'Отмена',exact:true}).click();
      await debtDialog.waitFor({state:'hidden'});
      await openFinance('Сводка');
      await debtPage.waitFor({state:'hidden'});
      await pageAccounts.waitFor({state:'hidden'});
      await root.getByRole('heading',{name:'Обзор',exact:true}).waitFor();
    }
    if(!privacy){
      assert.match(await plan.innerText(),/170,22/);
      const chart=root.getByRole('group',{name:'Расходы по неделям'});
      const bars=chart.getByRole('button');
      const chartGeometry=()=>bars.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect();return [r.x-p.x,r.y-p.y,r.width,r.height]}));
      const baseline=await chartGeometry();
      await bars.first().click();
      assert.equal(await bars.first().getAttribute('aria-pressed'),'true');
      assert.deepEqual(await chartGeometry(),baseline,label+' chart selection geometry');
      assert.ok(await bars.first().evaluate(el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'),label+' selected zero bucket is not a fake filled bar');
      await page.screenshot({path:artifacts+'/'+label+'-chart-selection.png',animations:'disabled'});
      await root.getByRole('button',{name:'По дням',exact:true}).click();
      const daily=root.getByRole('group',{name:'Расходы по дням'});
      await daily.waitFor({state:'visible'});
      assert.ok(await daily.getByRole('button').count()>=1,label+' real daily buckets');
      await daily.getByRole('button').first().click();
      assert.equal(await daily.getByRole('button').first().getAttribute('aria-pressed'),'true');
      await page.screenshot({path:artifacts+'/'+label+'-chart-days.png',animations:'disabled'});
      await root.getByRole('button',{name:'По неделям',exact:true}).click();
      await chart.waitFor({state:'visible'});
    }else{
      assert.equal(await plan.locator('[role="progressbar"]').count(),0,label+' private plan ratio');
    }
    await checkGeometry();
    const actions=root.getByRole('button',{name:'Действия и настройки Money'});
    await actions.click();
    for(const name of ['Уведомления','AI Ассистент','Настройки','Старый интерфейс'])await root.getByRole('button',{name,exact:true}).waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    assert.equal(await actions.getAttribute('aria-expanded'),'false');
    assert.ok(await actions.evaluate(el=>document.activeElement===el),label+' focus restored');
    await openFinance('Журнал');
    const rows=root.locator('[data-money-row]');
    assert.equal(await root.locator('[data-money-journal-day]').count(),new Date().getDate()>1?2:1,label+' journal grouped by calendar day');
    assert.equal(await rows.count(),4,label+' all records');
    assert.equal(await root.locator('[data-money-row="qa-money-food"] [data-money-icon]').getAttribute('data-money-icon'),'ShoppingBasket');
    assert.equal(await root.locator('[data-money-row="qa-money-income"] [data-money-icon]').getAttribute('data-money-icon'),'Briefcase');
    assert.equal(await root.locator('[data-money-row="qa-money-transfer"] [data-money-icon]').getAttribute('data-money-icon'),'transfer');
    if(width>=390)assert.ok(await root.locator('h1').evaluate(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)+2),label+' journal heading fits');
    await root.locator('.money-scroll').evaluate(el=>el.scrollTop=0);
    if(height<=420){
      const toggle=root.getByRole('button',{name:'Фильтры операций',exact:true});
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
      assert.equal(await root.getByLabel('Поиск операций').isVisible(),false);
      assert.ok(await inViewport(rows.first()),label+' first transaction visible with filters collapsed');
      await page.screenshot({path:artifacts+'/'+label+'-journal-all.png',animations:'disabled'});
      await toggle.click();
      await root.getByLabel('Поиск операций').waitFor({state:'visible'});
      assert.equal(await toggle.getAttribute('aria-expanded'),'true');
      await toggle.click();
      assert.equal(await root.getByLabel('Поиск операций').isVisible(),false);
      await toggle.click();
    }else await page.screenshot({path:artifacts+'/'+label+'-journal-all.png',animations:'disabled'});
    const filters=root.getByRole('group',{name:'Тип операции'});
    await filters.getByRole('button',{name:'Расходы',exact:true}).click();
    assert.equal(await rows.count(),2,label+' transfer excluded from expense');
    await filters.getByRole('button',{name:'Переводы',exact:true}).click();
    assert.equal(await rows.count(),1,label+' internal transfer filter');
    assert.match(await rows.first().innerText(),/Личный/);
    if(!customized && (width===390 || width===1440)){
     await rows.first().click();
     if(width>=1200) await root.getByRole('complementary',{name:'Детали операции'}).getByRole('button',{name:'Редактировать',exact:true}).click();
     const transferEditor=page.getByRole('dialog',{name:'Редактирование операции',exact:true});
     const title=transferEditor.getByRole('textbox',{name:'Название в истории'});
     const direction=transferEditor.getByRole('combobox',{name:'Направление перевода'});
     assert.equal(await title.inputValue(),'QA накопления',label+' saved transfer name remains intact');
     await title.fill('');
     assert.equal(await title.getAttribute('placeholder'),'На накопительный счёт');
     await direction.selectOption('income');
     assert.equal(await title.getAttribute('placeholder'),'С накопительного счёта');
     const noteContrast=await editorContrast(transferEditor.locator('[data-money-editor-field="note"] textarea'),'::placeholder');
     assert.ok(noteContrast>=4.5,label+' transfer note placeholder contrast '+noteContrast.toFixed(2));

     await page.screenshot({path:artifacts+'/'+label+'-transfer-editor.png',animations:'disabled'});
     await direction.selectOption('expense');
     await title.fill('QA накопления');
     await transferEditor.getByRole('button',{name:'Закрыть модальное окно'}).click();
     await transferEditor.waitFor({state:'hidden'});
    }
    await filters.getByRole('button',{name:'Все',exact:true}).click();
    await setScope('personal');
    assert.equal(await rows.count(),3,label+' personal history');
    assert.equal(await root.getByLabel('Участник',{exact:true}).count(),0,label+' no participant filter in personal scope');
    await setScope('family');
    const search=root.getByLabel('Поиск операций');
    await search.fill('QA продукты');
    // Both grocery rows have the "Продукты" category and a QA title.
    assert.deepEqual((await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.moneyRow))).sort(),['qa-money-family','qa-money-food'],label+' category-aware search');
    const resetJournal=root.getByRole('button',{name:'Сбросить фильтры',exact:true});
    await resetJournal.click();
    assert.equal(await search.inputValue(),'');
    assert.equal(await resetJournal.count(),0);
    const unfilteredCount=await rows.count();
    assert.ok(unfilteredCount>=2);
    await search.fill('no-such-operation-872901');
    assert.equal(await rows.count(),0);
    await resetJournal.click();
    assert.equal(await rows.count(),unfilteredCount);
    await search.fill('семейная покупка');
    assert.equal(await rows.count(),1,label+' unique title search');
    assert.equal(await rows.first().getAttribute('data-money-row'),'qa-money-family');
    assert.equal(await root.locator('.money-advanced-filters').getAttribute('open'),null,label+' advanced filters initially collapsed');
    await root.locator('.money-advanced-filters summary').click();
    await root.getByLabel('Категория',{exact:true}).waitFor({state:'visible'});
    await root.locator('.money-advanced-filters summary').click();
    await checkGeometry();
    await page.screenshot({path:artifacts+'/'+label+'-journal.png',animations:'disabled'});
    await rows.first().click();
    if(width>=1200){
     const inspector=root.getByRole('complementary',{name:'Детали операции'});
     await page.screenshot({path:artifacts+'/'+label+'-inspector.png',animations:'disabled'});
     await inspector.getByRole('button',{name:'Редактировать',exact:true}).click();
    }
    const editor=page.getByRole('dialog',{name:'Редактирование операции',exact:true});
    await editor.waitFor({state:'visible'});
    assert.equal(await page.locator('[data-money-editor]').count(),1,label+' real shared editor');
    const amount=editor.getByRole('textbox',{name:'Сумма операции'});
    await amount.fill('1250');
    assert.equal(await amount.inputValue(),'1250');
    // Contract §5: actual computed font, not merely a token in the CSS.
    const expectedFont=await root.evaluate(el=>getComputedStyle(el).fontFamily);
    const editorFont=await editor.locator('[data-terra-dialog-header] h2').evaluate(el=>getComputedStyle(el).fontFamily);
    assert.match(editorFont,/Literata/,label+' Heritage editor headline typography');
    assert.match(expectedFont,/Nunito Sans/,label+' Heritage body typography');
    assert.equal(await amount.evaluate(el=>getComputedStyle(el).fontFamily),expectedFont,label+' amount typography matches Money');
    assert.equal(await editor.locator('[data-money-amount-measure]').evaluate(el=>getComputedStyle(el).fontFamily),expectedFont,label+' amount width probe uses the same face');
    const save=editor.getByRole('button',{name:'Сохранить изменения',exact:true});
    const saveVisible=await save.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width>=44&&r.height>=43.5&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&!!hit&&el.contains(hit);});
    assert.ok(saveVisible,label+' fixed editor action visible and unoccluded');
    const footer=editor.locator('[data-terra-dialog-footer]');
    if(width<=390)assert.ok(await footer.evaluate(el=>el.getBoundingClientRect().height<=88),label+' compact editor footer');
    await footer.getByRole('button',{name:'Удалить операцию',exact:true}).click();
    await footer.getByRole('button',{name:'Подтвердить удаление',exact:true}).waitFor({state:'visible'});
    assert.equal(await save.isEnabled(),false,label+' save blocked during delete confirmation');
    await footer.locator('[data-money-editor-delete]').getByRole('button',{name:'Отмена',exact:true}).click();
    assert.ok(await save.isEnabled(),label+' cancellation restores edit action');
    await page.screenshot({path:artifacts+'/'+label+'-editor.png',animations:'disabled'});
    await editor.getByRole('button',{name:'Закрыть модальное окно'}).click();
    const guard=editor.locator('[data-money-draft-guard]');
    await guard.waitFor({state:'visible'});
    await page.screenshot({path:artifacts+'/'+label+'-draft-guard.png',animations:'disabled'});
    await guard.getByRole('button',{name:'Продолжить редактирование',exact:true}).click();
    assert.equal(await amount.inputValue(),'1250',label+' retained draft');
    await page.keyboard.press('Escape');
    await guard.waitFor({state:'visible'});
    await guard.getByRole('button',{name:'Продолжить редактирование',exact:true}).click();
    if(width===390||customized){
      await page.evaluate(()=>history.back());
      await guard.waitFor({state:'visible'});
      await guard.getByRole('button',{name:'Продолжить редактирование',exact:true}).click();
      assert.equal(await amount.inputValue(),'1250');
      await page.evaluate(()=>history.back());
      await guard.waitFor({state:'visible'});
    }else{
      await editor.getByRole('button',{name:'Закрыть модальное окно'}).click();
      await guard.waitFor({state:'visible'});
    }
    await guard.getByRole('button',{name:'Не сохранять',exact:true}).click();
    await editor.waitFor({state:'hidden'});
    assert.equal(await search.inputValue(),'семейная покупка',label+' journal context retained');
    await root.getByRole('button',{name:'Операция',exact:true}).click();
    const create=page.getByRole('dialog',{name:'Новая операция',exact:true});
    await create.waitFor({state:'visible'});
    await create.getByRole('button',{name:'Закрыть модальное окно'}).click();
    await create.waitFor({state:'hidden'});
    if(customized){
      await actions.click();
      await root.getByRole('group',{name:'Другие разделы'}).getByRole('button',{name:'Бюджет',exact:true}).click();
      await page.locator('[data-tab-panel="budget"]').waitFor({state:'visible'});
      await page.getByTestId('budget-metrics-desktop').waitFor({state:'visible'});
      await openFinance('Сводка');
      await root.waitFor({state:'visible'});
      assert.equal(await root.getByRole('group',{name:'Другие разделы'}).count(),0);
    }
    // Money 4.1 §§3–7: actual Budget routes inside the same financial shell.
    if(!customized&&(width===320||width===390||width===768||width===1440)){
      const nav=root.getByRole('navigation',{name:'Финансовая навигация'});
      await openFinance('План');
      const budget=root.locator('[data-money-budget]');
      await budget.waitFor({state:'visible'});
      const layout=budget.locator('[data-terra-layout="'+(width<768?'mobile':'desktop')+'"]');
      const openArea=async(name,area)=>{
        await openFinance(name);
        await page.waitForFunction(a=>document.querySelector('[data-money-budget]')?.getAttribute('data-money-area')===a,area);
        assert.equal(await activeFinance(name),'page');
      };
      assert.equal(await page.locator('[data-terra-sidebar]:visible,[data-terra-tabbar]:visible').count(),0,label+' one financial shell');
      assert.equal(await budget.getAttribute('data-money-area'),'plan');
      if(width>=1200){
        const columns=await layout.locator('[data-terra-grid="workspace"]').evaluate(el=>{
          const a=el.querySelector(':scope > [data-terra-stack="main"]').getBoundingClientRect();
          const b=el.querySelector(':scope > [data-terra-stack="aside"]').getBoundingClientRect();
          return {a:{x:a.x,y:a.y,right:a.right,w:a.width},b:{x:b.x,y:b.y,w:b.width},width:el.clientWidth};
        });
        assert.ok(Math.abs(columns.a.y-columns.b.y)<3&&columns.a.right<columns.b.x&&columns.a.w>columns.b.w&&columns.b.w>=330,label+' real two-column geometry '+JSON.stringify(columns));
      }
      const plan=layout.getByTestId('budget-planning');
      await plan.waitFor({state:'visible'});
      assert.deepEqual(await layout.locator('[data-money-budget-block]:visible').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('data-money-budget-block'))),['budget_limits'],label+' default plan contains only planning blocks');
      // Default Plan starts with the existing limits, not two full-height summaries.
      assert.equal(await layout.locator('[data-money-budget-block]:visible').first().getAttribute('data-money-budget-block'),'budget_limits',label+' plan hierarchy');
      if(width<768){
        const hierarchy=await layout.evaluate(el=>{
          const plan=el.querySelector('[data-testid="budget-planning"]');
          const summary=el.querySelector('[data-testid="budget-metrics-mobile"]');
          return !!(plan&&summary&&(plan.compareDocumentPosition(summary)&Node.DOCUMENT_POSITION_FOLLOWING));
        });
        assert.ok(hierarchy,label+' mobile plan precedes metrics');
      }
      assert.match(await plan.innerText(),/План и факт за месяц/);
      if(!privacy)assert.match(await plan.innerText(),/170,22/);
      await page.screenshot({path:artifacts+'/'+label+'-budget-plan.png',animations:'disabled'});
      await plan.getByRole('button',{name:'Изменить лимит: Продукты',exact:true}).click();
      const limit=plan.getByLabel(/Лимит в месяц/);
      await limit.fill('600,50');
      await page.screenshot({path:artifacts+'/'+label+'-budget-limit.png',animations:'disabled'});
      await openArea('Календарь','calendar');
      assert.equal(await plan.isVisible(),false,label+' calendar is separate');
      const calendar=layout.locator('[data-budget-block="budget_calendar"]');
      await calendar.waitFor({state:'visible'});
      assert.equal(await layout.getByRole('button',{name:/^Предыдущий месяц(?: в календаре)?$/}).count(),1,label+' one calendar period control');
      const day=calendar.locator('[data-budget-date-button][aria-current="date"]');
      await day.click();
      assert.equal(await day.getAttribute('aria-pressed'),'true');
      const calendarGeometry=await calendar.locator('[data-budget-calendar-amount]').evaluateAll(nodes=>nodes.map(el=>{
        const cell=el.closest('button[data-budget-date-button]').getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);
        const text=range.getBoundingClientRect(),style=getComputedStyle(el);
        return {fontSize:parseFloat(style.fontSize),lines:new Set([...range.getClientRects()].filter(r=>r.width>0).map(r=>Math.round(r.top))).size,fits:text.left>=cell.left-1&&text.right<=cell.right+1};
      }));
      await writeFile(artifacts+'/'+label+'-calendar-amount-geometry.json',JSON.stringify(calendarGeometry,null,2));
      assert.ok(calendarGeometry.length>0&&calendarGeometry.every(g=>g.fontSize>=12&&g.lines<=1&&g.fits),label+' readable unsplit calendar amounts '+JSON.stringify(calendarGeometry));
      await page.screenshot({path:artifacts+'/'+label+'-budget-calendar.png',animations:'disabled'});
      await layout.getByRole('button',{name:width<768?'Операции за выбранный день':'Операции за день',exact:true}).click();
      const detail=page.getByTestId('terra-day-detail');
      await detail.waitFor({state:'visible'});
      const dailyNet=detail.getByTestId('day-detail-net');
      const todayDay=await page.evaluate(()=>new Date().getDate());
      assert.match(await dailyNet.innerText(),privacy?/^•••$/:todayDay===1?/829,89/:/849,89/,label+' selected day exact result');
      assert.match(await detail.getByTestId('day-detail-income').innerText(),privacy?/^•••$/:/1\s*000,11/);
      assert.match(await detail.getByTestId('day-detail-expense').innerText(),privacy?/^•••$/:todayDay===1?/170,22/:/150,22/);
      await page.screenshot({path:artifacts+'/'+label+'-budget-day.png',animations:'disabled'});
      await detail.getByRole('button',{name:'Закрыть детали дня',exact:true}).click();
      await detail.waitFor({state:'hidden'});
      await openArea('Обязательства','payments');
      const payments=layout.locator('[data-budget-block="budget_payments"]');
      assert.equal(await layout.getByRole('heading',{name:'Обязательные платежи',exact:true}).count(),1,label+' one payments title');
      assert.match(await payments.innerText(),/Частичная оплата/);
      assert.match(await payments.innerText(),/Отмечено вручную/);
      await page.screenshot({path:artifacts+'/'+label+'-budget-payments.png',animations:'disabled'});
      await payments.getByRole('button',{name:'Редактировать обязательный платёж: Интернет',exact:true}).click();
      const bill=page.getByTestId('terra-mandatory-dialog');
      await bill.waitFor({state:'visible'});
      await page.screenshot({path:artifacts+'/'+label+'-budget-bill.png',animations:'disabled'});
      await bill.getByRole('button',{name:'Закрыть',exact:true}).click();
      await bill.waitFor({state:'hidden'});
      await openArea('Аналитика','reports');
      assert.ok(await layout.locator('[data-budget-block="budget_categories"]').isVisible());
      assert.equal(await plan.isVisible(),false,label+' analytics does not duplicate limit editing');
      await page.screenshot({path:artifacts+'/'+label+'-budget-reports.png',animations:'disabled'});
      const categoryPanel=layout.locator('[data-budget-block="budget_categories"]');
      await categoryPanel.getByRole('button',{name:'Аналитика трат',exact:true}).click();
      const analytics=page.getByTestId('transaction-drilldown');
      await analytics.waitFor({state:'visible'});
      assert.equal(await analytics.getAttribute('data-money-budget-dialog'),'true');
      if(!privacy){
        assert.match(await analytics.innerText(),/1\s*150,33/,label+' member turnover excludes internal transfers');
        assert.doesNotMatch(await analytics.innerText(),/1\s*350,45/,label+' transfer is not member turnover');
      }
      await page.screenshot({path:artifacts+'/'+label+'-budget-analytics-dialog.png',animations:'disabled'});
      await analytics.getByRole('button',{name:width<768?'Аналитика и график трат':'Аналитика и графики трат',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('[data-testid="transaction-drilldown"]')?.getAttribute('data-view')==='analytics');
      if(privacy){
        assert.equal(await analytics.getByTestId('drilldown-chart').count(),0,label+' private analytics chart hidden');
        assert.match(await analytics.innerText(),/График скрыт в режиме приватности/);
      }else{
        const plot=analytics.getByTestId('drilldown-chart');
        await plot.waitFor({state:'visible'});
        const grouping=analytics.getByRole('group',{name:'Группировка аналитики'});
        await grouping.getByRole('button',{name:'По неделям',exact:true}).click();
        assert.equal(await grouping.getByRole('button',{name:'По неделям',exact:true}).getAttribute('aria-pressed'),'true');
        await grouping.getByRole('button',{name:'По дням',exact:true}).click();
        assert.equal(await grouping.getByRole('button',{name:'По дням',exact:true}).getAttribute('aria-pressed'),'true');
        const series=analytics.getByRole('group',{name:'Состав графика'});
        await series.getByRole('button',{name:'Расходы',exact:true}).click();
        assert.equal(await series.getByRole('button',{name:'Расходы',exact:true}).getAttribute('aria-pressed'),'true');
        await series.getByRole('button',{name:'Все',exact:true}).click();
        const valuesToggle=analytics.getByText('Значения графика',{exact:true});
        await valuesToggle.click();
        const selected=analytics.getByTestId('analytics-values').getByRole('button').nth(todayDay-1);
        await selected.click();
        const readout=analytics.getByTestId('analytics-chart-readout');
        assert.match(await readout.innerText(),todayDay===1?/Расходы: −170,22 ₽/:/Расходы: −150,22 ₽/,label+' exact plotted expense excludes transfer');
        assert.match(await readout.innerText(),/Доходы: \+1\s*000,11 ₽/);
        assert.equal(await readout.getAttribute('data-selected'),'true');
        await valuesToggle.click();
      }
      await page.screenshot({path:artifacts+'/'+label+'-budget-chart.png',animations:'disabled'});
      await analytics.getByRole('button',{name:width<768?'Назад к операциям':'Реестр операций',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('[data-testid="transaction-drilldown"]')?.getAttribute('data-view')==='inspector');
      // Mobile swaps out the focused control when switching subviews.
      // Focus must stay in this dialog so Escape reaches its own handler.
      if(width<768){
        const close=analytics.getByRole('button',{name:'Закрыть или вернуться назад',exact:true});
        await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Закрыть или вернуться назад',{},{timeout:2500});
        assert.ok(await close.evaluate(el=>el===document.activeElement),label+' focus restored after analytics Back');
        await analytics.getByRole('button',{name:'Аналитика и график трат',exact:true}).click();
        await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Назад к операциям',{},{timeout:2500});
        await page.keyboard.press('Escape');
        await page.waitForFunction(()=>document.querySelector('[data-testid="transaction-drilldown"]')?.getAttribute('data-view')==='inspector');
        await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Закрыть или вернуться назад',{},{timeout:2500});
      }
      await page.keyboard.press('Escape');
      await analytics.waitFor({state:'hidden'});
      assert.ok(await categoryPanel.getByRole('button',{name:'Аналитика трат',exact:true}).evaluate(el=>el===document.activeElement),label+' focus returned to analytics trigger');
      await categoryPanel.getByRole('button',{name:'Категории',exact:true}).click();
      const picker=page.locator('[data-money-budget-dialog][role="dialog"]');
      await picker.waitFor({state:'visible'});
      await page.screenshot({path:artifacts+'/'+label+'-budget-categories-dialog.png',animations:'disabled'});
      await picker.getByRole('button',{name:'Закрыть',exact:true}).click();
      await picker.waitFor({state:'hidden'});
      await openArea('План','plan');
      assert.equal(await limit.inputValue(),'600,50',label+' limit draft preserved across workspace routes');
      await plan.getByRole('button',{name:'Закрыть',exact:true}).click();
      const issue=await budget.evaluate(el=>({overflow:el.scrollWidth-el.clientWidth,documentOverflow:document.documentElement.scrollWidth-innerWidth}));
      assert.ok(issue.overflow<=2&&issue.documentOverflow<=2,label+' budget geometry '+JSON.stringify(issue));
      await openFinance('Сводка');
      await budget.waitFor({state:'hidden'});
      await root.getByRole('heading',{name:'Обзор',exact:true}).waitFor();
    }
    // Money shopping shell shares navigation but keeps the real shopping module and its data lifecycle.
    const navName=width<1024?'Основная навигация Money':'Основные разделы Money';
    const moneyNavigation=root.getByRole('navigation',{name:navName,exact:true});
    await moneyNavigation.getByRole('button',{name:'Покупки',exact:true}).click();
    const shopping=page.locator('[data-money-workspace-shell="shopping"]');
    await shopping.waitFor({state:'visible'});
    await shopping.getByTestId('shopping-scroll-container').waitFor({state:'visible'});
    const shopNav=shopping.getByRole('navigation',{name:navName,exact:true});
    assert.equal(await shopNav.getByRole('button',{name:'Покупки',exact:true}).getAttribute('aria-current'),'page');
    assert.equal(await page.locator('[data-terra-sidebar]:visible,[data-terra-tabbar]:visible').count(),0,label+' no legacy navigation in Money shopping');
    if(width<=390&&height>420){
      const toolbar=shopping.locator('.money-shopping-tools');
      const fit=await toolbar.locator('button').evaluateAll(buttons=>buttons.length===4&&buttons.every(button=>{
        const bounds=button.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(button);
        return bounds.width>=44&&bounds.height>=44&&[...range.getClientRects()].filter(r=>r.width>0).every(r=>r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1);
      }));
      assert.ok(fit,label+' shopping toolbar actions fit without clipping');
    }
    const templates=shopping.getByRole('button',{name:'Быстрые списки',exact:true});
    await templates.click();
    assert.equal(await templates.getAttribute('aria-expanded'),'true',label+' real quick lists opened');
    await shopping.locator('#shopping-template-options').waitFor({state:'visible'});
    await templates.click();
    assert.equal(await templates.getAttribute('aria-expanded'),'false');
    const more=width<1024?shopNav.getByRole('button',{name:'Ещё',exact:true}):shopping.getByRole('button',{name:'Действия и настройки Money'});
    await more.click();
    const actionPanel=shopping.getByLabel('Дополнительные действия',{exact:true});
    await actionPanel.waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await actionPanel.waitFor({state:'hidden'});
    assert.ok(await more.evaluate(el=>el===document.activeElement),label+' shopping menu returns focus');
    const shopGeometry=await shopping.evaluate(el=>({overflow:el.scrollWidth-el.clientWidth,documentOverflow:document.documentElement.scrollWidth-innerWidth}));
    assert.ok(shopGeometry.overflow<=2&&shopGeometry.documentOverflow<=2,label+' shopping shell geometry '+JSON.stringify(shopGeometry));
    if(width>=768&&width<1024){
      assert.equal(await shopping.getByRole('button',{name:'Уведомления',exact:true}).count(),1,label+' one page notification control');
      assert.equal(await shopping.getByRole('button',{name:'Открыть уведомления',exact:true}).count(),0,label+' no duplicate global notification control');
    }
    if(width>=540&&width<768&&height<=420){
      const product=shopping.getByRole('button',{name:/Отметить как купленное:/}).first();
      await product.waitFor({state:'visible'});
      const measure=await product.evaluate(el=>{
        const item=el.getBoundingClientRect(),scroll=el.closest('[data-testid="shopping-scroll-container"]').getBoundingClientRect();
        const add=document.querySelector('.money-shopping-mobile-add').getBoundingClientRect();
        const search=document.querySelector('.money-shopping-mobile-search').getBoundingClientRect();
        return {visible:Math.min(item.bottom,scroll.bottom)-Math.max(item.top,scroll.top),height:item.height,sideBySide:search.left>=add.right&&Math.abs(search.top-add.top)<=8};
      });
      assert.ok(measure.sideBySide&&measure.visible>=Math.min(24,measure.height),label+' landscape first product and compact controls '+JSON.stringify(measure));
    }
    if([390,1440].includes(width)){
      const clear=shopping.getByRole('button',{name:'Очистить купленные товары',exact:true});
      await clear.waitFor();
      const clearRatio=await editorContrast(clear);
      assert.ok(clearRatio>=4.5,label+' completed clear contrast '+clearRatio.toFixed(2));
      if(width===390){
        const checkbox=shopping.getByRole('button',{name:'Отметить как купленное: QA товар',exact:true});
        const checkRatio=await editorContrast(checkbox,null,'borderTopColor');
        assert.ok(checkRatio>=3,label+' shopping checkbox contrast '+checkRatio.toFixed(2));
      }else{
        const quickAdd=shopping.getByRole('textbox',{name:'Быстрое добавление товаров',exact:true});
        const placeholderRatio=await editorContrast(quickAdd,'::placeholder');
        assert.ok(placeholderRatio>=4.5,label+' quick add placeholder contrast '+placeholderRatio.toFixed(2));
      }
    }
    await page.screenshot({path:artifacts+'/'+label+'-shopping.png',animations:'disabled'});
    // Exercise the actual affected tablet interval (901–1023), not only the 768px layout.
    if(width===768&&!customized){
      await page.setViewportSize({width:950,height});
      await shopping.getByTestId('shopping-scroll-container').waitFor({state:'visible'});
      assert.equal(await shopping.getByRole('button',{name:'Уведомления',exact:true}).count(),1,label+' 950px local notification control');
      assert.equal(await shopping.getByRole('button',{name:'Открыть уведомления',exact:true}).count(),0,label+' 950px no duplicated global notification');
      await page.screenshot({path:artifacts+'/'+label+'-shopping-950.png',animations:'disabled'});
      await page.setViewportSize({width,height});
    }
    // Wallet uses the existing real service and editor, not duplicated demo state.
    await shopping.getByRole('button',{name:'Карты лояльности',exact:true}).click();
    const wallet=page.locator('[data-money-workspace-shell="wallet"]');
    await wallet.waitFor({state:'visible'});
    await wallet.getByRole('heading',{name:'Мои карты',exact:true}).waitFor();
    assert.equal(await page.locator('[data-terra-sidebar]:visible,[data-terra-tabbar]:visible').count(),0,label+' Wallet keeps Money navigation');
    assert.equal(await wallet.getByRole('navigation',{name:navName,exact:true}).getByRole('button',{name:width<1024?'Ещё':'Сервисы',exact:true}).getAttribute('aria-current'),'page');
    const card=wallet.getByRole('button',{name:'Показать код: QA карта',exact:true});
    const walletSearch=wallet.getByRole('textbox',{name:'Поиск карт',exact:true});
    await walletSearch.fill('not-found-wallet-qa');
    await card.waitFor({state:'hidden'});
    await wallet.getByRole('button',{name:'Сбросить фильтры',exact:true}).click();
    await card.waitFor({state:'visible'});
    if(width>=1024){
      const size=await card.locator('..').boundingBox();
      assert.ok(size&&size.width<=520,label+' compact desktop card width '+JSON.stringify(size));
    }
    await card.click();
    const code=page.getByRole('dialog',{name:'Карта лояльности',exact:true});
    await code.waitFor({state:'visible'});
    assert.match(await code.innerText(),/123456789012/);
    const pin=code.getByRole('button',{name:'Закрепить карту',exact:true});
    await pin.click();
    assert.equal(await pin.getAttribute('aria-pressed'),'true',label+' card pinned');
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('budget.wallet-pins.v1:demo')||'[]').includes('qa-money-loyalty')),label+' device-local pin stored');
    await page.screenshot({path:artifacts+'/'+label+'-wallet-code.png',animations:'disabled'});
    await code.getByRole('button',{name:'Закрыть модальное окно',exact:true}).click();
    await code.waitFor({state:'hidden'});
    await wallet.getByRole('button',{name:'Редактировать карту',exact:true}).click();
    const editWallet=page.getByTestId('terra-wallet-editor');
    await editWallet.waitFor({state:'visible'});
    assert.equal(await editWallet.locator('#wallet-name').inputValue(),'QA карта');
    assert.equal(await editWallet.locator('#wallet-number').inputValue(),'123456789012');
    await editWallet.getByRole('button',{name:'Закрыть редактор карты',exact:true}).click();
    await editWallet.waitFor({state:'hidden'});
    await wallet.getByRole('button',{name:'Удалить карту',exact:true}).click();
    const deleteWallet=page.getByRole('alertdialog',{name:'Удалить карту?',exact:true});
    await deleteWallet.waitFor({state:'visible'});
    await deleteWallet.getByRole('button',{name:'Отмена',exact:true}).click();
    await deleteWallet.waitFor({state:'hidden'});
    await card.waitFor({state:'visible'});
    await wallet.getByRole('button',{name:'Добавить карту',exact:true}).click();
    const walletEditor=page.getByTestId('terra-wallet-editor');
    await walletEditor.waitFor({state:'visible'});
    assert.equal(await walletEditor.getAttribute('data-money-theme'),theme,label+' portal inherits Money theme');
    if(height<=480){
      const measured=await walletEditor.evaluate(el=>{
        const submit=el.querySelector('button[type="submit"]');
        const fieldset=el.querySelector('fieldset');
        const button=submit.getBoundingClientRect();
        const dialog=el.getBoundingClientRect();
        const x=button.left+button.width/2,y=button.top+button.height/2;
        return {buttonInside:button.top>=dialog.top&&button.bottom<=Math.min(dialog.bottom,window.innerHeight)+1,hit:submit.contains(document.elementFromPoint(x,y)),scrollable:fieldset.scrollHeight>fieldset.clientHeight};
      });
      assert.ok(measured.buttonInside&&measured.hit&&measured.scrollable,label+' landscape wallet save stays visible '+JSON.stringify(measured));
    }
    await page.screenshot({path:artifacts+'/'+label+'-wallet-editor.png',animations:'disabled'});
    await walletEditor.getByRole('button',{name:'Закрыть редактор карты',exact:true}).click();
    await walletEditor.waitFor({state:'hidden'});
    await page.screenshot({path:artifacts+'/'+label+'-wallet.png',animations:'disabled'});
    await wallet.getByRole('button',{name:'К покупкам',exact:true}).click();
    await shopping.waitFor({state:'visible'});
    await shopNav.getByRole('button',{name:'Обзор',exact:true}).click();
    await root.getByRole('heading',{name:'Обзор',exact:true}).waitFor({state:'visible'});
    await shopping.waitFor({state:'hidden'});
    if(!customized){
      await moneyNavigation.getByRole('button',{name:'Планы',exact:true}).click();
      const familyPlans=page.locator('[data-money-workspace-shell="plans"]');
      await familyPlans.waitFor({state:'visible'});
      const planNav=familyPlans.getByRole('navigation',{name:navName,exact:true});
      assert.equal(await planNav.getByRole('button',{name:'Планы',exact:true}).getAttribute('aria-current'),'page');
      assert.equal(await page.locator('[data-terra-sidebar]:visible,[data-terra-tabbar]:visible').count(),0,label+' Money family navigation');
      const mode=familyPlans.getByRole('combobox',{name:'Вид календаря',exact:true});
      for(const value of ['week','day','list','month']){
        await mode.selectOption(value);
        await familyPlans.locator('[data-plans-view="'+value+'"]').waitFor({state:'visible'});
      }
      await page.screenshot({path:artifacts+'/'+label+'-family-plans.png',animations:'disabled'});
      const addEvent=familyPlans.locator('[data-terra-mobile-header],.terra-plans-header').getByRole('button',{name:'Добавить событие',exact:true});
      await addEvent.click();
      const eventEditor=page.getByRole('dialog',{name:'Новый план',exact:true});
      await eventEditor.waitFor({state:'visible'});
      assert.equal(await eventEditor.getAttribute('data-money-theme'),theme,label+' event portal uses Money theme');
      for(const field of ['label','count']){
        const ratio=await editorContrast(eventEditor.locator('[data-event-participant-'+field+']'));
        assert.ok(ratio>=4.5,label+' event participant '+field+' contrast '+ratio.toFixed(2));
      }

      await page.screenshot({path:artifacts+'/'+label+'-family-event-editor.png',animations:'disabled'});
      await eventEditor.getByRole('button',{name:'Закрыть редактор события',exact:true}).click();
      await eventEditor.waitFor({state:'hidden'});
      await planNav.getByRole('button',{name:'Обзор',exact:true}).click();
      await root.getByRole('heading',{name:'Обзор',exact:true}).waitFor({state:'visible'});
    }
    // Existing settings catalog and notifications retain their actual handlers.
    await actions.click();
    let moneyMenu=root.getByLabel('Дополнительные действия',{exact:true});
    await moneyMenu.waitFor({state:'visible'});
    assert.equal(await moneyMenu.getByRole('button',{name:'На разбор',exact:true}).isDisabled(),true,label+' empty review guarded');
    await moneyMenu.getByRole('button',{name:'AI Ассистент',exact:true}).click();
    const aiDialog=page.getByTestId('terra-ai-dialog');
    await aiDialog.waitFor({state:'visible'});
    assert.equal(await aiDialog.getAttribute('data-money-theme'),theme,label+' assistant inherits Money theme');
    assert.equal(await aiDialog.getAttribute('data-money-ai-dialog'),'true');
    await page.screenshot({path:artifacts+'/'+label+'-assistant.png',animations:'disabled'});
    await aiDialog.getByRole('button',{name:'Закрыть чат',exact:true}).click();
    await aiDialog.waitFor({state:'hidden'});
    await actions.click();
    moneyMenu=root.getByLabel('Дополнительные действия',{exact:true});
    await moneyMenu.getByRole('button',{name:'Настройки',exact:true}).click();
    const settingsDialog=page.getByRole('dialog',{name:'Настройки',exact:true});
    await settingsDialog.waitFor({state:'visible'});
    assert.equal(await settingsDialog.getAttribute('data-money-theme'),theme);
    if(width===1440&&!customized){
      await settingsDialog.locator('[data-settings-nav="goals"]:visible').click();
      const goalsSettings=settingsDialog.getByRole('region',{name:'Накопительные цели',exact:true});
      const partial=goalsSettings.locator('article').filter({hasText:'QA отпуск'});
      const completed=goalsSettings.locator('article').filter({hasText:'QA покупка'});
      const invalid=goalsSettings.locator('article').filter({hasText:'QA старая цель'});
      assert.match(await partial.innerText(),/\b12%/);
      assert.match(await completed.innerText(),/\b100%/);
      assert.equal(await invalid.getByRole('progressbar').count(),0);
      assert.match(await invalid.innerText(),/Прогресс недоступен/);
    }
    const appearanceLink=settingsDialog.locator('[data-settings-nav="appearance"]:visible');
    if(width===390){
      await appearanceLink.focus();
      await page.keyboard.press('Enter');
      const back=settingsDialog.getByRole('button',{name:'Назад',exact:true});
      await back.waitFor();
      assert.ok(await back.evaluate(el=>el===document.activeElement),label+' focus enters mobile settings section');
      await page.keyboard.press('Enter');
      await appearanceLink.waitFor();
      assert.ok(await appearanceLink.evaluate(el=>el===document.activeElement),label+' focus returns to mobile settings catalog');
    }
    await appearanceLink.click();
    if([390,1440].includes(width)){
      const toggle=settingsDialog.getByRole('switch',{name:/Скрывать суммы/});
      const original=await toggle.getAttribute('aria-checked');
      for(const checked of ['true','false']){
        if(await toggle.getAttribute('aria-checked')!==checked)await toggle.click();
        await toggle.locator('.terra-settings-switch-track').evaluate(async el=>{
          await Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{})));
        });
        assert.equal(await toggle.getAttribute('aria-checked'),checked);
        const ratio=await editorContrast(toggle.locator('.terra-settings-switch-track > span'),null,'backgroundColor');
        assert.ok(ratio>=3,label+' settings switch contrast ('+checked+') '+ratio.toFixed(2));
      }
      if(await toggle.getAttribute('aria-checked')!==original)await toggle.click();
    }
    await page.screenshot({path:artifacts+'/'+label+'-settings.png',animations:'disabled'});
    await settingsDialog.getByRole('button',{name:'Закрыть настройки',exact:true}).click();
    await settingsDialog.waitFor({state:'hidden'});
    await actions.click();
    await moneyMenu.getByRole('button',{name:'Уведомления',exact:true}).click();
    const notifications=page.getByTestId('terra-notifications-dialog');
    await notifications.waitFor({state:'visible'});
    assert.equal(await notifications.getAttribute('data-money-theme'),theme);
    await page.screenshot({path:artifacts+'/'+label+'-notifications.png',animations:'disabled'});
    await notifications.getByRole('button',{name:'Закрыть',exact:true}).click();
    await notifications.waitFor({state:'hidden'});
    if(!customized){
      await actions.click();
      await moneyMenu.getByRole('button',{name:'Чат',exact:true}).click();
      const chatShell=page.locator('[data-money-workspace-shell="chat"]');
      await chatShell.waitFor({state:'visible'});
      await chatShell.getByTestId('chat-messages-scroll-container').waitFor({state:'visible'});
      assert.equal(await page.locator('[data-terra-sidebar]:visible,[data-terra-tabbar]:visible').count(),0,label+' Money chat navigation');
      const searchChat=chatShell.getByRole('button',{name:'Поиск',exact:true});
      await searchChat.click();
      await chatShell.getByRole('textbox',{name:'Поиск по сообщениям',exact:true}).fill('QA');
      await searchChat.click();
      if(width<768){
        await chatShell.getByRole('button',{name:'К спискам чатов',exact:true}).click();
        await chatShell.getByTestId('chat-topics-scroll-container').waitFor({state:'visible'});
        await chatShell.getByRole('button',{name:/Общий семейный чат/}).click();
      }
      await page.screenshot({path:artifacts+'/'+label+'-family-chat.png',animations:'disabled'});
      await chatShell.getByRole('navigation',{name:navName,exact:true}).getByRole('button',{name:'Обзор',exact:true}).click();
      await root.getByRole('heading',{name:'Обзор',exact:true}).waitFor({state:'visible'});
    }
    await actions.click();
    await root.getByRole('button',{name:'Старый интерфейс',exact:true}).click();
    await root.waitFor({state:'hidden'});
    await enter.waitFor({state:'visible'});
    assert.equal(new URL(page.url()).searchParams.has('money'),false,label+' opt-out');
    assert.deepEqual(errors,[],label+' runtime errors');
    passed++;console.log('PASS MONEY',label,'real React overview/journal, scopes, transfer, privacy, editor, fallback');
   }catch(error){
    await page.screenshot({path:artifacts+'/'+label+'-failure.png',animations:'disabled'}).catch(()=>{});
    failures.push(label+': '+String(error));console.error('FAIL MONEY',label,error,JSON.stringify({errors,consoleErrors:consoleErrors.slice(-8)}));
   }finally{await page.close();}
  }
 }
 assert.deepEqual(failures,[],'Money pilot failures across viewport/theme scenarios');
 console.log('Money pilot: '+passed+' viewport/theme/preference scenarios PASS (local demo, no real writes)');
}finally{
 await browser?.close();
 child.kill('SIGTERM');
}
