// Header names only: never normalize transaction values or infer a direction.
export function normalizeAlfaHeader(value: unknown): string {
  return String(value ?? '').replace(/[\u200B\uFEFF]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}
export function findAlfaTypeColumn(headers: readonly string[]): number {
  return headers.findIndex(h => h === 'тип' || h === 'тип операции' || h === 'направление операции');
}
export function findAlfaHeaderRow(
  rows: readonly (readonly unknown[])[],
  mapping: { date?: string; amount?: string },
  keywords: { date: readonly string[]; amount: readonly string[] }
): number {
  const dates = new Set(['дата', 'дата операции', 'дата и время операции', 'date', 'transaction date', normalizeAlfaHeader(mapping.date)].filter(Boolean));
  const amounts = new Set(['сумма', 'сумма операции', 'amount', 'sum', 'расход', 'приход', normalizeAlfaHeader(mapping.amount)].filter(Boolean));
  let exact = -1;
  let fuzzy = -1;
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const headers = rows[i].map(normalizeAlfaHeader);
    const hasExact = headers.some(h => dates.has(h)) && headers.some(h => amounts.has(h));
    if (hasExact && findAlfaTypeColumn(headers) >= 0) return i;
    if (hasExact && exact < 0) exact = i;
    if (fuzzy < 0 && headers.some(h => keywords.date.some(k => h.includes(k))) &&
        headers.some(h => keywords.amount.some(k => h.includes(k)))) fuzzy = i;
  }
  return exact >= 0 ? exact : fuzzy;
}
