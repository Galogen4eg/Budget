import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCategoryIconId} from '../utils/categoryIconId.ts';

test('canonical category icon IDs remain unchanged',()=>{
 for(const icon of ['Landmark','Briefcase','Heart','Car','ShoppingBasket','Utensils','Beer','ArrowRightLeft','BookOpen'])assert.equal(resolveCategoryIconId(icon),icon);
});
test('legacy category icon IDs resolve to their matching Lucide icons',()=>{
 const pairs={shopping_basket:'ShoppingBasket',restaurant:'Utensils',local_cafe:'Coffee',home:'Home',directions_car:'Car',medical_services:'HeartPulse',fitness_center:'Dumbbell',school:'GraduationCap',child_care:'Baby',pets:'Dog',payments:'CreditCard',bolt:'Zap',flight:'Plane',sports_esports:'Gamepad2',local_mall:'ShoppingBag',content_cut:'Scissors',local_gas_station:'Fuel',construction:'Wrench',receipt_long:'FileText',movie:'Film',park:'Trees',fastfood:'FastForward',checkroom:'Shirt',savings:'PiggyBank',storefront:'Store'};
 for(const [old,current] of Object.entries(pairs))assert.equal(resolveCategoryIconId(old),current,old);
});
test('missing icons get a fallback; unknown IDs are not rewritten',()=>{
 assert.equal(resolveCategoryIconId(undefined),'ShoppingBag');assert.equal(resolveCategoryIconId(''),'ShoppingBag');
 for(const icon of ['CustomFutureIcon','constructor','__proto__'])assert.equal(resolveCategoryIconId(icon),icon);
});
