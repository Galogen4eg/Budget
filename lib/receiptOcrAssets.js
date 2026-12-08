import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const directory='receipt-ocr-v1';
const assets=Object.fromEntries(['rus','eng'].map(lang=>[
 `${directory}/${lang}.traineddata.gz`,
 require.resolve(`@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`),
]));

export function receiptOcrAssets(){
 const serve=server=>{
  server.middlewares.use(async(req,res,next)=>{
   const path=req.url?.split('?')[0].slice(1);
   const file=path&&Object.hasOwn(assets,path)?assets[path]:null;
   if(!file||req.method!=='GET')return next();
   try{
    const data=await readFile(file);
    res.setHeader('Content-Type','application/octet-stream');res.end(data);
   }catch{res.statusCode=500;res.end();}
  });
 };
 return {
  name:'budget-receipt-ocr-assets',
  configureServer:serve,
  configurePreviewServer:serve,
  async generateBundle(){
   for(const [fileName,path] of Object.entries(assets)){
    this.emitFile({type:'asset',fileName,source:await readFile(path)});
   }
  },
 };
}
