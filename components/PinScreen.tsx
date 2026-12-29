import {vibrateWarm} from '../utils/warmFeedback';

import React, { useState, useEffect } from 'react';
import {motion, AnimatePresence} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../hooks/useWarmFeedback';
import { terraTransition } from '../utils/uiMotion';
import { Delete, Lock, ShieldCheck, ChevronLeft } from 'lucide-react';

interface PinScreenProps {
  mode: 'create' | 'unlock' | 'disable';
  onSuccess: (pin: string) => void;
  onCancel?: () => void;
  onForgot?: () => void;
  savedPin?: string;
}

const PinScreen: React.FC<PinScreenProps> = ({ mode, onSuccess, onCancel, onForgot, savedPin }) => {
  const reduced = Boolean(useReducedMotion());
  const [pin, setPin] = useState('');
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState(false);
  const [title, setTitle] = useState('');
  const [subTitle, setSubTitle] = useState('');

  useEffect(() => {
    if (mode === 'unlock') {
        setTitle('С возвращением');
        setSubTitle('Введите код-пароль');
    } else if (mode === 'disable') {
        setTitle('Безопасность');
        setSubTitle('Код для отключения защиты');
    } else if (mode === 'create') {
        setTitle('Создание кода');
        setSubTitle('Придумайте код-пароль');
    }
  }, [mode]);

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => {
        setError(false);
        setPin('');
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const handleNum = (num: number) => {
    if (pin.length < 4) {
      const newPin = pin + num;
      setPin(newPin);
      if (newPin.length === 4) {
        setTimeout(() => processPin(newPin), 150);
      }
    }
  };

  const handleDelete = () => {
    setPin(pin.slice(0, -1));
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key >= '0' && e.key <= '9') handleNum(parseInt(e.key));
        else if (e.key === 'Backspace') handleDelete();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin]);

  const processPin = (inputPin: string) => {
    if (mode === 'unlock' || mode === 'disable') {
      if (inputPin === savedPin) {
        onSuccess(inputPin);
      } else {
        setError(true);
        vibrateWarm([50, 50, 50]);
      }
    } else if (mode === 'create') {
      if (step === 'enter') {
        setFirstPin(inputPin);
        setStep('confirm');
        setPin('');
        setSubTitle('Повторите код-пароль');
      } else {
        if (inputPin === firstPin) {
          onSuccess(inputPin);
        } else {
          setError(true);
          setSubTitle('Коды не совпадают. Еще раз.');
          setStep('enter');
          setFirstPin('');
          vibrateWarm(200);
        }
      }
    }
  };

  return (
    <div className="terra-pin-screen fixed inset-0 z-[9999] overflow-hidden flex flex-col items-center justify-center font-sans">
      
      <motion.div 
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={terraTransition(reduced)}
        className="terra-pin-content relative z-10 w-full max-w-sm flex flex-col h-full max-h-[800px] p-6 overflow-y-auto overflow-x-hidden"
      >
        {/* Header Section */}
        <div className="terra-pin-header flex-1 flex flex-col items-center justify-center gap-6">
            <motion.div 
                initial={false}
                className="terra-pin-icon w-20 h-20 rounded-[2rem] flex items-center justify-center border mb-2"
            >
                {mode === 'create' ? <ShieldCheck size={36} className="terra-pin-create-icon" /> : <Lock size={36} />}
            </motion.div>
            
            <div className="text-center space-y-2">
                <h2 className="text-2xl font-black tracking-tight">{title}</h2>
                <p className={`terra-pin-status text-sm font-bold transition-colors${error ? ' is-error' : ''}`}>
                    {error ? 'Неверный код' : subTitle}
                </p>
            </div>

            {/* Dots */}
            <motion.div 
                className="terra-pin-dots flex gap-6 mt-4"
                animate={{ x: error && !reduced ? [-4, 4, -4, 4, 0] : 0 }}
                transition={terraTransition(reduced,.18)}
            >
                {[1, 2, 3, 4].map(i => (
                    <motion.div 
                        key={i}
                        initial={false}
                        data-filled={pin.length >= i}
                        className="terra-pin-dot w-4 h-4 rounded-full border-2"
                    />
                ))}
            </motion.div>
        </div>

        {/* Keypad Section */}
        <div className="terra-pin-keypad shrink-0 pb-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] w-full">
            <div className="terra-pin-grid grid grid-cols-3 gap-x-4 sm:gap-x-6 gap-y-3 sm:gap-y-5 w-full max-w-[280px] sm:max-w-[300px] mx-auto">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
                    <button
                        key={num}
                        onClick={() => handleNum(num)}
                        className="terra-pin-digit w-16 h-16 sm:w-20 sm:h-20 rounded-full border flex items-center justify-center text-2xl sm:text-3xl font-medium active:scale-95 transition-[color,background-color,border-color,transform] duration-100 select-none"
                    >
                        {num}
                    </button>
                ))}
                
                {/* Bottom Row */}
                <div className="flex items-center justify-center">
                    {onCancel && (
                        <button 
                            onClick={onCancel} 
                            className="terra-pin-action w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold transition-colors"
                        >
                            Отмена
                        </button>
                    )}
                </div>
                
                <button
                    onClick={() => handleNum(0)}
                    className="terra-pin-digit w-16 h-16 sm:w-20 sm:h-20 rounded-full border flex items-center justify-center text-2xl sm:text-3xl font-medium active:scale-95 transition-[color,background-color,border-color,transform] duration-100 select-none"
                >
                    0
                </button>
                
                <button
                    onClick={handleDelete}
                    className="terra-pin-action w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center transition-colors active:scale-95"
                >
                    <Delete size={24} className="sm:w-7 sm:h-7" strokeWidth={1.5} />
                </button>
            </div>
            
            {mode === 'unlock' && onForgot && (
                <div className="terra-pin-recovery flex justify-center mt-8">
                    <button 
                        onClick={onForgot} 
                        className="min-h-[44px] px-3 text-xs font-bold uppercase tracking-widest transition-colors"
                    >
                        Забыли код?
                    </button>
                </div>
            )}
        </div>
      </motion.div>
    </div>
  );
};

export default PinScreen;
