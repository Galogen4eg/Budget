import {AnimatePresence} from 'framer-motion';
import React, { useState, useMemo, useEffect } from 'react';
import {Plus,Check,ChevronDown,Tag,Phone} from 'lucide-react';
import { Category, LearnedRule, AppSettings, Transaction } from '../types';
import { DEFAULT_RULES } from '../constants';
import { toast } from 'sonner';

import {categoryScope} from '../utils/categoryCatalog';
import {SettingsTabs,SettingsEditorDialog,SettingsEditButton} from './SettingsEditors';
import {INITIAL_CATEGORIES,getIconById} from '../constants';
import {resolveCategoryIconId} from '../utils/categoryIconId';
export interface CategoriesSettingsProps {
 categories:Category[];
 onUpdateCategories:(categories:Category[])=>void|Promise<void>;
 onDeleteCategory?:(id:string)=>void|Promise<void>;
 learnedRules:LearnedRule[];
 onUpdateRules:(rules:LearnedRule[]|((prev:LearnedRule[])=>LearnedRule[]))=>void|Promise<void>;
 localRuleIds?:readonly string[];
 onDeleteRule?:(id:string)=>Promise<void>;
 canDeleteCategory?:boolean;
 solis?:boolean;
 onOpenLimits?:()=>void;
 categoryReadOnly?:boolean;
 settings:AppSettings;
 transactions?:Transaction[];
 onUpdateTransactions?:(transactions:Transaction[])=>void;
}
// Use the shared icon resolver, retaining the existing options and all default category glyphs.
const CATEGORY_ICONS = [
 {id:'ShoppingBasket',label:'Продукты'},
 {id:'Utensils',label:'Кафе'},
 {id:'Coffee',label:'Кофе'},
 {id:'Home',label:'Дом'},
 {id:'Car',label:'Авто'},
 {id:'HeartPulse',label:'Аптека'},
 {id:'Dumbbell',label:'Спорт'},
 {id:'GraduationCap',label:'Учеба'},
 {id:'Baby',label:'Дети'},
 {id:'Dog',label:'Питомцы'},
 {id:'CreditCard',label:'Платежи'},
 {id:'Zap',label:'ЖКХ'},
 {id:'Plane',label:'Поездки'},
 {id:'Gamepad2',label:'Игры'},
 {id:'ShoppingBag',label:'Покупки'},
 {id:'Scissors',label:'Уход'},
 {id:'Fuel',label:'АЗС'},
 {id:'Wrench',label:'Ремонт'},
 {id:'FileText',label:'Счета'},
 {id:'Film',label:'Кино'},
 {id:'Trees',label:'Парки'},
 {id:'FastForward',label:'Фастфуд'},
 {id:'Shirt',label:'Одежда'},
 {id:'PiggyBank',label:'Копилка'},
];
for(const category of INITIAL_CATEGORIES){
 const id=resolveCategoryIconId(category.icon);
 if(!CATEGORY_ICONS.some(item=>item.id===id))CATEGORY_ICONS.push({id,label:category.label});
}
function categoryIconOptions(current:string){
 const id=resolveCategoryIconId(current);
 return CATEGORY_ICONS.some(item=>item.id===id)?CATEGORY_ICONS:[{id,label:'Текущий значок'},...CATEGORY_ICONS];
}

const PRESET_COLORS = [
  '#3E6B4E', '#52796F', '#3B82F6', '#06B6D4', 
  '#8B5CF6', '#B94B32', '#C59A45', '#64748B'
];


