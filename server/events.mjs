import {DatabaseSync} from 'node:sqlite';
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {join} from 'node:path';

const fail=(status,msg)=>{throw Object.assign(new Error(msg),{status});};
const digest=value=>createHash('sha256').update(value).digest();
export async function sendEventNotice(to,text,env=process.env,request=fetch){
  const date=new Date().toISOString(),salt=randomBytes(16).toString('hex');
  const signature=createHmac('sha256',env.SOLAPI_API_SECRET).update(date+salt).digest('hex');
  const result=await request('https://api.solapi.com/messages/v4/send-many/detail',{method:'POST',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json',Authorization:`HMAC-SHA256 apiKey=${env.SOLAPI_API_KEY}, date=${date}, salt=${salt}, signature=${signature}`},
    body:JSON.stringify({messages:[{from:env.SOLAPI_FROM,to,text}]})});
  if(!result.ok)throw new Error('문자 접수 실패');
  const data=await result.json();
  if(!data.groupInfo?.groupId||data.failedMessageList?.length)throw new Error('문자 접수 실패');
}
export function eventService(directory,{routes=JSON.parse(process.env.EVENT_ROUTES||'{}'),notify=sendEventNotice}={}){
  const attempts=new Map();
  function withDB(fn){
    const db=new DatabaseSync(join(directory,'events.sqlite'));
    try{
      db.exec(`CREATE TABLE IF NOT EXISTS receipts(
        id INTEGER PRIMARY KEY, app TEXT, visitor TEXT, request TEXT, widget TEXT, kind TEXT, item TEXT,
        qty INTEGER, created INTEGER, notice TEXT, UNIQUE(app,visitor,request));
        CREATE INDEX IF NOT EXISTS by_app ON receipts(app,created);
        CREATE UNIQUE INDEX IF NOT EXISTS one_stamp ON receipts(app,visitor,widget,item) WHERE kind='stamp';`);
      return fn(db);
    }finally{db.close();}
  }
  const columns='id, widget, kind, item, qty, created, notice';
  function list(app,visitor){
    return withDB(db=>visitor?db.prepare('SELECT '+columns+' FROM receipts WHERE app=? AND visitor=? ORDER BY id DESC LIMIT 100').all(app,visitor):
      db.prepare('SELECT '+columns+' FROM receipts WHERE app=? ORDER BY id DESC LIMIT 100').all(app));
  }
  async function submit(record,visitor,input){
    const w=record.project.screens.flatMap(s=>s.widgets).find(w=>w.id===input?.widget);
    if(!w||!['menuOrder','stamp'].includes(w.type)||!w.text.split('|').map(v=>v.trim()).includes(input.item)||!input.item||input.item.length>48)fail(400,'게시된 항목을 선택해주세요.');
    if(!/^[a-f0-9-]{36}$/.test(input.request||'')||!Number.isInteger(input.qty)||input.qty<1||input.qty>20||(w.type==='stamp'&&input.qty!==1))fail(400,'요청 번호와 수량을 확인해주세요.');
    const route=routes[record.slug]||{};
    const now=Date.now();
    const result=withDB(db=>{
      const existing=db.prepare('SELECT * FROM receipts WHERE app=? AND visitor=? AND request=?').get(record.id,visitor,input.request);
      if(existing){
        if(existing.widget!==w.id||existing.item!==input.item||existing.qty!==input.qty)fail(409,'이미 사용한 요청 번호입니다.');
        return {id:existing.id,notice:existing.notice,fresh:false};
      }
      if(w.type==='stamp'){
        if(typeof route.pin!=='string'||route.pin.length<6)fail(503,'운영자 스탬프 코드 설정이 필요합니다.');
        const a=attempts.get(record.id);
        if(a?.until>now&&a.count>=20)fail(429,'잠시 후 코드를 다시 확인해주세요.');
        if(typeof input.pin!=='string'||!timingSafeEqual(digest(route.pin),digest(input.pin))){
          attempts.set(record.id,{until:a?.until>now?a.until:now+60000,count:a?.until>now?a.count+1:1});fail(403,'운영자 코드를 확인해주세요.');
        }
        if(db.prepare("SELECT id FROM receipts WHERE app=? AND visitor=? AND widget=? AND item=? AND kind='stamp'").get(record.id,visitor,w.id,input.item))fail(409,'이미 적립한 부스입니다.');
      }
      const count=db.prepare('SELECT count(*) AS n FROM receipts WHERE app=? AND created>?').get(record.id,now-60000).n;
      if(count>=60)fail(429,'접수가 많습니다. 잠시 후 다시 시도해주세요.');
      const used=route.to && db.prepare("SELECT count(*) AS n FROM receipts WHERE created>? AND notice IN ('pending','requested','unconfirmed')").get(now-86400000).n;
      const notice=!route.to?'off':used>=100?'limit':'pending';
      const id=Number(db.prepare('INSERT INTO receipts(app,visitor,request,widget,kind,item,qty,created,notice) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(record.id,visitor,input.request,w.id,w.type,input.item,input.qty,now,notice).lastInsertRowid);
      return {id,notice,fresh:true};
    });
    if(result.fresh&&result.notice==='pending'){
      try{await notify(route.to,`[${record.project.name.slice(0,20)}] #${result.id} ${w.type==='stamp'?'적립':'주문'} ${input.item} ×${input.qty}`);result.notice='requested';}
      catch{result.notice='unconfirmed';}
      withDB(db=>db.prepare('UPDATE receipts SET notice=? WHERE id=? AND request=? AND visitor=?').run(result.notice,result.id,input.request,visitor));
    }
    return {id:result.id,notice:result.notice};
  }
  return {submit,list,remove:app=>withDB(db=>db.prepare('DELETE FROM receipts WHERE app=?').run(app))};
}

