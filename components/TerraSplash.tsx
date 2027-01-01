import React from 'react';

export default function TerraSplash({slow=false,failed=false,onLogout,onRetry}:{slow?:boolean;failed?:boolean;onLogout?:()=>void;onRetry?:()=>void}){
  const state=failed?'failed':slow?'connecting':'loading';
  return (
    <main className="terra-splash" data-testid="terra-startup" data-startup-state={state}>
      <div className="terra-splash-compact">
        <div className="terra-splash-lockup"><span className="terra-splash-emblem" aria-hidden="true"/><span className="terra-splash-brand">SOLIS</span></div>
        <h1 className="terra-splash-caption" role="status">{failed?'Доступ не подтверждён':slow?'Проверяем доступ…':'Подключаемся к бюджету…'}</h1>
        {!failed&&<div className="terra-splash-motion" aria-hidden="true"><i/></div>}
        {(slow||failed)&&(
          <div className="terra-splash-help">
            <p>{failed?'Данные не изменены. Проверьте соединение и повторите подключение.':'Соединение занимает больше времени, чем обычно.'}</p>
            <div className="terra-splash-actions">
              <button type="button" onClick={onRetry??(()=>window.location.reload())}>Повторить подключение</button>
              {failed&&onLogout&&<button type="button" onClick={onLogout} className="terra-splash-secondary">Выйти из аккаунта</button>}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
