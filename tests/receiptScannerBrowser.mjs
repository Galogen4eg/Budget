// Run from the repository root with node tests/receiptScannerBrowser.mjs.
// Use the actual receipt UI and decoder with only DataContext substituted.
// Set CHROMIUM_EXECUTABLE for an existing system Chromium.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {toSVG} from '@bwip-js/generic';

const qr='t=20261126T1435&s=1460.07&fn=9999440300645512&i=18491&fp=293810293&n=1';
const screenshots=process.env.RECEIPT_SCREENSHOTS;
if(screenshots)await mkdir(screenshots,{recursive:true});
async function png(page,data){
 return Buffer.from(await page.evaluate(async svg=>{
    const im=new Image();im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await im.decode();
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0);
    return c.toDataURL('image/png').split(',')[1];
   },toSVG({bcid:'qrcode',text:data,scale:6,padding:5})),'base64');
}
const server=await createServer({
 server:{host:'127.0.0.1',port:0},
 plugins:[{
  name:'receipt-browser-fixture',enforce:'pre',
  resolveId(id,importer){
   if(id==='virtual:receipt-entry')return '\0receipt-entry';
   if(importer?.endsWith('/components/FnsReceiptScanner.tsx')&&id==='../contexts/DataContext')return '\0receipt-test-data';
  },
  load(id){
   if(id==='\0receipt-test-data')return 'export const useData=()=>({settings:{privacyMode:location.search.includes("private")}})';
   if(id==='\0receipt-entry')return 'import React from "react";import {createRoot} from "react-dom/client";import Receipt from "/components/FnsReceiptScanner.tsx";document.documentElement.classList.toggle("dark",location.search.includes("dark"));createRoot(document.querySelector("#root")).render(React.createElement(Receipt));';
  },
  configureServer(s){s.middlewares.use('/receipt-test',async(_req,res)=>{
   res.setHeader('content-type','text/html');
   res.end(await s.transformIndexHtml('/receipt-test','<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/terra-ui.css"><link rel="stylesheet" href="/terra-tailwind.css"><body style="background:var(--terra-canvas);color:var(--terra-ink)"><div id="root" class="p-3 sm:p-5 max-w-3xl mx-auto"></div><script type="module" src="/@id/virtual:receipt-entry"></script>'));
  });},
 }],
 optimizeDeps:{include:['react','react-dom/client','html5-qrcode','lucide-react','tesseract.js']},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
try{
 await server.listen();
 const url=server.resolvedUrls.local[0]+'receipt-test';
 for(const [width,scheme] of [[320,'light'],[390,'dark'],[1440,'light']]){
  const page=await browser.newPage({viewport:{width,height:800}});
  const offsite=[];await page.route('**/*',route=>{
   if(route.request().url().startsWith(url.replace('receipt-test','')))return route.continue();
   offsite.push(route.request().url());return route.abort();
  });
  page.setDefaultTimeout(7500);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+(scheme==='dark'?'?dark&private':''));
  const opener=page.getByRole('button',{name:'Сканировать чек',exact:true});
  await opener.click().catch(e=>{throw new Error(JSON.stringify(errors),{cause:e});});
  const scanner=page.getByRole('region',{name:'Сканирование чека'});
  const camera=scanner.getByRole('button',{name:'Открыть камеру'});
  assert.equal(await camera.evaluate(e=>document.activeElement===e),true);
  for(const control of [camera, scanner.getByRole('button',{name:'Из фотографии'}),scanner.getByRole('button',{name:'Закрыть сканер'})]){
   const box=await control.boundingBox(); assert.ok(box.width>=44&&box.height>=44,JSON.stringify(box));
  }
  if(screenshots)await page.screenshot({path:screenshots+'/open-'+width+'.png'});
  // This Chromium is deliberately not given a camera device.
  await camera.click();
  await scanner.getByRole('alert').getByText(/Камера недоступна/).waitFor();
  const photo=scanner.locator('input[type=file]');
  const feed=async data=>photo.setInputFiles({name:'qr.png',mimeType:'image/png',buffer:await png(page,data)});
  await feed('https://example.invalid/not-a-receipt');
  await scanner.getByRole('alert').getByText(/Это не QR-код кассового чека/).waitFor();
  await scanner.getByRole('button',{name:'Закрыть сканер'}).click();
  assert.equal(await opener.evaluate(e=>document.activeElement===e),true);
  await opener.click();
  await feed(qr);
  const result=page.getByRole('region',{name:'Реквизиты из QR-кода'});
  await result.getByText('26.11.2026 14:35').waitFor();
  assert.equal(await scanner.count(),0);
  assert.equal(await result.getByRole('heading').evaluate(e=>document.activeElement===e),true);
  if(scheme!=='dark')assert.match(await result.innerText(),/Приход/);
  if(scheme==='dark'){
   assert.doesNotMatch(await result.innerText(),/9999440300645512|460,07/);
   assert.equal(await page.locator('#receipt-qr-input').inputValue(),'');
  }else assert.match(await result.innerText(),/1[\s\u00a0]460,07/);
  assert.match(await result.innerText(),/Подлинность не проверена/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(screenshots)await page.screenshot({path:screenshots+'/result-'+width+'.png'});
  await page.locator('#receipt-qr-input').fill(qr.replace('n=1','n=2').replace('T1435','T1436'));
  await page.getByRole('button',{name:'Показать реквизиты'}).click();
  await result.getByText(scheme==='dark'?'26.11.2026 14:36':'Возврат прихода').waitFor();
  assert.deepEqual(errors,[]);
  assert.deepEqual(offsite,[]);
  console.log('PASS '+width+'px '+scheme+' camera denial, wrong/valid image, focus, manual, privacy and no offsite requests');
  await page.close();
 }
 if(process.env.RECEIPT_OCR==='1'){
  const page=await browser.newPage({viewport:{width:390,height:820}});
  const errors=[],outside=[],diagnostics=[];
  page.on('console',message=>{if(message.type()==='error')diagnostics.push(message.text().slice(0,240));});
  page.on('requestfailed',req=>diagnostics.push([req.url(),req.failure()]));
  page.on('response',res=>{if(/traineddata|worker\.min|wasm|receiptPhotoOcr/.test(res.url()))diagnostics.push([res.url(),res.status()]);});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   if(new URL(route.request().url()).origin===new URL(url).origin)return route.continue();
   outside.push(route.request().url());return route.abort();
  });
  await page.goto(url);
  const photo=page.getByLabel('Фотография чека');
  async function fixture(lines){
   const pixels=await page.evaluate(rows=>{
    const c=document.createElement('canvas');c.width=660;c.height=80+rows.length*55;
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
    g.fillStyle='#111';g.font='29px monospace';
    rows.forEach((row,i)=>g.fillText(row,29,56+i*55));
    return c.toDataURL('image/png').split(',')[1];
   },lines);
   return {name:'receipt.png',mimeType:'image/png',buffer:Buffer.from(pixels,'base64')};
  }
  const cases=[
   {rows:['КАССОВЫЙ ЧЕК','ООО МАГАЗИН','МОЛОКО 89.90','ХЛЕБ РЖАНОЙ 45.50','ИТОГО 135.40','НДС 10.00'],items:[/МОЛОКО\s+89,90/,/ХЛЕБ РЖАНОЙ\s+45,50/]},
   {rows:['КАССОВЫЙ ЧЕК','1. ЯБЛОКИ','1.250 x 120.00 = 150.00','2. САХАР','1 x 79.90 = 79.90','ИТОГО 250.00'],items:[/ЯБЛОКИ\s+150,00/,/САХАР\s+79,90/],mismatch:true},
  ];
  for(const item of cases){
   await photo.setInputFiles(await fixture(item.rows));
   const results=page.getByRole('region',{name:'Распознанные товары'});
   try{await results.waitFor({timeout:30000});}catch(e){throw new Error(JSON.stringify({page:await page.locator('body').innerText(),errors,diagnostics,outside}),{cause:e});}
   const contents=await results.innerText();
   for(const pattern of item.items)assert.match(contents,pattern);
   assert.equal(contents.includes('не совпала'),!!item.mismatch);
   console.log('PASS real OCR pixels '+item.items.map(i=>i.source).join(', '));
   if(screenshots)await page.screenshot({path:screenshots+'/ocr-'+(item.mismatch?'mismatch':'matched')+'.png'});
  }
  await photo.setInputFiles(await fixture(['СЛУЖЕБНЫЙ ТЕКСТ','БЕЗ ТОВАРНЫХ СТРОК']));
  await page.getByRole('alert').getByText(/Не нашли товарные строки/).waitFor({timeout:30000});
  assert.equal(await page.getByRole('region',{name:'Распознанные товары'}).count(),0);
  assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
  await page.close();
 }
 if(process.env.RECEIPT_FAKE_CAMERA==='1'){
  const dir=await mkdtemp(join(tmpdir(),'budget-qr-camera-'));
  let live;
  try{
   const seed=await browser.newPage();
   const image=join(dir,'receipt.png'), video=join(dir,'camera.y4m');
   await writeFile(image,await png(seed,qr));await seed.close();
   execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-loop','1','-framerate','8','-i',image,'-vf','scale=360:360:flags=neighbor,pad=640:480:(ow-iw)/2:(oh-ih)/2:white','-pix_fmt','yuv420p','-t','5',video]);
   live=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+video]});
   const page=await live.newPage({viewport:{width:390,height:800}});
   await page.addInitScript(()=>{
    window.receiptTracks=[];
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async(...args)=>{
     const stream=await get(...args);window.receiptTracks.push(...stream.getTracks());return stream;
    };
   });
   await page.goto(url);
   await page.getByRole('button',{name:'Сканировать чек',exact:true}).click();
   await page.getByRole('button',{name:'Открыть камеру'}).click();
   const result=page.getByRole('region',{name:'Реквизиты из QR-кода'});
   await result.getByText('26.11.2026 14:35').waitFor({timeout:15000});
   assert.match(await result.innerText(),/1460,07|1[\s\u00a0]460,07/);
   assert.equal(await page.evaluate(()=>window.receiptTracks.length>0&&window.receiptTracks.every(track=>track.readyState==='ended')),true);
   console.log('PASS camera video frame decoded and media tracks stopped');
  }finally{await live?.close();await rm(dir,{recursive:true,force:true});}
 }
}finally{await browser.close();await server.close();}
