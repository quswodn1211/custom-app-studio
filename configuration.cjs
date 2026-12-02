// Public configuration only. Never return API keys from this module.
function domainOrigin(value) {
  const raw=String(value||'').trim();
  if(!raw)return 'http://localhost:8787';
  const url=new URL(raw.includes('://')?raw:'https://'+raw);
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw new Error('APP_DOMAIN에는 도메인 또는 서버 기본 주소만 입력하세요.');
  return url.origin;
}
module.exports={domainOrigin};
