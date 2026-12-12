// Shared, side-effect-free Telegram notification copy. HTML is escaped at the boundary.
const budgetUrl = 'https://budget-omega-jade.vercel.app/';
const escapeHtml = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function plural(n,one,few,many){
  const last=n%10, tens=n%100;
  return tens>=11&&tens<=14?many:last===1?one:last>=2&&last<=4?few:many;
}
function count(n,one,few,many){return n+' '+plural(n,one,few,many);}
function leadText(lead){
  if(lead===0)return 'На момент начала';
  const days=Math.floor(lead/1440),hours=Math.floor(lead%1440/60),minutes=lead%60;
  return 'За '+[
    days&&count(days,'день','дня','дней'),
    hours&&count(hours,'час','часа','часов'),
    minutes&&count(minutes,'минуту','минуты','минут')
  ].filter(Boolean).join(' ');
}
function readableDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return escapeHtml(date||'');
  const value=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(value.getTime())||value.toISOString().slice(0,10)!==date)return escapeHtml(date);
  const fmt=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});
  const weekday=new Intl.DateTimeFormat('ru-RU',{weekday:'long',timeZone:'UTC'});
  return fmt.format(value)+', '+weekday.format(value);
}
export function calendarNotificationHtml(reminder,triggerMinute,timeZone){
  const payment=reminder.kind==='payment'||String(reminder.id||'').startsWith('mandatory:');
  const title=String(reminder.title||'Событие').trim().slice(0,400)||'Событие';
  const date=readableDate(reminder.date);
  let time='';
  if(!payment&&Number.isFinite(triggerMinute)&&Number.isSafeInteger(reminder.lead)&&reminder.lead>=0){
    try{
      time=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone})
        .format(new Date(triggerMinute+reminder.lead*60000));
    }catch{/* Old or invalid schedule metadata must not prevent delivery. */}
  }
  const heading=payment?'Budget · Платёж':'Budget · Напоминание';
  return [heading,'<b>'+escapeHtml(payment?title.replace(/^Оплатить:\s*/,''):title)+'</b>','',
    (payment?'Срок: ':'')+date+(time?' · '+time:''),'Напоминание: '+leadText(reminder.lead).toLowerCase()].join('\n');
}
export function alfaImportNotificationHtml(summary,pending){
  const created=summary.created,existing=summary.existing;
  const lines=['<b>Импорт Альфа-Банка</b>','',
    (created?('Добавлено '+count(created,'новая операция','новые операции','новых операций')):'Новых операций нет')+
    (existing?', '+existing+' уже учтено.':'.')];
  if(pending||summary.unverified||summary.deferred){
    lines.push('','<b>Требуется внимание</b>');
    if(pending)lines.push(count(pending,'операция ожидает разбора','операции ожидают разбора','операций ожидают разбора')+'.');
    if(summary.unverified)lines.push(count(summary.unverified,'строка без подтверждения','строки без подтверждения','строк без подтверждения')+'.');
    if(summary.deferred)lines.push(count(summary.deferred,'выписка с ошибкой','выписки с ошибкой','выписок с ошибкой')+'.');
  }
  lines.push('','<a href="'+budgetUrl+'">Открыть Budget</a>');
  return lines.join('\n');
}
