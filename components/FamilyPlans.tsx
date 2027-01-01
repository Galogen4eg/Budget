

import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from 'react';
import {useWarmReducedMotion} from '../hooks/useWarmFeedback';
import {shiftCalendarMonth,selectedDayInMonth} from '../utils/calendarMonthNavigation';
import { FamilyEvent, AppSettings, FamilyMember } from '../types';
import EventModal from './EventModal';
import { GoogleGenAI } from "@google/genai";
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { saveFamilyPlanEvent, deleteFamilyPlanEvent, saveFamilyPlanOccurrence } from '../utils/db';
import {capturePlanEdit,type PlanEditSnapshot} from '../utils/warmPlanSnapshot';
import { buildCalendarOccurrences } from '../utils/familyPlanEngine';
import { formatLocalCalendarDate } from '../utils/calendarDates';
import { dueCalendarNotifications, calendarReminderWindow } from '../utils/calendarReminders';
import { calendarNotificationFromDue } from '../utils/localNotificationState';
import FamilyAgendaPanel from './FamilyAgendaPanel';
import { toast } from 'sonner';
import { telegramReminderKey } from '../utils/calendarTelegram';
import { updateTelegramSchedule, disableTelegramSchedule, refreshFamilyTelegramSchedules, getTelegramScheduleStatus } from '../utils/calendarTelegramServer';
import { enableCalendarPush, disableCalendarPush, isCalendarPushRegisteredLocally } from '../utils/calendarPush';
import FamilyPlansMobile from './FamilyPlansMobile';
import FamilyPlansDesktop from './FamilyPlansDesktop';
import './warmPlans.css';
import './solisPlanner.css';
import { filterEventsForCalendarMonth, parseLocalCalendarDate } from '../utils/calendarDates';

interface FamilyPlansProps {
  active?:boolean;
  events: FamilyEvent[];
  setEvents: (events: FamilyEvent[] | ((prev: FamilyEvent[]) => FamilyEvent[])) => void;
  settings: AppSettings;
  members: FamilyMember[];
  onSendToTelegram: (e: FamilyEvent) => Promise<boolean>;
  onDeleteEvent?: (id: string) => Promise<void>;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
  onOpenBudget?: () => void;
  focusEvent?: { id: string; date: string; request: number } | null;
}

