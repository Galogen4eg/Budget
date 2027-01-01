import {paymentCalendarDaysBetween,localPaymentMonth,paymentDueDay} from '../utils/paymentDueCalendar';
import {currentWarmFeedbackScope,triggerWarmFeedback} from '../utils/warmFeedback';
import {TerraDialogHeader, TerraDialogBody, TerraDialogFooter} from './TerraDialogParts';
import {TerraEmptyState} from './TerraEmptyState';
import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from 'react';
import { 
  Plus, X, Bell, Calendar, CreditCard, Clock, Trash2,
  RotateCcw, AlertTriangle, Calculator, Lock, CalendarCheck, ShieldCheck, ChevronLeft, Check, Home, Car, Laptop, ArrowUpDown, Link2,
  CalendarDays, CheckCircle, Pencil
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Debt, AppSettings, Transaction, MandatoryExpense } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { toast } from 'sonner';
import { assertDebtDeletionSafe } from '../utils/familyWorkspace';
import { resolveDebtOwnerForSave } from '../utils/debtOwner';
import { generateUniqueId, updateItem, deleteItem } from '../utils/db';
import { parseDebtAmount, parseDebtAmounts, planDebtExpenseLink, assertDebtLinkHistorySafe, projectDebtHistoryLinks,assertLinkedAmountRepairConfirmed,type MandatoryPaymentSnapshot } from '../utils/debtEdit';
import { planDebtPaymentToggle } from '../utils/debtPaymentToggle';
import { estimateDebtPayoff } from '../utils/debtPayoffEstimate';
import { forecastDebtDates,resolveDebtDueDate } from '../utils/debtForecastDates';
import {privateAmount,privatePercentage} from '../utils/financialPrivacy';
import { SURFACE_CARD, PAGE_HEADING, TOOLBAR_ACTION, TOOLBAR_ACTION_PRIMARY, TOOLBAR_ACTION_IDLE, ICON_ACTION, FIELD_CONTROL } from './filterUiTokens';
import { 
  resolveDebtExpenseLink,hasHiddenLinkedBill,
  computeDebtMonthPaymentStatus,buildDebtMonthlyEvidence,
  getMonthKey 
} from '../utils/debtPaymentSync';
import { formatCurrencyWithKopecks } from '../utils/typography';
import {budgetTransactionDay,parseBudgetTransactionDate,linkedPaymentAmountState,formatBudgetMoney} from '../utils/budgetFinancialMath';

interface Props {
  solisFinance?:boolean;
  debts: Debt[];
  setDebts: React.Dispatch<React.SetStateAction<Debt[]>>;
  settings: AppSettings;
  transactions?: Transaction[];
  onClose?: () => void;
  onPaymentConfirmed?:(paid:boolean)=>void;
}

type CalculationMode = 'manual' | 'auto';
type DebtSortOption = 'date' | 'amount' | 'progress';

interface ExtendedDebt extends Omit<Debt, 'strategy'> {
  strategy?: string; 
}

const DIALOG_TITLE = 'font-headline text-lg font-bold leading-tight [overflow-wrap:anywhere]';
const ACTION_SECONDARY = TOOLBAR_ACTION + ' ' + TOOLBAR_ACTION_IDLE;
const ACTION_PRIMARY = TOOLBAR_ACTION + ' ' + TOOLBAR_ACTION_PRIMARY;
const CLOSE_ACTION = ICON_ACTION + ' text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]';
const DEBT_FIELD = FIELD_CONTROL + ' px-3 text-base tabular-nums';
const DEBT_LABEL = 'text-sm font-semibold text-[var(--terra-ink)]';
const SOFT_PANEL = 'min-w-0 rounded-xl bg-[var(--terra-soft)] p-3';

function DebtDialog({titleId,onDismiss,children,variant='small',alert=false,busy=false,descriptionId}:{
  titleId:string; onDismiss:()=>void; children:React.ReactNode;
  variant?:'small'|'editor'|'history'; alert?:boolean; busy?:boolean; descriptionId?:string;
}){
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    const trigger=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-debt-initial-focus]')?.focus({preventScroll:true});
    return ()=>{
      dialog.close();
      if(trigger?.isConnected)trigger.focus({preventScroll:true});
      else document.querySelector<HTMLElement>('[data-debt-add]')?.focus({preventScroll:true});
    };
  },[]);
  const width=variant==='history'?'max-w-[680px]':variant==='editor'?'max-w-[540px]':'max-w-[420px]';
  return <dialog ref={ref} role={alert?'alertdialog':undefined} aria-labelledby={titleId} aria-describedby={descriptionId}
    aria-busy={busy||undefined}
    onCancel={event=>{event.preventDefault();if(!busy)onDismiss();}}
    className={width+' fixed [inset:50%_auto_auto_50%] !m-0 h-fit -translate-x-1/2 -translate-y-1/2 w-[calc(100%_-_1rem)] max-h-[calc(100dvh_-_1rem)] sm:w-[calc(100%_-_2rem)] sm:max-h-[calc(100dvh_-_2rem)] overflow-hidden rounded-2xl border border-[var(--terra-border)] bg-[var(--terra-surface)] text-[var(--terra-ink)] p-0 shadow-xl backdrop:bg-black/50 [&_[data-terra-dialog-footer]]:pb-[max(0.75rem,env(safe-area-inset-bottom))]'}>
    <div className="flex flex-col max-h-[calc(100dvh_-_1rem_-_2px)] sm:max-h-[calc(100dvh_-_2rem_-_2px)] min-w-0">{children}</div>
  </dialog>;
}

function DebtClose({onClick,disabled,label='Закрыть окно'}:{onClick:()=>void;disabled?:boolean;label?:string}){
  return <button type="button" aria-label={label} onClick={onClick} disabled={disabled} className={CLOSE_ACTION}>
    <X size={20} aria-hidden="true"/>
  </button>;
}

