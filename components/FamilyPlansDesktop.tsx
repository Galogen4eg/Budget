import './solisHomeControlPress.css';
import { TerraEmptyState } from './TerraEmptyState';
import {TerraPeriodStepButton} from './TerraPeriodControls';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  ChevronLeft, ChevronRight, Plus, 
  Mic, Loader2, CheckSquare, Square,
  Edit3, Dumbbell, Sparkle, Car, Film, Coffee,
  RefreshCw, Plane, Home, ShoppingBag, Heart,
  CheckCircle2, Sparkles, History, Clock, Send,
  AlertTriangle, Users
} from 'lucide-react';
import { FamilyEvent, AppSettings, FamilyMember, ChecklistItem } from '../types';
import { findEventConflicts } from '../utils/eventConflicts';
import { parseLocalCalendarDate, calendarEndTime, filterEventsForCalendarMonth, matchesCalendarMember, calendarViewPeriod, formatCalendarWeekRange, formatCalendarMonthTitle, upcomingCalendarEvents, calendarEventCountLabel } from '../utils/calendarDates';
import { ConflictResolverModal } from './ConflictResolverModal';
import { FILTER_RAIL, FILTER_CHIP, FILTER_CHIP_ACTIVE, FILTER_CHIP_IDLE, SURFACE_CARD } from './filterUiTokens';

interface FamilyPlansDesktopProps {
  active?:boolean;stepMonth:(direction:number)=>void;
  events: FamilyEvent[];
  members: FamilyMember[];
  settings: AppSettings;
  
  currentDate: Date;
  setCurrentDate: (d: Date) => void;
  filterMemberId:string;
  setFilterMemberId:(value:string)=>void;
  selectedDate: Date;
  setSelectedDate: (d: Date) => void;
  
  viewMode: 'month' | 'week' | 'day' | 'list';
  setViewMode: (m: 'month' | 'week' | 'day' | 'list') => void;
  listTab: 'upcoming' | 'past';
  setListTab: (t: 'upcoming' | 'past') => void;
  
  calendarData: any[];
  selectedDayEvents: FamilyEvent[];
  
  onOpenEvent: (event?: FamilyEvent | null, prefill?: any) => void;
  onSendToTelegram: (e: FamilyEvent) => Promise<boolean>;
  onUpdateEvent?: (e: FamilyEvent) => Promise<void>;
  onCaptureConflict?:(e:FamilyEvent,other:FamilyEvent)=>boolean;
  
  isListening: boolean;
  isProcessingVoice: boolean;
  startListening: () => void;
  beforeContent?:React.ReactNode;
}

const WEEK_DAYS = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];

