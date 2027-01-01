import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {overviewAttention,overviewHistoryGroups,formatPeriodComparisonPercent,overviewWidgetOrder,moveOverviewWidget} from '../utils/overviewPresentation.ts';
import {normalizeCategoryBudget,categoryBudgetIssues,buildCategoryBudgetRows} from '../utils/budgetPlanning.ts';
import {hasLegacyAmountIssue} from '../utils/legacyAmountDiagnostics.ts';
import {categoryMutationKey,beginCategoryWrite} from '../utils/categoryMutationGuard.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('canonical local dates group literal date-only and offset timestamps; future cannot become today',()=>{
 const now=new Date(2027,0,1,12),rows=[{id:'a',date:'2027-01-01',type:'expense',amount:12.34,category:'missing'},{id:'b',date:'2027-01-02',type:'expense',amount:99,category:'missing'}];
 assert.deepEqual(overviewHistoryGroups(rows).map(g=>g.key),['2027-01-01','2027-01-02']);
 assert.deepEqual(overviewAttention([],rows,[],now,0).missingIds,['a']);
 const offset={...rows[0],id:'offset',date:'2026-12-31T23:30:00Z'};
 const local=new Date(offset.date),expected=local.getFullYear()===2027?['offset']:[];
 assert.deepEqual(overviewAttention([],[offset],[],now,0).missingIds,expected);
 assert.equal(overviewHistoryGroups([{date:'bad'}])[0].key,'unknown');
});
test('tiny but nonzero change is never painted as signed zero',()=>{
 assert.equal(formatPeriodComparisonPercent(.04),'рост <0,1%');
 assert.equal(formatPeriodComparisonPercent(-.04),'снижение <0,1%');
 assert.equal(formatPeriodComparisonPercent(0),'0%');
 assert.match(read('components/overview/OverviewExpenseChart.tsx'),/formatPeriodComparisonPercent\(comparison.percent\)/);
});
test('default configurable lower widget order matches actual order, moves up/down and legacy explicit order preserved',()=>{
 const defaults=['recent_transactions','category_analysis','month_chart','shopping','week_events'];
 assert.deepEqual(overviewWidgetOrder([]),defaults);
 const below=moveOverviewWidget([],'month_chart',1);
 assert.deepEqual(overviewWidgetOrder(below),['recent_transactions','category_analysis','shopping','month_chart','week_events']);
 assert.deepEqual(overviewWidgetOrder(moveOverviewWidget(below,'month_chart',-1)),defaults);
 const legacy=['month_chart','category_analysis','recent_transactions','shopping','week_events'];
 assert.deepEqual(overviewWidgetOrder(legacy.map((id,overviewOrder)=>({id,overviewOrder}))),legacy);
 const settings=read('components/SettingsModal.tsx');assert.match(settings,/мини-график не входит в этот список/);assert.doesNotMatch(settings,/перестановки действуют внутри указанных колонок/);
});
test('subcent/negative/orphan limits are diagnosed and excluded, positive historical rounding remains display-only',()=>{
 const categories=[{id:'food',label:'Еда'},{id:'tiny',label:'Малый'},{id:'negative',label:'Минус'}];
 const limits={food:5000.199,tiny:.001,negative:-10,hidden:5};
 assert.equal(normalizeCategoryBudget(.001),null);assert.equal(normalizeCategoryBudget(.009),null);
 assert.equal(normalizeCategoryBudget(5000.199),5000.2);
 assert.deepEqual(categoryBudgetIssues(categories,limits).map(x=>[x.id,x.issue]),[['tiny','invalid'],['negative','invalid'],['hidden','orphan']]);
 assert.deepEqual(buildCategoryBudgetRows([],categories,limits).map(x=>[x.categoryId,x.limit]),[['food',5000.2]]);
 assert.equal(limits.food,5000.199);
 assert.match(read('components/BudgetPlanningPanel.tsx'),/Удалить только сохранённый лимит\? Операции и категории не изменятся/);
});
test('legacy amount diagnosis does not reinterpret explicit positive refund-as-income or change sanitizer',()=>{
 assert.equal(hasLegacyAmountIssue({amount:-20}),true);assert.equal(hasLegacyAmountIssue({amount:.001}),true);
 assert.equal(hasLegacyAmountIssue({amount:20,type:'income'}),false);assert.equal(hasLegacyAmountIssue({amount:0}),true);
 assert.match(read('contexts/DataContext.tsx'),/Number.isFinite\(num\) \? Math.abs\(num\) : 0/);
});
test('synchronous logical category guard rejects duplicate activation, different phantom id; scoped bundle atomic',()=>{
 const a={id:'a',label:' Еда ',parentId:'p'},b={...a,id:'b',label:'еда'};
 const key=categoryMutationKey('f','u',a);assert.equal(key,categoryMutationKey('f','u',b));
 const pending=new Set(),release=beginCategoryWrite(pending,key,a.id,undefined);
 assert.throws(()=>beginCategoryWrite(pending,key,b.id,undefined));release();
 assert.throws(()=>beginCategoryWrite(pending,key,b.id,a.id));
 const app=read('App.tsx');assert.match(app,/if\(rows.length===1\)await addItem\(familyId,'categories',rows\[0\]\);else await addItemsBatch\(familyId,'categories',\[\.\.\.rows\]\)/);
 for(const name of ['DesktopCategoryPickerModal','MobileCategoryPickerModal']){
  const source=read('components/'+name+'.tsx');
  assert.match(source,/if \(categorySavePending.current \|\| !onAddCategory\) return;/);
  assert.match(source,/categorySavePending.current=true;setIsConfirming\(true\)/);
  assert.match(source,/await onAddCategoryBundle\(pendingCategories\)/);
 }
 assert.match(read('components/CategoryPickerAccordion.tsx'),/categorySavePending.current=true;setIsSavingCategory/);
});
test('catalog scope readiness uses same existing metadata listener and confirmed only, never seeds on transient empty; raw members not exposed',()=>{
 const d=read('contexts/DataContext.tsx'),app=read('App.tsx');
 assert.match(d,/subscribeToWorkspaceCollection\(familyId,'categories'/);
 assert.match(d,/if\(!active\|\|workspaceScopeRef.current!==scope\)return/);
 assert.match(d,/if\(status!=='ready'\)/);
 assert.match(d,/const visibleCategories=!familyId\?\(isOfflineMode\?demoCategories:\[\]\):catalogRead.scope===workspaceScope&&catalogRead.confirmed\?categories:\[\]/);
 assert.match(d,/members:visibleMembers, setMembers:scopedMembersSetter/);
 assert.doesNotMatch(d,/addItemsBatch\(familyId, 'categories', INITIAL_CATEGORIES\)/);
 assert.match(app,/const stillCurrent=beginMemberMutation\(\)/);
 assert.match(app,/if\(!stillCurrent\(\)\)throw new Error\('Семейный аккаунт изменился/);
 assert.match(d,/catalogReadRef.current.scope!==scope\|\|catalogReadRef.current.status!=='ready'/);
});

import {categoryLimitEntry,categoryLimitKey,assertCategoryLimitUnchanged,replaceCategoryLimit} from '../utils/categoryLimitMutation.ts';
import {categoriesForType} from '../utils/categoryCatalog.ts';
test('explicit limit CAS preserves every unrelated key, honors exact expected value and splits scope',()=>{
 const initial={food:100,'orphan.key':5,negative:-1,zero:0};
 const expected=categoryLimitEntry(initial,'orphan.key');
 assert.deepEqual(expected,{exists:true,value:5});
 assertCategoryLimitUnchanged(initial,'orphan.key',expected);
 assert.throws(()=>assertCategoryLimitUnchanged({...initial,'orphan.key':6},'orphan.key',expected));
 assert.throws(()=>assertCategoryLimitUnchanged({food:100},'orphan.key',expected));
 assert.deepEqual(replaceCategoryLimit(initial,'orphan.key',null),{food:100,negative:-1,zero:0});
 assert.deepEqual(categoryLimitEntry(initial,'absent'),{exists:false});
 assert.equal(categoryLimitKey('personal'),'personalCategoryBudgets');assert.equal(categoryLimitKey('shared'),'categoryBudgets');
 const db=read('utils/db.ts'),panel=read('components/BudgetPlanningPanel.tsx');
 assert.match(db,/assertCategoryLimitUnchanged\(current.data\(\)\?\.\[key\],id,expected\)/);
 assert.match(db,/t.update\(ref,new FieldPath\(key,id\),deleteField\(\)\)/);
 assert.match(panel,/await updateCategoryLimit\(id,categoryLimitEntry\(limits,id\),null\);toast.success/);
});
test('demo catalog is separately initialized and populated, mini graph independent of widget ranks, accordion type filtering',()=>{
 const d=read('contexts/DataContext.tsx'),overview=read('components/TerraOverview.tsx'),accordion=read('components/CategoryPickerAccordion.tsx');
 assert.match(d,/const \[demoCategories,setDemoCategories\]=useState<Category\[\]>\(INITIAL_CATEGORIES\)/);
 assert.match(d,/loadLocal\('demo_categories',setDemoCategories,INITIAL_CATEGORIES\)/);
 assert.match(d,/familyId\?setCategories:setDemoCategories/);
 assert.match(overview,/const chartInSummary=widgetVisible\('month_chart'\)/);
 assert.match(overview,/const mobileChartLeads=widgetVisible\('month_chart'\)/);
 const rows=[{id:'salary-like',label:'Премия',transactionType:'income'},{id:'tax-like',label:'Премия'}];
 assert.equal(categoriesForType(rows,'income')[0].id,'salary-like');assert.equal(categoriesForType(rows,'expense')[0].id,'tax-like');
 assert.match(accordion,/const duplicate = categoriesForType\(categories,transactionType\?\?'expense'\).find/);
});

import {validCategoryLimitWrite,assertCategoryDeletionWithoutLimit} from '../utils/categoryLimitMutation.ts';
test('new category limits require whole positive kopecks; legacy amount rules are not changed',()=>{
 for(const amount of [0.001,0.009,0.011,12.345,0,-1,NaN,Infinity,'10',1e15])assert.equal(validCategoryLimitWrite(amount),false,String(amount));
 for(const amount of [.01,.29,1.01,12.34,100,99999.99])assert.equal(validCategoryLimitWrite(amount),true,String(amount));
 assert.equal(normalizeCategoryBudget(5000.199),5000.2);
});
test('category deletion and limit set share transactional conflict documents; orphan deletion is still possible',()=>{
 assert.doesNotThrow(()=>assertCategoryDeletionWithoutLimit({food:100},{personal:25},'orphan'));
 assert.throws(()=>assertCategoryDeletionWithoutLimit({orphan:0},{personal:25},'orphan'));
 assert.throws(()=>assertCategoryDeletionWithoutLimit({food:100},{orphan:-1},'orphan'));
 const db=read('utils/db.ts'),app=read('App.tsx');
 const save=db.slice(db.indexOf('export async function saveCategoryLimit'),db.indexOf('export async function deleteCategoryWithoutLimits'));
 assert.match(save,/const category=next===null\?null:await t.get\(doc\(db,'families',familyId,'categories',id\)\)/);
 assert.match(save,/if\(category&&!category.exists\(\)\)throw/);
 const removal=db.slice(db.indexOf('export async function deleteCategoryWithoutLimits'),db.indexOf('export async function saveSavingsAccountOpening'));
 assert.match(removal,/family.data\(\).members.length!==1\|\|family.data\(\).members\[0\]!==uid/);
 assert.match(removal,/const category=await t.get\(ref\)/);
 assert.match(removal,/const shared=await t.get\(doc\(db,'families',familyId,'config','settings'\)\)/);
 assert.match(removal,/const personal=await t.get\(doc\(db,'families',familyId,'members',uid,'config','settings'\)\)/);
 assert.match(removal,/assertCategoryDeletionWithoutLimit\(shared.data\(\)\?\.categoryBudgets,personal.data\(\)\?\.personalCategoryBudgets,expected.id\);\s*t.delete\(ref\)/);
 assert.match(app,/await deleteCategoryWithoutLimits\(familyId,user.uid,familyWorkspace.ownMemberId,cat\)/);
});
