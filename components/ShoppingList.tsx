import React, { useState, useEffect } from 'react';
import { ShoppingItem, AppSettings, FamilyMember } from '../types';
import ShoppingListDesktop from './ShoppingListDesktop';
import ShoppingListMobile from './ShoppingListMobile';
import ShoppingQuickListsPanel from './ShoppingQuickListsPanel';
import {useAuth} from '../contexts/AuthContext';
import {useWarmShoppingCompletion} from '../hooks/useWarmShoppingCompletion';
import './warmShoppingServices.css';

export interface ShoppingListProps {
  items: ShoppingItem[];
  setItems: React.Dispatch<React.SetStateAction<ShoppingItem[]>>;
  settings: AppSettings;
  members: FamilyMember[];
  onCompletePurchase?: () => void;
  onMoveToPantry: (item: ShoppingItem) => Promise<void>;
  onSendToTelegram: (items: ShoppingItem[]) => Promise<boolean>;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
}

export const ShoppingList: React.FC<ShoppingListProps> = (props) => {
  const {familyId,user}=useAuth();
  const completion=useWarmShoppingCompletion(props.items,familyId,user?.uid);
  const [isDesktop, setIsDesktop] = useState(() => 
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );

  useEffect(() => {
    const checkDesktop = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    checkDesktop();
    window.addEventListener('resize', checkDesktop);
    return () => window.removeEventListener('resize', checkDesktop);
  }, []);

  return (
    <div data-warm-shopping="true" className="h-full min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {isDesktop ? <ShoppingListDesktop {...props} completion={completion} beforeContent={<ShoppingQuickListsPanel items={props.items} members={props.members}/>}/> : <ShoppingListMobile {...props} completion={completion} beforeContent={<ShoppingQuickListsPanel items={props.items} members={props.members}/>}/>}
      </div>
    </div>
  );
};

export default ShoppingList;
