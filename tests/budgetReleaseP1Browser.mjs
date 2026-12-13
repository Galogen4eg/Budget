import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:4188';
const server=spawn('npm',['run','preview','--','--host','127.0.0.1','--port','4188','--strictPort','--outDir','dist-money'],{stdio:'inherit',shell:process.platform==='win32'});
let browser;
const b=(s,n)=>s.getByRole('button',{name:n,exact:true});
try{
  let ready=false;
  for(let i=0;i<60&&!ready;i++){
    try{ready=(await fetch(origin,{signal:AbortSignal.timeout(700)})).ok;}catch{}
    if(!ready)await new Promise(r=>setTimeout(r,350));
  }
  assert.ok(ready,'isolated release preview starts');
  browser=await chromium.launch();
  for(const [width,height] of [[390,844],[1440,900]]){
    for(const theme of ['light','dark']){
      const page=await browser.newPage({viewport:{width,height},colorScheme:theme,reducedMotion:'reduce',isMobile:width<768,hasTouch:width<768,serviceWorkers:'block'});
      let resets=0;
      const label=width+' '+theme;
      try{
        await page.addInitScript(t=>{
          localStorage.setItem('theme',t);
          localStorage.setItem('local_settings',JSON.stringify({theme:t}));
          const original=matchMedia.bind(window);
          window.matchMedia=q=>q==='(display-mode: standalone)'?new Proxy(original(q),{get(o,k){
            const value=k==='matches'?true:Reflect.get(o,k,o);return typeof value==='function'?value.bind(o):value;
          }}):original(q);
        },theme);
        // All authentication traffic is mocked. The suite cannot reach real services.
        await page.route('**/*',async r=>{
          const url=new URL(r.request().url());
          if(url.origin===origin)return r.continue();
          if(url.hostname!=='identitytoolkit.googleapis.com')return r.abort();
          const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'*'};
          if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
          if(r.request().method()!=='POST')return r.abort();
          const reset=url.pathname.endsWith('sendOobCode');
          if(reset&&++resets===2)return r.fulfill({status:200,headers,json:{email:'qa@example.invalid'}});
          const message=reset?'OPERATION_NOT_ALLOWED':url.pathname.endsWith('signUp')?'EMAIL_EXISTS':'INVALID_LOGIN_CREDENTIALS';
          return r.fulfill({status:400,headers,json:{error:{code:400,message,errors:[{message,domain:'global',reason:'invalid'}]}}});
        });
        await page.goto(origin,{waitUntil:'domcontentloaded'});
        const loginToggle=b(page,'Войти');
        await loginToggle.waitFor();
        await page.getByLabel('Логин',{exact:true}).fill('qa@example.invalid');
        await page.getByLabel('Пароль',{exact:true}).fill('synthetic-only-password');
        await loginToggle.click();
        await page.getByText('Не удалось войти. Проверьте логин и пароль.',{exact:true}).waitFor();
        assert.equal(await page.getByLabel('Логин',{exact:true}).inputValue(),'qa@example.invalid');
        await b(page,'Регистрация').click();
        await b(page,'Создать аккаунт').click();
        await page.getByText('Логин уже занят, выберите другой',{exact:true}).waitFor();
        assert.equal(await page.getByLabel('Придумайте логин',{exact:true}).inputValue(),'qa@example.invalid');
        await b(page,'Вход').click();
        const resetOpen=b(page,'Забыли пароль?');await resetOpen.click();
        const reset=page.getByRole('dialog',{name:'Восстановление пароля'});
        const resetInput=reset.getByLabel('E-mail аккаунта',{exact:true});
        await resetInput.waitFor();
        assert.ok(await resetInput.evaluate(el=>document.activeElement===el),label+' reset initial focus');
        await resetInput.fill('test.reset');
        await b(reset,'Отправить').click();
        await reset.getByText(/Короткий логин не принимает письма/).waitFor();
        assert.equal(resets,0);
        await resetInput.fill('qa@example.invalid');
        await b(reset,'Отправить').click();
        await reset.getByText('Не удалось отправить письмо. Проверьте адрес и повторите попытку.',{exact:true}).waitFor();
        assert.equal(await reset.getByText('Письмо отправлено!',{exact:true}).count(),0);
        assert.ok(await resetInput.evaluate(el=>document.activeElement===el),label+' reset failure retains focus');
        await b(reset,'Отправить').click();
        await reset.getByText('Письмо отправлено!',{exact:true}).waitFor();
        assert.ok(await b(reset,'Понятно, закрыть').evaluate(el=>document.activeElement===el),label+' reset success focus');
        await b(reset,'Понятно, закрыть').click();
        await reset.waitFor({state:'hidden'});
        assert.ok(await resetOpen.evaluate(el=>document.activeElement===el),label+' reset focus restored');
        await b(page,'Локальный демо-режим').click();
        await page.getByTestId('money-pilot-enter').click();
        const root=page.locator('[data-money-pilot]');
        await root.waitFor();
        await b(root,'Операция').first().click();
        await b(page,'Выбрать категорию').click();
        const picker=page.getByRole('dialog',{name:'Выбор категории',exact:true});
        const category=b(picker,'Кафе и Рестораны');
        await category.waitFor();
        await category.focus();
        const original=await category.getAttribute('aria-expanded');
        await page.keyboard.press('Enter');
        assert.equal(await category.getAttribute('aria-expanded'),original==='true'?'false':'true');
        await page.keyboard.press('Space');
        assert.equal(await category.getAttribute('aria-expanded'),original);
        if(original==='false')await page.keyboard.press('Enter');
        const move=picker.getByRole('button',{name:/Перенести подкатегорию/}).first();
        await move.focus();
        await page.keyboard.press('Enter');
        const nested=page.getByRole('dialog',{name:'Перенос подкатегории',exact:true});
        await nested.waitFor();
        for(const key of [null,'Tab','Tab','Shift+Tab']){
          if(key)await page.keyboard.press(key);
          assert.ok(await nested.evaluate(el=>el.contains(document.activeElement)),label+' nested focus '+key);
        }
        await page.keyboard.press('Escape');
        await nested.waitFor({state:'hidden'});
        await picker.waitFor({state:'visible'});
        assert.ok(await move.evaluate(el=>document.activeElement===el),label+' nested focus restored');
        console.log('PASS release P1 auth and category keyboard',label);
      }finally{await page.close();}
    }
  }
}finally{await browser?.close();server.kill();}
