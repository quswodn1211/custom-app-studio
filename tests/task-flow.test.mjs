import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {openAIGenerator} from '../server/ai.mjs';
import {applyEdits} from '../server/ai-edit.mjs';

test('generated task collection repairs missing controls, runs, persists and supports follow-up edits',async()=>{
  const plan={capability:'taskCollection',screens:[{key:'home',name:'홈',background:'#ffffff',widgets:[]}]};
  const generate=openAIGenerator({apiKey:'test',model:'test',fetchImpl:async()=>({ok:true,json:async()=>({
    status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(plan)}]}]
  })})});
  const generated=await generate({name:'할 일',prompt:'할 일 앱 만들어줘'});
  const home=generated.screens[0];
  const project=applyEdits(generated,[{type:'addCompletedScreen',screenId:home.id},
    {type:'set',screenId:home.id,widgetId:home.widgets[2].id,field:'background',value:'#663399'}]);
  const launch=await browser(project);
  let app=await launch();
  const input=app.children[1];input.value='과제 제출';input.oninput();app.children[2].onclick();
  assert.match(app.children[3].children[0].children[0].textContent,/과제 제출/);
  app.children[3].children[0].children[0].onclick();
  app=await launch();assert.match(app.children[3].children[0].children[0].textContent,/☑/);
  app.children[4].onclick();
  const completed=app.children[1];assert.match(completed.children[0].children[0].textContent,/과제 제출/);
  completed.children[0].children[1].onclick();
  app=await launch();assert.equal(app.children[3].children.length,0);
});


async function browser(project){
  const source=await readFile(new URL('../server/runtime.js',import.meta.url),'utf8');
  const stored=new Map();
  function element(tag){return {tag,style:{},children:[],append(...els){this.children.push(...els);},
    replaceChildren(){this.children=[];},setAttribute(){},remove(){}};}
  async function launch(){
    const app=element('main');app.clientWidth=360;app.clientHeight=640;
    vm.runInNewContext(source,{document:{getElementById:id=>id==='app'?app:element(id),createElement:element},
      location:{pathname:'/a/test'},localStorage:{getItem:key=>stored.get(key),setItem:(key,v)=>stored.set(key,v)},
      ResizeObserver:class{observe(){}},fetch:async()=>({ok:true,json:async()=>({project})})});
    await new Promise(resolve=>setImmediate(resolve));return app;
  }
  return launch;
}

for(const kind of ['checklist','shopping','introduction']){
  test(kind+' section plan works after publication',async()=>{
    const plan={kind,intro:'사진 동아리',activities:'출사 모임',join:'가입 안내'};
    const generate=openAIGenerator({apiKey:'test',model:'test',fetchImpl:async()=>({ok:true,json:async()=>({
      status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({plan})}]}]
    })})});
    const project=await generate({name:'테스트',prompt:'가입 링크 https://example.org/join'});
    const launch=await browser(project);let app=await launch();
    if(kind==='introduction'){
      app.children[2].onclick();assert.equal(app.children[1].children[0].textContent,'출사 모임');
      app.children[2].onclick();assert.equal(project.screens[2].widgets[2].action.value,'https://example.org/join');
      app.children[3].onclick();assert.equal(app.children[1].children[0].textContent,'사진 동아리');return;
    }
    assert.match(app.children[1].textContent,/0\/0/);
    app.children[2].value='항목';app.children[2].oninput();
    app.children[3].value=kind==='shopping'?'3':'수학';app.children[3].oninput();
    app.children[4].onclick();
    const list=app.children[5];const line=list.children.at(-1);
    if(kind==='shopping')assert.match(line.children[0].textContent,/× 3/);
    else assert.equal(list.children[0].textContent,'수학');
    line.children[0].onclick();app=await launch();assert.match(app.children[1].textContent,/1\/1/);
    app.children[6].onclick();assert.match(app.children[1].children.at(-1).children[0].textContent,/항목/);
  });
}
