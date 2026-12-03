import {widget,uid,isSafeUrl,parseProject} from '../src/model.mjs';

// Lay out editable native widgets in reading order. All dimensions are canvas units.
function page(name) {
  const screen={id:uid(),name,background:'#f6f7fb',widgets:[]};
  let top=20;
  function section(type,text,height,options={}) {
    const item={...widget(type),x:18,y:top,width:324,height,text,...options};
    screen.widgets.push(item);
    top+=height+10;
    return item;
  }
  return {screen,section};
}
export function assembleSections(plan,name,prompt) {
  const home=page('홈');
  const pages=[home.screen];
  const themes={forest:'#15634d',indigo:'#433878',ocean:'#15536e',berry:'#783755'};
  const accent=themes[plan.theme]??(plan.kind==='shopping'?themes.forest:themes.indigo);
  const title=(p,label)=>p.section('text',label.slice(0,60),72,{fontSize:24,color:'#ffffff',background:accent});
  const button=(p,label,type,value='')=>p.section('button',label,46,{background:accent,action:{type,value}});
  title(home,name);
  if(plan.eventKind){
    const items=[...new Set((plan.items||[]).filter(v=>typeof v==='string').map(v=>v.replace(/[|\n]/g,' ').trim().slice(0,48)).filter(Boolean))].slice(0,12);
    if(!items.length)items.push(...(plan.eventKind==='stamp'?['입구','체험 부스']:['커피','주스']));
    home.section(plan.eventKind,items.join('|'),508,{background:'#ffffff'});
  }else if(plan.kind==='introduction'){
    const activities=page('활동'), join=page('가입 안내');
    pages.push(activities.screen,join.screen);
    const content=(p,text)=>p.section('text',text.slice(0,180),200,{fontSize:16});
    content(home,plan.intro);
    button(home,'활동 보기','navigate',activities.screen.id);
    button(home,'가입 안내','navigate',join.screen.id);
    title(activities,'활동');content(activities,plan.activities);
    button(activities,'가입 안내','navigate',join.screen.id);
    button(activities,'홈으로','navigate',home.screen.id);
    title(join,'가입 안내');content(join,plan.join);
    const url=prompt.match(/https?:\/\/[^\s<>"']+/i)?.[0];
    if(url && isSafeUrl(url))button(join,'가입 링크 열기','url',url);
    button(join,'홈으로','navigate',home.screen.id);
  }else{
    const shopping=plan.kind==='shopping';
    home.section('progress',shopping?'구매':'완료',40);
    home.section('input',plan.inputLabel?.trim().slice(0,24)||(shopping?'품목 이름':'할 일'),48);
    home.section(shopping?'quantity':'category',shopping?'수량':plan.categoryLabel?.trim().slice(0,24)||'과목 또는 분류',44);
    button(home,'추가','addTask');
    home.section('taskList',shopping?'장바구니가 비어 있습니다':'등록한 할 일이 없습니다',240);
    const done=page(shopping?'구매한 품목':'완료한 항목');
    pages.push(done.screen);
    button(home,done.screen.name,'navigate',done.screen.id);
    title(done,done.screen.name);done.section('completedList','아직 항목이 없습니다',392);
    button(done,'홈으로','navigate',home.screen.id);
  }
  for(const s of pages){
    let bottom=0;
    for(const w of s.widgets){
      if(w.y<bottom||w.y+w.height>640)throw new Error('Section layout exceeds canvas');
      bottom=w.y+w.height;
      if(w.action.type==='navigate'&&!pages.some(p=>p.id===w.action.value))throw new Error('Missing navigation target');
    }
  }
  return parseProject(JSON.stringify({schemaVersion:1,id:uid(),name,screens:pages}));
}
