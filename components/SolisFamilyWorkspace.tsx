import React from 'react';
import {Activity,ChevronRight,Settings2,ShieldCheck,Sparkles,Users,Wallet,Wifi,WifiOff,Send} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useData} from '../contexts/DataContext';
import {formatBudgetMoney} from '../utils/budgetFinancialMath';
import {NoOrphanMoney} from './NoOrphanMoney';
import {useSolisFamilyEntry} from '../hooks/useSolisFamilyEntry';
import './solisFamily.css';

type Section='account'|'family'|'accounts'|'budget'|'diagnostics'|'integrations';
const readLabels:Record<string,string>={ready:'Подтверждённое чтение',pending:'Ожидается подтверждение',loading:'Ожидание данных',stale:'Локальный кэш',error:'Не удалось получить данные',local:'Локальный режим'};
const displayMemberName=(name:unknown)=>typeof name==='string'&&name.trim()?name:'Профиль без имени';
const initials=(name:unknown)=>typeof name==='string'&&name.trim()?name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]??'').join('').toUpperCase():'—';
const avatarStyle=(value:unknown):React.CSSProperties|undefined=>{if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))return;const channels=[1,3,5].map(i=>{const x=parseInt(value.slice(i,i+2),16)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});const luminance=.2126*channels[0]+.7152*channels[1]+.0722*channels[2];return {backgroundColor:value,color:luminance>.179?'#07151b':'white',textShadow:'none'};};
const Detail=({label,value,detail}:{label:string;value:React.ReactNode;detail?:string})=><div className="solis-family-detail"><div><dt>{label}</dt>{detail&&<small>{detail}</small>}</div><dd>{value}</dd></div>;
const ReadValue=({state}:{state:string})=><span data-solis-read-state={state} className="solis-family-read-value"><i aria-hidden="true"/>{readLabels[state]??readLabels.loading}</span>;

