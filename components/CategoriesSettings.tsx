import React, { useState, useMemo, useEffect } from 'react';
import { 
  Plus, X, Search, Trash2, Check, ChevronDown, 
  ShoppingBasket, Utensils, Coffee, Home, Car, HeartPulse, 
  Dumbbell, GraduationCap, Baby, Dog, CreditCard, Zap, 
  Plane, Gamepad2, ShoppingBag, Scissors, Fuel, Wrench, 
  FileText, Film, Trees, FastForward, Shirt, PiggyBank, 
  Store, CheckCircle2, Layers3, Tag, Phone
} from 'lucide-react';
import { Category, LearnedRule, AppSettings, Transaction } from '../types';
import { DEFAULT_RULES } from '../constants';
import { toast } from 'sonner';

export interface CategoriesSettingsProps {
  categories: Category[];
  onUpdateCategories: (categories: Category[]) => void | Promise<void>;
  onDeleteCategory?: (id: string) => void;
  learnedRules: LearnedRule[];
  onUpdateRules: (rules: LearnedRule[]) => void;
  settings: AppSettings;
  transactions?: Transaction[];
  onUpdateTransactions?: (transactions: Transaction[]) => void;
}

// Catalog Icons mapping
const CATEGORY_ICONS = [
  { id: 'shopping_basket', label: 'Продукты', icon: ShoppingBasket },
  { id: 'restaurant', label: 'Кафе', icon: Utensils },
  { id: 'local_cafe', label: 'Кофе', icon: Coffee },
  { id: 'home', label: 'Дом', icon: Home },
  { id: 'directions_car', label: 'Авто', icon: Car },
  { id: 'medical_services', label: 'Аптека', icon: HeartPulse },
  { id: 'fitness_center', label: 'Спорт', icon: Dumbbell },
  { id: 'school', label: 'Учеба', icon: GraduationCap },
  { id: 'child_care', label: 'Дети', icon: Baby },
  { id: 'pets', label: 'Питомцы', icon: Dog },
  { id: 'payments', label: 'Платежи', icon: CreditCard },
  { id: 'bolt', label: 'ЖКХ', icon: Zap },
  { id: 'flight', label: 'Поездки', icon: Plane },
  { id: 'sports_esports', label: 'Игры', icon: Gamepad2 },
  { id: 'local_mall', label: 'Покупки', icon: ShoppingBag },
  { id: 'content_cut', label: 'Уход', icon: Scissors },
  { id: 'local_gas_station', label: 'АЗС', icon: Fuel },
  { id: 'construction', label: 'Ремонт', icon: Wrench },
  { id: 'receipt_long', label: 'Счета', icon: FileText },
  { id: 'movie', label: 'Кино', icon: Film },
  { id: 'park', label: 'Парки', icon: Trees },
  { id: 'fastfood', label: 'Фастфуд', icon: FastForward },
  { id: 'checkroom', label: 'Одежда', icon: Shirt },
  { id: 'savings', label: 'Копилка', icon: PiggyBank },
];

const getCategoryIconComponent = (iconId: string | undefined) => {
  const match = CATEGORY_ICONS.find(item => item.id === iconId);
  return match ? match.icon : ShoppingBasket;
};

const PRESET_COLORS = [
  '#3E6B4E', '#52796F', '#3B82F6', '#06B6D4', 
  '#8B5CF6', '#B94B32', '#C59A45', '#64748B'
];

