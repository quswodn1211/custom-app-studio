import test from 'node:test';
import assert from 'node:assert/strict';
import {applyEdits} from '../server/ai-edit.mjs';
import {initialProject} from '../src/model.mjs';
test('AI edit preserves app identity, unmentioned widgets and images',()=>{
  const p=initialProject(),s=p.screens[0],w=s.widgets[0];s.widgets[2].uri='https://example.com/image.png';
  const r=applyEdits(p,[{type:'set',screenId:s.id,widgetId:w.id,field:'text',value:'"바뀐 제목"'}]);
  assert.equal(r.id,p.id);assert.equal(r.screens[0].widgets[0].text,'바뀐 제목');assert.equal(p.screens[0].widgets[0].text,w.text);assert.deepEqual(r.screens[0].widgets.slice(1),s.widgets.slice(1));
});
test('AI edit rejects arbitrary properties, unsafe actions and unknown targets',()=>{
  const p=initialProject(),op={type:'set',screenId:p.screens[0].id,widgetId:p.screens[0].widgets[0].id,field:'id',value:'"new"'};
  assert.throws(()=>applyEdits(p,[op]));assert.throws(()=>applyEdits(p,[{...op,field:'action',value:JSON.stringify({type:'url',value:'javascript:alert(1)'})}]));
  assert.throws(()=>applyEdits(p,[{...op,screenId:'missing'}]));assert.throws(()=>applyEdits(p,[]));
});
test('edit adds a page, content and nonoverlapping round-trip navigation',()=>{
  const p=initialProject(),home=p.screens[0];
  const ops=[
    {type:'addScreen',screenId:home.id,field:'details',value:'{"name":"상세"}'},
    {type:'addLink',screenId:home.id,value:'{"target":"details","label":"상세 보기"}'},
    {type:'add',screenId:'details',value:'{"type":"text","text":"상세 내용"}'},
    {type:'addLink',screenId:'details',value:JSON.stringify({target:home.id,label:'홈으로'})}
  ];
  const [source,destination]=applyEdits(p,ops).screens;
  assert.equal(source.widgets.at(-1).action.value,destination.id);
  assert.equal(destination.widgets.at(-1).action.value,source.id);
  for(const page of [source,destination]){
    const button=page.widgets.at(-1);
    assert.ok(page.widgets.slice(0,-1).every(w=>button.y>=w.y+w.height||w.y>=button.y+button.height||button.x>=w.x+w.width||w.x>=button.x+button.width));
  }
});

test('menu order edits add a working widget and update its items in place',()=>{
  const p=initialProject(),screen=p.screens[0];
  screen.widgets=[];
  const op={type:'setMenuItems',screenId:screen.id,widgetId:'',value:JSON.stringify(['커피','차'])};
  const first=applyEdits(p,[op]);
  const menu=first.screens[0].widgets[0];
  assert.equal(menu.type,'menuOrder');
  const second=applyEdits(first,[{...op,widgetId:menu.id,value:'["커피","차","라테"]'}]);
  assert.deepEqual(second.screens[0].widgets,[{...menu,text:'커피|차|라테'}]);
  assert.throws(()=>applyEdits(first,[{...op,value:'["커피|차"]'}]));
});
