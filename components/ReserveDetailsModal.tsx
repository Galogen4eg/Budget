import {FUTURE_MANUAL_PAYMENT} from '../utils/manualPaymentPeriod';
import {sameManualReserveSnapshot,type ManualReserveSnapshot} from '../utils/manualReserveMutation';
import {SolisModalVisit,type ModalVisitPhase} from './SolisModalVisit';
import {TerraDialogHeader,TerraDialogBody,TerraDialogFooter} from './TerraDialogParts';
import {TerraCloseButton} from './TerraIconButton';
import { useModalSurface } from '../hooks/useDialogFocus';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {motion} from 'framer-motion';
import {useSolisModalMotion} from '../hooks/useSolisModalMotion';
import useModalBackHandler from '../hooks/useModalBackHandler';
import {useMobileViewport} from '../hooks/useMobileViewport';
import {ICON_ACTION,TOOLBAR_ACTION,TOOLBAR_ACTION_IDLE,TOOLBAR_ACTION_PRIMARY} from './filterUiTokens';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import { 
  X, Lock, ShieldCheck, Receipt, PiggyBank, Box, Coins, 
  Info, Clock, Calendar, Check, ArrowRight, Edit3, CheckCircle2, RotateCcw,
  CreditCard, Home, Link2
} from 'lucide-react';
import { MandatoryExpense } from '../types';
import { reserveSelection } from '../utils/reserveSelection';
import { parseDebtAmount } from '../utils/debtEdit';
import { formatBudgetMoney } from '../utils/budgetFinancialMath';

export interface DetailedMandatoryExpense {
  expense: MandatoryExpense;
  amountNeeded: number;
  requiredAmount?:number;
  scheduleAmountUnknown?:boolean;
  paidAmount?: number;
  isPaid: boolean;
  isManuallyPaid: boolean;
  isOverdue?: boolean;
  amountMismatch?:boolean;
  restrictedLink?:boolean;
  dueDay?:number|null;
  noScheduledPayment?:boolean;
  subtitle?: string;
}

export interface ReserveDetailsModalProps {
  isOpen?: boolean;
  onClose: () => void;
  totalBalance: number;
  reserveRestricted?:boolean;
  reservedAmount: number;
  totalReserved?: number;
  savingsAmount?: number;
  manualReserved?: number;
  manualReservedAmount?: number;
  mandatoryAmount?: number;
  unpaidMandatoryTotal: number;
  mandatoryEstimate?:boolean;
  mandatoryIncomplete?:boolean;
  mandatoryHasKnownPlan?:boolean;
  mandatoryReserveUnreliable?:boolean;
  knownMandatorySubtotal?:number;
  mandatoryReserveEnabled?:boolean;
  availableBalance: number;
  availableBalanceKnown?:boolean;
  availableForSavings?: number;
  dailyBudget?: number;
  daysRemaining?: number;
  savingsRate?: number;
  settings?: any;
  futureExpenses: DetailedMandatoryExpense[];
  manualReserveSnapshot?:ManualReserveSnapshot;
  onUpdateManualSavings?: (amount: number,expected?:ManualReserveSnapshot) => void | Promise<any>;
  onTogglePaid?: (expenseId: string, isPaid: boolean) => Promise<boolean>;
  futureManualBlocked?:boolean;
  onPayExpenses?: (expenseIds: string[]) => Promise<boolean>;
  onEditExpense?: (expense: MandatoryExpense) => void;
  privacyMode?: boolean;
  currency?: string;
  period?:string;
  [key: string]: any;
}

