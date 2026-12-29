import React from 'react';
import {motion} from 'framer-motion';
import {useWarmReducedMotion as useReducedMotion} from '../../hooks/useWarmFeedback';
import {formatBudgetMoney} from '../../utils/budgetFinancialMath';
import {formatAnalyticsShare} from '../../utils/analyticsPresentation';
import {warmCategoryDelta,type WarmCategoryComparison} from '../../utils/warmFlows';
export function WarmFlowRail({share,index=0,comparison,label}:{share:number;index?:number;comparison?:WarmCategoryComparison;label?:string}){
 const reduced=Boolean(useReducedMotion()),value=Number.isFinite(share)?Math.max(0,Math.min(share,100)):0;
 return <span className="warm-flow-rail" data-category-share-rail>
 <span className="warm-flow-track" data-category-share-track aria-hidden="true" style={{'--warm-final-share':value+'%'} as React.CSSProperties}>{reduced?<span className="warm-flow-fill" data-category-share-fill style={{width:value+'%'}}/>:<motion.span className="warm-flow-fill" data-category-share-fill initial={{width:'0%'}} animate={{width:value+'%'}} transition={{duration:.48,delay:Math.min(index,8)*.035,ease:[.22,1,.36,1]}}/>}</span>
 <span className="warm-flow-share" data-category-share>{label??formatAnalyticsShare(value)}</span>
 {comparison&&<><span className="warm-flow-ghost-track" aria-hidden="true"><span className="warm-flow-ghost" style={{width:comparison.previousShare+'%'}}/></span><span className="warm-flow-ghost-value" aria-label={'Доля прошлого месяца: '+formatAnalyticsShare(comparison.previousShare)}>{formatAnalyticsShare(comparison.previousShare)}</span><span className="warm-flow-compare">Первые {comparison.days} дн.: сейчас {formatBudgetMoney(comparison.currentComparable)} ₽ · было {formatBudgetMoney(comparison.previousAmount)} ₽ · {warmCategoryDelta(comparison.delta)}</span></>}
 </span>;
}
