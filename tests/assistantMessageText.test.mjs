import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseAssistantBlocks,parseAssistantInline,AssistantMessageText} from '../components/AssistantMessageText.ts';
import {readFileSync} from 'node:fs';
const render=text=>renderToStaticMarkup(createElement(AssistantMessageText,{text}));
test('formatting preserves paragraph and newline boundaries, renders headings and emphasized ruble sums',()=>{
 const text='## Расходы\n\nЗа месяц: **12 345,67 ₽**.\nСледующая строка.\n\n- Продукты\n- Транспорт\n\n1. Первый\n2. Второй';
 const blocks=parseAssistantBlocks(text);
 assert.deepEqual(blocks.map(b=>b.kind),['heading','paragraph','list','list']);
 const html=render(text);
 assert.match(html,/role="heading"/);
 assert.match(html,/<strong[^>]*>12 345,67 ₽<\/strong>/);
 assert.match(html,/whitespace-pre-wrap/);
 assert.ok(html.includes('Следующая строка.'));
 assert.match(html,/<ul[^>]*>.*<li[^>]*>Продукты<\/li>/s);
 assert.match(html,/<ol[^>]*>.*<li[^>]*>Первый<\/li>/s);
});
test('tables are real, scroll locally, and never drop mismatched rows',()=>{
 const text='| Категория | Сумма |\n| --- | ---: |\n| Еда | **1 234 ₽** |\n| Транспорт | 200 ₽ |\n| Несовпадающая строка |\n\nИтого: 1 434 ₽';
 const blocks=parseAssistantBlocks(text);assert.equal(blocks[0].kind,'table');
 assert.equal(blocks[0].rows.length,2);
 const html=render(text);
 assert.match(html,/<table/);assert.match(html,/scope="col"/);assert.match(html,/overflow-x-auto/);
 assert.match(html,/<strong[^>]*>1 234 ₽<\/strong>/);assert.ok(html.includes('Несовпадающая строка'));
 assert.ok(html.includes('Итого: 1 434 ₽'));
});
test('raw HTML, malicious URLs and fenced code remain inert text',()=>{
 const raw='<img src=x onerror=alert(1)> [click](javascript:alert(1))';
 const html=render(raw);
 assert.ok(!html.includes('<img'));assert.ok(!html.includes('<a '));assert.ok(html.includes('&lt;img'));
 const code=render('~~~html\n<script>alert(1)</script>\n~~~');
 assert.match(code,/<pre/);assert.ok(code.includes('&lt;script&gt;'));assert.ok(!code.includes('<script>'));
});
test('single newlines, underscores in identifiers and unmatched markup preserved',()=>{
 assert.deepEqual(parseAssistantBlocks('a\r\nb'),[{kind:'paragraph',lines:['a','b']}]);
 assert.deepEqual(parseAssistantInline('some_id and unfinished **bold'),[{kind:'text',text:'some_id and unfinished **bold'}]);
 assert.deepEqual(parseAssistantInline('*курсив* и ~~старое~~').map(t=>t.kind),['em','text','strike']);
 assert.ok(render('**').includes('**'));
});
test('assistant history shares formatting; user and error text stay plain; no HTML injection',()=>{
 const chat=readFileSync(new URL('../components/AIChat.tsx',import.meta.url),'utf8');
 const component=readFileSync(new URL('../components/AssistantMessageText.ts',import.meta.url),'utf8');
 assert.match(chat,/isUser\|\|m\.isError[\s\S]{0,300}<AssistantMessageText text=\{m\.text\}/);
 assert.doesNotMatch(component,/dangerouslySetInnerHTML|innerHTML|eval\(/);
});
