import React from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import PinScreen from '../../components/PinScreen';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') as 'create' | 'unlock' | 'disable';
document.documentElement.classList.toggle('dark', params.get('theme') === 'dark');
const result = document.getElementById('result')!;
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><MotionConfig reducedMotion="user">
    <PinScreen mode={mode} savedPin="2468" onSuccess={pin => { result.dataset.outcome = pin === '2468' ? 'success' : 'unexpected'; }} onCancel={() => { result.dataset.outcome = 'cancel'; }} onForgot={() => { result.dataset.outcome = 'forgot'; }} />
  </MotionConfig></React.StrictMode>
);
