import {createPublicKey, verify} from 'node:crypto';

let keys=[], validUntil=0, pending;
const error=(status,message)=>Object.assign(new Error(message),{status});
async function loadKeys(){
  const response=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error();
  const result=await response.json();
  keys=result.keys;
  const age=Number(/max-age=(\d+)/.exec(response.headers.get('cache-control'))?.[1] || 300);
  validUntil=Date.now()+Math.min(age,86400)*1000;
}
export async function googleSubject(token,audience=process.env.GOOGLE_WEB_CLIENT_ID){
  if(!audience)throw error(503,'Google 로그인이 설정되지 않았습니다.');
  const invalid=error(401,'Google 로그인을 다시 진행해주세요.');
  if(typeof token!=='string'||token.length>16384)throw invalid;
  const parts=token.split('.');
  if(parts.length!==3)throw invalid;
  let header,claims;
  try{[header,claims]=parts.slice(0,2).map(p=>JSON.parse(Buffer.from(p,'base64url')));}catch{throw invalid;}
  if(header?.alg!=='RS256'||typeof header.kid!=='string'||claims?.aud!==audience||
    !['accounts.google.com','https://accounts.google.com'].includes(claims.iss)||
    !Number.isFinite(claims.exp)||claims.exp<=Date.now()/1000||typeof claims.sub!=='string'||!claims.sub)throw invalid;
  if(Date.now()>=validUntil){
    try{pending??=loadKeys().finally(()=>{pending=null;});await pending;}
    catch{throw error(503,'Google 인증 서버에 연결할 수 없습니다.');}
  }
  const key=keys.find(k=>k.kid===header.kid&&k.kty==='RSA');
  if(!key||!verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key,format:'jwk'}),Buffer.from(parts[2],'base64url')))throw invalid;
  return claims.sub;
}
