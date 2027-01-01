import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('offline real transaction reports network loss before stale member identity, preserves online owner guard and draft',()=>{
 const source=readFileSync(new URL('../components/AddTransactionModal.tsx',import.meta.url),'utf8');
 const save=source.slice(source.indexOf('const handleSave = async () =>'),source.indexOf('const savedDate=transactionEditorTimestamp'));
 const lock=save.indexOf('if (mutationPending.current || savedMutation.current || isConfirmingDelete) return;');
 const reset=save.indexOf('setValidationError(null)');
 const offline=save.indexOf("if(!previewMode&&typeof navigator!=='undefined'&&!navigator.onLine)");
 const linked=save.indexOf('if(initialTransaction&&');
 const member=save.indexOf('if (!members.some(m => m.id === memberId))');
 const amount=save.indexOf('const normalizedAmount=');
 assert.ok(lock>=0&&reset>lock&&offline>reset&&linked>offline&&member>linked&&amount>member);
 const early=save.slice(offline,linked);
 assert.match(early,/Нет соединения. Операция не отправлена. Восстановите сеть, не закрывая форму./);
 assert.match(early,/return;/);
 assert.doesNotMatch(early,/setAmount|setMemberId|onSubmit|onClose|mutationPending.current=true/);
 assert.match(save.slice(member,amount),/Не удалось определить владельца операции. Проверьте профиль./);
});
