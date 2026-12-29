import React from 'react';
import {rollingMoneyGroups} from '../../utils/warmKineticMoney';

/** Only the authoritative formatted total is passed in. The tracks are visual
 * and never produce or feed values to the financial model. Privacy unmounts
 * every real digit track synchronously rather than fading or blurring a value. */
export function WarmRollingMoney({formatted,privacy}:{formatted:string;privacy:boolean}){
  if(privacy)return <>••••••</>;
  const groups=rollingMoneyGroups(formatted);
  return <span className="warm-rolling-money">
    <span className="sr-only" data-warm-money-value aria-live="polite" aria-atomic="true">{formatted} ₽</span>
    <span className="warm-money-visual" aria-hidden="true">
      {groups.map((group,index)=><span className="warm-money-group" key={group.key}>
        {group.tokens.map(token=>token.digit?<span className={'warm-digit-mask'+(token.key.startsWith('fraction-')?' warm-cent':'')} key={token.key} data-warm-digit-place={token.key}>
          <span className="warm-digit-track" style={{transform:`translateY(-${Number(token.char)*1.08}em)`,transitionDelay:token.delay+'ms'}}>
            {Array.from({length:10},(_,i)=><span key={i}>{i}</span>)}
          </span>
        </span>:<span className={'warm-money-symbol'+(token.key==='decimal'?' warm-cent':'')} key={token.key}>{token.char}</span>)}
        {index===groups.length-1&&<span className="warm-currency warm-rolling-currency">₽</span>}
      </span>)}
    </span>
  </span>;
}
