import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Plus, X, PieChart, Bell, Calendar, CreditCard, Clock, Trash2, 
  CheckCircle2, RotateCcw, AlertTriangle, Smile,
  Calculator, Lock, CalendarCheck, ShieldCheck, TrendingUp,
  ChevronLeft, Sparkles, Check, Home, Car, Laptop, ArrowUpDown, Link2,
  Hourglass, Flag, CalendarDays, CheckCircle, Pencil
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Debt, AppSettings, Transaction, MandatoryExpense } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { toast } from 'sonner';
import { assertDebtDeletionSafe } from '../utils/familyWorkspace';
import { resolveDebtOwnerForSave } from '../utils/debtOwner';
import { generateUniqueId, updateItem, deleteItem } from '../utils/db';
import { parseDebtAmount, parseDebtAmounts, planDebtExpenseLink, assertDebtLinkHistorySafe, projectDebtHistoryLinks } from '../utils/debtEdit';
import { planDebtPaymentToggle } from '../utils/debtPaymentToggle';
import { estimateDebtPayoff } from '../utils/debtPayoffEstimate';
import { forecastDebtDates } from '../utils/debtForecastDates';
import {privateAmount,privatePercentage} from '../utils/financialPrivacy';
import { SURFACE_CARD, PAGE_HEADING, TOOLBAR_ACTION, TOOLBAR_ACTION_PRIMARY, TOOLBAR_ACTION_IDLE, ICON_ACTION } from './filterUiTokens';
import { 
  resolveDebtExpenseLink, 
  computeDebtMonthPaymentStatus, 
  getMonthKey 
} from '../utils/debtPaymentSync';
import { fixPrepositions, formatCurrencyWithKopecks, formatNumberWithSeparators } from '../utils/typography';

interface Props {
  debts: Debt[];
  setDebts: React.Dispatch<React.SetStateAction<Debt[]>>;
  settings: AppSettings;
  transactions?: Transaction[];
  onClose?: () => void;
}

type CalculationMode = 'manual' | 'auto';
type DebtSortOption = 'date' | 'amount' | 'progress';

interface ExtendedDebt extends Omit<Debt, 'strategy'> {
  strategy?: string; 
}

