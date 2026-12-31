export const COLOR_PALETTES = [
  { id: 'terra', name: 'Шалфей Terra', bg: 'from-[#4a7c59] via-[#3d6849] to-[#2c4d35]', hex: '#4a7c59' },
  { id: 'emerald', name: 'Изумруд', bg: 'from-[#277848] via-[#21683e] to-[#174e2d]', hex: '#277848' },
  { id: 'sapphire', name: 'Сапфир', bg: 'from-[#1d62cd] via-[#154fa9] to-[#0c3677]', hex: '#1d62cd' },
  { id: 'crimson', name: 'Красный', bg: 'from-[#dc2626] via-[#b91c1c] to-[#7f1d1d]', hex: '#dc2626' },
  { id: 'terracotta', name: 'Терракота', bg: 'from-[#ea580c] via-[#c2410c] to-[#9a3412]', hex: '#ea580c' },
  { id: 'teal', name: 'Тиловый', bg: 'from-[#0d9488] via-[#0f766e] to-[#115e59]', hex: '#0d9488' },
  { id: 'purple', name: 'Аметист', bg: 'from-[#7c3aed] via-[#6d28d9] to-[#4c1d95]', hex: '#7c3aed' },
  { id: 'slate', name: 'Графит', bg: 'from-[#334155] via-[#1e293b] to-[#0f172a]', hex: '#334155' },
  { id: 'amber', name: 'Янтарь', bg: 'from-[#d97706] via-[#b45309] to-[#78350f]', hex: '#d97706' },
  { id: 'indigo', name: 'Индиго', bg: 'from-[#4338ca] via-[#3730a3] to-[#312e81]', hex: '#4338ca' }
];

export const CATEGORIES = [
  { id: 'all', name: 'Все карты' },
  { id: 'groceries', name: 'Продукты' },
  { id: 'sport', name: 'Спорт и отдых' },
  { id: 'pharma', name: 'Аптеки' },
  { id: 'kids', name: 'Детям и одежда' },
  { id: 'cafe', name: 'Кафе и еда' },
  { id: 'auto', name: 'Авто и АЗС' },
  { id: 'other', name: 'Другое' }
];

export function resolveWalletColor(color?: string): string {
 const key=typeof color==='string'?color.trim().toLowerCase():undefined;
 return key&&/^#[0-9a-f]{6}$/.test(key)?key:COLOR_PALETTES.find(p=>p.id===key)?.hex ?? COLOR_PALETTES[0].hex;
}
/** Preserve the actual saved hue while bounding the brightest face endpoint
 * for white text. No unvalidated CSS or inferred loyalty balance. */
export function walletFaceTone(color?:string):string {
 const hex=resolveWalletColor(color),rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 const linear=(v:number)=>{const s=v/255;return s<=.04045?s/12.92:Math.pow((s+.055)/1.055,2.4);};
 const luminance=(v:number[])=>.2126*linear(v[0])+.7152*linear(v[1])+.0722*linear(v[2]);
 let mixed=rgb;for(let weight=1;luminance(mixed)>.14&&weight>0;){weight-=.04;mixed=rgb.map((v,i)=>Math.round(v*weight+[9,22,29][i]*(1-weight)));}
 return '#'+mixed.map(v=>v.toString(16).padStart(2,'0')).join('');
}
export function resolveWalletCategory(category?: string): string {
 return CATEGORIES.some(c=>c.id!=='all'&&c.id===category)?category!:'other';
}
export function walletCategoryLabel(category?: string): string {
 return CATEGORIES.find(c=>c.id===resolveWalletCategory(category))!.name;
}
export function walletMatchesSearch(card:{name:string;number:string},query:string):boolean {
 const normalize=(s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase();
 const q=normalize(query);
 return !q||normalize(card.name).includes(q)||normalize(card.number).includes(q);
}

 // Legacy values are represented by a separate editor option, not by "other".
 export const KEEP_WALLET_CATEGORY = '__keep_legacy_category__';
 export function walletEditorCategory(category?: string): string {
   return category === resolveWalletCategory(category) ? category : KEEP_WALLET_CATEGORY;
 }
 export function walletCategoryPatch(selection: string): {category?: string} {
   return selection === KEEP_WALLET_CATEGORY ? {} : {category:resolveWalletCategory(selection)};
 }
