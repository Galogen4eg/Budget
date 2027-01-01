import {TerraDialogHeader,TerraDialogBody,TerraDialogFooter} from './TerraDialogParts';
import {TerraCloseButton} from './TerraIconButton';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {motion} from 'framer-motion';
import { useModalSurface } from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import { X, Copy, Trash2, CheckCircle2, ShieldCheck, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Transaction,Category } from '../types';
import AlfaReconcilePanel from './AlfaReconcilePanel';
import type {AlfaReconcileReport,AlfaReconcileChoice} from '../utils/alfaStatementReconcile';
import type {BulkDeleteReview} from '../utils/bulkTransactionDelete';
import { isPotentialDuplicate, isDuplicateSelectionSafe } from '../utils/duplicateReview';

interface DuplicatesModalProps {
  transactions: Transaction[];
  onClose: () => void;
  onPrepareDelete: (ids:string[],groups:readonly {key:string;items:readonly {id:string}[]}[],ignored:readonly string[])=>BulkDeleteReview;
  onIgnore?: (pairIds: string[]) => void | Promise<void>; // New prop for ignoring
  ignoredPairs?: string[];
  reconciliationOnly?:boolean;
  reviewReady?:boolean;
  isVisitCurrent?:()=>boolean;
  reconciliation?: {categories:Category[];onRead:(file:File)=>Promise<AlfaReconcileReport>;onApply:(choices:AlfaReconcileChoice[])=>Promise<number>};
}

