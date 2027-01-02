/** Reconcile only the very same Firestore document, never fuzzy-match bank rows. */
export function reconcileConfirmedTransaction<T extends {id:string}>(rows:readonly T[],confirmed:T):T[]{
 let found=false;
 const result=rows.filter(row=>{
  if(row.id!==confirmed.id)return true;
  if(found)return false;
  found=true;return true;
 });
 // The listener may already contain a newer authoritative version of this row.
 return found?result:[confirmed,...result];
}

/** Safe diagnostics for both individual and duplicate-review deletion. */
export function transactionDeleteError(error:unknown):string{
 const e=error as {code?:unknown;message?:unknown}|null;
 const code=typeof e?.code==='string'?e.code.replace(/^firestore\//,''):'';
 switch(code){
  case 'permission-denied':return 'Нет прав на удаление (permission-denied). Проверьте доступ к записи и историю операций.';
  case 'unauthenticated':return 'Для удаления требуется повторный вход (unauthenticated).';
  case 'resource-exhausted':return 'Сервер ограничил удаление: превышен лимит Firestore (resource-exhausted). Проверьте историю операций перед повторной попыткой.';
  case 'unavailable':case 'deadline-exceeded':case 'internal':case 'unknown':case 'cancelled':case 'data-loss':
   return 'Удаление не подтверждено ('+code+'). Проверьте историю операций перед повторной попыткой.';
  case 'aborted':return 'Конфликт при удалении (aborted). Проверьте, осталась ли операция в истории.';
  case 'failed-precondition':return 'Условие удаления не выполнено (failed-precondition). Проверьте историю операций.';
  case 'not-found':return 'Связанная запись не найдена (not-found). Проверьте историю операций.';
  case 'invalid-argument':case 'out-of-range':case 'unimplemented':
   return 'Сервер отклонил удаление ('+code+').';
 }
 const known=[
  'Операция недоступна',
  'Слишком большой выбор. Выберите меньший период или меньше дублей (до 450 операций и 500 проверяемых записей).',
  'История изменилась. Откройте проверку заново: ничего не удалено.',
  'Есть связанные платежи или переводы. Удалите их отдельно после сверки.',
  'Профиль или режим изменился. Откройте проверку заново.',
  'Для каждой удаляемой записи должен остаться непосредственно совпадающий дубль. Измените выбор.',
  'Есть операции с некорректными исходными данными. Проверьте их отдельно.',
  'Операция изменилась. Откройте её заново.',
  'Аккаунт или режим изменился',
  'Профиль или режим изменился. Откройте операцию заново.',
  'Участник операции недоступен. Проверьте состав семьи.',
  'В личном режиме доступны только собственные операции',
  'Сеанс изменился. Проверьте историю операций.',
  'Семейное пространство не загружено. Удаление не выполнено.',
  'Нельзя удалить перевод без привязанной накопительной цели',
  'Накопительная цель не найдена: удаление отменено',
  'Некорректная сумма или связь перевода. Сначала выполните сверку.',
  'Накопительная цель недоступна в текущем режиме. Сначала выполните сверку.',
  'Некорректный остаток накопительной цели. Удаление отменено.',
  'В выбранных операциях есть переводы в накопления. Удалите их по одной через карточку операции, чтобы баланс цели изменился вместе с записью.'
 ];
 if(typeof e?.message==='string'&&known.includes(e.message))return e.message;
 return 'Удаление не подтверждено. Проверьте историю операций. Код: TX-DELETE.';
}

/** An editor cannot silently overwrite a payment link repaired after opening. */
export type PaymentLinkSnapshot={linkedExpenseId?:string|null;linkedDebtId?:string|null};
export function assertPaymentLinksUnchanged(expected:PaymentLinkSnapshot,stored:PaymentLinkSnapshot){
 if((expected.linkedExpenseId||null)!==(stored.linkedExpenseId||null)||(expected.linkedDebtId||null)!==(stored.linkedDebtId||null))throw new Error('Связь операции изменилась. Откройте её заново.');
}
