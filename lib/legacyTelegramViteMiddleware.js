import handler from './legacyTelegramDisabled.js';

const legacyPaths=new Set(['/api/telegram','/api/telegram-sync','/api/tg-sync','/api/webhook']);

/** Intercept only retired endpoints before Vite's normal dev/preview proxy. */
export function legacyTelegramMiddleware(req,res,next){
 const pathname=req.url?.split('?',1)[0];
 if(!legacyPaths.has(pathname))return next();
 const adapter={
  setHeader:(key,value)=>res.setHeader(key,value),
  status:code=>{res.statusCode=code;return adapter;},
  json:data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));}
 };
 return handler(req,adapter);
}
