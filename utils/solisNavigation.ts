import type {MenuTab} from './menuNavigation.ts';

export const SOLIS_HUBS=['overview','operations','finance','home','family'] as const;
export type SolisHub=typeof SOLIS_HUBS[number];
export type SolisRoute={hub:SolisHub;section:string;tab:MenuTab};
export type SolisLedgerIntent={id:number;scope:string;memberId:string};
const canonical:Record<MenuTab,SolisRoute>={
 overview:{hub:'overview',section:'overview',tab:'overview'},
 budget:{hub:'operations',section:'txs',tab:'budget'},
 plans:{hub:'home',section:'calendar',tab:'plans'},
 shopping:{hub:'home',section:'shopping',tab:'shopping'},
 chat:{hub:'family',section:'chat',tab:'chat'},
 services:{hub:'home',section:'services',tab:'services'}
};
export function solisCanonical(tab:string):SolisRoute{return canonical[tab as MenuTab]??canonical.overview;}
export function solisService(service:'menu'|'wallet'|'receipts'|'debts'):SolisRoute{
 if(service==='debts')return {hub:'finance',section:'debts',tab:'services'};
 if(service==='receipts')return {hub:'operations',section:'receipts',tab:'services'};
 return {hub:'home',section:service==='wallet'?'wallet':'services',tab:'services'};
}
/** Preferences filter discovery only. They are never authority for a financial
 * mutation. Explicit old overview/service shortcuts retain canonical reachability. */
export function solisHubDefault(hub:SolisHub,visible:readonly MenuTab[]):SolisRoute|null{
 if(hub==='overview')return canonical.overview;
 if(hub==='operations')return visible.includes('budget')?canonical.budget:visible.includes('services')?solisService('receipts'):null;
 if(hub==='finance')return visible.includes('budget')?{hub,section:'payments',tab:'budget'}:visible.includes('services')?solisService('debts'):null;
 if(hub==='family')return visible.includes('chat')?{hub,section:'space',tab:'chat'}:null;
 const tab=(['shopping','plans','services'] as const).find(id=>visible.includes(id));
 return tab?canonical[tab]:null;
}
export function solisVisibleHubs(visible:readonly MenuTab[]){return SOLIS_HUBS.filter(hub=>solisHubDefault(hub,visible)!==null);}
export const SOLIS_HUB_LABELS:Record<SolisHub,string>={overview:'Обзор',operations:'Операции',finance:'Финансы',home:'Дом и планы',family:'Семья'};
export function solisMonthLabel(date:Date){
 const raw=date.toLocaleString('ru-RU',{month:'long',year:'numeric'}).replace(/\s+г\.?$/u,'');
 return raw.charAt(0).toUpperCase()+raw.slice(1);
}
