import { readFile, open, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
export function tossProvider({secret=process.env.TOSS_SECRET_KEY,clientKey=process.env.TOSS_CLIENT_KEY,mode=process.env.BILLING_MODE||'disabled',fetchImpl=fetch}={}) {
  if(!['disabled','test','live'].includes(mode))throw new Error('BILLING_MODE must be disabled, test or live');
  const enabled=['test','live'].includes(mode)&&secret&&clientKey&&secret.startsWith(mode+'_')&&clientKey.startsWith(mode+'_');
  async function call(path,body,key) {
    if(!enabled) throw fail('결제 키를 서버에 설정해주세요.',503);
    const response=await fetchImpl('https://api.tosspayments.com/v1/payments'+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Basic '+Buffer.from(secret+':').toString('base64'),'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});
    const data=await response.json();
    if(!response.ok)throw fail('결제사 확인에 실패했습니다. 결제 내역에서 다시 확인해주세요.',502);
    return data;
  }
  return {mode,enabled:!!enabled,clientKey:enabled?clientKey:null,
    lookup:order=>call('/orders/'+encodeURIComponent(order.id)),
    confirm:(order,paymentKey)=>call('/confirm',{orderId:order.id,amount:order.amount,paymentKey},order.id),
    cancel:order=>call('/'+encodeURIComponent(order.paymentKey)+'/cancel',{cancelReason:'미사용 AI 크레딧 환불'},order.cancelKey)};
}

