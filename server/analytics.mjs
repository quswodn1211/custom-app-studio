import {createHash,randomUUID} from 'node:crypto';
const DAY=86400000;
const dateKey=time=>new Date(time+9*3600000).toISOString().slice(0,10);
export function visitorCookie(headers,secure){
  const value=(headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('studio_visitor='))?.slice(15);
  const valid=typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
  const id=valid?value:randomUUID();
  return {id,cookie:valid?null:`studio_visitor=${id}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${secure?'; Secure':''}`};
}
export function recordVisit(record,visitorId,bytes,now=Date.now()){
  const today=dateKey(now),cutoff=dateKey(now-29*DAY),previous=record.analytics||{};
  const visitors=Object.fromEntries(Object.entries(previous.visitors||{}).filter(([,date])=>date>=cutoff));
  const visitor=createHash('sha256').update(record.id+':'+visitorId).digest('hex');
  const firstToday=visitors[visitor]!==today;
  visitors[visitor]=today;
  const days=(previous.days||[]).filter(d=>d.date>=cutoff).map(d=>({...d}));
  let day=days.find(d=>d.date===today);if(!day){day={date:today,views:0,bytes:0,visitors:0};days.push(day);}
  day.views++;day.bytes+=bytes;if(firstToday)day.visitors++;
  return {...record,stats:{...record.stats,views:(record.stats?.views||0)+1,bytes:(record.stats?.bytes||0)+bytes},
    analytics:{startedAt:previous.startedAt||new Date(now).toISOString(),visitors,days}};
}
export function analyticsSummary(record,now=Date.now()){
  const today=dateKey(now),cutoff=dateKey(now-29*DAY),data=record.analytics;
  return {...record.stats,visitorsToday:data?.days?.find(d=>d.date===today)?.visitors||0,
    visitors30d:Object.values(data?.visitors||{}).filter(date=>date>=cutoff).length,
    days:(data?.days||[]).filter(d=>d.date>=cutoff),startedAt:data?.startedAt||null,timeZone:'Asia/Seoul'};
}
