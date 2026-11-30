import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
const out = 'artifacts/pin-isolated';
await mkdir(out, { recursive: true });
const server = await createServer({ configFile: false, plugins: [react()], server: { host: '127.0.0.1', port: 4179, strictPort: true } });
await server.listen();
let browser;
const failures = [];
try {
  browser = await chromium.launch({ headless: true });
  for (const [width,height] of [[320,568],[390,844],[1440,900]]) {
    for (const theme of ['light','dark']) {
      for (const reducedMotion of ['reduce','no-preference']) {
        const label = width+'x'+height+'-'+theme+'-'+reducedMotion;
        const ctx = await browser.newContext({ viewport: {width,height}, colorScheme:theme, reducedMotion });
        await ctx.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const outcome = () => page.locator('#result').getAttribute('data-outcome');
        const open = async mode => {
          await page.goto('http://127.0.0.1:4179/tests/fixtures/pin-isolated.html?mode='+mode+'&theme='+theme);
          await page.getByText(mode==='create'?'Создание кода':mode==='disable'?'Безопасность':'С возвращением',{exact:true}).waitFor();
        };
        const enter = async value => { for(const digit of value) await page.getByRole('button',{name:digit,exact:true}).click(); };
        const expectOutcome = async expected => {
          await page.waitForFunction(value => document.getElementById('result').dataset.outcome === value, expected);
          assert.equal(await outcome(),expected);
        };
        const scenario = async (name, fn) => {
          try { await fn(); console.log('PASS PIN',label,name); }
          catch(e) { failures.push({label,name,error:String(e)}); console.log('FAIL PIN',label,name,String(e)); await page.screenshot({path:out+'/'+label+'-'+name+'-failure.png'}).catch(()=>{}); }
        };
        try {
          await scenario('geometry',async()=>{
            await open('unlock');
            await page.screenshot({path:out+'/'+label+'-unlock.png'});
            for(const name of ['0','1','2','3','4','5','6','7','8','9','Отмена','Забыли код?']){
              const button=page.getByRole('button',{name,exact:true});
              const b=await button.boundingBox();
              assert.ok(b && b.x>=-0.01 && b.y>=-0.01 && b.x+b.width<=width+0.01 && b.y+b.height<=height+0.01, 'button outside viewport: '+name+' '+JSON.stringify(b));
              assert.ok(b.width>=44 && b.height>=44, 'undersized target: '+name);
              await button.click({trial:true,timeout:3000});
            }
          });
          await scenario('create-confirm',async()=>{
            await open('create'); await enter('2468');
            await page.getByText('Повторите код-пароль',{exact:true}).waitFor();
            assert.equal(await outcome(),null);
            await page.screenshot({path:out+'/'+label+'-confirm.png'});
            await enter('2468'); await expectOutcome('success');
          });
          await scenario('mismatch-recovery',async()=>{
            await open('create'); await enter('2468');
            await page.getByText('Повторите код-пароль',{exact:true}).waitFor();
            await enter('1111');
            await page.getByText('Неверный код',{exact:true}).waitFor();
            assert.equal(await outcome(),null);
            if(reducedMotion==='reduce'){
              const transform=await page.locator('.flex.gap-6.mt-4').evaluate(el=>getComputedStyle(el).transform);
              assert.ok(transform==='none'||transform==='matrix(1, 0, 0, 1, 0, 0)', 'unexpected motion '+transform);
            }
            await page.screenshot({path:out+'/'+label+'-error.png'});
            await page.getByText('Коды не совпадают. Еще раз.',{exact:true}).waitFor();
            await enter('2468');
            await page.getByText('Повторите код-пароль',{exact:true}).waitFor();
            await enter('2468'); await expectOutcome('success');
          });
          await scenario('unlock-retry',async()=>{
            await open('unlock'); await enter('1111');
            await page.getByText('Неверный код',{exact:true}).waitFor();
            assert.equal(await outcome(),null);
            await page.getByText('Введите код-пароль',{exact:true}).waitFor();
            await page.keyboard.type('2468',{delay:80}); await expectOutcome('success');
          });
          await scenario('disable',async()=>{await open('disable'); await enter('2468'); await expectOutcome('success');});
          await scenario('cancel-forgot',async()=>{
            await open('unlock'); await page.getByRole('button',{name:'Отмена',exact:true}).click(); await expectOutcome('cancel');
            await open('unlock'); await page.getByRole('button',{name:'Забыли код?',exact:true}).click(); await expectOutcome('forgot');
          });
          if(errors.length) failures.push({label,name:'pageerror',errors});
        } finally { await ctx.close(); }
      }
    }
  }
} finally { await browser?.close(); await server.close(); }
console.log('PIN SUMMARY',JSON.stringify({failures,profiles:12,scenariosPerProfile:6}));
if(failures.length) process.exitCode=1;
