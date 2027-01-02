import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};

// Every profile gets fresh synthetic data. No auth, calls to providers, or production writes.
function seed({year,theme}){
 const Native=Date,fixed=new Native(year,0,15,12).getTime();
 window.Date=new Proxy(Native,{
  construct:(target,args)=>Reflect.construct(target,args.length?args:[fixed]),apply:()=>new Native(fixed).toString(),
  get:(target,key)=>key==='now'?()=>fixed:Reflect.get(target,key)
 });
 const members=[
  {id:'m1',name:'QA Own',userId:'demo-local-user',isAdmin:true,color:'#4A7C59'},
  {id:'m2',name:'QA Other',userId:'other-local-user',isAdmin:false,color:'#3460AA'}
 ];
 const date=day=>year+'-01-'+String(day).padStart(2,'0');
 const owned={type:'expense',category:'food',memberId:'m1',userId:members[0].userId};
 const other={type:'income',category:'salary',memberId:'m2',userId:members[1].userId};
 const rows=[1,15,20,31].flatMap(d=>[
  {...owned,id:'own-'+d,amount:d,date:date(d),note:'QA Match '+d},
  {...other,id:'other-'+d,amount:50,date:date(d),note:'QA Other '+d}
 ]);
 rows.push({...owned,id:'savings',date:date(15),amount:3,note:'QA transfer',savingsAccountScope:'shared'});
 for(let i=0;i<25;i++)rows.push({...owned,id:'noise-'+i,amount:1,date:date(15),note:'Noise row '+i});
 localStorage.setItem('local_transactions',JSON.stringify(rows)); localStorage.setItem('local_members',JSON.stringify(members));
 localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:false,theme,initialBalance:1000,initialBalanceDate:(year-1)+'-12-01'}));
 localStorage.setItem('theme',theme);
 const nativeMedia=matchMedia.bind(window);
 window.matchMedia=q=>{const r=nativeMedia(q);return q==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};
}
export async function eachOperationsProfile(directory,exercise){
 const dist=path.resolve('dist'),out=path.resolve(directory);await mkdir(out,{recursive:true});
 const server=http.createServer(async(req,res)=>{try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  const file=path.resolve(dist,pathname==='/'?'index.html':decodeURIComponent(pathname.slice(1)));
  if(!file.startsWith(dist+path.sep))throw Error('outside dist');
  res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');res.end(await readFile(file));
 }catch{res.statusCode=404;res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--disable-gpu','--disable-background-networking']});
  for(const [width,theme,timezoneId] of [[1440,'light','Europe/Moscow'],[390,'dark','Europe/Moscow'],[320,'light','UTC']]){
   const tag=width+'-'+theme,year=2027;
   const context=await browser.newContext({viewport:{width,height:width<768?844:1080},timezoneId,serviceWorkers:'block',reducedMotion:width===320?'reduce':'no-preference'});
   const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   try{
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(seed,{year,theme});await page.goto(origin);
    await page.getByRole('button',{name:/Локальный демо-режим/}).click();await page.getByTestId('overview-scroll-container').waitFor();
    const baseline=await page.evaluate(()=>localStorage.getItem('local_transactions'));
    await exercise({page,year,tag,out,errors,baseline});
   }catch(error){console.error(tag,error);await page.screenshot({path:out+'/'+tag+'-failed.png'});throw error;}
   finally{await context.close();}
  }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
}
