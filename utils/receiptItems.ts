export type ReceiptItem = {name:string; amountKopecks:number};
export type ReceiptItems = {items:ReceiptItem[]; totalKopecks:number|null; itemsKopecks:number; matchesTotal:boolean|null};

const money=String.raw`\d{1,9}(?:[,.]\d{2})`;
const totalLine=new RegExp(String.raw`^(?:итог(?:о)?|итого к оплате|сумма к оплате|к оплате|total)\s*[:=]?\s*(${money})?(?:\s*(?:руб\.?|₽))?$`,'iu');
const priced=new RegExp(String.raw`^(.+?)\s+[=]?\s*(${money})(?:\s*(?:руб\.?|₽))?$`,'iu');
const onlyPrice=new RegExp(String.raw`^[=]?\s*(${money})(?:\s*(?:руб\.?|₽))?$`,'iu');
const calculation=new RegExp(String.raw`^(?:(.*?)\s+)?\d+(?:[.,]\d+)?\s*[xх×*]\s*${money}\s*=\s*(${money})(?:\s*₽)?$`,'iu');
const metadata=/^(?:кассовый|чек(?=\s|:|$)|приход\s*$|возврат\s|(?:ооо|ип|ао|пао|инн|нДС|без ндс|ккт|рн|зн|фн|фд|фп|фпд|кассир|смена|наличными|безналичными|электронными|сдача|скидка|телефон)(?=\s|:|$))|(?:www\.|https?:\/\/|@)|^\d{2}[./]\d{2}[./]\d{2,4}/iu;
const letters=/[а-яёa-z]/giu;
const toKopecks=(v:string)=>{const [w,f]=v.replace(',','.').split('.');return Number(w)*100+Number(f);};
const nameOf=(v:string)=>v.replace(/^\d{1,3}[.)]\s*/u,'').trim();
const plausible=(v:string)=>v.length>=3&&(v.match(letters)?.length??0)>=3&&!metadata.test(v)&&!totalLine.test(v);

export function parseReceiptItems(text:string):ReceiptItems {
 const items:ReceiptItem[]=[];
 let totalKopecks:number|null=null,pending='';
 const rows=text.split(/\r?\n/).slice(0,500).map(row=>row.trim().replace(/\s+/gu,' ')).filter(Boolean);
 for(let i=0;i<rows.length;i++){
  const row=rows[i];
  const total=totalLine.exec(row);
  if(total){const value=total[1]??onlyPrice.exec(rows[i+1]??'')?.[1];if(value)totalKopecks=toKopecks(value);break;}
  if(metadata.test(row)){pending='';continue;}
  const formula=calculation.exec(row);
  if(formula){
   const name=nameOf(formula[1]||pending);
   if(plausible(name))items.push({name,amountKopecks:toKopecks(formula[2])});
   pending='';continue;
  }
  const explicit=priced.exec(row);
  if(explicit){
   const name=nameOf(explicit[1]);
   if(plausible(name)&&!/[×=*]\s*$/u.test(name))items.push({name,amountKopecks:toKopecks(explicit[2])});
   pending='';continue;
  }
  pending=plausible(nameOf(row))?nameOf(row):'';
 }
 const itemsKopecks=items.reduce((sum,item)=>sum+item.amountKopecks,0);
 return {items,totalKopecks,itemsKopecks,matchesTotal:totalKopecks===null||!items.length?null:itemsKopecks===totalKopecks};
}
