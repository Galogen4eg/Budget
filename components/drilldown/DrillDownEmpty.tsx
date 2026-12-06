import React from 'react';
import { TerraEmptyState } from '../TerraEmptyState';

export default function DrillDownEmpty(){
 return <TerraEmptyState data-testid="drilldown-empty" align="center" message="Операции не найдены" detail="Попробуйте изменить запрос или фильтры"/>;
}
