import React from 'react';
import type {Transaction, Category, FamilyMember} from '../../types';
import {TerraTransactionRow} from '../TerraTransactionRow';

interface Props{
 tx:Transaction;
 category?:Category;
 member?:FamilyMember|null;
 privacy:boolean;
 onEdit:(tx:Transaction)=>void;
}
export default function DrillDownRow({tx,category,member,privacy,onEdit}:Props){
 const title=tx.note||tx.payee||tx.rawNote||category?.label||(tx.type==='income'?'Доход':'Расход');
 const detail=[member?.name||'Семья',category?.label||'Неизвестная категория'].join(' · ');
 return <TerraTransactionRow tx={tx} category={category} title={title} detail={detail}
  rawNote={tx.rawNote!==title?tx.rawNote:undefined} privacy={privacy} onEdit={onEdit} variant="drilldown"/>;
}
