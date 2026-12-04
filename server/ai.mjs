import {assembleSections} from './sections.mjs';
import { providerError } from './provider-error.mjs';
import {ensureTaskFlow,taskScreen} from './task-plan.mjs';
import { parseProject, uid, TYPES, ACTIONS } from '../src/model.mjs';

const object = properties => ({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const string = {type:'string'};
const number = {type:'number'};
export const blueprintSchema = object({capability:{type:'string',enum:['presentation','taskCollection']},screens:{type:'array',items:object({
  key:string,name:string,background:string,widgets:{type:'array',items:object({
    type:{type:'string',enum:TYPES},text:string,
    x:number,y:number,width:number,height:number,fontSize:number,radius:number,color:string,background:string,
    action:object({type:{type:'string',enum:ACTIONS},value:string})
  })}
})}});
const sectionsSchema=object({plan:{anyOf:[
  object({kind:{type:'string',enum:['checklist','shopping','introduction']},theme:{type:'string',enum:['forest','indigo','ocean','berry']},inputLabel:string,categoryLabel:string,intro:string,activities:string,join:string}),
  object({eventKind:{type:'string',enum:['stamp','menuOrder']},items:{type:'array',items:string}}),
  blueprintSchema
]}});
const error=(message,status=502)=>Object.assign(new Error(message),{status});
export function validatePrompt(name,prompt) {
  if(typeof name!=='string'||!name.trim()||name.trim().length>60) throw error('앱 제목을 1~60자로 입력해주세요.',400);
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>50) throw error('요청 내용을 1~50자로 입력해주세요.',400);
}
function designColor(value,fallback) {
  const hex=typeof value==='string' ? value.trim().replace(/^#/,'') : '';
  if(/^[a-f0-9]{6}$/i.test(hex))return '#'+hex;
  if(/^[a-f0-9]{3}$/i.test(hex))return '#'+[...hex].map(c=>c+c).join('');
  return fallback;
}
export function blueprintToProject(blueprint,name) {
  const invalid=reason=>{throw error('AI 설계 오류: '+reason,422);};
  if(!blueprint||!Array.isArray(blueprint.screens)||!blueprint.screens.length||blueprint.screens.length>5) invalid('화면은 1~5개여야 합니다.');
  const ids=new Map();
  for(const s of blueprint.screens) {
    if(!s||typeof s.key!=='string'||!s.key||ids.has(s.key)||typeof s.name!=='string'||s.name.length>60
      ||!Array.isArray(s.widgets)||s.widgets.length>30) invalid('화면 이름, 식별자 또는 위젯 수가 올바르지 않습니다.');
    ids.set(s.key,uid());
  }
  const project={schemaVersion:1,id:uid(),name:name.trim(),screens:blueprint.screens.map(s=>({id:ids.get(s.key),name:s.name,background:designColor(s.background,'#ffffff'),
    widgets:s.widgets.map(w=>{
      if(!w || typeof w.text!=='string'||w.text.length>1000||!w.action||typeof w.action.value!=='string'||w.action.value.length>2000) invalid('위젯의 텍스트 또는 동작 값이 올바르지 않습니다.');
      if(!['x','y','width','height','fontSize','radius'].every(k=>Number.isFinite(w[k]))) invalid('위젯 위치와 크기에는 숫자가 필요합니다.');
      // parseProject applies the same canvas bounds as the visual editor.
      if(w.action.type==='navigate'&&!ids.has(w.action.value)) invalid('이동할 화면을 찾을 수 없습니다.');
      // Construct an allowlisted object; discard unknown instructions, URLs and code.
      return {id:uid(),type:w.type,text:w.text,x:w.x,y:w.y,width:w.width,height:w.height,fontSize:w.fontSize,radius:w.radius,
        color:designColor(w.color,'#17243b'),background:designColor(w.background,'#ffffff'),uri:'',action:{type:w.action.type,value:w.action.type==='navigate'?ids.get(w.action.value):w.action.value}};
    })}))};
  try {return parseProject(JSON.stringify(project));} catch {invalid('지원하지 않는 위젯, 동작 또는 링크가 포함되어 있습니다.');}
}
export function openAIGenerator({apiKey=process.env.OPENAI_API_KEY,model=process.env.OPENAI_MODEL,fetchImpl=fetch}={}) {
  return async ({name,prompt,model:selected=model,signal})=>{
    validatePrompt(name,prompt);
    if(!apiKey||!selected) throw error('서버에 AI API 키와 모델을 설정해주세요.',503);
    let response;
    try {
      response=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',signal,
        headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
        body:JSON.stringify({model:selected,store:false,max_output_tokens:7000,
          instructions:'For event stamp tours or booth check-ins use eventKind stamp with unique booth names in items. Example: 축제에서 체험, 공연 부스 스탬프를 모으고 적립 문자 보내줘. For restaurants, cafes, delivery counters, kiosks and festival menu orders use eventKind menuOrder with menu names in items. Example: 커피, 레몬에이드 주문을 받고 운영자에게 문자 보내줘. For example 카페에서 아메리카노와 라테를 주문하는 앱 uses menuOrder with items ["아메리카노","라테"]. The published widget already handles quantities and order submission. Preserve named booths/menu items; do not replace order submission with decorative buttons or promise payment. Notification recipients and staff codes are private deployment settings, never output phone numbers or secrets. Use the compact plan kind checklist for study, todo and checklists; shopping for shopping lists; introduction for club or organization introductions. Choose a theme reflecting the request, and provide concise Korean inputLabel and categoryLabel specific to the subject for checklist/shopping. Use empty strings for unused fields. For introduction write at most 120 characters per section of Korean intro, activities and join copy for the requested subject. Do not invent contact info, schedules or URLs. Other requests use the blueprint plan. Plan the requested Korean mobile app, then build its functional screens. Select taskCollection for a to-do list, checklist, shopping list, or similar entry tracking app. All screens share one local collection. For taskCollection put input, button with addTask action, and taskList on the home screen. taskList rows toggle completion and delete automatically. completedList shows only completed rows. Return only the requested schema. Canvas 360x640. 1-5 screens, at most 30 widgets each. All widgets inside canvas; width/height >=24, fontSize 8-72, radius 0-100. Colors six-digit hex. Screen keys unique; navigate actions reference keys. Available widget types: text, button, image, box, input, taskList, completedList. Available actions: none, addTask, navigate, message, url. No external code, APIs or authentication. Do not claim unsupported features work. Prefer concise UI labels. Use none with empty value when no action. Only use http(s) URLs explicitly requested by the user. Do not include tutorial or usage explanations.',
          input:JSON.stringify({name:name.trim(),request:prompt.trim()}),
          text:{format:{type:'json_schema',name:'app_blueprint',strict:true,schema:sectionsSchema}}})});
    } catch(e) { if(signal?.aborted) throw error('생성이 취소되었거나 시간이 초과되었습니다.',504); throw error('AI 서비스에 연결하지 못했습니다.'); }
    if(!response.ok) throw await providerError(response);
    const data=await response.json();
    if(data.status!=='completed') throw error('AI 생성이 완료되지 않았습니다. 다시 시도해주세요.');
    const parts=(data.output||[]).flatMap(x=>x.content||[]);
    if(parts.some(p=>p.type==='refusal')) throw error('해당 요청으로 앱을 생성할 수 없습니다.',422);
    const text=parts.filter(p=>p.type==='output_text').map(p=>p.text).join('');
    if(!text||text.length>200000) throw error('AI 응답 형식이 올바르지 않습니다.');
    let blueprint;try{blueprint=JSON.parse(text);}catch{throw error('AI 응답 형식이 올바르지 않습니다.');}
    blueprint=blueprint?.plan??blueprint;
    if(['stamp','menuOrder'].includes(blueprint?.eventKind))return assembleSections(blueprint,name,prompt);
    if(['shopping','checklist','introduction'].includes(blueprint?.kind))return assembleSections(blueprint,name,prompt);
    if(blueprint?.capability==='taskCollection'){
      let project;
      try{project=blueprintToProject(blueprint,name);}
      catch{project={schemaVersion:1,id:uid(),name:name.trim(),screens:[taskScreen(name.trim())]};}
      return parseProject(JSON.stringify(ensureTaskFlow(project)));
    }
    return blueprintToProject(blueprint,name);
  };
}

export function generationGate(generate,{limit=10,now=Date.now,timeoutMs=60000}={}) {
  const owners=new Map();let active=0;
  return async(owner,input,signal)=>{
    validatePrompt(input?.name,input?.prompt);
    let state=owners.get(owner);
    if(!state||now()-state.start>=3600000) {state={start:now(),count:0,busy:false};owners.set(owner,state);}
    if(state.busy||active>=2) throw error('생성 중입니다. 잠시 후 다시 시도해주세요.',429);
    if(state.count>=limit) throw error('시간당 AI 생성 횟수를 초과했습니다.',429);
    state.count++;state.busy=true;active++;
    const controller=new AbortController();const abort=()=>controller.abort();
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    const timer=setTimeout(abort,timeoutMs);
    try {
      const result=await generate({...input,signal:controller.signal});
      if(controller.signal.aborted) throw error('생성이 취소되었거나 시간이 초과되었습니다.',504);
      return result;
    } finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);state.busy=false;active--;}
  };
}
