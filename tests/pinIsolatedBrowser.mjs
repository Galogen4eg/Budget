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
const profiles = [[375,812],[430,932],[768,1024],[1024,768],[1920,1080],[844,390],[568,320],[320,400]];
let passed=0;
try {
  browser = await chromium.launch({ headless: true });
  for (const [width,height] of profiles) {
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
          await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.terra-pin-content')).opacity)===1);
        };
        const contrast = async (selector, surface, property = 'color', minimum = 4.5) => {
          const values = await page.evaluate(({selector,surface,property}) => {
            const fg = document.querySelector(selector), bg = document.querySelector(surface);
            if (!fg || !bg) throw new Error('Missing contrast target: ' + selector + ' / ' + surface);
            return [getComputedStyle(fg)[property], getComputedStyle(bg).backgroundColor];
          }, {selector,surface,property});
          const luminance = color => {
            const match = /^rgba?\(([^)]+)\)$/.exec(color);
            assert.ok(match, 'Expected RGB color: ' + color);
            const c = match[1].split(',').map(Number);
            assert.ok(c.length === 3 || c[3] === 1, 'Expected opaque color: ' + color);
            const [r,g,b] = c.slice(0,3).map(v => v/255).map(v => v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
            return r*.2126+g*.7152+b*.0722;
          };
          const [a,b] = values.map(luminance).sort((a,b)=>b-a);
          const ratio = (a+.05)/(b+.05);
          console.log('PIN CONTRAST',label,selector,property,values.join(' / '),ratio.toFixed(3));
          assert.ok(ratio>=minimum, selector+' contrast '+ratio+' < '+minimum);
        };
        const enter = async value => { for(const digit of value) await page.getByRole('button',{name:digit,exact:true}).click(); };
        const expectOutcome = async expected => {
          await page.waitForFunction(value => document.getElementById('result').dataset.outcome === value, expected);
          assert.equal(await outcome(),expected);
        };
        const scenario = async (name, fn) => {
          try { await fn(); passed++; console.log('PASS PIN',label,name); }
          catch(e) { failures.push({label,name,error:String(e)}); console.log('FAIL PIN',label,name,String(e)); await page.screenshot({path:out+'/'+label+'-'+name+'-failure.png'}).catch(()=>{}); }
        };
        try {
          await scenario('geometry',async()=>{
            await open('unlock');
            await page.screenshot({path:out+'/'+label+'-unlock.png'});
            const controls=['0','1','2','3','4','5','6','7','8','9','Отмена','Забыли код?'].map(name=>[name,page.getByRole('button',{name,exact:true})]);
            controls.push(['delete',page.locator('.terra-pin-grid button').last()]);
            for(const [name,button] of controls){
              if(height<=400) await button.scrollIntoViewIfNeeded();
              const b=await button.boundingBox();
              console.log('PIN GEOMETRY',label,name,JSON.stringify(b));
              assert.ok(b && b.x>=-0.01 && b.y>=-0.01 && b.x+b.width<=width+0.01 && b.y+b.height<=height+0.01, 'button outside viewport: '+name+' '+JSON.stringify(b));
              assert.ok(b.width>=44-1/1024 && b.height>=44-1/1024, 'undersized target: '+name);
              await button.click({trial:true,timeout:3000});
            }
            if(height<=400) await page.screenshot({path:out+'/'+label+'-scroll-end.png'});
            assert.ok(await page.locator('.terra-pin-screen').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'horizontal overflow');
          });
          await scenario('computed-contrast',async()=>{
            await open('unlock');
            const root = page.locator('.terra-pin-screen');
            const canvas = await root.evaluate(el=>({bg:getComputedStyle(el).backgroundColor,token:getComputedStyle(el).getPropertyValue('--terra-canvas').trim()}));
            assert.equal(canvas.token.toUpperCase(),theme==='dark'?'#151716':'#F6F1E8');
            assert.equal(canvas.bg,theme==='dark'?'rgb(21, 23, 22)':'rgb(246, 241, 232)');
            await contrast('.terra-pin-screen h2','.terra-pin-screen');
            await contrast('.terra-pin-status','.terra-pin-screen');
            await contrast('.terra-pin-recovery button','.terra-pin-screen');
            await contrast('.terra-pin-digit','.terra-pin-digit');
            await contrast('.terra-pin-dot','.terra-pin-screen','borderTopColor',3);
            await contrast('.terra-pin-digit','.terra-pin-screen','borderTopColor',3);
            await page.keyboard.press('Tab');
            const focused=page.locator('.terra-pin-screen button:focus-visible');
            assert.equal(await focused.count(),1);
            const outline=await focused.evaluate(el=>({style:getComputedStyle(el).outlineStyle,width:parseFloat(getComputedStyle(el).outlineWidth)}));
            assert.ok(outline.style==='solid'&&outline.width>=2);
            await contrast('.terra-pin-screen button:focus-visible','.terra-pin-screen','outlineColor',3);
            await page.keyboard.press('2');
            await page.waitForFunction(()=>document.querySelectorAll('.terra-pin-dot[data-filled="true"]').length===1);
            await page.keyboard.press('Backspace');
            await page.waitForFunction(()=>document.querySelectorAll('.terra-pin-dot[data-filled="true"]').length===0);
            await enter('1111');
            await page.getByText('Неверный код',{exact:true}).waitFor();
            // The color transition lasts 150ms; sample the settled error before the 500ms reset.
            await page.waitForFunction(()=>getComputedStyle(document.querySelector('.terra-pin-status')).color === (document.documentElement.classList.contains('dark')?'rgb(212, 160, 154)':'rgb(150, 63, 57)'),{},{timeout:420});
            await contrast('.terra-pin-status','.terra-pin-screen');
            await open('create');
            await contrast('.terra-pin-create-icon','.terra-pin-icon','color',3);
            await page.screenshot({path:out+'/'+label+'-create.png'});
            await open('disable');
            await contrast('.terra-pin-status','.terra-pin-screen');
            await page.screenshot({path:out+'/'+label+'-disable.png'});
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
              const transform=await page.locator('.terra-pin-dots').evaluate(el=>getComputedStyle(el).transform);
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
console.log('PIN SUMMARY',JSON.stringify({failures,profiles:profiles.length*4,scenariosPerProfile:7,passed,expected:profiles.length*4*7}));
if(failures.length) process.exitCode=1;