export const CategoriesSettings: React.FC<CategoriesSettingsProps> = ({
  categories,
  onUpdateCategories,
  onDeleteCategory,
  learnedRules,
  onUpdateRules,
}) => {
  // Mobile Tab State
  const [mobileTab, setMobileTab] = useState<'categories' | 'rules'>('categories');

  // Main Categories
  const mainCategories = useMemo(() => categories.filter(c => !c.parentId), [categories]);
  
  const [selectedCatId, setSelectedCatId] = useState<string>(() => {
    return mainCategories[0]?.id || categories[0]?.id || '';
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [rulesViewMode, setRulesViewMode] = useState<'category' | 'all' | 'phones'>('category');
  const [ruleSearchTerm, setRuleSearchTerm] = useState('');
  const [accordionOpenMap, setAccordionOpenMap] = useState<Record<string, boolean>>({});
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [savingCategory,setSavingCategory]=useState(false);
  const savePending=React.useRef(false);
  const [showToast, setShowToast] = useState(false);

  // Inspector Form State
  const selectedCat = useMemo(() => {
    return categories.find(c => c.id === selectedCatId) || mainCategories[0];
  }, [categories, selectedCatId, mainCategories]);

  const [formName, setFormDataName] = useState(selectedCat?.label || '');
  const [formParentId, setFormDataParentId] = useState<string>(selectedCat?.parentId || '');
  const [formColor, setFormDataColor] = useState<string>(selectedCat?.color || '#3E6B4E');
  const [formIcon, setFormDataIcon] = useState<string>(selectedCat?.icon || 'shopping_basket');

  // Subcategories of selected parent
  const selectedSubcategories = useMemo(() => {
    if (!selectedCat) return [];
    return categories.filter(c => c.parentId === selectedCat.id);
  }, [categories, selectedCat]);

  // Sync Form with Selected Category
  useEffect(() => {
    if (selectedCat) {
      setFormDataName(selectedCat.label);
      setFormDataParentId(selectedCat.parentId || '');
      setFormDataColor(selectedCat.color || '#3E6B4E');
      setFormDataIcon(selectedCat.icon || 'shopping_basket');
    }
  }, [selectedCat]);

  // CONSOLIDATED RULES: Group rules by Main Category ID & include unassigned rules
  const groupedRulesByCategory = useMemo(() => {
    const map = new Map<string, { mainCat: Category; subcats: Category[]; rules: LearnedRule[] }>();
    const assignedRuleIds = new Set<string>();

    for (const mainCat of mainCategories) {
      const subcats = categories.filter(c => c.parentId === mainCat.id);
      const subcatIds = new Set(subcats.map(s => s.id));
      subcatIds.add(mainCat.id);

      const subcatLabels = new Set([mainCat.label.toLowerCase(), ...subcats.map(s => s.label.toLowerCase())]);

      // Get all rules belonging to this main category or any of its subcategories
      const catRules = learnedRules.filter(r => {
        const matchesId = subcatIds.has(r.categoryId) || (r.subCategoryId && subcatIds.has(r.subCategoryId));
        const matchesSubLabel = r.subcategory && subcatLabels.has(r.subcategory.toLowerCase());
        const matchesCleanLabel = r.cleanName && subcatLabels.has(r.cleanName.toLowerCase());
        return matchesId || matchesSubLabel || matchesCleanLabel;
      });

      catRules.forEach(r => assignedRuleIds.add(r.id));

      map.set(mainCat.id, {
        mainCat,
        subcats,
        rules: catRules
      });
    }

    // Unassigned or custom rules that don't match active category IDs
    const unassignedRules = learnedRules.filter(r => !assignedRuleIds.has(r.id));
    if (unassignedRules.length > 0) {
      map.set('unassigned', {
        mainCat: { id: 'unassigned', label: 'Дополнительные правила', icon: 'Tag', color: '#8D99AE' },
        subcats: [],
        rules: unassignedRules
      });
    }

    return map;
  }, [mainCategories, categories, learnedRules]);

  // Inline Rule Adding & Editing States
  const [addingKeywordRuleId, setAddingKeywordRuleId] = useState<string | null>(null);
  const [inlineKeywordText, setInlineKeywordText] = useState('');

  // Handlers
  const handleSelectCategory = (id: string) => {
    if(!savePending.current)setSelectedCatId(id);
  };

  const toggleAccordion = (id: string) => {
    setAccordionOpenMap(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveCategory = async () => {
    if (!selectedCat || savePending.current) return;
    if (!formName.trim()) {
      toast.error('Введите название категории');
      return;
    }

    const updated = categories.map(c => {
      if (c.id === selectedCat.id) {
        return {
          ...c,
          label: formName.trim(),
          parentId: formParentId || undefined,
          color: formColor,
          icon: formIcon,
        };
      }
      return c;
    });

    savePending.current=true;setSavingCategory(true);
    try {
      await onUpdateCategories(updated);
      setSaveSuccess(true);setShowToast(true);toast.success('Изменения сохранены');
      setTimeout(()=>{setSaveSuccess(false);setShowToast(false);},2000);
    } catch {toast.error('Не удалось сохранить категорию');}
    finally {savePending.current=false;setSavingCategory(false);}
  };

  const handleCreateNewCategory = async () => {
    if(savePending.current)return;
    const newId = 'cat_' + Date.now();
    const newCat: Category = {
      id: newId,
      label: 'Новая категория',
      icon: 'shopping_basket',
      color: '#3E6B4E',
      transactionType: 'expense',
    };

    savePending.current=true;setSavingCategory(true);
    try {
      await onUpdateCategories([...categories,newCat]);
      setSearchQuery('');setMobileTab('categories');setSelectedCatId(newId);toast.success('Категория создана');
    }catch{toast.error('Не удалось создать категорию');}
    finally{savePending.current=false;setSavingCategory(false);}
  };

  const handleAddSubcategory = () => {
    if (!selectedCat) return;
    const newSubId = 'subcat_' + Date.now();
    const newSub: Category = {
      id: newSubId,
      label: 'Новая подкатегория',
      parentId: selectedCat.id,
      icon: 'storefront',
      color: selectedCat.color,
      transactionType: selectedCat.transactionType || 'expense',
    };

    onUpdateCategories([...categories, newSub]);
    toast.success('Подкатегория добавлена');
  };

  const handleDeleteCurrentCategory = () => {
    if (!selectedCat) return;
    if (confirm(`Удалить категорию «${selectedCat.label}»?`)) {
      if (onDeleteCategory) {
        onDeleteCategory(selectedCat.id);
      } else {
        onUpdateCategories(categories.filter(c => c.id !== selectedCat.id && c.parentId !== selectedCat.id));
      }
      const remaining = categories.filter(c => c.id !== selectedCat.id);
      if (remaining.length > 0) {
        setSelectedCatId(remaining[0].id);
      }
      toast.success('Категория удалена');
    }
  };

  // Rule keyword modification handlers
  const handleRemoveKeywordFromRule = (ruleId: string, kwToRemove: string) => {
    const exists = learnedRules.some(r => r.id === ruleId);
    let updated: LearnedRule[];
    if (exists) {
      updated = learnedRules.map(r => {
        if (r.id === ruleId) {
          const kws = (r.keywords || [r.keyword]).filter(k => k.toLowerCase() !== kwToRemove.toLowerCase());
          return { ...r, keywords: kws, keyword: kws[0] || '' };
        }
        return r;
      }).filter(r => (r.keywords && r.keywords.length > 0) || r.keyword);
    } else {
      const defaultRule = DEFAULT_RULES.find(r => r.id === ruleId);
      if (defaultRule) {
        const kws = (defaultRule.keywords || [defaultRule.keyword]).filter(k => k.toLowerCase() !== kwToRemove.toLowerCase());
        updated = [...learnedRules, { ...defaultRule, keywords: kws, keyword: kws[0] || '' }];
      } else {
        updated = learnedRules;
      }
    }

    onUpdateRules(updated);
    toast.success('Ключевое слово удалено');
  };

  const handleAddKeywordToRule = (ruleId: string) => {
    const word = inlineKeywordText.trim().toLowerCase();
    if (!word) return;

    const exists = learnedRules.some(r => r.id === ruleId);
    let updated: LearnedRule[];
    if (exists) {
      updated = learnedRules.map(r => {
        if (r.id === ruleId) {
          const kws = r.keywords || [r.keyword];
          if (!kws.includes(word)) {
            return { ...r, keywords: [...kws, word] };
          }
        }
        return r;
      });
    } else {
      const defaultRule = DEFAULT_RULES.find(r => r.id === ruleId);
      if (defaultRule) {
        const kws = defaultRule.keywords || [defaultRule.keyword];
        updated = [...learnedRules, { ...defaultRule, keywords: [...kws, word] }];
      } else {
        const newRule: LearnedRule = {
          id: 'rule_' + Date.now(),
          keyword: word,
          keywords: [word],
          categoryId: selectedCat?.id || 'other',
          confidence: 1
        };
        updated = [...learnedRules, newRule];
      }
    }

    onUpdateRules(updated);
    setInlineKeywordText('');
    setAddingKeywordRuleId(null);
    toast.success('Ключевое слово добавлено');
  };

  const handleDeleteRule = (ruleId: string) => {
    onUpdateRules(learnedRules.filter(r => r.id !== ruleId));
    toast.success('Правило удалено');
  };

  const handleCreateNewRuleForCategory = (catId: string, subcatId?: string) => {
    const word = prompt('Введите ключевое слово для нового правила (например: вкусвилл, лукойл...):');
    if (!word || !word.trim()) return;

    const cleanWord = word.trim().toLowerCase();
    const newRule: LearnedRule = {
      id: 'rule_' + Date.now(),
      keyword: cleanWord,
      keywords: [cleanWord],
      categoryId: subcatId || catId,
      subCategoryId: subcatId || undefined,
      confidence: 1
    };

    onUpdateRules([...learnedRules, newRule]);
    toast.success('Правило успешно добавлено');
  };

  const handleCreatePhoneRule = () => {
    const rawPhone = prompt('Введите номер телефона (например: +7 999 123-45-67 или 9101234567):');
    if (!rawPhone || !rawPhone.trim()) return;
    const recipient = prompt('Имя получателя или назначение перевода (например: Иван И., Мама, Аренда квартиры):') || 'Перевод по СБП';
    const cleanPhone = rawPhone.trim();
    const digitsOnly = cleanPhone.replace(/\D/g, '');
    const mobile10 = digitsOnly.length === 11 && (digitsOnly.startsWith('7') || digitsOnly.startsWith('8')) ? digitsOnly.substring(1) : digitsOnly;
    
    const kws = Array.from(new Set([cleanPhone, digitsOnly, mobile10 ? `+7${mobile10}` : '', mobile10].filter(Boolean)));

    const targetCatId = selectedCat?.id || 'transfer_sbp';
    const newRule: LearnedRule = {
      id: 'phone_' + Date.now(),
      keyword: cleanPhone,
      keywords: kws,
      cleanName: `Перевод: ${recipient}`,
      categoryId: targetCatId,
      subCategoryId: targetCatId === selectedCat?.id ? undefined : targetCatId,
      subcategory: selectedCat?.label || 'Перевод по СБП',
      payee: recipient,
      confidence: 1
    };

    onUpdateRules([...learnedRules, newRule]);
    toast.success(`Правило для номера ${cleanPhone} сохранено`);
  };

  const handleUpdateRuleTarget = (ruleId: string, targetId: string) => {
    const updated = learnedRules.map(r => {
      if (r.id === ruleId) {
        return { 
          ...r, 
          categoryId: targetId, 
          subCategoryId: targetId === selectedCat?.id ? undefined : targetId 
        };
      }
      return r;
    });
    onUpdateRules(updated);
    toast.success('Получатель правила изменен');
  };

  // Filter main categories
  const filteredMainCategories = useMemo(() => {
    if (!searchQuery.trim()) return mainCategories;
    const q = searchQuery.toLowerCase();
    return mainCategories.filter(cat => {
      const labelMatch = cat.label.toLowerCase().includes(q);
      const subMatch = categories.some(sub => sub.parentId === cat.id && sub.label.toLowerCase().includes(q));
      return labelMatch || subMatch;
    });
  }, [mainCategories, categories, searchQuery]);

  const mobileRuleGroups=useMemo(()=>{
    const groups=Array.from(groupedRulesByCategory.values());
    const q=searchQuery.trim().toLocaleLowerCase('ru-RU');
    if(!q)return groups;
    return groups.flatMap(group=>{
      if([group.mainCat.label,...group.subcats.map(cat=>cat.label)].some(label=>label.toLocaleLowerCase('ru-RU').includes(q)))return [group];
      const rules=group.rules.filter(rule=>[rule.keyword,...(rule.keywords??[]),rule.cleanName,rule.subcategory,rule.payee].some(value=>String(value??'').toLocaleLowerCase('ru-RU').includes(q)));
      return rules.length?[{...group,rules}]:[];
    });
  },[groupedRulesByCategory,searchQuery]);

  return (
    <div className="terra-categories-workspace w-full h-full min-h-0 min-w-0 bg-[var(--terra-canvas)] text-[var(--terra-ink)] flex flex-col overflow-hidden">
      
      {/* Toast Notification */}
      {showToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[1100] pointer-events-none transition-all duration-300 flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#2E3230] text-white shadow-xl">
          <CheckCircle2 size={18} className="text-[#8ECF9E]" />
          <span className="text-xs font-semibold tracking-wide">Изменения сохранены</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MOBILE VIEW (< md) */}
      {/* ========================================================================= */}
      <div className="terra-categories-compact flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
      <div data-testid="categories-scroll-container" className="flex-1 min-h-0 min-w-0 overflow-y-auto overscroll-y-contain pb-3">
        
        {/* Interactive Search & Overview Header */}
        <div className="px-4 pt-3 pb-2 space-y-3 shrink-0">
          
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-[var(--terra-muted)]" data-testid="settings-categories-count">
            <span>Категорий: <strong className="text-[var(--terra-ink)] tabular-nums">{categories.length}</strong></span>
            <span>Правил: <strong className="text-[var(--terra-ink)] tabular-nums">{learnedRules.length}</strong></span>
          </div>

          {/* Search Input */}
          <div className="relative flex items-center">
            <Search size={18} className="absolute left-3.5 text-[#6B6358] dark:text-stone-400 pointer-events-none" />
            <input 
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              aria-label={mobileTab==='categories'?'Поиск категории или подкатегории':'Поиск правил'} placeholder={mobileTab==='categories'?'Поиск категории':'Магазин, слово или получатель'}
              className="w-full h-11 pl-10 pr-9 rounded-xl bg-[#F5F1EA] dark:bg-[#202225] text-[#2E3230] dark:text-white placeholder:text-[#74796E] text-sm transition-all focus:outline-none focus:bg-white dark:focus:bg-[#18191C]"
            />
            {searchQuery && (
              <button 
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск категорий" className="absolute right-0 w-11 h-11 rounded-lg flex items-center justify-center text-[#6B6358] hover:text-[#2E3230] cursor-pointer"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Segmented Tab Switcher with Sliding Pill */}
          <div className="relative p-1 bg-[#F0ECE4] dark:bg-[#202225] rounded-xl flex items-center text-xs font-semibold">
            <div 
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] bg-white dark:bg-[#18191C] rounded-lg shadow-2xs transition-transform duration-300 ease-out"
              style={{ transform: mobileTab === 'categories' ? 'translateX(0)' : 'translateX(calc(100% + 4px))' }}
            />
            <button 
              type="button"
              onClick={() => setMobileTab('categories')} aria-pressed={mobileTab==='categories'}
              className={`min-h-[44px] relative z-10 flex-1 py-2 text-center rounded-lg transition-colors cursor-pointer ${
                mobileTab === 'categories' ? 'text-[#4A7C59] dark:text-emerald-400 font-bold' : 'text-[#6B6358] dark:text-stone-400'
              }`}
            >
              Категории ({filteredMainCategories.length})
            </button>
            <button 
              type="button"
              onClick={() => setMobileTab('rules')} aria-pressed={mobileTab==='rules'}
              className={`min-h-[44px] relative z-10 flex-1 py-2 text-center rounded-lg transition-colors cursor-pointer ${
                mobileTab === 'rules' ? 'text-[#4A7C59] dark:text-emerald-400 font-bold' : 'text-[#6B6358] dark:text-stone-400'
              }`}
            >
              Правила ({learnedRules.length})
            </button>
          </div>
        </div>

        {/* MOBILE SECTION 1: CATEGORIES */}
        {mobileTab === 'categories' && (
          <div className="px-3 py-2 space-y-3">
            {selectedCat&&<section className="terra-settings-group" data-testid="mobile-category-editor">
              <h3>Редактирование категории</h3>
              <label className="block space-y-1 text-sm font-medium"><span>Название категории</span><input aria-label="Название категории" value={formName} disabled={savingCategory} onChange={e=>setFormDataName(e.target.value)} className="w-full rounded-xl border border-[var(--terra-border)] bg-transparent px-3"/></label>
              <details><summary className="terra-settings-summary">Цвет и значок</summary>
                <div className="flex flex-wrap gap-2 pt-2" role="group" aria-label="Цвет категории">{PRESET_COLORS.map((color,i)=><button key={color} type="button" aria-label={'Цвет '+(i+1)} aria-pressed={formColor===color} disabled={savingCategory} onClick={()=>setFormDataColor(color)} style={{backgroundColor:color}} className="w-11 h-11 rounded-xl flex items-center justify-center text-white">{formColor===color&&<Check size={18}/>}</button>)}</div>
                <div className="terra-category-icon-grid grid gap-2 pt-3" role="group" aria-label="Значок категории">{CATEGORY_ICONS.map(item=>{const Icon=item.icon;return <button key={item.id} type="button" aria-label={item.label} aria-pressed={formIcon===item.id} disabled={savingCategory} onClick={()=>setFormDataIcon(item.id)} className="terra-category-icon min-h-[44px] rounded-xl flex items-center justify-center"><Icon size={20}/></button>;})}</div>
              </details>
            </section>}
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Каталог</h3><span className="text-xs text-[var(--terra-muted)]">{filteredMainCategories.length} категорий</span></div>
            {!filteredMainCategories.length&&<p role="status" className="text-sm text-[var(--terra-muted)]">Категории не найдены</p>}
            {filteredMainCategories.map(cat => {
              const subcats = categories.filter(s => s.parentId === cat.id);
              const isOpen = !!accordionOpenMap[cat.id];
              const isSelected = selectedCat?.id === cat.id;

              return (
                <div 
                  key={cat.id}
                  className={`rounded-xl bg-[#F5F1EA] dark:bg-[#202225] overflow-hidden transition-all duration-200 border ${
                    isSelected ? 'border-[#4A7C59]' : 'border-transparent'
                  }`}
                >
                  <button type="button" aria-expanded={isOpen} aria-label={`Категория: ${cat.label}`} 
                    onClick={() => {
                      handleSelectCategory(cat.id);
                      toggleAccordion(cat.id);
                    }}
                    className="w-full min-h-[56px] p-3 text-left flex items-center justify-between gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] select-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {(() => {
                        const IconComponent = getCategoryIconComponent(cat.icon);
                        return (
                          <div 
                            className="terra-settings-glyph w-8 h-8 flex items-center justify-center shrink-0"
                            style={{'--settings-glyph-color':cat.color || '#4A7C59'} as React.CSSProperties}
                          >
                            <IconComponent size={20} />
                          </div>
                        );
                      })()}
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-[#2E3230] dark:text-white truncate">
                          {cat.label}
                        </h3>
                        <p className="text-xs text-[#6B6358] dark:text-stone-400 truncate">
                          {subcats.length} подкатегорий
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <ChevronDown 
                        size={20} 
                        className={`text-[#6B6358] transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} 
                      />
                    </div>
                  </button>

                  {/* Accordion Expanded Subchips & Color Picker */}
                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 space-y-3 border-t border-[#E4E0D8] dark:border-white/10">
                      
                      {/* Subcategory Chips */}
                      {subcats.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          <p className="text-[11px] font-semibold text-[#6B6358] dark:text-stone-400 uppercase tracking-wider">
                            Подкатегории:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {subcats.map(sub => (
                              <button type="button" aria-pressed={selectedCat?.id===sub.id}
                                key={sub.id}
                                onClick={() => handleSelectCategory(sub.id)}
                                className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#18191C] text-xs font-medium text-[#2E3230] dark:text-white cursor-pointer active:scale-95 transition-all shadow-2xs"
                              >
                                {sub.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}


                    </div>
                  )}
                </div>
              );
            })}


          </div>
        )}

        {/* MOBILE SECTION 2: DISTINCT RULES GROUPED IN ONE CARD PER CATEGORY */}
        {mobileTab === 'rules' && (
          <div className="px-4 py-2 space-y-4">
            {!mobileRuleGroups.length&&<p role="status" className="text-sm text-[var(--terra-muted)]">Правила не найдены</p>}
            {mobileRuleGroups.map(({ mainCat, subcats, rules }) => (
              <div 
                key={mainCat.id}
                className="p-4 rounded-xl bg-[#F5F1EA] dark:bg-[#202225] space-y-3.5 border border-[#E4E0D8] dark:border-white/10"
              >
                {/* Header */}
                <div className="flex items-center justify-between pb-2 border-b border-[#E4E0D8]/60 dark:border-white/10">
                  <div className="flex items-center gap-3">
                    {(() => {
                      const IconComponent = getCategoryIconComponent(mainCat.icon);
                      return (
                        <div 
                          className="terra-settings-glyph w-8 h-8 flex items-center justify-center shrink-0"
                            style={{'--settings-glyph-color':mainCat.color || '#4A7C59'} as React.CSSProperties}
                        >
                          <IconComponent size={20} />
                        </div>
                      );
                    })()}
                    <div>
                      <h3 className="font-bold text-sm text-[#2E3230] dark:text-white leading-tight">
                        {mainCat.label}
                      </h3>
                      <p className="text-[11px] text-[#6B6358] dark:text-stone-400">
                        Объединено правил: {rules.length}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCreateNewRuleForCategory(mainCat.id)} disabled={mainCat.id==='unassigned'}
                    className="min-h-[44px] px-2.5 py-1 rounded-lg bg-[#4A7C59] text-white text-[11px] font-bold flex items-center gap-1 active:scale-95 transition-transform cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Добавить</span>
                  </button>
                </div>

                {/* List of distinct rules inside this category card */}
                {rules.length === 0 ? (
                  <p className="text-xs text-stone-400 dark:text-stone-500 text-center py-2">
                    Правил пока нет. Нажмите «Добавить», чтобы настроить распознавание.
                  </p>
                ) : (
                  <div className="space-y-3.5 divide-y divide-[#E4E0D8]/60 dark:divide-white/5">
                    {rules.map((rule, rIdx) => {
                      const ruleKeywords = rule.keywords || [rule.keyword];
                      const currentRuleTarget = categories.find(c => c.id === rule.categoryId) || mainCat;

                      return (
                        <div key={rule.id} className={`pt-3.5 ${rIdx === 0 ? 'pt-0 border-t-0' : ''} space-y-2`}>
                          <div className="flex items-center justify-between">
                            {/* Rule Target Dropdown */}
                            <select
                              value={rule.categoryId}
                              aria-label="Категория правила"
                              onChange={e => handleUpdateRuleTarget(rule.id, e.target.value)}
                              className="min-w-0 max-w-full min-h-[44px] bg-white dark:bg-[#18191C] text-[11px] font-bold px-2 py-1 rounded border border-[#E4E0D8] dark:border-white/10 text-[#4A7C59] dark:text-emerald-400 outline-none cursor-pointer"
                            >
                              <option value={mainCat.id}>Направить в: {mainCat.label}</option>
                              {subcats.map(sub => (
                                <option key={sub.id} value={sub.id}>Направить в: {sub.label}</option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() => handleDeleteRule(rule.id)}
                              className="text-[#B94B32] hover:opacity-85 p-1 cursor-pointer"
                              title="Удалить правило"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          {/* Keywords for this specific rule */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
                                Ключевые фразы:
                              </span>
                              <button
                                type="button"
                                onClick={() => setAddingKeywordRuleId(rule.id)}
                                className="text-[11px] text-[#4A7C59] hover:underline font-bold"
                              >
                                + слово
                              </button>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {ruleKeywords.map(kw => (
                                <span
                                  key={kw}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18191C] border border-[#E4E0D8] dark:border-white/10 text-xs font-semibold font-mono text-[#2E3230] dark:text-stone-200"
                                >
                                  {kw}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveKeywordFromRule(rule.id, kw)}
                                    className="text-stone-400 hover:text-red-500 cursor-pointer p-0.5"
                                  >
                                    <X size={12} />
                                  </button>
                                </span>
                              ))}

                              {addingKeywordRuleId === rule.id && (
                                <div className="inline-flex items-center gap-1 bg-white dark:bg-[#18191C] p-1 rounded-md border border-[#4A7C59]">
                                  <input
                                    type="text"
                                    value={inlineKeywordText}
                                    onChange={e => setInlineKeywordText(e.target.value)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter') handleAddKeywordToRule(rule.id);
                                      if (e.key === 'Escape') setAddingKeywordRuleId(null);
                                    }}
                                    placeholder="слово..."
                                    autoFocus
                                    className="px-1.5 py-0.5 bg-transparent text-xs font-mono text-[#2E3230] dark:text-white outline-none w-20"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleAddKeywordToRule(rule.id)}
                                    className="text-[#4A7C59] font-bold"
                                  >
                                    <Check size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAddingKeywordRuleId(null)}
                                    className="text-stone-400 hover:text-red-500"
                                  >
                                    <X size={14} />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

      </div>
        {/* Actions stay within the settings dialog, outside the content scroller. */}
        {mobileTab==='categories'&&<div data-testid="settings-category-actions" className="shrink-0 p-3 bg-[var(--terra-surface)] flex items-center gap-2 border-t border-[var(--terra-border)]">
          <button 
            type="button"
            onClick={handleCreateNewCategory} disabled={savingCategory}
            className="h-11 min-w-[44px] px-3 rounded-xl bg-[#E4E0D8] dark:bg-white/10 text-[#2E3230] dark:text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
          >
            <Plus size={16} />
            <span>Новая</span>
          </button>
          
          <button 
            type="button"
            onClick={handleSaveCategory} disabled={savingCategory||!selectedCat||!formName.trim()}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl bg-[#4A7C59] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition-transform cursor-pointer"
          >
            <Check size={16} />
            <span>{savingCategory?'Сохранение…':saveSuccess?'Сохранено!':'Сохранить изменения'}</span>
          </button>
        </div>}

      </div>

      {/* ========================================================================= */}
      {/* DESKTOP VIEW */}
      {/* ========================================================================= */}
      <div className="terra-categories-wide flex-1 min-w-0 overflow-hidden">
        
        {/* Left Column: Category Catalog */}
        <div className="w-[36%] min-w-[220px] max-w-[320px] border-r border-[#E4E0D8] dark:border-white/10 flex flex-col bg-[#FAF6F0]/40 dark:bg-black/20 shrink-0">
          
          {/* Search & Count Badge Bar */}
          <div className="p-3.5 border-b border-[#E4E0D8] dark:border-white/10 bg-white dark:bg-[#18191C] flex items-center gap-2 shrink-0">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B6358] pointer-events-none" />
              <input 
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                aria-label="Поиск категории или подкатегории" placeholder="Поиск категории"
                className="w-full pl-9 pr-8 py-2 bg-[#FAF6F0] dark:bg-[#202225] border border-[#E4E0D8] dark:border-white/10 rounded-xl text-xs text-[#2E3230] dark:text-white outline-none focus:border-[#4A7C59] transition-all"
              />
              {searchQuery && (
                <button 
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B6358] hover:text-[#2E3230] cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <span className="text-xs font-mono text-[#6B6358] px-2.5 py-2 bg-[#F0ECE4] dark:bg-white/10 rounded-xl shrink-0 font-semibold">
              {filteredMainCategories.length} категорий
            </span>
          </div>

          {/* Categories Scroll List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
            
            {filteredMainCategories.map((cat) => {
              const isSelected = selectedCat?.id === cat.id;
              const subcats = categories.filter(sub => sub.parentId === cat.id);
              const isOpen = !!accordionOpenMap[cat.id];

              if (isSelected) {
                // Selected Active Category Card
                return (
                  <div 
                    key={cat.id}
                    className="rounded-xl border-2 border-[#4A7C59] bg-white dark:bg-[#202225] p-3.5 shadow-2xs transition-all duration-200"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-[#E4E0D8]/60 dark:border-white/10">
                      <div className="flex items-center gap-3">
                        {(() => {
                          const IconComponent = getCategoryIconComponent(cat.icon);
                          return (
                            <div 
                              className="terra-settings-glyph w-8 h-8 flex items-center justify-center shrink-0"
                            style={{'--settings-glyph-color':cat.color || '#4A7C59'} as React.CSSProperties}
                            >
                              <IconComponent size={18} />
                            </div>
                          );
                        })()}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-[#2E3230] dark:text-white leading-tight">
                              {cat.label}
                            </span>
                          </div>
                          <span className="text-xs text-[#6B6358] dark:text-stone-400">
                            {subcats.length} подкатегорий
                          </span>
                        </div>
                      </div>

                      <button 
                        type="button"
                        onClick={handleAddSubcategory}
                        className="text-[#4A7C59] dark:text-emerald-400 hover:text-[#335840] active:scale-95 text-xs font-bold flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#EAF1ED] transition-all cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Подкатегория</span>
                      </button>
                    </div>

                    {/* Subcategories Grid */}
                    {subcats.length > 0 && (
                      <div className="pt-3">
                        <div className="text-[11px] font-bold text-[#6B6358] dark:text-stone-400 uppercase tracking-wider mb-2">
                          Подкатегории
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {subcats.map((sub) => (
                            <div 
                              key={sub.id}
                              onClick={() => handleSelectCategory(sub.id)}
                              className="p-2.5 rounded-lg bg-[#EAF1ED] dark:bg-emerald-950/40 border border-[#4A7C59]/40 flex items-center justify-between cursor-pointer transition-all hover:shadow-2xs active:scale-[0.98]"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Store size={15} className="text-[#4A7C59] dark:text-emerald-400 shrink-0" />
                                <span className="text-xs font-bold text-[#2E3230] dark:text-white truncate">
                                  {sub.label}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              // Unselected Main Category
              return (
                <div 
                  key={cat.id}
                  className="rounded-xl border border-[#E4E0D8] dark:border-white/10 bg-white dark:bg-[#202225] hover:border-[#4A7C59]/60 transition-all duration-200 overflow-hidden"
                >
                  <div 
                    onClick={() => handleSelectCategory(cat.id)}
                    className="p-3.5 flex items-center justify-between cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-3">
                      {(() => {
                        const IconComponent = getCategoryIconComponent(cat.icon);
                        return (
                          <div 
                            className="terra-settings-glyph w-8 h-8 flex items-center justify-center shrink-0"
                            style={{'--settings-glyph-color':cat.color || '#6B6358'} as React.CSSProperties}
                          >
                            <IconComponent size={18} />
                          </div>
                        );
                      })()}
                      <div>
                        <span className="font-bold text-xs text-[#2E3230] dark:text-white block leading-tight">
                          {cat.label}
                        </span>
                        <span className="text-[11px] text-[#6B6358] dark:text-stone-400">
                          {subcats.length} подкатегорий
                        </span>
                      </div>
                    </div>

                    {subcats.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleAccordion(cat.id);
                        }}
                        className="p-1 text-[#6B6358] hover:text-[#2E3230] transition-transform duration-300 cursor-pointer"
                        style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                      >
                        <ChevronDown size={18} />
                      </button>
                    )}
                  </div>

                  {/* Accordion Subcategories List */}
                  {isOpen && subcats.length > 0 && (
                    <div className="bg-[#FAF6F0]/80 dark:bg-black/30 px-3.5 py-2.5 grid grid-cols-2 gap-2 border-t border-[#E4E0D8]/50 dark:border-white/10">
                      {subcats.map(sub => (
                        <div 
                          key={sub.id}
                          onClick={() => handleSelectCategory(sub.id)}
                          className="p-2 rounded-lg bg-white dark:bg-[#18191C] border border-[#E4E0D8] dark:border-white/10 text-xs text-[#2E3230] dark:text-white font-semibold flex justify-between items-center cursor-pointer hover:border-[#4A7C59]/40 transition-colors"
                        >
                          <span className="truncate">{sub.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

          </div>
        </div>

        {/* Right Column: Full-Width Category Parameters Inspector & Consolidated Recognition Rules */}
        <div className="flex-1 min-w-0 flex flex-col bg-[var(--terra-surface)] overflow-hidden">
          
          {/* Header */}
          <div className="p-6 pb-4 border-b border-[#E4E0D8] dark:border-white/10 flex items-center justify-between shrink-0 bg-white dark:bg-[#18191C]">
            <div>
              <span className="text-[10px] uppercase font-bold text-[#6B6358] dark:text-stone-400 tracking-wider block">
                Параметры и правила
              </span>
              <h2 className="text-lg font-bold text-[#2E3230] dark:text-white leading-tight">
                {selectedCat?.label || 'Выберите категорию'}
              </h2>
            </div>
            {selectedCat && (
              <button 
                type="button"
                onClick={handleDeleteCurrentCategory}
                title="Удалить категорию"
                className="w-11 h-11 rounded-xl bg-[#FBECE8] text-[#B94B32] hover:opacity-85 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>

          {/* Form Scroll Content */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-4 space-y-4">
            
            {/* Name & Parent Category Inputs */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#2E3230] dark:text-white uppercase tracking-wider mb-2">
                  Название категории
                </label>
                <input 
                  type="text"
                  aria-label="Название категории" value={formName} disabled={savingCategory}
                  onChange={e => setFormDataName(e.target.value)}
                  className="w-full bg-[#FAF6F0] dark:bg-[#202225] border border-[#E4E0D8] dark:border-white/10 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[#2E3230] dark:text-white outline-none focus:border-[#4A7C59] transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2E3230] dark:text-white uppercase tracking-wider mb-2">
                  Родительская категория
                </label>
                <select 
                  value={formParentId}
                  onChange={e => setFormDataParentId(e.target.value)}
                  className="w-full bg-[#FAF6F0] dark:bg-[#202225] border border-[#E4E0D8] dark:border-white/10 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#2E3230] dark:text-white outline-none focus:border-[#4A7C59] cursor-pointer"
                >
                  <option value="">Основная категория (Без родительской)</option>
                  {mainCategories.filter(m => m.id !== selectedCat?.id).map(m => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Color Swatch Selector */}
            <div>
              <label className="block text-xs font-bold text-[#2E3230] dark:text-white uppercase tracking-wider mb-2">
                Цветовой маркер
              </label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {PRESET_COLORS.map(color => {
                  const isSelected = formColor === color;
                  return (
                    <button 
                      key={color}
                      type="button"
                      onClick={() => setFormDataColor(color)} aria-pressed={isSelected} aria-label={`Цвет ${PRESET_COLORS.indexOf(color)+1}`}
                      style={{ backgroundColor: color }}
                      className={`w-11 h-11 rounded-full flex items-center justify-center text-white transition-all cursor-pointer ${
                        isSelected ? 'ring-2 ring-offset-2 ring-[#4A7C59]' : 'hover:scale-105'
                      }`}
                    >
                      {isSelected && <Check size={14} className="font-bold" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 24-Icon Grid Catalog */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-[#2E3230] dark:text-white uppercase tracking-wider">
                  Иконка категории
                </label>
                <span className="text-[11px] text-[#6B6358]">24 иконки каталога</span>
              </div>
              <div className="p-3 bg-[#FAF6F0]/80 dark:bg-black/20 border border-[#E4E0D8] dark:border-white/10 rounded-xl">
                <div className="terra-category-icon-grid grid gap-2">
                  {CATEGORY_ICONS.map(item => {
                    const IconComp = item.icon;
                    const isSelected = formIcon === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setFormDataIcon(item.id)} aria-label={item.label} aria-pressed={isSelected}
                        className={`min-h-[44px] rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                          isSelected 
                            ? 'border-2 border-[#4A7C59] bg-[#EAF1ED] text-[#4A7C59] dark:bg-emerald-950 dark:text-emerald-300 shadow-2xs' 
                            : 'border border-[#E4E0D8] dark:border-white/10 bg-white dark:bg-[#202225] text-[#6B6358] hover:text-[#2E3230]'
                        }`}
                      >
                        <IconComp size={20} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* CONSOLIDATED Recognition Rules Section (One Tile Per Category with Rule Rows) */}
            <div className="border-t border-[#E4E0D8] dark:border-white/10 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-[#2E3230] dark:text-white uppercase tracking-wider">
                    Правила автоматического распознавания
                  </h3>
                  <p className="text-[11px] text-[#6B6358]">
                    Сопоставление ключевых слов и номеров телефонов (СБП) с категориями
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    type="button"
                    onClick={handleCreatePhoneRule}
                    className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 active:scale-95 text-xs font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/60 transition-all cursor-pointer shadow-2xs"
                    title="Привязать номер телефона к получателю и категории"
                  >
                    <Phone size={13} />
                    <span>+ Телефон СБП</span>
                  </button>
                  {selectedCat && (
                    <button 
                      type="button"
                      onClick={() => handleCreateNewRuleForCategory(selectedCat.id)}
                      className="text-[#4A7C59] dark:text-emerald-400 hover:text-[#335840] active:scale-95 text-xs font-bold flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#4A7C59]/40 hover:bg-[#EAF1ED] transition-all cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Слово</span>
                    </button>
                  )}
                </div>
              </div>

              {/* View Mode Tabs and Search Bar */}
              <div className="flex flex-col gap-2 pt-1">
                <div className="flex items-center gap-1 p-1 bg-stone-200/60 dark:bg-white/5 rounded-xl text-xs font-semibold overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setRulesViewMode('category')}
                    className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                      rulesViewMode === 'category' 
                        ? 'bg-white dark:bg-[#202225] text-[#2E3230] dark:text-white shadow-xs font-bold' 
                        : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
                    }`}
                  >
                    {selectedCat?.label || 'Категория'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRulesViewMode('phones')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                      rulesViewMode === 'phones' 
                        ? 'bg-white dark:bg-[#202225] text-emerald-700 dark:text-emerald-300 shadow-xs font-bold' 
                        : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
                    }`}
                  >
                    <Phone size={12} className="text-emerald-600 dark:text-emerald-400" />
                    <span>Связки с телефонами (СБП)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRulesViewMode('all')}
                    className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                      rulesViewMode === 'all' 
                        ? 'bg-white dark:bg-[#202225] text-[#2E3230] dark:text-white shadow-xs font-bold' 
                        : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-300'
                    }`}
                  >
                    Все правила ({learnedRules.length > 0 ? learnedRules.length : DEFAULT_RULES.length})
                  </button>
                </div>

                <div className="relative min-w-0">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input 
                    type="text"
                    value={ruleSearchTerm}
                    onChange={e => setRuleSearchTerm(e.target.value)}
                    aria-label="Поиск правил" placeholder="Поиск (+7, имя, слово)..."
                    className="w-full pl-7 pr-7 py-1 text-xs rounded-lg border border-[#E4E0D8] dark:border-white/10 bg-white dark:bg-[#18191C] text-[#2E3230] dark:text-white placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-[#4A7C59]"
                  />
                  {ruleSearchTerm && (
                    <button 
                      type="button"
                      onClick={() => setRuleSearchTerm('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Consolidated Tile for Selected Category */}
              {selectedCat && (() => {
                const childSubcats = categories.filter(c => c.parentId === selectedCat.id);
                const relevantCatIds = new Set([selectedCat.id, ...childSubcats.map(s => s.id)]);
                if (selectedCat.parentId) {
                  relevantCatIds.add(selectedCat.parentId);
                }

                const catLabelLow = selectedCat.label.toLowerCase();

                const isFuel = /бензин|азс|заправк|топлив|лукойл|газпромнефть|роснефть|татнефть|fuel|gas/i.test(catLabelLow);
                const isTransport = /транспорт|такси|taxi|uber|метро|автобус|проезд|каршеринг/i.test(catLabelLow);
                const isFood = /продукт|супермаркет|еда|магазин|бакалея|food|grocery/i.test(catLabelLow);
                const isFastfood = /фастфуд|ресторан|кафе|бургер|пицц|суши|роллы|kfc|dodo/i.test(catLabelLow);
                const isShopping = /покупк|маркетплейс|одежд|обув|wildberries|ozon/i.test(catLabelLow);
                const isPharmacy = /аптек|здоров|медицин|лекарств|pharmacy/i.test(catLabelLow);
                const isTransfer = /перевод|сбп|transfer|sbp|банк|сбер|тинькофф|альфа|втб/i.test(catLabelLow);

                const ruleMatchesCategory = (r: LearnedRule) => {
                  if (relevantCatIds.has(r.categoryId) || (r.subCategoryId && relevantCatIds.has(r.subCategoryId))) return true;
                  if (r.subcategory && r.subcategory.toLowerCase().includes(catLabelLow)) return true;
                  if (r.cleanName && r.cleanName.toLowerCase().includes(catLabelLow)) return true;
                  if (r.keyword && catLabelLow.includes(r.keyword.toLowerCase())) return true;
                  
                  if (isFuel && (r.categoryId === 'fuel' || /бензин|азс|заправк|топлив|лукойл|газпромнефть|роснефть|татнефть/i.test(r.subcategory || r.cleanName || r.keyword || ''))) return true;
                  if (isTransport && (r.categoryId === 'transport' || r.categoryId === 'taxi' || /транспорт|такси/i.test(r.subcategory || r.cleanName || ''))) return true;
                  if (isFood && (r.categoryId === 'food' || r.categoryId === 'supermarkets' || /продукт|супермаркет/i.test(r.subcategory || r.cleanName || ''))) return true;
                  if (isFastfood && (r.categoryId === 'fastfood' || r.categoryId === 'restaurants' || /фастфуд|ресторан|кафе/i.test(r.subcategory || r.cleanName || ''))) return true;
                  if (isShopping && (r.categoryId === 'shopping' || r.categoryId === 'marketplaces' || /покупк|маркетплейс/i.test(r.subcategory || r.cleanName || ''))) return true;
                  if (isPharmacy && (r.categoryId === 'pharmacy' || /аптек/i.test(r.subcategory || r.cleanName || ''))) return true;
                  if (isTransfer && (r.categoryId.startsWith('transfer') || /перевод|сбп|сбер|тинькофф|альфа|втб|копилк/i.test(r.subcategory || r.cleanName || r.keyword || ''))) return true;

                  return false;
                };

                const allPool = learnedRules.length > 0 ? learnedRules : DEFAULT_RULES;

                let catRules = allPool.filter(ruleMatchesCategory);

                let targetRuleList: LearnedRule[] = catRules;
                let viewTitle = `Все правила категории: ${selectedCat.label}`;

                if (rulesViewMode === 'phones') {
                  viewTitle = '📱 Связки с номерами телефонов (СБП)';
                  targetRuleList = allPool.filter(r => {
                    const kws = r.keywords && r.keywords.length > 0 ? r.keywords : [r.keyword];
                    const hasPhone = kws.some(k => /\d{5,}/.test(k) || k.includes('+7') || k.startsWith('89') || k.startsWith('9'));
                    const isSbpOrPhone = (r.cleanName && /телефон|сбп/i.test(r.cleanName)) || (r.subcategory && /сбп|телефон/i.test(r.subcategory));
                    return hasPhone || isSbpOrPhone;
                  });
                } else if (rulesViewMode === 'all') {
                  viewTitle = 'Все правила приложения';
                  targetRuleList = allPool;
                }

                if (ruleSearchTerm.trim()) {
                  const q = ruleSearchTerm.trim().toLowerCase();
                  const qDigits = q.replace(/\D/g, '');
                  targetRuleList = targetRuleList.filter(r => {
                    const nameMatch = r.cleanName && r.cleanName.toLowerCase().includes(q);
                    const subMatch = r.subcategory && r.subcategory.toLowerCase().includes(q);
                    const kws = r.keywords && r.keywords.length > 0 ? r.keywords : [r.keyword];
                    const kwMatch = kws.some(k => {
                      const kLow = k.toLowerCase();
                      if (kLow.includes(q)) return true;
                      if (qDigits.length >= 4 && k.replace(/\D/g, '').includes(qDigits)) return true;
                      return false;
                    });
                    return nameMatch || subMatch || kwMatch;
                  });
                }

                const groupInfo = {
                  mainCat: selectedCat,
                  subcats: childSubcats,
                  rules: targetRuleList
                };

                return (
                  <div className="p-5 bg-[#FAF6F0] dark:bg-[#202225] rounded-xl border border-[#E4E0D8] dark:border-white/10 space-y-4">
                    <div className="flex items-center justify-between pb-2 border-b border-[#E4E0D8]/60 dark:border-white/10">
                      <div className="flex items-center gap-2.5">
                        <span 
                          className="w-3.5 h-3.5 rounded-full"
                          style={{ backgroundColor: selectedCat.color || '#4A7C59' }}
                        />
                        <span className="text-sm font-bold text-[#2E3230] dark:text-white uppercase tracking-wider">
                          {viewTitle}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-stone-500">
                        Всего правил: {groupInfo.rules.length}
                      </span>
                    </div>

                    {/* Rule list rows */}
                    {groupInfo.rules.length === 0 ? (
                      <div className="p-6 text-center bg-white dark:bg-[#18191C] rounded-lg border border-dashed border-[#E4E0D8]">
                        <p className="text-xs text-stone-400 dark:text-stone-500">
                          {rulesViewMode === 'phones' 
                            ? 'Правил со связками с номерами телефонов еще нет. Нажмите «+ Телефон СБП» выше, чтобы создать!'
                            : 'Для данной выборки не найдено правил распознавания.'
                          }
                        </p>
                        <button
                          type="button"
                          onClick={rulesViewMode === 'phones' ? handleCreatePhoneRule : () => handleCreateNewRuleForCategory(selectedCat.id)}
                          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#4A7C59] text-white rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          {rulesViewMode === 'phones' ? <Phone size={13} /> : <Plus size={13} />}
                          <span>{rulesViewMode === 'phones' ? 'Привязать первый телефон' : 'Создать первое правило'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4 divide-y divide-[#E4E0D8]/60 dark:divide-white/5">
                        {(() => {
                          // Group rules by categoryId (target category/subcategory ID)
                          const groupedByTargetMap = new Map<string, LearnedRule[]>();
                          for (const r of groupInfo.rules) {
                            const targetId = r.categoryId;
                            if (!groupedByTargetMap.has(targetId)) {
                              groupedByTargetMap.set(targetId, []);
                            }
                            groupedByTargetMap.get(targetId)!.push(r);
                          }

                          return Array.from(groupedByTargetMap.entries()).map(([targetId, targetRules], rIdx) => {
                            // Collect all keywords from all rules pointing to this target
                            const allKeywords = targetRules.flatMap(r => r.keywords || [r.keyword]);
                            // Use the first rule as the representative for adding/updating/deleting the card
                            const representativeRule = targetRules[0];

                            return (
                              <div key={targetId} className={`pt-4 ${rIdx === 0 ? 'pt-0 border-t-0' : ''} space-y-3`}>
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-stone-400 uppercase tracking-wider">
                                      Назначить подкатегорию:
                                    </span>
                                    {/* Select Target Dropdown */}
                                    <select
                                      value={targetId}
                                      onChange={e => {
                                        const newTargetId = e.target.value;
                                        const updated = learnedRules.map(r => {
                                          if (targetRules.some(tr => tr.id === r.id)) {
                                            return { 
                                              ...r, 
                                              categoryId: newTargetId, 
                                              subCategoryId: newTargetId === selectedCat?.id ? undefined : newTargetId 
                                            };
                                          }
                                          return r;
                                        });
                                        onUpdateRules(updated);
                                        toast.success('Получатель правил изменен');
                                      }}
                                      className="bg-white dark:bg-[#18191C] text-xs font-bold px-3 py-1.5 rounded-lg border border-[#E4E0D8] dark:border-white/10 text-[#4A7C59] dark:text-emerald-300 outline-none cursor-pointer"
                                    >
                                      <option value={selectedCat.id}>Категория: {selectedCat.label} (Основная)</option>
                                      {selectedSubcategories.map(sub => (
                                        <option key={sub.id} value={sub.id}>Подкатегория: {sub.label}</option>
                                      ))}
                                    </select>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const ruleIdsToDelete = targetRules.map(tr => tr.id);
                                      onUpdateRules(learnedRules.filter(r => !ruleIdsToDelete.includes(r.id)));
                                      toast.success('Правила для подкатегории удалены');
                                    }}
                                    className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-[#B94B32] flex items-center justify-center transition-colors cursor-pointer"
                                    title="Удалить это правило"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>

                                {/* Keywords list for this group */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-semibold text-[#6B6358] dark:text-stone-400 uppercase tracking-wider">
                                      Ключевые слова-триггеры:
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setAddingKeywordRuleId(representativeRule.id)}
                                      className="text-xs text-[#4A7C59] dark:text-emerald-400 font-bold flex items-center gap-0.5"
                                    >
                                      <Plus size={13} /> Добавить слово
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                    {allKeywords.map(kw => {
                                      const matchingRule = targetRules.find(r => {
                                        const kws = r.keywords || [r.keyword];
                                        return kws.some(k => k.toLowerCase() === kw.toLowerCase());
                                      }) || representativeRule;

                                      return (
                                        <span
                                          key={kw}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#18191C] border border-[#E4E0D8] dark:border-white/10 text-xs font-bold font-mono text-[#2E3230] dark:text-white"
                                        >
                                          {kw}
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveKeywordFromRule(matchingRule.id, kw)}
                                            className="text-[#6B6358] hover:text-red-500 cursor-pointer"
                                          >
                                            <X size={12} />
                                          </button>
                                        </span>
                                      );
                                    })}

                                    {addingKeywordRuleId === representativeRule.id && (
                                      <div className="inline-flex items-center gap-1 bg-white dark:bg-[#18191C] p-1 rounded-lg border border-[#4A7C59]">
                                        <input
                                          type="text"
                                          value={inlineKeywordText}
                                          onChange={e => setInlineKeywordText(e.target.value)}
                                          onKeyDown={e => {
                                            if (e.key === 'Enter') handleAddKeywordToRule(representativeRule.id);
                                            if (e.key === 'Escape') setAddingKeywordRuleId(null);
                                          }}
                                          placeholder="слово..."
                                          autoFocus
                                          className="px-2 py-0.5 bg-transparent text-xs font-mono text-[#2E3230] dark:text-white outline-none w-28"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleAddKeywordToRule(representativeRule.id)}
                                          className="text-[#4A7C59] font-bold p-0.5"
                                        >
                                          <Check size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setAddingKeywordRuleId(null)}
                                          className="text-stone-400 hover:text-red-500 p-0.5"
                                        >
                                          <X size={14} />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    )}
                  </div>
                );
              })()}

            </div>

          </div>

          {/* Footer Bar */}
          <div className="px-6 py-3.5 border-t border-[#E4E0D8] dark:border-white/10 flex items-center justify-end gap-3 shrink-0 bg-[#FAF6F0]/30 dark:bg-black/20">
            <button 
              type="button"
              onClick={handleSaveCategory} disabled={savingCategory||!selectedCat||!formName.trim()}
              className={`min-h-[44px] px-5 py-2 rounded-xl text-white text-xs font-bold shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                saveSuccess 
                  ? 'bg-[#2f553e]' 
                  : 'bg-[#4A7C59] hover:bg-[#335840]'
              }`}
            >
              <Check size={16} />
              <span>{saveSuccess ? 'Сохранено!' : 'Сохранить изменения'}</span>
            </button>
          </div>

        </div>

      </div>

    </div>
  );
};

export default CategoriesSettings;
