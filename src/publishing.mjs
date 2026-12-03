export function normalizeServer(value) {
  const url=new URL(value.trim());
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||url.pathname!=='/') throw new Error('서버 기본 주소를 확인해주세요.');
  return url.origin;
}
export function publishingClient(base, token) {
  const origin=normalizeServer(base);
  if(!token.trim()) throw new Error('관리 토큰을 입력해주세요.');
  async function request(path, payload, signal, timeout=15000) {
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),timeout);
    const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    try {
      const response=await fetch(origin+path,{method:payload===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token.trim(),'Content-Type':'application/json'},
        body:payload===undefined?undefined:JSON.stringify(payload),signal:controller.signal,redirect:'error'});
      const data=await response.json();
      if(!response.ok) throw Object.assign(new Error(data.error || '서버 요청에 실패했습니다.'),{status:response.status});
      return data;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort',abort); }
  }
  return { list:()=>request('/v1/apps'), publish:project=>request('/v1/apps/publish',{project}),
    generate:(name,prompt,signal,requestId)=>request('/v1/ai/generate',{name,prompt,requestId:requestId||makeRequestId()},signal,75000),
    edit:(project,prompt,screenId,widgetId,signal,requestId)=>request('/v1/ai/edit',{project,prompt,screenId,widgetId,requestId:requestId||makeRequestId()},signal,75000),
    qr:id=>request('/v1/apps/'+encodeURIComponent(id)+'/qr'),
    selectModel:model=>request('/v1/billing/model',{model}),
    logout:()=>request('/v1/logout',{}),
    billing:()=>request('/v1/billing'),
    order:packId=>request('/v1/billing/orders',{packId}),
    reconcile:id=>request('/v1/billing/orders/'+encodeURIComponent(id)+'/reconcile',{}),
    refund:id=>request('/v1/billing/orders/'+encodeURIComponent(id)+'/refund',{}),
    toggle:(id,start)=>request('/v1/apps/'+encodeURIComponent(id)+(start?'/start':'/stop'),{}) };
}
export function makeRequestId(){return Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)+'_'+Math.random().toString(36).slice(2);}
