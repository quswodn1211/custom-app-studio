import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {openAIGenerator} from '../server/ai.mjs';
import {eventService} from '../server/events.mjs';
import {assembleSections} from '../server/sections.mjs';

test('orders persist once, use configured destination and survive SMS failure',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'studio-events-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const sent=[];
  const api=eventService(dir,{routes:{menu:{to:'configured'}},notify:async(...args)=>{sent.push(args);throw Error();}});
  const record={id:'menu-app',slug:'menu',project:assembleSections({eventKind:'menuOrder',items:['커피']},'축제','')};
  const payload={widget:record.project.screens[0].widgets[1].id,item:'커피',qty:2,to:'ignored',request:randomUUID()};
  const results=await Promise.all([api.submit(record,'visitor',payload),api.submit(record,'visitor',payload)]);
  assert.equal(results[0].id,results[1].id);assert.equal(sent.length,1);assert.equal(sent[0][0],'configured');
  assert.match(sent[0][1],/커피 ×2/);assert.equal(api.list(record.id)[0].notice,'unconfirmed');
  assert.deepEqual(api.list(record.id,'other'),[]);
  await assert.rejects(api.submit(record,'visitor',{...payload,item:'없는 메뉴'}));
});
test('stamp requires staff code and rejects repeated booth visits',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'studio-events-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const api=eventService(dir,{routes:{stamp:{pin:'private123'}}});
  const record={id:'stamp-app',slug:'stamp',project:assembleSections({eventKind:'stamp',items:['공연']},'부스','')};
  const payload={widget:record.project.screens[0].widgets[1].id,item:'공연',qty:1,request:randomUUID()};
  await assert.rejects(api.submit(record,'visitor',payload),e=>e.status===403);
  await api.submit(record,'visitor',{...payload,pin:'private123'});
  await assert.rejects(api.submit(record,'visitor',{...payload,request:randomUUID(),pin:'private123'}),e=>e.status===409);
  assert.equal(api.list(record.id,'visitor').length,1);
});


test('AI event plans produce editable widgets for both examples',async()=>{
  for(const [eventKind,items] of [['stamp',['체험','공연']],['menuOrder',['커피','레몬에이드']]]){
    const plan={eventKind,items};
    const generate=openAIGenerator({apiKey:'test',model:'test',fetchImpl:async()=>({ok:true,json:async()=>({
      status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({plan})}]}]
    })})});
    const project=await generate({name:'행사',prompt:items.join(',')+' 행사 앱 만들어줘'});
    const form=project.screens[0].widgets.find(w=>w.type===eventKind);
    assert.deepEqual(form.text.split('|'),items);
  }
});
