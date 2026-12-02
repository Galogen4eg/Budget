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
 const key=color?.trim().toLowerCase();
 return COLOR_PALETTES.find(p=>p.id===key||p.hex===key)?.hex ?? COLOR_PALETTES[0].hex;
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
