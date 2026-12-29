import React from 'react';
export function NoOrphanMoney({formatted}:{formatted:string}){const last=formatted.match(/[^\s]+$/u);return last?<>{formatted.slice(0,last.index)}<span className="warm-money-tail">{last[0]} ₽</span></>:<>{formatted} ₽</>;}
