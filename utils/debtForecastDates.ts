/** Calendar-only projection anchored to a recorded due date, not a bank schedule. */
export function forecastDebtDates(dueDate: string | undefined, now: Date, count=6) {
  const match=dueDate?.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if(!match||!Number.isFinite(now.getTime())||!Number.isSafeInteger(count)||count<=0||count>60)return [];
  const [,y,m,d]=match;
  const year=Number(y),month=Number(m)-1,day=Number(d);
  const anchor=new Date(year,month,day);
  if(anchor.getFullYear()!==year||anchor.getMonth()!==month||anchor.getDate()!==day)return [];
  const currentMonth=now.getFullYear()*12+now.getMonth();
  const firstMonth=Math.max(currentMonth,year*12+month);
  return Array.from({length:count},(_,i)=>{
    const index=firstMonth+i;
    const targetYear=Math.floor(index/12),targetMonth=index%12;
    const lastDay=new Date(targetYear,targetMonth+1,0).getDate();
    return {date:new Date(targetYear,targetMonth,Math.min(day,lastDay)),isCurrentMonth:index===currentMonth};
  });
}
