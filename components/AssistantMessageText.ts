import {createElement as h,type ReactNode} from 'react';

// Small deliberately bounded Markdown subset for assistant responses. All
// untrusted content remains React text nodes: no HTML parsing, arbitrary URLs,
// images, external requests or model-generated interactive controls.
type Block=
 | {kind:'paragraph';lines:string[]}
 | {kind:'heading';text:string;level:number}
 | {kind:'list';ordered:boolean;start:number;items:{text:string;depth:number}[]}
 | {kind:'code';text:string}
 | {kind:'quote';lines:string[]}
 | {kind:'rule'}
 | {kind:'table';header:string[];rows:string[][]};
const heading=/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const list=/^([ \t]*)(?:([-+*•])\s+|(\d{1,9})[.)]\s+)(.+)$/;
const fence=/^\s{0,3}(\x60{3,}|~{3,}).*$/;
const quote=/^\s{0,3}>\s?(.*)$/;
const rule=/^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
function cells(line:string):string[]{
 const s=line.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'');
 return s.split(/(?<!\\)\|/).map(x=>x.trim().replace(/\\\|/g,'|'));
}
function tableHeader(lines:string[],i:number){
 if(i+1>=lines.length||!lines[i].includes('|')||!lines[i+1].includes('|'))return null;
 const header=cells(lines[i]),separator=cells(lines[i+1]);
 return header.length>=2&&header.length===separator.length&&separator.every(x=>/^:?-{3,}:?$/.test(x))?header:null;
}
export function parseAssistantBlocks(text:string):Block[]{
 const lines=text.replace(/\r\n?/g,'\n').split('\n'),out:Block[]=[];
 let i=0;
 while(i<lines.length){
  const line=lines[i];
  if(!line.trim()){i++;continue;}
  const f=fence.exec(line);
  if(f){
   const code:string[]=[];i++;
   const close=new RegExp('^\\s{0,3}'+f[1][0]+'{'+f[1].length+',}\\s*$');
   while(i<lines.length&&!close.test(lines[i]))code.push(lines[i++]);
   if(i<lines.length)i++;
   out.push({kind:'code',text:code.join('\n')});continue;
  }
  const head=heading.exec(line);
  if(head){out.push({kind:'heading',level:head[1].length,text:head[2]});i++;continue;}
  if(rule.test(line)){out.push({kind:'rule'});i++;continue;}
  const header=tableHeader(lines,i);
  if(header){
   i+=2;const rows:string[][]=[];
   while(i<lines.length&&lines[i].trim()&&lines[i].includes('|')&&!fence.test(lines[i])){
    const row=cells(lines[i]);if(row.length!==header.length)break;
    rows.push(row);i++;
   }
   out.push({kind:'table',header,rows});continue;
  }
  const item=list.exec(line);
  if(item){
   const ordered=Boolean(item[3]),items:{text:string;depth:number}[]=[];
   const start=ordered?Number(item[3]):1;
   while(i<lines.length){
    const m=list.exec(lines[i]);if(!m||Boolean(m[3])!==ordered||rule.test(lines[i]))break;
    items.push({text:m[4],depth:Math.min(3,Math.floor(m[1].replace(/\t/g,'  ').length/2))});i++;
   }
   out.push({kind:'list',ordered,start,items});continue;
  }
  if(quote.test(line)){
   const content:string[]=[];
   while(i<lines.length){const m=quote.exec(lines[i]);if(!m)break;content.push(m[1]);i++;}
   out.push({kind:'quote',lines:content});continue;
  }
  const paragraph=[line];i++;
  while(i<lines.length&&lines[i].trim()&&!heading.test(lines[i])&&!rule.test(lines[i])&&!list.test(lines[i])&&!fence.test(lines[i])&&!quote.test(lines[i])&&!tableHeader(lines,i))paragraph.push(lines[i++]);
  out.push({kind:'paragraph',lines:paragraph});
 }
 return out;
}
type Inline={kind:'text'|'strong'|'em'|'code'|'strike';text:string};
export function parseAssistantInline(text:string):Inline[]{
 // Avoid recursive parsing and ambiguous underscore-in-word cases.
 const pattern=/\\([\\*_~\x60])|(\x60([^\x60\n]+)\x60)|(\*\*([^*\n]+)\*\*|__([^_\n]+)__)|(~~([^~\n]+)~~)|(\*([^*\n]+)\*|(?<![\p{L}\p{N}_])_([^_\n]+)_(?![\p{L}\p{N}_]))/gu;
 const out:Inline[]=[];let pos=0;
 for(const m of text.matchAll(pattern)){
  const start=m.index??0;
  if(start>pos)out.push({kind:'text',text:text.slice(pos,start)});
  if(m[1])out.push({kind:'text',text:m[1]});
  else if(m[2])out.push({kind:'code',text:m[3]});
  else if(m[4])out.push({kind:'strong',text:m[5]??m[6]});
  else if(m[7])out.push({kind:'strike',text:m[8]});
  else out.push({kind:'em',text:m[10]??m[11]});
  pos=start+m[0].length;
 }
 if(pos<text.length)out.push({kind:'text',text:text.slice(pos)});
 return out;
}
function inline(text:string):ReactNode[]{
 return parseAssistantInline(text).map((token,i)=>{
  if(token.kind==='text')return token.text;
  const tag=token.kind==='code'?'code':token.kind==='strike'?'s':token.kind;
  return h(tag,{key:i,className:token.kind==='code'?'rounded bg-[var(--terra-surface)] px-1 py-0.5 text-[0.9em] font-mono break-all':token.kind==='strong'?'font-semibold':undefined},token.text);
 });
}
const multiline=(lines:string[])=>inline(lines.join('\n'));
export function AssistantMessageText({text}:{text:string}){
 const blocks=parseAssistantBlocks(text);
 return h('div',{className:'min-w-0 space-y-3 text-sm leading-relaxed [overflow-wrap:anywhere]', 'data-testid':'assistant-message-text'},
 ...blocks.map((b,i)=>{
  switch(b.kind){
   case 'heading':return h('div',{key:i,role:'heading','aria-level':Math.min(6,b.level+2),className:'font-semibold leading-snug '+(b.level<=2?'text-base':'text-sm')},inline(b.text));
   case 'paragraph':return h('p',{key:i,className:'whitespace-pre-wrap'},multiline(b.lines));
   case 'list':return h(b.ordered?'ol':'ul',{key:i,...(b.ordered?{start:b.start}:{}),className:'space-y-1.5 pl-5 '+(b.ordered?'list-decimal':'list-disc')},b.items.map((item,k)=>h('li',{key:k,style:item.depth?{marginInlineStart:item.depth*12}:undefined},inline(item.text))));
   case 'quote':return h('blockquote',{key:i,className:'border-l-2 border-[var(--terra-border)] pl-3 whitespace-pre-wrap text-[var(--terra-muted)]'},multiline(b.lines));
   case 'rule':return h('hr',{key:i,className:'border-[var(--terra-border)]'});
   case 'code':return h('pre',{key:i,tabIndex:0,className:'max-w-full overflow-x-auto rounded-lg bg-[var(--terra-surface)] p-3 text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]','aria-label':'Блок кода'},h('code',null,b.text));
   case 'table':return h('div',{key:i,tabIndex:0,role:'region','aria-label':'Таблица ответа','data-testid':'assistant-message-table',className:'max-w-full overflow-x-auto rounded-lg border border-[var(--terra-border)] focus-visible:ring-2 focus-visible:ring-[var(--terra-focus)]'},
    h('table',{className:'w-full min-w-max border-collapse text-left text-xs leading-relaxed'},
     h('thead',{className:'bg-[var(--terra-surface)]'},h('tr',null,b.header.map((cell,k)=>h('th',{key:k,scope:'col',className:'px-3 py-2 font-semibold whitespace-normal max-w-[220px]'},inline(cell))))),
     h('tbody',null,b.rows.map((row,k)=>h('tr',{key:k,className:'border-t border-[var(--terra-border)]'},row.map((cell,j)=>h('td',{key:j,className:'px-3 py-2 align-top whitespace-normal max-w-[220px]'},inline(cell))))))));
  }
 }));
}
