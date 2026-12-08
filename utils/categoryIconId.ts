/** Display aliases only: existing stored category IDs are never migrated here. */
const aliases:Readonly<Record<string,string>>={
 shopping_basket:'ShoppingBasket',restaurant:'Utensils',local_cafe:'Coffee',home:'Home',directions_car:'Car',
 medical_services:'HeartPulse',fitness_center:'Dumbbell',school:'GraduationCap',child_care:'Baby',pets:'Dog',
 payments:'CreditCard',bolt:'Zap',flight:'Plane',sports_esports:'Gamepad2',local_mall:'ShoppingBag',
 content_cut:'Scissors',local_gas_station:'Fuel',construction:'Wrench',receipt_long:'FileText',movie:'Film',
 park:'Trees',fastfood:'FastForward',checkroom:'Shirt',savings:'PiggyBank',storefront:'Store',
};
export function resolveCategoryIconId(icon:string|undefined):string{
 return icon?(Object.prototype.hasOwnProperty.call(aliases,icon)?aliases[icon]:icon):'ShoppingBag';
}
