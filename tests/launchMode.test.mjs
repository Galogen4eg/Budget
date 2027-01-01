import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isInstalledApp} from '../utils/launchMode.ts';
const browser=(modes=[],apple=false)=>({navigator:{standalone:apple},matchMedia:q=>({matches:modes.includes(q)})});
test('local mode is available in installed launch contexts only',()=>{
 assert.equal(isInstalledApp(false,browser()),false);
 assert.equal(isInstalledApp(false,browser(['(display-mode: browser)'])),false);
 assert.equal(isInstalledApp(false,browser(['(display-mode: fullscreen)'])),false);
 assert.equal(isInstalledApp(false,browser(['(display-mode: standalone)'])),true);
 assert.equal(isInstalledApp(false,browser(['(display-mode: window-controls-overlay)'])),true);
 assert.equal(isInstalledApp(false,browser([],true)),true);
 assert.equal(isInstalledApp(true,browser()),true);
});
test('slow startup offers retry, not local data, including installed mobile app',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const app=read('App.tsx'),splash=read('components/TerraSplash.tsx'),login=read('components/LoginScreen.tsx'),html=read('index.html'),css=read('public/terra-splash.css');
 assert.match(app,/<TerraSplash slow=\{showSlowLoadFallback\} \/>/);
 assert.match(app,/if\(user&&!familyId&&!isOfflineMode\)return <TerraSplash failed/);
 assert.match(app,/setShowSlowLoadFallback\(true\);\}, 1500\)/);
 assert.match(app,/<LoginScreen installedApp=\{installedApp\}/);
 assert.match(login,/\{installedApp&&<footer/);
 assert.doesNotMatch(splash,/onDemo|автономном режиме/);
 assert.match(splash,/Повторить подключение/);
 const data=read('contexts/DataContext.tsx');
 assert.match(data,/if\(!isOfflineMode\)return unsubGlobal/);
 assert.match(data,/!authLoading && !isInitialLoad.current && !familyId && isOfflineMode/);
 assert.match(splash,/window.location.reload\(\)/);
 for(const source of [splash,html])assert.match(source,/class(?:Name)?="terra-splash-brand">SOLIS</);
 assert.doesNotMatch(css,/terra-desktop\.webp/);
 for(const source of [splash,html,css,app])assert.doesNotMatch(source,/terra-splash-art|terra-splash-image|terra-mobile\.webp|terraStartupMode/);
 for(const source of [splash,html]){assert.match(source,/class(?:Name)?="terra-splash-emblem" aria-hidden="true"/);assert.match(source,/class(?:Name)?="terra-splash-motion" aria-hidden="true"/);assert.match(source,/class(?:Name)?="terra-splash-caption" role="status"/);assert.doesNotMatch(source,/aria-valuenow|aria-valuemax|role="progressbar"|Terra\. Загружаем/);}
 assert.match(splash,/\{!failed&&<div className="terra-splash-motion"/);
 assert.match(css,/min-height:44px;min-width:44px/);
 assert.match(css,/\.terra-splash-actions button:focus-visible/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
