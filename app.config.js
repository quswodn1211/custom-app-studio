const {domainOrigin}=require('./configuration.cjs');
module.exports=({config})=>({...config,extra:{...config.extra,serverUrl:domainOrigin(process.env.APP_DOMAIN)}});