export const FamilyPlansDesktop: React.FC<FamilyPlansDesktopProps> = ({
  active=true,stepMonth,events,
  members,
  settings,
  currentDate, setCurrentDate,
  selectedDate, setSelectedDate,
  filterMemberId,setFilterMemberId,
  viewMode, setViewMode,
  listTab, setListTab,
  calendarData, selectedDayEvents,
  onOpenEvent, onSendToTelegram, onUpdateEvent,onCaptureConflict,
  isListening, isProcessingVoice, startListening,beforeContent
}) => {
  const [isConflictResolverOpen, setIsConflictResolverOpen] = useState(false);
  const [selectedConflictPair, setSelectedConflictPair] = useState<{ eventA: FamilyEvent; eventB: FamilyEvent } | null>(null);
  useEffect(()=>{if(!active){setIsConflictResolverOpen(false);setSelectedConflictPair(null);}},[active]);

  const visiblePeriod=useMemo(()=>calendarViewPeriod(currentDate,selectedDate,viewMode),[currentDate,selectedDate,viewMode]);
  const periodEvents=useMemo(()=>events.filter(e=>e.date>=visiblePeriod.from&&e.date<=visiblePeriod.to),[events,visiblePeriod]);
  const { conflictingEventIds, conflictPairs } = useMemo(() => {
    return findEventConflicts(events,visiblePeriod);
  }, [events,visiblePeriod]);

  const hasPeriodConflicts=conflictPairs.length>0;

  const monthName = formatCalendarMonthTitle(currentDate);
  const daysInCurrentMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();

  const getLocalDateString = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const changeDate=stepMonth;

  // Week calculation helpers
  const getMondayDate = (d: Date): Date => {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    date.setDate(diff);
    date.setHours(0, 0, 0, 0);
    return date;
  };

  const currentWeekDays = useMemo(() => {
    const monday = getMondayDate(selectedDate);
    return Array.from({ length: 7 }, (_, i) => {
      const dayDate = new Date(monday);
      dayDate.setDate(monday.getDate() + i);
      return dayDate;
    });
  }, [selectedDate]);

  const weekPeriodTitle=useMemo(()=>currentWeekDays.length?formatCalendarWeekRange(currentWeekDays[0],currentWeekDays[6],true):'', [currentWeekDays]);

  const changeDay = (increment: number) => {
    const nextDate=new Date(selectedDate);
    nextDate.setDate(nextDate.getDate()+increment);
    setSelectedDate(nextDate);
    setCurrentDate(new Date(nextDate.getFullYear(),nextDate.getMonth(),1));
  };
  const changeWeek = (increment: number) => {
    const newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + increment * 7);
    setSelectedDate(newDate);
    if (newDate.getMonth() !== currentDate.getMonth() || newDate.getFullYear() !== currentDate.getFullYear()) {
      setCurrentDate(new Date(newDate.getFullYear(), newDate.getMonth(), 1));
    }
  };

  const resetToCurrentWeek = () => {
    const now = new Date();
    setSelectedDate(now);
    setCurrentDate(new Date(now.getFullYear(), now.getMonth(), 1));
  };

  const isSelectedWeekCurrent = useMemo(() => {
    const todayMonday = getMondayDate(new Date());
    const selMonday = getMondayDate(selectedDate);
    return getLocalDateString(todayMonday) === getLocalDateString(selMonday);
  }, [selectedDate]);

  const memberIds = useMemo(()=>members.map(member=>member.id),[members]);
  const matchesMember = (event:FamilyEvent) => matchesCalendarMember(event,filterMemberId,memberIds);
  const filteredDayEvents = selectedDayEvents.filter(matchesMember);
  // Schedule filtered events within current selected month
  const currentMonthEvents = useMemo(() => {
    const targetYear = currentDate.getFullYear();
    const targetMonth = currentDate.getMonth();

    return events.filter(e => {
      const [y, m] = (e.date || '').split('-').map(Number);
      return y === targetYear && (m - 1) === targetMonth && matchesMember(e);
    });
  }, [events, currentDate, filterMemberId, memberIds]);

  const scheduleUpcomingEvents = filterEventsForCalendarMonth(currentMonthEvents,currentDate,'upcoming');
  const schedulePastEvents = filterEventsForCalendarMonth(currentMonthEvents,currentDate,'past');

  // Show the next six actual upcoming events from the loaded calendar window.
  const upcomingEvents = upcomingCalendarEvents(events.filter(matchesMember)).filter(e=>e.date!==getLocalDateString(selectedDate)).slice(0,6);

  const getEventCategoryMeta = (title: string, member?: FamilyMember) => {
    const lower = title.toLowerCase();
    if (lower.includes('бег') || lower.includes('спорт') || lower.includes('пробежк') || lower.includes('тренировк') || lower.includes('зал')) {
      return {
        icon: <Dumbbell size={15} />,
        bg: 'bg-[#FEF3EB] dark:bg-amber-950/30',
        text: 'text-[#D97763] dark:text-amber-400',
        categoryName: 'Здоровье'
      };
    }
    if (lower.includes('уборк') || lower.includes('клининг') || lower.includes('дом') || lower.includes('стирк')) {
      return {
        icon: <Home size={15} />,
        bg: 'bg-[#E8F2EC] dark:bg-emerald-950/30',
        text: 'text-[#3A7E64] dark:text-emerald-400',
        categoryName: 'Дом'
      };
    }
    if (lower.includes('аэропорт') || lower.includes('поездк') || lower.includes('сочи') || lower.includes('билет') || lower.includes('самолет')) {
      return {
        icon: <Plane size={15} />,
        bg: 'bg-[#FDF0EC] dark:bg-red-950/30',
        text: 'text-[#D97763] dark:text-rose-400',
        categoryName: 'Поездка'
      };
    }
    if (lower.includes('машин') || lower.includes('то ') || lower.includes('авто') || lower.includes('фильтр') || lower.includes('сто')) {
      return {
        icon: <Car size={15} />,
        bg: 'bg-[#FEF6E8] dark:bg-yellow-950/30',
        text: 'text-[#E5A642] dark:text-yellow-400',
        categoryName: 'Авто'
      };
    }
    if (lower.includes('кино') || lower.includes('театр') || lower.includes('фильм') || lower.includes('спектакл')) {
      return {
        icon: <Film size={15} />,
        bg: 'bg-[#E8F2EC] dark:bg-emerald-950/30',
        text: 'text-[#3A7E64] dark:text-emerald-400',
        categoryName: 'Культура'
      };
    }
    if (lower.includes('магаз') || lower.includes('покупк') || lower.includes('шкаф') || lower.includes('доставк') || lower.includes('ozon')) {
      return {
        icon: <ShoppingBag size={15} />,
        bg: 'bg-[#FEF3EB] dark:bg-amber-950/30',
        text: 'text-[#D97763] dark:text-amber-400',
        categoryName: 'Покупки'
      };
    }
    return {
      icon: <Coffee size={15} />,
      bg: 'bg-[var(--terra-surface)] dark:bg-white/5',
      text: 'text-stone-600 dark:text-stone-300',
      categoryName: 'Личное'
    };
  };

  // Color theme generator for event chips based on participant member color
  const getEventBadgeStyle = (evt: FamilyEvent) => {
    const assignedMembers = members.filter(m => evt.memberIds?.includes(m.id));

    if (assignedMembers.length === 1) {
      const m = assignedMembers[0];
      const mColor = m.color || '#4A7C59';
      return {
        badgeBg: 'bg-white/80 dark:bg-white/10',
        badgeText: 'text-stone-800 dark:text-stone-100',
        borderColor: mColor,
        dotColor: mColor,
        memberName: m.name,
        color: mColor
      };
    }

    const memberName = assignedMembers.length > 1 
      ? assignedMembers.map(m => m.name).join(', ') 
      : 'Вся семья';

    return {
      badgeBg: 'bg-[#E8F2EC] dark:bg-emerald-950/30',
      badgeText: 'text-[#244E38] dark:text-emerald-300',
      borderColor: '#3A7E64',
      dotColor: '#3A7E64',
      memberName,
      color: '#3A7E64'
    };
  };

  const getDayHeaderBadge = (dayEvents: FamilyEvent[], _isWeekend: boolean) => {
    return dayEvents.length>0?<span aria-hidden="true" className="flex items-center gap-1 text-xs tabular-nums text-[var(--terra-muted)]"><span className="solis-calendar-dots">{dayEvents.slice(0,3).map(e=><i key={e.id} data-kind={conflictingEventIds.has(e.id)?'conflict':e.recurrence&&e.recurrence!=='none'?'recurring':'once'}/>)}</span>{dayEvents.length}</span>:null;
  };
  const inspectorScrollRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(inspectorScrollRef.current)inspectorScrollRef.current.scrollTop=0;},[selectedDate.getTime(),filterMemberId]);
  const openSelectedDay=(date:Date)=>{
    setSelectedDate(date);
    requestAnimationFrame(()=>{
      const target=document.getElementById('plans-selected-day-desktop');
      target?.scrollIntoView({block:'nearest',behavior:'auto'});
      target?.focus({preventScroll:true});
    });
  };

  return (
    <div data-plans-revision="p2" data-plans-view={viewMode} className="terra-plans-desktop grid items-start min-w-0 w-full bg-[var(--terra-canvas)] text-[var(--terra-ink)] font-body">
      <header className="terra-plans-header">
        <div className="terra-plans-heading flex items-center justify-between gap-2 min-w-0">
          <h1 className="font-headline text-xl font-bold">Календарь</h1>
          <div className="flex items-center gap-1">
            <details className="terra-plans-menu">
              <summary aria-label="Дополнительные действия календаря" className="terra-plans-menu-trigger">•••</summary>
              <div className="terra-plans-menu-content">
                <button type="button" onClick={startListening} aria-label="Голосовой ввод события" aria-pressed={isListening} className="min-h-[44px] flex items-center gap-2 text-sm text-left px-2">
                  {isProcessingVoice?<Loader2 size={16} className="animate-spin"/>:<Mic size={16}/>} Голосовой ввод
                </button>
              </div>
            </details>
            <button type="button" data-solis-add-event-press onClick={()=>onOpenEvent(null,{date:getLocalDateString(selectedDate)})} aria-label="Добавить событие" className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl bg-[var(--terra-primary-solid)] text-[var(--terra-on-primary)] text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"><Plus size={18}/>Событие</button>
          </div>
        </div>
        <div data-testid="plans-period-toolbar" className="terra-plans-period-toolbar">
          <div className="terra-plans-period-navigation">
            <TerraPeriodStepButton direction={-1} label={viewMode==='day'?'Предыдущий день':viewMode==='week'?'Предыдущая неделя':'Предыдущий месяц'} onClick={()=>viewMode==='day'?changeDay(-1):viewMode==='week'?changeWeek(-1):changeDate(-1)}/>
            <h2 className="font-headline text-lg font-semibold capitalize min-w-0">{viewMode==='day'?selectedDate.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):viewMode==='week'?weekPeriodTitle:monthName}</h2>
            <TerraPeriodStepButton direction={1} label={viewMode==='day'?'Следующий день':viewMode==='week'?'Следующая неделя':'Следующий месяц'} onClick={()=>viewMode==='day'?changeDay(1):viewMode==='week'?changeWeek(1):changeDate(1)}/>
            <button type="button" className="min-h-[44px] px-2 text-sm font-semibold text-[var(--terra-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]" onClick={resetToCurrentWeek}>Сегодня</button>
          </div>
          <div className="terra-plans-period-filters">
            <select aria-label="Вид календаря" value={viewMode} onChange={e=>{
              const value=e.target.value as typeof viewMode;setViewMode(value);
              if(value==='week'||value==='day')setCurrentDate(new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1));
              if(value==='list')setListTab('upcoming');
            }} className="terra-plans-select"><option value="month">Месяц</option><option value="week">Неделя</option><option value="day">День</option><option value="list">Расписание</option></select>
            <select aria-label="Участник планов" value={filterMemberId} onChange={e=>setFilterMemberId(e.target.value)} className="terra-plans-select">
              <option value="all">Все ({periodEvents.length})</option>
              {members.map(m=><option key={m.id} value={m.id}>{m.name} ({periodEvents.filter(e=>matchesCalendarMember(e,m.id,memberIds)).length})</option>)}
              {members.length>1&&<option value="common">Общие ({periodEvents.filter(e=>matchesCalendarMember(e,'common',memberIds)).length})</option>}
            </select>
          </div>
        </div>
      </header>
      <main className="terra-plans-calendar-main flex flex-col min-w-0">
        {/* Сетка календаря */}
        <div className={`${SURFACE_CARD} terra-plans-calendar-surface flex flex-col min-h-0`}>
          
          {viewMode === 'month' && (
            <>
              {/* Заголовки дней недели */}
              <div data-testid="plans-weekday-heading" className="grid grid-cols-7 mb-2 px-1 shrink-0">
                {WEEK_DAYS.map((day, idx) => (
                  <div 
                    key={day} 
                    className="text-center text-xs font-semibold uppercase tracking-wider text-[var(--terra-muted)]"
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* Сетка дней (7 колонок, гибкие карточки с мягким скруглением) */}
              <div data-testid="plans-month-grid" className="terra-calendar-desktop-grid grid grid-cols-7 gap-2 min-w-0">
                {calendarData.map((d, i) => {
                  const dateObj = new Date(d.year, d.month, d.day);
                  const dateStr = getLocalDateString(dateObj);
                  const dayEvents: FamilyEvent[] = events.filter((e: FamilyEvent) => e.date === dateStr && matchesMember(e));

                  const isSelected = selectedDate.getDate() === d.day && selectedDate.getMonth() === d.month && selectedDate.getFullYear() === d.year;
                  const isToday = new Date().getDate() === d.day && new Date().getMonth() === d.month && new Date().getFullYear() === d.year;
                  const dayOfWeek = (i % 7);
                  const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;

                  return (
                    <div key={dateStr} data-terra-calendar-day className="terra-calendar-day min-w-0"
                      data-selected={isSelected} data-today={isToday} data-current-month={d.current} data-weekend={isWeekend}>
                      <button type="button" aria-label={`Выбрать дату ${dateStr}`} aria-describedby={`plans-desktop-month-count-${dateStr}`} aria-pressed={isSelected} aria-current={isToday?'date':undefined}
                        onClick={()=>setSelectedDate(new Date(d.year,d.month,d.day))}
                        className="terra-calendar-day-select w-full min-h-[44px] rounded-lg flex flex-wrap items-center justify-between gap-1 px-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] terra-press">
                        <span className={d.current?'text-sm font-semibold':'text-xs font-medium text-[var(--terra-muted)]'}>{d.day}</span>
                        {d.current&&getDayHeaderBadge(dayEvents,isWeekend)}
                        <span id={`plans-desktop-month-count-${dateStr}`} className="sr-only">{calendarEventCountLabel(dayEvents.length)}</span>
                      </button>

                      <div className="terra-plans-cell-preview min-w-0">
                        {dayEvents.length===1&&<button type="button" aria-label={`Открыть событие: ${dayEvents[0].title}, ${dateStr}`} onClick={()=>{setSelectedDate(dateObj);onOpenEvent(dayEvents[0]);}} className="terra-calendar-event terra-plans-event-preview" style={{borderLeftColor:getEventBadgeStyle(dayEvents[0]).borderColor}}>
                          <span className="text-xs tabular-nums">{dayEvents[0].time||'Весь день'}</span><span className="truncate max-w-full">{dayEvents[0].title}</span>
                        </button>}
                        {dayEvents.length>1&&<button type="button" onClick={()=>openSelectedDay(dateObj)} aria-label={`Показать все события на ${dateStr}, ещё ${calendarEventCountLabel(dayEvents.length-1)}`} className="terra-plans-event-preview" style={{borderLeftColor:getEventBadgeStyle(dayEvents[0]).borderColor}}>
                          <span className="truncate max-w-full">{dayEvents[0].title}</span><span className="text-[var(--terra-primary-text)] text-xs">Ещё {dayEvents.length-1}</span>
                        </button>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {viewMode === 'week' && (
            <div className="terra-plans-week-grid grid grid-cols-7 gap-2 min-w-0">
              {currentWeekDays.map((dayDate, i) => {
                const dateStr = getLocalDateString(dayDate);
                const dayEvents = events.filter(e => e.date === dateStr && matchesMember(e));
                const isToday = getLocalDateString(new Date()) === dateStr;
                const isSelected = getLocalDateString(selectedDate) === dateStr;
                const isWeekend = i >= 5;

                return (
                  <div key={dateStr} data-terra-calendar-day className="terra-calendar-day min-w-0"
                    data-selected={isSelected} data-today={isToday} data-current-month={true}>
                    <button type="button" aria-label={`Выбрать дату ${dateStr}`} aria-describedby={`plans-desktop-week-count-${dateStr}`} aria-pressed={isSelected} aria-current={isToday?'date':undefined}
                      onClick={()=>setSelectedDate(dayDate)} className="terra-calendar-day-select w-full min-h-[44px] rounded-lg flex flex-wrap items-center justify-between gap-1 px-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] terra-press">
                      <span className={isWeekend?'text-xs font-semibold':'text-xs text-[var(--terra-muted)]'}>{WEEK_DAYS[i]}</span>
                      <span className="text-sm font-semibold">{dayDate.getDate()}</span>
                      {dayEvents.length>0&&<span aria-hidden="true" className="text-xs tabular-nums text-[var(--terra-muted)]">{dayEvents.length}</span>}
                      <span id={`plans-desktop-week-count-${dateStr}`} className="sr-only">{calendarEventCountLabel(dayEvents.length)}</span>
                    </button>

                    <div className="space-y-2 min-w-0">
                      {dayEvents.map(evt => {
                        const badgeStyle = getEventBadgeStyle(evt);

                        return (
                          <button type="button"
                            key={evt.id}
                            aria-label={`Открыть событие: ${evt.title}, ${dateStr}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(dayDate);
                              onOpenEvent(evt);
                            }} 
                            className={`w-full min-h-[44px] text-left break-words p-2 rounded-xl border-l-2 text-xs space-y-1 focus-visible:ring-2 focus-visible:ring-primary transition-colors cursor-pointer ${badgeStyle.badgeBg} ${badgeStyle.badgeText}`}
                            style={{ borderLeftColor: badgeStyle.borderColor }}
                          >
                            <span className="font-bold text-xs block opacity-90">{evt.time || 'Весь день'}</span>
                            <span className="block font-semibold leading-tight break-words">{evt.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === 'day' && (
            <div className="min-w-0 space-y-3">
              <h2 className="text-lg font-semibold">События дня</h2>
              {filteredDayEvents.map(ev=>(
                <button type="button" key={ev.id} onClick={()=>onOpenEvent(ev)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--terra-border)] dark:border-white/10 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary hover:bg-stone-100 dark:hover:bg-white/5 transition-colors motion-reduce:transition-none">
                  <span className="block text-sm font-semibold break-words">{ev.title}</span>
                  <span className="block text-xs text-stone-500 dark:text-stone-300">{ev.time}{ev.duration ? ' — '+calendarEndTime(ev.time,ev.duration):''}</span>
                </button>
              ))}
              {filteredDayEvents.length===0&&
                <TerraEmptyState compact message="На этот день нет событий."/>}
              <button type="button" data-solis-add-event-press onClick={()=>onOpenEvent(null,{date:getLocalDateString(selectedDate)})}
                className="min-h-[44px] rounded-xl px-4 bg-[#2D5A46] text-white text-sm font-semibold">Добавить событие</button>
            </div>
          )}
          {viewMode === 'list' && (
            <div className="flex flex-col min-w-0 space-y-4">
              {/* Переключатель: Будущие / Прошедшие в рамках текущего месяца */}
              <div className="flex items-center justify-between shrink-0 pb-2 border-b border-stone-200/60 dark:border-white/10">
                <div className="inline-flex bg-[var(--terra-soft)] dark:bg-white/10 p-1 rounded-2xl gap-1">
                  <button
                    type="button"
                    onClick={() => setListTab('upcoming')}
                    aria-pressed={listTab === 'upcoming'}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                      listTab === 'upcoming'
                        ? 'bg-white dark:bg-[var(--terra-soft)] text-[var(--terra-primary)] dark:text-emerald-300 shadow-sm'
                        : FILTER_CHIP_IDLE
                    }`}
                  >
                    <Sparkles size={14} />
                    <span>Будущие</span>
                    <span className={`text-xs px-1.5 py-0.2 rounded-full font-bold ${
                      listTab === 'upcoming' ? 'bg-[#2D5A46]/15 text-[var(--terra-primary)] dark:text-emerald-300' : 'bg-black/5 dark:bg-white/10'
                    }`}>
                      {scheduleUpcomingEvents.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setListTab('past')}
                    aria-pressed={listTab === 'past'}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                      listTab === 'past'
                        ? 'bg-white dark:bg-[var(--terra-soft)] text-[var(--terra-primary)] dark:text-emerald-300 shadow-sm'
                        : FILTER_CHIP_IDLE
                    }`}
                  >
                    <History size={14} />
                    <span>Прошедшие</span>
                    <span className={`text-xs px-1.5 py-0.2 rounded-full font-bold ${
                      listTab === 'past' ? 'bg-[#2D5A46]/15 text-[var(--terra-primary)] dark:text-emerald-300' : 'bg-black/5 dark:bg-white/10'
                    }`}>
                      {schedulePastEvents.length}
                    </span>
                  </button>
                </div>

                <div className="text-xs font-semibold text-stone-500">
                  {listTab === 'upcoming' ? 'Предстоящие события' : 'Прошедшие события'} за {monthName}
                </div>
              </div>

              {/* Список событий */}
              <div className="divide-y divide-[var(--terra-border)] min-w-0">
                {(listTab === 'upcoming' ? scheduleUpcomingEvents : schedulePastEvents).length > 0 ? (
                  (listTab === 'upcoming' ? scheduleUpcomingEvents : schedulePastEvents).map(evt => {
                    const badgeStyle = getEventBadgeStyle(evt);
                    const dateObj = parseLocalCalendarDate(evt.date);
                    const formattedDate = dateObj.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' });

                    return (
                      <div 
                        key={evt.id}
                        onClick={() => {
                          setSelectedDate(parseLocalCalendarDate(evt.date));
                          onOpenEvent(evt);
                        }}
                        className="py-3 px-1 flex items-center justify-between gap-2 cursor-pointer group hover:bg-[var(--terra-soft)] transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[var(--terra-surface)] flex flex-col items-center justify-center border border-[var(--terra-border)] dark:border-white/10 shrink-0 shadow-2xs">
                            <span className="text-xs font-bold text-stone-400 uppercase leading-none">
                              {dateObj.toLocaleDateString('ru-RU', { weekday: 'short' })}
                            </span>
                            <span className="text-base font-extrabold text-stone-900 dark:text-white mt-0.5 leading-none">
                              {dateObj.getDate()}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="text-xs font-extrabold text-[var(--terra-primary)] dark:text-emerald-400 flex items-center gap-1">
                                <Clock size={12} />
                                {evt.time || 'Весь день'}
                              </span>
                              <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1.5 ${badgeStyle.badgeBg} ${badgeStyle.badgeText}`}>
                                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: badgeStyle.dotColor }} />
                                <span>{badgeStyle.memberName}</span>
                              </span>
                            </div>
                            <button type="button" onClick={(event)=>{event.stopPropagation();setSelectedDate(parseLocalCalendarDate(evt.date));onOpenEvent(evt);}} aria-label={`Открыть событие: ${evt.title}`} className="min-h-[44px] text-left text-sm font-semibold text-[var(--terra-ink)] break-words focus-visible:ring-2 focus-visible:ring-primary">{evt.title}</button>
                            {evt.description && (
                              <p className="text-xs text-stone-500 truncate mt-0.5">
                                {evt.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSendToTelegram(evt);
                            }}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[var(--terra-soft)] text-stone-400 hover:text-[var(--terra-primary)] border border-[var(--terra-border)] dark:border-white/10 transition cursor-pointer"
                            title="Отправить в Telegram"
                          >
                            <Send size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <TerraEmptyState align="center" message={listTab === 'upcoming' 
                        ? 'Нет запланированных событий за выбранный месяц' 
                        : 'Нет прошедших событий за выбранный месяц'}>
                    {listTab === 'upcoming' && (
                      <button
                        type="button"
                        onClick={() => onOpenEvent(null, { date: getLocalDateString(new Date()) })}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--terra-primary-solid)] hover:bg-[var(--terra-primary-hover)] text-[var(--terra-on-primary)] text-sm font-semibold inline-flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] cursor-pointer"
                      >
                        <Plus size={15} />
                        <span>Создать событие</span>
                      </button>
                    )}
                  </TerraEmptyState>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Правая колонка: Выбранный день */}
      <div className="terra-plans-inspector-lane min-w-0">
      <aside id="plans-selected-day-desktop" tabIndex={-1} data-testid="plans-selected-day" aria-label="События выбранного дня" className="terra-plans-inspector min-w-0 bg-[var(--terra-surface)] border border-[var(--terra-border)] rounded-xl flex flex-col p-3">
        
        <div className="terra-plans-inspector-heading flex flex-wrap items-baseline justify-between gap-2 shrink-0">
          <h2 className="font-headline text-lg font-semibold">{selectedDate.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</h2>
          <span className="text-xs text-[var(--terra-muted)]">{calendarEventCountLabel(filteredDayEvents.length)}</span>
        </div>
        <div ref={inspectorScrollRef} data-testid="plans-inspector-scroll" className="terra-plans-inspector-scroll terra-density-list" role="region" aria-label="Список событий и ближайших планов" tabIndex={0}>
        <div className="space-y-2">
          {/* Сообщение в инспекторе о пересечениях в текущем месяце */}
          {hasPeriodConflicts && (
            <button
              type="button"
              onClick={() => {
                if (conflictPairs.length > 0) {
                  if(onCaptureConflict&&!onCaptureConflict(conflictPairs[0].eventA,conflictPairs[0].eventB))return;
              setSelectedConflictPair(conflictPairs[0]);
                  setIsConflictResolverOpen(true);
                }
              }}
              className="w-full text-left p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2.5 text-amber-900 dark:text-amber-200 text-xs font-bold shadow-2xs hover:bg-amber-100/80 transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Пересечения в выбранном периоде: {conflictPairs.length}</span>
              </div>
              <ChevronRight size={16} className="shrink-0 text-amber-600" />
            </button>
          )}

          {filteredDayEvents.length > 0 ? (
            <div className="divide-y divide-[var(--terra-border)]">
              {filteredDayEvents.map((evt) => {
                const badgeStyle = getEventBadgeStyle(evt);
                const isConflict = conflictingEventIds.has(evt.id);

                return (
                  <div 
                    key={evt.id}
                    className="py-1.5 space-y-1 relative group terra-plans-event-row"
                  >
                    {/* Верхняя строка карточки: Время + Бейдж участника + Сообщение о пересечении + Карандаш */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                          {evt.time || 'Весь день'} {evt.time && evt.duration ? `– ${calendarEndTime(evt.time,evt.duration)}` : ''}
                        </span>
                        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${badgeStyle.badgeBg} ${badgeStyle.badgeText}`}>
                          {badgeStyle.memberName}
                        </span>
                        {isConflict && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const pair = conflictPairs.find(p => p.eventA.id === evt.id || p.eventB.id === evt.id);
                              if (pair) {
                                if(onCaptureConflict&&!onCaptureConflict(pair.eventA,pair.eventB))return;
                                setSelectedConflictPair(pair);
                                setIsConflictResolverOpen(true);
                              }
                            }}
                            className="text-xs font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-300 flex items-center gap-1 border border-amber-200 dark:border-amber-800 transition cursor-pointer"
                            title="Открыть разрешение конфликта"
                          >
                            <AlertTriangle size={11} className="text-amber-600" />
                            <span>Пересечение</span>
                          </button>
                        )}
                      </div>

                      <button 
                        onClick={() => onOpenEvent(evt)}
                        aria-label="Редактировать событие"
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                        title="Редактировать событие"
                      >
                        <Edit3 size={14} />
                      </button>
                    </div>

                    {/* Заголовок и подзаголовок */}
                    <div>
                      <h3 className="text-sm font-bold text-stone-900 dark:text-white leading-snug">
                        {evt.title}
                      </h3>
                      {evt.description && (
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 leading-relaxed">
                          {evt.description}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <TerraEmptyState align="center" message="Нет запланированных событий на этот день"/>
          )}

        </div>
        {/* Upcoming events remain directly accessible in every calendar view. */}
          <div className="space-y-1 pt-3 border-t border-[var(--terra-border)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                Ближайшие события
              </span>
              <span className="text-xs font-bold text-stone-500">
                Показано: {upcomingEvents.length}
              </span>
            </div>

            <div className="space-y-2">
              {upcomingEvents.length===0&&<p className="text-sm text-[var(--terra-muted)]">Нет ближайших событий</p>}
              {upcomingEvents.map(evt => {
                const dateObj = parseLocalCalendarDate(evt.date);
                const dayStr = dateObj.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });
                const assignedMember = members.find(m => evt.memberIds?.includes(m.id));
                const meta = getEventCategoryMeta(evt.title, assignedMember);

                return (
                  <button
                    type="button"
                    aria-label={`Открыть ближайшее событие: ${evt.title}`}
                    key={evt.id}
                    onClick={() => {
                      setSelectedDate(dateObj);
                      onOpenEvent(evt);
                    }}
                    className="w-full min-h-[44px] min-w-0 px-1 py-1 text-left border-b border-[var(--terra-border)] hover:bg-[var(--terra-soft)] flex items-center justify-between gap-2 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                  >
                    <span className="flex flex-1 min-w-0 items-center gap-3">
                      <span aria-hidden="true" className={`w-8 h-8 rounded-xl ${meta.bg} ${meta.text} flex items-center justify-center shrink-0`}>
                        {meta.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">
                          {evt.title}
                        </span>
                        <span className="block text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">
                          {dayStr} · {assignedMember?.name || 'Семья'} ({meta.categoryName})
                        </span>
                      </span>
                    </span>

                    <span className="text-xs font-bold text-stone-600 dark:text-stone-300 shrink-0">
                      {evt.time || 'Весь день'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
      </div>

      {beforeContent&&<div className="warm-plans-agenda-slot">{beforeContent}</div>}
      <ConflictResolverModal
        isOpen={active&&isConflictResolverOpen}
        onClose={() => setIsConflictResolverOpen(false)}
        conflictPair={selectedConflictPair}
        members={members}
        onUpdateEvent={onUpdateEvent}
        onOpenEvent={onOpenEvent}
      />

    </div>
  );
};

export default FamilyPlansDesktop;
