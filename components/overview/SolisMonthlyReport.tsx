import React from 'react';
import {createPortal} from 'react-dom';
import {motion} from 'framer-motion';
import {FileText,X,ChevronRight} from 'lucide-react';
import {useModalSurface} from '../../hooks/useDialogFocus';
import useBodyScrollLock from '../../hooks/useBodyScrollLock';
import useModalBackHandler from '../../hooks/useModalBackHandler';
import {useSolisModalMotion} from '../../hooks/useSolisModalMotion';
import {formatBudgetMoney} from '../../utils/budgetFinancialMath';
import {NoOrphanMoney} from '../NoOrphanMoney';

export type SolisReportItem={id:string;label:string;value:number|null};
export function SolisMonthlyReport({open,period,scope,rows,privacy,note,onClose,onExited,onOpenBudget}:{open:boolean;period:string;scope:string;rows:readonly SolisReportItem[];privacy:boolean;note?:string;onClose:()=>void;onExited:()=>void;onOpenBudget:()=>void}){
 const surface=useModalSurface(onClose,{enabled:open,initialSelector:'[data-solis-report-close]'});
 useBodyScrollLock(open);useModalBackHandler(open,onClose);
 const pose=useSolisModalMotion(open,onExited,surface.ref);
 if(!open&&pose.reduced)return null;
 return createPortal(<div data-solis-portal="true" data-solis-month-report data-present={open?'true':'false'} aria-hidden={!open||undefined} style={!open?{pointerEvents:'none'}:undefined} className="fixed inset-0 z-[2000] flex items-center justify-center p-3 sm:p-4">
  <motion.div aria-hidden="true" className="solis-overlay-scrim absolute inset-0" initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={open?onClose:undefined}/>
  <motion.div {...surface} role={open?'dialog':undefined} aria-modal={open?'true':undefined} aria-label={open?'Месячный финансовый отчёт':undefined} aria-hidden={!open||undefined} initial={pose.reduced?false:pose.closedPose} animate={pose.panel} style={pose.closedHeight?{height:pose.closedHeight}:undefined} className="solis-month-report-panel relative w-full max-w-lg max-h-[88dvh] overflow-y-auto solis-surface">
   {open&&<><header className="solis-report-heading"><span className="solis-report-icon" aria-hidden="true"><FileText size={20}/></span><div><h2>Месячный финансовый отчёт</h2><p>{scope}</p></div><button type="button" className="solis-action-quiet" data-solis-report-close aria-label="Закрыть отчёт" onClick={onClose}><X size={20}/></button></header>
   <dl className="solis-report-values"><div><dt>Период</dt><dd data-testid="solis-report-period">{period}</dd></div>{rows.map(row=><div key={row.id} data-report-row={row.id}><dt>{row.label}</dt><dd data-testid={'solis-report-'+row.id}>{privacy?'•••':row.value===null?'Не рассчитано':<NoOrphanMoney formatted={formatBudgetMoney(row.value)}/>}</dd></div>)}</dl>
   {note&&<p className="solis-report-note">{note}</p>}
   <button type="button" className="solis-action-quiet solis-report-budget" onClick={onOpenBudget}>Открыть бюджет <ChevronRight size={16} aria-hidden="true"/></button></>}
  </motion.div>
 </div>,document.body);
}
