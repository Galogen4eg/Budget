import type {WidgetConfig} from '../types';
export const BUDGET_WIDGET_IDS=['budget_history','budget_calendar','budget_day','budget_payments','budget_categories','budget_limits'] as const;
export type BudgetWidgetId=typeof BUDGET_WIDGET_IDS[number];
export type BudgetWidgetLayout='mobile'|'desktop';
export type BudgetWidgetColumn='main'|'aside';
const desktopDefault:readonly BudgetWidgetId[]=['budget_history','budget_calendar','budget_day','budget_categories','budget_limits','budget_payments'];
const isBudgetWidget=(id:string)=>BUDGET_WIDGET_IDS.some(key=>key===id);
export const BUDGET_WIDGET_LABELS:Record<BudgetWidgetId,string>={budget_history:'История операций',budget_calendar:'Календарь расходов',budget_day:'Операции за день',budget_payments:'Обязательные платежи',budget_categories:'Категории расходов',budget_limits:'Лимиты и планирование'};
type Widgets=readonly WidgetConfig[]|undefined;
const find=(widgets:Widgets,id:BudgetWidgetId)=>widgets?.find(w=>w.id===id);
export const budgetWidgetVisible=(widgets:Widgets,id:BudgetWidgetId)=>find(widgets,id)?.isVisible!==false;
export function budgetWidgetColumn(widgets:Widgets,id:BudgetWidgetId):BudgetWidgetColumn{
 const column=find(widgets,id)?.budgetColumn;
 return column==='main'||column==='aside'?column:(['budget_history','budget_categories','budget_limits'] as const).some(key=>key===id)?'main':'aside';
}
const orderKey=(layout:BudgetWidgetLayout)=>layout==='mobile'?'budgetMobileOrder':'budgetDesktopOrder';
export function budgetWidgetOrder(widgets:Widgets,layout:BudgetWidgetLayout):BudgetWidgetId[]{
 const defaults=layout==='mobile'?BUDGET_WIDGET_IDS:desktopDefault;
 const rank=(id:BudgetWidgetId)=>{const n=find(widgets,id)?.[orderKey(layout)];return typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<defaults.length?n:defaults.indexOf(id);};
 return [...defaults].sort((a,b)=>rank(a)-rank(b)||defaults.indexOf(a)-defaults.indexOf(b));
}
function patchWidget(widgets:Widgets,id:BudgetWidgetId,patch:Partial<WidgetConfig>):WidgetConfig[]{
 const next:WidgetConfig={id,isVisible:true,mobile:{colSpan:2,rowSpan:1},desktop:{colSpan:1,rowSpan:1},...find(widgets,id),...patch};
 return [...(widgets??[]).filter(w=>w.id!==id),next];
}
function saveOrder(widgets:Widgets,order:readonly BudgetWidgetId[],layout:BudgetWidgetLayout):WidgetConfig[]{
 return order.reduce<WidgetConfig[]>((current,id,index)=>patchWidget(current,id,{[orderKey(layout)]:index}),[...(widgets??[])]);
}
export function moveBudgetWidget(widgets:Widgets,id:BudgetWidgetId,step:-1|1,layout:BudgetWidgetLayout):WidgetConfig[]{
 const order=budgetWidgetOrder(widgets,layout);
 const group=layout==='mobile'?order:order.filter(key=>budgetWidgetColumn(widgets,key)===budgetWidgetColumn(widgets,id));
 const i=group.indexOf(id),j=i+step;
 if(i<0||j<0||j>=group.length)return [...(widgets??[])];
 const a=order.indexOf(id),b=order.indexOf(group[j]);[order[a],order[b]]=[order[b],order[a]];
 return saveOrder(widgets,order,layout);
}
export function setBudgetWidgetVisible(widgets:Widgets,id:BudgetWidgetId,isVisible:boolean):WidgetConfig[]{return patchWidget(widgets,id,{isVisible});}
export function setBudgetWidgetColumn(widgets:Widgets,id:BudgetWidgetId,budgetColumn:BudgetWidgetColumn):WidgetConfig[]{
 if(budgetWidgetColumn(widgets,id)===budgetColumn)return [...(widgets??[])];
 const next=patchWidget(widgets,id,{budgetColumn});
 const order=budgetWidgetOrder(widgets,'desktop').filter(key=>key!==id);
 return saveOrder(next,[...order,id],'desktop');
}
export function resetBudgetWidgets(widgets:Widgets):WidgetConfig[]{return (widgets??[]).filter(w=>!isBudgetWidget(w.id));}
