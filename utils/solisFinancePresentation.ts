/** Display only: a readable 4-tick scale around the actual observed buckets.
 * It does not change the stored or aggregated financial values. */
export function solisFinanceAxisMax(buckets:readonly {income:number;expense:number}[]):number{
 const peak=buckets.reduce((max,b)=>Math.max(max,...[b.income,b.expense].filter(Number.isFinite)),0);
 const rawStep=peak>0?peak*1.15/3:1;
 const magnitude=10**Math.floor(Math.log10(rawStep));
 const step=Math.max(.01,([1,2,2.5,5,10].find(v=>v>=rawStep/magnitude)??10)*magnitude);
 return step*3;
}
/** An incomplete goal must never read 100% due to rounding. */
export function solisGoalDisplayPercent(ratio:number):number{
 if(!Number.isFinite(ratio)||ratio<=0)return 0;
 return ratio>=100?100:Math.min(99.9,Math.floor(ratio*10+1e-8)/10);
}
