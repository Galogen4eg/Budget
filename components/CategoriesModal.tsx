import React, { useState, useEffect } from 'react';
import { Category, AppSettings, Transaction } from '../types';
import {AnimatePresence} from 'framer-motion';
import DesktopCategoryPickerModal from './DesktopCategoryPickerModal';
import MobileCategoryPickerModal from './MobileCategoryPickerModal';
import useBodyScrollLock from '../hooks/useBodyScrollLock';

export interface CategoriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  transactions: Transaction[];
  currentMonth?: Date;
  settings?: AppSettings;
  initialCategoryId?: string | null;
  onSaveCategoryLimit?: (categoryId: string, limit: number) => void;
  onAddCategory?: (category: Category) => void | Promise<void>;
  onAddCategoryBundle?:(categories:readonly Category[])=>Promise<void>;
  onSelectCategory?: (categoryId: string) => void;
}

/**
 * Adaptive Categories Modal router component:
 * - On desktop screens (>=768px): renders DesktopCategoryPickerModal
 * - On mobile screens (<768px): renders MobileCategoryPickerModal
 */
export const CategoriesModal: React.FC<CategoriesModalProps> = ({
  isOpen,
  onClose,
  categories,
  transactions = [],
  initialCategoryId,
  onAddCategory,onAddCategoryBundle,
  onSelectCategory
}) => {
  const [isDesktop, setIsDesktop] = useState(() => 
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  useBodyScrollLock(isOpen);

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const Picker=isDesktop?DesktopCategoryPickerModal:MobileCategoryPickerModal;
  // The router must remain mounted while the selected child is exiting.
  // Distinct viewport keys release the old focus owner on responsive changes.
  return <AnimatePresence>{isOpen&&<Picker
    key={isDesktop?'desktop-category-picker':'mobile-category-picker'}
    isOpen={isOpen}
    onClose={onClose}
    categories={categories}
    selectedCategoryId={initialCategoryId}
    onSelectCategory={(categoryId) => {
      if(onSelectCategory)onSelectCategory(categoryId);
      onClose();
    }}
    onAddCategory={onAddCategory} onAddCategoryBundle={onAddCategoryBundle}
    transactions={transactions}
  />}</AnimatePresence>;
};

export default CategoriesModal;
