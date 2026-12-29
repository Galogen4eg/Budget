import {vibrateWarm} from './warmFeedback';
/**
 * Safe Haptic Feedback (vibration) utility for mobile web
 */
export const triggerHaptic = (type: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'error' = 'light') => {


  try {
    switch (type) {
      case 'selection':
      case 'light':
        vibrateWarm(8);
        break;
      case 'medium':
        vibrateWarm(15);
        break;
      case 'heavy':
        vibrateWarm(25);
        break;
      case 'success':
        vibrateWarm([10, 30, 15]);
        break;
      case 'error':
        vibrateWarm([20, 50, 20, 50, 20]);
        break;
    }
  } catch {
    // Ignore vibration error on unsupported hardware
  }
};

export default triggerHaptic;
