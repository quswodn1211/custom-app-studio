import {placeWidget} from './placement.mjs';
import {widget,uid} from '../src/model.mjs';

export function taskScreen(name){
  return {id:uid(),name,background:'#ffffff',widgets:[
    {...widget('text',24),text:name,fontSize:26},
    {...widget('input',100),text:'할 일을 입력하세요'},
    {...widget('button',170),text:'추가',action:{type:'addTask',value:''}},
    {...widget('taskList',242),height:350,text:'등록된 항목이 없습니다'}
  ]};
}
function link(screen,label,target){
  // Append a navigation control in free space rather than covering existing widgets.
  for(let y=600;y>=0;y-=4){
    if(screen.widgets.every(w=>w.y+w.height<=y||w.y>=y+36)){
      screen.widgets.push({...widget('button',y),height:36,text:label,action:{type:'navigate',value:target}});
      return;
    }
  }
  const button={...widget('button',600),height:36,text:label,action:{type:'navigate',value:target}};
  placeWidget(screen,button);screen.widgets.push(button);
}
export function addCompletedScreen(project,from){
  const target={id:uid(),name:'완료한 항목',background:'#ffffff',widgets:[
    {...widget('text',20),text:'완료한 항목',fontSize:26},
    {...widget('completedList',96),height:480,text:'완료한 항목이 없습니다'}
  ]};
  link(from,target.name,target.id);link(target,'돌아가기',from.id);project.screens.push(target);
}
export function ensureTaskFlow(project){
  const widgets=project.screens[0].widgets;
  const working=widgets.some(w=>w.type==='input') && widgets.some(w=>w.type==='taskList') &&
    widgets.some(w=>['button','image'].includes(w.type)&&w.action.type==='addTask');
  if(working)return project;
  const home=project.screens[0], repaired=taskScreen(project.name);
  // Keep the original screen identity so existing navigation still resolves.
  home.widgets=repaired.widgets;
  return project;
}

