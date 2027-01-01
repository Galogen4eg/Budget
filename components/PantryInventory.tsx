import React,{useState,useRef,useEffect} from 'react';
import {Pencil,Trash2} from 'lucide-react';
import type {PantryItem} from '../types';
import {updateItem,deleteItem} from '../utils/db';
import {normalizePantryEdit} from '../utils/pantryMove';
import {solisPantryExpiry,solisPantryCategory} from '../utils/solisHomePresentation';
import {toast} from 'sonner';
import {useData} from '../contexts/DataContext';
type Props={familyId:string|null;items:PantryItem[];ready:boolean;solis?:boolean};
type Draft={id:string;amount:string;unit:string;expiryDate:string};
const field='w-full min-w-0 min-h-[44px] rounded-lg border border-[var(--terra-border)] bg-[var(--terra-surface)] px-3 text-sm text-[var(--terra-ink)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]';
const action='min-h-[44px] min-w-[44px] px-3 rounded-lg text-sm font-medium focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50';
export default function PantryInventory({familyId,items,ready,solis=false}:Props){
 const {beginWorkspaceMutation}=useData();
 const [draft,setDraft]=useState<Draft|null>(null);
 const [confirmId,setConfirmId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const pending=useRef(false);
 const [error,setError]=useState('');
 const [limit,setLimit]=useState(10);
 const editorRef=useRef<HTMLFormElement>(null);
 const confirmationRef=useRef<HTMLDivElement>(null);
 const draftId=draft?.id;
 useEffect(()=>{const target=draftId?editorRef.current:confirmId?confirmationRef.current:null;if(target){target.scrollIntoView({block:'nearest',behavior:'auto'});target.focus({preventScroll:true});}},[draftId,confirmId]);
 const run=async(work:(id:string)=>Promise<void>)=>{
  if(pending.current||!familyId||!ready)return;
  pending.current=true;setBusy(true);setError('');
  try{const currentWorkspace=beginWorkspaceMutation('shopping');await work(familyId);if(currentWorkspace()){setDraft(null);setConfirmId(null);}}
  catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить изменения');}
  finally{pending.current=false;setBusy(false);}
 };
 if(!ready)return <p role="status" className="text-sm text-[var(--terra-muted)]">Ожидаем данные кладовой…</p>;
 if(!items.length)return <p className="py-2 text-sm text-[var(--terra-muted)]">Кладовая пуста. Перенесите сюда купленный товар.</p>;
 return <div className="space-y-2 min-w-0">
 <ul data-testid="pantry-list" className={solis?"solis-pantry-grid":"divide-y divide-[var(--terra-border)]"}>
 {items.slice(0,limit).map(item=>{const expiry=solisPantryExpiry(item,new Date());return <li data-pantry-id={item.id} data-solis-spot={solis?true:undefined} key={item.id} className={solis?"solis-pantry-card solis-surface":"py-2 flex flex-wrap items-center gap-2 text-sm"}>
 <div className="flex-1 min-w-0"><div className="solis-pantry-title"><div className="font-semibold break-words">{item.title}</div>{solis&&<span data-solis-pantry-expiry={expiry.tone}>{expiry.label}</span>}</div><div className="tabular-nums text-[var(--terra-muted)]">{solis&&<span>{solisPantryCategory(item.category)} · </span>}{solis?'Остаток: ':''}<strong>{item.amount} {item.unit}</strong></div>{!solis&&<div className="text-xs text-[var(--terra-muted)]">{item.expiryDate?'Годен до: '+item.expiryDate.slice(0,10).split('-').reverse().join('.'):'Срок не указан'}</div>}</div>
 <div className={solis?"solis-pantry-actions":"contents"}><button type="button" className={action} aria-label={'Редактировать запас: '+item.title} disabled={busy||!familyId} onClick={()=>{setError('');setConfirmId(null);setDraft({id:item.id,amount:item.amount,unit:item.unit,expiryDate:item.expiryDate?.slice(0,10)||''});}}><Pencil size={16}/>{solis&&<span>Изменить</span>}</button>
 <button type="button" className={action+' text-[var(--terra-danger-text)]'} aria-label={'Удалить запас: '+item.title} disabled={busy||!familyId} onClick={()=>{setError('');setDraft(null);setConfirmId(item.id);}}><Trash2 size={16}/>{solis&&<span>Удалить</span>}</button></div>
 </li>;})}
 </ul>
 {items.length>limit&&<div className="flex flex-wrap gap-2 items-center justify-between"><span role="status" className="text-xs text-[var(--terra-muted)]">Показано {limit} из {items.length}</span><button type="button" className={action+' text-[var(--terra-primary-text)]'} onClick={()=>setLimit(n=>n+10)}>Показать ещё {Math.min(10,items.length-limit)}</button></div>}
 {draft&&<form ref={editorRef} tabIndex={-1} aria-label="Редактирование запаса" className={solis?"solis-surface solis-pantry-editor space-y-3":"space-y-2 border-t border-[var(--terra-border)] pt-3"} onSubmit={e=>{e.preventDefault();void run(async id=>{if(!items.some(x=>x.id===draft.id))throw Error('Запас уже удалён');await updateItem(id,'pantry',draft.id,normalizePantryEdit(draft));toast.success('Запас обновлён');});}}>
 <h3 className="font-semibold text-sm">{items.find(x=>x.id===draft.id)?.title||'Запас'}</h3>
 <div className="grid grid-cols-2 gap-2"><label className="text-sm min-w-0">Количество<input className={field} inputMode="decimal" required value={draft.amount} disabled={busy} onChange={e=>setDraft({...draft,amount:e.target.value})}/></label>
 <label className="text-sm min-w-0">Единица<input className={field} required maxLength={30} value={draft.unit} disabled={busy} onChange={e=>setDraft({...draft,unit:e.target.value})}/></label></div>
 <label className="block text-sm">Годен до<input className={field} type="date" value={draft.expiryDate} disabled={busy} onChange={e=>setDraft({...draft,expiryDate:e.target.value})}/></label>
 <div className="flex flex-wrap gap-2"><button type="submit" className={action+' bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)]'} disabled={busy||!familyId}>{busy?'Сохранение…':'Сохранить'}</button><button type="button" className={action} disabled={busy} onClick={()=>{setDraft(null);setError('');}}>Отмена</button></div></form>}
 {confirmId&&<div ref={confirmationRef} tabIndex={-1} role="group" aria-label="Подтверждение удаления запаса" className={solis?"solis-surface solis-pantry-editor space-y-3":"space-y-2 border-t border-[var(--terra-border)] pt-3"}><p className="text-sm">Удалить «{items.find(x=>x.id===confirmId)?.title||'запас'}» из кладовой?</p><div className="flex gap-2"><button type="button" disabled={busy||!familyId} className={action+' text-[var(--terra-danger-text)]'} onClick={()=>void run(async id=>{await deleteItem(id,'pantry',confirmId);toast.success('Запас удалён');})}>Удалить</button><button type="button" className={action} disabled={busy} onClick={()=>{setConfirmId(null);setError('');}}>Отмена</button></div></div>}
 {error&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{error}</p>}
 </div>;
}
