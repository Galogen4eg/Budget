// Isolated presentation QA with real Wallet UI and synthetic, in-memory cards.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const shots=process.env.WALLET_SCREENSHOTS;
if(shots)await mkdir(shots,{recursive:true});
const fixtures=[
 {id:'1',name:'Магазин у дома',number:'1234567890',category:'groceries',color:'#4a7c59',icon:'ShoppingBag',barcodeFormat:'code128',balance:'124 бонуса'},
 {id:'2',name:'Кофейня «Утро»',number:'COFFEE-42',category:'cafe',color:'#0d9488',icon:'Coffee',barcodeFormat:'qr',discount:'10%'},
 {id:'3',name:'Аптека Северного района с очень длинным названием',number:'83920411011',category:'pharma',color:'#4338ca',icon:'Pill',barcodeFormat:'code128'},
 {id:'4',name:'Спорт',number:'SPORT-1234',category:'sport',color:'#1d62cd',icon:'Dumbbell',barcodeFormat:'qr'},
 {id:'5',name:'Семейная заправка',number:'AUTOMOBILE-01',category:'auto',color:'#dc2626',icon:'Car',barcodeFormat:'qr'},
];
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
 name:'wallet-fixture',enforce:'pre',
 resolveId(id,importer){
  if(id==='virtual:wallet-fixture')return '\0wallet-fixture';
  if(importer?.endsWith('/components/Wallet.tsx')&&id==='../contexts/AuthContext')return '\0wallet-auth';
  if(importer?.endsWith('/components/Wallet.tsx')&&id==='../contexts/DataContext')return '\0wallet-data';
  if(importer?.endsWith('/components/Wallet.tsx')&&id==='../utils/db')return '\0wallet-db';
 },
 load(id){
  if(id==='\0wallet-auth')return 'export const useAuth=()=>{const p=new URLSearchParams(location.search),uid=p.get("account");return {familyId:uid?p.get("family")||"fixture-family":null,user:uid?{uid}:null,isOfflineMode:!uid}}';
  if(id==='\0wallet-data')return 'export const useData=()=>({})';
  if(id==='\0wallet-db')return 'export const addItem=updateItemStub,updateItem=updateItemStub,deleteItem=updateItemStub;function updateItemStub(){throw Error("fixture has no remote data")};';
  if(id==='\0wallet-fixture')return `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Wallet from '/components/Wallet.tsx';const p=new URLSearchParams(location.search);document.documentElement.classList.toggle('dark',p.get('theme')==='dark');function Fixture(){const [cards,setCards]=useState(p.has('empty')?[]:${JSON.stringify(fixtures)});return React.createElement(Wallet,{cards,setCards})};createRoot(document.querySelector('#root')).render(React.createElement(Fixture));`;
 },
 configureServer(s){s.middlewares.use('/wallet-fixture',async(_,res)=>{
  res.setHeader('content-type','text/html');
  res.end(await s.transformIndexHtml('/wallet-fixture','<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/terra-ui.css"><link rel="stylesheet" href="/terra-tailwind.css"><body style="background:var(--terra-canvas);color:var(--terra-ink)"><main id="root" class="p-3 sm:p-5 max-w-6xl mx-auto"></main><script type="module" src="/@id/virtual:wallet-fixture"></script>'));
 });},
}],optimizeDeps:{include:['react','react-dom/client','lucide-react','framer-motion','html5-qrcode','sonner','@bwip-js/generic']}});
let browser;
const button=(root,name)=>root.getByRole('button',{name,exact:true});
const screenshot=async(page,name)=>{if(shots)await page.screenshot({path:shots+'/'+name+'.png',animations:'disabled'});};
const fit=async(locator)=>{
 for(const el of await locator.all()){
  const box=await el.boundingBox();assert.ok(box&&box.width>=44&&box.height>=44,JSON.stringify(box));
 }
};
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 const url=server.resolvedUrls.local[0]+'wallet-fixture';
 for(const [width,height,theme] of [[320,568,'light'],[390,844,'dark'],[568,320,'dark'],[768,840,'light'],[1440,900,'light']]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.setDefaultTimeout(8500);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'?theme='+theme);
  const cards=page.locator('[data-wallet-card]');
  await cards.first().waitFor();
  await screenshot(page,'grid-'+theme+'-'+width);
  const initial=await cards.first().boundingBox();
  console.log('geometry',width,theme,'first card starts at',initial?.y,'height',initial?.height);
  if(process.env.WALLET_BASELINE==='1'){await page.close();continue;}
  await fit(cards.first().getByRole('button'));
  assert.equal(await cards.count(),fixtures.length);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const search=page.getByRole('textbox',{name:'Поиск карт'});
  await search.fill('COFFEE-42');
  assert.equal(await cards.count(),1);
  await button(page,'Очистить поиск карт').click();
  assert.equal(await cards.count(),fixtures.length);
  await page.getByRole('button',{name:/Продукты/}).click();
  assert.equal(await cards.count(),1);
  await search.fill('нет такого');
  await page.getByText('Карты не найдены',{exact:true}).waitFor();
  await button(page,'Сбросить фильтры').click();
  assert.equal(await cards.count(),fixtures.length);
  const list=page.getByTitle('Список',{exact:true});
  await list.click();assert.equal(await list.getAttribute('aria-pressed'),'true');
  await screenshot(page,'list-'+theme+'-'+width);
  const card=cards.filter({hasText:'Кофейня «Утро»'});
  const trigger=card.locator('[data-wallet-code-trigger]');
  await trigger.click();
  const modal=page.getByRole('dialog',{name:'Карта лояльности'});
  await modal.locator('[data-loyalty-code="qr"]').waitFor();
  assert.match(await modal.locator('[data-loyalty-code="qr"]').getAttribute('src'),/^data:image\/svg/);
  await screenshot(page,'code-'+theme+'-'+width);
  await page.keyboard.press('Escape');
  await modal.waitFor({state:'hidden'});
  await trigger.evaluate(el=>document.activeElement===el).then(ok=>assert.equal(ok,true));
  await button(card,'Редактировать карту').click();
  const edit=page.getByRole('dialog',{name:'Редактировать карту'});
  assert.equal(await edit.locator('#wallet-name').inputValue(),'Кофейня «Утро»');
  await screenshot(page,'edit-'+theme+'-'+width);
  await button(edit,'Отмена').click();
  await edit.waitFor({state:'hidden'});
  await button(card,'Удалить карту').click();
  const del=page.getByRole('alertdialog',{name:'Удалить карту?'});
  await button(del,'Отмена').click();
  assert.equal(await cards.count(),fixtures.length);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 if(process.env.WALLET_BASELINE!=='1'){
  const quick=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const cardUrls='?account=owner';
  await quick.goto(url+cardUrls);
  const cards=quick.locator('[data-wallet-card]');
  const target=quick.locator('[data-wallet-card="2"] [data-wallet-code-trigger]');
  await target.click();
  const dialog=quick.getByRole('dialog',{name:'Карта лояльности'});
  const pin=button(dialog,'Закрепить карту');
  await fit(pin);
  await pin.click();assert.equal(await pin.getAttribute('aria-pressed'),'true');
  await screenshot(quick,'pinned-code');
  await button(dialog,'Закрыть модальное окно').click();
  assert.equal(await cards.first().getAttribute('data-wallet-card'),'2');
  await screenshot(quick,'pinned-first');
  await quick.reload();
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute('data-wallet-card'),'2');
  await quick.context().setOffline(true);
  await target.click();
  await dialog.locator('[data-loyalty-code="qr"]').waitFor();
  assert.match(await dialog.locator('[data-loyalty-code="qr"]').getAttribute('src'),/^data:image\/svg/);
  await quick.context().setOffline(false);
  await quick.goto(url+'?account=other');
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute('data-wallet-card'),'1');
  await quick.goto(url+cardUrls+'&family=another');
  await cards.first().waitFor();
  assert.equal(await cards.first().getAttribute('data-wallet-card'),'1');
  await quick.goto(url+cardUrls);
  await target.click();await pin.click();
  assert.equal(await pin.getAttribute('aria-pressed'),'false');
  await button(dialog,'Закрыть модальное окно').click();
  assert.equal(await cards.first().getAttribute('data-wallet-card'),'1');
  await quick.close();
  console.log('PASS pin/unpin, ranking, reload persistence, user/family isolation and loaded Wallet QR with network off');
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(url+'?empty');
  await page.getByText('Карт пока нет',{exact:true}).waitFor();
  await screenshot(page,'empty');
  await button(page,'Добавить карту').click();
  const editor=page.getByRole('dialog',{name:'Новая карта'});
  await button(editor,'Сканировать карту или фото').click();
  await editor.getByRole('region',{name:'Сканирование карты'}).waitFor();
  await button(editor,'Закрыть сканер').click();
  await editor.locator('#wallet-name').fill('Карта для теста');
  await editor.locator('#wallet-number').fill('7896541230');
  await button(editor,'Добавить в кошелёк').click();
  await page.getByText('Карта для теста',{exact:true}).waitFor();
  console.log('PASS search, clear, categories, view mode, local QR, modal focus/close, edit/cancel, delete/cancel, empty/add and scanner entry');
 }
}finally{await browser?.close();await server.close();}
