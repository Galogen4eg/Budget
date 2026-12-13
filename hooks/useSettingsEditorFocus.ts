import {useEffect, useRef} from 'react';

/** A short-lived inline editor replaces its trigger. Restore only lost focus:
 * changing a date, for example, can also cancel the delete confirmation. */
export function useSettingsEditorFocus<T extends HTMLElement>(open:boolean) {
  const trigger=useRef<HTMLButtonElement>(null);
  const field=useRef<T>(null);
  const wasOpen=useRef(false);
  useEffect(()=>{
    if(open) field.current?.focus();
    else if(wasOpen.current && document.activeElement===document.body) trigger.current?.focus();
    wasOpen.current=open;
  },[open]);
  return {trigger,field};
}
