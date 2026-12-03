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