export async function createBilling({directory,provider=tossProvider(),packs=[{id:'starter',amount:1000,credits:10}],cost=1,trialCredits=5,now=Date.now}) {
  if(!Number.isSafeInteger(cost)||cost<1||!packs.length||packs.some(p=>!Number.isSafeInteger(p.amount)||p.amount<100||!Number.isSafeInteger(p.credits)||p.credits<1||typeof p.id!=='string'))throw new Error('Invalid credit pricing');
  await mkdir(directory,{recursive:true});
  const file=join(directory,'ledger-'+provider.mode+'.json');
  let state={orders:{},jobs:{}};
  try{state=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  let queue=Promise.resolve();
  async function transaction(fn){const job=queue.catch(()=>{}).then(async()=>{const next=structuredClone(state);const result=await fn(next);const temp=file+'.'+randomUUID()+'.tmp';const handle=await open(temp,'wx',0o600);try{await handle.writeFile(JSON.stringify(next));await handle.sync();}finally{await handle.close();}await rename(temp,file);state=next;return result;});queue=job;return job;}
  function release(s,job) {
    for(const [id,n] of job.allocations) {
      if(id==='trial') s.trials[job.owner]+=n;
      else if(s.orders[id].status==='paid') s.orders[id].remaining+=n;
    }
  }
  const available=(s,owner)=>Object.values(s.orders).filter(o=>o.owner===owner&&o.status==='paid').reduce((n,o)=>n+o.remaining,s.trials?.[owner]??0);
  const blocked=(s,owner)=>Object.values(s.orders).some(o=>o.owner===owner&&o.reviewRequired);
  // Interrupted generations release their reservation on restart. Completed results remain replayable.
  await transaction(s=>{for(const job of Object.values(s.jobs))if(job.status==='pending'){release(s,job);job.status='failed';}});
  function owned(s,owner,id){const o=s.orders[id];if(!o||o.owner!==owner)throw fail('주문을 찾을 수 없습니다.',404);return o;}
  function accept(s,o,p){
    if(p.orderId!==o.id||p.totalAmount!==o.amount||p.currency!=='KRW'||typeof p.paymentKey!=='string')throw fail('결제 정보가 주문과 일치하지 않습니다.',409);
    if(p.status==='DONE') {if(o.status!=='paid'){if(o.status!=='pending')throw fail('처리할 수 없는 결제 상태입니다.',409);o.status='paid';o.paymentKey=p.paymentKey;o.remaining=o.credits;}}
    else if(p.status==='CANCELED'||p.status==='PARTIAL_CANCELED') {if(p.status==='PARTIAL_CANCELED'||(o.status==='paid'&&o.remaining<o.credits))o.reviewRequired=true;o.status='canceled';o.remaining=0;}
    else throw fail('결제가 아직 완료되지 않았습니다.',409);
    return {status:o.status};
  }
  return {
    provider,
    grantReview:owner=>transaction(s=>{
      s.reviewGrants??={};
      if(s.reviewGrants[owner])return;
      s.trials??={};
      s.trials[owner]=Math.max(100,s.trials[owner]??0);
      s.reviewGrants[owner]=true;
    }),
    async grantTrial(owner,amount=trialCredits) {
      if(Object.hasOwn(state.trials??{},owner)) return;
      await transaction(s=>{s.trials??={};s.trials[owner]??=amount;});
    },
    model:owner=>state.models?.[owner],
    selectModel:(owner,model)=>transaction(s=>{s.models??={};s.models[owner]=model;}),
    forget:owner=>transaction(s=>{
      const jobs=Object.entries(s.jobs).filter(([,j])=>j.owner===owner);
      if(jobs.some(([,j])=>j.status==='pending'))throw fail('AI 요청이 완료된 후 다시 시도해주세요.',409);
      for(const [key] of jobs)delete s.jobs[key];
      delete s.models?.[owner];delete s.trials?.[owner];
    }),
    summary:owner=>({mode:provider.mode,enabled:provider.enabled,cost,packs,balance:available(state,owner),reviewRequired:blocked(state,owner),
      orders:Object.values(state.orders).filter(o=>o.owner===owner).map(({id,amount,credits,remaining,status,createdAt})=>({id,amount,credits,remaining,status,createdAt})).reverse(),
      usage:Object.values(state.jobs).filter(j=>j.owner===owner).map(j=>({id:j.id,status:j.status,createdAt:j.createdAt,cost:j.status==='done'?(j.cost??cost):0})).reverse()}),
    create: (owner,packId)=>transaction(s=>{
      if(!provider.enabled)throw fail('결제가 설정되지 않았습니다.',503);
      const pack=packs.find(p=>p.id===packId);if(!pack)throw fail('충전 상품을 확인해주세요.');
      if(Object.values(s.orders).filter(o=>o.owner===owner&&o.status==='pending'&&now()-o.createdAt<1800000).length>=10)throw fail('진행 중인 결제를 먼저 확인해주세요.',429);
      const id=randomUUID(),session=randomBytes(32).toString('hex');
      s.orders[id]={id,owner,amount:pack.amount,credits:pack.credits,remaining:0,status:'pending',session,createdAt:now(),cancelKey:randomUUID()};
      return {id,session};
    }),
    checkout:(id,session)=>{const o=state.orders[id];if(!o||o.session!==session||now()-o.createdAt>1800000)throw fail('결제 링크가 만료되었습니다.',401);return {id:o.id,amount:o.amount,credits:o.credits,clientKey:provider.clientKey,mode:provider.mode};},
    confirm:(id,session,paymentKey,amount)=>transaction(async s=>{
      const o=s.orders[id];if(!o||o.session!==session)throw fail('결제 인증 실패',401);
      if(amount!==o.amount||typeof paymentKey!=='string'||paymentKey.length>200||!paymentKey)throw fail('결제 정보가 일치하지 않습니다.');
      if(o.status==='paid')return {status:'paid'};
      if(o.status!=='pending'||now()-o.createdAt>1800000)throw fail('주문이 만료되었습니다.',409);
      let p;try{p=await provider.lookup(o);}catch{p=await provider.confirm(o,paymentKey);}
      if(p.status==='IN_PROGRESS'||p.status==='READY')p=await provider.confirm(o,paymentKey);
      return accept(s,o,p);
    }),
    reconcile:(owner,id)=>transaction(async s=>{const o=owned(s,owner,id);return accept(s,o,await provider.lookup(o));}),
    webhook:id=>transaction(async s=>{const o=s.orders[id];if(!o)return {ok:true};await accept(s,o,await provider.lookup(o));return {ok:true};}),
    refund:(owner,id)=>transaction(async s=>{
      const o=owned(s,owner,id);
      if(o.status==='canceled')return {status:'canceled'};
      if(o.status!=='paid'||o.remaining!==o.credits)throw fail('전액 미사용 주문만 자동 환불할 수 있습니다.',409);
      const p=await provider.cancel(o);if(p.status!=='CANCELED')throw fail('환불 상태를 확인해주세요.',409);
      return accept(s,o,p);
    }),
    async run(owner,id,fingerprint,generate,transferConsent){
      if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{16,80}$/.test(id))throw fail('요청 ID가 필요합니다.');
      const key=owner+':'+id;
      const prior=await transaction(s=>{
        if(blocked(s,owner))throw fail('취소된 결제의 사용 내역을 확인해야 합니다. 관리자에게 문의해주세요.',409);
        const old=s.jobs[key];if(old){if(old.fingerprint!==fingerprint)throw fail('요청 ID가 중복되었습니다.',409);if(old.status==='done')return old.result;throw fail(old.status==='pending'?'처리 중입니다. 잠시 후 다시 확인해주세요.':'종료된 요청입니다. 다시 시도해주세요.',old.status==='pending'?409:410);}
        if(available(s,owner)<cost)throw fail('AI 크레딧이 부족합니다.',402);
        let left=cost;const allocations=[];
        const trial=Math.min(left,s.trials?.[owner]??0);
        if(trial){s.trials[owner]-=trial;left-=trial;allocations.push(['trial',trial]);}
        for(const o of Object.values(s.orders)){if(o.owner!==owner||o.status!=='paid')continue;const n=Math.min(left,o.remaining);if(n){o.remaining-=n;left-=n;allocations.push([o.id,n]);}if(!left)break;}
        s.jobs[key]={id,owner,fingerprint,transferConsent,status:'pending',allocations,cost,createdAt:now()};return null;
      });
      if(prior)return prior;
      try{const result=await generate();await transaction(s=>{s.jobs[key].status='done';s.jobs[key].result=result;});return result;}
      catch(e){await transaction(s=>{const j=s.jobs[key];if(j.status==='pending'){release(s,j);j.status='failed';}});throw e;}
    }
  };
}
