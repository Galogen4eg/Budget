import { useState, useMemo, useCallback, useRef,useEffect } from 'react';
import { ShoppingItem } from '../types';
import { parseQuickShoppingInput, createShoppingItemsFromQuickText, QUICK_SHOPPING_CLARIFY } from '../utils/quickShoppingParser';
import { recordCommittedShoppingEvents, applyCommittedShoppingChanges } from '../utils/shoppingManager';
import { saveShoppingMerge } from '../utils/db';
import {useWarmShoppingCompletion,type WarmShoppingCompletion} from './useWarmShoppingCompletion';
import { toast } from 'sonner';

export interface UseQuickShoppingInput {
  shoppingItems: ShoppingItem[];
  setShoppingItems: React.Dispatch<React.SetStateAction<ShoppingItem[]>>;
  familyId: string | null;
  currentMemberId: string;
  uid?:string;
  ready:boolean;
  beginMutation:()=>()=>boolean;
}

export interface UseQuickShoppingOutput {
  newShoppingTitle: string;
  setNewShoppingTitle: (val: string) => void;
  isAddingShopping: boolean;
  pendingShoppingIds: readonly string[];
  completion:WarmShoppingCompletion;
  presentedShoppingItems:ShoppingItem[];
  liveParsedShopping: ReturnType<typeof parseQuickShoppingInput>;
  handleToggleShopping: (item: ShoppingItem) => Promise<void>;
  handleAddShoppingInline: (e: React.FormEvent) => Promise<void>;
}

/**
 * Custom hook to encapsulate the logic for quick parsing and inline additions/mutations of shopping list items.
 */
export function useQuickShopping({
  shoppingItems,
  setShoppingItems,
  familyId,
  currentMemberId,uid,ready,beginMutation,
}: UseQuickShoppingInput): UseQuickShoppingOutput {
  const [newShoppingTitle, setNewShoppingTitle] = useState('');
  const [isAddingShopping, setIsAddingShopping] = useState(false);
  const addingRef=useRef(false);
  const completion=useWarmShoppingCompletion(shoppingItems,familyId,uid,beginMutation);
  const scope=JSON.stringify([familyId,uid]),scopeRef=useRef(scope);scopeRef.current=scope;
  useEffect(()=>{setNewShoppingTitle('');setIsAddingShopping(false);addingRef.current=false;},[scope]);
  const pendingShoppingIds=shoppingItems.filter(item=>completion.disabled(item.id)).map(item=>item.id);
  const presentedShoppingItems=completion.rows(shoppingItems);

  const liveParsedShopping = useMemo(() => {
    return parseQuickShoppingInput(newShoppingTitle);
  }, [newShoppingTitle]);

  const handleToggleShopping = async(item:ShoppingItem)=>{await completion.toggle(item);};

  const handleAddShoppingInline = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newShoppingTitle.trim();
    if (!raw || addingRef.current||!ready) return;
    let stillCurrent:()=>boolean;
    try{stillCurrent=beginMutation();}catch(error){toast.error(error instanceof Error?error.message:'Список покупок не подтверждён');return;}
    addingRef.current=true;

    try {
      setIsAddingShopping(true);
      if (!currentMemberId || currentMemberId === 'all') {
        throw new Error('Ваш аккаунт не привязан к семейному профилю. Выберите свой профиль в настройках.');
      }
      const targetMemberId = currentMemberId;
      const parsedItems = createShoppingItemsFromQuickText(raw, targetMemberId);
      if (parsedItems.length === 0) {toast.error(QUICK_SHOPPING_CLARIFY);return;}

            if (!familyId) throw new Error('Семейный аккаунт недоступен');
      const {
        itemsToUpdateInDb,
        itemsToAddInDb,
        purchaseEvents
      } = await saveShoppingMerge(familyId, shoppingItems, parsedItems, targetMemberId);
      if(!stillCurrent())return;
      recordCommittedShoppingEvents(purchaseEvents);
      setShoppingItems(prev => applyCommittedShoppingChanges(prev, itemsToUpdateInDb, itemsToAddInDb));
      setNewShoppingTitle('');
      toast.success('Покупка успешно добавлена!');
    } catch (err) {
      if(!stillCurrent())return;
      console.error('Failed to add shopping item inline:', err);
      toast.error(err instanceof Error ? err.message : 'Ошибка добавления покупок');
    } finally {
      if(scopeRef.current===scope){addingRef.current=false;setIsAddingShopping(false);}
    }
  }, [newShoppingTitle, isAddingShopping, shoppingItems, currentMemberId, familyId, setShoppingItems,ready,beginMutation,scope]);

  return {
    newShoppingTitle,
    setNewShoppingTitle,
    isAddingShopping,
    pendingShoppingIds,completion,presentedShoppingItems,
    liveParsedShopping,
    handleToggleShopping,
    handleAddShoppingInline,
  };
}

export default useQuickShopping;
