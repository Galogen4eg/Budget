import React from 'react';

export default function DrillDownEmpty(){
 return <div data-testid="drilldown-empty" role="status" className="py-6 px-3 text-center">
  <p className="text-sm font-semibold text-[var(--terra-ink)]">Операции не найдены</p>
  <p className="mt-1 text-xs text-[var(--terra-muted)]">Попробуйте изменить запрос или фильтры</p>
 </div>;
}
