import React, { useState, useMemo } from 'react';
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
import { parseLocalCalendarDate, calendarEndTime, filterEventsForCalendarMonth, matchesCalendarMember, calendarViewPeriod, formatCalendarMonthTitle, upcomingCalendarEvents } from '../utils/calendarDates';
import PlansCalendarToolbar from './PlansCalendarToolbar';
import { ConflictResolverModal } from './ConflictResolverModal';
import { FILTER_CHIP_IDLE, SURFACE_CARD } from './filterUiTokens';

interface FamilyPlansDesktopProps {
  events: FamilyEvent[];
  members: FamilyMember[];
  settings: AppSettings;
  
  currentDate: Date;
  navigatePeriod: (delta: number) => void;
  filterMemberId: string;
  setFilterMemberId: (id: string) => void;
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
  onUpdateEvent?: (e: FamilyEvent) => void;
  
  isListening: boolean;
  isProcessingVoice: boolean;
  startListening: () => void;
}

const WEEK_DAYS = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];

export const FamilyPlansDesktop: React.FC<FamilyPlansDesktopProps> = ({
  events,
  members,
  settings,
  currentDate, navigatePeriod, filterMemberId, setFilterMemberId,
  selectedDate, setSelectedDate,
  viewMode, setViewMode,
  listTab, setListTab,
  calendarData, selectedDayEvents,
  onOpenEvent, onSendToTelegram, onUpdateEvent,
  isListening, isProcessingVoice, startListening
}) => {
  const [isConflictResolverOpen, setIsConflictResolverOpen] = useState(false);
  const [selectedConflictPair, setSelectedConflictPair] = useState<{ eventA: FamilyEvent; eventB: FamilyEvent } | null>(null);

  const visiblePeriod=useMemo(()=>calendarViewPeriod(currentDate,selectedDate,viewMode),[currentDate,selectedDate,viewMode]);
  const periodEvents=useMemo(()=>events.filter(e=>e.date>=visiblePeriod.from&&e.date<=visiblePeriod.to),[events,visiblePeriod]);
  const { conflictingEventIds, conflictPairs } = useMemo(() => {
    return findEventConflicts(events,visiblePeriod);
  }, [events,visiblePeriod]);

  const hasPeriodConflicts=conflictPairs.length>0;

  const monthName = formatCalendarMonthTitle(currentDate);

  const getLocalDateString = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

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
  const upcomingEvents = upcomingCalendarEvents(events.filter(matchesMember)).slice(0,6);

  // Color theme generator for event chips based on participant member color
  const getEventBadgeStyle = (evt: FamilyEvent) => {
    const assignedMembers = members.filter(m => evt.memberIds?.includes(m.id));

    if (assignedMembers.length === 1) {
      const m = assignedMembers[0];
      const mColor = m.color || '#4A7C59';
      return {
        badgeBg: 'bg-[var(--terra-soft)]',
        badgeText: 'text-[var(--terra-ink)]',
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
      badgeBg: 'bg-[var(--terra-primary-soft)]',
      badgeText: 'text-[var(--terra-primary-text)]',
      borderColor: '#3A7E64',
      dotColor: '#3A7E64',
      memberName,
      color: '#3A7E64'
    };
  };

  return (
    <div data-view={viewMode} className="terra-plans-desktop grid items-start min-w-0 w-full bg-[var(--terra-canvas)] text-[var(--terra-ink)] font-body">
      
      {/* Левая и центральная область: Календарь планов */}
      <main className="flex-1 flex flex-col min-w-0 p-4 xl:p-6">
        
        {/* Верхняя панель: Месяц, бейдж дней, фильтры и контролы */}
        <PlansCalendarToolbar layout="desktop" currentDate={currentDate} selectedDate={selectedDate}
          viewMode={viewMode} setViewMode={setViewMode} navigatePeriod={navigatePeriod}
          onToday={()=>setSelectedDate(new Date())}
          members={members} periodEvents={periodEvents} filterMemberId={filterMemberId} setFilterMemberId={setFilterMemberId}
          onAdd={()=>onOpenEvent(null,{date:getLocalDateString(selectedDate)})}
          onVoice={startListening} isListening={isListening} isProcessingVoice={isProcessingVoice}/>

        {/* Сетка календаря */}
        {viewMode!=='day'&&<div className={`${SURFACE_CARD} terra-plans-surface flex-1 flex flex-col min-h-0`}>
          
          {viewMode === 'month' && (
            <>
              {/* Заголовки дней недели */}
              <div data-testid="plans-weekday-heading" className="grid grid-cols-7 gap-2 mb-2 shrink-0">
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
              <div data-testid="plans-month-grid" className="grid grid-cols-7 gap-2 min-w-0">
                {calendarData.map((d, i) => {
                  const dateObj = new Date(d.year, d.month, d.day);
                  const dateStr = getLocalDateString(dateObj);
                  const dayEvents: FamilyEvent[] = events.filter((e: FamilyEvent) => e.date === dateStr && matchesMember(e));

                  const isSelected = selectedDate.getDate() === d.day && selectedDate.getMonth() === d.month && selectedDate.getFullYear() === d.year;
                  const isToday = new Date().getDate() === d.day && new Date().getMonth() === d.month && new Date().getFullYear() === d.year;
                  const dayOfWeek = (i % 7);
                  const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;

                  return (
                    <div key={dateStr} data-plans-date={dateStr} data-selected={isSelected} data-today={isToday}
                      data-outside={!d.current} className="terra-plans-cell min-w-0 flex flex-col gap-1">
                      <button type="button" aria-label={`Выбрать дату ${dateStr}`}
                        aria-pressed={isSelected} aria-current={isToday?'date':undefined}
                        onClick={()=>setSelectedDate(dateObj)}
                        className="terra-plans-day-select min-h-[44px] w-full flex flex-wrap items-center justify-between gap-1 px-1 text-left text-xs font-semibold focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)]">
                        <span>{d.day}</span>
                        {!d.current&&<span className="text-xs font-normal text-[var(--terra-muted)]">{dateObj.toLocaleDateString('ru-RU',{month:'short'})}</span>}
                      </button>
                      {/* Список событий внутри дня */}
                      <div className="space-y-1 min-w-0">
                        {dayEvents.slice(0, 2).map((evt: FamilyEvent) => {
                          const badgeStyle = getEventBadgeStyle(evt);

                          return (
                            <button type="button"
                              key={evt.id}
                              aria-label={`Открыть событие: ${evt.title}, ${dateStr}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDate(new Date(d.year, d.month, d.day));
                                onOpenEvent(evt);
                              }}
                              className={`w-full text-left min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary text-xs font-medium py-1 px-1 rounded-md min-w-0 flex flex-col justify-center items-start gap-0.5 border-l-2 ${
                                badgeStyle.badgeBg
                              } ${badgeStyle.badgeText} hover:opacity-90`}
                              style={{ borderLeftColor: badgeStyle.borderColor }}
                            >
                              <span className="text-xs font-semibold [overflow-wrap:anywhere]">{evt.time || 'Весь день'}</span>
                              <span className="w-full truncate" title={evt.title}>{evt.title}</span>
                            </button>
                          );
                        })}

                        {dayEvents.length === 0 && d.current && (
                          <button type="button"
                            aria-label={`Добавить событие: ${dateStr}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(new Date(d.year, d.month, d.day));
                              onOpenEvent(null, { date: dateStr });
                            }}
                            data-testid="plans-cell-add" className="min-h-[44px] w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)] text-xs text-[var(--terra-muted)] font-medium hover:text-[var(--terra-ink)] py-1 text-center"
                          >
                            + Добавить
                          </button>
                        )}

                        {dayEvents.length > 2 && (
                          <button type="button" onClick={()=>setSelectedDate(dateObj)} className="min-h-[44px] w-full text-left text-xs text-[var(--terra-muted)] px-1 focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]">Ещё {dayEvents.length - 2}</button>
                        )}
                      </div>

                    </div>
                  );
                })}
              </div>
            </>
          )}

          {viewMode === 'week' && (
            <div data-testid="plans-week-grid" className="grid grid-cols-7 gap-2 min-w-0">
              {currentWeekDays.map((dayDate, i) => {
                const dateStr = getLocalDateString(dayDate);
                const dayEvents = events.filter(e => e.date === dateStr && matchesMember(e));
                const isToday = getLocalDateString(new Date()) === dateStr;
                const isSelected = getLocalDateString(selectedDate) === dateStr;
                const isWeekend = i >= 5;

                return (
                  <div key={dateStr} data-plans-date={dateStr} data-selected={isSelected} data-today={isToday}
                    className="terra-plans-cell flex flex-col gap-1 min-w-0">
                    <button type="button" aria-label={`Выбрать дату ${dateStr}`} aria-pressed={isSelected}
                      aria-current={isToday?'date':undefined} onClick={()=>setSelectedDate(dayDate)}
                      className="terra-plans-day-select min-h-[44px] w-full flex flex-col justify-center items-center gap-1 text-xs focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--terra-focus)]">
                      <span className="text-[var(--terra-muted)]">{WEEK_DAYS[i]}</span><span className="font-semibold">{dayDate.getDate()}</span>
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
                      {dayEvents.length === 0 && (
                        <button type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(dayDate);
                            onOpenEvent(null, { date: dateStr });
                          }}
                          className="w-full min-h-[44px] text-xs text-[var(--terra-muted)] hover:text-[var(--terra-primary)] focus-visible:ring-2 focus-visible:ring-primary py-2 text-center"
                        >
                          + Добавить
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === 'list' && (
            <div className="flex flex-col min-w-0 space-y-4">
              {/* Переключатель: Будущие / Прошедшие в рамках текущего месяца */}
              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 pb-2 border-b border-stone-200/60 dark:border-white/10">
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

                <div className="text-xs font-semibold text-[var(--terra-muted)]">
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
                            <span className="text-xs font-bold text-[var(--terra-muted)] uppercase leading-none">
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
                              <p className="text-xs text-[var(--terra-muted)] truncate mt-0.5">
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
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[var(--terra-soft)] text-[var(--terra-muted)] hover:text-[var(--terra-primary)] border border-[var(--terra-border)] dark:border-white/10 transition cursor-pointer"
                            title="Отправить в Telegram"
                          >
                            <Send size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-4 text-center">
                    <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
                      {listTab === 'upcoming' 
                        ? 'Нет запланированных событий за выбранный месяц' 
                        : 'Нет прошедших событий за выбранный месяц'}
                    </p>
                    {listTab === 'upcoming' && (
                      <button
                        type="button"
                        onClick={() => onOpenEvent(null, { date: getLocalDateString(selectedDate) })}
                        className="mt-4 px-4 py-2 rounded-xl bg-[#2D5A46] hover:bg-[#234636] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition"
                      >
                        <Plus size={15} />
                        <span>Создать событие</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>}
      </main>

      {/* Правая колонка: Выбранный день */}
      <aside data-testid="plans-selected-day" aria-label="События выбранного дня" className="terra-plans-surface min-w-0 bg-[var(--terra-surface)] border border-[var(--terra-border)] rounded-2xl flex flex-col space-y-2">
        
        {/* Шапка инспектора */}
        <div className="space-y-3 shrink-0">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-stone-600 dark:text-[var(--terra-muted)] flex items-center gap-1.5">
              Выбранный день
            </span>
            <span className="text-[var(--terra-muted)] font-medium capitalize">
              {selectedDate.toLocaleDateString('ru-RU', { weekday: 'long' })}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-2xl font-semibold font-headline text-stone-900 dark:text-white">
                {selectedDate.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}
              </h2>
            </div>
            <span className="text-xs text-[var(--terra-muted)]">
              Событий: {filteredDayEvents.length}
            </span>
          </div>
        </div>

        {/* Секция: ПЛАНЫ НА СЕГОДНЯ */}
        <div className="space-y-3">
          <span className="text-sm font-semibold text-[var(--terra-muted)] block">
            События дня
          </span>

          {/* Сообщение в инспекторе о пересечениях в текущем месяце */}
          {hasPeriodConflicts && (
            <button
              type="button"
              onClick={() => {
                if (conflictPairs.length > 0) {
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
                    className="py-3 space-y-2 relative group"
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
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--terra-muted)] hover:text-stone-700 dark:hover:text-stone-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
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
                        <p className="text-xs text-[var(--terra-muted)] mt-1 leading-relaxed">
                          {evt.description}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-3 text-sm text-[var(--terra-muted)]">На этот день нет событий.</p>
          )}

          {/* Кнопка добавления события на выбранный день */}
          <button 
            onClick={() => onOpenEvent(null, { date: getLocalDateString(selectedDate) })}
            className="min-h-[44px] w-full py-2 rounded-xl border border-dashed border-[var(--terra-border)] dark:border-white/15 bg-[var(--terra-surface)] dark:bg-white/5 text-xs font-bold text-stone-600 dark:text-stone-300 hover:text-[var(--terra-primary)] hover:border-[var(--terra-primary)] flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Plus size={15} />
            <span>Добавить событие на {selectedDate.getDate()} {selectedDate.toLocaleDateString('ru-RU', { month: 'short' })}</span>
          </button>
        </div>

        {/* Ближайшие события (только не в режиме месяца) */}
        {(viewMode==='week'||viewMode==='list') && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--terra-muted)]">
                Ближайшие события
              </span>
              <span className="text-xs font-bold text-[var(--terra-muted)]">
                Показано: {upcomingEvents.length}
              </span>
            </div>

            <div className="space-y-2">
              {upcomingEvents.length===0&&<p className="text-sm text-[var(--terra-muted)]">Нет ближайших событий</p>}
              {upcomingEvents.map(evt => {
                const dateObj = parseLocalCalendarDate(evt.date);
                const dayStr = dateObj.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });

                return (
                  <button
                    type="button"
                    aria-label={`Открыть ближайшее событие: ${evt.title}`}
                    key={evt.id}
                    onClick={() => {
                      setSelectedDate(dateObj);
                      onOpenEvent(evt);
                    }}
                    className="w-full min-h-[44px] min-w-0 p-3.5 rounded-2xl text-left bg-[var(--terra-surface)] hover:border-stone-400 dark:hover:border-white/20 border border-[var(--terra-border)] transition flex items-center justify-between gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]"
                  >
                    <span className="flex flex-1 min-w-0 items-center gap-3">
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[var(--terra-ink)] [overflow-wrap:anywhere]">
                          {evt.title}
                        </span>
                        <span className="block text-xs text-[var(--terra-muted)] [overflow-wrap:anywhere]">
                          {dayStr} · {members.filter(member=>evt.memberIds?.includes(member.id)).map(member=>member.name).join(', ') || 'Вся семья'}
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
        )}

      </aside>

      <ConflictResolverModal
        isOpen={isConflictResolverOpen}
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
