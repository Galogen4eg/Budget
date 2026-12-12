// No network or persistence here: render the current complete shopping snapshot.
const esc=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const clean=value=>String(value??'').replace(/\s+/g,' ').trim().slice(0,180);
export function shoppingTelegramBody(items,template=''){
 const rows=items.map(item=>({id:String(item.id),title:clean(item.title),amount:clean(item.amount),unit:clean(item.unit),done:Boolean(item.completed)}))
   .sort((a,b)=>Number(a.done)-Number(b.done)||a.title.localeCompare(b.title,'ru')||a.id.localeCompare(b.id));
 const remaining=rows.filter(row=>!row.done).length;
 const lines=[];let size=0,omitted=0;
 for(const row of rows){
   const label=esc(row.title)+(row.amount?' · '+esc(row.amount)+(row.unit?' '+esc(row.unit):''):'');
   const line=row.done?'✓ <s>'+label+'</s>':'☐ '+label;
   if(size+line.length>2850){omitted++;continue;}
   if(row.done&&lines.length&&!lines.some(l=>l.startsWith('✓')))lines.push('');
   lines.push(line);size+=line.length+1;
 }
 if(omitted)lines.push('… Ещё позиций: '+omitted+'. Полный список в Budget.');
 const list=lines.join('\n')||'Список пока пуст.';
 const defaults='<b>🛒 Список покупок</b>\n\n'+(rows.length?(remaining?'Осталось купить: '+remaining+' из '+rows.length:'Все куплено!'):'Нет товаров')+'\n\n'+list;
 if(!template.trim()||template.trim()==='🛒 *Список покупок* ({date})\n\n{items}')return defaults;
 // Keep a custom template, but escape user-entered HTML and support legacy bold.
 const pattern=esc(template.slice(0,500)).replace(/\*([^*\n]+)\*/g,'<b>$1</b>');
 // Limit repeated placeholders so Telegram never receives an oversized message.
 const custom=pattern.replaceAll('{total}',String(remaining)).replaceAll('{date}',new Date().toLocaleDateString('ru-RU')).replace('{items}',()=>list);
 return (pattern.includes('{items}')?custom:custom+'\n\n'+list);
}
export function shoppingTelegramHtml(body,date=new Date()){
 const stamp=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
 return body+'\n\n<i>Обновлено: '+esc(stamp)+'</i>\n<a href="https://budget-omega-jade.vercel.app/">Открыть Budget</a>';
}
export function validShoppingMessage(state,binding){
 return state?.binding===binding&&Number.isSafeInteger(state.lastShoppingMessageId)&&state.lastShoppingMessageId>0;
}
export function shoppingSyncDecision(state,binding,manual,now){
 if(state?.lease?.until>now)return 'busy';
 if(!manual&&!validShoppingMessage(state,binding))return 'inactive';
 return 'proceed';
}
