import {TerraInput} from './TerraFields';
import {TerraCloseButton} from './TerraIconButton';
import { TerraDialogHeader, TerraDialogBody, TerraDialogFooter } from './TerraDialogParts';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { generateUniqueId } from '../utils/db';
import { motion, useReducedMotion } from 'framer-motion';
import { useModalSurface } from '../hooks/useDialogFocus';
import useBodyScrollLock from '../hooks/useBodyScrollLock';
import { terraTransition } from '../utils/uiMotion';
import { X, Check } from 'lucide-react';
import {useMobileViewport} from '../hooks/useMobileViewport';
import {ICON_ACTION,TOOLBAR_ACTION,TOOLBAR_ACTION_PRIMARY,TOOLBAR_ACTION_IDLE} from './filterUiTokens';
import { SavingsGoal, AppSettings } from '../types';
import { getIconById } from '../constants';
import { toast } from 'sonner';

interface GoalModalProps {
  moneyTheme?: 'light'|'dark';
  goal: SavingsGoal | null;
  onClose: () => void;
  onSave: (goal: SavingsGoal) => void | Promise<void>;
  onDelete?: (id: string) => void | Promise<void>;
  settings: AppSettings;
}

const PRESET_ICONS = [
  'Plane', 'Car', 'Home', 'ShoppingBag', 'Heart', 
  'Zap', 'Briefcase', 'PiggyBank', 'Coffee', 'Tv',
  'Shirt', 'Music', 'Gamepad2', 'Baby', 'Dog', 'Cat', 
  'Flower2', 'Hammer', 'Wrench', 'BookOpen', 'GraduationCap', 
  'Palmtree', 'Gift', 'Smartphone', 'Wifi', 'Scissors', 'Bike'
];

const ICON_LABELS:Record<string,string>={Plane:'Самолёт',Car:'Автомобиль',Home:'Дом',ShoppingBag:'Покупки',Heart:'Сердце',Zap:'Молния',Briefcase:'Работа',PiggyBank:'Копилка',Coffee:'Кофе',Tv:'Телевизор',Shirt:'Одежда',Music:'Музыка',Gamepad2:'Игры',Baby:'Ребёнок',Dog:'Собака',Cat:'Кошка',Flower2:'Цветок',Hammer:'Молоток',Wrench:'Ремонт',BookOpen:'Книга',GraduationCap:'Образование',Palmtree:'Отдых',Gift:'Подарок',Smartphone:'Телефон',Wifi:'Интернет',Scissors:'Ножницы',Bike:'Велосипед'};
const COLOR_LABELS=['Синий','Розовый','Зелёный','Фиолетовый','Оранжевый','Красный','Индиго','Бирюзовый','Жёлтый','Голубой'];
const PRESET_COLORS = [
  '#007AFF', '#FF2D55', '#34C759', '#AF52DE', '#FF9500', 
  '#FF3B30', '#5856D6', '#00C7BE', '#FFCC00', '#5AC8FA'
];

