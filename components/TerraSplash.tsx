import React from 'react';

export default function TerraSplash({slow=false,failed=false,onLogout}:{slow?:boolean;failed?:boolean;onLogout?:()=>void}){
  return (
    <div className="terra-splash" data-testid="terra-startup" data-startup-state={failed?'failed':slow?'connecting':'loading'}>
      <div className="terra-splash-art" aria-hidden="true"><div className="terra-splash-image"/><div className="terra-splash-dots"><i/><i/><i/></div></div><div className="terra-splash-compact" aria-hidden="true"><img className="terra-splash-logo" src="/icons/terra-icon.svg" alt="" width={56} height={56}/><span className="terra-splash-brand">Terra</span><span className="terra-splash-caption">Загружаем данные…</span><div className="terra-splash-dots"><i/><i/><i/></div></div>
      <span className="terra-splash-status" role="status">Terra. Загружаем данные…</span>
      {(slow||failed)&&(
        <div className="terra-splash-help">
          <p role="status">{failed?'Не удалось подтвердить доступ к бюджету. Данные не изменены.':'Подключаемся к вашему бюджету. Если сеть медленная, это может занять больше времени.'}</p>
          <button type="button" onClick={()=>window.location.reload()}>Повторить подключение</button>
          {failed&&onLogout&&<button type="button" onClick={onLogout} className="terra-splash-secondary">Выйти из аккаунта</button>}
        </div>
      )}
    </div>
  );
}