export function SolisFamilyWorkspace({online,active=true,entryKey,sectionMotion=false,onSettings,onAI,onNotifications}:{online:boolean;active?:boolean;entryKey:string;sectionMotion?:boolean;onSettings:(section:Section)=>void;onAI:()=>void;onNotifications:()=>void}){
 const entry=useSolisFamilyEntry(entryKey,active,sectionMotion,true);
 const {familyId,isOfflineMode}=useAuth();
 const {familyWorkspace,householdPersonal,personalDisplayOnly,familyPersonalOpeningKnown,familySettingsStatus,displaySettings,settings,settingsReady,financialDataStatus,financialReadDelayed,financialReadRetryAllowed,financialProfileMissing,retryWorkspace,retryFinancialData}=useData();
 const familyAvailable=Boolean(familyId&&!isOfflineMode);
 const policyReady=familyAvailable&&online&&familyWorkspace.policyStatus==='ready';
 const membersReady=policyReady&&familyWorkspace.membersStatus==='ready';
 const ownOnly=householdPersonal||personalDisplayOnly;
 const members=membersReady?familyWorkspace.members.filter(member=>!ownOnly||member.id===familyWorkspace.ownMemberId):[];
 const visibleFinance=policyReady&&familySettingsStatus==='ready'&&financialDataStatus==='ready';
 const privacy=Boolean(settings.privacyMode)||!settingsReady;
 const knownOpening=visibleFinance&&(!ownOnly||familyPersonalOpeningKnown)&&Number.isFinite(displaySettings.initialBalance);
 const mode=!familyAvailable?'Локальный режим':!policyReady?'Не подтверждён':personalDisplayOnly?'Только мои финансы':familyWorkspace.policy==='personal'?'Личные бюджеты':'Совместный бюджет';
 const telegramState=!familyAvailable?'Не проверяется в локальном режиме':!policyReady||familySettingsStatus!=='ready'?'Настройки ещё не подтверждены':settings.telegramBotToken?.trim()&&settings.telegramChatId?.trim()?'Токен и ID заданы · связь не проверена':settings.telegramBotToken?.trim()?'Токен задан · нужен ID чата':'Не настроен';
 const memberState=!familyAvailable?'local':!online?'stale':!policyReady?familyWorkspace.policyStatus:familyWorkspace.membersStatus;
 const financialState=!familyAvailable?'local':!online?'stale':financialDataStatus;
 const settingsState=!familyAvailable?'local':!online?'stale':familySettingsStatus;
 return <div data-solis-family-view="space" ref={entry.ref} data-family-section-enter={entry.sectionEnter?'true':'false'} data-family-stagger-enter={entry.staggerEnter?'true':'false'} data-testid="solis-family-scroll" className="solis-family-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
  <div className="solis-family-page">
   <header className="solis-family-heading solis-family-stagger" style={{'--solis-family-index':0} as React.CSSProperties}><div><h1>Семья и система</h1><p>Участники, права доступа, настройки бюджета и подключение</p></div></header>
   <div className="solis-family-row solis-family-stagger" style={{'--solis-family-index':1} as React.CSSProperties}>
    <section className="solis-surface solis-family-card" aria-label="Участники пространства" data-solis-family-card="members">
     <div className="solis-family-card-head"><div><h2><Users size={18}/>Участники пространства</h2><p>{ownOnly&&policyReady?'Ваш профиль и личная область':membersReady?'Подтверждённые профили семьи':'Профили и права доступа'}</p></div>
      {personalDisplayOnly||!familyAvailable||householdPersonal&&!familyWorkspace.isOwner?<button type="button" className="solis-action-quiet" onClick={()=>onSettings('account')}>Мой профиль</button>:<button type="button" className="solis-action-primary" disabled={!membersReady} onClick={()=>onSettings('family')}>{membersReady&&familyWorkspace.isOwner&&!ownOnly?'Участники и приглашения':householdPersonal?'Настройки режима':'Настройки семьи'}</button>}
     </div>
     {!membersReady?<div className="solis-family-empty"><ShieldCheck size={24}/><div><ReadValue state={memberState}/><p>{!familyAvailable?'Семейные профили доступны после входа.':'Данные участников отображаются только после подтверждения.'}</p></div></div>:members.length===0?<div className="solis-family-empty"><Users size={24}/><div><strong>{ownOnly?'Профиль не привязан':'Нет подтверждённых профилей'}</strong><p>Управление профилями доступно в настройках.</p></div></div>:<ul className="solis-family-members" aria-label={ownOnly?'Ваш профиль':'Участники семьи'}>{members.map(member=><li key={member.id} data-solis-family-member>
      <span className="solis-family-avatar" aria-hidden="true" style={avatarStyle(member.color)}>{initials(member.name)}</span><div className="solis-family-member-name"><strong>{displayMemberName(member.name)}</strong><small>{member.id===familyWorkspace.ownMemberId?'Ваш профиль':member.userId?'Профиль привязан':'Профиль без аккаунта'}</small></div><span className="solis-family-role" data-solis-member-role={member.id===familyWorkspace.ownerMemberId?'owner':member.userId?'member':'unlinked'}>{member.id===familyWorkspace.ownerMemberId?'Владелец':member.userId?'Участник':'Без аккаунта'}</span>
     </li>)}</ul>}
     {membersReady&&!ownOnly&&<p className="solis-family-note">{members.length} {members.length%10===1&&members.length%100!==11?'профиль':members.length%10>=2&&members.length%10<=4&&!(members.length%100>=12&&members.length%100<=14)?'профиля':'профилей'} · Права доступа проверяются при сохранении изменений.</p>}
    </section>
    <section className="solis-surface solis-family-card" data-solis-family-card="finance" aria-label="Настройки пространства">
     <div className="solis-family-card-head"><div><h2><Wallet size={18}/>Настройки пространства</h2><p>Фактические параметры расчётов</p></div></div>
     <dl className="solis-family-details"><Detail label="Режим бюджета" value={<strong data-testid="solis-family-budget-policy">{mode}</strong>}/><Detail label="Начальный остаток" detail={knownOpening&&displaySettings.initialBalanceDate?`с ${displaySettings.initialBalanceDate}`:undefined} value={<strong data-testid="solis-family-opening">{privacy?'•••':!knownOpening?(visibleFinance&&ownOnly?'Не задан':'Не подтверждён'):(displaySettings.currency&&displaySettings.currency!=='₽'?`${formatBudgetMoney(displaySettings.initialBalance)} ${displaySettings.currency}`:<NoOrphanMoney formatted={formatBudgetMoney(displaySettings.initialBalance)}/>)}</strong>}/><Detail label="Дни дохода" detail="Существующий график поступлений" value={visibleFinance&&displaySettings.salaryDates?.length?displaySettings.salaryDates.join(', '):'Не подтверждены'}/></dl>
     <div className="solis-family-actions"><button type="button" className="solis-action-quiet" onClick={()=>onSettings('accounts')}>Счета и остатки <ChevronRight size={16}/></button><button type="button" className="solis-action-quiet" onClick={()=>onSettings('budget')}>План бюджета</button></div>
    </section>
   </div>
   <div data-family-last-stagger className="solis-family-row solis-family-stagger" style={{'--solis-family-index':2} as React.CSSProperties}>
    <section className="solis-surface solis-family-card" data-solis-family-card="diagnostics" aria-label="Подключение и данные">
     <div className="solis-family-card-head"><div><h2><Activity size={18}/>Подключение и данные</h2><p>Только фактическое состояние этого сеанса</p></div><button type="button" className="solis-action-quiet" onClick={()=>onSettings('diagnostics')}>Диагностика <ChevronRight size={16}/></button></div>
     <dl className="solis-family-details"><Detail label="Сеть устройства" value={<span className="solis-family-read-value">{online?<Wifi size={16}/>:<WifiOff size={16}/>} {online?'Доступна по браузеру':'Нет сети'}</span>}/><Detail label="Финансовые данные" value={<ReadValue state={financialState}/>}/><Detail label="Участники" value={<ReadValue state={memberState}/>}/><Detail label="Настройки" value={<ReadValue state={settingsState}/>}/></dl>
     {(familyAvailable&&online&&((financialReadRetryAllowed&&(financialState==='error'||financialState==='stale'||financialReadDelayed||financialProfileMissing))||memberState==='error'||memberState==='stale'))&&<div className="solis-family-actions"><button type="button" className="solis-action-quiet" onClick={()=>{if(financialReadRetryAllowed&&(financialState==='error'||financialState==='stale'||financialReadDelayed||financialProfileMissing))retryFinancialData();else if(memberState==='error'||memberState==='stale')retryWorkspace();}}>Повторить чтение</button></div>}
     <p className="solis-family-note">Состояние чтения не означает подтверждение каждой записи или доставки сообщения.</p>
    </section>
    <section className="solis-surface solis-family-card" data-solis-family-card="integrations" aria-label="Интеграции и уведомления">
     <div className="solis-family-card-head"><div><h2><Settings2 size={18}/>Сервисы и уведомления</h2><p>Управление действующими подключениями</p></div></div>
     {!personalDisplayOnly&&<div className="solis-family-integration"><span className="solis-family-integration-icon"><Send size={20}/></span><div><strong>Telegram</strong><small data-testid="solis-family-telegram-status">{telegramState}</small></div></div>}
     <div className="solis-family-integration"><span className="solis-family-integration-icon"><Sparkles size={20}/></span><div><strong>AI-помощник</strong><small>Параметры провайдера в настройках</small></div></div>
     <div className="solis-family-actions"><button type="button" className="solis-action-primary" onClick={()=>onSettings('integrations')}>Интеграции <ChevronRight size={16}/></button><button type="button" className="solis-action-quiet" onClick={onAI}>Открыть AI</button><button type="button" className="solis-action-quiet" onClick={onNotifications}>Уведомления</button></div>
     <p className="solis-family-note">Заполненные параметры не равны подтверждённой связи с внешним сервисом.</p>
    </section>
   </div>
  </div>
 </div>;
}
