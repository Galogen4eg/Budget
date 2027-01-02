import React from 'react';
import type {Transaction, Category, FamilyMember} from '../../types';
import {WarmFeedRow,type WarmFeedActions} from './WarmFeedRow';
import {warmFeedTime} from '../../utils/warmFeed';
import {TerraTransactionRow} from '../TerraTransactionRow';
import {useData} from '../../contexts/DataContext';
import {isFutureBudgetTransaction} from '../../utils/budgetFinancialMath';

interface Props{
 tx:Transaction;
 category?:Category;
 member?:FamilyMember|null;
 showMember?:boolean;
 privacy:boolean;
 onEdit:(tx:Transaction)=>void;
 actions?:WarmFeedActions;openId?:string|null;setOpenId?:(id:string|null)=>void;
}
export default function DrillDownRow({tx,category,member,showMember=true,privacy,onEdit,actions,openId,setOpenId}:Props){
 const {budgetToday}=useData();
 const title=tx.note||tx.payee||tx.rawNote||category?.label||(tx.type==='income'?'Доход':'Расход');
 const detail=[warmFeedTime(tx.date),showMember?(member?.name||'Семья'):undefined,category?.label||'Неизвестная категория'].filter(Boolean).join(' · ');
 const content=<TerraTransactionRow tx={tx} category={category} title={title} detail={detail}
  rawNote={tx.rawNote!==title?tx.rawNote:undefined} future={isFutureBudgetTransaction(tx.date,budgetToday)} privacy={privacy} hideAccountScope={!showMember} onEdit={onEdit} variant="drilldown"/>;
 return actions&&setOpenId?<WarmFeedRow row={tx} title={title} actions={actions} privacy={privacy} openId={openId??null} setOpenId={setOpenId}>{content}</WarmFeedRow>:content;
}
