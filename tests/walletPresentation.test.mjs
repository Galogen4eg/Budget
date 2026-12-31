import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveWalletColor, walletFaceTone, resolveWalletCategory, walletMatchesSearch, walletEditorCategory, walletCategoryPatch, KEEP_WALLET_CATEGORY } from '../utils/walletPresentation.ts';

const palette = [
 ['terra','#4a7c59'], ['emerald','#277848'], ['sapphire','#1d62cd'],
 ['crimson','#dc2626'], ['terracotta','#ea580c'], ['teal','#0d9488'],
 ['purple','#7c3aed'], ['slate','#334155'], ['amber','#d97706'], ['indigo','#4338ca']
];
test('all ten colors resolve from both stored HEX and legacy palette ID',()=>{
 for(const [id,hex] of palette){
  assert.equal(resolveWalletColor(id),hex);
  assert.equal(resolveWalletColor(hex.toUpperCase()),hex);
  assert.equal(resolveWalletColor(hex),hex);
 }
 assert.equal(resolveWalletColor(undefined),'#4a7c59');
});
test('category fallback is exclusive and does not mutate legacy values',()=>{
 for(const category of [undefined,'','all','legacy-category']) assert.equal(resolveWalletCategory(category),'other');
 for(const category of ['groceries','sport','pharma','kids','cafe','auto','other']) assert.equal(resolveWalletCategory(category),category);
 const card=Object.freeze({category:'legacy-category'});
 assert.equal(resolveWalletCategory(card.category),'other');
 assert.equal(card.category,'legacy-category');
});
test('search tolerates surrounding and repeated spaces without changing payload',()=>{
 const card=Object.freeze({name:'Детский Мир',number:'0012 AB 34'});
 assert.equal(walletMatchesSearch(card,'  детский   МИР  '),true);
 assert.equal(walletMatchesSearch(card,' 0012 AB 34 '),true);
 assert.equal(walletMatchesSearch(card,'   '),true);
 assert.equal(walletMatchesSearch(card,'missing'),false);
 assert.equal(card.number,'0012 AB 34');
});
test('all wallet presentations consume shared color resolver',()=>{
 for(const name of ['Wallet','WalletWidget','LoyaltyCardMobileModal']){
  const source=readFileSync(new URL('../components/'+name+'.tsx',import.meta.url),'utf8');
  assert.match(source,/resolveWalletColor\s*\(/);
 }
});

test('legacy category editor preserves absent and unknown categories until explicit reassignment',()=>{
 for(const card of [{name:'A'},{name:'B',category:''},{name:'C',category:'legacy'}]){
  const selection=walletEditorCategory(card.category);
  assert.equal(selection,KEEP_WALLET_CATEGORY);
  assert.deepEqual(walletCategoryPatch(selection),{});
  assert.deepEqual({...card,...walletCategoryPatch(selection)},card);
  assert.equal({...card,...walletCategoryPatch('other')}.category,'other');
  assert.equal({...card,...walletCategoryPatch('pharma')}.category,'pharma');
 }
 assert.equal(walletEditorCategory('other'),'other');
 assert.deepEqual(walletCategoryPatch('groceries'),{category:'groceries'});
});


test('safe custom stored RGB hues remain distinct, malformed CSS never enters the face, white ink contrast is bounded',()=>{
 const colors=['#1d8a7c','#2d8f75','#c97a3e','#234a5c','#ffffff','#fffd00','#010203'];
 assert.equal(new Set(colors.map(resolveWalletColor)).size,colors.length);
 for(const c of colors){assert.equal(resolveWalletColor(c.toUpperCase()),c);const tone=walletFaceTone(c);assert.match(tone,/^#[0-9a-f]{6}$/);const channel=i=>{const s=parseInt(tone.slice(i,i+2),16)/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};assert.ok(.2126*channel(1)+.7152*channel(3)+.0722*channel(5)<=.14);}
 assert.equal(new Set(colors.slice(0,4).map(walletFaceTone)).size,4);
 for(const c of ['#ffff','url(https://example.invalid)','red','var(--color)','#gggggg'])assert.equal(resolveWalletColor(c),'#4a7c59');
 const wallet=readFileSync(new URL('../components/Wallet.tsx',import.meta.url),'utf8');assert.match(wallet,/color: editingCard\?\.id&&!colorTouched.current&&editingCard.color\?editingCard.color:formColor/);assert.match(wallet,/colorTouched.current=true;setFormColor\(palette.hex\)/);
});
