import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { ShoppingItem, AppSettings, FamilyMember } from '../types';
import ShoppingListDesktop from './ShoppingListDesktop';
import ShoppingListMobile from './ShoppingListMobile';
import ShoppingQuickListsPanel from './ShoppingQuickListsPanel';
import {useAuth} from '../contexts/AuthContext';
import {useData} from '../contexts/DataContext';
import {SolisPantryWorkspace} from './SolisShoppingPresentation';
import {useWarmShoppingCompletion} from '../hooks/useWarmShoppingCompletion';
import './warmShoppingServices.css';
import './solisHome.css';
import './solisHomeControlPress.css';

export interface ShoppingListProps {
  active?:boolean;solisPantry?:boolean;onSolisPantryChange?:(open:boolean)=>void;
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
  const {shoppingReady,pantry,beginWorkspaceMutation}=useData();
  const pantryView=props.solisPantry===true,shoppingVisible=props.active!==false&&!pantryView;
  const shoppingPane=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{if(shoppingPane.current)shoppingPane.current.inert=pantryView;},[pantryView]);
  const completion=useWarmShoppingCompletion(props.items,familyId,user?.uid,()=>beginWorkspaceMutation('shopping'));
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
      <div data-solis-home-view="shopping" ref={shoppingPane} aria-hidden={pantryView||undefined} className={pantryView?"hidden":"flex-1 min-h-0 flex flex-col overflow-hidden"}>
        {isDesktop ? <ShoppingListDesktop {...props} visible={shoppingVisible} completion={completion} beforeContent={<ShoppingQuickListsPanel items={props.items} members={props.members} dedicatedPantry={props.solisPantry!==undefined} pantryOpen={props.solisPantry} onPantryChange={props.onSolisPantryChange}/>}/> : <ShoppingListMobile {...props} visible={shoppingVisible} completion={completion} beforeContent={<ShoppingQuickListsPanel items={props.items} members={props.members} dedicatedPantry={props.solisPantry!==undefined} pantryOpen={props.solisPantry} onPantryChange={props.onSolisPantryChange}/>}/>}
      </div>
      {pantryView&&<SolisPantryWorkspace familyId={familyId||null} items={pantry} ready={shoppingReady} onReturn={()=>props.onSolisPantryChange?.(false)}/>}
    </div>
  );
};

export default ShoppingList;
