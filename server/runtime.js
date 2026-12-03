(() => {
  const app=document.getElementById('app'), status=document.getElementById('status');
  const dialog=document.getElementById('dialog'); let project, current;
  document.getElementById('dismiss').onclick=()=>dialog.close();
  const storeKey='studio.tasks.'+location.pathname;
  let rows=[], draft='';
  function save(next){
    try{localStorage.setItem(storeKey,JSON.stringify(next));rows=next;return true;}
    catch{act({type:'message',value:'이 기기에 목록을 저장할 수 없습니다.'});return false;}
  }
  function add(){
    if(draft.trim() && save([...rows,{id:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2),text:draft.trim(),done:false}])){
      draft='';render();
    }
  }
  function list(el,w){
    Object.assign(el.style,{display:'block',overflowY:'auto'});
    const visible=rows.filter(r=>w.type!=='completedList'||r.done);
    if(!visible.length)el.textContent=w.text;
    for(const row of visible){
      const line=document.createElement('div'), toggle=document.createElement('button'), remove=document.createElement('button');
      toggle.textContent=(row.done?'☑ ':'☐ ')+row.text;toggle.setAttribute('aria-pressed',String(row.done));
      toggle.onclick=()=>{if(save(rows.map(r=>r.id===row.id?{...r,done:!r.done}:r)))render();};
      remove.textContent='삭제';remove.onclick=()=>{if(save(rows.filter(r=>r.id!==row.id)))render();};
      line.append(toggle,remove);el.append(line);
    }
  }
  function act(action) {
    if(action.type==='addTask')add();
    if(action.type==='navigate') { const next=project.screens.find(s=>s.id===action.value); if(next) { current=next; render(); } }
    if(action.type==='message') { document.getElementById('message').textContent=action.value; dialog.showModal(); }
    if(action.type==='url') { try { const url=new URL(action.value); if(['http:','https:'].includes(url.protocol)) window.open(url.href,'_blank','noopener,noreferrer'); } catch {} }
  }
  function render() {
    const sx=app.clientWidth/360, sy=app.clientHeight/640, scale=Math.min(sx,sy);
    app.replaceChildren(); app.style.background=current.background; document.title=project.name;
    for(const w of current.widgets) {
      const clickable=w.action.type!=='none'; const el=document.createElement(w.type==='input'?'input':clickable?'button':'div');
      Object.assign(el.style,{position:'absolute',left:w.x*sx+'px',top:w.y*sy+'px',width:w.width*sx+'px',height:w.height*sy+'px',
        borderRadius:w.radius*scale+'px',background:w.background,color:w.color,fontSize:w.fontSize*scale+'px',overflow:'hidden',
        display:'flex',alignItems:'center',justifyContent:w.type==='text'?'flex-start':'center',padding:'0',fontWeight:w.type==='button'?'700':'500'});
      if(w.type==='input'){
        el.placeholder=w.text;el.value=draft;el.maxLength=240;el.oninput=()=>{draft=el.value;};
        el.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)add();};
      }else if(w.type==='taskList'||w.type==='completedList')list(el,w);
      else if(w.type==='image' && w.uri) { const img=document.createElement('img'); img.src=w.uri; img.alt=w.text||''; el.append(img); }
      else if(w.type==='image') el.textContent='▧';
      else if(w.type!=='box') { const label=document.createElement('span'); label.textContent=w.text; label.style.padding='0 '+8*sx+'px'; el.append(label); }
      if(clickable) { el.onclick=()=>act(w.action); if(w.type==='image') el.setAttribute('aria-label',w.text||'이미지 버튼'); }
      app.append(el);
    }
  }
  new ResizeObserver(()=>{if(current)render();}).observe(app);
  fetch('/v1/public/apps/'+encodeURIComponent(location.pathname.split('/').pop()),{cache:'no-store'})
    .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);return data;})
    .then(data=>{project=data.project;if(project.screens.some(s=>s.widgets.some(w=>['input','taskList','completedList'].includes(w.type))))rows=JSON.parse(localStorage.getItem(storeKey)||'[]');current=project.screens[0];render();status.remove();})
    .catch(error=>{status.textContent=error.message||'앱을 열 수 없습니다.';});
})();
