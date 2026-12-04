import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm,readFile,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createAppServer } from '../server/server.mjs';
import { initialProject } from '../src/model.mjs';
import {privacy} from '../server/privacy.mjs';
for(const key of ['AI_RECIPIENT','AI_COUNTRIES','AI_RETENTION'])process.env['PRIVACY_'+key]='test';
const A='a'.repeat(64), B='b'.repeat(64);
// Exercise the real HTTP handler and file store without opening a network socket.
async function invoke(server,path,{method='GET',headers={},body}={}) {
  const req=Readable.from(body===undefined?[]:[Buffer.from(body)]);
  req.socket={remoteAddress:'127.0.0.1'};req.url=path;req.method=method;req.headers=Object.fromEntries(Object.entries(headers).map(([k,v])=>[k.toLowerCase(),v]));
  let status=200, output='';const responseHeaders=new Headers();
  const res={headersSent:false,setHeader(k,v){responseHeaders.set(k,v);},
    writeHead(code,values={}){status=code;for(const [k,v]of Object.entries(values))responseHeaders.set(k,v);this.headersSent=true;},
    end(value=''){output+=value;this.headersSent=true;}};
  await server.listeners('request')[0](req,res);
  return {status,headers:responseHeaders,json:async()=>JSON.parse(output),text:async()=>output};
}
async function harness(t,options={}) {
  const dir=await mkdtemp(join(tmpdir(),'studio-server-'));
  const server=await createAppServer({demo:false,dataDir:dir,tokens:[A,B],publicBase:'http://localhost:8787',billingRequired:false,...options});
  t.after(async()=>{assert.equal(join(tmpdir(),dir.split(/[\\/]/).pop()),dir);assert.ok(dir.split(/[\\/]/).pop().startsWith('studio-server-'));await rm(dir,{recursive:true,force:true});});
  const request=async(path,token=A,data,headers={})=>{
    if(path.startsWith('/v1/ai/')&&data)data={transferConsent:privacy().version,...data};
    const response=await invoke(server,path,{method:data===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',...headers},body:data===undefined?undefined:JSON.stringify(data)});
    return {status:response.status,data:await response.json()};
  };
  return {request,server,dir};
}
test('publish, isolated ownership, stable URLs, stop/start and real traffic',async t=>{
  const {request}=await harness(t), project=initialProject();
  assert.equal((await request('/v1/apps',null)).status,401);
  const first=await request('/v1/apps/publish',A,{project});assert.equal(first.status,200);
  const r=first.data;assert.equal(r.version,1);assert.equal(r.stats.views,0);
  assert.match(r.slug,/^[a-f0-9]{64}$/);
  assert.equal((await request('/v1/apps/publish',A,{project})).data.version,1);
  const ownB=await request('/v1/apps/publish',B,{project});assert.notEqual(ownB.data.id,r.id);assert.notEqual(ownB.data.slug,r.slug);
  assert.equal((await request('/v1/apps/'+r.id+'/stop',B,{})).status,404);
  assert.equal((await request('/v1/apps',B)).data.apps.length,1);
  const live=await request('/v1/public/apps/'+r.slug,null);assert.equal(live.data.project.name,project.name);
  let stats=(await request('/v1/apps')).data.apps[0].stats;assert.equal(stats.views,1);assert.ok(stats.bytes>0);
  await request('/v1/apps/'+r.id+'/stop',A,{});
  assert.equal((await request('/v1/public/apps/'+r.slug,null)).status,404);
  await request('/v1/apps/'+r.id+'/start',A,{});
  project.name='변경'; const second=await request('/v1/apps/publish',A,{project});
  assert.equal(second.data.slug,r.slug);assert.equal(second.data.version,2);assert.equal(second.data.stats.views,1);
});
test('invalid publication preserves old version and rejects foreign origins',async t=>{
  const {request}=await harness(t), project=initialProject();
  const first=await request('/v1/apps/publish',A,{project});
  assert.equal((await request('/v1/apps/publish',A,{project:{...project,screens:[]}})).status,400);
  assert.equal((await request('/v1/apps',A,undefined,{Origin:'https://untrusted.example'})).status,403);
  const live=await request('/v1/public/apps/'+first.data.slug,null);assert.equal(live.data.version,1);
  assert.equal((await request('/v1/apps','한'.repeat(64))).status,401);
});
test('per-app request allocation is enforced',async t=>{
  const {request}=await harness(t,{requestsPerMinute:1});
  const r=(await request('/v1/apps/publish',A,{project:initialProject()})).data;
  assert.equal((await request('/v1/public/apps/'+r.slug,null)).status,200);
  assert.equal((await request('/v1/public/apps/'+r.slug,null)).status,429);
});
test('saved publication can be loaded by a fresh server instance',async t=>{
  const {request,dir}=await harness(t);
  const r=(await request('/v1/apps/publish',A,{project:initialProject()})).data;
  const second=await createAppServer({demo:false,dataDir:dir,tokens:[A]});
  const result=await invoke(second,'/v1/apps',{headers:{Authorization:'Bearer '+A}});
  assert.equal((await result.json()).apps[0].slug,r.slug);
});
test('web runtime has no editor and uses external scripts with CSP',async t=>{
  const {request,server}=await harness(t);
  const r=(await request('/v1/apps/publish',A,{project:initialProject()})).data;
  const response=await invoke(server,'/a/'+r.slug);assert.equal(response.status,200);
  assert.match(response.headers.get('content-security-policy'),/script-src 'self'/);
  const html=await response.text();assert.match(html,/runtime.js/);assert.ok(!html.includes('APP STUDIO'));
  assert.equal((await invoke(server,'/runtime.js')).status,200);
});
test('AI requires owner authentication and does not publish generated drafts',async t=>{
  let calls=0;
  const {request}=await harness(t,{aiGenerate:async()=>{calls++;return initialProject();}});
  assert.equal((await request('/v1/ai/generate',null,{name:'앱',prompt:'요청'})).status,401);assert.equal(calls,0);
  assert.equal((await request('/v1/ai/generate',A,{name:'앱',prompt:''})).status,400);assert.equal(calls,0);
  const result=await request('/v1/ai/generate',A,{name:'앱',prompt:'요청'});
  assert.equal(result.status,200);assert.ok(result.data.project.screens);assert.equal(calls,1);
  assert.equal((await request('/v1/apps')).data.apps.length,0);
});
test('QR uses current domain and belongs to the authenticated owner',async t=>{
  const {request,dir}=await harness(t);const r=(await request('/v1/apps/publish',A,{project:initialProject()})).data;
  const first=await request('/v1/apps/'+r.id+'/qr');assert.equal(first.data.url,r.url);assert.ok(first.data.matrix.length>=21);
  assert.equal((await request('/v1/apps/'+r.id+'/qr',B)).status,404);
  const second=await createAppServer({demo:false,dataDir:dir,tokens:[A],publicBase:'https://apps.example.com'});
  const response=await invoke(second,'/v1/apps/'+r.id+'/qr',{headers:{Authorization:'Bearer '+A}});const data=await response.json();
  assert.equal(data.url,'https://apps.example.com/a/'+r.slug);assert.notDeepEqual(data.matrix,first.data.matrix);
});
test('credit checkout gates AI and replays paid generations without charging twice',async t=>{
  let calls=0;const payments=new Map();
  const provider={mode:'test',enabled:true,clientKey:'test_ck_mock',lookup:async o=>{if(!payments.has(o.id))throw Error('not found');return payments.get(o.id);},confirm:async(o,paymentKey)=>{const p={orderId:o.id,paymentKey,totalAmount:o.amount,currency:'KRW',status:'DONE'};payments.set(o.id,p);return p;}};
  const {request}=await harness(t,{billingRequired:true,billingOptions:{provider},aiGenerate:async()=>{calls++;return initialProject();}});
  const payload={name:'앱',prompt:'카페 소개',requestId:'request_1234567890'};
  assert.equal((await request('/v1/ai/generate',A,payload)).status,402);assert.equal(calls,0);
  const o=(await request('/v1/billing/orders',A,{packId:'starter'})).data,session=Object.fromEntries(new URLSearchParams(new URL(o.url).hash.slice(1)));
  assert.equal((await request('/checkout/confirm',null,{...session,paymentKey:'mock',amount:1})).status,400);
  assert.equal((await request('/checkout/confirm',null,{...session,paymentKey:'mock',amount:1000})).status,200);
  const first=await request('/v1/ai/generate',A,payload),second=await request('/v1/ai/generate',A,payload);
  assert.equal(first.status,200);assert.equal(first.data.balance,9);assert.equal(second.data.project.id,first.data.project.id);assert.equal(calls,1);
  assert.equal((await request('/v1/billing',B)).data.balance,0);
});
test('legacy URLs remain readable after hash migration and republishing',async t=>{
  const {request,dir}=await harness(t);const p=initialProject();const first=(await request('/v1/apps/publish',A,{project:p})).data;
  const file=join(dir,first.id+'.json'),old=JSON.parse(await readFile(file,'utf8'));old.slug='11111111-1111-4111-8111-111111111111';await writeFile(file,JSON.stringify(old));
  const migrated=await createAppServer({demo:false,dataDir:dir,tokens:[A]});
  const list=await invoke(migrated,'/v1/apps',{headers:{Authorization:'Bearer '+A}});const record=(await list.json()).apps[0];assert.match(record.slug,/^[a-f0-9]{64}$/);
  assert.equal((await invoke(migrated,'/v1/public/apps/'+old.slug)).status,200);
  p.name='Updated';await invoke(migrated,'/v1/apps/publish',{method:'POST',headers:{Authorization:'Bearer '+A},body:JSON.stringify({project:p})});
  assert.equal((await invoke(migrated,'/v1/public/apps/'+old.slug)).status,200);
});

test('account sessions retain ownership and first-login guide state',async t=>{
  const {request}=await harness(t);
  const credentials={email:'studio@example.com',password:'example-pass-123'};
  const first=await request('/v1/auth/register',null,credentials);
  assert.equal(first.status,200);
  assert.equal(first.data.guideSeen,false);
  const token=first.data.token;
  assert.equal((await request('/v1/auth/register',null,credentials)).status,409);
  assert.equal((await request('/v1/auth/login',null,{...credentials,password:'wrong'})).status,401);
  assert.equal((await request('/v1/apps/publish',token,{project:initialProject()})).status,200);
  assert.equal((await request('/v1/auth/guide',token,{})).status,200);
  assert.equal((await request('/v1/auth/logout',token,{})).status,200);
  assert.equal((await request('/v1/apps',token)).status,401);
  const next=await request('/v1/auth/login',null,credentials);
  assert.equal(next.data.guideSeen,true);
  assert.notEqual(next.data.token,token);
  assert.equal((await request('/v1/apps',next.data.token)).data.apps.length,1);
  const other=await request('/v1/auth/register',null,{...credentials,email:'other@example.com'});
  assert.equal(other.data.guideSeen,false);
  assert.deepEqual((await request('/v1/apps',other.data.token)).data.apps,[]);
});
test('test account receives five credit units once and rejects oversized AI prompts before charging',async t=>{
  const {request}=await harness(t,{billingRequired:true,aiGenerate:async()=>initialProject(),billingOptions:{provider:{mode:'test',enabled:false}}});
  const credentials={email:'trial@example.com',password:'example-pass-123'};
  const {token}=(await request('/v1/auth/register',null,credentials)).data;
  const wallet=async token=>(await request('/v1/billing',token)).data.balance;
  assert.equal(await wallet(token),5);
  const input={name:'Studio',prompt:'a'.repeat(51),requestId:'trial_request_001'};
  assert.equal((await request('/v1/ai/generate',token,input)).status,400);
  assert.equal((await request('/v1/ai/edit',token,{...input,project:initialProject()})).status,400);
  assert.equal(await wallet(token),5);
  input.prompt='a'.repeat(50);
  assert.equal((await request('/v1/ai/generate',token,input)).status,200);
  const next=(await request('/v1/auth/login',null,credentials)).data.token;
  assert.equal(await wallet(next),4);
});
test('publication deletion checks owner and exact confirmation and removes public access',async t=>{
  const {request}=await harness(t);
  const {data:app}=await request('/v1/apps/publish',A,{project:initialProject()});
  const path='/v1/apps/'+app.id+'/delete';
  assert.equal((await request(path,B,{confirmation:'삭제'})).status,404);
  assert.equal((await request(path,A,{confirmation:'삭제 '})).status,400);
  assert.equal((await request('/v1/public/apps/'+app.slug,null)).status,200);
  assert.equal((await request(path,A,{confirmation:'삭제'})).status,200);
  assert.equal((await request('/v1/public/apps/'+app.slug,null)).status,404);
  assert.deepEqual((await request('/v1/apps',A)).data.apps,[]);
});

test('store demo limits credits, payments, manual tokens and publishing',async t=>{
  const {request}=await harness(t,{demo:true,requestsPerMinute:1});
  assert.equal((await request('/v1/apps',A)).status,401);
  const login=await request('/v1/auth/register',null,{email:'demo@example.org',password:'testpassword'});
  const session=login.data.token;
  assert.equal((await request('/v1/billing',session)).data.balance,5);
  assert.equal((await request('/v1/billing/orders',session,{})).status,403);
  assert.equal((await request('/checkout/confirm',null,{})).status,403);
  const project=initialProject(),published=await request('/v1/apps/publish',session,{project});
  assert.equal(published.status,200);
  assert.equal((await request('/v1/apps/publish',session,{project:{...project,id:'another'}})).status,409);
  const route='/v1/public/apps/'+published.data.slug;
  assert.equal((await request(route,null)).status,200);
  assert.equal((await request(route+'/events',null)).status,429);
});

test('studio account selects a model, consents to AI, and withdraws',async t=>{
  let used;
  const {request}=await harness(t,{billingRequired:true,aiGenerate:async input=>{used=input.model;return initialProject();}});
  const credentials={email:'integration@example.com',password:'studio-password'};
  const {token}=(await request('/v1/auth/register',null,credentials)).data;
  const wallet=(await request('/v1/billing',token)).data;
  const selected=wallet.models.at(-1);
  assert.equal((await request('/v1/billing/model',token,{model:selected})).data.model,selected);
  const input={name:'app',prompt:'hello',requestId:'integration_request'};
  assert.equal((await request('/v1/ai/generate',token,{...input,transferConsent:''})).status,403);
  assert.equal((await request('/v1/ai/generate',token,input)).status,200);
  assert.equal(used,selected);
  assert.equal((await request('/v1/billing',token)).data.balance,4);
  assert.equal((await request('/v1/account/withdraw',token,{})).status,200);
  assert.equal((await request('/v1/billing',token)).status,401);
  assert.equal((await request('/v1/auth/login',null,credentials)).status,401);
});