const DuplicateContents: React.FC<DuplicatesModalProps & ModalVisitPhase> = ({ present,onMotionExit, transactions, onClose, onPrepareDelete, onIgnore, ignoredPairs = [],reconciliation,reconciliationOnly=false,reviewReady=true,isVisitCurrent=()=>true }) => {
  const visitMounted=React.useRef(false),visitPresent=React.useRef(present);
  visitPresent.current=present;
  React.useLayoutEffect(()=>{visitMounted.current=true;return()=>{visitMounted.current=false;};},[]);
  const currentVisit=()=>visitMounted.current&&visitPresent.current&&isVisitCurrent();
  const [reconcileOpen,setReconcileOpen]=useState(reconciliationOnly);
  const [reconcileBusy,setReconcileBusy]=useState(false);
  const [selectedToDelete, setSelectedToDelete] = useState<Set<string>>(new Set());
  const [deleteReview,setDeleteReview]=useState<BulkDeleteReview|null>(null);
  const isConfirmingDelete=Boolean(deleteReview);
  const setIsConfirmingDelete=(value:false)=>setDeleteReview(null);
  const [isIgnoring, setIsIgnoring] = useState(false);
  const ignorePending=React.useRef(false);
  const [locallyIgnoredPairs, setLocallyIgnoredPairs] = useState<Set<string>>(new Set());

  // Find duplicates logic with improved smart matching
  const duplicateGroups = useMemo(() => {
    const groups: { key: string, items: Transaction[] }[] = [];
    if(reconciliationOnly)return groups;
    const processedIds = new Set<string>();

    // Sort by date to compare sequential items
    const sorted = [...transactions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    for (let i = 0; i < sorted.length; i++) {
        const current = sorted[i];
        if (processedIds.has(current.id)) continue;

        const group = [current];
        
        for (let j = i + 1; j < sorted.length; j++) {
            const next = sorted[j];
            if (processedIds.has(next.id)) continue;

            const timeDiff = Math.abs(new Date(current.date).getTime() - new Date(next.date).getTime());
            
            // Allow up to 24 hours difference to catch timezone shifted duplicates
            // but strict check on other fields
            if (timeDiff > 24 * 60 * 60 * 1000) break; 

            if (isPotentialDuplicate(current, next)) {
                const pairKey = [current.id, next.id].sort().join('_');
                if (!ignoredPairs.includes(pairKey) && !locallyIgnoredPairs.has(pairKey)) {
                    group.push(next);
                    processedIds.add(next.id);
                }
            }
        }

        if (group.length > 1) {
            groups.push({ key: current.id, items: group });
            processedIds.add(current.id);
        }
    }
    return groups;
  }, [transactions, ignoredPairs, locallyIgnoredPairs,reconciliationOnly]);

  // Similar payments are review candidates, never pre-approved for deletion.
  React.useEffect(() => {
      if(deletePending.current)return;
      setSelectedToDelete(new Set());
      setIsConfirmingDelete(false);
  }, [duplicateGroups]);

  const toggleSelection = (id: string) => {
      if(deleting||deletePending.current||isIgnoring||ignorePending.current)return;
      setIsConfirmingDelete(false);
      const newSet = new Set(selectedToDelete);
      if (newSet.has(id)) newSet.delete(id);
      else newSet.add(id);
      if(!isDuplicateSelectionSafe(duplicateGroups,newSet)){
          toast.error('В каждой группе должна остаться хотя бы одна операция.');
          return;
      }
      setSelectedToDelete(newSet);
  };

  const [deleting,setDeleting] = useState(false);
  const deletePending=React.useRef(false);
  const pendingGroups=React.useRef<typeof duplicateGroups|null>(null);
  const visibleGroups=deleting&&pendingGroups.current?pendingGroups.current:duplicateGroups;
  React.useEffect(()=>{if(deleteReview&&!deleteReview.isCurrent()){setDeleteReview(null);deletePending.current=false;setDeleting(false);}},[deleteReview,onPrepareDelete]);
  const requestClose=()=>{if(!deleting&&!deletePending.current&&!isIgnoring&&!ignorePending.current&&!reconcileBusy)onClose();};
  const surface=useModalSurface(requestClose,{enabled:present,initialSelector:'[aria-label="Закрыть проверку дублей"]'});
  const closeButtonRef=React.useRef<HTMLButtonElement>(null);
  // Move focus before a conditional action removes its own focused DOM node.
  const focusReviewClose=()=>closeButtonRef.current?.focus({preventScroll:true});
  const cancelDeleteReview=(clear:boolean)=>{
    if(deleting||deletePending.current||isIgnoring||ignorePending.current)return;
    focusReviewClose();if(clear)setSelectedToDelete(new Set());setIsConfirmingDelete(false);
  };
  useBodyScrollLock(present);
  const pose=useSolisModalMotion(present,onMotionExit,surface.ref);
  const handleExecute = async () => {
      if (!reviewReady || !selectedToDelete.size || deleting || deletePending.current || isIgnoring || ignorePending.current) return;
      if(!isDuplicateSelectionSafe(duplicateGroups,selectedToDelete)){
          setIsConfirmingDelete(false);
          toast.error('Список изменился. Проверьте выбор: в каждой группе должна остаться операция.');
          return;
      }
      if(!deleteReview){try{setDeleteReview(onPrepareDelete(Array.from(selectedToDelete),duplicateGroups,[...ignoredPairs,...locallyIgnoredPairs]));}catch(error){toast.error(error instanceof Error?error.message:'Не удалось подготовить удаление.');}return;}
      if(!deleteReview.canCommit)return;
      pendingGroups.current=duplicateGroups;deletePending.current=true;setDeleting(true);
      try {
        const result=await deleteReview.commit();
        if(result==='committed'&&currentVisit()&&deleteReview.isScopeCurrent())onClose();
      } catch (error) {
        if(!currentVisit()||!deleteReview.isScopeCurrent())return;
        console.error('Не удалось удалить предполагаемые дубли', error);
        setSelectedToDelete(new Set());setIsConfirmingDelete(false);
        toast.error(error instanceof Error?error.message:'Не удалось удалить выбранные операции');
      } finally {
        if(currentVisit()&&deleteReview.isScopeCurrent()){pendingGroups.current=null;deletePending.current=false;setDeleting(false);}
      }
  };

  const handleIgnoreGroup = async (groupItems: Transaction[]) => {
      if (!currentVisit() || !reviewReady || !onIgnore || isIgnoring || ignorePending.current || deleteReview || deleting || deletePending.current) return;
      // Create pairs for all items in group to ignore them against each other
      const pairs: string[] = [];
      for (let i = 0; i < groupItems.length; i++) {
          for (let j = i + 1; j < groupItems.length; j++) {
              pairs.push([groupItems[i].id, groupItems[j].id].sort().join('_'));
          }
      }
      ignorePending.current=true;setIsIgnoring(true);
      try {
        await onIgnore(pairs);
        if(!currentVisit())return;
        setLocallyIgnoredPairs(previous => new Set([...previous, ...pairs]));
        toast.success('Эти операции исключены из предложений дублей');
      } catch (error) {
        if(!currentVisit())return;
        console.error('Не удалось сохранить исключения дублей', error);
        toast.error('Не удалось сохранить исключения. Повторите попытку.');
      } finally {
        if(currentVisit()){ignorePending.current=false;setIsIgnoring(false);}
      }
  };

  return createPortal(
    <div data-solis-portal="true" data-solis-overlay-present={present} aria-hidden={!present||undefined} {...(!present?{inert:''}:{})} className={"fixed inset-0 z-[2000] flex items-end md:items-center justify-center p-0 md:p-4"+(!present?" pointer-events-none":"")}>
      <motion.div initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={present?requestClose:undefined} aria-hidden="true" className="absolute inset-0 bg-black/40"/>
      <motion.div {...surface} aria-busy={present?(deleting||isIgnoring||reconcileBusy):undefined} role={present?"dialog":undefined} aria-modal={present?"true":undefined}
        aria-labelledby={present?"duplicate-review-heading":undefined} initial={pose.reduced?false:pose.closedPose} animate={pose.panel} data-solis-modal-surface="duplicates" style={!present?{height:pose.closedHeight}:undefined}
        className="relative bg-[var(--terra-surface)] text-[var(--terra-ink)] w-full max-w-xl md:rounded-[24px] rounded-t-[24px] shadow-2xl overflow-hidden flex flex-col h-[100dvh] md:h-auto max-h-[100dvh] md:max-h-[90dvh] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
      >
        {present&&<><TerraDialogHeader>
          <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 shrink-0 bg-orange-50 dark:bg-orange-900/30 rounded-full text-[var(--terra-offline-text)]">
                  <Copy size={20} />
              </div>
              <div className="min-w-0">
                  <h3 id="duplicate-review-heading" className="text-xl font-bold font-headline text-[var(--terra-ink)]">Проверка возможных дублей</h3>
                  <p className="text-xs font-medium text-[var(--terra-muted)]">
                      {reconciliationOnly?'Сверка с полной банковской выпиской':`Найдено групп: ${visibleGroups.length}`}
                  </p>
              </div>
          </div>
          <TerraCloseButton ref={closeButtonRef} label="Закрыть проверку дублей" disabled={deleting || isIgnoring || reconcileBusy} onClick={requestClose}/>
        </TerraDialogHeader>

        <TerraDialogBody className="space-y-4">
            {reconciliation&&!reconciliationOnly&&<button type="button" disabled={deleting||isIgnoring||reconcileBusy} className="min-h-[44px] w-full rounded-xl border border-[var(--terra-border)] text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" onClick={()=>{if(deleting||deletePending.current||isIgnoring||ignorePending.current||reconcileBusy)return;setSelectedToDelete(new Set());setIsConfirmingDelete(false);setReconcileOpen(v=>!v);}}>{reconcileOpen?'Вернуться к обычной проверке':'Сверка и очистка по банковской выписке'}</button>}
            {reconcileOpen&&reconciliation?<AlfaReconcilePanel {...reconciliation} onBusy={setReconcileBusy}/>:!reviewReady&&!deleting?<p role="status">Дождитесь подтверждения истории операций.</p>:visibleGroups.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-6 text-[var(--terra-muted)]">
                    <CheckCircle2 size={48} className="mb-4 text-green-500 opacity-50" />
                    <p className="font-semibold text-sm">Похожих операций не найдено</p>
                </div>
            ) : (
                visibleGroups.map((group, idx) => (
                    <div key={group.key} className="bg-[var(--terra-surface)] rounded-2xl shadow-sm border border-[var(--terra-border)] overflow-hidden">
                        <div className="bg-[var(--terra-soft)] p-3 sm:p-4 flex flex-wrap justify-between items-center gap-2 border-b border-[var(--terra-border)]">
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-black text-[var(--terra-muted)] uppercase bg-white dark:bg-black/20 px-2 py-1 rounded-lg">Группа {idx + 1}</span>
                                <span className="text-sm font-black text-[var(--terra-ink)]">{group.items[0].amount.toLocaleString('ru-RU')} ₽</span>
                            </div>
                            <button type="button"
                                disabled={!reviewReady || isIgnoring || Boolean(deleteReview) || deleting || !onIgnore}
                                onClick={() => void handleIgnoreGroup(group.items)}
                                className="min-h-[44px] text-xs font-semibold text-[var(--terra-primary-text)] flex items-center gap-1 bg-[var(--terra-primary-soft)] px-3 py-2 rounded-xl disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                            >
                                <ShieldCheck size={12} /> Не дубль
                            </button>
                        </div>
                        
                        <div className="p-2 space-y-2">
                            <p className="px-1 text-xs text-[var(--terra-muted)]">Запись для сравнения выбирается по выписке. Отметьте только подтверждённые лишние операции.</p>
                            {group.items.map(item => {
                                const isSelected = selectedToDelete.has(item.id);
                                return (
                                    <button type="button"
                                        key={item.id}
                                        onClick={() => toggleSelection(item.id)}
                                        aria-pressed={isSelected}
                                        aria-label={`Выбрать для удаления: ${item.note || 'Без описания'}, ${item.amount.toLocaleString('ru-RU')} ₽`}
                                        disabled={deleting || isIgnoring}
                                        className={`relative w-full min-h-[56px] text-left p-3 rounded-xl border-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] transition-colors ${isSelected ? 'border-[var(--terra-danger-text)] bg-[var(--terra-danger-soft)]' : 'border-[var(--terra-border)] bg-[var(--terra-surface)]'}`}
                                    >
                                        <div className="flex justify-between items-start mb-1">
                                            <div className="text-sm font-semibold text-[var(--terra-ink)] break-words pr-2 min-w-0">{item.note || 'Без описания'}</div>
                                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${isSelected ? 'border-[var(--terra-danger-solid)] bg-[var(--terra-danger-solid)] text-[var(--terra-on-danger)]' : 'border-gray-300 dark:border-gray-600'}`}>
                                                {isSelected && <Trash2 size={10} />}
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap gap-2 text-xs text-[var(--terra-muted)] tabular-nums">
                                            <span className={item.date !== group.items[0].date ? 'text-[var(--terra-offline-text)] font-bold' : ''}>
                                                {new Date(item.date).toLocaleTimeString()}
                                            </span>
                                            <span>{new Date(item.date).toLocaleDateString()}</span>
                                        </div>
                                        {item.rawNote && <div className="mt-1 text-xs break-words [overflow-wrap:anywhere] text-[var(--terra-muted)]">{item.rawNote}</div>}
                                        <div className="mt-1 text-[10px] break-words [overflow-wrap:anywhere] text-[var(--terra-muted)]">ID: {item.id}</div>
                                        {item.payee && <div className="mt-1 text-xs break-words text-[var(--terra-muted)]">Получатель: {item.payee}</div>}
                                        {item.category !== group.items[0].category && (
                                            <div className="mt-1 text-[9px] text-[var(--terra-muted)] flex items-center gap-1">
                                                <AlertCircle size={10} /> Категория отличается
                                            </div>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ))
            )}
        </TerraDialogBody>
        
        {!reconcileOpen&&visibleGroups.length > 0 && (
            <TerraDialogFooter layout="stack">
                <p className="text-sm leading-relaxed text-[var(--terra-muted)] mb-3" role="status">
                    {isConfirmingDelete
                      ? `Будут окончательно удалены ${deleteReview?.count} выбранных записей из бюджета. Это действие нельзя отменить.`
                      : 'Это только возможные дубли. Ничего не выбрано заранее. Сверьте ID и описание с выпиской; в каждой группе должна остаться хотя бы одна операция.'}
                </p>
                {selectedToDelete.size > 0 && !isConfirmingDelete && (
                  <button type="button"
                    disabled={deleting || isIgnoring}
                    onClick={()=>cancelDeleteReview(true)}
                    className="mb-2 min-h-[44px] w-full rounded-xl border border-surface-border text-sm font-semibold text-[var(--terra-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    Снять выбор ({selectedToDelete.size})
                  </button>
                )}
                {isConfirmingDelete && (
                  <button type="button" disabled={deleting||isIgnoring} onClick={()=>cancelDeleteReview(false)}
                    className="mb-2 min-h-[44px] w-full rounded-xl border border-stone-300 dark:border-white/20 font-semibold text-sm text-stone-700 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">
                    Отмена удаления
                  </button>
                )}
                {deleteReview&&!deleteReview.canCommit&&<p>В демонстрационном режиме удаление недоступно.</p>}
                {selectedToDelete.size>450&&<p role="alert">Выберите не более 450 операций.</p>}
                <button type="button"
                    onClick={() => void handleExecute()} 
                    disabled={!reviewReady || selectedToDelete.size === 0 || selectedToDelete.size>450 || deleting || isIgnoring || Boolean(deleteReview&&!deleteReview.canCommit)}
                    className="w-full min-h-[48px] py-3 bg-[var(--terra-danger-solid)] hover:bg-[var(--terra-danger-hover)] text-[var(--terra-on-danger)] font-semibold text-sm rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] disabled:opacity-50 flex items-center justify-center gap-2"
                >
                    <Trash2 size={16} />
                    {deleting ? 'Удаление…' : isConfirmingDelete ? `Подтвердить удаление (${deleteReview?.count})` : `Удалить выбранные (${selectedToDelete.size})`}
                </button>
            </TerraDialogFooter>
        )}
      </>}
      </motion.div>
    </div>,
    document.body
  );
};

const DuplicatesModal:React.FC<DuplicatesModalProps>=(props)=><SolisModalVisit>{phase=><DuplicateContents {...props} {...phase}/>}</SolisModalVisit>;
export default DuplicatesModal;
