import {privacy} from './privacy.mjs';
import { accounts } from './accounts.mjs';
import {eventService} from './events.mjs';
import http from 'node:http';
import { readFile, mkdir, writeFile, rename, readdir, unlink } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { parseProject } from '../src/model.mjs';
import { openAIGenerator, generationGate, validatePrompt } from './ai.mjs';
import { openAIEditor } from './ai-edit.mjs';
import { createBilling, tossProvider } from './billing.mjs';
import { qrMatrix, qrPng } from './qr.mjs';
import configuration from '../configuration.cjs';
import {visitorCookie,recordVisit,analyticsSummary} from './analytics.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const hash = text => createHash('sha256').update(text).digest('hex');
const same = (a,b) => { const x=Buffer.from(a), y=Buffer.from(b); return x.length===y.length && timingSafeEqual(x,y); };
const MAX_BODY = 2 * 1024 * 1024;
export async function createAppServer({ dataDir, demo = true, tokens = [], publicBase = 'http://localhost:8787', allowedOrigins = [], requestsPerMinute = 120, aiGenerate = openAIGenerator(), aiEdit = openAIEditor(), billingOptions = {}, eventOptions, billingRequired = true }) {
  const models=[...new Set((process.env.OPENAI_MODELS || [process.env.OPENAI_MODEL||'gpt-4.1-mini','gpt-4.1','gpt-5.4','gpt-5.5','gpt-6.1-sol'].join(',')).split(',').map(s=>s.trim()).filter(Boolean))];
  if(!models.length)throw new Error('OPENAI_MODELS is empty');
  const generate = generationGate(aiGenerate);
  const editAI = generationGate(aiEdit);
  const billing = await createBilling({directory:join(dataDir,'billing'),...billingOptions,...(demo?{provider:tossProvider({mode:'disabled'}),trialCredits:5,cost:1}:{})});
  if (!demo && (!Array.isArray(tokens) || !tokens.length || tokens.some(t => typeof t !== 'string' || t.length < 32))) throw new Error('32자 이상의 관리 토큰이 필요합니다.');
  const base = new URL(publicBase);
  if(billing.provider.mode==='live'&&base.protocol!=='https:')throw new Error('Live payments require HTTPS');
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash || base.pathname !== '/') throw new Error('올바른 서버 기본 주소를 설정해주세요.');
  await mkdir(dataDir, { recursive: true });
  const events=eventService(dataDir,eventOptions);
  const auth = await accounts(join(dataDir,'accounts'));
  const records = new Map(), windows = new Map();
  async function finishRemoval(id){
    events.remove(id);
    await unlink(join(dataDir,id+'.deleting'));
  }
  for(const file of await readdir(dataDir))if(/^[a-f0-9]{64}\.deleting$/.test(file))await finishRemoval(file.split('.')[0]);
  for (const f of await readdir(dataDir)) if (/^[a-f0-9]{64}\.json$/.test(f)) {
    // Fail startup on damaged data rather than silently overwriting published apps.
    const r = JSON.parse(await readFile(join(dataDir,f), 'utf8'));
    parseProject(JSON.stringify(r.project));
    if (f !== r.id + '.json') throw new Error('저장된 앱 ID가 일치하지 않습니다.');
    records.set(r.id, r);
    if(!/^[a-f0-9]{64}$/.test(r.slug))await persist({...r,legacySlug:r.slug,slug:hash('app:'+r.id)});
  }
  let queue = Promise.resolve();
  function serial(fn) { const job = queue.catch(() => {}).then(fn); queue = job; return job; }
  async function persist(r) {
    const file = join(dataDir, r.id + '.json'), temp = file + '.' + randomUUID() + '.tmp';
    await writeFile(temp, JSON.stringify(r), { mode: 0o600 });
    await rename(temp, file); records.set(r.id, r);
  }
  const summary = r => ({ id:r.id, projectId:r.project.id, name:r.project.name, slug:r.slug,
    url:base.origin + '/a/' + r.slug, status:r.status, version:r.version, publishedAt:r.publishedAt,
    hasEvents:r.project.screens.some(s=>s.widgets.some(w=>['stamp','menuOrder'].includes(w.type))),stats:analyticsSummary(r), allocation:{ type:'shared', maxProjectBytes:MAX_BODY, requestsPerMinute:demo?Math.min(30,requestsPerMinute):requestsPerMinute } });
  function send(res, code, data) { const body=JSON.stringify(data); res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(body); }
  async function body(req) {
    const chunks=[]; let size=0;
    for await (const chunk of req.iterator({destroyOnReturn:false})) { size+=chunk.length; if(size>MAX_BODY) { req.resume(); const e=new Error('앱 크기가 2 MB를 초과했습니다.'); e.status=413; throw e; } chunks.push(chunk); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { const e=new Error('JSON 형식이 올바르지 않습니다.'); e.status=400; throw e; }
  }
  function allowPublic(r,res){
    const key=demo?r.owner:r.id, now=Date.now();
    let window=windows.get(key);
    if(!window || now-window.start>=60000){
      window={start:now,count:0};windows.set(key,window);
    }
    if(++window.count<=(demo?Math.min(30,requestsPerMinute):requestsPerMinute))return true;
    res.setHeader('Retry-After',String(Math.ceil((window.start+60000-now)/1000)));
    send(res,429,{error:'접속이 많습니다. 잠시 후 다시 시도해주세요.'});
    return false;
  }
  const server = http.createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    const origin=req.headers.origin;
    if (origin && origin !== base.origin && !allowedOrigins.includes(origin)) { send(res,403,{error:'허용되지 않은 출처입니다.'}); return; }
    if(origin) { res.setHeader('Access-Control-Allow-Origin',origin); res.setHeader('Vary','Origin'); }
    if(req.method==='OPTIONS') { res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type'); res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS'); res.writeHead(204); res.end(); return; }
    let path;
    try { path=new URL(req.url,'http://localhost').pathname; } catch { send(res,400,{error:'잘못된 주소입니다.'}); return; }
    try {
      if(demo && (path.startsWith('/checkout') || path.startsWith('/v1/billing/orders') || path==='/billing/webhook')){
        send(res,403,{error:'데모에서는 추가 결제를 이용할 수 없습니다.'});return;
      }
      if(req.method==='GET'&&path==='/privacy'){
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(privacy().text);return;
      }
      if(req.method==='GET'&&path==='/privacy/ai'){const {ai,ready,version}=privacy();send(res,200,{ai,ready,version});return;}
      if(req.method==='GET' && path==='/health') { send(res,200,{ok:true}); return; }
      if(req.method==='POST'&&path==='/billing/webhook'){
        const input=await body(req);
        if(typeof input?.data?.orderId!=='string'){send(res,400,{error:'주문 ID가 필요합니다.'});return;}
        // Never trust webhook status or amount: re-query the provider using server credentials.
        send(res,200,await billing.webhook(input.data.orderId));return;
      }
      if(req.method==='GET' && ['/checkout','/checkout.js'].includes(path)) {
        res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://js.tosspayments.com; frame-src https:; connect-src 'self' https://*.tosspayments.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'");
        res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store'});
        res.end(await readFile(join(here,path.endsWith('.js')?'checkout.js':'checkout.html')));return;
      }
      if(req.method==='POST' && ['/checkout/session','/checkout/confirm'].includes(path)) {
        const input=await body(req);
        if(path==='/checkout/session')send(res,200,billing.checkout(input.id,input.session));
        else send(res,200,await billing.confirm(input.id,input.session,input.paymentKey,input.amount));
        return;
      }
      if(req.method==='GET' && (['/runtime.js','/event-ui.js'].includes(path) || /^\/a\/(?:[a-f0-9]{64}|[a-f0-9-]{36})$/.test(path))) {
        const js=path.endsWith('.js');
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data: https: http:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
        res.writeHead(200,{'Content-Type':js?'text/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store'});
        res.end(await readFile(join(here,js?path.slice(1):'runtime.html'))); return;
      }
      const qrDownload=path.match(/^\/a\/([a-f0-9]{64})\/qr\.png$/);
      if(req.method==='GET'&&qrDownload){
        const record=[...records.values()].find(r=>r.slug===qrDownload[1]);
        if(!record){send(res,404,{error:'게시본을 찾을 수 없습니다.'});return;}
        res.writeHead(200,{'Content-Type':'image/png','Content-Disposition':'attachment; filename="app-qr.png"','Cache-Control':'public, max-age=3600'});
        res.end(qrPng(summary(record).url));return;
      }
      const eventMatch=path.match(/^\/v1\/public\/apps\/([a-f0-9]{64})\/events$/);
      if(eventMatch && ['GET','POST'].includes(req.method)){
        const record=[...records.values()].find(r=>r.slug===eventMatch[1]&&r.status==='running');
        if(!record){send(res,404,{error:'게시 중인 앱을 찾을 수 없습니다.'});return;}
        if(demo&&!allowPublic(record,res))return;
        const submission=req.method==='POST'?await body(req):null;
        const visitor=visitorCookie(req.headers,base.protocol==='https:');
        if(visitor.cookie)res.setHeader('Set-Cookie',visitor.cookie);
        if(req.method==='GET')send(res,200,{events:events.list(record.id,visitor.id)});
        else if(visitor.cookie)send(res,400,{error:'쿠키를 허용하고 페이지를 다시 열어주세요.'});
        else send(res,200,await events.submit(record,visitor.id,submission));
        return;
      }
      const publicMatch=path.match(/^\/v1\/public\/apps\/([a-f0-9]{64}|[a-f0-9-]{36})$/);
      if(req.method==='GET' && publicMatch) {
        await serial(async () => {
          const r=[...records.values()].find(r=>r.slug===publicMatch[1]||r.legacySlug===publicMatch[1]);
          if(!r || r.status!=='running') { send(res,404,{error:'현재 실행 중인 앱이 아닙니다.'}); return; }
          if(!allowPublic(r,res))return;
          const payload={project:r.project,version:r.version};
          const bytes=Buffer.byteLength(JSON.stringify(payload));
          const visitor=visitorCookie(req.headers,base.protocol==='https:');
          await persist(recordVisit(r,visitor.id,bytes));
          if(visitor.cookie)res.setHeader('Set-Cookie',visitor.cookie);
          send(res,200,payload);
        }); return;
      }
      if(!path.startsWith('/v1/')) { send(res,404,{error:'찾을 수 없습니다.'}); return; }
      const supplied=(req.headers.authorization || '').replace(/^Bearer /,'');
      if(req.method==='POST' && ['/v1/auth/login','/v1/auth/register'].includes(path)) {
        auth.limit(req.socket.remoteAddress);
        const input=await body(req);
        const profile=await serial(async()=>{
          const result=await auth.enter(input,path.endsWith('/register'));
          const account=auth.session(result.token);
          await billing.grantTrial(account.owner??account.id);
          return result;
        });
        send(res,200,profile); return;
      }
      if(req.method==='POST' && ['/v1/auth/logout','/v1/auth/guide'].includes(path)) {
        await serial(()=>auth.update(supplied,path.endsWith('/logout')));
        send(res,200,{ok:true}); return;
      }
      const user=auth.session(supplied);
      if(req.method==='GET' && path==='/v1/auth/me') {
        send(res,user?200:401,user?{guideSeen:user.guideSeen}:{error:'다시 로그인해주세요.'}); return;
      }
      const token=user || demo ? null : tokens.find(t=>same(t,supplied));
      if(!user && !token) { send(res,401,{error:'다시 로그인해주세요.'}); return; }
      const owner=user?.owner??user?.id??hash(token);
      const model=models.includes(billing.model(owner))?billing.model(owner):models[0];
      const wallet=()=>({...billing.summary(owner),models,model:models.includes(billing.model(owner))?billing.model(owner):models[0]});
      if(req.method==='POST'&&path==='/v1/billing/model'){
        const {model:selected}=await body(req);
        if(!models.includes(selected)){send(res,400,{error:'지원하지 않는 모델입니다.'});return;}
        await billing.selectModel(owner,selected);send(res,200,wallet());return;
      }
      if(user&&req.method==='POST'&&path==='/v1/account/withdraw'){
        await serial(async()=>{
          await billing.forget(owner);
          for(const [id,r] of records)if(r.owner===owner){
            await rename(join(dataDir,id+'.json'),join(dataDir,id+'.deleting'));records.delete(id);windows.delete(id);await finishRemoval(id);
          }
          await auth.remove(user.id);
        });send(res,200,{ok:true});return;
      }
      if(user && (path==='/v1/billing' || path.startsWith('/v1/ai/'))) await billing.grantTrial(owner);
      if(req.method==='GET' && path==='/v1/billing') {send(res,200,wallet());return;}
      if(req.method==='POST' && path==='/v1/billing/orders') {
        const input=await body(req),order=await billing.create(owner,input.packId);
        send(res,200,{id:order.id,url:base.origin+'/checkout#'+new URLSearchParams({id:order.id,session:order.session})});return;
      }
      const billMatch=path.match(/^\/v1\/billing\/orders\/([a-f0-9-]{36})\/(reconcile|refund)$/);
      if(req.method==='POST'&&billMatch){send(res,200,await billing[billMatch[2]](owner,billMatch[1]));return;}
      const eventAdmin=path.match(/^\/v1\/apps\/([a-f0-9]{64})\/events$/);
      if(req.method==='GET'&&eventAdmin){
        const record=records.get(eventAdmin[1]);
        if(record?.owner!==owner){send(res,404,{error:'앱을 찾을 수 없습니다.'});return;}
        send(res,200,{events:events.list(record.id)});return;
      }
      const qrMatch=path.match(/^\/v1\/apps\/([a-f0-9]{64})\/qr$/);
      if(req.method==='GET'&&qrMatch){const r=records.get(qrMatch[1]);if(!r||r.owner!==owner){send(res,404,{error:'앱을 찾을 수 없습니다.'});return;}const url=summary(r).url;send(res,200,{url,matrix:qrMatrix(url)});return;}
      if(req.method==='POST' && ['/v1/ai/generate','/v1/ai/edit'].includes(path)) {
        const input=await body(req), controller=new AbortController();
        const policy=privacy();
        if(!policy.ready||input?.transferConsent!==policy.version){send(res,403,{error:'AI 국외 이전 안내 설정 및 동의가 필요합니다.'});return;}
        input.model=model;
        const editing=path.endsWith('/edit');
        if(editing){try{input.project=parseProject(JSON.stringify(input.project));input.name=input.project.name;}catch{send(res,400,{error:'편집할 앱이 올바르지 않습니다.'});return;}}
        validatePrompt(input?.name,input?.prompt);
        const disconnected=()=>{if(!res.writableEnded)controller.abort();};
        res.on?.('close',disconnected);
        try {
          const produce=async()=>parseProject(JSON.stringify(await (editing?editAI:generate)(owner,input,controller.signal)));
          const {requestId,...payload}=input;
          const project=billingRequired?await billing.run(owner,requestId,hash(JSON.stringify({path,payload})),produce,policy.version):await produce();
          if(!controller.signal.aborted)send(res,200,{project,balance:billing.summary(owner).balance});
        }
        finally {res.off?.('close',disconnected);}
        return;
      }
      if(req.method==='GET' && path==='/v1/apps') { send(res,200,{apps:[...records.values()].filter(r=>r.owner===owner).map(summary)}); return; }
      if(req.method==='POST' && path==='/v1/apps/publish') {
        const input=await body(req); let project;
        try { project=parseProject(JSON.stringify(input.project)); } catch(e) { send(res,400,{error:e.message}); return; }
        const digest=hash(JSON.stringify(project)), id=hash(owner+':'+project.id);
        await serial(async () => {
          const old=records.get(id);
          if(!old && [...records.values()].filter(r=>r.owner===owner).length>=(demo?1:50)) { send(res,409,{error:demo?'데모에서는 계정당 앱 1개를 게시할 수 있습니다.':'앱은 최대 50개까지 게시할 수 있습니다.'}); return; }
          if(old?.digest===digest && old.status==='running') { send(res,200,summary(old)); return; }
          const r={ ...old,id,owner,project,digest,slug:old?.slug || hash('app:'+id),status:'running',
            version:(old?.version || 0)+(old?.digest===digest?0:1),publishedAt:new Date().toISOString(),
            stats:old?.stats || {views:0,bytes:0} };
          await persist(r); send(res,200,summary(r));
        }); return;
      }
      const deletion=path.match(/^\/v1\/apps\/([a-f0-9]{64})\/delete$/);
      if(req.method==='POST'&&deletion){
        const input=await body(req);
        await serial(async()=>{
          const id=deletion[1],record=records.get(id);
          if(record?.owner!==owner){send(res,404,{error:'앱을 찾을 수 없습니다.'});return;}
          if(input?.confirmation!=='삭제'){send(res,400,{error:'삭제를 정확히 입력해주세요.'});return;}
          await rename(join(dataDir,id+'.json'),join(dataDir,id+'.deleting'));
          records.delete(id);windows.delete(id);
          await finishRemoval(id);
          send(res,200,{ok:true});
        });return;
      }
      const toggle=path.match(/^\/v1\/apps\/([a-f0-9]{64})\/(start|stop)$/);
      if(req.method==='POST' && toggle) {
        await serial(async () => {
          const r=records.get(toggle[1]);
          if(!r || r.owner!==owner) { send(res,404,{error:'앱을 찾을 수 없습니다.'}); return; }
          const updated={...r,status:toggle[2]==='start'?'running':'stopped'};
          await persist(updated); send(res,200,summary(updated));
        }); return;
      }
      send(res,404,{error:'찾을 수 없습니다.'});
    } catch(e) { if(!res.headersSent) send(res,e.status||500,{error:e.status?e.message:'서버 처리에 실패했습니다. 기존 게시본은 유지됩니다.'}); else res.end(); }
  });
  server.requestTimeout=15000; server.headersTimeout=10000;
  return server;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const dataDir=resolve(process.env.DATA_DIR || join(here,'data'));
  const configFile=resolve(process.env.SERVER_CONFIG || join(here,'config.local.json'));
  const config=JSON.parse(await readFile(configFile,'utf8'));
  const host=process.env.HOST || config.host || '127.0.0.1', port=Number(process.env.PORT || config.port || 8787);
  const server=await createAppServer({dataDir,publicBase:process.env.APP_DOMAIN?configuration.domainOrigin(process.env.APP_DOMAIN):(process.env.PUBLIC_BASE_URL || config.publicBase),
    allowedOrigins:config.allowedOrigins || [],billingOptions:{...(config.creditPacks?{packs:config.creditPacks}:{}),...(config.aiCreditCost?{cost:config.aiCreditCost}:{})}});
  server.listen(port,host,()=>console.log('App server listening on '+host+':'+port));
}
