const {domainOrigin}=require('./configuration.cjs');
module.exports=({config})=>({...config,extra:{...config.extra,googleClientId:process.env.GOOGLE_WEB_CLIENT_ID || '',serverUrl:domainOrigin(process.env.APP_DOMAIN)}});