const DebtSnowball: React.FC<Props> = ({ 
  solisFinance=false,debts,
  setDebts, 
  settings, 
  transactions = [], 
  onClose,onPaymentConfirmed
}) => {
  const money=(value:number)=>privateAmount(value,Boolean(settings.privacyMode),formatCurrencyWithKopecks);
  const ratio=(value:number)=>privatePercentage(value,Boolean(settings.privacyMode));
  const [showNotifySettings, setShowNotifySettings] = useState<Debt | null>(null);
  const [showDebtStatsId, setShowDebtStatsId] = useState<string | null>(null);
  const showDebtStats=debts.find(debt=>debt.id===showDebtStatsId);
  const [showEarlyRepaymentCalc, setShowEarlyRepaymentCalc] = useState<boolean>(false);
  const [extraPaymentAmount, setExtraPaymentAmount] = useState<number>(5000);
  const [payoffDebtId,setPayoffDebtId]=useState<string>('');
  const payoffOptions=debts.filter(d=>(d.currentBalance??d.totalAmount)>0&&(d.monthlyPayment??0)>0).sort((a,b)=>(a.currentBalance??a.totalAmount)-(b.currentBalance??b.totalAmount));
  const payoffDebt=payoffOptions.find(d=>d.id===payoffDebtId)||payoffOptions[0];
  const payoff=payoffDebt?estimateDebtPayoff(payoffDebt.currentBalance??payoffDebt.totalAmount,payoffDebt.monthlyPayment??0,extraPaymentAmount):null;
  const [editingDebt, setEditingDebt] = useState<Partial<ExtendedDebt> | null>(null);
  const [debtToDelete, setDebtToDelete] = useState<Debt | null>(null);
  const [mode, setMode] = useState<CalculationMode>('manual');
  const [paymentAction, setPaymentAction] = useState<{id:string; reverse:boolean} | null>(null);
  const [paymentActionBusy,setPaymentActionBusy]=useState(false);
  const [deleteBusy,setDeleteBusy]=useState(false);
  const [paymentActionError,setPaymentActionError]=useState('');
  const [deleteError,setDeleteError]=useState('');
  const [notifyError,setNotifyError]=useState('');
  const openPaymentAction=(id:string,reverse:boolean)=>{setPaymentActionError('');setPaymentAction({id,reverse});};
  const openDebtDelete=(debt:Debt)=>{setDeleteError('');setDebtToDelete(debt);};
  const { familyId, user } = useAuth();
  const { updateSettings, updateMandatoryPaymentBundle, saveDebtEdit, householdPersonal, personalDisplayOnly, members, financialSettings, debts:allDebts, transactions:allTransactions,budgetToday } = useData();
  const debtPaymentContext=useMemo(()=>{const bills=financialSettings.mandatoryExpenses??[];return {bills,debts:allDebts,asOfDay:budgetToday,monthlyEvidence:buildDebtMonthlyEvidence(bills,allDebts,allTransactions,budgetToday.slice(0,7),budgetToday)};},[financialSettings.mandatoryExpenses,allDebts,allTransactions,budgetToday]);
  const fullLink=(debt:Debt)=>resolveDebtExpenseLink(debt,debtPaymentContext.bills,debtPaymentContext.debts);
  const dueForDebt=(debt:Debt)=>resolveDebtDueDate(debt,budgetToday.slice(0,7),personalDisplayOnly&&hasHiddenLinkedBill(debt,debtPaymentContext.bills,settings.mandatoryExpenses??[])?undefined:fullLink(debt).expense?.day);
  const statusForDebt=(debt:Debt,month:Date)=>{
    const link=fullLink(debt),status=computeDebtMonthPaymentStatus(debt,link.expense,allTransactions,financialSettings,month,debtPaymentContext);
    // Shared allocation is authoritative; personal display must not expose
    // hidden related objects or another participant's transaction details.
    if(personalDisplayOnly){
      const visibleIds=new Set(transactions.map(tx=>tx.id));
      const hiddenBill=hasHiddenLinkedBill(debt,financialSettings.mandatoryExpenses??[],settings.mandatoryExpenses??[]);
      return {...status,restrictedLink:false,linkedExpense:hiddenBill?undefined:status.linkedExpense,matchedTransactions:status.matchedTransactions.filter(tx=>visibleIds.has(tx.id)),...(hiddenBill?{evidenceIssue:true,amountMismatch:false,noScheduledPayment:false,expectedAmount:debt.monthlyPayment??0,remainingAmount:0,paidAmount:0,isPaid:false,status:'unpaid' as const,source:'none' as const,matchedTransactions:[],displayStatusText:'Связанный платёж недоступен в личном режиме',restrictedLink:true}:{})};
    }
    return {...status,restrictedLink:false};
  };
  const paymentActionDebt=debts.find(debt=>debt.id===paymentAction?.id);
  const paymentActionLink=paymentActionDebt?fullLink(paymentActionDebt):null;
  const paymentActionStatus=paymentActionDebt?statusForDebt(paymentActionDebt,new Date(budgetToday+'T12:00:00')):null;
  const paymentActionChanged=Boolean(paymentActionDebt&&paymentActionStatus&&(
    paymentActionStatus.isPaid!==paymentAction?.reverse||
    paymentActionStatus.source==='transaction'||paymentActionStatus.paidAmount>0||paymentActionStatus.evidenceIssue||paymentActionLink?.conflict||
    (!paymentAction?.reverse&&(paymentActionStatus.expectedAmount<=0||(paymentActionDebt.currentBalance??paymentActionDebt.totalAmount)<=0))
  ));
  const [sortBy, setSortBy] = useState<DebtSortOption>('date');
  

  // The view can be filtered; write guards and payment bundles cannot.
  const assertOwnLink=(debt:Debt)=>{
    if(!personalDisplayOnly)return;
    const link=resolveDebtExpenseLink(debt,financialSettings.mandatoryExpenses??[],allDebts);
    if(link.conflict||hasHiddenLinkedBill(debt,financialSettings.mandatoryExpenses??[],settings.mandatoryExpenses??[]))throw new Error('Связь платежа недоступна в личном режиме. Проверьте настройки.');
  };
  const savingDebt=useRef(false);
  const pendingDebtPayment=useRef(new Set<string>());
  const [pendingPaymentIds,setPendingPaymentIds]=useState<ReadonlySet<string>>(()=>new Set());
  const newDebtId=useRef<string|null>(null);
  const debtAtEditorOpen=useRef<Debt|null>(null);
  const debtSettingsAtEditorOpen=useRef<MandatoryPaymentSnapshot|null>(null);
  const [confirmAmountRepair,setConfirmAmountRepair]=useState(false);
  const [isSavingDebt,setIsSavingDebt]=useState(false);
  const [debtError,setDebtError]=useState('');
  const [totalDraft,setTotalDraft]=useState<string|null>(null);
  const [monthlyDraft,setMonthlyDraft]=useState<string|null>(null);
  const [paidDraft,setPaidDraft]=useState('0');
  const openDebtEditor=(debt:Partial<ExtendedDebt>)=>{
    setMode(debt.strategy==='auto'?'auto':'manual');
    debtAtEditorOpen.current=debts.find(item=>item.id===debt.id)??null;
    debtSettingsAtEditorOpen.current={mandatoryExpenses:financialSettings.mandatoryExpenses??[],manualPaidExpenses:financialSettings.manualPaidExpenses};
    setConfirmAmountRepair(false);
    setDebtError('');setTotalDraft(null);setMonthlyDraft(null);newDebtId.current=null;
    setPaidDraft(String(Math.max(0,Math.round((debt.totalAmount??0)*100)-Math.round((debt.currentBalance??debt.totalAmount??0)*100))/100));
    setEditingDebt({...debt,linkedExpenseId:debt.linkedExpenseId??(debtAtEditorOpen.current?resolveDebtExpenseLink(debtAtEditorOpen.current,settings.mandatoryExpenses??[],debts).expense?.id:null)??null});
  };
  const restrictedEditorLink=Boolean(personalDisplayOnly&&debtAtEditorOpen.current&&(hasHiddenLinkedBill(debtAtEditorOpen.current,financialSettings.mandatoryExpenses??[],settings.mandatoryExpenses??[])||hasHiddenLinkedBill(debtAtEditorOpen.current,debtSettingsAtEditorOpen.current?.mandatoryExpenses??[],settings.mandatoryExpenses??[])));
  const originalLinkedBill=!restrictedEditorLink&&debtAtEditorOpen.current?resolveDebtExpenseLink(debtAtEditorOpen.current,debtSettingsAtEditorOpen.current?.mandatoryExpenses??[],allDebts).expense:undefined;
  const needsAmountRepair=Boolean(originalLinkedBill&&debtAtEditorOpen.current&&editingDebt?.linkedExpenseId===originalLinkedBill.id&&linkedPaymentAmountState(originalLinkedBill.amount,debtAtEditorOpen.current.monthlyPayment).amountMismatch);
  const changeDebtAmount=(field:'total'|'paid'|'monthly',raw:string)=>{
    if(field==='total')setTotalDraft(raw);else if(field==='paid')setPaidDraft(raw);else setMonthlyDraft(raw);
    setDebtError('');
    try{
      const value=parseDebtAmount(raw);
      if(field==='monthly')setEditingDebt(prev=>({...prev,monthlyPayment:value}));
      else{
        const total=field==='total'?value:parseDebtAmount(totalDraft??String(editingDebt?.totalAmount??0));
        const paid=field==='paid'?value:parseDebtAmount(paidDraft);
        if(paid<=total)setEditingDebt(prev=>({...prev,totalAmount:total,currentBalance:(Math.round(total*100)-Math.round(paid*100))/100}));
      }
    }catch{/* Preserve the draft for correction; submit validates all fields. */}
  };

  // Автоматический пересчет параметров в режиме auto
  useEffect(() => {
    if (mode === 'auto' && editingDebt) {
      calculateAutoParams();
    }
  }, [mode, editingDebt?.totalAmount, editingDebt?.currentBalance, editingDebt?.finalClosingDate]);

  // Расчет безопасного месячного бюджета на основе реальных транзакций
  const safeMonthlyBudget = useMemo(() => {
    if (!transactions || transactions.length < 5) return 0;

    const now = new Date();
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(now.getMonth() - 3);

    const recentTx = transactions.filter(t => new Date(t.date) >= threeMonthsAgo);
    const totalIncome = recentTx.filter(t => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
    const totalExpense = recentTx.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
    
    const months = 3;
    const avgIncome = totalIncome / months;
    const avgExpense = totalExpense / months;
    const mandatoryMonthly = (settings.mandatoryExpenses || []).reduce((acc, e) => acc + e.amount, 0);
    const baseExpense = Math.max(avgExpense, mandatoryMonthly);
    const savingsDeduction = avgIncome * ((settings.savingsRate || 10) / 100);
    const freeCashFlow = avgIncome - baseExpense - savingsDeduction;
    
    return Math.max(0, Math.floor(freeCashFlow * 0.7));
  }, [transactions, settings]);

  const getNextSalaryDate = (fromDate: Date): Date => {
    const salaryDates = settings.salaryDates && settings.salaryDates.length > 0 ? settings.salaryDates : [1, 15];
    const currentDay = fromDate.getDate();
    const sortedSalary = [...salaryDates].sort((a, b) => a - b);
    
    let nextSalaryDay = sortedSalary.find(d => d >= currentDay);
    let payMonth = fromDate.getMonth();
    let payYear = fromDate.getFullYear();

    if (!nextSalaryDay) {
      nextSalaryDay = sortedSalary[0];
      payMonth++;
      if (payMonth > 11) {
        payMonth = 0;
        payYear++;
      }
    }
    return new Date(payYear, payMonth, nextSalaryDay);
  };

  const calculateAutoParams = () => {
    if (!editingDebt?.finalClosingDate || !editingDebt.totalAmount) return;

    const total = Number(editingDebt.totalAmount);
    const paid = (editingDebt.totalAmount || 0) - (editingDebt.currentBalance ?? (editingDebt.totalAmount || 0));
    const balance = total - paid;
    
    const today = new Date();
    const targetDate = new Date(editingDebt.finalClosingDate);
    
    let monthsDiff = (targetDate.getFullYear() - today.getFullYear()) * 12 + (targetDate.getMonth() - today.getMonth());
    if (targetDate.getDate() < today.getDate()) monthsDiff--;
    
    const effectiveMonths = Math.max(1, monthsDiff);
    const suggestedPayment = Math.ceil(balance / effectiveMonths);

    const nextDueDate = getNextSalaryDate(today);
    const formattedDueDate = nextDueDate.toISOString().split('T')[0];

    if (editingDebt.monthlyPayment !== suggestedPayment || editingDebt.dueDate !== formattedDueDate) {
      setEditingDebt(prev => ({
        ...prev,
        monthlyPayment: suggestedPayment,
        dueDate: formattedDueDate,
        strategy: 'auto'
      }));
    }
  };

  const applySafeBudget = () => {
    setMonthlyDraft(null);
    if (!safeMonthlyBudget || !editingDebt?.totalAmount) return;
    
    const total = Number(editingDebt.totalAmount);
    const currentBal = editingDebt.currentBalance ?? total;
    
    const monthsNeeded = Math.ceil(currentBal / safeMonthlyBudget);
    
    const newTargetDate = new Date();
    newTargetDate.setMonth(newTargetDate.getMonth() + monthsNeeded);
    
    setEditingDebt(prev => ({
      ...prev,
      finalClosingDate: newTargetDate.toISOString().split('T')[0],
      monthlyPayment: safeMonthlyBudget
    }));
  };

  const getForecastDates = (debt: Debt, count=6) => {
    const monthly=debt.monthlyPayment||0;
    if(debt.currentBalance===0||!Number.isFinite(monthly)||monthly<=0)return [];
    const now=new Date(budgetToday+'T12:00:00');
    let dueDate=dueForDebt(debt);
    if(!dueDate&&(debt as ExtendedDebt).strategy==='auto'){
      const salary=getNextSalaryDate(now);
      dueDate=getMonthKey(salary)+'-'+String(salary.getDate()).padStart(2,'0');
    }
    const link=fullLink(debt);
    const status=statusForDebt(debt,now);
    return forecastDebtDates(dueDate,now,count,status.restrictedLink?undefined:link.expense?.day??debt.paymentDay).map(row=>({
      ...row,
      amount:monthly,
      isPaid:row.isCurrentMonth&&status.isPaid,
      restrictedLink:status.restrictedLink,amountMismatch:status.amountMismatch,
      canToggle:!link.conflict&&!status.evidenceIssue&&row.isCurrentMonth&&status.source!=='transaction'&&status.paidAmount===0&&!pendingPaymentIds.has(debt.id)&&((debt.currentBalance??debt.totalAmount)>0||status.isPaid)
    }));
  };

  const scheduleData = useMemo(() => {
    if (mode !== 'auto' || !editingDebt?.monthlyPayment || !editingDebt.dueDate || !editingDebt.totalAmount) return [];

    const data = [];
    const total = Number(editingDebt.totalAmount);
    let currentBal = editingDebt.currentBalance ?? total;
    const monthly = Number(editingDebt.monthlyPayment);
    
    data.push({
      month: 'Сейчас',
      balance: currentBal,
      payment: 0
    });

    const simulationDates=forecastDebtDates(editingDebt.dueDate,new Date(budgetToday+'T12:00:00'),60,editingDebt.paymentDay);
    let safety = 0;
    
    while (currentBal > 0 && safety < simulationDates.length) {
      const payment = Math.min(currentBal, monthly);
      currentBal -= payment;
      
      data.push({
        month: simulationDates[safety].date.toLocaleDateString('ru-RU', { month: 'short', year: '2-digit' }),
        balance: Math.max(0, Math.round(currentBal)),
        payment: Math.round(payment)
      });
      
      safety++;
    }
    return data;
  }, [mode, editingDebt?.monthlyPayment, editingDebt?.dueDate, editingDebt?.totalAmount, editingDebt?.currentBalance,editingDebt?.paymentDay,budgetToday]);

  const handleUpdateDebt = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(savingDebt.current||!editingDebt)return;
    if(restrictedEditorLink){setDebtError('Связанный платёж недоступен в личном режиме.');return;}
    setDebtError('');
    const data=new FormData(e.currentTarget);
    const field=(name:string)=>String(data.get(name)??'');
    try{
      const amounts=parseDebtAmounts(field('totalAmount'),field('paidAmount'),field('monthlyPayment'));
      const name=field('title').trim();
      if(!name)throw new Error('Введите название долга.');
      const linkedExpenseId=field('linkedExpenseId')||null;
      if(linkedExpenseId&&allDebts.some(debt=>debt.id!==editingDebt.id&&debt.linkedExpenseId===linkedExpenseId))throw new Error('Платёж уже связан с другим долгом.');
      const owner=members.find(m=>m.userId&&m.userId===user?.uid)?.id;
      const memberId=resolveDebtOwnerForSave(editingDebt,owner,householdPersonal||personalDisplayOnly);
      const creating=!editingDebt.id;
      const id=editingDebt.id||(newDebtId.current??=generateUniqueId());
      const newDebt={
        ...editingDebt,...amounts,id,name,
        ...(memberId?{memberId}:{}),
        dueDate:field('dueDate'),finalClosingDate:field('finalClosingDate'),
        channels:editingDebt.channels||['site'],notifyBefore:editingDebt.notifyBefore??3,
        notifyIfOverdue:editingDebt.notifyIfOverdue??true,color:'#4a7c59',strategy:mode,
        paidThisMonth:editingDebt.paidThisMonth??false,linkedExpenseId
      } as unknown as Debt;
      const expenses=financialSettings.mandatoryExpenses??[];
      if(debtAtEditorOpen.current){assertOwnLink(debtAtEditorOpen.current);if(resolveDebtExpenseLink(debtAtEditorOpen.current,expenses,allDebts).conflict)throw new Error('Связь долга неоднозначна. Проверьте связи.');}
      if(personalDisplayOnly&&linkedExpenseId&&!settings.mandatoryExpenses.some(exp=>exp.id===linkedExpenseId))throw new Error('Платёж недоступен в личном режиме');
      assertDebtLinkHistorySafe(projectDebtHistoryLinks(expenses,debtAtEditorOpen.current),projectDebtHistoryLinks(planDebtExpenseLink(expenses,newDebt),newDebt),financialSettings.manualPaidExpenses,allTransactions);
      assertLinkedAmountRepairConfirmed(expenses,debtAtEditorOpen.current,newDebt,confirmAmountRepair);
      savingDebt.current=true;setIsSavingDebt(true);
      await saveDebtEdit(newDebt,creating,debtAtEditorOpen.current,debtSettingsAtEditorOpen.current??undefined,confirmAmountRepair);
      setEditingDebt(null);
    }catch(error){
      const message=error instanceof Error?error.message:'Не удалось сохранить долг.';
      // Keep errors in the open form; a stale toast can cover the next successful action.
      setDebtError(message);
    }finally{savingDebt.current=false;setIsSavingDebt(false);}
  };

  const togglePaidStatus = async (id: string, expectedPaid:boolean, reportError:(reason:string)=>void) => {
    const feedbackScope=currentWarmFeedbackScope();
    const debt = debts.find(d => d.id === id);
    if (!debt || pendingDebtPayment.current.has(id)) return;
    pendingDebtPayment.current.add(id);
    setPendingPaymentIds(new Set(pendingDebtPayment.current));
    try {
    const currentMonth = new Date();
    assertOwnLink(debt);
    const link=resolveDebtExpenseLink(debt,financialSettings.mandatoryExpenses??[],allDebts);
    if(link.conflict)throw new Error('Связь долга неоднозначна. Проверьте связи.');
    const linkedExpense=link.expense;
    const paymentStatus = computeDebtMonthPaymentStatus(debt, linkedExpense, allTransactions, financialSettings, currentMonth,{bills:financialSettings.mandatoryExpenses??[],debts:allDebts,asOfDay:budgetTransactionDay(new Date().toISOString())!});
    if(paymentStatus.evidenceIssue){reportError('Проверьте назначение или дату операции перед изменением остатка долга.');return;}

    if(paymentStatus.source==='transaction'||paymentStatus.paidAmount>0){reportError('Платёж связан с операциями. Измените запись в бюджете, чтобы не учесть платёж дважды.');return;}
    const isCurrentlyPaid = paymentStatus.isPaid;
    if(isCurrentlyPaid!==expectedPaid){reportError('Статус платежа изменился. Закройте окно и проверьте запись.');return;}
    const monthKey = getMonthKey(currentMonth);
    const {changes:updates,balanceRestored}=planDebtPaymentToggle(debt,isCurrentlyPaid,paymentStatus.expectedAmount,monthKey);

    // Синхронизация статуса с обязательным платежом
    if (linkedExpense) {
      const currentManuals = financialSettings.manualPaidExpenses || {};
      const monthIds = currentManuals[monthKey] || [];
      let newMonthIds: string[];

      if (!isCurrentlyPaid) {
        newMonthIds = Array.from(new Set([...monthIds, linkedExpense.id]));
      } else {
        newMonthIds = monthIds.filter(mid => mid !== linkedExpense.id);
      }

      await updateMandatoryPaymentBundle({mandatoryExpenses:financialSettings.mandatoryExpenses??[],manualPaidExpenses:{[monthKey]:newMonthIds}},[{id,changes:updates,expected:debt}]);
    } else {
      if(!familyId)throw new Error('Семейный аккаунт недоступен');
      await updateMandatoryPaymentBundle({mandatoryExpenses:financialSettings.mandatoryExpenses??[],manualPaidExpenses:{}},[{id,changes:updates,expected:debt}]);
    }
    if(feedbackScope===currentWarmFeedbackScope()){if(onPaymentConfirmed)onPaymentConfirmed(!isCurrentlyPaid);else triggerWarmFeedback(isCurrentlyPaid?'switch':'success');}
    if(isCurrentlyPaid&&!balanceRestored)toast.info('Отметка снята без изменения остатка. При необходимости уточните остаток в редакторе долга.');
    return true;
    }catch(error){reportError(error instanceof Error?error.message:'Не удалось изменить оплату долга.');}
    finally{pendingDebtPayment.current.delete(id);setPendingPaymentIds(new Set(pendingDebtPayment.current));}
  };

  const confirmDeleteDebt = async (id: string) => {
    const debt=debts.find(d=>d.id===id);
    if(!debt)return;
    try{
      assertOwnLink(debt);
      assertDebtDeletionSafe(debt,financialSettings.mandatoryExpenses||[],allTransactions);
      if (familyId) await deleteItem(familyId, 'debts', id);
    }catch(error){setDeleteError(error instanceof Error?error.message:'Не удалось удалить долг');return;}
    setDebts(previous=>previous.filter(d => d.id !== id));
    setDebtToDelete(null);
    if (editingDebt?.id === id) {
      setEditingDebt(null);
    }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Не указана';
    const date=parseBudgetTransactionDate(dateStr);return Number.isFinite(date.getTime())?date.toLocaleDateString('ru-RU'):'Не указана';
  };

  const formatDateLong = (dateStr?: string) => {
    if (!dateStr) return 'Не указана';
    const date=parseBudgetTransactionDate(dateStr);return Number.isFinite(date.getTime())?date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'Не указана';
  };

  const isOverdue = (dateStr?: string, isPaid?: boolean) => {
    if (!dateStr || isPaid) return false;
    const due=budgetTransactionDay(dateStr);
    return Boolean(due&&due<budgetToday);
  };

  const getPaidAmount = (d: { totalAmount: number, currentBalance: number }) => Math.max(0, d.totalAmount - d.currentBalance);

  // Аналитические агрегаты
  const { totalRemaining, totalOriginal, totalPaid, overallProgress, monthlyDebtLoad, nextUpcomingDebt, unpaidDebtsWithDates,unconfirmedSchedules } = useMemo(() => {
    const totalRemaining = debts.reduce((acc, d) => acc + (d.currentBalance ?? d.totalAmount), 0);
    const totalOriginal = debts.reduce((acc, d) => acc + (d.totalAmount || 0), 0);
    const totalPaid = Math.max(0, totalOriginal - totalRemaining);
    const overallProgress = totalOriginal > 0 ? Math.min(100, Math.round((totalPaid / totalOriginal) * 100)) : 0;
    const monthlyDebtLoad = debts.reduce((acc, d) => acc + (d.currentBalance===0?0:d.monthlyPayment || 0), 0);

    const statuses=debts.map(debt=>({debt,status:statusForDebt(debt,new Date(budgetToday+'T12:00:00'))}));
    const unconfirmedSchedules=statuses.filter(({debt,status})=>(debt.currentBalance??debt.totalAmount)>0&&(status.restrictedLink||status.amountMismatch)).length;
    const unpaidDebtsWithDates = statuses
      .filter(({debt:d,status}) => (d.currentBalance??d.totalAmount)>0 && Boolean(dueForDebt(d)) && !status.isPaid&&!status.restrictedLink&&!status.amountMismatch)
      .map(({debt})=>debt)
      .sort((a,b)=>(dueForDebt(a)??'').localeCompare(dueForDebt(b)??''));

    const nextUpcomingDebt = unpaidDebtsWithDates[0];

    return {
      totalRemaining,
      totalOriginal,
      totalPaid,
      overallProgress,
      monthlyDebtLoad,
      nextUpcomingDebt,unpaidDebtsWithDates,unconfirmedSchedules
    };
  }, [debts,settings,transactions,allTransactions,debtPaymentContext,financialSettings,budgetToday,personalDisplayOnly]);

  const daysToNextPayment = useMemo(() => {
    const due=nextUpcomingDebt?dueForDebt(nextUpcomingDebt):undefined;
    return due?paymentCalendarDaysBetween(budgetToday,due):null;
  }, [nextUpcomingDebt,budgetToday,debtPaymentContext,settings.mandatoryExpenses,personalDisplayOnly]);



  // Иконка для каждого типа обязательства
  const getDebtIcon = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.includes('ипотек') || lower.includes('дом') || lower.includes('квартир')) {
      return <Home className="w-5 h-5 text-[#4a7c59] dark:text-emerald-400" />;
    }
    if (lower.includes('авто') || lower.includes('машин')) {
      return <Car className="w-5 h-5 text-[#4a7c59] dark:text-emerald-400" />;
    }
    if (lower.includes('техник') || lower.includes('рассрочк') || lower.includes('телефон')) {
      return <Laptop className="w-5 h-5 text-[#4a7c59] dark:text-emerald-400" />;
    }
    return <CreditCard className="w-5 h-5 text-[#4a7c59] dark:text-emerald-400" />;
  };

  // Display only recorded conditions and payment status.
  const getDebtBadgeText=(debt:Debt,paid:boolean,overdue:boolean)=>{
    if(debt.currentBalance===0)return 'Погашен';
    if(paid)return 'Оплачено';
    if(overdue)return 'Просрочено';
    return debt.dueDate?'Ожидает оплаты':'Дата не указана';
  };

  // Сортировка обязательств
  const sortedDebts = useMemo(() => {
    const list = [...debts];
    if (sortBy === 'date') {
      return list.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
    }
    if (sortBy === 'amount') {
      return list.sort((a, b) => (b.currentBalance ?? b.totalAmount) - (a.currentBalance ?? a.totalAmount));
    }
    if (sortBy === 'progress') {
      return list.sort((a, b) => {
        const progA = a.totalAmount > 0 ? getPaidAmount(a) / a.totalAmount : 0;
        const progB = b.totalAmount > 0 ? getPaidAmount(b) / b.totalAmount : 0;
        return progB - progA;
      });
    }
    return list;
  }, [debts, sortBy]);

  // Расчет месяцев до полного погашения при текущем темпе
  const monthsToDebtFreedom = useMemo(() => {
    if (monthlyDebtLoad <= 0) return 0;
    return Math.ceil(totalRemaining / monthlyDebtLoad);
  }, [totalRemaining, monthlyDebtLoad]);

  const handleOpenAddModal = () => {
    openDebtEditor({ 
      id: undefined, 
      name: '', 
      totalAmount: 0, 
      currentBalance: 0, 
      monthlyPayment: 0, 
      dueDate: '', 
      finalClosingDate: '', 
      channels: ['site'], 
      notifyBefore: 3, 
      notifyIfOverdue: true, 
      strategy: 'manual' 
    });
  };

  return (
    <div data-debt-screen data-warm-debts="true" data-solis-finance-view={solisFinance?"debts":undefined} className="space-y-4 w-full min-w-0 text-[var(--terra-ink)] font-sans pb-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {onClose&&<button type="button" onClick={onClose} aria-label="Все сервисы" title="Все сервисы" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}><ChevronLeft size={18} aria-hidden="true"/><span className="hidden md:inline"><span>Все сервисы</span></span></button>}
          {solisFinance?<div className="min-w-0" data-solis-finance-title="Долги и кредиты"><h1 className={PAGE_HEADING}>Финансовое планирование</h1><p className="solis-ops-muted" data-testid="solis-debts-current-period">Долги и кредиты · Платежи текущего месяца · {new Date().toLocaleString('ru-RU',{month:'long',year:'numeric'})}</p></div>:<h1 className={PAGE_HEADING}>Мои долги</h1>}
        </div>
        <button type="button" onClick={handleOpenAddModal} data-debt-add aria-label="Добавить долг" title="Добавить долг" className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}>
          <Plus size={16} aria-hidden="true"/><span className="hidden min-[360px]:inline">Добавить долг</span>
        </button>
      </header>

      <section aria-label="Сводка по долгам" className={SURFACE_CARD+' space-y-3'}>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 min-w-0">
          <div className="min-w-0">
            <p className="text-sm text-[var(--terra-muted)]">Общий остаток</p>
            <p className="font-headline text-2xl sm:text-3xl font-bold tabular-nums [overflow-wrap:anywhere]">{money(totalRemaining)}</p>
          </div>
          {debts.length>0&&<p className="text-xs text-[var(--terra-muted)]" aria-label="Общий прогресс погашения">Погашено <strong className="text-[var(--terra-primary-text)] tabular-nums">{settings.privacyMode?'•••':overallProgress+'%'}</strong></p>}
        </div>
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 border-t border-[var(--terra-border)] pt-3">
          <div className="min-w-0">
            <p className={'text-xs '+(daysToNextPayment!==null&&daysToNextPayment<0?'text-[var(--terra-danger-text)]':'text-[var(--terra-muted)]')}>{daysToNextPayment!==null&&daysToNextPayment<0?'Просроченный платёж':'Следующий платёж'}</p>
            <p className="text-base font-semibold tabular-nums [overflow-wrap:anywhere]">{nextUpcomingDebt?money(nextUpcomingDebt.monthlyPayment||0):'—'}</p>
            <p className="text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">
              {nextUpcomingDebt?nextUpcomingDebt.name+' · '+formatDate(dueForDebt(nextUpcomingDebt)):unconfirmedSchedules?'Нет подтверждённых ближайших взносов':'Нет неоплаченных платежей с датой'}
            </p>
            {daysToNextPayment!==null&&daysToNextPayment>=0&&
              <p className="text-xs text-[var(--terra-primary-text)]">{daysToNextPayment===0?'Сегодня':`Через ${daysToNextPayment} ${new Intl.PluralRules('ru').select(daysToNextPayment)==='one'?'день':new Intl.PluralRules('ru').select(daysToNextPayment)==='few'?'дня':'дней'}`}</p>}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-[var(--terra-muted)]">Взносы по действующим записям</p>
            <p className="text-base font-semibold tabular-nums [overflow-wrap:anywhere]">{money(monthlyDebtLoad)}</p>
            {debts.some(debt=>debt.currentBalance===0&&(debt.monthlyPayment??0)>0)&&<p className="text-xs text-[var(--terra-muted)]">Без взносов закрытых долгов</p>}
            {debts.length>0&&<p className="text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">Выплачено {money(totalPaid)} из {money(totalOriginal)}</p>}
          </div>
        </div>
      </section>

      <section aria-label="Список кредитных обязательств" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-lg font-semibold">Обязательства <span className="text-sm tabular-nums text-[var(--terra-muted)]">{debts.length}</span></h2>
          {debts.length>1&&<button type="button"
            onClick={() => setSortBy(sortBy === 'date' ? 'amount' : sortBy === 'amount' ? 'progress' : 'date')}
            className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE} title="Переключить сортировку">
            <ArrowUpDown size={16} aria-hidden="true"/>
            {sortBy==='date'?'По дате':sortBy==='amount'?'По сумме':'По прогрессу'}
          </button>}
        </div>

        {debts.length===0?(
          <TerraEmptyState className={SURFACE_CARD} message="Нет долгов" detail="Добавьте кредит или рассрочку, чтобы отслеживать остаток и платежи."/>
        ):(
          <>
            <div className="terra-debt-grid grid items-start gap-3">
              {[...sortedDebts.filter(debt=>debt.currentBalance!==0),...sortedDebts.filter(debt=>debt.currentBalance===0)].map((debt) => {
                const link=fullLink(debt);
                const linkedExpense=personalDisplayOnly&&!settings.mandatoryExpenses?.some(bill=>bill.id===link.expense?.id)?undefined:link.expense;
                const paymentStatus = statusForDebt(debt,new Date(budgetToday+'T12:00:00'));
                const isPaidThisMonth = paymentStatus.isPaid;
                const completed=debt.currentBalance===0;
                const overdue = !paymentStatus.restrictedLink&&!paymentStatus.amountMismatch&&!completed&&isOverdue(dueForDebt(debt), isPaidThisMonth);
                const paymentPending=pendingPaymentIds.has(debt.id);
                const paymentLocked=link.conflict||paymentStatus.evidenceIssue||paymentStatus.source==='transaction'||paymentStatus.paidAmount>0||(completed&&!isPaidThisMonth)||(!isPaidThisMonth&&paymentStatus.expectedAmount<=0);
                const paidAmt = getPaidAmount(debt);
                const progress = debt.totalAmount > 0 ? Math.min(100, Math.round((paidAmt / debt.totalAmount) * 100)) : 0;
                const extendedDebt = debt as unknown as ExtendedDebt; 

                return (
                  <article key={debt.id} data-solis-debt={solisFinance?debt.id:undefined} className={SURFACE_CARD+' min-w-0 flex flex-col gap-3'}>
                    <header className="flex items-start gap-2 min-w-0">
                      <div aria-hidden="true" className="w-9 h-9 rounded-xl bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)] flex items-center justify-center shrink-0">
                        {getDebtIcon(debt.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-semibold leading-tight [overflow-wrap:anywhere]">{debt.name}</h2>
                        <p className="text-xs text-[var(--terra-muted)] mt-1 [overflow-wrap:anywhere]">
                          {completed?'Долг закрыт':paymentStatus.restrictedLink?'Связь недоступна':dueForDebt(debt)?'Платёж до '+formatDateLong(dueForDebt(debt)):'Дата платежа не указана'}
                          {!completed&&debt.finalClosingDate&&<span className="block">План закрытия: {formatDate(debt.finalClosingDate)}</span>}
                        </p>
                      </div>
                    </header>

                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                      <div className="min-w-0">
                        <dt className="text-xs text-[var(--terra-muted)]">Остаток</dt>
                        <dd className="text-base font-bold tabular-nums [overflow-wrap:anywhere]">{money(debt.currentBalance??debt.totalAmount)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs text-[var(--terra-muted)]">{completed?'Прежний взнос':'Взнос в месяц'}</dt>
                        <dd className="text-base font-semibold tabular-nums [overflow-wrap:anywhere]">{money(debt.monthlyPayment||0)}</dd>
                      </div>
                    </dl>

                    {!completed&&<div className={'flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs [overflow-wrap:anywhere] '+(overdue?'text-[var(--terra-danger-text)]':isPaidThisMonth?'text-[var(--terra-primary-text)]':'text-[var(--terra-muted)]')}>
                      <span className="min-w-0">
                        {overdue&&<span className="font-semibold">Просрочено · </span>}
                        {paymentStatus.restrictedLink?'Связанный платёж недоступен в личном режиме':paymentStatus.amountMismatch?'Суммы платежа и взноса не совпадают. Согласуйте их в редакторе долга.':settings.privacyMode?(paymentStatus.isPaid?'Оплачено':paymentStatus.status==='partially_paid'?'Частичная оплата':'Ожидает оплаты'):paymentStatus.displayStatusText}
                      </span>
                      {isPaidThisMonth&&paymentStatus.paidAmount>0&&<span className="font-semibold tabular-nums">{money(paymentStatus.paidAmount)}</span>}
                    </div>}

                    {completed&&!paymentStatus.restrictedLink&&paymentStatus.paidAmount>0&&<p className="text-xs text-[var(--terra-muted)]">{settings.privacyMode?'В периоде есть подтверждённая операция':`Подтверждено операциями в месяце: ${money(paymentStatus.paidAmount)}`}</p>}
                    {linkedExpense&&<p className="flex items-start gap-1.5 text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">
                      <Link2 size={14} aria-hidden="true" className="shrink-0"/>
                      <span>Обязательный платёж: «{linkedExpense.name}»{!completed&&<> ({paymentDueDay(budgetToday.slice(0,7),linkedExpense.day)===null?'дата не указана':'до '+paymentDueDay(budgetToday.slice(0,7),linkedExpense.day)+'-го'})</>}</span>
                    </p>}

                    <div className="space-y-1">
                      <div className="flex flex-wrap justify-between items-baseline gap-x-2 text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">
                        <span>Выплачено {money(paidAmt)} из {money(debt.totalAmount)}</span>
                        <span className="font-semibold">{settings.privacyMode?'•••':progress+'%'}</span>
                      </div>
                      {(!solisFinance||!settings.privacyMode)&&<div className="h-1.5 rounded-full bg-[var(--terra-soft)] overflow-hidden" aria-hidden="true">
                        <div className="h-full rounded-full bg-[var(--terra-primary-solid)] terra-progress motion-reduce:transition-none"
                          data-solis-finance-progress={solisFinance?"true":undefined} style={{width:`${ratio(progress)}%`,transition:settings.privacyMode?'none':undefined}}/>
                      </div>}
                    </div>

                    <div className="flex flex-wrap justify-end gap-1 border-t border-[var(--terra-border)] pt-1">
                      {!completed&&<button type="button" onClick={()=>{setNotifyError('');setShowNotifySettings(debt);}} aria-label="Напоминания" title="Напоминания"
                        className={ICON_ACTION+' text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]'}><Bell size={16} aria-hidden="true"/></button>}
                      <button type="button" onClick={()=>setShowDebtStatsId(debt.id)} aria-label="История" title="История и график платежей"
                        className={ICON_ACTION+' text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]'}><CalendarDays size={16} aria-hidden="true"/></button>
                      <button type="button" onClick={()=>openDebtDelete(debt)} aria-label="Удалить карточку" title="Удалить"
                        className={ICON_ACTION+' text-[var(--terra-muted)] hover:text-[var(--terra-danger-text)] hover:bg-[var(--terra-danger-soft)]'}><Trash2 size={16} aria-hidden="true"/></button>
                    </div>

                    <footer className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 pt-1">
                      <button 
                        type="button"
                        onClick={() => openPaymentAction(debt.id,isPaidThisMonth)}
                        aria-label={isPaidThisMonth ? 'Отменить платёж' : 'Внести платёж'}
                        disabled={paymentPending||paymentLocked}
                        aria-busy={paymentPending}
                        className={`${TOOLBAR_ACTION} terra-press w-full min-w-0 h-auto min-h-[44px] py-2 whitespace-normal ${
                          isPaidThisMonth ? TOOLBAR_ACTION_IDLE : TOOLBAR_ACTION_PRIMARY
                        }`}
                      >
                        {paymentPending?'Сохранение…':paymentLocked?(paymentStatus.restrictedLink?'Связь недоступна':paymentStatus.amountMismatch?'Согласуйте сумму':link.conflict||paymentStatus.evidenceIssue?'Проверьте связь':paymentStatus.paidAmount>0?'Связано с операцией':completed?'Погашен':'Укажите взнос'):isPaidThisMonth ? (
                          <>
                            <RotateCcw className="w-4 h-4" />
                            <span className="text-sm leading-tight">Снять отметку</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4 stroke-[2.6]" />
                            <span className="text-sm leading-tight">Внести платёж</span>
                          </>
                        )}
                      </button>

                      <button 
                        type="button"
                        onClick={() => openDebtEditor(extendedDebt)}
                        aria-label="Редактировать параметры долга"
                        className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' terra-press w-full min-w-0 h-auto min-h-[44px] py-2 whitespace-normal'}
                      >
                        <Pencil className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 stroke-[2.2]" />
                        <span className="text-sm leading-tight">Изменить</span>
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>

          </>
        )}
      </section>

      <section className={SURFACE_CARD+' space-y-3'} aria-label="Ближайшие платежи">
        <h2 className="text-base font-semibold">Ближайшие платежи</h2>
        {unconfirmedSchedules>0&&<p className="text-xs text-[var(--terra-muted)]">Часть взносов требует сверки или недоступна. Они не включены в этот список.</p>}
        {unpaidDebtsWithDates.length===0?<p className="text-sm text-[var(--terra-muted)]">{unconfirmedSchedules?'Нет подтверждённых ближайших взносов.':'Нет неоплаченных платежей с указанной датой.'}</p>:
          <div className="divide-y divide-[var(--terra-border)]">{unpaidDebtsWithDates.map(d=><div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div className="min-w-0 flex-1"><div className="font-semibold text-sm [overflow-wrap:anywhere]">{d.name}</div>
            <div className="text-xs text-[var(--terra-muted)]">{formatDate(dueForDebt(d))}</div></div>
            <span className="font-semibold tabular-nums text-sm [overflow-wrap:anywhere]">{money(d.monthlyPayment||0)}</span>
          </div>)}</div>}
      </section>
      <section aria-label="Досрочное погашение" className={SURFACE_CARD+' grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] items-center gap-3'}>
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Досрочное погашение</h2>
          <p className="text-sm text-[var(--terra-muted)] mt-1">Оценка срока по остатку и ежемесячному взносу без новых процентов и комиссий.</p>
        </div>
        <button type="button" onClick={()=>setShowEarlyRepaymentCalc(true)} disabled={!payoffOptions.length} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE+' w-full md:w-auto h-auto min-h-[44px] whitespace-normal py-2'}>Калькулятор досрочного погашения</button>
      </section>

      {/* 10. Модальное окно редактирования / создания долга (Terra) */}
      {editingDebt && (
        <DebtDialog titleId="debt-editor-title" variant="editor" busy={isSavingDebt} onDismiss={()=>setEditingDebt(null)}>
            <TerraDialogHeader>
              <div className="min-w-0">
                <h2 id="debt-editor-title" className={DIALOG_TITLE} tabIndex={-1} data-debt-initial-focus>
                  {editingDebt.id ? 'Редактировать долг' : 'Новый долг'}
                </h2>
                {editingDebt.id&&<p className="text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">{debtAtEditorOpen.current?.name}</p>}
              </div>
              <div className="flex items-center gap-2">
                {editingDebt.id && (
                  <button 
                    type="button" 
                    onClick={() => {
                      const debt = debts.find(d => d.id === editingDebt.id);
                      if (debt) openDebtDelete(debt);
                    }}
                    disabled={isSavingDebt||restrictedEditorLink} title="Удалить этот долг"
                    aria-label="Удалить запись" 
                    className={ICON_ACTION+' text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40'}
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
                <DebtClose onClick={()=>setEditingDebt(null)} disabled={isSavingDebt}/>
              </div>
            </TerraDialogHeader>
            <TerraDialogBody className="space-y-4">
              {restrictedEditorLink&&<p role="alert" className="text-sm text-[var(--terra-offline-text)]">Связанный платёж недоступен в личном режиме. Для изменения откройте общий бюджет.</p>}

              <div role="group" aria-label="Расчёт взноса" className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--terra-soft)] p-1">
                <button type="button" disabled={isSavingDebt} aria-pressed={mode==='manual'} onClick={()=>setMode('manual')}
                  className={TOOLBAR_ACTION+' min-w-0 px-2 '+(mode==='manual'?'bg-[var(--terra-surface)] text-[var(--terra-primary-text)] shadow-sm':'text-[var(--terra-muted)]')}>Вручную</button>
                <button type="button" disabled={isSavingDebt} aria-pressed={mode==='auto'} onClick={()=>{setMonthlyDraft(null);setMode('auto');}}
                  className={TOOLBAR_ACTION+' min-w-0 px-2 '+(mode==='auto'?'bg-[var(--terra-surface)] text-[var(--terra-primary-text)] shadow-sm':'text-[var(--terra-muted)]')}>Авторасчёт</button>
              </div>
              <form id="debt-editor-form" onSubmit={handleUpdateDebt} aria-busy={isSavingDebt}>
                <fieldset disabled={isSavingDebt||restrictedEditorLink} className="grid gap-3 min-w-0">
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor="debt-name" className={DEBT_LABEL}>Название</label>
                <input
                  id="debt-name" name="title"
                  defaultValue={editingDebt.name}
                  placeholder="Ипотека, Кредитная карта, Автокредит..."
                  required
                  className={DEBT_FIELD}
                />
              </div>

              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor="debt-close-date" className={DEBT_LABEL}>Дата закрытия</label>
                <div className="min-w-0 flex items-center">
                  <input
                    id="debt-close-date" name="finalClosingDate" aria-describedby="debt-close-date-help"
                    type="date"
                    value={editingDebt.finalClosingDate || ''}
                    onChange={(e) => setEditingDebt(prev => ({ ...prev, finalClosingDate: e.target.value }))}
                    required
                    className={DEBT_FIELD}
                  />
                </div>
                <p id="debt-close-date-help" className="text-xs text-[var(--terra-muted)]">
                  {mode === 'auto' ? 'Взнос рассчитается по этой дате.' : 'Когда вы планируете полностью погасить долг.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="debt-totalAmount" className={DEBT_LABEL}>
                    Общая сумма
                  </label>
                  <input
                    id="debt-totalAmount" name="totalAmount"
                    type="text" inputMode="decimal"
                    value={totalDraft??String(editingDebt.totalAmount??0)}
                    onChange={e=>changeDebtAmount('total',e.target.value)}
                    placeholder="0.00"
                    required
                    className={DEBT_FIELD}
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="debt-paidAmount" className={DEBT_LABEL}>
                    Выплачено
                  </label>
                  <input
                    id="debt-paidAmount" name="paidAmount"
                    type="text" inputMode="decimal"
                    value={paidDraft} onChange={e=>changeDebtAmount('paid',e.target.value)}
                    placeholder="0.00"
                    required
                    className={DEBT_FIELD}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="debt-monthlyPayment" className={DEBT_LABEL}>
                    <span>Месячный взнос</span>
                    {mode === 'auto' && <Lock className="w-3 h-3 text-[#4a7c59] dark:text-emerald-400" />}
                  </label>
                  <input
                    id="debt-monthlyPayment" name="monthlyPayment"
                    type="text" inputMode="decimal"
                    value={mode==='auto'?String(editingDebt.monthlyPayment??0):monthlyDraft??String(editingDebt.monthlyPayment??0)}
                    onChange={e=>changeDebtAmount('monthly',e.target.value)}
                    placeholder="0.00"
                    readOnly={mode === 'auto'}
                    required
                    className={DEBT_FIELD+(mode==='auto'?' bg-[var(--terra-primary-soft)]':'')}
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="debt-dueDate" className={DEBT_LABEL}>
                    <span>Дата взноса</span>
                    {mode === 'auto' && <Lock className="w-3 h-3 text-[#4a7c59] dark:text-emerald-400" />}
                  </label>
                  <input
                    id="debt-dueDate" name="dueDate"
                    type="date"
                    value={editingDebt.dueDate || ''}
                    onChange={(e) => setEditingDebt(prev => ({ ...prev, dueDate: e.target.value }))}
                    readOnly={mode === 'auto'}
                    required
                    className={DEBT_FIELD+(mode==='auto'?' bg-[var(--terra-primary-soft)]':'')}
                  />
                </div>
              </div>

              {mode === 'auto' && safeMonthlyBudget > 0 && (
                <div className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                  (editingDebt.monthlyPayment || 0) > safeMonthlyBudget
                    ? 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/30'
                    : 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/30'
                }`}>
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider mb-0.5">
                      {(editingDebt.monthlyPayment || 0) > safeMonthlyBudget ? (
                        <span className="text-amber-700 dark:text-amber-400 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Перегрузка бюджета
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Комфортный платеж
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-stone-600 dark:text-stone-300 font-medium">
                      Безопасный лимит: <b>{money(safeMonthlyBudget)}</b>
                    </div>
                  </div>

                  {(editingDebt.monthlyPayment || 0) > safeMonthlyBudget && (
                    <button
                      type="button"
                      onClick={applySafeBudget}
                      className={ACTION_SECONDARY}
                    >
                      Подобрать срок
                    </button>
                  )}
                </div>
              )}

              {!settings.privacyMode && mode === 'auto' && scheduleData.length > 0 && (
                <div className="bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] rounded-2xl p-4 border border-stone-200 dark:border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CalendarCheck className="w-4 h-4 text-[#4a7c59] dark:text-emerald-400" />
                      <h4 className="text-[11px] font-bold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                        График погашения
                      </h4>
                    </div>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-white/10 text-[#4a7c59] dark:text-emerald-400">
                      {scheduleData.length - 1} мес.
                    </span>
                  </div>

                  <div className="h-28 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={scheduleData}>
                        <defs>
                          <linearGradient id="colorTerraBal" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#4a7c59" stopOpacity={0.4}/>
                            <stop offset="95%" stopColor="#4a7c59" stopOpacity={0.02}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" opacity={0.4} />
                        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#9CA3AF' }} />
                        <YAxis hide />
                        <Tooltip
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                          formatter={(value: number) => [`${value.toLocaleString('ru-RU')} ₽`, 'Остаток']}
                        />
                        <Area type="monotone" dataKey="balance" stroke="#4a7c59" strokeWidth={2} fill="url(#colorTerraBal)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Связка с обязательным платежом */}
              <div className={SOFT_PANEL+' grid gap-2'}>
                <label className={DEBT_LABEL+' flex items-center gap-1.5'} htmlFor="linkedExpenseId">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Связанный обязательный платёж</span>
                </label>
                <select
                  id="linkedExpenseId"
                  name="linkedExpenseId"
                  value={editingDebt.linkedExpenseId || ''}
                  onChange={(e) => {
                    const selectedExpId = e.target.value;
                    const foundExp = (settings.mandatoryExpenses || []).find(exp => exp.id === selectedExpId);
                    if(foundExp&&!editingDebt.monthlyPayment)setMonthlyDraft(null);
                    setEditingDebt(prev => ({
                      ...prev,
                      linkedExpenseId: selectedExpId || null,
                      ...(foundExp && (!prev?.monthlyPayment || prev.monthlyPayment === 0) ? { monthlyPayment: foundExp.amount } : {})
                    }));
                  }}
                  className={DEBT_FIELD}
                >
                  <option value="">Без привязки</option>
                  {(settings.mandatoryExpenses || []).map(exp => (
                    <option key={exp.id} value={exp.id} disabled={Boolean(exp.linkedDebtId&&exp.linkedDebtId!==editingDebt.id)}>
                      {exp.name} ({money(exp.amount)}, день {exp.day}-й)
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[var(--terra-muted)]">
                  Месячный взнос сохраняется одновременно в долге и связанном платеже; история операций и отметок не изменяется.
                </p>
                {!restrictedEditorLink&&needsAmountRepair&&<div className="grid gap-2 text-sm text-[var(--terra-ink)]"><p>Суммы не совпадают: платёж {settings.privacyMode?'•••':formatBudgetMoney(originalLinkedBill!.amount)} ₽, взнос {settings.privacyMode?'•••':formatBudgetMoney(debtAtEditorOpen.current?.monthlyPayment??0)} ₽.</p><label className="flex items-start gap-2"><input type="checkbox" checked={confirmAmountRepair} onChange={e=>setConfirmAmountRepair(e.target.checked)}/>Согласовать сумму платежа с указанным месячным взносом</label></div>}
              </div>

              {debtError&&<p role="alert" className="rounded-xl p-3 text-sm bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)]">{debtError}</p>}
                </fieldset>
              </form>
            </TerraDialogBody>
            <TerraDialogFooter>
              <button type="button" onClick={()=>setEditingDebt(null)} disabled={isSavingDebt} className={ACTION_SECONDARY+' flex-1'}>Отмена</button>
              <button type="submit" form="debt-editor-form" disabled={isSavingDebt||restrictedEditorLink} className={ACTION_PRIMARY+' flex-1'}>
                {isSavingDebt?'Сохранение…':'Сохранить'}
              </button>
            </TerraDialogFooter>
        </DebtDialog>
      )}

      {debtToDelete && (
        <DebtDialog titleId="debt-delete-title" descriptionId="debt-delete-note" alert busy={deleteBusy} onDismiss={()=>setDebtToDelete(null)}>
          <TerraDialogHeader>
            <h2 id="debt-delete-title" className={DIALOG_TITLE}>Удалить долг?</h2>
          </TerraDialogHeader>
          <TerraDialogBody className="space-y-2">
            <p className="text-base font-semibold [overflow-wrap:anywhere]">{debtToDelete.name}</p>
            <p id="debt-delete-note" className="text-sm text-[var(--terra-muted)]">Запись исчезнет из раздела «Долги». Если с ней связаны платежи или операции, сначала проверьте их.</p>
            {deleteError&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{deleteError}</p>}
          </TerraDialogBody>
          <TerraDialogFooter>
            <button type="button" data-debt-initial-focus disabled={deleteBusy} onClick={()=>setDebtToDelete(null)} className={ACTION_SECONDARY+' flex-1'}>Отмена</button>
            <button type="button" disabled={deleteBusy} className={TOOLBAR_ACTION+' flex-1 bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)] hover:underline'}
              onClick={async()=>{setDeleteBusy(true);try{await confirmDeleteDebt(debtToDelete.id);}finally{setDeleteBusy(false);}}}>
              {deleteBusy?'Удаление…':'Удалить'}
            </button>
          </TerraDialogFooter>
        </DebtDialog>
      )}

      {/* 11. Модальное окно детального графика и календаря платежей (Terra Desktop & Mobile) */}
      {showDebtStats && (() => {
        const total = Number(showDebtStats.totalAmount) || ((showDebtStats.currentBalance ?? 0) + (getPaidAmount(showDebtStats) || 0)) || 1;
        const currentBal = showDebtStats.currentBalance ?? total;
        const paid = Math.max(0, total - currentBal);
        const progressPercent = total > 0 ? Math.min(100, Math.round((paid / total) * 1000) / 10) : 0;
        const remainingMonths = (showDebtStats.monthlyPayment && showDebtStats.monthlyPayment > 0) 
          ? Math.ceil(currentBal / showDebtStats.monthlyPayment) 
          : 0;
        const targetClosingDateFormatted = showDebtStats.finalClosingDate 
          ? formatDate(showDebtStats.finalClosingDate) 
          : (remainingMonths > 0 ? formatDate(new Date(new Date().setMonth(new Date().getMonth() + remainingMonths)).toISOString()) : 'Не указана');

        const forecastList = getForecastDates(showDebtStats, 6);

        return (
          <DebtDialog titleId="debt-schedule-title" variant="history" onDismiss={()=>setShowDebtStatsId(null)}>
            <TerraDialogHeader>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--terra-muted)]">История и график</p>
                <h2 id="debt-schedule-title" className={DIALOG_TITLE} tabIndex={-1} data-debt-initial-focus>{showDebtStats.name}</h2>
              </div>
              <DebtClose onClick={()=>setShowDebtStatsId(null)}/>
            </TerraDialogHeader>
            <TerraDialogBody className="space-y-4">
              <div className={SOFT_PANEL+' space-y-3'}>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 text-sm [overflow-wrap:anywhere]">
                  <div><dt className="text-xs text-[var(--terra-muted)]">Остаток</dt><dd className="text-lg font-bold tabular-nums">{money(currentBal)}</dd></div>
                  <div><dt className="text-xs text-[var(--terra-muted)]">Выплачено</dt><dd className="text-lg font-semibold tabular-nums">{money(paid)}</dd></div>
                  <div><dt className="text-xs text-[var(--terra-muted)]">Взнос в месяц</dt><dd className="font-semibold tabular-nums">{money(showDebtStats.monthlyPayment||0)}</dd></div>
                </dl>
                <div className="flex items-center gap-2 text-xs text-[var(--terra-muted)]">
                  <div className="h-1.5 grow rounded-full bg-[var(--terra-border)] overflow-hidden" aria-hidden="true">
                    <div className="h-full bg-[var(--terra-primary-solid)]" style={{width:ratio(progressPercent)+'%'}}/>
                  </div>
                  <span>{settings.privacyMode?'•••':progressPercent.toFixed(1)+'%'}</span>
                </div>
                <p className="text-xs text-[var(--terra-muted)]">План закрытия: <strong>{settings.privacyMode?'•••':targetClosingDateFormatted}</strong></p>
              </div>
              <section aria-label="Расчётный календарь взносов">
                <h3 className="mb-1 text-sm font-semibold">Расчётный календарь взносов</h3>
                <p className="mb-2 text-xs text-[var(--terra-muted)]">Даты рассчитаны без новых процентов и комиссий.</p>
                {!forecastList.length?<p className={SOFT_PANEL+' text-sm text-[var(--terra-muted)]'}>{showDebtStats.currentBalance===0?'Долг закрыт. Взносов не предусмотрено.':'Нет взносов для расчёта графика.'}</p>:
                  <ul className="divide-y divide-[var(--terra-border)]">
                  {forecastList.map((item,idx)=>{
                    const dateTitle=item.date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
                    return <li key={idx} data-testid="debt-forecast-row" data-current-month={item.isCurrentMonth} data-paid={item.restrictedLink||item.amountMismatch?undefined:item.isPaid}
                      className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-semibold [overflow-wrap:anywhere]">{dateTitle}</p>
                        <p className={'text-xs '+(item.isPaid?'text-[var(--terra-primary-text)]':'text-[var(--terra-muted)]')}>
                          {item.restrictedLink?'Взнос по записи · связь недоступна':item.amountMismatch?'Взнос по записи · требуется сверка':item.isPaid?'Оплачен':item.isCurrentMonth?'Текущий взнос':'Плановый взнос'}
                        </p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">{money(item.amount)}</span>
                      {item.canToggle&&<button type="button"
                        onClick={()=>openPaymentAction(showDebtStats.id,item.isPaid)}
                        className={ACTION_SECONDARY+' h-auto min-h-[44px] w-full sm:w-auto'}>
                        {item.isPaid?'Снять отметку':'Внести платёж'}
                      </button>}
                    </li>;
                  })}
                  </ul>}
              </section>
            </TerraDialogBody>
          </DebtDialog>
        );
      })()}

      {showNotifySettings && debts.find(debt=>debt.id===showNotifySettings.id)?.currentBalance!==0 && (
        <DebtDialog titleId="debt-notify-title" onDismiss={()=>setShowNotifySettings(null)}>
          <TerraDialogHeader>
            <div className="min-w-0">
              <h2 id="debt-notify-title" className={DIALOG_TITLE} tabIndex={-1} data-debt-initial-focus>Напоминания</h2>
              <p className="text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">{showNotifySettings.name}</p>
            </div>
            <DebtClose onClick={()=>setShowNotifySettings(null)}/>
          </TerraDialogHeader>
          <TerraDialogBody className="space-y-3">
            <div className="grid gap-1">
              <label htmlFor="debt-notify-before" className={DEBT_LABEL}>За сколько дней напоминать</label>
              <input id="debt-notify-before" type="number" value={showNotifySettings.notifyBefore ?? 3}
                onChange={async (e) => {
                  const val = parseInt(e.target.value) || 0;
                  const updates = { notifyBefore: val };
                  setDebts(previous=>previous.map(d => d.id === showNotifySettings.id ? {...d, ...updates} : d));
                  setShowNotifySettings({...showNotifySettings, ...updates});
                  setNotifyError('');
                  try{if(familyId)await updateItem(familyId,'debts',showNotifySettings.id,updates);}
                  catch{setNotifyError('Не удалось сохранить настройку. Попробуйте изменить её ещё раз.');}
                }}
                className={DEBT_FIELD}/>
            </div>
            <button type="button" role="switch" aria-checked={Boolean(showNotifySettings.notifyIfOverdue)}
                onClick={async () => {
                  const newVal = !showNotifySettings.notifyIfOverdue;
                  const updates = { notifyIfOverdue: newVal };
                  setDebts(previous=>previous.map(d => d.id === showNotifySettings.id ? {...d, ...updates} : d));
                  setShowNotifySettings({...showNotifySettings, ...updates});
                  setNotifyError('');
                  try{if(familyId)await updateItem(familyId,'debts',showNotifySettings.id,updates);}
                  catch{setNotifyError('Не удалось сохранить настройку. Попробуйте изменить её ещё раз.');}
                }} className={ACTION_SECONDARY+' w-full justify-between'}>
              Сообщать о просрочке
              <span aria-hidden="true" className={'relative h-6 w-10 rounded-full '+(showNotifySettings.notifyIfOverdue?'bg-[var(--terra-primary-solid)]':'bg-[var(--terra-control-border)]')}>
                <span className={'absolute top-1 h-4 w-4 rounded-full bg-[var(--terra-surface)] '+(showNotifySettings.notifyIfOverdue?'right-1':'left-1')}/>
              </span>
            </button>
            {notifyError?<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{notifyError}</p>:
              <p className="text-xs text-[var(--terra-muted)]">Изменения применяются сразу.</p>}
          </TerraDialogBody>
          <TerraDialogFooter><button type="button" onClick={()=>setShowNotifySettings(null)} className={ACTION_PRIMARY}>Готово</button></TerraDialogFooter>
        </DebtDialog>
      )}

      {showEarlyRepaymentCalc&&<DebtDialog titleId="debt-payoff-title" onDismiss={()=>setShowEarlyRepaymentCalc(false)}>
        <TerraDialogHeader>
          <h2 id="debt-payoff-title" className={DIALOG_TITLE} tabIndex={-1} data-debt-initial-focus>Досрочное погашение</h2>
          <DebtClose label="Закрыть калькулятор" onClick={()=>setShowEarlyRepaymentCalc(false)}/>
        </TerraDialogHeader>
        <TerraDialogBody className="space-y-3">
          {settings.privacyMode?<p role="status" className="text-sm text-[var(--terra-muted)]">Расчёт скрыт в режиме приватности. Чтобы увидеть значения, отключите скрытие сумм в настройках.</p>:<>
          <label className="block text-sm">Долг<select value={payoffDebt?.id||''} onChange={e=>setPayoffDebtId(e.target.value)} className={DEBT_FIELD+' mt-1'}>
          {payoffOptions.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="block text-sm">Дополнительный взнос в месяц <strong className="block whitespace-nowrap tabular-nums">{money(extraPaymentAmount)}</strong>
            <input type="range" min="0" max="50000" step="1000" value={extraPaymentAmount} onChange={e=>setExtraPaymentAmount(Number(e.target.value))} className="w-full min-h-[44px] accent-[var(--terra-primary-solid)]"/>
          </label>
          {payoff?<dl className="grid grid-cols-2 gap-3 text-sm" data-testid="debt-payoff-result">
            <div className="rounded-xl bg-[var(--terra-soft)] p-3"><dt className="text-[var(--terra-muted)]">Текущий взнос</dt><dd className="text-xl font-semibold tabular-nums">{payoff.baselineMonths} мес.</dd></div>
            <div className="rounded-xl bg-[var(--terra-primary-soft)] p-3"><dt className="text-[var(--terra-muted)]">С доплатой</dt><dd className="text-xl font-semibold tabular-nums">{payoff.withExtraMonths} мес.</dd></div>
          </dl>:<p role="status" className="text-sm text-[var(--terra-muted)]">Для оценки нужен положительный ежемесячный взнос и остаток долга.</p>}
          <p className="text-xs text-[var(--terra-muted)]">Оценка без новых процентов и комиссий. Это не банковский график. Экономия процентов не рассчитывается, данные бюджета не меняются.</p></>}
        </TerraDialogBody>
        <TerraDialogFooter><button type="button" onClick={()=>setShowEarlyRepaymentCalc(false)} className={ACTION_PRIMARY}>Готово</button></TerraDialogFooter>
      </DebtDialog>}

      {paymentAction&&<DebtDialog titleId="debt-payment-title" descriptionId="debt-payment-note" busy={paymentActionBusy} onDismiss={()=>setPaymentAction(null)}>
        <TerraDialogHeader>
          <h2 id="debt-payment-title" className={DIALOG_TITLE}>{paymentAction.reverse?'Снять отметку об оплате?':'Внести платёж?'}</h2>
        </TerraDialogHeader>
        <TerraDialogBody className="space-y-2">
          <p className="text-base font-semibold [overflow-wrap:anywhere]">{paymentActionDebt?.name}</p>
          <p id="debt-payment-note" className="text-sm text-[var(--terra-muted)]">
            {!paymentActionDebt||paymentActionChanged?'Данные изменились. Закройте окно и проверьте текущий статус.':
              paymentAction.reverse?'Будет снята ручная отметка за текущий месяц.':
                'Взнос за текущий месяц будет отмечен как оплаченный, а остаток пересчитан. Это не перевод денег.'}
          </p>
          {paymentActionError&&<p role="alert" className="text-sm text-[var(--terra-danger-text)]">{paymentActionError}</p>}
        </TerraDialogBody>
        <TerraDialogFooter>
          <button type="button" data-debt-initial-focus disabled={paymentActionBusy} onClick={()=>setPaymentAction(null)} className={ACTION_SECONDARY+' flex-1'}>Отмена</button>
          <button type="button" disabled={paymentActionBusy||!paymentActionDebt||paymentActionChanged}
            className={ACTION_PRIMARY+' flex-1'} onClick={async()=>{
              setPaymentActionBusy(true);setPaymentActionError('');
              try{if(await togglePaidStatus(paymentAction.id,paymentAction.reverse,setPaymentActionError))setPaymentAction(null);}finally{setPaymentActionBusy(false);}
            }}>
            {paymentActionBusy?'Сохранение…':paymentAction.reverse?'Снять отметку':'Внести платёж'}
          </button>
        </TerraDialogFooter>
      </DebtDialog>}


    </div>
  );
};

export default DebtSnowball;