const GoalModal: React.FC<GoalModalProps> = ({ goal, onClose, onSave, onDelete, settings, moneyTheme }) => {
  const [title, setTitle] = useState(goal?.title || '');
  const [targetAmount, setTargetAmount] = useState(goal?.targetAmount.toString() || '');
  const [currentAmount, setCurrentAmount] = useState(goal?.currentAmount.toString() || '');
  const [icon, setIcon] = useState(goal?.icon || 'PiggyBank');
  const [color, setColor] = useState(goal?.color || PRESET_COLORS[0]);

  const [busy,setBusy]=useState(false);
  const [draftId]=useState(()=>goal?.id||generateUniqueId());
  const [formError,setFormError]=useState('');
  const titleField=React.useRef<HTMLInputElement>(null);
  const targetField=React.useRef<HTMLInputElement>(null);
  const viewport=useMobileViewport();
  const requestClose=()=>{if(!busy)onClose();};
  const surface=useModalSurface(requestClose,{initialSelector:'[aria-label="Закрыть редактор цели"]'});
  useBodyScrollLock(true);
  const reduced=Boolean(useReducedMotion());
  const handleSave = async () => {
    if(busy)return;
    setFormError('');
    if (!title.trim() || !targetAmount) {
      setFormError('Заполните название и целевую сумму');
      (!title.trim()?titleField:targetField).current?.focus();
      return;
    }

    const target=Number(targetAmount),current=Number(currentAmount||0);
    if(!Number.isSafeInteger(Math.round(target*100))||Math.round(target*100)<=0||!Number.isSafeInteger(Math.round(current*100))||current<0){setFormError('Проверьте суммы цели и накоплений');return;}
    setBusy(true);
    try{await onSave({
      id: draftId,
      title: title.trim(),
      targetAmount: Math.round(target*100)/100,
      currentAmount: Math.round(current*100)/100,
      icon,
      color
    });}catch(error){setFormError(error instanceof Error?error.message:'Не удалось сохранить цель');}finally{setBusy(false);}
  };
  const handleDelete=async()=>{
    if(!goal||!onDelete||busy||!window.confirm('Удалить накопительную цель?'))return;
    setBusy(true);
    try{await onDelete(goal.id);}catch(error){toast.error(error instanceof Error?error.message:'Не удалось удалить цель');}finally{setBusy(false);}
  };

  return createPortal(
    <div className="fixed inset-0 z-[2000] flex items-end md:items-center justify-center p-0 md:p-4" style={viewport.height===null?undefined:{height:viewport.height,bottom:'auto'}}>
      <motion.div 
        initial={reduced?false:{opacity:0}}
        animate={{opacity:1}}
        exit={{opacity:0}}
        transition={terraTransition(reduced)}
        onClick={requestClose}
        aria-hidden="true" className="absolute inset-0 bg-black/40" 
      />
      
      <motion.div
        {...surface} role="dialog" aria-modal="true" aria-label={goal ? "Редактировать цель" : "Новая цель"} aria-busy={busy}
        initial={reduced?false:{opacity:0,y:4}}
        animate={{opacity:1,y:0}}
        exit={{opacity:0}}
        transition={terraTransition(reduced)}
        data-testid="terra-goal-dialog" data-terra-settle-panel data-money-settings-dialog={moneyTheme?true:undefined} data-money-theme={moneyTheme}
        className="relative bg-[var(--terra-surface)] text-[var(--terra-ink)] w-full max-w-lg h-full md:h-auto max-h-full md:max-h-[90dvh] md:rounded-2xl md:border border-[var(--terra-border)] shadow-lg overflow-hidden flex flex-col min-h-0 pt-[env(safe-area-inset-top,0px)]"
      >
        <TerraDialogHeader>
          <h2 className="text-lg font-semibold">{goal?'Редактировать цель':'Новая цель'}</h2>
          <TerraCloseButton label="Закрыть редактор цели" disabled={busy} onClick={requestClose}/>
        </TerraDialogHeader>
        <form className="flex-1 min-h-0 flex flex-col" onSubmit={event=>{event.preventDefault();void handleSave();}} noValidate>
          <TerraDialogBody className="space-y-4">
            <label className="block space-y-1 text-sm font-medium">
              <span>Название цели</span>
              <TerraInput type="text" ref={titleField} aria-label="Название цели" placeholder="Например, отпуск" value={title} disabled={busy} onChange={event=>{setFormError('');setTitle(event.target.value);}} className="!text-base"/>
            </label>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
              <label className="block min-w-0 space-y-1 text-sm font-medium">
                <span>Целевая сумма ({settings.currency})</span>
                <TerraInput type="number" inputMode="decimal" min="0.01" step="0.01" ref={targetField} aria-label="Целевая сумма" value={targetAmount} disabled={busy} onChange={event=>{setFormError('');setTargetAmount(event.target.value);}} className="!text-base"/>
              </label>
              <label className="block min-w-0 space-y-1 text-sm font-medium">
                <span>Накоплено ({settings.currency})</span>
                <TerraInput type="number" inputMode="decimal" min="0" step="0.01" aria-label="Накоплено" value={currentAmount} disabled={busy} onChange={event=>{setFormError('');setCurrentAmount(event.target.value);}} className="!text-base"/>
              </label>
            </div>
            <fieldset className="min-w-0 space-y-2" disabled={busy}>
              <legend className="text-sm font-medium">Иконка</legend>
              <div className="flex flex-wrap gap-1">
                {PRESET_ICONS.map(i=><button type="button" key={i} aria-label={ICON_LABELS[i]||i} aria-pressed={icon===i} onClick={()=>setIcon(i)} className={ICON_ACTION+' border '+(icon===i?'bg-[var(--terra-primary-soft)] text-[var(--terra-primary-text)] border-[var(--terra-primary-text)]':'border-transparent text-[var(--terra-ink)] hover:bg-[var(--terra-soft)]')}>{getIconById(i,20)}</button>)}
              </div>
            </fieldset>
            <fieldset className="min-w-0 space-y-2" disabled={busy}>
              <legend className="text-sm font-medium">Цвет</legend>
              <div className="flex flex-wrap gap-1">
                {PRESET_COLORS.map((c,index)=><button type="button" key={c} aria-label={COLOR_LABELS[index]} aria-pressed={color===c} onClick={()=>setColor(c)} className={ICON_ACTION+(color===c?' ring-1 ring-[var(--terra-ink)]':'')}>
                  <span className="relative w-7 h-7 rounded-full border border-[var(--terra-control-border)]" style={{backgroundColor:c}}>{color===c&&<Check size={16} aria-hidden="true" className="absolute inset-0 m-auto text-black bg-white rounded-full"/>}</span>
                </button>)}
              </div>
            </fieldset>
          </TerraDialogBody>
          <TerraDialogFooter layout="stack" className="pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
            {formError&&<p role="alert" className="text-sm break-words [overflow-wrap:anywhere] max-h-[20dvh] overflow-y-auto text-[var(--terra-danger-text)]">{formError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {goal&&onDelete&&<button type="button" disabled={busy} onClick={()=>void handleDelete()} className={TOOLBAR_ACTION+' mr-auto text-[var(--terra-danger-text)] hover:bg-[var(--terra-danger-soft)]'}>Удалить цель</button>}
              <button type="button" disabled={busy} onClick={requestClose} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_IDLE}>Отмена</button>
              <button type="submit" disabled={busy} className={TOOLBAR_ACTION+' '+TOOLBAR_ACTION_PRIMARY}>{busy?'Сохранение…':goal?'Обновить цель':'Создать цель'}</button>
            </div>
          </TerraDialogFooter>
        </form>
      </motion.div>
    </div>,document.body
  );
};

export default GoalModal;
