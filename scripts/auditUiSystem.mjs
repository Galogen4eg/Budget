import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import ts from 'typescript';

const files=execFileSync('git',['ls-files','-z','--','*.tsx','*.jsx'],{encoding:'utf8'}).split('\0').filter(p=>p&&!/^(tests|node_modules|android|dist)\//.test(p));
if(!files.length)throw Error('No tracked UI sources');
const native=new Set(['button','input','select','textarea','a']);
const shared=new Map(),literals=new Map(),labels=new Map(),fileInventory=[];
function add(map,key,item){if(!map.has(key))map.set(key,[]);map.get(key).push(item);}
for(const file of files){
 const source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const imports=new Map(), counts={native:0,components:0,tokenImports:false};
 for(const stmt of source.statements){
  if(!ts.isImportDeclaration(stmt)||!ts.isStringLiteral(stmt.moduleSpecifier))continue;
  const from=stmt.moduleSpecifier.text;
  if(from.includes('filterUiTokens'))counts.tokenImports=true;
  const clause=stmt.importClause;
  if(!from.startsWith('.')||!clause)continue;
  if(clause.name)imports.set(clause.name.text,{from,name:clause.name.text});
  if(clause.namedBindings&&ts.isNamedImports(clause.namedBindings))for(const e of clause.namedBindings.elements)imports.set(e.name.text,{from,name:(e.propertyName||e.name).text});
 }
 const walk=node=>{
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const tag=node.tagName.getText(source),attrs=node.attributes.properties;
   const attr=name=>attrs.find(a=>ts.isJsxAttribute(a)&&a.name.getText(source)===name);
   const literal=name=>{const x=attr(name)?.initializer;return x&&ts.isStringLiteral(x)?x.text:null;};
   const where={file,line:source.getLineAndCharacterOfPosition(node.getStart(source)).line+1,tag};
   if(native.has(tag)){
    counts.native++;
    const style=literal('className'),name=literal('aria-label')||literal('title');
    if(style)add(literals,tag+' '+style.split(/\s+/).filter(Boolean).sort().join(' '),where);
    if(name)add(labels,tag+' '+name,where);
   }else if(imports.has(tag)){
    counts.components++;
    add(shared,imports.get(tag).name,{...where,from:imports.get(tag).from});
   }
  }
  ts.forEachChild(node,walk);
 };
 walk(source);fileInventory.push({file,...counts});
}
const repeated=map=>[...map].filter(([,sites])=>new Set(sites.map(s=>s.file)).size>=2).map(([pattern,sites])=>({pattern,count:sites.length,files:new Set(sites.map(s=>s.file)).size,sites})).sort((a,b)=>b.files-a.files||b.count-a.count);
const owners=['CategoryShareRail','TerraMobileHeader','OverviewCategoriesModal','BudgetHistoryControls'];
const result={schema:1,checkout:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),filesScanned:files.length,interpretation:'Candidates only: repeated classes or labels can be valid. Verify semantic equivalence before consolidation.',sharedOwners:owners.map(name=>({name,sites:shared.get(name)||[]})),sharedComponents:repeated(shared),repeatedControlStyles:repeated(literals),repeatedActionNames:repeated(labels),fileInventory};
mkdirSync('artifacts/ux-system',{recursive:true});writeFileSync('artifacts/ux-system/source-inventory.json',JSON.stringify(result,null,2));
console.log('UX SOURCE INVENTORY '+JSON.stringify({files:files.length,sharedOwners:result.sharedOwners.map(x=>({name:x.name,files:[...new Set(x.sites.map(s=>s.file))]})),styleCandidates:result.repeatedControlStyles.length,labelCandidates:result.repeatedActionNames.length}));
