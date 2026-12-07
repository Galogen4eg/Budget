// A local visual claim is earned from the exact Git diff, not from a label or version.
const roots={'overview-summary':{section:'overview',root:'[data-terra-editorial="overview"]'},'budget':{section:'budget',root:'[data-terra-editorial="budget"]'},'plans':{section:'plans',root:'[data-tab-panel="plans"]'},'shopping':{section:'shopping',root:'[data-tab-panel="shopping"]'},'chat':{section:'chat',root:'[data-tab-panel="chat"]'},'services':{section:'services',root:'[data-tab-panel="services"]'}};
const componentSections={
 'components/TerraOverview.tsx':'overview','components/overview/OverviewHeaderBar.tsx':'overview','components/TerraBudget.tsx':'budget',
 'components/FamilyPlansDesktop.tsx':'plans','components/FamilyPlansMobile.tsx':'plans','components/FamilyChat.tsx':'chat',
 'components/ShoppingListDesktop.tsx':'shopping','components/ShoppingListMobile.tsx':'shopping','components/ServicesHub.tsx':'services',
};
const unitSections={
 'tests/overviewResponsiveUi.test.mjs':'overview','tests/terraV2OverviewPilot.test.mjs':'overview','tests/budgetResponsiveUi.test.mjs':'budget',
 'tests/plansCalendarUi.test.mjs':'plans','tests/shoppingResponsiveUi.test.mjs':'shopping',
};
const order=['overview','budget','plans','shopping','chat','services','settings'];
// Deliberately conservative grammar. Unsupported CSS is full risk, never silently accepted.
function scopedRules(source,root){
 const clean=source.replace(/\/\*[\s\S]*?\*\//g,'');
 if(/\\|<|\/\*|\*\/|\burl\s*\(|\bexpression\s*\(/i.test(clean))return false;
 function block(text){
  while((text=text.trim()).length){
   const start=text.indexOf('{');if(start<0)return false;
   const head=text.slice(0,start).trim();let depth=1,end=start+1;
   for(;end<text.length&&depth;end++){if(text[end]==='{')depth++;else if(text[end]==='}')depth--;}
   if(depth)return false;
   const body=text.slice(start+1,end-1);
   if(/^@(media|container)\s*\([^{};@]+\)$/.test(head)){if(!block(body))return false;}
   else if(!head.split(',').every(s=>s.trim().startsWith(root+' ')&&!/[+~;@{}]/.test(s))||/[{}@]/.test(body))return false;
   text=text.slice(end);
  }
  return true;
 }
 return block(clean);
}
function regions(source){
 const map=new Map();let valid=true;
 const outside=source.replace(/\/\* qa-scope:([a-z-]+):begin \*\/([\s\S]*?)\/\* qa-scope:\1:end \*\//g,(whole,id,body)=>{
  if(!Object.hasOwn(roots,id)||map.has(id)||body.includes('qa-scope:'))valid=false;
  map.set(id,body);return '/* qa-scope:'+id+':begin *//* qa-scope:'+id+':end */';
 });
 if((outside.match(/qa-scope:/g)||[]).length!==map.size*2)valid=false;
 return {map,outside,valid};
}
function cssChange(before,after){
 const a=regions(before),b=regions(after),sections=[];
 if(!a.valid||!b.valid||a.outside!==b.outside||!a.map.size||a.map.size!==b.map.size)return null;
 for(const [id,body] of a.map){
  if(!b.map.has(id))return null;
  const next=b.map.get(id);if(body===next)continue;
  if(!scopedRules(body,roots[id].root)||!scopedRules(next,roots[id].root))return null;
  sections.push(roots[id].section);
 }
 return sections.length?sections:null;
}
// Do not permit changes to expressions, handlers, JSX structure, imports or calculations.
const maskStaticClasses=s=>s.replace(/\bclassName="[^"\r\n\\{}<>]*"/g,'className=""');
export function verifyPresentationChanges({paths,readPair}){
 const no=reason=>({verified:false,sections:[],reason});
 if(!Array.isArray(paths)||!paths.length||new Set(paths).size!==paths.length)return no('missing or duplicate exact paths');
 const affected=new Set(),tests=new Set();
 try{
  for(const path of paths){
   if(!Object.hasOwn(componentSections,path)&&!Object.hasOwn(unitSections,path)&&path!=='public/terra-ui.css')return no('unmapped or protected path: '+path);
   const [before,after]=readPair(path);
   if(typeof before!=='string'||typeof after!=='string'||before===after)return no('missing or unchanged source: '+path);
   if(Object.hasOwn(unitSections,path)){tests.add(unitSections[path]);continue;}
   if(path==='public/terra-ui.css'){
    const sections=cssChange(before,after);if(!sections)return no('global or unsupported CSS change');
    sections.forEach(section=>affected.add(section));
   }else{
    if(maskStaticClasses(before)!==maskStaticClasses(after))return no('semantic or structural component change: '+path);
    affected.add(componentSections[path]);
   }
  }
 }catch{return no('cannot read exact before/after content');}
 if(!affected.size||[...tests].some(s=>!affected.has(s)))return no('no local UI change or unrelated test edits');
 return {verified:true,sections:order.filter(s=>affected.has(s)),reason:'exact existing scoped CSS regions or static JSX class literals only'};
}
