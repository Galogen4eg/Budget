import React from 'react';
import type {Transaction, Category, FamilyMember} from '../../types';
import {TerraTransactionRow} from '../TerraTransactionRow';

interface Props{
 tx:Transaction;
 category?:Category;
 member?:FamilyMember|null;
 showMember?:boolean;
 privacy:boolean;
 onEdit:(tx:Transaction)=>void;
}
export default function DrillDownRow({tx,category,member,showMember=true,privacy,onEdit}:Props){
 const title=tx.note||tx.payee||tx.rawNote||category?.label||(tx.type==='income'?'Доход':'Расход');
 const detail=[showMember?(member?.name||'Семья'):undefined,category?.label||'Неизвестная категория'].filter(Boolean).join(' · ');
 return <TerraTransactionRow tx={tx} category={category} title={title} detail={detail}
  rawNote={tx.rawNote!==title?tx.rawNote:undefined} privacy={privacy} hideAccountScope={!showMember} onEdit={onEdit} variant="drilldown"/>;
}
