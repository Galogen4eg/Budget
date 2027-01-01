import {useEffect,useState} from 'react';
import {budgetTransactionDay} from '../utils/budgetFinancialMath';

const todayKey=()=>budgetTransactionDay(new Date().toISOString())!;
/** Local day changes while the page is open or returning from suspension. */
export function useBudgetToday():string{
 const [day,setDay]=useState(todayKey);
 useEffect(()=>{
  let timeout:ReturnType<typeof setTimeout>;
  const sync=()=>{
   clearTimeout(timeout);setDay(todayKey());
   const now=new Date(),next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
   timeout=setTimeout(sync,Math.max(50,next.getTime()-now.getTime()+50));
  };
  sync();window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync);
  return ()=>{clearTimeout(timeout);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);};
 },[]);
 return day;
}
