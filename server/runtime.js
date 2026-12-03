(() => {
  const app=document.getElementById('app'), status=document.getElementById('status');
  const dialog=document.getElementById('dialog'); let project, current;
  document.getElementById('dismiss').onclick=()=>dialog.close();
  const storeKey='studio.tasks.'+location.pathname;
  let rows=[], draft='', category='', quantity='';
  function save(next){
    try{localStorage.setItem(storeKey,JSON.stringify(next));rows=next;return true;}
    catch{act({type:'message',value:'이 기기에 목록을 저장할 수 없습니다.'});return false;}
  }
  function add(){
    if(quantity&&!/^[1-9]\d{0,3}$/.test(quantity)){act({type:'message',value:'수량은 1~9999로 입력하세요.'});return;}
    if(draft.trim() && save([...rows,{id:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2),text:draft.trim(),done:false,category:category.trim(),quantity:quantity||(current.widgets.some(w=>w.type==='quantity')?'1':undefined)}])){
      draft='';quantity='';render();
    }
  }
  function list(el,w){
    Object.assign(el.style,{display:'block',overflowY:'auto',fontWeight:w.listWeight||'600'});
    const visible=rows.filter(r=>w.type!=='completedList'||r.done).sort((a,b)=>(a.category||'').localeCompare(b.category||''));
    if(!visible.length)el.textContent=w.text;
    let previous='';
    for(const row of visible){
      if(row.category&&row.category!==previous){const header=document.createElement('strong');header.textContent=row.category;el.append(header);}
      previous=row.category;
      const line=document.createElement('div'), toggle=document.createElement('button'), remove=document.createElement('button');
      Object.assign(line.style,{display:'flex',alignItems:'center',padding:'0.45em',borderBottom:'1px solid #d8dce5'});
      for(const button of [toggle,remove])Object.assign(button.style,{font:'inherit',color:'inherit',background:'transparent'});
      Object.assign(toggle.style,{flex:'1',minWidth:'0',overflowWrap:'anywhere',textAlign:'left',textDecoration:row.done?'line-through':'none'});
      toggle.textContent=(row.done?'☑ ':'☐ ')+row.text+(row.quantity?' × '+row.quantity:'');toggle.setAttribute('aria-pressed',String(row.done));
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
  const eventForms=new Map();
  function render() {
    const sx=app.clientWidth/360, sy=app.clientHeight/640, scale=Math.min(sx,sy);
    app.replaceChildren(); app.style.background=current.background; document.title=project.name;
    for(const w of current.widgets) {
      const clickable=w.action.type!=='none'; const el=eventForms.get(w.id)||document.createElement(['input','category','quantity'].includes(w.type)?'input':clickable?'button':'div');
      Object.assign(el.style,{position:'absolute',left:w.x*sx+'px',top:w.y*sy+'px',width:w.width*sx+'px',height:w.height*sy+'px',
        borderRadius:w.radius*scale+'px',background:w.background,color:w.color,fontSize:w.fontSize*scale+'px',overflow:'hidden',
        display:'flex',alignItems:'center',justifyContent:w.type==='text'?'flex-start':'center',padding:'0',fontWeight:w.type==='button'?'700':'500'});
      if(w.type==='stamp'||w.type==='menuOrder'){
        if(!eventForms.has(w.id)){mountEvent(el,w);eventForms.set(w.id,el);}
        Object.assign(el.style,{alignItems:'stretch',justifyContent:'flex-start',padding:'14px',overflow:'auto'});
      }
      else if(w.type==='progress')el.textContent=rows.filter(r=>r.done).length+'/'+rows.length+' '+(w.text||'완료');
      else if(w.type==='category'||w.type==='quantity'){
        const number=w.type==='quantity';el.placeholder=number?(w.text||'수량')+' (기본 1)':w.text;
        el.maxLength=number?4:32;el.value=number?quantity:category;el.inputMode=number?'numeric':'text';
        el.oninput=()=>{if(number)quantity=el.value;else category=el.value;};
      }else if(w.type==='input'){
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