const ReserveDetailsModalContents: React.FC<ReserveDetailsModalProps & ModalVisitPhase> = ({present,onMotionExit,
  isOpen,
  onClose,
  totalBalance,
  reservedAmount,
  savingsAmount = 0,
  manualReserved = 0,
  unpaidMandatoryTotal,mandatoryEstimate=false,mandatoryIncomplete=false,mandatoryHasKnownPlan=true,mandatoryReserveUnreliable=false,knownMandatorySubtotal=0,mandatoryReserveEnabled=true,
  availableBalance,
  availableBalanceKnown=true,reserveRestricted=false,
  savingsRate = 0,
  futureExpenses,
  onUpdateManualSavings,manualReserveSnapshot,
  onTogglePaid,
  onPayExpenses,futureManualBlocked=false,
  onEditExpense,
  privacyMode = false,
  currency = '₽',period
}) => {
  const active=present&&(isOpen??true);
  useBodyScrollLock(active);
  const viewport=useMobileViewport();
  const pending=useRef(false);
  const requestClose=()=>{if(!pending.current)onClose();};
  useModalBackHandler(active,requestClose);
  const surface=useModalSurface(requestClose,{enabled:active,initialSelector:'[aria-label="Закрыть"]'});
  const pose=useSolisModalMotion(active,onMotionExit,surface.ref);

  const currentMonthName = useMemo(() => {
    const raw = new Date().toLocaleString('ru-RU', { month: 'long', year: 'numeric' });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, []);

  const [manualInput, setManualInput] = useState<string>(() => String(manualReserved || 0));
  const [busy,setBusy]=useState(false);
  const [manualBase,setManualBase]=useState({amount:manualReserved,snapshot:manualReserveSnapshot});
  const manualChanged=manualInput!==String(manualBase.amount||0);
  const manualStale=manualChanged&&(!sameManualReserveSnapshot(manualBase.snapshot,manualReserveSnapshot)||manualBase.amount!==manualReserved);
  const ackEcho=useRef<{previous:typeof manualBase;next:number}|null>(null);
  const manualAwaitingEcho=Boolean(ackEcho.current&&manualReserved===ackEcho.current.previous.amount&&sameManualReserveSnapshot(ackEcho.current.previous.snapshot,manualReserveSnapshot));
  const [actionError,setActionError]=useState('');
  const [manualSuccess,setManualSuccess]=useState(false);

  const rawBillsList=futureExpenses;

  // Selected bills for payment
  const [selectedBillIds, setSelectedBillIds] = useState<Set<string>>(() => {
    return new Set((futureManualBlocked?[]:rawBillsList).filter(b => !b.isPaid&&!b.scheduleAmountUnknown&&!b.amountMismatch&&!b.restrictedLink&&!b.noScheduledPayment).map(b => b.expense.id));
  });

  const reloadManual=()=>{
    ackEcho.current=null;setManualBase({amount:manualReserved,snapshot:manualReserveSnapshot});
    setManualInput(String(manualReserved||0));setActionError('');setManualSuccess(false);
  };
  useEffect(()=>{
    // A dirty or pending draft is never replaced by a remote snapshot.
    if(manualChanged||pending.current)return;
    const echo=ackEcho.current;
    if(echo&&manualReserved===echo.previous.amount&&sameManualReserveSnapshot(echo.previous.snapshot,manualReserveSnapshot))return;
    if(echo&&manualReserved!==echo.next)setManualSuccess(false);
    ackEcho.current=null;
    setManualBase({amount:manualReserved,snapshot:manualReserveSnapshot});setManualInput(String(manualReserved||0));
  },[manualReserved,manualReserveSnapshot?.token,manualReserveSnapshot?.scope,manualReserveSnapshot?.expected,manualChanged,busy]);

  async function saveManual(raw:string){
    if(pending.current||!onUpdateManualSavings||manualStale||manualAwaitingEcho)return;
    setActionError('');setManualSuccess(false);
    try{
      const value=parseDebtAmount(raw);
      if(value===manualReserved){setManualInput(String(value));return;}
      pending.current=true;setBusy(true);
      await onUpdateManualSavings(value,manualBase.snapshot);
      ackEcho.current={previous:manualBase,next:value};
      setManualBase({amount:value,snapshot:manualBase.snapshot?{...manualBase.snapshot,expected:value}:undefined});
      setManualInput(String(value));setManualSuccess(true);
    }catch(error){
      setActionError(pending.current?'Не удалось подтвердить сохранение резерва. Проверьте данные и повторите попытку.':error instanceof Error?error.message:'Проверьте сумму.');
      setManualInput(raw);
    }finally{pending.current=false;setBusy(false);}
  }
  const saveManualDraft=()=>{if(manualChanged)void saveManual(manualInput);};

  const handleToggleBill = (id: string) => {
    if(futureManualBlocked)return;
    setSelectedBillIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selection=useMemo(()=>reserveSelection(futureManualBlocked?[]:rawBillsList,selectedBillIds),[rawBillsList,selectedBillIds,futureManualBlocked]);
  const selectedCount=selection.ids.length,selectedTotal=selection.total;
  async function performPayment(action:()=>Promise<boolean>){
    if(pending.current)return;
    pending.current=true;setBusy(true);setActionError('');
    try{
      if(!await action())setActionError('Отметка не изменена. Проверьте данные и повторите попытку.');
    }catch{
      setActionError('Не удалось сохранить отметку. Повторите попытку.');
    }finally{pending.current=false;setBusy(false);}
  }
  const handleCancelExpense=(e:React.MouseEvent,expenseId:string)=>{
    e.stopPropagation();e.preventDefault();
    if(onTogglePaid)void performPayment(()=>onTogglePaid(expenseId,false));
  };
  const handlePay=()=>{
    if(futureManualBlocked||!onPayExpenses||!selection.ids.length)return;
    void performPayment(()=>onPayExpenses(selection.ids));
  };

  const formatMoney = (val: number) => {
    if (privacyMode) return '••••';
    return formatBudgetMoney(val);
  };

  return createPortal(
    <div data-solis-portal="true" data-solis-overlay-present={active} aria-hidden={!active||undefined} {...(!active?{inert:''}:{})} className={'fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4'+(!active?' pointer-events-none':'')} style={viewport.height===null?undefined:{height:viewport.height,bottom:'auto'}}>
      <motion.div aria-hidden="true" className="absolute inset-0 bg-black/40" initial={pose.reduced?false:{opacity:0}} animate={pose.scrim} onClick={active?requestClose:undefined}/>
      <motion.div {...surface} role={active?'dialog':undefined} aria-modal={active?'true':undefined} aria-labelledby={active?'terra-reserve-heading':undefined} data-testid={active?"terra-reserve-dialog":undefined} data-solis-modal-surface="reserve" data-warm-context={active&&!privacyMode?"reserve":"neutral"}
        initial={pose.reduced?false:pose.closedPose} animate={pose.panel} style={pose.closedHeight?{height:pose.closedHeight}:undefined}
        className="relative terra-overview-dialog terra-editor-shell w-full max-w-4xl bg-[var(--terra-surface)] text-[var(--terra-ink)] border border-[var(--terra-border)] sm:rounded-2xl shadow-lg flex flex-col min-h-0 h-full sm:h-auto max-h-full sm:max-h-[90dvh] overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]" onClick={e=>e.stopPropagation()}>
        {active&&<><TerraDialogHeader>
          <h2 id="terra-reserve-heading" className="text-lg font-headline font-semibold min-w-0">Структура резерва</h2>
          <TerraCloseButton label="Закрыть" onClick={requestClose} disabled={busy}/>
        </TerraDialogHeader>
        <TerraDialogBody data-testid="terra-reserve-scroll" className="terra-reserve-content touch-pan-y space-y-3">
          <section aria-label="Состав резерва" className="terra-reserve-composition space-y-3">
            <div className="rounded-xl bg-[var(--terra-primary-soft)] p-3">
              <h3 className="text-sm text-[var(--terra-muted)]">{'Всего в резерве'+(!privacyMode&&!reserveRestricted&&mandatoryIncomplete?' · неполная оценка':'')}</h3>
              <p data-testid="reserve-total" className="text-2xl font-headline font-semibold tabular-nums [overflow-wrap:anywhere]">{reserveRestricted?'Недоступно':mandatoryReserveUnreliable&&!privacyMode?'Не рассчитано':formatMoney(reservedAmount)} {!reserveRestricted&&!privacyMode&&!mandatoryReserveUnreliable&&currency}</p>
              <p className="text-xs text-[var(--terra-muted)]">{privacyMode?'Суммы скрыты.':reserveRestricted?'Связанные обязательства недоступны в личном режиме. Откройте общий бюджет.':mandatoryReserveUnreliable?'Проверьте суммы обязательных платежей; резерв не подтверждён.':availableBalanceKnown?'Исключено из доступных средств при расчёте бюджета.':'Расчёт выбранного периода по текущим настройкам, не текущий остаток.'}</p>
            </div>
            <dl className="terra-reserve-composition-list grid gap-2 border-b border-[var(--terra-border)] pb-3">
              <div className="terra-reserve-composition-row"><dt className="text-sm text-[var(--terra-muted)]">Автокопилка{!privacyMode&&(" · "+savingsRate.toLocaleString("ru-RU")+"%")}<span className="block text-xs">Осталось отложить</span></dt><dd className="text-base font-semibold tabular-nums text-right [overflow-wrap:anywhere]">{formatMoney(savingsAmount)} {!privacyMode&&currency}</dd></div>
              <div className="terra-reserve-composition-row"><dt className="text-sm text-[var(--terra-muted)]">{'Обязательные платежи'+(!privacyMode&&!reserveRestricted&&mandatoryReserveUnreliable&&mandatoryHasKnownPlan?' · из известных':!privacyMode&&!reserveRestricted&&mandatoryIncomplete?' · неполная оценка':!privacyMode&&!reserveRestricted&&mandatoryEstimate?' · оценка':'')}{!mandatoryReserveEnabled&&<span className="block text-xs">Умный резерв отключён</span>}</dt><dd className="text-base font-semibold tabular-nums text-right [overflow-wrap:anywhere]">{reserveRestricted?'Недоступно':!privacyMode&&mandatoryIncomplete&&!mandatoryHasKnownPlan?'Не рассчитано':formatMoney(mandatoryReserveUnreliable?knownMandatorySubtotal:unpaidMandatoryTotal)} {!reserveRestricted&&!privacyMode&&(!mandatoryIncomplete||mandatoryHasKnownPlan)&&currency}</dd></div>
              <div className="min-w-0 border-t border-[var(--terra-border)] pt-2"><dt className="text-sm text-[var(--terra-muted)]">Ручной резерв</dt><dd className="min-w-0">{privacyMode?<span>••••</span>:<div className="flex items-center gap-2 mt-1">
                <input type="text" inputMode="decimal" disabled={busy||manualAwaitingEcho||!onUpdateManualSavings} value={manualInput} onChange={e=>{setManualInput(e.target.value);setManualSuccess(false);}}
                  onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();saveManualDraft();}}} aria-label="Сумма вручную"
                  className="w-full min-w-0 min-h-[44px] bg-[var(--terra-surface)] rounded-lg border border-[var(--terra-control-border)] px-2 text-base tabular-nums focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"/>
                <span className="text-sm text-[var(--terra-muted)]">{currency}</span>
                <button type="button" aria-label="Сохранить ручной резерв" disabled={busy||manualAwaitingEcho||!manualChanged||manualStale||!onUpdateManualSavings} onClick={saveManualDraft}
                  className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' shrink-0'}>Сохранить</button>
              </div>}{!privacyMode&&manualStale&&<p role="alert" className="text-sm text-[var(--terra-offline-text)]">Резерв изменился в другой сессии. Черновик сохранён. <button type="button" disabled={busy} onClick={reloadManual} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>Загрузить сохранённую сумму</button></p>}
                {!privacyMode&&manualSuccess&&!manualChanged&&<p role="status" className="text-xs text-[var(--terra-muted)]">Резерв сохранён.</p>}</dd></div>
              <div className="terra-reserve-composition-row border-t border-[var(--terra-border)] pt-2"><dt className="text-sm text-[var(--terra-muted)]">Свободно после резервов</dt><dd className="text-lg font-semibold tabular-nums text-right text-[var(--terra-primary-text)] [overflow-wrap:anywhere]">{reserveRestricted?'Недоступно':privacyMode?formatMoney(availableBalance):availableBalanceKnown?formatMoney(availableBalance):'Не рассчитано'} {!reserveRestricted&&!privacyMode&&availableBalanceKnown&&currency}</dd></div>
            </dl>
            <button type="button" disabled={busy||manualAwaitingEcho||manualChanged||manualStale||privacyMode||!availableBalanceKnown||!onUpdateManualSavings||availableBalance<=0} onClick={()=>void saveManual(String(Math.round((manualReserved+availableBalance)*100)/100))}
              className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' max-w-full h-auto min-h-[44px] whitespace-normal py-2 text-left'}>Добавить свободную сумму в резерв</button>
            <p className="text-xs text-[var(--terra-muted)]">Свободная сумма — расчётный остаток по текущим данным, не гарантия достаточности средств.</p>
          </section>
          <section aria-label="Обязательные платежи" className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-base font-semibold">Обязательные платежи ({rawBillsList.length})</h3><span className="text-xs text-[var(--terra-muted)]">{period||currentMonthName}</span></div>
            {futureManualBlocked&&rawBillsList.length>0&&<p className="text-xs text-[var(--terra-muted)]">{FUTURE_MANUAL_PAYMENT}</p>}
            <div className="divide-y divide-[var(--terra-border)] border-y border-[var(--terra-border)]">
              {rawBillsList.length===0&&<p className="py-3 text-sm text-[var(--terra-muted)]">Нет обязательных платежей</p>}
              {rawBillsList.map(item=>{
                const isChecked=!futureManualBlocked&&!item.restrictedLink&&!item.scheduleAmountUnknown&&!item.noScheduledPayment&&selectedBillIds.has(item.expense.id),isPaid=!item.restrictedLink&&!item.scheduleAmountUnknown&&item.isPaid;
                const isDebt=item.expense.expenseType==='debt'||Boolean(item.expense.linkedDebtId);
                return <div key={item.expense.id} data-reserve-bill className="terra-reserve-bill grid items-center gap-2 py-2 min-w-0">
                  {item.noScheduledPayment?<span className="w-11 h-11 flex items-center justify-center text-[var(--terra-muted)]">—</span>:isPaid?<span className="w-11 h-11 flex items-center justify-center text-[var(--terra-primary-text)]"><Check size={18} aria-hidden="true"/></span>:
                    <label className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-[var(--terra-soft)]"><input type="checkbox" checked={isChecked} disabled={futureManualBlocked||busy||item.amountMismatch||item.scheduleAmountUnknown||item.restrictedLink} aria-label={`Выбрать платёж: ${item.expense.name}`} onChange={()=>handleToggleBill(item.expense.id)} className="terra-checkbox"/></label>}
                  <div className="min-w-0"><p className="text-sm font-semibold [overflow-wrap:anywhere]">{item.expense.name}</p>
                    <p className="text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">{privacyMode?'Платёж':item.subtitle|| (isDebt?'Кредит / долг':'Бытовой счёт')}</p>
                    <p className={`text-xs ${isPaid?'text-[var(--terra-primary-text)]':item.isOverdue?'text-[var(--terra-danger-text)]':'text-[var(--terra-muted)]'}`}>{privacyMode?'Состояние скрыто':item.restrictedLink?'Связь недоступна':item.noScheduledPayment?'Долг закрыт':item.scheduleAmountUnknown?'Сумма требует проверки':item.amountMismatch?'Требуется сверка суммы':isPaid?(item.isManuallyPaid?'Отмечено вручную':'Оплачено операцией'):item.isOverdue?'Просрочено':item.dueDay===null?'Дата не указана':`До ${item.dueDay??item.expense.day} числа`}</p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-right min-w-0 [overflow-wrap:anywhere]">{!isPaid&&<span className="block text-xs font-normal text-[var(--terra-muted)]">{privacyMode?'Сумма скрыта':item.restrictedLink?'Сумма платежа':item.noScheduledPayment?'Взнос не предусмотрен':item.scheduleAmountUnknown?'Сумма не определена':item.amountMismatch?'Оценка остатка':'К оплате'}</span>}{isPaid&&!privacyMode&&!item.restrictedLink&&!item.noScheduledPayment&&<span className="block text-xs font-normal text-[var(--terra-muted)]">По плану</span>}{privacyMode?'••••':item.noScheduledPayment?'—':(item.scheduleAmountUnknown||item.amountMismatch&&!item.requiredAmount)?'—':formatMoney(item.restrictedLink?item.expense.amount:isPaid?item.requiredAmount??item.expense.amount:item.amountNeeded)} {!item.noScheduledPayment&&!privacyMode&&!item.scheduleAmountUnknown&&(!item.amountMismatch||Boolean(item.requiredAmount))&&currency}{!item.restrictedLink&&!item.noScheduledPayment&&item.amountMismatch&&!privacyMode&&<span className="block text-xs font-normal text-[var(--terra-muted)]">{item.requiredAmount?'Оценка плана: '+formatMoney(item.requiredAmount)+' '+currency:'Сумма не определена'}</span>}{!item.restrictedLink&&!privacyMode&&(item.paidAmount??0)>0&&<span className="block text-xs font-normal text-[var(--terra-muted)]">Операциями: {formatMoney(item.paidAmount!)} {currency}</span>}{!item.restrictedLink&&item.isManuallyPaid&&!item.amountMismatch&&!item.noScheduledPayment&&<span className="block text-xs font-normal text-[var(--terra-muted)]">Ручная отметка, не расход</span>}</span>
                  <div className="terra-reserve-bill-actions flex flex-wrap justify-end gap-1 min-w-0">
                    {onEditExpense&&<button type="button" disabled={busy} onClick={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.focus({preventScroll:true});onEditExpense(item.expense);}}
                      aria-label={`Редактировать обязательный платеж: ${item.expense.name}`} className={ICON_ACTION+' '+TOOLBAR_ACTION_IDLE}><Edit3 size={16}/></button>}
                    {!item.restrictedLink&&item.isManuallyPaid&&(!item.amountMismatch||futureManualBlocked)&&<button type="button" onClick={e=>handleCancelExpense(e,item.expense.id)} disabled={busy||!onTogglePaid}
                      aria-label={`Снять ручную отметку оплаты: ${item.expense.name}`} className={ICON_ACTION+' '+TOOLBAR_ACTION_IDLE}><RotateCcw size={16}/></button>}
                  </div>
                </div>;
              })}
            </div>
          </section>
        </TerraDialogBody>
        <TerraDialogFooter layout="stack">
          {actionError&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{actionError}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 text-xs text-[var(--terra-muted)]">Выбрано: {selectedCount}<p className="text-sm font-semibold text-[var(--terra-ink)] tabular-nums [overflow-wrap:anywhere]">Итого: {formatMoney(selectedTotal)} {!privacyMode&&currency}</p></div>
            <button type="button" onClick={handlePay} disabled={futureManualBlocked||busy||selectedCount===0||!onPayExpenses} aria-busy={busy}
              className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY+' min-h-[44px] h-auto max-w-full whitespace-normal py-2 terra-press'}>{busy?'Сохранение…':'Отметить выбранные как оплаченные'}</button>
          </div>
        </TerraDialogFooter></>}
      </motion.div>
    </div>,document.body
  );
};

export const ReserveDetailsModal:React.FC<ReserveDetailsModalProps> = props=><SolisModalVisit>{phase=><ReserveDetailsModalContents {...props} {...phase}/>}</SolisModalVisit>;
export default ReserveDetailsModal;
