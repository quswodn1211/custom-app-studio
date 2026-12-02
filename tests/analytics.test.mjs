import test from 'node:test';
import assert from 'node:assert/strict';
import {recordVisit,analyticsSummary,visitorCookie} from '../server/analytics.mjs';
test('repeat browser views increase traffic but not unique visitors',()=>{
  const now=Date.parse('2026-12-02T01:00:00Z'),r={id:'app',stats:{views:10,bytes:200}};
  const a=recordVisit(r,'visitor-one',100,now),b=recordVisit(a,'visitor-one',100,now),c=recordVisit(b,'visitor-two',50,now);
  const summary=analyticsSummary(c,now);assert.equal(summary.views,13);assert.equal(summary.bytes,450);assert.equal(summary.visitorsToday,2);assert.equal(summary.visitors30d,2);assert.equal(r.stats.views,10);
  assert.equal(summary.days[0].views,3);assert.equal(summary.days[0].bytes,250);assert.ok(!('visitors' in summary));
});
test('daily visitor reset uses Korea midnight and retention is 30 calendar days',()=>{
  const before=Date.parse('2026-12-01T14:59:00Z'),after=Date.parse('2026-12-01T15:01:00Z');
  let r=recordVisit({id:'app',stats:{views:0,bytes:0}},'same',10,before);
  assert.equal(analyticsSummary(r,after).visitorsToday,0);
  r=recordVisit(r,'same',10,after);assert.equal(analyticsSummary(r,after).visitors30d,1);assert.equal(r.analytics.days.length,2);
  r=recordVisit(r,'new',10,after+30*86400000);assert.equal(analyticsSummary(r,after+30*86400000).visitors30d,1);assert.equal(r.stats.views,3);
});
test('visitor cookie is anonymous, httpOnly and retained on repeat requests',()=>{
  const first=visitorCookie({},true);assert.match(first.cookie,/HttpOnly/);assert.match(first.cookie,/Secure/);
  const again=visitorCookie({cookie:first.cookie.split(';')[0]},true);assert.equal(again.id,first.id);assert.equal(again.cookie,null);
  assert.ok(visitorCookie({cookie:'studio_visitor=invalid'},false).cookie);
});
