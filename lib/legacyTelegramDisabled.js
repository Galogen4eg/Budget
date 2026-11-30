export default function legacyTelegramDisabled(_req,res){
 res.setHeader('Cache-Control','no-store');
 return res.status(410).json({ok:false,code:'LEGACY_TELEGRAM_DISABLED'});
}
