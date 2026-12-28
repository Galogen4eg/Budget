import React, { useState, useEffect, useRef } from 'react';
import { ShoppingItem, AppSettings, FamilyMember } from '../types';
import ShoppingListDesktop from './ShoppingListDesktop';
import ShoppingListMobile from './ShoppingListMobile';
import ShoppingQuickListsPanel from './ShoppingQuickListsPanel';

export interface ShoppingListProps {
  moneyActive?: boolean;
  onOpenWallet?:()=>void;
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

  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!props.moneyActive)return;
    const heading=root.current?.querySelector<HTMLElement>('h1');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
  },[props.moneyActive,isDesktop]);

  return (
    <div ref={root} className="h-full min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {isDesktop ? <ShoppingListDesktop {...props} beforeContent={<ShoppingQuickListsPanel items={props.items} members={props.members} onOpenWallet={props.onOpenWallet}/>}/> : <ShoppingListMobile {...props} beforeContent={<ShoppingQuickListsPanel items={props.items} members={props.members} onOpenWallet={props.onOpenWallet}/>}/>}
      </div>
    </div>
  );
};

export default ShoppingList;