const DebtSnowball: React.FC<Props> = ({ 
  debts, 
  setDebts, 
  settings, 
  transactions = [], 
  onClose 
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
  const [sortBy, setSortBy] = useState<DebtSortOption>('date');
  
  const { familyId, user } = useAuth();
  const { updateSettings, updateMandatoryPaymentBundle, saveDebtEdit, householdPersonal, personalDisplayOnly, members, financialSettings, debts:allDebts, transactions:allTransactions } = useData();
  // The view can be filtered; write guards and payment bundles cannot.
  const assertOwnLink=(debt:Debt)=>{
    if(!personalDisplayOnly)return;
    const link=resolveDebtExpenseLink(debt,financialSettings.mandatoryExpenses??[],allDebts);
    if(link.conflict||(link.expense&&!settings.mandatoryExpenses.some(exp=>exp.id===link.expense?.id)))throw new Error('Связь платежа недоступна в личном режиме. Проверьте настройки.');
  };
  const savingDebt=useRef(false);
  const pendingDebtPayment=useRef(new Set<string>());
  const [pendingPaymentIds,setPendingPaymentIds]=useState<ReadonlySet<string>>(()=>new Set());
  const newDebtId=useRef<string|null>(null);
  const debtAtEditorOpen=useRef<Debt|null>(null);
  const [isSavingDebt,setIsSavingDebt]=useState(false);
  const [debtError,setDebtError]=useState('');
  const [totalDraft,setTotalDraft]=useState<string|null>(null);
  const [monthlyDraft,setMonthlyDraft]=useState<string|null>(null);
  const [paidDraft,setPaidDraft]=useState('0');
  const openDebtEditor=(debt:Partial<ExtendedDebt>)=>{
    debtAtEditorOpen.current=debts.find(item=>item.id===debt.id)??null;
    setDebtError('');setTotalDraft(null);setMonthlyDraft(null);newDebtId.current=null;
    setPaidDraft(String(Math.max(0,Math.round((debt.totalAmount??0)*100)-Math.round((debt.currentBalance??debt.totalAmount??0)*100))/100));
    setEditingDebt({...debt,linkedExpenseId:debt.linkedExpenseId??(debtAtEditorOpen.current?resolveDebtExpenseLink(debtAtEditorOpen.current,settings.mandatoryExpenses??[],debts).expense?.id:null)??null});
  };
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

  // Синхронизация режима расчета при открытии формы редактирования
  useEffect(() => {
    if (editingDebt) {
      if (editingDebt.id) {
        setMode(editingDebt.strategy === 'auto' ? 'auto' : 'manual');
      } else {
        if (editingDebt.strategy === undefined) {
          setMode('manual');
        }
      }
    }
  }, [editingDebt?.id]); 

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
    if(!Number.isFinite(monthly)||monthly<=0)return [];
    const now=new Date();
    let dueDate=debt.dueDate;
    if(!dueDate&&(debt as ExtendedDebt).strategy==='auto'){
      const salary=getNextSalaryDate(now);
      dueDate=getMonthKey(salary)+'-'+String(salary.getDate()).padStart(2,'0');
    }
    const link=resolveDebtExpenseLink(debt,settings.mandatoryExpenses??[],debts);
    const status=computeDebtMonthPaymentStatus(debt,link.expense,transactions,settings,now);
    return forecastDebtDates(dueDate,now,count).map(row=>({
      ...row,
      amount:monthly,
      isPaid:row.isCurrentMonth&&status.isPaid,
      canToggle:!link.conflict&&row.isCurrentMonth&&status.source!=='transaction'&&status.paidAmount===0&&!pendingPaymentIds.has(debt.id)&&((debt.currentBalance??debt.totalAmount)>0||status.isPaid)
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

    let simDate = new Date(editingDebt.dueDate);
    let safety = 0;
    
    while (currentBal > 0 && safety < 60) { 
      const payment = Math.min(currentBal, monthly);
      currentBal -= payment;
      
      data.push({
        month: simDate.toLocaleDateString('ru-RU', { month: 'short', year: '2-digit' }),
        balance: Math.max(0, Math.round(currentBal)),
        payment: Math.round(payment)
      });
      
      simDate.setMonth(simDate.getMonth() + 1);
      safety++;
    }
    return data;
  }, [mode, editingDebt?.monthlyPayment, editingDebt?.dueDate, editingDebt?.totalAmount, editingDebt?.currentBalance]);

  const handleUpdateDebt = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(savingDebt.current||!editingDebt)return;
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
      savingDebt.current=true;setIsSavingDebt(true);
      await saveDebtEdit(newDebt,creating,debtAtEditorOpen.current);
      setEditingDebt(null);
    }catch(error){
      const message=error instanceof Error?error.message:'Не удалось сохранить долг.';
      // Keep errors in the open form; a stale toast can cover the next successful action.
      setDebtError(message);
    }finally{savingDebt.current=false;setIsSavingDebt(false);}
  };

  const togglePaidStatus = async (id: string) => {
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
    const paymentStatus = computeDebtMonthPaymentStatus(debt, linkedExpense, allTransactions, financialSettings, currentMonth);

    if(paymentStatus.source==='transaction'||paymentStatus.paidAmount>0){toast.info('Платёж связан с операциями. Измените запись в бюджете, чтобы не учесть платёж дважды.');return;}
    const isCurrentlyPaid = paymentStatus.isPaid;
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
    if(isCurrentlyPaid&&!balanceRestored)toast.info('Отметка снята без изменения остатка. При необходимости уточните остаток в редакторе долга.');
    }catch(error){toast.error(error instanceof Error?error.message:'Не удалось изменить оплату долга.');}
    finally{pendingDebtPayment.current.delete(id);setPendingPaymentIds(new Set(pendingDebtPayment.current));}
  };

  const confirmDeleteDebt = async (id: string) => {
    const debt=debts.find(d=>d.id===id);
    if(!debt)return;
    try{
      assertOwnLink(debt);
      assertDebtDeletionSafe(debt,financialSettings.mandatoryExpenses||[],allTransactions);
      if (familyId) await deleteItem(familyId, 'debts', id);
    }catch(error){toast.error(error instanceof Error?error.message:'Не удалось удалить долг');return;}
    setDebts(previous=>previous.filter(d => d.id !== id));
    setDebtToDelete(null);
    if (editingDebt?.id === id) {
      setEditingDebt(null);
    }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Не указана';
    return new Date(dateStr).toLocaleDateString('ru-RU');
  };

  const formatDateLong = (dateStr?: string) => {
    if (!dateStr) return 'Не указана';
    return new Date(dateStr).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const isOverdue = (dateStr?: string, isPaid?: boolean) => {
    if (!dateStr || isPaid) return false;
    const due = new Date(dateStr);
    due.setHours(23, 59, 59, 999);
    return due < new Date();
  };

  const getPaidAmount = (d: { totalAmount: number, currentBalance: number }) => Math.max(0, d.totalAmount - d.currentBalance);

  // Аналитические агрегаты
  const { totalRemaining, totalOriginal, totalPaid, overallProgress, monthlyDebtLoad, nextUpcomingDebt, unpaidDebtsWithDates } = useMemo(() => {
    const totalRemaining = debts.reduce((acc, d) => acc + (d.currentBalance ?? d.totalAmount), 0);
    const totalOriginal = debts.reduce((acc, d) => acc + (d.totalAmount || 0), 0);
    const totalPaid = Math.max(0, totalOriginal - totalRemaining);
    const overallProgress = totalOriginal > 0 ? Math.min(100, Math.round((totalPaid / totalOriginal) * 100)) : 0;
    const monthlyDebtLoad = debts.reduce((acc, d) => acc + (d.monthlyPayment || 0), 0);

    const unpaidDebtsWithDates = debts
      .filter(d => (d.currentBalance??d.totalAmount)>0 && d.dueDate && Number.isFinite(new Date(d.dueDate).getTime()) && !computeDebtMonthPaymentStatus(d,resolveDebtExpenseLink(d,settings.mandatoryExpenses??[],debts).expense,transactions,settings,new Date()).isPaid)
      .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime());

    const nextUpcomingDebt = unpaidDebtsWithDates[0];

    return {
      totalRemaining,
      totalOriginal,
      totalPaid,
      overallProgress,
      monthlyDebtLoad,
      nextUpcomingDebt,unpaidDebtsWithDates
    };
  }, [debts,settings,transactions]);

  const daysToNextPayment = useMemo(() => {
    if (!nextUpcomingDebt?.dueDate) return null;
    const due = new Date(nextUpcomingDebt.dueDate);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    return Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  }, [nextUpcomingDebt]);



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
    if((debt.currentBalance??debt.totalAmount)<=0)return 'Погашен';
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
    <div className="space-y-4 w-full text-stone-800 dark:text-stone-100 font-sans pb-12 antialiased">
      
      {/* 1. Breadcrumbs & Sync Status (Адаптивный для мобильного и десктопа) */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          {onClose ? (
            <button 
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[var(--terra-surface)] rounded-full border border-stone-200/90 dark:border-white/10 text-stone-600 dark:text-stone-300 hover:text-[#4a7c59] dark:hover:text-emerald-400 hover:border-[#4a7c59]/40 font-medium transition shadow-xs cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-[#4a7c59] dark:text-emerald-400" />
              <span>Все сервисы</span>
            </button>
          ) : (
            <span className="text-stone-500">Сервисы</span>
          )}
          <span className="text-stone-300 dark:text-stone-600">/</span>
          <span className="font-bold text-stone-900 dark:text-white">Долги</span>
        </div>


      </div>

      <header className={SURFACE_CARD+' flex flex-wrap items-center justify-between gap-3'}>
        <h1 className={PAGE_HEADING}>Мои долги</h1>
        <button type="button" onClick={handleOpenAddModal} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}>
          <Plus size={16} aria-hidden="true"/><span>Добавить долг</span>
        </button>
      </header>

      {/* 3. KPI Metrics Row: Адаптивная сводка (Остаток + 2 карточки на моб / 3 в ряд на десктопе) */}
      <section aria-label="Сводка по долгам" className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-5 md:gap-6">
        
        {/* KPI 1: Остаток долга (полная ширина на моб, 1-я колонка на десктопе) */}
        <div className="bg-white dark:bg-[var(--terra-surface)] rounded-2xl md:rounded-3xl p-4 sm:p-5 md:p-6 border border-stone-200/90 dark:border-white/10 shadow-card flex flex-col justify-between relative overflow-hidden">
          <div>
            <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 mb-2">
              <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider">Остаток долга</span>
              <span className="text-xs font-semibold text-[var(--terra-muted)]">Всего</span>
            </div>
            <div className="text-2xl sm:text-3xl lg:text-4xl font-display font-extrabold text-stone-900 dark:text-white tracking-tight">
              {money(totalRemaining)}
            </div>
          </div>

          <div className="mt-3.5 md:mt-5 space-y-2">
            <div className="w-full bg-stone-100 dark:bg-stone-800 rounded-full h-2.5 overflow-hidden">
              <div 
                className="bg-[#4a7c59] dark:bg-emerald-500 h-2.5 rounded-full terra-progress motion-reduce:transition-none" 
                style={{ width: `${ratio(overallProgress)}%`, transition:settings.privacyMode?"none":undefined }}
              />
            </div>
            <div className="flex justify-between items-center text-xs text-stone-500 dark:text-stone-400">
              <span className="min-w-0 text-xs [overflow-wrap:anywhere] mr-2">
                Выплачено {money(totalPaid)} из {money(totalOriginal)}
              </span>
              <span className="font-bold text-[#4a7c59] dark:text-emerald-400 shrink-0">
                {settings.privacyMode?'•••':overallProgress+'%'}
              </span>
            </div>
          </div>
        </div>

        {/* На мобильном: сетка из 2 колонок. На планшетах и десктопе: колонки 2 и 3 в общем ряду */}
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:contents">
          {/* KPI 2: Ближайший платёж */}
          <div className="bg-white dark:bg-[var(--terra-surface)] rounded-2xl md:rounded-3xl p-3.5 sm:p-5 md:p-6 border border-stone-200/90 dark:border-white/10 shadow-card flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 mb-1 sm:mb-2">
                <span className="text-[11px] sm:text-xs font-semibold leading-tight break-words">Ближайший платёж</span>
                <span className="p-1 sm:p-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 shrink-0">
                  <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#4a7c59] dark:text-emerald-400" />
                </span>
              </div>
              <div className="text-lg sm:text-2xl md:text-3xl lg:text-4xl font-display font-extrabold text-stone-900 dark:text-white tracking-tight">
                {nextUpcomingDebt?money(nextUpcomingDebt.monthlyPayment||0):'—'}
              </div>
              <div className="text-xs text-[var(--terra-muted)] font-medium mt-1 break-words">
                {nextUpcomingDebt?nextUpcomingDebt.name+' · '+formatDate(nextUpcomingDebt.dueDate):'Нет неоплаченных платежей с датой'}
              </div>
              {daysToNextPayment !== null && daysToNextPayment >= 0 && (
                <div className="text-[10px] sm:text-xs text-[#4a7c59] dark:text-emerald-400 font-bold mt-0.5">
                  (через {daysToNextPayment} {daysToNextPayment === 1 ? 'день' : daysToNextPayment < 5 ? 'дня' : 'дней'})
                </div>
              )}
            </div>

          </div>

          {/* KPI 3: Ежемесячная нагрузка */}
          <div className="bg-white dark:bg-[var(--terra-surface)] rounded-2xl md:rounded-3xl p-3.5 sm:p-5 md:p-6 border border-stone-200/90 dark:border-white/10 shadow-card flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-stone-500 dark:text-stone-400 mb-1 sm:mb-2">
                <span className="text-[11px] sm:text-xs font-semibold leading-tight break-words">Нагрузка в месяц</span>
                <span className="p-1 sm:p-1.5 rounded-lg bg-[var(--terra-primary-soft)] dark:bg-[var(--terra-primary-soft)] text-[#4a7c59] dark:text-emerald-400 shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </span>
              </div>
              <div className="text-lg sm:text-2xl md:text-3xl lg:text-4xl font-display font-extrabold text-stone-900 dark:text-white tracking-tight">
                {money(monthlyDebtLoad)}
              </div>
              <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 truncate">
                Обязательств: {debts.length}
              </p>
            </div>

          </div>
        </div>

      </section>

      {/* 5. Секция «Активные обязательства» (Двухколоночная на десктопе, вертикальный стек на смартфонах) */}
      <section aria-label="Список кредитных обязательств" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-display font-bold text-stone-900 dark:text-white">
              Активные обязательства
            </h2>
            <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-[var(--terra-primary-soft)] dark:bg-[var(--terra-primary-soft)] text-[#4a7c59] dark:text-emerald-400">
              {debts.length}
            </span>
          </div>

          {/* Переключатель сортировки */}
          <div className="flex items-center gap-1.5 bg-white dark:bg-[var(--terra-surface)] p-1 rounded-xl border border-stone-200 dark:border-white/10 text-xs text-stone-600 dark:text-stone-300 shadow-2xs">
            <button 
              type="button"
              onClick={() => setSortBy(sortBy === 'date' ? 'amount' : sortBy === 'amount' ? 'progress' : 'date')}
              className="min-h-[44px] flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer font-medium"
              title="Переключить сортировку"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#4a7c59] dark:text-emerald-400" />
              <span>
                {sortBy === 'date' ? 'По дате' : sortBy === 'amount' ? 'По сумме' : 'По прогрессу'}
              </span>
            </button>
          </div>
        </div>

        {debts.length === 0 ? (
          <div className="bg-white dark:bg-[var(--terra-surface)] rounded-3xl border border-dashed border-stone-300 dark:border-white/10 p-10 sm:p-14 text-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--terra-primary-soft)] dark:bg-[var(--terra-primary-soft)] text-[#4a7c59] dark:text-emerald-400 mx-auto flex items-center justify-center mb-4">
              <Smile className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-display font-bold text-stone-900 dark:text-white">Нет долгов</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-sm mx-auto">
              Все кредиты и рассрочки закрыты или еще не добавлены в систему. Нажмите кнопку ниже, чтобы внести новый долг.
            </p>
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-[#4a7c59] text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer active:scale-95 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить первый долг</span>
            </button>
          </div>
        ) : (
          <>
            <div className="terra-debt-grid grid gap-3">
              {sortedDebts.map((debt) => {
                const link=resolveDebtExpenseLink(debt,settings.mandatoryExpenses??[],debts);
                const linkedExpense=link.expense;
                const paymentStatus = computeDebtMonthPaymentStatus(debt, linkedExpense, transactions, settings, new Date());
                const isPaidThisMonth = paymentStatus.isPaid;
                const completed=(debt.currentBalance??debt.totalAmount)<=0;
                const overdue = !completed&&isOverdue(debt.dueDate, isPaidThisMonth);
                const paymentPending=pendingPaymentIds.has(debt.id);
                const paymentLocked=link.conflict||paymentStatus.source==='transaction'||paymentStatus.paidAmount>0||(completed&&!isPaidThisMonth)||(!isPaidThisMonth&&paymentStatus.expectedAmount<=0);
                const paidAmt = getPaidAmount(debt);
                const progress = debt.totalAmount > 0 ? Math.min(100, Math.round((paidAmt / debt.totalAmount) * 100)) : 0;
                const extendedDebt = debt as unknown as ExtendedDebt; 

                return (
                  <article 
                    key={debt.id} 
                    className={SURFACE_CARD+' min-w-0 flex flex-col gap-3.5'}
                  >
                    {/* Header row: Icon, Name & Status, Utility buttons */}
                    <header className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-3 min-w-0 flex-1 basis-full sm:basis-0">
                        {/* Sage Badge House / Credit Icon */}
                        <div aria-hidden="true" className="w-12 h-12 rounded-2xl bg-[var(--terra-primary-soft)] dark:bg-[var(--terra-primary-soft)] text-[#4a7c59] dark:text-emerald-400 flex items-center justify-center shrink-0 border border-[#4a7c59]/15 dark:border-emerald-800/40 shadow-xs">
                          {getDebtIcon(debt.name)}
                        </div>
                        
                        {/* Title & Badges container */}
                        <div className="flex flex-col items-start space-y-1 min-w-0 flex-1">
                          <h2 className="text-lg font-bold text-[var(--terra-ink)] leading-tight break-words [overflow-wrap:anywhere] max-w-full">
                            {debt.name}
                          </h2>

                          {/* Status badge: Просрочено / Оплачено */}
                          {overdue ? (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#fdf2f2] dark:bg-rose-950/40 text-[#b02a37] dark:text-rose-300 border border-[#f8d7da] dark:border-rose-900/50">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>Просрочено</span>
                            </div>
                          ) : isPaidThisMonth ? (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              <span>Оплачено</span>
                            </div>
                          ) : null}

                          {/* Final payment date info */}
                          <p className="text-[11px] font-semibold tracking-wider text-stone-500 dark:text-stone-400 uppercase flex items-center gap-1.5 pt-0.5">
                            <span className="w-2 h-2 rounded-full border border-[#4a7c59]/60 bg-[#4a7c59]/20 dark:border-emerald-400/60 dark:bg-emerald-400/20 inline-block shrink-0" />
                            <span>ФИНАЛ: {debt.finalClosingDate ? formatDate(debt.finalClosingDate) : 'Не указан'}</span>
                          </p>
                        </div>
                      </div>

                      {/* Utility Icons: Notification, History, Delete */}
                      <div className="flex items-center gap-1 shrink-0 ml-auto">
                        <button 
                          type="button"
                          onClick={() => setShowNotifySettings(debt)}
                          aria-label="Напоминания" 
                          title="Напоминания" 
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-[#4a7c59] dark:hover:text-emerald-400 hover:bg-[var(--terra-primary-soft)] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Bell className="w-4 h-4" />
                        </button>
                        <button 
                          type="button"
                          onClick={() => setShowDebtStatsId(debt.id)}
                          aria-label="История" 
                          title="История платежей и статистика" 
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-[#4a7c59] dark:hover:text-emerald-400 hover:bg-[var(--terra-primary-soft)] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Clock className="w-4 h-4" />
                        </button>
                        <button 
                          type="button"
                          onClick={() => setDebtToDelete(debt)}
                          aria-label="Удалить карточку" 
                          title="Удалить" 
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-stone-400 hover:text-[#d9534f] hover:bg-red-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </header>

                    {/* Linked mandatory payment info banner */}
                    {linkedExpense && (
                      <div className="bg-[#fef7e6] dark:bg-amber-950/30 rounded-2xl border border-[#fde6b3]/80 dark:border-amber-900/40 px-3.5 py-2.5 flex items-center space-x-2.5 text-[#8f6004] dark:text-amber-300 shadow-xs">
                        <div className="p-1 rounded-md bg-amber-200/50 dark:bg-amber-900/50 text-[#8f6004] dark:text-amber-300 shrink-0">
                          <Link2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 text-xs leading-snug [overflow-wrap:anywhere]">
                          <span className="font-medium text-stone-600 dark:text-stone-300 block">Обязательный платёж:</span>
                          <span className="font-bold text-stone-900 dark:text-white tracking-tight">«{linkedExpense.name}» (до {linkedExpense.day}-го)</span>
                        </div>
                      </div>
                    )}

                    {/* Payment schedule block: ПЛАТЁЖ ДО */}
                    <section className="bg-[#f5f2eb]/70 dark:bg-white/5 border border-stone-200/90 dark:border-white/10 rounded-2xl p-3 flex items-center justify-between gap-2.5">
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-white/10 text-stone-600 dark:text-stone-300 flex items-center justify-center shrink-0 shadow-xs">
                          <Calendar className="w-5 h-5 text-[#4a7c59] dark:text-emerald-400" />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">ПЛАТЁЖ ДО</span>
                          <span className="text-sm font-bold text-stone-800 dark:text-stone-100 tracking-tight leading-tight [overflow-wrap:anywhere]">
                            {debt.dueDate ? formatDateLong(debt.dueDate) : 'Не указана'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end space-y-1 shrink-0">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border border-stone-300/80 dark:border-white/10 shadow-2xs">
                          {getDebtBadgeText(debt,isPaidThisMonth,overdue)}
                        </span>
                        <button 
                          type="button"
                          onClick={() => setShowDebtStatsId(debt.id)}
                          className="min-h-[44px] text-sm font-semibold text-[var(--terra-primary-text)] motion-reduce:transition-none inline-flex items-center gap-1 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                        >
                          <PieChart className="w-3.5 h-3.5" />
                          <span>Статистика</span>
                        </button>
                      </div>
                    </section>

                    {/* Installment & Balance block: ВЗНОС & ОСТАТОК */}
                    <section className="bg-white dark:bg-stone-900/50 rounded-2xl border border-stone-200/90 dark:border-white/10 p-3.5 shadow-xs">
                      <div className="flex flex-wrap justify-between items-baseline gap-1 mb-1">
                        <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">ВЗНОС</span>
                        <div className="min-w-0 text-xs font-medium text-stone-600 dark:text-stone-300 [overflow-wrap:anywhere]">
                          Остаток: <span className="font-bold text-stone-900 dark:text-white ml-0.5 tracking-tight">{money(debt.currentBalance ?? debt.totalAmount)}</span>
                        </div>
                      </div>
                      <div className="min-w-0 text-2xl font-bold tabular-nums text-stone-900 dark:text-white tracking-tight [overflow-wrap:anywhere]">
                        {money(debt.monthlyPayment || 0)}
                      </div>
                    </section>

                    {/* Warning / Payment status banner */}
                    <div className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs font-semibold leading-normal ${
                      isPaidThisMonth
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300'
                        : overdue
                          ? 'bg-[#fdf2f2] dark:bg-rose-950/40 border border-[#f8d7da] dark:border-rose-900/50 text-[#b02a37] dark:text-rose-300'
                          : 'bg-[var(--terra-soft)] border border-[var(--terra-border)] text-[var(--terra-muted)]'
                    }`}>
                      <div className="flex items-center space-x-2.5 min-w-0">
                        {isPaidThisMonth ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          overdue?<AlertTriangle className="w-4 h-4 shrink-0 text-[#d9534f]" />:<Clock className="w-4 h-4 shrink-0" aria-hidden="true"/>
                        )}
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {completed?'Долг погашен':settings.privacyMode?(paymentStatus.isPaid?'Оплачено':paymentStatus.status==='partially_paid'?'Частичная оплата':'Ожидает оплаты'):paymentStatus.displayStatusText}
                        </span>
                      </div>
                      {isPaidThisMonth && paymentStatus.paidAmount > 0 && (
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                          {money(paymentStatus.paidAmount)}
                        </span>
                      )}
                    </div>

                    {/* Progress bar block: ПРОГРЕСС ПОГАШЕНИЯ */}
                    <section className="pt-0.5">
                      <div className="flex justify-between items-center text-xs font-bold mb-1.5">
                        <span className="text-stone-500 dark:text-stone-400 uppercase text-[11px] tracking-wider">ПРОГРЕСС ПОГАШЕНИЯ</span>
                        <span className="text-[#4a7c59] dark:text-emerald-400 font-extrabold text-xs">{settings.privacyMode?'•••':progress+'.0%'}</span>
                      </div>
                      <div className="w-full bg-stone-200/80 dark:bg-stone-800 h-2.5 rounded-full overflow-hidden p-0.5 flex items-center">
                        <div 
                          className={`h-full rounded-full terra-progress motion-reduce:transition-none ${
                            isPaidThisMonth 
                              ? 'bg-emerald-500' 
                              : overdue 
                                ? 'bg-[#d9534f]' 
                                : 'bg-[#4a7c59] dark:bg-emerald-500'
                          }`} 
                          style={{ width: `${ratio(progress)}%`, minWidth: !settings.privacyMode&&progress>0 ? 8 : 0, transition:settings.privacyMode?"none":undefined }} 
                        />
                      </div>
                      <div className="flex flex-wrap justify-between items-center gap-1 text-xs text-stone-500 dark:text-stone-400 font-medium mt-1.5 px-0.5 [overflow-wrap:anywhere]">
                        <span>Выплачено: {money(paidAmt)}</span>
                        <span>Всего: {money(debt.totalAmount)}</span>
                      </div>
                    </section>

                    {/* Primary & Secondary Action Buttons */}
                    <footer className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 pt-1">
                      <button 
                        type="button"
                        onClick={() => togglePaidStatus(debt.id)}
                        aria-label={isPaidThisMonth ? 'Отменить платёж' : 'Внести платёж'}
                        disabled={paymentPending||paymentLocked}
                        aria-busy={paymentPending}
                        className={`${TOOLBAR_ACTION} terra-press w-full min-w-0 h-auto min-h-[44px] py-2 whitespace-normal ${
                          isPaidThisMonth 
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40 hover:bg-emerald-100'
                            : 'bg-[#4a7c59] hover:bg-[#3d6749] dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {paymentPending?'Сохранение…':paymentLocked?(link.conflict?'Проверьте связь':paymentStatus.paidAmount>0?'Связано с операцией':completed?'Погашен':'Укажите взнос'):isPaidThisMonth ? (
                          <>
                            <RotateCcw className="w-4 h-4" />
                            <span className="text-sm leading-tight">Отменить</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4 stroke-[2.6]" />
                            <span className="text-sm leading-tight">Внести</span>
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
        {unpaidDebtsWithDates.length===0?<p className="text-sm text-[var(--terra-muted)]">Нет неоплаченных платежей с указанной датой.</p>:
          <div className="divide-y divide-[var(--terra-border)]">{unpaidDebtsWithDates.map(d=><div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div className="min-w-0 flex-1"><div className="font-semibold text-sm [overflow-wrap:anywhere]">{d.name}</div>
            <div className="text-xs text-[var(--terra-muted)]">{formatDate(d.dueDate)}</div></div>
            <span className="font-semibold tabular-nums text-sm">{money(d.monthlyPayment||0)}</span>
          </div>)}</div>}
      </section>
      <section aria-label="Досрочное погашение" className={SURFACE_CARD+' grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] items-center gap-3'}>
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Досрочное погашение</h2>
          <p className="text-sm text-[var(--terra-muted)] mt-1">Оценка срока по остатку и ежемесячному взносу без новых процентов и комиссий.</p>
        </div>
        <button type="button" onClick={()=>setShowEarlyRepaymentCalc(true)} disabled={!payoffOptions.length} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY+' w-full md:w-auto h-auto min-h-[44px] whitespace-normal py-2'}>Калькулятор досрочного погашения</button>
      </section>

      {/* 9. Модальное окно подтверждения удаления долга */}
      {debtToDelete && (
        <div className="fixed inset-0 z-[60] bg-stone-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div role="alertdialog" aria-modal="true" aria-labelledby="debt-delete-title" className="relative w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white dark:bg-[var(--terra-surface)] border border-stone-200 dark:border-white/10 rounded-2xl p-4 sm:p-7 shadow-2xl space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto border border-rose-200 dark:border-rose-900/30">
              <Trash2 className="w-7 h-7" />
            </div>

            <div>
              <h3 id="debt-delete-title" className="text-xl font-display font-bold text-stone-900 dark:text-white">
                Удалить долг?
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-1.5 leading-relaxed">
                Вы действительно хотите удалить обязательство <b>«{debtToDelete.name}»</b>? Связанные платежи и операции необходимо проверить перед удалением.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDebtToDelete(null)}
                className="w-1/2 py-3.5 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-bold rounded-2xl text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => confirmDeleteDebt(debtToDelete.id)}
                className="w-1/2 py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl text-xs uppercase tracking-wider shadow-md shadow-rose-600/20 transition cursor-pointer"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. Модальное окно редактирования / создания долга (Terra) */}
      {editingDebt && (
        <div className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div role="dialog" aria-modal="true" aria-labelledby="debt-editor-title" className="w-full max-w-[520px] h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[calc(100dvh-2rem)] bg-white dark:bg-[var(--terra-surface)] rounded-t-3xl sm:rounded-3xl border-0 sm:border border-stone-200 dark:border-white/10 shadow-2xl p-6 sm:p-8 flex flex-col gap-5 relative z-50 overflow-y-auto no-scrollbar text-stone-800 dark:text-stone-100 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
            
            <header className="flex items-center justify-between">
              <h2 id="debt-editor-title" className="text-xl font-display font-bold text-stone-900 dark:text-white tracking-tight">
                {editingDebt.id ? 'Редактировать' : 'Новый долг'}
              </h2>
              <div className="flex items-center gap-2">
                {editingDebt.id && (
                  <button 
                    type="button" 
                    onClick={() => {
                      const debt = debts.find(d => d.id === editingDebt.id);
                      if (debt) setDebtToDelete(debt);
                    }}
                    disabled={isSavingDebt} title="Удалить этот долг"
                    aria-label="Удалить запись" 
                    className={ICON_ACTION+' text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40'}
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
                <button 
                  type="button"
                  onClick={() => setEditingDebt(null)}
                  disabled={isSavingDebt} aria-label="Закрыть окно" 
                  className={ICON_ACTION+' text-[var(--terra-muted)] hover:bg-[var(--terra-soft)]'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* Переключатель режима расчета */}
            <nav className="grid grid-cols-2 p-1.5 bg-stone-100 dark:bg-stone-800 rounded-2xl gap-1">
              <button 
                type="button"
                onClick={() => setMode('manual')}
                className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold tracking-wider uppercase transition-colors motion-reduce:transition-none cursor-pointer ${
                  mode === 'manual' 
                    ? 'bg-white dark:bg-[var(--terra-soft)] text-stone-900 dark:text-white shadow-xs font-extrabold' 
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>Вручную</span>
              </button>

              <button 
                type="button"
                onClick={() => {setMonthlyDraft(null);setMode('auto');}}
                className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold tracking-wider uppercase transition-colors motion-reduce:transition-none cursor-pointer ${
                  mode === 'auto' 
                    ? 'bg-white dark:bg-[var(--terra-soft)] text-[#4a7c59] dark:text-emerald-400 shadow-xs font-extrabold' 
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800'
                }`}
              >
                <Calculator className="w-4 h-4 text-[#4a7c59] dark:text-emerald-400" />
                <span>Авто-расчет</span>
              </button>
            </nav>

            <form onSubmit={handleUpdateDebt} className="flex flex-col gap-4" aria-busy={isSavingDebt}>
              <fieldset disabled={isSavingDebt} className="flex flex-col gap-4 min-w-0">
              
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold tracking-wider text-stone-500 dark:text-stone-400 uppercase flex items-center justify-between">
                  <span>Название обязательства</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                </label>
                <input 
                  name="title" 
                  defaultValue={editingDebt.name} 
                  placeholder="Ипотека, Кредитная карта, Автокредит..." 
                  required 
                  className="w-full bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] border border-stone-200 dark:border-white/10 text-stone-800 dark:text-white text-base font-semibold rounded-2xl px-4 py-3.5 focus:bg-white dark:focus:bg-[var(--terra-surface)] focus:border-[#4a7c59] focus:ring-1 focus:ring-[#4a7c59] outline-none transition" 
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold tracking-wider text-[#4a7c59] dark:text-emerald-400 uppercase">
                  Срок полного закрытия (финал)
                </label>
                <div className="relative flex items-center">
                  <input 
                    name="finalClosingDate" 
                    type="date" 
                    value={editingDebt.finalClosingDate || ''}
                    onChange={(e) => setEditingDebt(prev => ({ ...prev, finalClosingDate: e.target.value }))}
                    required 
                    className="w-full bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] border border-stone-200 dark:border-white/10 text-stone-800 dark:text-white text-base font-semibold rounded-2xl px-4 py-3.5 focus:bg-white dark:focus:bg-[var(--terra-surface)] focus:border-[#4a7c59] focus:ring-1 focus:ring-[#4a7c59] outline-none transition" 
                  />
                </div>
                <p className="text-xs text-stone-400 dark:text-stone-500">
                  {mode === 'auto' ? 'Система автоматически рассчитает оптимальный ежемесячный платёж.' : 'Планируемая дата полной ликвидации задолженности.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold tracking-wider text-stone-500 dark:text-stone-400 uppercase">
                    Общая сумма
                  </label>
                  <input 
                    name="totalAmount" aria-label="Общая сумма"
                    type="text" inputMode="decimal"
                    value={totalDraft??String(editingDebt.totalAmount??0)}
                    onChange={e=>changeDebtAmount('total',e.target.value)}
                    placeholder="0.00" 
                    required 
                    className="w-full bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] border border-stone-200 dark:border-white/10 text-stone-800 dark:text-white text-base font-semibold rounded-2xl px-4 py-3.5 focus:bg-white dark:focus:bg-[var(--terra-surface)] focus:border-[#4a7c59] focus:ring-1 focus:ring-[#4a7c59] outline-none transition" 
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold tracking-wider text-stone-500 dark:text-stone-400 uppercase">
                    Выплачено
                  </label>
                  <input 
                    name="paidAmount" aria-label="Выплачено"
                    type="text" inputMode="decimal"
                    value={paidDraft} onChange={e=>changeDebtAmount('paid',e.target.value)} 
                    placeholder="0.00" 
                    required 
                    className="w-full bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] border border-stone-200 dark:border-white/10 text-stone-800 dark:text-white text-base font-semibold rounded-2xl px-4 py-3.5 focus:bg-white dark:focus:bg-[var(--terra-surface)] focus:border-[#4a7c59] focus:ring-1 focus:ring-[#4a7c59] outline-none transition" 
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold tracking-wider text-stone-500 dark:text-stone-400 uppercase flex items-center gap-1">
                    <span>Месячный взнос</span>
                    {mode === 'auto' && <Lock className="w-3 h-3 text-[#4a7c59] dark:text-emerald-400" />}
                  </label>
                  <input 
                    name="monthlyPayment" aria-label="Месячный взнос"
                    type="text" inputMode="decimal"
                    value={mode==='auto'?String(editingDebt.monthlyPayment??0):monthlyDraft??String(editingDebt.monthlyPayment??0)}
                    onChange={e=>changeDebtAmount('monthly',e.target.value)}
                    placeholder="0.00" 
                    readOnly={mode === 'auto'}
                    required 
                    className={`w-full text-base font-bold rounded-2xl px-4 py-3.5 outline-none transition ${
                      mode === 'auto' 
                        ? 'bg-[#edf4ef]/70 dark:bg-[var(--terra-primary-soft)] text-[#3d6749] dark:text-emerald-400 border border-[#4a7c59]/20 cursor-not-allowed' 
                        : 'bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] border border-stone-200 dark:border-white/10 text-stone-800 dark:text-white focus:border-[#4a7c59]'
                    }`} 
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold tracking-wider text-stone-500 dark:text-stone-400 uppercase flex items-center gap-1">
                    <span>Дата взноса</span>
                    {mode === 'auto' && <Lock className="w-3 h-3 text-[#4a7c59] dark:text-emerald-400" />}
                  </label>
                  <input 
                    name="dueDate" 
                    type="date" 
                    value={editingDebt.dueDate || ''}
                    onChange={(e) => setEditingDebt(prev => ({ ...prev, dueDate: e.target.value }))}
                    readOnly={mode === 'auto'}
                    required 
                    className={`w-full text-base font-bold rounded-2xl px-4 py-3.5 outline-none transition ${
                      mode === 'auto' 
                        ? 'bg-[#edf4ef]/70 dark:bg-[var(--terra-primary-soft)] text-[#3d6749] dark:text-emerald-400 border border-[#4a7c59]/20 cursor-not-allowed' 
                        : 'bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] border border-stone-200 dark:border-white/10 text-stone-800 dark:text-white focus:border-[#4a7c59]'
                    }`} 
                  />
                </div>
              </div>

              {mode === 'auto' && safeMonthlyBudget > 0 && (
                <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${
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
                      className="px-3 py-1.5 bg-white dark:bg-stone-800 border border-amber-200 dark:border-amber-700 rounded-xl text-xs font-bold text-amber-800 dark:text-amber-300 shadow-xs cursor-pointer"
                    >
                      Исправить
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
              <div className="flex flex-col gap-1.5 p-3.5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40">
                <label className="text-[11px] font-bold tracking-wider text-amber-900 dark:text-amber-300 uppercase flex items-center gap-1.5" htmlFor="linkedExpenseId">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Связать с регулярным обязательным платежом</span>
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
                  className="w-full text-sm font-semibold rounded-xl px-3.5 py-2.5 bg-white dark:bg-[var(--terra-soft)] border border-amber-300/80 dark:border-amber-900/60 text-stone-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">-- Без привязки к обязательному платежу --</option>
                  {(settings.mandatoryExpenses || []).map(exp => (
                    <option key={exp.id} value={exp.id} disabled={Boolean(exp.linkedDebtId&&exp.linkedDebtId!==editingDebt.id)}>
                      {exp.name} ({money(exp.amount)}, день {exp.day}-й)
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-amber-800/80 dark:text-amber-400/80 leading-snug">
                  При оплате связанного обязательного платежа статус погашения долга за текущий месяц отметится автоматически.
                </p>
              </div>

              {debtError&&<p role="alert" className="rounded-xl p-3 text-sm bg-[var(--terra-danger-soft)] text-[var(--terra-danger-text)]">{debtError}</p>}
              <footer className="flex items-center gap-3 pt-3 mt-1">
                <button 
                  type="button"
                  onClick={() => setEditingDebt(null)}
                  className="w-1/3 py-3.5 px-4 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-bold rounded-2xl text-sm transition-colors text-center cursor-pointer"
                >
                  Отмена
                </button>
                <button 
                  type="submit"
                  className="w-2/3 py-3.5 px-6 bg-[#4a7c59] hover:bg-[#3d6749] text-white font-bold rounded-2xl text-sm transition-colors motion-reduce:transition-none shadow-md hover:shadow-lg shadow-[#4a7c59]/20 text-center cursor-pointer"
                >
                  {isSavingDebt?'Сохранение…':'Сохранить'}
                </button>
              </footer>
              </fieldset>
            </form>
          </div>
        </div>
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
        const startYear = new Date().getFullYear();
        const endYear = showDebtStats.finalClosingDate 
          ? new Date(showDebtStats.finalClosingDate).getFullYear() 
          : (startYear + Math.max(1, Math.ceil(remainingMonths / 12)));
        const timeframeRange = `${startYear} — ${endYear}`;
        const targetMonthYear = showDebtStats.finalClosingDate 
          ? new Date(showDebtStats.finalClosingDate).toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' }) 
          : (remainingMonths > 0 ? `до ${new Date(new Date().setMonth(new Date().getMonth() + remainingMonths)).toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' })}` : '—');
        const targetClosingDateFormatted = showDebtStats.finalClosingDate 
          ? formatDate(showDebtStats.finalClosingDate) 
          : (remainingMonths > 0 ? formatDate(new Date(new Date().setMonth(new Date().getMonth() + remainingMonths)).toISOString()) : 'Не указана');

        const forecastList = getForecastDates(showDebtStats, 6);

        return (
          <div className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 lg:p-6 overflow-y-auto">
            <section 
              aria-labelledby="debt-schedule-title"
              aria-modal="true" 
              role="dialog"
              className="relative w-full max-w-[940px] max-h-[94vh] bg-white dark:bg-[var(--terra-surface)] rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200/90 dark:border-white/10 overflow-hidden flex flex-col transition-colors motion-reduce:transition-none duration-200 text-stone-800 dark:text-stone-100"
            >
              {/* Top Decorative Accent Gradient Bar */}
              <div className="h-2 w-full bg-gradient-to-r from-[#4a7c59] via-[#78a886] to-[#a86b46] shrink-0" />

              {/* Scrollable Content */}
              <div className="overflow-y-auto px-5 py-5 sm:px-8 sm:py-7 space-y-5 sm:space-y-6 no-scrollbar">
                
                {/* 1. Header with Icon, Title, Timeframe & Close */}
                <header className="flex items-start justify-between gap-3 pb-3 border-b border-stone-200/80 dark:border-white/10">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <span className="inline-flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[var(--terra-primary-soft)] dark:bg-[var(--terra-primary-soft)] text-[#4a7c59] dark:text-emerald-400 shrink-0 border border-[#d1dbd1] dark:border-emerald-800/40">
                        {getDebtIcon(showDebtStats.name)}
                      </span>
                      <h2 className="text-lg sm:text-2xl lg:text-3xl font-display font-bold text-stone-900 dark:text-white tracking-tight break-words" id="debt-schedule-title">
                        {showDebtStats.name}
                      </h2>
                      <span className="text-[10px] sm:text-xs font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-[#c8e8d0]/60 dark:bg-emerald-950/50 text-[#2a6038] dark:text-emerald-300 border border-[#4a7c59]/20 shrink-0">
                        {settings.privacyMode?'•••':timeframeRange}
                      </span>
                    </div>
                    <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 pl-10 sm:pl-13">
                      {fixPrepositions("Аналитика и календарь погашения")}
                    </p>
                  </div>

                  <button 
                    type="button"
                    onClick={() => setShowDebtStatsId(null)} 
                    aria-label="Закрыть окно"
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
                  >
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                </header>

                {/* 2. KPI Debt Metrics */}
                {/* Desktop 3-Card Grid */}
                <div className="hidden md:grid md:grid-cols-3 gap-4">
                  {/* Card 1: Paid Amount with Donut Ring */}
                  <div className="bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] p-4 sm:p-5 rounded-2xl flex items-center justify-between border border-stone-200/80 dark:border-white/5 shadow-2xs">
                    <div className="space-y-1">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Выплачено
                      </span>
                      <div className="text-2xl font-display font-bold text-[#4a7c59] dark:text-emerald-400 tracking-tight">
                        {money(paid)}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#4a7c59] dark:bg-emerald-400" />
                        <span>Всего выплачено</span>
                      </div>
                    </div>

                    {/* Mini Progress Ring */}
                    <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                      <svg className="w-14 h-14 transform -rotate-90" viewBox="0 0 48 48">
                        <circle cx="24" cy="24" fill="none" r="20" stroke="#e4e0d8" strokeWidth="4.5" className="dark:stroke-stone-700" />
                        <circle 
                          cx="24" 
                          cy="24" 
                          fill="none" 
                          r="20" 
                          stroke="#4a7c59" 
                          strokeWidth="4.5" 
                          strokeDasharray="125.66" 
                          strokeDashoffset={125.66 * (1 - ratio(progressPercent) / 100)} 
                          strokeLinecap="round" 
                        />
                      </svg>
                      <span className="absolute font-sans font-bold text-xs text-[#4a7c59] dark:text-emerald-400">
                        {settings.privacyMode?'•••':progressPercent.toFixed(1)+'%'}
                      </span>
                    </div>
                  </div>

                  {/* Card 2: Remaining Balance */}
                  <div className="bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] p-4 sm:p-5 rounded-2xl flex flex-col justify-between border border-stone-200/80 dark:border-white/5 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Остаток долга
                      </span>
                      <span className="text-[11px] font-semibold text-stone-600 dark:text-stone-300 px-2 py-0.5 rounded-md bg-stone-200/70 dark:bg-stone-800">
                        {settings.privacyMode?'•••':targetMonthYear}
                      </span>
                    </div>
                    <div className="mt-2">
                      <div className="text-2xl font-display font-bold text-stone-900 dark:text-white tracking-tight">
                        {money(currentBal)}
                      </div>
                      <div className="w-full bg-stone-200/80 dark:bg-stone-700 h-1.5 rounded-full mt-2.5 overflow-hidden">
                        <div 
                          className="bg-[#4a7c59] dark:bg-emerald-500 h-full rounded-full terra-progress motion-reduce:transition-none" 
                          style={{ width: `${ratio(Math.min(100, (currentBal / total) * 100))}%`, transition:settings.privacyMode?"none":undefined }} 
                        />
                      </div>
                      <div className="flex justify-between items-center text-[11px] text-stone-500 dark:text-stone-400 mt-1.5">
                        <span>Текущий баланс</span>
                        <span className="font-semibold text-stone-800 dark:text-stone-200">{settings.privacyMode?'Срок скрыт':remainingMonths+' мес. осталось'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Monthly Payment */}
                  <div className="bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] p-4 sm:p-5 rounded-2xl flex flex-col justify-between border border-stone-200/80 dark:border-white/5 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Текущий платеж
                      </span>
                      <span className="text-[11px] font-semibold text-stone-600 dark:text-stone-300 px-2 py-0.5 rounded-md bg-stone-200/70 dark:bg-stone-800">
                        Ежемесячно
                      </span>
                    </div>
                    <div className="mt-2">
                      <div className="text-2xl font-display font-bold text-stone-900 dark:text-white tracking-tight">
                        {money(showDebtStats.monthlyPayment || 0)}
                      </div>
                      <div className="flex justify-between items-center text-[11px] text-stone-500 dark:text-stone-400 mt-2.5">
                        <span>{(showDebtStats as ExtendedDebt).strategy === 'auto' ? 'Расчёт взноса' : 'Плановый взнос'}</span>
                        <span className="font-medium text-[var(--terra-muted)]">По сохранённому взносу</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mobile 2-Card Grid */}
                <div className="grid grid-cols-2 gap-3 md:hidden">
                  {/* Card 1: Paid */}
                  <div className="bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] rounded-xl p-3.5 flex flex-col justify-between border border-stone-200/80 dark:border-white/5 shadow-2xs">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">Выплачено</span>
                      <CheckCircle2 className="w-4 h-4 text-[#4a7c59] dark:text-emerald-400" />
                    </div>
                    <div className="text-lg font-display font-bold text-[#4a7c59] dark:text-emerald-400 tracking-tight">
                      {money(paid)}
                    </div>
                    <div className="mt-2 w-full bg-stone-200 dark:bg-stone-700 rounded-full h-1.5 overflow-hidden">
                      <div className="bg-[#4a7c59] dark:bg-emerald-500 h-full rounded-full" style={{ width: `${ratio(progressPercent)}%` }} />
                    </div>
                  </div>

                  {/* Card 2: Remaining */}
                  <div className="bg-[var(--terra-surface)] dark:bg-[var(--terra-soft)] rounded-xl p-3.5 flex flex-col justify-between border border-stone-200/80 dark:border-white/5 shadow-2xs">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">Остаток</span>
                      <Hourglass className="w-4 h-4 text-rose-500" />
                    </div>
                    <div className="text-lg font-display font-bold text-rose-600 dark:text-rose-400 tracking-tight">
                      {money(currentBal)}
                    </div>
                    <div className="mt-2 w-full bg-stone-200 dark:bg-stone-700 rounded-full h-1.5 overflow-hidden">
                      <div className="bg-rose-500 h-full rounded-full" style={{ width: `${ratio(Math.min(100, (currentBal / total) * 100))}%`, transition:settings.privacyMode?"none":undefined }} />
                    </div>
                  </div>
                </div>

                {/* 3. Section: Upcoming Payments List / Schedule */}
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2 text-stone-900 dark:text-white">
                      <CalendarCheck className="w-4 h-4 text-[#4a7c59] dark:text-emerald-400" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-400">
                        {fixPrepositions("Расчётный календарь взносов")}
                      </h3>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-stone-500 dark:text-stone-400">
                        <span className="w-2 h-2 rounded-full bg-[#4a7c59]" />
                        <span>Оплачен</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-stone-500 dark:text-stone-400">
                        <span className="w-2 h-2 rounded-full bg-stone-300 dark:bg-stone-600" />
                        <span>Предстоит</span>
                      </span>
                    </div>
                  </div>

                  {/* Responsive Grid of Upcoming Payments */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[260px] sm:max-h-[300px] overflow-y-auto pr-1 no-scrollbar">
                    {forecastList.map((item, idx) => {
                      const canToggle = item.canToggle;
                      const dateTitle = item.date.toLocaleDateString('ru-RU', { 
                        day: 'numeric', 
                        month: 'long', 
                        year: 'numeric' 
                      });

                      return (
                        <div
                          key={idx}
                          data-testid="debt-forecast-row"
                          data-current-month={item.isCurrentMonth}
                          data-paid={item.isPaid}
                          onClick={() => {
                            if (canToggle) {
                              togglePaidStatus(showDebtStats.id);
                            }
                          }}
                          role={canToggle ? 'button' : undefined}
                          tabIndex={canToggle ? 0 : undefined}
                          onKeyDown={e=>{if(canToggle&&(e.key==='Enter'||e.key===' ')){e.preventDefault();void togglePaidStatus(showDebtStats.id);}}}
                          className={`group flex items-center justify-between p-3 sm:p-3.5 rounded-xl sm:rounded-2xl transition-colors motion-reduce:transition-none border ${
                            item.isPaid
                              ? 'bg-[#edf4ef]/70 dark:bg-emerald-950/20 border-[#4a7c59]/40'
                              : canToggle
                                ? 'bg-white dark:bg-[var(--terra-soft)] border-[#4a7c59]/30 hover:border-[#4a7c59] cursor-pointer shadow-xs'
                                : 'bg-[#f9f8f4]/90 dark:bg-[#222224] border-stone-200/70 dark:border-white/5'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                              item.isPaid 
                                ? 'bg-[#4a7c59] text-white shadow-xs' 
                                : canToggle
                                  ? 'bg-[var(--terra-primary-soft)] dark:bg-stone-800 text-[#4a7c59] dark:text-emerald-400'
                                  : 'bg-stone-200/70 dark:bg-stone-800 text-stone-400'
                            }`}>
                              {item.isPaid ? (
                                <Check className="w-4 h-4 stroke-[2.5]" />
                              ) : canToggle ? (
                                <Clock className="w-4 h-4" />
                              ) : (
                                <CalendarDays className="w-4 h-4" />
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-white capitalize truncate">
                                {dateTitle}
                              </div>
                              <div className={`text-[10px] sm:text-[11px] font-medium mt-0.5 ${
                                item.isPaid 
                                  ? 'text-[#4a7c59] dark:text-emerald-400 font-semibold' 
                                  : canToggle 
                                    ? 'text-amber-700 dark:text-amber-400 font-semibold' 
                                    : 'text-stone-500 dark:text-stone-400'
                              }`}>
                                {item.isPaid 
                                  ? 'Оплачен' 
                                  : item.isCurrentMonth
                                    ? 'Взнос текущего месяца'
                                    : 'Плановый взнос'}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-xs sm:text-sm font-bold font-display text-stone-900 dark:text-white tracking-tight">
                              {money(item.amount)}
                            </span>
                            {item.isPaid && (
                              <div className="text-[10px] font-bold text-[#4a7c59] dark:text-emerald-400">
                                Оплачено
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Modal Footer: Closing Date & Impact Insight */}
                <footer className="pt-3.5 border-t border-stone-200/80 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Flag className="w-4 h-4 text-[#4a7c59] dark:text-emerald-400 shrink-0" />
                    <span className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                      Плановая дата закрытия:
                    </span>
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold text-[#2a6038] dark:text-emerald-300 bg-[#c8e8d0]/60 dark:bg-emerald-950/50 border border-[#4a7c59]/20">
                      {settings.privacyMode?'•••':targetClosingDateFormatted}
                    </span>
                  </div>

                  <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 leading-relaxed text-left sm:text-right max-w-md">
                    Расчётный график не учитывает новые проценты и комиссии.
                  </p>
                </footer>

              </div>
            </section>
          </div>
        );
      })()}

      {/* 12. Модальное окно напоминаний */}
      {showNotifySettings && (
        <div className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative w-full max-w-sm bg-white dark:bg-[var(--terra-surface)] border border-stone-200 dark:border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
            <h3 className="text-xl font-display font-bold text-stone-900 dark:text-white">Напоминания</h3>
            
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-stone-500 dark:text-stone-400 uppercase block mb-2">Напоминать за (дней)</label>
                <input 
                  type="number" 
                  value={showNotifySettings.notifyBefore ?? 3}
                  onChange={async (e) => {
                    const val = parseInt(e.target.value) || 0;
                    const updates = { notifyBefore: val };
                    setDebts(previous=>previous.map(d => d.id === showNotifySettings.id ? {...d, ...updates} : d));
                    setShowNotifySettings({...showNotifySettings, ...updates});
                    if (familyId) await updateItem(familyId, 'debts', showNotifySettings.id, updates);
                  }}
                  className="w-full bg-[var(--terra-surface)] dark:bg-stone-800 border border-stone-200 dark:border-white/10 rounded-xl px-4 py-3 font-bold text-stone-900 dark:text-white outline-none focus:border-[#4a7c59]"
                />
              </div>

              <div 
                onClick={async () => {
                  const newVal = !showNotifySettings.notifyIfOverdue;
                  const updates = { notifyIfOverdue: newVal };
                  setDebts(previous=>previous.map(d => d.id === showNotifySettings.id ? {...d, ...updates} : d));
                  setShowNotifySettings({...showNotifySettings, ...updates});
                  if (familyId) await updateItem(familyId, 'debts', showNotifySettings.id, updates);
                }}
                className={`flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer transition ${
                  showNotifySettings.notifyIfOverdue 
                    ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/30 text-rose-600 dark:text-rose-400' 
                    : 'bg-[var(--terra-surface)] dark:bg-stone-800 border-stone-200 dark:border-white/10 text-stone-600'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span className="text-xs font-bold">О просрочке</span>
                </div>
                <div className={`w-9 h-5 rounded-full relative transition-colors ${showNotifySettings.notifyIfOverdue ? 'bg-rose-500' : 'bg-stone-300 dark:bg-stone-600'}`}>
                  <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-colors motion-reduce:transition-none ${showNotifySettings.notifyIfOverdue ? 'left-4.5' : 'left-0.5'}`} />
                </div>
              </div>
            </div>

            <button 
              type="button"
              onClick={() => setShowNotifySettings(null)} 
              className="w-full py-3.5 bg-[#4a7c59] hover:bg-[#3d6749] text-white rounded-2xl text-xs font-bold transition shadow-xs cursor-pointer active:scale-95"
            >
              Сохранить
            </button>
          </div>
        </div>
      )}

      {showEarlyRepaymentCalc&&<div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onKeyDown={e=>{if(e.key==='Escape')setShowEarlyRepaymentCalc(false);}}>
        <section role="dialog" aria-modal="true" aria-labelledby="debt-payoff-title" className={SURFACE_CARD+' w-full max-w-md max-h-[90dvh] overflow-y-auto space-y-4'}>
          <div className="flex items-center justify-between gap-2"><h2 id="debt-payoff-title" className="text-lg font-semibold">Досрочное погашение</h2>
          <button type="button" aria-label="Закрыть калькулятор" onClick={()=>setShowEarlyRepaymentCalc(false)} className={ICON_ACTION}><X size={20}/></button></div>
          {settings.privacyMode?<p role="status" className="text-sm text-[var(--terra-muted)]">Расчёт скрыт в режиме приватности. Чтобы увидеть значения, отключите скрытие сумм в настройках.</p>:<>
          <label className="block text-sm">Долг<select value={payoffDebt?.id||''} onChange={e=>setPayoffDebtId(e.target.value)} className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--terra-border)] bg-[var(--terra-surface)] text-[var(--terra-ink)] px-3">
          {payoffOptions.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="block text-sm">Дополнительный взнос в месяц: <strong>{money(extraPaymentAmount)}</strong>
            <input type="range" min="0" max="50000" step="1000" value={extraPaymentAmount} onChange={e=>setExtraPaymentAmount(Number(e.target.value))} className="w-full min-h-[44px] accent-[var(--terra-primary-solid)]"/>
          </label>
          {payoff?<dl className="grid grid-cols-2 gap-3 text-sm" data-testid="debt-payoff-result">
            <div className="rounded-xl bg-[var(--terra-soft)] p-3"><dt className="text-[var(--terra-muted)]">Текущий взнос</dt><dd className="text-xl font-semibold tabular-nums">{payoff.baselineMonths} мес.</dd></div>
            <div className="rounded-xl bg-[var(--terra-primary-soft)] p-3"><dt className="text-[var(--terra-muted)]">С доплатой</dt><dd className="text-xl font-semibold tabular-nums">{payoff.withExtraMonths} мес.</dd></div>
          </dl>:<p role="status" className="text-sm text-[var(--terra-muted)]">Для оценки нужен положительный ежемесячный взнос и остаток долга.</p>}
          <p className="text-xs text-[var(--terra-muted)]">Оценка без новых процентов и комиссий. Это не банковский график. Экономия процентов не рассчитывается, данные бюджета не меняются.</p></>}
          <button type="button" onClick={()=>setShowEarlyRepaymentCalc(false)} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY+' w-full'}>Понятно</button>
        </section>
      </div>}


    </div>
  );
};

export default DebtSnowball;
