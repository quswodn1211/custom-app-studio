import { writeFile } from 'node:fs/promises';
const config = {host:'127.0.0.1',port:8787,publicBase:'http://localhost:8787',
  allowedOrigins:['http://localhost:8081','http://localhost:8091','http://localhost:8082']};
try {
  await writeFile(new URL('./config.local.json',import.meta.url),JSON.stringify(config,null,2),{flag:'wx',mode:0o600});
  console.log('server/config.local.json 설정 완료.');
} catch(e) { if(e.code==='EEXIST') console.log('기존 설정을 유지합니다.'); else throw e; }
