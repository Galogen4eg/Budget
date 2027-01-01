import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import { useModalSurface } from '../hooks/useDialogFocus';
import React, { useState, useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import { terraTransition } from '../utils/uiMotion';
import { 
  Search, X, Plus, ChevronDown, Check, ArrowRight, FolderOutput,
  FolderPlus, Wallet, Tag
} from 'lucide-react';
import { Category, Transaction, TransactionType } from '../types';
import { categoriesForType } from '../utils/categoryCatalog';
import { countCategoryUsage, sortCategoriesByPopularity } from '../utils/categoryPopularity';
import { getIconById } from '../constants';
import { toast } from 'sonner';
import useModalBackHandler from '../hooks/useModalBackHandler';

export interface MobileCategoryPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  selectedCategoryId?: string | null;
  onSelectCategory: (categoryId: string) => void;
  onAddCategory?: (category: Category) => void | Promise<void>;
  onAddCategoryBundle?:(categories:readonly Category[])=>Promise<void>;
  transactionType?: TransactionType;
  transactions?: Transaction[];
}

/**
 * Mobile Category Picker Modal matching the user's mobile stack HTML/CSS prototype
 * Features drawer-transition for creation, popIn subcategory card animation, and clean subcategory move
 */
export const MobileCategoryPickerModal:React.FC<MobileCategoryPickerModalProps>=props=><SolisModalVisit>{phase=><MobileCategoryPickerModalVisit {...props} phase={phase}/>}</SolisModalVisit>;
const MobileCategoryPickerModalVisit:React.FC<MobileCategoryPickerModalProps & {phase:ModalVisitPhase}> = ({
  isOpen:requested,phase,
  onClose,
  categories,
  selectedCategoryId,
  onSelectCategory,
  onAddCategory,onAddCategoryBundle,
  transactionType,
  transactions = []
}) => {
  const isOpen=requested&&phase.present;
  const panelRef=useRef<HTMLDivElement>(null);
  const pose=useSolisModalMotion(isOpen,phase.onMotionExit,panelRef);
  const movePending = useRef(false);
  const [moveError,setMoveError] = useState('');
  const [isMoving,setIsMoving] = useState(false);
  const [moveBackKey,setMoveBackKey] = useState(0);
  const requestClose=()=>{if(!movePending.current)onClose();};
  useModalBackHandler(isOpen, requestClose);
  const surface=useModalSurface(requestClose,{enabled:isOpen,initialSelector:'[aria-label="Закрыть"]'});
  const reduced=Boolean(useReducedMotion());
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const clearSearch = () => {
    // Move focus before removing the focused clear button from the DOM.
    searchInputRef.current?.focus({preventScroll:true});
    setSearchQuery('');
  };
  const [expandedCatIds, setExpandedCatIds] = useState<Record<string, boolean>>({});

  // Inline Category Creation Drawer Panel
  const [isCreatePanelOpen, setIsCreatePanelOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categorySaveStatus,setCategorySaveStatus]=useState('');
  useEffect(()=>{setCategorySaveStatus('');},[isOpen]);
  const [newSubcategoryInput, setNewSubcategoryInput] = useState('');
  const [subcategoryTags, setSubcategoryTags] = useState<string[]>([]);
  const newCatNameInputRef = useRef<HTMLInputElement>(null);
  const newSubcatInputRef = useRef<HTMLInputElement>(null);
  const createFocus = useRef<'category' | 'subcategory' | null>(null);
  // Focus the committed input, never a delayed timer that can run during exit.
  useLayoutEffect(() => {
    if (!isOpen || !isCreatePanelOpen) { createFocus.current = null; return; }
    const target = createFocus.current;
    createFocus.current = null;
    if (target) (target === 'category' ? newCatNameInputRef : newSubcatInputRef).current?.focus({preventScroll:true});
  }, [isOpen, isCreatePanelOpen]);
  const closeCreatePanel = () => {
    createFocus.current = null;
    searchInputRef.current?.focus({preventScroll:true});
    setIsCreatePanelOpen(false);
  };

  // Active selected subcategory or category ID
  const [activeSelectedId, setActiveSelectedId] = useState<string | null>(selectedCategoryId || null);
  const [isConfirming, setIsConfirming] = useState(false);
  const categorySavePending=useRef(false);

  // Moving subcategory state
  const [movingSubcategory, setMovingSubcategory] = useState<Category | null>(null);
  const openMove=(category:Category)=>{setMoveError('');setMovingSubcategory(category);};
  const closeMove=()=>{if(!movePending.current){setMovingSubcategory(null);setMoveError('');}};
  useModalBackHandler(isOpen&&Boolean(movingSubcategory),()=>{if(movePending.current)setMoveBackKey(k=>k+1);else closeMove();},moveBackKey);
  const moveSurface=useModalSurface(closeMove,{enabled:isOpen&&Boolean(movingSubcategory),initialSelector:'[aria-label="Отменить перенос"]'});

  // Initialize selection and expand relevant category on open
  useEffect(() => {
    if (isOpen) {
      setActiveSelectedId(selectedCategoryId || null);
      if (selectedCategoryId) {
        const found = categories.find(c => c.id === selectedCategoryId);
        if (found?.parentId) {
          setExpandedCatIds({ [found.parentId]: true });
        } else if (found) {
          setExpandedCatIds({ [found.id]: true });
        }
      } else {
        setExpandedCatIds({});
      }
    }
  }, [isOpen, selectedCategoryId]);

  // Count existing operations in the current scope; rank parents by child usage too.
  const transactionStats = useMemo(() => countCategoryUsage(transactionType?transactions.filter(tx=>tx.type===transactionType):transactions,categories), [transactions,categories,transactionType]);

  const { parentCategories, subcategoriesByParent } = useMemo(() => {
    const filtered = categoriesForType(categories, transactionType);
    const ordered = sortCategoriesByPopularity(filtered, transactionStats);
    const parents = ordered.filter(c => !c.parentId && c.id !== 'other');
    const subMap = new Map<string, Category[]>();
    ordered.forEach(c => {
      if (c.parentId) {
        const current = subMap.get(c.parentId) || [];
        current.push(c);
        subMap.set(c.parentId, current);
      }
    });
    return { parentCategories: parents, subcategoriesByParent: subMap };
  }, [categories, transactionType, transactionStats]);

  // Filter categories and auto-expand when searching
  const filteredParents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return parentCategories;

    return parentCategories.filter(parent => {
      const parentMatches = parent.label.toLowerCase().includes(query);
      const subcats = subcategoriesByParent.get(parent.id) || [];
      const subcatMatches = subcats.some(s => s.label.toLowerCase().includes(query));
      return parentMatches || subcatMatches;
    });
  }, [parentCategories, subcategoriesByParent, searchQuery]);

  // Auto-expand accordions when searching
  useEffect(() => {
    if (searchQuery.trim().length > 1) {
      const autoExpanded: Record<string, boolean> = {};
      filteredParents.forEach(p => {
        autoExpanded[p.id] = true;
      });
      setExpandedCatIds(autoExpanded);
    }
  }, [searchQuery, filteredParents]);

  // Get current selected item details for footer display
  const currentSelectionInfo = useMemo(() => {
    if (!activeSelectedId) return null;
    const found = categories.find(c => c.id === activeSelectedId);
    if (!found) return null;

    if (found.parentId) {
      const parent = categories.find(c => c.id === found.parentId);
      return {
        categoryName: parent?.label || 'Категория',
        subcategoryName: found.label,
        id: found.id
      };
    }

    return {
      categoryName: found.label,
      subcategoryName: 'Основное',
      id: found.id
    };
  }, [activeSelectedId, categories]);

  // Toggle category accordion
  const toggleAccordion = (catId: string) => {
    setExpandedCatIds(prev => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  // Toggle inline creation drawer
  const handleToggleCreatePanel = () => {
    if (isCreatePanelOpen) { closeCreatePanel(); return; }
    setCategorySaveStatus('');
    createFocus.current = 'category';
    setIsCreatePanelOpen(true);
  };

  // Add subcategory tag inside creation panel
  const handleAddSubcategoryTag = () => {
    const trimmed = newSubcategoryInput.trim();
    if (!trimmed) return;
    if (!subcategoryTags.includes(trimmed)) {
      setSubcategoryTags(prev => [...prev, trimmed]);
    }
    setNewSubcategoryInput('');
    newSubcatInputRef.current?.focus();
  };

  // Remove tag
  const handleRemoveTag = (indexToRemove: number) => {
    setSubcategoryTags(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  // Quick add subcategory for a specific parent
  const handleQuickAddSubcategoryForParent = (parentName: string) => {
    setNewCategoryName(parentName);
    setSubcategoryTags([]);
    setNewSubcategoryInput('');
    if (isCreatePanelOpen) {
      newSubcatInputRef.current?.focus({preventScroll:true});
    } else {
      createFocus.current = 'subcategory';
      setIsCreatePanelOpen(true);
    }
  };

  // Move subcategory to a new parent category
  const handleMoveSubcategoryToParent = async (targetParent: Category) => {
    if (!movingSubcategory || !onAddCategory || movePending.current || movingSubcategory.parentId===targetParent.id) return;
    const updatedSub:Category={...movingSubcategory,parentId:targetParent.id};
    movePending.current=true;setIsMoving(true);setMoveError('');
    try {
      await onAddCategory(updatedSub);
      toast.success(`Подкатегория "${updatedSub.label}" перенесена в "${targetParent.label}"`);
      setExpandedCatIds(prev=>({...prev,[targetParent.id]:true}));
      setMovingSubcategory(null);
    } catch (error) {
      console.error('Could not move subcategory:',error);
      setMoveError('Не удалось подтвердить перенос. Подкатегория не изменена в редакторе; повторите попытку.');
    } finally {movePending.current=false;setIsMoving(false);}
  };

  // Persist only the category and subcategories the user explicitly entered.
  const handleSaveCategoryBundle = async () => {
    if (categorySavePending.current || !onAddCategory) return;
    const trimmedName = newCategoryName.trim();
    if (!trimmedName) {
      newCatNameInputRef.current?.focus();
      return;
    }

    categorySavePending.current=true;setIsConfirming(true);
    try {
      const existingParent = categories.find(c =>
        !c.parentId && (!transactionType || categoriesForType([c], transactionType).length > 0) && c.label.trim().toLocaleLowerCase('ru-RU') === trimmedName.toLocaleLowerCase('ru-RU')
      );
      const parentToUse: Category = existingParent || {
        id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        label: trimmedName,
        color: '#4A7C59',
        icon: 'Folder',
        ...(transactionType === 'income' ? { transactionType: 'income' as const } : {})
      };
      const pendingCategories:Category[]=existingParent?[]:[parentToUse];

      let selectedId = parentToUse.id;
      let createdCount = 0;
      const pendingNames = [...subcategoryTags, newSubcategoryInput.trim()]
        .map(name => name.trim()).filter(Boolean);
      const uniqueNames = [...new Map(pendingNames.map(name => [name.toLocaleLowerCase('ru-RU'), name])).values()];
      for (const subLabel of uniqueNames) {
        const existingSub = categories.find(c => c.parentId === parentToUse.id &&
          c.label.trim().toLocaleLowerCase('ru-RU') === subLabel.toLocaleLowerCase('ru-RU'));
        if (existingSub) {
          if (createdCount === 0) selectedId = existingSub.id;
          continue;
        }
        const subObj: Category = {
          id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
          label: subLabel,
          parentId: parentToUse.id,
          color: parentToUse.color,
          icon: parentToUse.icon,
          isCustom: true,
          ...(transactionType === 'income' ? { transactionType: 'income' as const } : {})
        };
        pendingCategories.push(subObj);
        if (createdCount === 0) selectedId = subObj.id;
        createdCount++;
      }

      if(pendingCategories.length){if(onAddCategoryBundle)await onAddCategoryBundle(pendingCategories);else for(const category of pendingCategories)await onAddCategory(category);}
      setCategorySaveStatus(createdCount ? `Создано подкатегорий: ${createdCount}` :
        existingParent ? 'Категория уже существует' : `Создана категория «${trimmedName}»`);
      setActiveSelectedId(selectedId);
      setExpandedCatIds(prev => ({ ...prev, [parentToUse.id]: true }));
      // The focused save button disappears with the create panel.
      closeCreatePanel();
      setNewCategoryName('');
      setNewSubcategoryInput('');
      setSubcategoryTags([]);
    } catch (error) {
      console.error('Could not save category bundle:', error);
      toast.error('Не удалось сохранить категорию в Firebase');
    } finally {
      categorySavePending.current=false;setIsConfirming(false);
    }
  };

  const handleSelect = (id: string) => {
    setActiveSelectedId(id);
  };

  const handleConfirm = () => {
    if (!activeSelectedId) return;

    if (currentSelectionInfo) {
      toast.success(`Категория "${currentSelectionInfo.categoryName} → ${currentSelectionInfo.subcategoryName}" сохранена`);
    }

    onSelectCategory(activeSelectedId);
    onClose();
  };

  return (
    <motion.div
          data-solis-picker-present={isOpen?'true':'false'} aria-hidden={!isOpen||undefined}
          style={!isOpen?{pointerEvents:'none'}:undefined}
          initial={reduced?false:{opacity:0}} animate={pose.scrim}
          className="fixed inset-0 z-50 flex items-center justify-center p-0 bg-black/40 overflow-y-auto"
          {...(isOpen?surface:{})} role={isOpen?'dialog':undefined}
          aria-modal={isOpen?'true':undefined} aria-label={isOpen?'Выбор категории':undefined}
        >
      <motion.div 
        ref={panelRef} data-terra-picker-panel={isOpen?'mobile':undefined}
        initial={reduced?false:pose.closedPose} animate={pose.panel}
        style={pose.closedHeight?{height:pose.closedHeight}:undefined}
        className="terra-editor-shell relative w-full h-full sm:h-auto max-h-full min-h-0 sm:max-w-2xl bg-[var(--terra-canvas)] sm:rounded-2xl border border-[var(--terra-border)] shadow-2xl overflow-hidden font-body text-[#2E3230] dark:text-stone-100 flex flex-col my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {isOpen&&<>
        
        {/* Top Header */}
        <header className="terra-editor-header px-3 py-2 bg-[var(--terra-surface)] border-b border-[var(--terra-border)] flex items-center justify-between gap-2 shrink-0 select-none relative z-30">
          <div className="flex items-center gap-2">
            <button 
              type="button"
              onClick={requestClose}
              aria-label="Закрыть"
              className="w-11 h-11 flex items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-stone-700 dark:text-stone-200 hover:bg-[#F0ECE4] dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
            <h1 className="text-base font-headline font-semibold text-[#2E3230] dark:text-white truncate">
              Выбор категории
            </h1>
          </div>

        </header>

        {/* Scrollable Modal Content */}
        <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y pb-3">
          
          {/* Section Header with Add Category Button */}
          <div className="px-5 pt-3 pb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Wallet size={20} className="text-[var(--terra-primary-text)]" />
              <p className="font-headline font-semibold text-base text-[#2E3230] dark:text-white tracking-tight">
                Структура бюджета
              </p>
            </div>
            <button 
              type="button"
              onClick={handleToggleCreatePanel}
              className="min-h-[44px] px-3.5 flex items-center gap-1.5 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] text-sm font-semibold transition-colors hover:bg-[var(--terra-primary-hover)] cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
            >
              <Plus size={16} className={`transition-transform duration-200 ${isCreatePanelOpen ? 'rotate-45' : ''}`} />
              <span>Создать</span>
            </button>
          </div>

          {/* Create Drawer (Collapsible with smooth AnimatePresence) */}
          <AnimatePresence initial={false}>
            {isCreatePanelOpen && (
              <motion.div 
                data-terra-create-panel
              initial={reduced?false:{height:0,opacity:0}}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={terraTransition(reduced,.18)}
                className="overflow-hidden px-4 mb-2"
              >
                <div className="bg-[var(--terra-surface)] rounded-2xl p-4 shadow-xs border border-[var(--terra-border)] space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-[#E8E4DA]/60 dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-[#F0E8DB] dark:bg-white/10 flex items-center justify-center text-[#2E3230] dark:text-white">
                        <FolderPlus size={18} />
                      </div>
                      <h3 className="font-headline text-sm font-semibold text-[#2E3230] dark:text-white">
                        Новая категория
                      </h3>
                    </div>
                    <button 
                      type="button"
                      onClick={closeCreatePanel} aria-label="Скрыть форму"
                      className="w-11 h-11 shrink-0 rounded-lg bg-[#F5F1EA] dark:bg-white/10 flex items-center justify-center text-stone-500 hover:text-stone-800 dark:hover:text-white active:scale-90 transition-transform cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-500 dark:text-[var(--terra-muted)] mb-1 uppercase tracking-wider font-label">
                        Название категории
                      </label>
                      <div className="flex min-w-0 items-center bg-[var(--terra-soft)] rounded-xl px-3 border border-[var(--terra-border)]">
                        <Tag size={16} className="text-[var(--terra-muted)] mr-2 shrink-0" />
                        <input 
                          ref={newCatNameInputRef} aria-label="Название категории"
                          type="text"
                          value={newCategoryName}
                          onChange={(e) => setNewCategoryName(e.target.value)}
                          placeholder="Например: Домашние питомцы"
                          className="w-full min-w-0 min-h-[44px] bg-transparent border-0 text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] rounded-md font-medium"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-500 dark:text-[var(--terra-muted)] mb-1 uppercase tracking-wider font-label">
                        Подкатегории
                      </label>
                      <div className="flex items-center gap-2 mb-2">
                        <div className="flex-1 min-w-0 flex items-center bg-[var(--terra-soft)] rounded-xl px-3 border border-[var(--terra-border)]">
                          <input 
                            ref={newSubcatInputRef} aria-label="Название подкатегории"
                            type="text"
                            value={newSubcategoryInput}
                            onChange={(e) => setNewSubcategoryInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddSubcategoryTag();
                              }
                            }}
                            placeholder="Добавить пункт..."
                            className="w-full min-w-0 min-h-[44px] bg-transparent border-0 text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] rounded-md"
                          />
                        </div>
                        <button 
                          type="button"
                          onClick={handleAddSubcategoryTag} aria-label="Добавить подкатегорию"
                          className="w-11 h-11 rounded-xl bg-[var(--terra-soft)] text-[var(--terra-primary-text)] flex items-center justify-center active:scale-95 transition-transform cursor-pointer shrink-0"
                        >
                          <Plus size={18} />
                        </button>
                      </div>

                      {/* Tag Chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {subcategoryTags.map((tag, idx) => (
                          <div key={`${tag}-${idx}`} className="inline-flex max-w-full items-center gap-1 bg-[var(--terra-soft)] text-[var(--terra-ink)] pl-2 rounded-lg text-sm font-medium [overflow-wrap:anywhere]">
                            <span>{tag}</span>
                            <button 
                              type="button"
                              onClick={() => handleRemoveTag(idx)}
                              aria-label={`Удалить подкатегорию: ${tag}`} className="w-11 h-11 shrink-0 rounded-lg flex items-center justify-center text-[var(--terra-muted)] hover:text-[var(--terra-danger-text)] transition-colors cursor-pointer"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button 
                      type="button"
                      onClick={handleSaveCategoryBundle} disabled={isConfirming||!onAddCategory}
                      className="w-full mt-2 min-h-[44px] bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors hover:bg-[var(--terra-primary-hover)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-60 cursor-pointer"
                    >
                      <Check size={16} />
                      <span>Сохранить категорию</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Live Search Bar */}
          <div className="px-4 mb-3">
            <p role="status" data-testid="category-save-status" className={categorySaveStatus?'mb-2 text-sm text-[var(--terra-primary-text)] [overflow-wrap:anywhere]':'sr-only'}>{categorySaveStatus}</p>
            <div className="relative flex items-center bg-[var(--terra-surface)] rounded-xl px-2 border border-[var(--terra-border)] focus-within:border-[#4A7C59] transition-all">
              <Search size={18} className="text-[var(--terra-muted)] mr-2.5 shrink-0" />
              <input 
                type="text"
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск категории"
                aria-label="Поиск по категориям" className="w-full min-w-0 min-h-[44px] bg-transparent text-base text-[var(--terra-ink)] placeholder:text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
              />
              {searchQuery && (
                <button 
                  type="button"
                  onClick={clearSearch}
                  aria-label="Очистить поиск" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-[var(--terra-muted)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Categories Accordion List */}
          <div className="px-4 space-y-3">
            {filteredParents.length === 0 && (
              <div className="py-6 text-center text-sm text-[var(--terra-muted)]" role="status">
                <p className="font-medium text-[var(--terra-ink)]">Категории не найдены</p>
                <p className="mt-1 text-xs">Попробуйте другой запрос.</p>
              </div>
            )}
            {filteredParents.map(parent => {
              const subcats = subcategoriesByParent.get(parent.id) || [];
              const isExpanded = Boolean(expandedCatIds[parent.id]);
              const isParentSelected = activeSelectedId === parent.id;
              const hasActiveChild = subcats.some(s => s.id === activeSelectedId);

              return (
                <div 
                  key={parent.id}
                  className={`bg-[var(--terra-surface)] rounded-2xl p-4 shadow-2xs border transition-all ${
                    isParentSelected || hasActiveChild
                      ? 'border-2 border-[var(--terra-primary-text)] shadow-xs'
                      : 'border-[var(--terra-border)]'
                  }`}
                >
                  {/* Separate keyboard-accessible accordion and contextual action. */}
                  <div className="flex items-center gap-1">
                    <button type="button" aria-expanded={isExpanded} aria-label={parent.label}
                      onClick={() => toggleAccordion(parent.id)}
                      className="flex flex-1 min-w-0 items-center justify-between gap-1 min-h-[44px] text-left rounded-lg focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div 
                        className="w-11 h-11 rounded-2xl bg-[#F5F1EA] dark:bg-white/10 flex items-center justify-center text-[var(--terra-primary-text)] shrink-0"
                        style={parent.color ? { color: parent.color } : undefined}
                      >
                        {getIconById(parent.icon, 22)}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-headline font-semibold text-sm text-[#2E3230] dark:text-white truncate">
                          {parent.label}
                        </h4>
                        <p className="text-xs text-stone-500 dark:text-[var(--terra-muted)] font-body truncate">
                          {subcats.length} {subcats.length === 1 ? 'подкатегория' : 'подкатегорий'}
                        </p>
                      </div>
                    </div>

                      <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-[var(--terra-muted)] transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}/>
                    </button>
                    <button type="button" disabled={!onAddCategory}
                      aria-label={`Добавить подкатегорию: ${parent.label}`}
                      title="Добавить подкатегорию"
                      onClick={() => handleQuickAddSubcategoryForParent(parent.label)}
                      className="w-11 h-11 shrink-0 rounded-full bg-[#F5F1EA] dark:bg-white/10 text-stone-600 dark:text-stone-300 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50">
                      <Plus size={16}/>
                    </button>
                  </div>

                  {/* Accordion Content with smooth AnimatePresence */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div 
                        initial={reduced?false:{height:0,opacity:0}}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={reduced?{duration:0}:{duration:.25,ease:'easeInOut'}}
                        className="overflow-hidden"
                      >
                        <div className="warm-mobile-category-grid grid grid-cols-2 gap-2 text-xs font-body pt-3 mt-1">
                          
                          {/* Each choice is a native toggle button; moving is a separate sibling. */}
                          <button type="button" aria-pressed={isParentSelected}
                            onClick={() => handleSelect(parent.id)}
                            className={`subcat-card subcat-item p-3 text-left rounded-xl cursor-pointer flex flex-col justify-between min-h-[64px] border focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] ${isParentSelected ? 'is-selected bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] border-[#4A7C59]' : 'bg-[var(--terra-soft)] text-[var(--terra-ink)] border-transparent'}`}>
                            <span className="flex items-start justify-between gap-1">
                              <span className="font-semibold text-xs">Все расходы ({parent.label})</span>
                              {isParentSelected && <Check size={16} aria-hidden="true" className="shrink-0"/>}
                            </span>
                            <span className={`text-[10px] ${isParentSelected?'text-white':'text-[var(--terra-muted)]'}`}>Общая категория</span>
                          </button>
                          {subcats.map(sub => {
                            const isSubSelected = activeSelectedId === sub.id;
                            return (
                              <div key={sub.id} className={`flex min-w-0 rounded-xl border ${isSubSelected?'bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] border-[#4A7C59]':'bg-[var(--terra-soft)] text-[var(--terra-ink)] border-transparent'}`}>
                                <button type="button" aria-pressed={isSubSelected}
                                  onClick={() => handleSelect(sub.id)}
                                  className="subcat-card subcat-item flex min-w-0 flex-1 flex-col items-start justify-between gap-2 min-h-[64px] py-2 pl-2 pr-1 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
                                  <span className="font-semibold text-xs break-words max-w-full">{sub.label}</span>
                                  <span className={`text-[10px] break-words max-w-full ${isSubSelected?'text-white':'text-[var(--terra-muted)]'}`}>{parent.label}</span>
                                </button>
                                <button type="button" disabled={!onAddCategory}
                                  aria-label={`Перенести подкатегорию: ${sub.label}`}
                                  title="Перенести подкатегорию"
                                  onClick={() => openMove(sub)}
                                  className={`self-center w-11 h-11 shrink-0 rounded-lg grid place-items-center focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50 ${isSubSelected?'text-white hover:bg-white/20':'text-[var(--terra-muted)] hover:bg-[var(--terra-surface)]'}`}>
                                  <FolderOutput size={15}/>
                                </button>
                              </div>
                            );
                          })}

                          {/* Quick Add Subcategory Card */}
                          <button 
                            type="button"
                            onClick={() => handleQuickAddSubcategoryForParent(parent.label)}
                            className="p-3 rounded-xl bg-[#F5F1EA]/60 dark:bg-white/5 text-[var(--terra-primary-text)] cursor-pointer hover:bg-[#EAE6DE] flex flex-col items-center justify-center gap-1 min-h-[64px] active:scale-95 transition-transform border border-dashed border-[#4A7C59]/30"
                          >
                            <Plus size={18} />
                            <span className="font-label font-bold text-[11px] tracking-tight">Подкатегория</span>
                          </button>

                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {/* Live Selection Status Strip */}
          <div className="mt-4 mx-4 p-3 rounded-xl bg-[var(--terra-surface)] flex items-center justify-between text-xs text-stone-600 dark:text-stone-300 font-body border border-[var(--terra-border)]">
            <div className="flex items-center gap-2 min-w-0 pr-2">
              <Check size={16} className="text-[var(--terra-primary-text)] shrink-0" />
              <span className="truncate">
                Выбрано: <strong className="font-semibold text-[#2E3230] dark:text-white">
                  {currentSelectionInfo ? `${currentSelectionInfo.categoryName} / ${currentSelectionInfo.subcategoryName}` : 'Не выбрано'}
                </strong>
              </span>
            </div>
            {activeSelectedId && (
              <button 
                type="button"
                onClick={() => setActiveSelectedId(null)}
                className="text-xs text-[var(--terra-primary-text)] font-semibold hover:underline shrink-0 cursor-pointer"
              >
                Сбросить
              </button>
            )}
          </div>

        </main>

        {/* Fixed Bottom Actions Bar */}
        <div className="shrink-0 w-full pb-[env(safe-area-inset-bottom,0px)] bg-[var(--terra-surface)] shadow-[0_-4px_20px_rgba(46,50,48,0.06)] border-t border-[#E8E4DA]/60 dark:border-white/10">
          <div className="h-16 px-5 flex items-center justify-between gap-3">
            <button 
              type="button"
              onClick={() => setActiveSelectedId(null)}
              className="h-11 px-5 flex items-center justify-center rounded-xl bg-[#F0ECE4] dark:bg-[#252528] text-stone-700 dark:text-stone-300 font-label text-xs font-semibold active:scale-95 transition-all cursor-pointer"
            >
              Сбросить
            </button>
            <button 
              type="button"
              onClick={handleConfirm}
              disabled={!activeSelectedId}
              className={`flex-1 h-11 px-5 flex items-center justify-center gap-2 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] font-label text-xs font-semibold shadow-xs active:scale-[0.98] transition-all cursor-pointer ${
                !activeSelectedId ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              <Check size={16} />
              <span>{isConfirming ? 'Привязано!' : 'Подтвердить выбор'}</span>
            </button>
          </div>
        </div>

        {/* Modal Dialog for Moving Subcategory */}
        {movingSubcategory && (
          <div {...moveSurface} role="dialog" aria-modal="true" aria-label="Перенос подкатегории" aria-busy={isMoving} className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-[var(--terra-surface)] rounded-2xl border border-[var(--terra-border)] shadow-2xl p-4 max-w-sm w-full space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--terra-border)] pb-2">
                <div>
                  <h3 className="text-xs font-bold text-[#1E261E] dark:text-white">
                    Перенос подкатегории
                  </h3>
                  <p className="text-[11px] text-stone-500 dark:text-[var(--terra-muted)]">
                    «{movingSubcategory.label}»
                  </p>
                </div>
                <button 
                  type="button" 
                  onClick={closeMove} disabled={isMoving} aria-label="Отменить перенос"
                  className="w-11 h-11 grid place-items-center rounded-lg text-[var(--terra-muted)] hover:text-stone-700 dark:hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="text-[11px] text-stone-600 dark:text-stone-300 font-medium">
                Выберите новую родительскую категорию:
              </p>

              <div className="max-h-52 overflow-y-auto space-y-1 custom-scrollbar pr-1">
                {parentCategories.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isMoving||!onAddCategory||movingSubcategory.parentId===p.id} onClick={() => handleMoveSubcategoryToParent(p)}
                    className="min-h-[44px] w-full text-left p-2.5 rounded-xl border border-[var(--terra-border)] hover:border-[#4A7C59] hover:bg-[#F5F1EA] dark:hover:bg-[#2A2A2E] text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center justify-between transition-all cursor-pointer"
                  >
                    <span>{p.label}</span>
                    <ArrowRight size={13} className="text-[var(--terra-muted)]" />
                  </button>
                ))}
              </div>

              {moveError&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{moveError}</p>}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={closeMove} disabled={isMoving}
                  className="min-h-[44px] min-w-[44px] px-3 py-1.5 border border-[var(--terra-control-border)] text-stone-700 dark:text-stone-300 font-semibold text-xs rounded-xl hover:bg-[#EAE6DE] cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            </div>
          </div>
        )}

        </>}
      </motion.div>
    </motion.div>
  );
};

export default MobileCategoryPickerModal;