const FamilyPlans: React.FC<FamilyPlansProps> = ({ 
  active=true,events,
  setEvents, 
  settings, 
  members, 
  onSendToTelegram, 
  onDeleteEvent,
  onOpenSettings,
  onOpenNotifications,
  onOpenBudget,
  focusEvent
}) => {
  const [currentDate, setCurrentDate] = useState(new Date()); 
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day' | 'list'>('month');
  const [listTab, setListTab] = useState<'upcoming' | 'past'>('upcoming');
  const [filterMemberId,setFilterMemberId]=useState<string>('all');
  useEffect(()=>{
    if(filterMemberId!=='all'&&(filterMemberId==='common'?members.length<2:!members.some(member=>member.id===filterMemberId)))setFilterMemberId('all');
  },[members,filterMemberId]);
  const [isDesktop, setIsDesktop] = useState(() => 
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  
  // Modal & Logic State
  const [activeEvent, setActiveEvent] = useState<{ event: FamilyEvent | null; prefill?: any; snapshot:PlanEditSnapshot;open:boolean;request:number } | null>(null);
  const editorRequest=useRef(0),activeRef=useRef(active);activeRef.current=active;
  const closePlanEditor=(request:number)=>setActiveEvent(previous=>previous?.request===request?{...previous,open:false}:previous);
  const removePlanEditor=(request:number)=>setActiveEvent(previous=>previous?.request===request&&!previous.open?null:previous);
  useLayoutEffect(()=>{if(!active){setActiveEvent(null);conflictSnapshot.current=null;}},[active]);
  const conflictSnapshot=useRef<{a:PlanEditSnapshot;b:PlanEditSnapshot}|null>(null);
  const openPlanEditor=(event?:FamilyEvent|null,prefill?:any)=>{if(!activeRef.current)return;try{setActiveEvent({event:event??null,prefill,snapshot:capturePlanEdit(event,events),open:true,request:++editorRequest.current});}catch(error){toast.error(error instanceof Error?error.message:'Событие недоступно');}};
  const captureConflict=(event:FamilyEvent,other:FamilyEvent)=>{try{conflictSnapshot.current={a:capturePlanEdit(event,events),b:capturePlanEdit(other,events)};return true;}catch(error){toast.error(error instanceof Error?error.message:'Событие недоступно');return false;}};
  const [isListening, setIsListening] = useState(false);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const recognitionRef = useRef<any>(null);
  const { familyId, user } = useAuth();
  const calendarScope=JSON.stringify([familyId,user?.uid]);
  const calendarScopeRef=useRef(calendarScope);calendarScopeRef.current=calendarScope;
  useEffect(()=>{setActiveEvent(null);conflictSnapshot.current=null;},[familyId,user?.uid]);
  const { familyCalendarReady,workspaceConfirmed,settingsReady, setNotifications, dismissedNotificationIds,beginWorkspaceMutation } = useData();
  const [telegramStatusKey,setTelegramStatusKey]=useState<string|null>(null);
  const [telegramStatusAttempt,setTelegramStatusAttempt]=useState(0);
  const [telegramStatusFailed,setTelegramStatusFailed]=useState(false);
  const telegramScopeRef=useRef<string|null>(null);
  const [remindersEnabled,setRemindersEnabled]=useState(false);
  const [pushEnabled,setPushEnabled]=useState(false);
  const [telegramRemindersEnabled,setTelegramRemindersEnabled]=useState(false);
  const telegramSyncRef=useRef(false);
  const telegramPendingRef=useRef<null|(()=>Promise<void>)>(null);

  const apiKey = settings.geminiApiKey?.trim() || '';

  // Responsive Check
  useEffect(() => {
    const checkDesktop = () => setIsDesktop(window.innerWidth >= 1024); // lg breakpoint
    checkDesktop();
    window.addEventListener('resize', checkDesktop);
    return () => window.removeEventListener('resize', checkDesktop);
  }, []);

  const consumedFocus=useRef<number|null>(null);
  useEffect(()=>{
    if(!active||!focusEvent||consumedFocus.current===focusEvent.request)return;
    const candidates=buildCalendarOccurrences(events,focusEvent.date,focusEvent.date);
    const found=candidates.find(event=>event.id===focusEvent.id||event.seriesId===focusEvent.id);
    if(!found)return;
    const date=parseLocalCalendarDate(focusEvent.date);
    if(date){setCurrentDate(date);setSelectedDate(date);}
    consumedFocus.current=focusEvent.request;openPlanEditor(found);
  },[focusEvent?.request,active]);

  // --- Voice Logic ---
  const getLocalDateString = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const processVoiceWithGemini = async (text: string) => {
    if (!apiKey) {
        toast.error('API Key не настроен в настройках приложения');
        return;
    }
    
    setIsProcessingVoice(true);
    try {
      const ai = new GoogleGenAI({ apiKey });
      const todayStr = getLocalDateString(new Date());
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: `Today is ${todayStr}. Parse this event: "${text}". JSON ONLY: { "title": string, "date": "YYYY-MM-DD", "time": "HH:MM" }.`,
        config: { responseMimeType: "application/json" }
      });

      let responseText = response.text || "{}";
      const data = JSON.parse(responseText);

      if (data.title) {
          openPlanEditor(null,{ title: data.title, date: data.date || todayStr, time: data.time || '12:00' });
          toast.success('Событие распознано!');
      } else {
          toast.error('Не удалось понять детали');
      }
    } catch (err) {
      console.error(err);
      toast.error('Ошибка AI');
    } finally {
      setIsProcessingVoice(false);
    }
  };

  const startListening = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast.error('Голосовой ввод не поддерживается'); return; }
    
    if (isListening) { recognitionRef.current?.stop(); setIsListening(false); return; }

    try {
        const r = new SR();
        recognitionRef.current = r; r.lang = 'ru-RU';
        r.onstart = () => setIsListening(true);
        r.onend = () => { if (!isProcessingVoice) setIsListening(false); };
        r.onresult = (e: any) => {
            const transcript = e.results[0][0].transcript;
            if (transcript) processVoiceWithGemini(transcript);
        };
        r.start();
    } catch (e) { toast.error('Ошибка микрофона'); }
  };

  // Recurring instances are view-only projections of saved family events.
  const visibleEvents = useMemo(() => {
    const first=new Date(currentDate.getFullYear(),currentDate.getMonth()-1,1);
    const last=new Date(currentDate.getFullYear(),currentDate.getMonth()+3,0);
    return buildCalendarOccurrences(events,formatLocalCalendarDate(first),formatLocalCalendarDate(last));
  },[events,currentDate]);

  const ownProfileId = members.find(member=>member.userId && member.userId===user?.uid)?.id;
  const reminderKey=`budget:foreground-reminders:${familyId||'none'}:${user?.uid||'none'}`;
  useEffect(()=>{
    setRemindersEnabled(localStorage.getItem(reminderKey)==='enabled');
    setPushEnabled(user?.uid ? isCalendarPushRegisteredLocally(user.uid) : false);
  },[reminderKey]);

  const telegramChatId=settings.telegramChatId?.trim()||'';
  const telegramConfigured=Boolean(settings.telegramBotToken?.trim()&&telegramChatId);
  const telegramKey=telegramReminderKey(familyId||'none',user?.uid||'none',telegramChatId||'none');
  telegramScopeRef.current=familyId&&user?.uid?telegramKey:null;
  useEffect(()=>{
    setTelegramStatusKey(null);setTelegramRemindersEnabled(false);setTelegramStatusFailed(false);
    if(!user?.uid||!familyId||!workspaceConfirmed.plans||!settingsReady)return;
    let cancelled=false;
    void getTelegramScheduleStatus().then(status=>{
      if(cancelled)return;
      setTelegramRemindersEnabled(status.enabled);setTelegramStatusKey(telegramKey);
      if(status.enabled)localStorage.setItem(telegramKey,'enabled');
      else localStorage.removeItem(telegramKey);
    }).catch(error=>{
      if(!cancelled){setTelegramStatusFailed(true);console.warn('Telegram schedule status unavailable',error);}
    });
    return ()=>{cancelled=true;};
  },[familyId,user?.uid,telegramKey,workspaceConfirmed.plans,settingsReady,telegramStatusAttempt]);

  const toggleTelegramReminders=async()=>{
    if(!familyCalendarReady||telegramStatusKey!==telegramKey){
      if(telegramStatusFailed&&familyCalendarReady){setTelegramStatusAttempt(n=>n+1);toast.info('Повторно проверяем статус Telegram.');}
      else toast.info('Дождитесь загрузки семейных событий и статуса Telegram.');
      return;
    }
    if(telegramRemindersEnabled){
      try{
        await disableTelegramSchedule();
        localStorage.removeItem(telegramKey);
        setTelegramRemindersEnabled(false);
        toast.info('Фоновые напоминания Telegram отключены.');
      }catch(error){
        toast.error(error instanceof Error?error.message:'Не удалось отключить расписание');
      }
      return;
    }
    if(!telegramConfigured){
      toast.error('Сначала настройте Telegram-бота и Chat ID.');
      onOpenSettings?.();
      return;
    }
    if(!familyId||!user?.uid)return;
    try{
      await updateTelegramSchedule({familyId,events,members,settings});
      localStorage.setItem(telegramKey,'enabled');
      setTelegramRemindersEnabled(true);
      toast.success('Напоминания Telegram сохранены на сервере, Budget можно закрывать.');
    }catch(error){
      toast.error(error instanceof Error?error.message:'Не удалось создать расписание');
    }
  };

  const lastTelegramSnapshot=useRef<string|null>(null);
  useEffect(()=>{
    if(!familyId||!user?.uid||!familyCalendarReady||telegramStatusKey!==telegramKey)return;
    const signature=JSON.stringify([telegramKey,telegramRemindersEnabled,telegramConfigured,events,members,settings.telegramBotToken,settings.telegramChatId]);
    if(lastTelegramSnapshot.current===signature)return;
    // A second family member can edit shared plans while the first is offline.
    // Send a snapshot only when Firestore data changes; do not poll.
    const timer=window.setTimeout(()=>{
      lastTelegramSnapshot.current=signature;
      telegramPendingRef.current=()=>{
        if(telegramScopeRef.current!==telegramKey)return Promise.resolve();
        return telegramRemindersEnabled&&telegramConfigured
          ?updateTelegramSchedule({familyId,events,members,settings})
          :refreshFamilyTelegramSchedules({familyId,events,members,settings});
      };
      if(telegramSyncRef.current)return;
      const drain=async()=>{
        telegramSyncRef.current=true;
        try{
          while(telegramPendingRef.current){
            const send=telegramPendingRef.current;
            telegramPendingRef.current=null;
            try{await send();}
            catch(error){console.warn('Telegram schedule synchronization failed',error);}
          }
        }finally{telegramSyncRef.current=false;}
      };
      void drain();
    },1200);
    return ()=>window.clearTimeout(timer);
  },[familyCalendarReady,telegramStatusKey,telegramRemindersEnabled,telegramConfigured,telegramKey,familyId,user?.uid,events,members,
    settings.telegramBotToken,settings.telegramChatId]);

  const enableReminders=async()=>{
    if(remindersEnabled){
      if(user?.uid){
        try{await disableCalendarPush(user.uid);setPushEnabled(false);}
        catch(error){toast.error('Не удалось отключить фоновые push на сервере. Проверьте подключение и повторите.');return;}
      }
      localStorage.removeItem(reminderKey);
      setRemindersEnabled(false);
      toast.info('Локальные напоминания отключены.');
      return;
    }
    if(typeof Notification!=='undefined'&&Notification.permission==='default'){
      try{await Notification.requestPermission();}catch(error){console.warn('Notification permission unavailable',error);}
    }
    localStorage.setItem(reminderKey,'enabled');
    setRemindersEnabled(true);
    if(!user?.uid) {
      toast.info('Напоминания включены при открытом Budget.');
      return;
    }
    try{
      const result=await enableCalendarPush(user.uid);
      setPushEnabled(result==='enabled');
      if(result==='enabled')toast.success('Фоновые push подключены на этом устройстве.');
      else if(result==='not-configured')toast.info('Локальные напоминания включены. Для push нужен VAPID-ключ Firebase.');
      else toast.info('Локальные напоминания включены. Фоновые push недоступны в этом браузере или запрещены.');
    }catch(error){
      console.warn('FCM device registration failed',error);
      toast.error('Локальные напоминания работают, но регистрацию push не удалось завершить.');
    }
  };

  useEffect(()=>{
    if(!remindersEnabled||pushEnabled||!familyId||!user)return;
    // The expanded occurrence set depends on events and the local date window,
    // not on each 30-second clock tick. The effect resets on dependency changes.
    let occurrenceCache:{from:string;to:string;items:FamilyEvent[]}|null=null;
    const tick=()=>{
      const now=new Date();
      // Browser timers can pause while the tab is in the background. Resume from
      // the last check, but avoid replaying notifications older than one hour.
      const checkedKey=`${reminderKey}:last-checked`;
      const previous=Number(localStorage.getItem(checkedKey));
      const since=Number.isFinite(previous)&&previous>0&&previous<=now.getTime()
        ?new Date(Math.max(previous,now.getTime()-3600000))
        :new Date(now.getTime()-120000);
      const range=calendarReminderWindow(now,since);
      if(!occurrenceCache||occurrenceCache.from!==range.from||occurrenceCache.to!==range.to){
        occurrenceCache={...range,items:buildCalendarOccurrences(events,range.from,range.to)};
      }
      const future=occurrenceCache.items;
      const due=dueCalendarNotifications(future,now,ownProfileId,since);
      localStorage.setItem(checkedKey,String(now.getTime()));
      const key=`${reminderKey}:seen`;
      let seen:string[]=[];
      try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))seen=saved;}catch{}
      const newItems=due.filter(item=>!seen.includes(item.id));
      if(newItems.length===0)return;
      const calendarItems=newItems.map(entry=>calendarNotificationFromDue(entry,now.toISOString()));
      setNotifications(previous=>[...calendarItems.filter(item=>!previous.some(old=>old.id===item.id)&&!dismissedNotificationIds.includes(item.id)),...previous]);
      for(const entry of newItems){
        try{
          if(typeof Notification!=='undefined'&&Notification.permission==='granted'){
            new Notification('Budget: напоминание',{body:entry.title,tag:entry.id});
          }else toast.info('Напоминание: '+entry.title);
        }catch{toast.info('Напоминание: '+entry.title);}
      }
      localStorage.setItem(key,JSON.stringify([...seen,...newItems.map(item=>item.id)].slice(-250)));
    };
    tick();
    const interval=window.setInterval(tick,30000);
    const onFocus=()=>tick();
    window.addEventListener('focus',onFocus);
    return ()=>{window.clearInterval(interval);window.removeEventListener('focus',onFocus);};
  },[events,remindersEnabled,pushEnabled,familyId,user?.uid,ownProfileId,reminderKey,setNotifications,dismissedNotificationIds]);

  // --- Calendar Data ---
  const calendarData = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const offset = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();
    
    const prevDays = Array.from({ length: offset }, (_, i) => ({
      day: daysInPrevMonth - offset + i + 1,
      month: month === 0 ? 11 : month - 1,
      year: month === 0 ? year - 1 : year,
      current: false
    }));
    
    const currentDays = Array.from({ length: daysInMonth }, (_, i) => ({
      day: i + 1,
      month,
      year,
      current: true
    }));
    
    const totalSlots = Math.ceil((prevDays.length + currentDays.length)/7)*7;
    const nextDaysCount = totalSlots - prevDays.length - currentDays.length;
    const nextDays = Array.from({ length: nextDaysCount }, (_, i) => ({
      day: i + 1,
      month: month === 11 ? 0 : month + 1,
      year: month === 11 ? year + 1 : year,
      current: false
    }));

    return [...prevDays, ...currentDays, ...nextDays];
  }, [currentDate]);

  // --- Filtered Data ---
  const getEventsForDate = (d: Date) => {
      const dateStr = getLocalDateString(d);
      return visibleEvents.filter(e => e.date === dateStr);
  };

  const selectedDayEvents = useMemo(() => {
      const dayEvents = getEventsForDate(selectedDate);
      // Sort events by time ascending (08:00 before 12:00)
      return dayEvents.sort((a, b) => (a.time || '00:00').localeCompare(b.time || '00:00'));
  }, [selectedDate, visibleEvents]);

  const filteredListEvents = useMemo(
    () => filterEventsForCalendarMonth(visibleEvents, currentDate, listTab),
    [visibleEvents, listTab, currentDate]
  );

  const groupedListEvents = useMemo(() => {
    return filteredListEvents.reduce((groups, event) => {
        const d = parseLocalCalendarDate(event.date);
        const dateKey = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
        if (!groups[dateKey]) groups[dateKey] = [];
        groups[dateKey].push(event);
        return groups;
    }, {} as Record<string, FamilyEvent[]>);
  }, [filteredListEvents]);

  // --- Actions ---
  const handleSaveEvent=async (next:FamilyEvent)=>{
    const initiatingScope=calendarScopeRef.current;
    if(!familyId)throw new Error('Семейный аккаунт недоступен');
    const stillCurrent=beginWorkspaceMutation('plans');
    const expected=activeEvent?.snapshot.record??null;
    if(next.seriesId){
      if(!expected||expected.id!==next.seriesId)throw new Error('Повторяющаяся серия недоступна');
      await saveFamilyPlanOccurrence(familyId,expected,next.occurrenceDate||next.date,next);
    }else{
      if(expected&&expected.id!==next.id)throw new Error('Выбранная запись изменилась');
      await saveFamilyPlanEvent(familyId,next,expected);
    }
    if(!stillCurrent()||calendarScopeRef.current!==initiatingScope)throw new Error('Сеанс календаря изменился. Сохранение подтверждено в предыдущем сеансе. Проверьте обновлённый календарь.');
    if(activeEvent)closePlanEditor(activeEvent.request);
    toast.success('План сохранён');
    if(settings.autoSendEventsToTelegram)void onSendToTelegram(next);
  };

  const handleDeleteEvent=async (id:string,scope:'single'|'series'='series')=>{
    const initiatingScope=calendarScopeRef.current;
    if(!familyId)throw new Error('Семейный аккаунт недоступен');
    const stillCurrent=beginWorkspaceMutation('plans');
    const source=activeEvent?.snapshot.source,expected=activeEvent?.snapshot.record;
    const parentId=source?.seriesId||source?.id;
    if(source&&(source.seriesId||source.recurrence&&source.recurrence!=='none')&&scope==='single'&&parentId){
      if(!expected||expected.id!==parentId)throw new Error('Серия уже удалена');
      await saveFamilyPlanOccurrence(familyId,expected,source.occurrenceDate||source.date,null);
    }else{
      if(!expected||expected.id!==(scope==='series'&&parentId?parentId:id))throw new Error('Событие уже удалено');
      await deleteFamilyPlanEvent(familyId,expected.id,expected);
    }
    if(!stillCurrent()||calendarScopeRef.current!==initiatingScope)throw new Error('Сеанс календаря изменился. Удаление подтверждено в предыдущем сеансе. Проверьте обновлённый календарь.');
    if(activeEvent)closePlanEditor(activeEvent.request);
    toast.success('Событие удалено');
  };

  const handleUpdateEvent=async (next:FamilyEvent)=>{
    if(!familyId)throw new Error('Семейный аккаунт недоступен');
    const stillCurrent=beginWorkspaceMutation('plans');
    const pair=conflictSnapshot.current,snapshot=pair?.a;
    if(pair?.b.source)capturePlanEdit(pair.b.source,events);
    if(!snapshot?.record||!snapshot.source||snapshot.source.id!==next.id)throw new Error('Событие изменилось. Откройте конфликт заново.');
    const parent=snapshot.record;
    if(next.seriesId||snapshot.source.recurrence&&snapshot.source.recurrence!=='none'){
      const sourceDate=snapshot.source.occurrenceDate||snapshot.source.date;
      await saveFamilyPlanOccurrence(familyId,parent,sourceDate,next);
    }else await saveFamilyPlanEvent(familyId,next,parent);
    if(!stillCurrent())throw new Error('Сеанс календаря изменился. Изменение подтверждено в предыдущем сеансе. Проверьте обновлённый календарь.');
    conflictSnapshot.current=null;
  };

  const handleToggleTask=async (task:FamilyEvent)=>{
    if(!familyId)throw new Error('Семейный аккаунт недоступен');
    const stillCurrent=beginWorkspaceMutation('plans');
    const snapshot=capturePlanEdit(task,events),base=snapshot.record;
    if(!base)throw new Error('Задача больше недоступна');
    const updated={...task,completed:!task.completed,completedAt:!task.completed?new Date().toISOString():undefined};
    if(task.seriesId||task.recurrence&&task.recurrence!=='none'){
      await saveFamilyPlanOccurrence(familyId,base,task.occurrenceDate||task.date,updated);
    }else await saveFamilyPlanEvent(familyId,updated,base);
    if(!stillCurrent())throw new Error('Сеанс календаря изменился. Изменение подтверждено в предыдущем сеансе. Проверьте обновлённый календарь.');
  };

  const monthIntent=useRef({currentDate,selectedDate});
  useLayoutEffect(()=>{monthIntent.current={currentDate,selectedDate};},[currentDate,selectedDate]);
  const stepMonth=(direction:number)=>{const previous=monthIntent.current,next=shiftCalendarMonth(previous.currentDate,direction),day=selectedDayInMonth(previous.selectedDate,next);monthIntent.current={currentDate:next,selectedDate:day};setCurrentDate(next);setSelectedDate(day);};
  const calendarRoot=useRef<HTMLDivElement>(null),monthKey=currentDate.getFullYear()*12+currentDate.getMonth(),previousMonth=useRef(monthKey),reduced=useWarmReducedMotion();
  useLayoutEffect(()=>{
    const from=previousMonth.current;previousMonth.current=monthKey;
    if(from===monthKey||!active||reduced||viewMode!=='month'||document.hidden)return;
    const grid=calendarRoot.current?.querySelector<HTMLElement>('[data-testid=plans-month-grid]');if(!grid?.getClientRects().length)return;
    const direction=monthKey>from?14:-14;grid.dataset.solisCalendarDirection=String(direction);
    const animation=grid.animate([{opacity:0,transform:`translateX(${direction}px)`},{opacity:1,transform:'translateX(0px)'}],{duration:360,easing:'cubic-bezier(.19,1,.22,1)',fill:'none'});
    const finish=()=>{delete grid.dataset.solisCalendarDirection;};animation.addEventListener('finish',finish,{once:true});
    const visibility=()=>{if(document.hidden){animation.cancel();finish();}};document.addEventListener('visibilitychange',visibility);
    return()=>{document.removeEventListener('visibilitychange',visibility);animation.removeEventListener('finish',finish);animation.cancel();finish();};
  },[monthKey,active,reduced,viewMode]);
  const commonProps = {
      active,stepMonth,
      events:visibleEvents,
      filterMemberId,setFilterMemberId,
      members,
      settings,
      currentDate,
      setCurrentDate,
      selectedDate,
      setSelectedDate: (date: Date) => {
        setSelectedDate(date);
        if(date.getFullYear()!==currentDate.getFullYear() || date.getMonth()!==currentDate.getMonth()){
          setCurrentDate(new Date(date.getFullYear(),date.getMonth(),1));
        }
      },
      viewMode,
      setViewMode,
      listTab,
      setListTab,
      calendarData,
      selectedDayEvents,
      onOpenEvent: openPlanEditor,
      onCaptureConflict:captureConflict,
      isListening,
      isProcessingVoice,
      startListening,
      onSendToTelegram,
      onUpdateEvent: handleUpdateEvent,
      onOpenSettings,
      onOpenNotifications
  };

  return (
    <div ref={calendarRoot} data-solis-home-view="calendar" className="flex h-full min-h-0 w-full flex-col overflow-y-auto overscroll-y-contain touch-pan-y" data-testid="plans-scroll-container" data-warm-plans="true">
        <div className="flex-none min-w-0">
        {isDesktop ? (
            <FamilyPlansDesktop 
                {...commonProps} 
                beforeContent={<FamilyAgendaPanel active={active} events={events} members={members}
        onOpenEvent={openPlanEditor}
        onToggleTask={handleToggleTask}
        onEnableReminders={()=>void enableReminders()}
        remindersEnabled={remindersEnabled}
        pushEnabled={pushEnabled}
        telegramRemindersEnabled={telegramRemindersEnabled}
        telegramConfigured={telegramConfigured}
        onToggleTelegramReminders={toggleTelegramReminders}/>}
            />
        ) : (
            <FamilyPlansMobile 
                {...commonProps}
                groupedListEvents={groupedListEvents}
                beforeContent={<FamilyAgendaPanel active={active} events={events} members={members}
        onOpenEvent={openPlanEditor}
        onToggleTask={handleToggleTask}
        onEnableReminders={()=>void enableReminders()}
        remindersEnabled={remindersEnabled}
        pushEnabled={pushEnabled}
        telegramRemindersEnabled={telegramRemindersEnabled}
        telegramConfigured={telegramConfigured}
        onToggleTelegramReminders={toggleTelegramReminders}/>}
            />
        )}
        </div>



            {active&&activeEvent && (
            <EventModal key={activeEvent.request} open={activeEvent.open} onExited={()=>removePlanEditor(activeEvent.request)}
                event={activeEvent.event} 
                prefill={activeEvent.prefill} 
                members={members} 
                onClose={() => closePlanEditor(activeEvent.request)}
                onSave={handleSaveEvent} 
                onDelete={handleDeleteEvent}
                onSendToTelegram={onSendToTelegram} 
                templates={events.filter(ev => ev.isTemplate)} 
                settings={settings}
                allEvents={events} // Pass all events for conflict detection
            />
            )}
    </div>
  );
};

export default FamilyPlans;