type CatDraft={id:string;label:string;color:string;icon:string;parentId:string;transactionType:'income'|'expense';creating:boolean};
type RuleDraft={id:string;keywords:string;target:string;phone:boolean;payee:string;original?:LearnedRule};
const norm=(value:string)=>value.trim().toLocaleLowerCase('ru-RU').replace(/ё/g,'е');
const phoneRule=(rule:LearnedRule)=>(rule.keywords?.length?rule.keywords:[rule.keyword]).some(v=>{const digits=v.replace(/\D/g,'');return (digits.length===10||digits.length===11)&&/^[+\d\s()-]+$/.test(v);});
const makeId=(prefix:string)=>prefix+'_'+(globalThis.crypto?.randomUUID?.()??Date.now().toString()+Math.random().toString(36).slice(2));
const CategoryGlyph=({cat}:{cat:Category})=><span data-category-glyph={cat.id} data-icon-id={resolveCategoryIconId(cat.icon)} aria-hidden="true" className="terra-settings-glyph w-8 h-8 flex items-center justify-center shrink-0" style={{'--settings-glyph-color':cat.color||'#4A7C59'} as React.CSSProperties}>{getIconById(cat.icon,20)}</span>;

export const CategoriesSettings:React.FC<CategoriesSettingsProps>=({categories,onUpdateCategories,onDeleteCategory,learnedRules,onUpdateRules,localRuleIds=[],onDeleteRule,canDeleteCategory=false,transactions=[],settings,solis=false,onOpenLimits,categoryReadOnly=false})=>{
 const [tab,setTab]=useState<'categories'|'rules'>('categories'),[catFilter,setCatFilter]=useState<'all'|'expense'|'income'>('all'),[ruleFilter,setRuleFilter]=useState<'all'|'phones'|'unassigned'>('all');
 const [search,setSearch]=useState(''),[ruleSearch,setRuleSearch]=useState(''),[expanded,setExpanded]=useState<Record<string,boolean>>({});
 const [catDraft,setCatDraft]=useState<CatDraft|null>(null),[ruleDraft,setRuleDraft]=useState<RuleDraft|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const savePending=React.useRef(false);
 const readOnlyCatalog=solis&&categoryReadOnly;
 const roots=useMemo(()=>categories.filter(cat=>!cat.parentId||!categories.some(parent=>parent.id===cat.parentId)),[categories]);
 const children=(id:string)=>categories.filter(cat=>cat.parentId===id&&cat.id!==id);
 const categoryType=(cat:Category)=>categoryScope(cat,categories);
 const visibleRoots=roots.filter(cat=>{
  const scope=categoryType(cat);
  return (catFilter==='all'||scope==='both'||scope===catFilter)&&(!norm(search)||norm(cat.label).includes(norm(search))||children(cat.id).some(child=>norm(child.label).includes(norm(search))));
 });
 const rulePool=learnedRules.length?learnedRules:DEFAULT_RULES;
 const targetLabel=(rule:LearnedRule)=>categories.find(cat=>cat.id===(rule.subCategoryId||rule.categoryId))?.label??categories.find(cat=>cat.id===rule.categoryId)?.label??'Категория не найдена';
 const ruleMatches=(rule:LearnedRule)=>{
  const target=categories.find(cat=>cat.id===(rule.subCategoryId||rule.categoryId));
  if(ruleFilter==='phones'&&!phoneRule(rule))return false;
  if(ruleFilter==='unassigned'&&target)return false;
  const q=norm(ruleSearch),digits=q.replace(/\D/g,'');
  const words=[rule.keyword,...(rule.keywords??[]),rule.payee??'',rule.cleanName??'',rule.subcategory??'',targetLabel(rule)];
  return !q||words.some(word=>norm(word).includes(q)||(digits.length>=4&&word.replace(/\D/g,'').includes(digits)));
 };
 const visibleRules=rulePool.filter(ruleMatches);
 const close=()=>{if(!savePending.current){setCatDraft(null);setRuleDraft(null);setError('');}};
 const editCat=(cat?:Category,parent?:Category)=>{
  if(savePending.current)return;setError('');setStatus('');
  setCatDraft(cat?{id:cat.id,label:cat.label,color:cat.color,icon:cat.icon,parentId:cat.parentId??'',transactionType:categoryType(cat)==='income'?'income':'expense',creating:false}:{id:makeId(parent?'subcat':'cat'),label:'',color:parent?.color??'#3E6B4E',icon:'ShoppingBasket',parentId:parent?.id??'',transactionType:parent?categoryType(parent)==='income'?'income':'expense':catFilter==='income'?'income':'expense',creating:true});
 };
 const saveCat=async()=>{
  if(!catDraft||savePending.current)return;
  if(categoryReadOnly){setError('Сохранение категории доступно после входа и подключения.');return;}
  const draft=catDraft,label=draft.label.trim(),old=categories.find(cat=>cat.id===draft.id);
  if(!label||label.length>100){setError('Укажите название до 100 символов.');return;}
  if(!draft.creating&&!old){setError('Категория удалена. Закройте форму.');return;}
  if(categories.some(cat=>cat.id!==draft.id&&(cat.parentId??'')===draft.parentId&&norm(cat.label)===norm(label))){setError('Категория с таким названием уже есть.');return;}
  if(draft.parentId&&(!roots.some(cat=>cat.id===draft.parentId&&cat.id!==draft.id)||children(draft.id).length)){setError('Выберите допустимую родительскую категорию.');return;}
  const parent=categories.find(cat=>cat.id===draft.parentId);
  if(parent&&categoryType(parent)!=='both'&&categoryType(parent)!==draft.transactionType){setError('Тип родительской категории не совпадает.');return;}
  const next:Category={...old,id:draft.id,label,color:draft.color,icon:draft.icon,parentId:draft.parentId,...(draft.creating?{transactionType:draft.transactionType,isCustom:true}:{})};
  const updated=old?categories.map(cat=>cat.id===next.id?next:cat):[...categories,next];
  savePending.current=true;setBusy(true);setError('');
  try{await onUpdateCategories(updated);setCatDraft(null);if(next.parentId)setExpanded(prev=>({...prev,[next.parentId!]:true}));setStatus('Категория сохранена');}
  catch{setError('Не удалось сохранить категорию.');}
  finally{savePending.current=false;setBusy(false);}
 };
 const categoryHasLimit=(id:string)=>Object.prototype.hasOwnProperty.call(settings.categoryBudgets??{},id)||Object.prototype.hasOwnProperty.call(settings.personalCategoryBudgets??{},id);
 const blockedCategory=(id:string)=>{
  const cat=categories.find(item=>item.id===id);
  return !canDeleteCategory||categoryHasLimit(id)||INITIAL_CATEGORIES.some(cat=>cat.id===id)||children(id).length>0||transactions.some(row=>row.category===id||row.subcategory===id||(cat&&row.subcategory===cat.label))||rulePool.some(rule=>rule.categoryId===id||rule.subCategoryId===id);
 };
 const removeCat=async()=>{
  if(!catDraft||catDraft.creating||savePending.current||!onDeleteCategory||blockedCategory(catDraft.id))return;
  if(!window.confirm('Удалить выбранную неиспользуемую категорию?'))return;
  savePending.current=true;setBusy(true);
  try{await onDeleteCategory(catDraft.id);setCatDraft(null);setStatus('Категория удалена');}catch{setError('Не удалось удалить категорию.');}finally{savePending.current=false;setBusy(false);}
 };
 const editRule=(rule?:LearnedRule,phone=false)=>{
  setError('');setStatus('');
  setRuleDraft(rule?{id:rule.id,keywords:(rule.keywords?.length?rule.keywords:[rule.keyword]).join('\n'),target:rule.subCategoryId||rule.categoryId,phone:phoneRule(rule),payee:rule.payee??'',original:rule}:{id:makeId(phone?'phone':'rule'),keywords:'',target:'',phone,payee:''});
 };
 const saveRule=async()=>{
  if(!ruleDraft||savePending.current)return;
  const draft=ruleDraft,target=categories.find(cat=>cat.id===draft.target);
  // Preserve the established keyword matching normalization. The ё/е alias is for UI search only.
  let words=[...new Set(draft.keywords.split(/[\n;]/).map(word=>word.trim().toLowerCase()).filter(Boolean))];
  if(!target||!words.length){setError('Укажите ключевую фразу и категорию.');return;}
  if(draft.phone){
   const raw=words[0],digits=raw.replace(/\D/g,'');
   const mobile=digits.length===11&&/^[78]/.test(digits)?digits.slice(1):digits;
   if(mobile.length!==10||!/^[+\d\s()-]+$/.test(raw)){setError('Укажите корректный номер телефона.');return;}
   words=[...new Set([raw,digits,'+7'+mobile,mobile,...words.slice(1)])];
  }
  if(words.some(word=>rulePool.some(rule=>rule.id!==draft.id&&(rule.keywords?.length?rule.keywords:[rule.keyword]).some(existing=>existing.trim().toLowerCase()===word)))){setError('Такая ключевая фраза уже используется другим правилом.');return;}
  // Existing rule metadata, including exact matching and patterns, is preserved.
  const previousTarget=draft.original?.subCategoryId||draft.original?.categoryId;
  const targetPatch=previousTarget===target.id?{categoryId:draft.original!.categoryId,subCategoryId:draft.original!.subCategoryId??''}:{categoryId:target.id,subCategoryId:target.parentId?target.id:''};
  const next:LearnedRule={...draft.original,id:draft.id,keyword:words[0],keywords:words,...targetPatch,confidence:draft.original?.confidence??1,...(draft.phone?{payee:draft.payee.trim()||'Перевод по СБП',cleanName:'Перевод: '+(draft.payee.trim()||'Перевод по СБП'),subcategory:target.label}:{})};
  savePending.current=true;setBusy(true);setError('');
  try{await onUpdateRules(previous=>[...previous.filter(rule=>rule.id!==next.id),next]);setRuleDraft(null);setStatus('Правило сохранено');}catch{setError('Не удалось сохранить правило.');}finally{savePending.current=false;setBusy(false);}
 };
 const removeRule=async()=>{
  if(!ruleDraft?.original||!onDeleteRule||!localRuleIds.includes(ruleDraft.id)||savePending.current)return;
  if(!window.confirm('Удалить сохранённое правило? Встроенное правило, если оно существует, восстановится.'))return;
  savePending.current=true;setBusy(true);
  try{await onDeleteRule(ruleDraft.id);setRuleDraft(null);setStatus('Сохранённое правило удалено');}catch{setError('Не удалось удалить правило.');}finally{savePending.current=false;setBusy(false);}
 };
 const catRow=(cat:Category,child=false)=><div key={cat.id} className={'terra-v62-row terra-v62-catalog-row'+(child?' is-child':'')}><CategoryGlyph cat={cat}/><div className="min-w-0 flex-1"><h4>{cat.label}</h4>{!child&&<p>{children(cat.id).length} подкатегорий</p>}{solis&&Number.isFinite(settings.categoryBudgets?.[cat.id])&&(settings.categoryBudgets?.[cat.id]??0)>0&&<p className="solis-category-limit">Лимит: {settings.privacyMode?"•••":settings.categoryBudgets![cat.id].toLocaleString("ru-RU")+" ₽"}</p>}</div>{!child&&children(cat.id).length>0&&!norm(search)&&<button type="button" aria-label={'Категория: '+cat.label} aria-expanded={Boolean(expanded[cat.id])} className="terra-v62-icon-button" onClick={()=>setExpanded(prev=>({...prev,[cat.id]:!prev[cat.id]}))}><ChevronDown size={18} className={expanded[cat.id]?'rotate-180':''}/></button>}<SettingsEditButton label={(readOnlyCatalog?'Посмотреть категорию: ':'Редактировать категорию: ')+cat.label} onClick={()=>editCat(cat)}/></div>;
 const categoryContent=<>
   <SettingsTabs<'all'|'expense'|'income'> label="Тип категории" value={catFilter} items={[{id:'all',label:'Все'},{id:'expense',label:'Расходы'},{id:'income',label:'Доходы'}]} onChange={setCatFilter}/>
   {!visibleRoots.length&&<p role="status">Категории не найдены</p>}
   {(['expense','income'] as const).map(type=>{
    const group=visibleRoots.filter(cat=>categoryType(cat)==='both'?type===(catFilter==='income'?'income':'expense'):categoryType(cat)===type);
    return group.length>0&&<section key={type} className="terra-settings-group"><h3>{type==='expense'?'Расходы':'Доходы'}</h3>{group.map(cat=><div key={cat.id}>{catRow(cat)}{(expanded[cat.id]||norm(search))&&children(cat.id).filter(child=>!norm(search)||norm(cat.label).includes(norm(search))||norm(child.label).includes(norm(search))).map(child=>catRow(child,true))}{expanded[cat.id]&&!norm(search)&&<button type="button" className="terra-v62-text-action" onClick={()=>editCat(undefined,cat)}>+ Подкатегория</button>}</div>)}</section>;
   })}
</>;
 const rulesContent=<>
   <SettingsTabs<'all'|'phones'|'unassigned'> label="Фильтр правил" value={ruleFilter} items={[{id:'all',label:'Все'},{id:'phones',label:'По номеру'},{id:'unassigned',label:'Без категории'}]} onChange={setRuleFilter}/>
   {!visibleRules.length&&<p role="status">Правила не найдены</p>}
   <div>{visibleRules.map(rule=><div key={rule.id+':'+rule.keyword} className="terra-v62-row"><span className="terra-settings-glyph shrink-0">{phoneRule(rule)?<Phone size={18}/>:<Tag size={18}/>}</span><div className="min-w-0 flex-1"><h4>{rule.cleanName||rule.payee||rule.keyword}</h4><p>{targetLabel(rule)} · {(rule.keywords?.length?rule.keywords:[rule.keyword]).join(', ')}</p></div><SettingsEditButton label={'Редактировать правило: '+rule.keyword} onClick={()=>editRule(rule)}/></div>)}</div>
</>;
 const toolbar=(view:'categories'|'rules')=><div className="terra-v62-catalog-toolbar">
  <label className="terra-v62-field flex-1"><input type="text" aria-label={view==='categories'?'Поиск категории или подкатегории':'Поиск правил'} placeholder={view==='categories'?'Название категории':'Магазин, слово, номер'} value={view==='categories'?search:ruleSearch} onChange={event=>view==='categories'?setSearch(event.target.value):setRuleSearch(event.target.value)}/></label>
  <button type="button" className="terra-v62-primary" disabled={view==='categories'&&readOnlyCatalog} onClick={()=>view==='categories'?editCat():editRule(undefined,ruleFilter==='phones')}><Plus size={16}/> {view==='categories'?'Категория':'Правило'}</button>
 </div>;
 return <div data-terra-settings={solis?"operations":undefined} data-settings-design={solis?"v6.2":undefined} className={"terra-categories-workspace terra-v62-catalog "+(solis?"solis-catalog":"")}>
  {solis?<>
  <div className="solis-catalog-mobile-tabs" role="group" aria-label="Раздел каталога">{([["categories","Категории"],["rules","Правила"]] as const).map(([id,label])=><button type="button" key={id} data-solis-catalog-tab={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label} ({id==="categories"?categories.length:rulePool.length})</button>)}</div>
  <div className="solis-category-grid">
    <section data-solis-catalog-active={tab==="categories"} data-testid="solis-categories" aria-label="Категории и месячные лимиты" className="solis-surface solis-category-pane">
      <header className="solis-pane-heading"><div><h2>Категории и месячные лимиты</h2><p>{categories.length} категорий</p></div>{onOpenLimits&&<button type="button" data-open-ledger-limits onClick={onOpenLimits} className="solis-action-quiet">Настроить лимиты</button>}</header>
      {solis&&categoryReadOnly&&<p className="solis-ops-muted" role="status">Категории доступны для просмотра. Для сохранения войдите и подключитесь к сети.</p>}{toolbar('categories')}{categoryContent}
    </section>
    <section data-solis-catalog-active={tab==="rules"} data-testid="solis-rules" aria-label="Правила автокатегоризации" className="solis-surface solis-category-pane">
      <header className="solis-pane-heading"><div><h2>Правила автокатегоризации</h2><p>{rulePool.length} правил · сохранённые и встроенные</p></div></header>
      {toolbar('rules')}{rulesContent}
    </section>
  </div></>:<>
   <p className="terra-v62-lead">Справочник операций и правила их автоматического распознавания.</p>
   <div data-testid="settings-categories-count"><SettingsTabs<'categories'|'rules'> label="Категории и правила" value={tab} items={[{id:'categories',label:'Категории ('+categories.length+')'},{id:'rules',label:'Правила ('+rulePool.length+')'}]} onChange={setTab}/></div>
   {toolbar(tab)}{tab==='categories'?categoryContent:rulesContent}
  </>}
  <p role="status" className="text-sm text-[var(--terra-primary-text)]">{status}</p>
  <AnimatePresence>{catDraft&&<SettingsEditorDialog solis={solis} title={readOnlyCatalog?'Просмотр категории':catDraft.creating?'Новая категория':'Редактирование категории'} onClose={close} busy={busy}><form data-testid="mobile-category-editor" className="terra-v62-form" onSubmit={event=>{event.preventDefault();void saveCat();}}>
   {readOnlyCatalog&&<p role="status" className="solis-ops-muted">Только просмотр. Чтобы изменить категорию, войдите и подключитесь к сети.</p>}
   <label className="terra-v62-field">Название категории<input aria-label="Название категории" value={catDraft.label} onChange={event=>setCatDraft({...catDraft,label:event.target.value})} disabled={busy||readOnlyCatalog}/></label>
   <label className="terra-v62-field">Тип операции<select aria-label="Тип операции категории" disabled={!catDraft.creating||Boolean(catDraft.parentId)||busy||readOnlyCatalog} value={catDraft.transactionType} onChange={event=>setCatDraft({...catDraft,transactionType:event.target.value as 'income'|'expense',parentId:''})}><option value="expense">Расход</option><option value="income">Доход</option></select></label>
   <label className="terra-v62-field">Родительская категория<select aria-label="Родительская категория" value={catDraft.parentId} disabled={busy||readOnlyCatalog||children(catDraft.id).length>0} onChange={event=>setCatDraft({...catDraft,parentId:event.target.value})}><option value="">Основная категория</option>{roots.filter(cat=>cat.id!==catDraft.id&&(categoryType(cat)==='both'||categoryType(cat)===catDraft.transactionType)).map(cat=><option key={cat.id} value={cat.id}>{cat.label}</option>)}</select></label>
   <details><summary className="terra-settings-summary">Цвет и значок</summary><div className="flex flex-wrap gap-2 pt-2" role="group" aria-label="Цвет категории">{PRESET_COLORS.map((color,i)=><button type="button" key={color} aria-label={'Цвет '+(i+1)} aria-pressed={catDraft.color===color} disabled={busy||readOnlyCatalog} onClick={()=>setCatDraft({...catDraft,color})} style={{backgroundColor:color}} className="w-11 h-11 rounded-lg flex items-center justify-center text-white">{catDraft.color===color&&<Check size={18}/>}</button>)}</div><div className="terra-category-icon-grid grid gap-2 pt-3" role="group" aria-label="Значок категории">{categoryIconOptions(catDraft.icon).map(item=><button type="button" key={item.id} data-icon-id={item.id} aria-label={item.label} aria-pressed={resolveCategoryIconId(catDraft.icon)===item.id} disabled={busy||readOnlyCatalog} onClick={()=>setCatDraft({...catDraft,icon:resolveCategoryIconId(catDraft.icon)===item.id?catDraft.icon:item.id})} className="terra-v62-icon-button">{getIconById(item.id,20)}</button>)}</div></details>
   {error&&<p role="alert" className="text-[var(--terra-danger-text)] text-sm">{error}</p>}
   {!catDraft.creating&&!readOnlyCatalog&&<><button type="button" className="terra-v62-text-action" disabled={busy||Boolean(catDraft.parentId)} onClick={()=>editCat(undefined,categories.find(cat=>cat.id===catDraft.id))}>Добавить подкатегорию</button><button type="button" className="terra-v62-danger-button" disabled={busy||!onDeleteCategory||blockedCategory(catDraft.id)} onClick={()=>void removeCat()}>Удалить категорию</button>{blockedCategory(catDraft.id)&&<p className="text-xs text-[var(--terra-muted)]">{categoryHasLimit(catDraft.id)?'Сначала удалите лимит этой категории.':!canDeleteCategory?'Удаление доступно только владельцу одиночного общего бюджета: нельзя проверить личные лимиты других участников.':'Встроенные и используемые категории удалять нельзя.'}</p>}</>}
   <div className="terra-v62-actions" data-testid="settings-category-actions"><button type="button" className="terra-v62-secondary" disabled={busy} onClick={close}>{readOnlyCatalog?'Закрыть':'Отмена'}</button>{!readOnlyCatalog&&<button type="submit" className="terra-v62-primary" disabled={busy||categoryReadOnly||!catDraft.label.trim()}>{busy?'Сохранение…':'Сохранить изменения'}</button>}</div>
  </form></SettingsEditorDialog>}</AnimatePresence>
  <AnimatePresence>{ruleDraft&&<SettingsEditorDialog solis={solis} title={ruleDraft.original?'Редактирование правила':'Новое правило'} onClose={close} busy={busy}><form className="terra-v62-form" onSubmit={event=>{event.preventDefault();void saveRule();}}>
   <label className="terra-v62-field">Ключевые фразы<textarea aria-label="Ключевые фразы" rows={4} disabled={busy} value={ruleDraft.keywords} onChange={event=>setRuleDraft({...ruleDraft,keywords:event.target.value})} placeholder="Каждая фраза с новой строки"/></label>
   <label className="terra-v62-field">Категория правила<select aria-label="Категория правила" disabled={busy} value={ruleDraft.target} onChange={event=>setRuleDraft({...ruleDraft,target:event.target.value})}><option value="">Выберите категорию</option>{categories.map(cat=><option key={cat.id} value={cat.id}>{cat.parentId?(categories.find(parent=>parent.id===cat.parentId)?.label??'')+' / ':''}{cat.label}</option>)}</select></label>
   <label className="flex items-center gap-2 min-h-[44px]"><input type="checkbox" checked={ruleDraft.phone} disabled={busy} onChange={event=>setRuleDraft({...ruleDraft,phone:event.target.checked})}/> Правило по номеру телефона</label>
   {ruleDraft.phone&&<label className="terra-v62-field">Получатель<input aria-label="Получатель" disabled={busy} value={ruleDraft.payee} onChange={event=>setRuleDraft({...ruleDraft,payee:event.target.value})}/></label>}
   {ruleDraft.original&&!localRuleIds.includes(ruleDraft.id)&&<p className="text-sm text-[var(--terra-muted)]">Встроенное правило можно переопределить, но нельзя удалить из справочника.</p>}
   {ruleDraft.original&&localRuleIds.includes(ruleDraft.id)&&<button type="button" className="terra-v62-danger-button" disabled={busy||!onDeleteRule} onClick={()=>void removeRule()}>Удалить сохранённое правило</button>}
   {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
   <div className="terra-v62-actions"><button type="button" className="terra-v62-secondary" disabled={busy} onClick={close}>Отмена</button><button type="submit" className="terra-v62-primary" disabled={busy||!ruleDraft.keywords.trim()||!ruleDraft.target}>{busy?'Сохранение…':'Сохранить правило'}</button></div>
  </form></SettingsEditorDialog>}</AnimatePresence>
 </div>;
};
export default CategoriesSettings;
