function mountEvent(el,widget){
  const endpoint='/v1/public/apps/'+encodeURIComponent(location.pathname.split('/').pop())+'/events';
  const stamp=widget.type==='stamp';
  const choices=[...new Set(widget.text.split('|').map(v=>v.trim()).filter(Boolean))];
  const key='event-request:'+location.pathname+':'+widget.id;
  function make(tag,label){
    const node=document.createElement(tag);
    if(label)node.textContent=label;
    el.append(node);return node;
  }
  Object.assign(el.style,{display:'flex',flexDirection:'column',alignItems:'stretch',justifyContent:'flex-start',gap:'10px',padding:'14px',overflow:'auto'});
  const select=make('select');select.setAttribute('aria-label',stamp?'부스':'메뉴');
  for(const choice of choices){const o=document.createElement('option');o.textContent=choice;o.value=choice;select.append(o);}
  const input=make('input');
  if(stamp){input.type='password';input.placeholder='운영자 코드';input.autocomplete='off';}
  else{input.type='number';input.min='1';input.max='20';input.value='1';}
  input.setAttribute('aria-label',stamp?'운영자 코드':'수량');
  const submit=make('button',stamp?'스탬프 적립':'주문 접수');
  const status=make('p');status.setAttribute('role','status');
  const history=make('div');
  async function refresh(){
    const response=await fetch(endpoint,{cache:'no-store'});
    if(!response.ok)throw new Error('접수 내역을 불러올 수 없습니다.');
    const {events}=await response.json();
    const mine=events.filter(e=>e.widget===widget.id);
    history.replaceChildren();
    if(stamp){const count=document.createElement('p');count.textContent=choices.filter(c=>mine.some(e=>e.item===c)).length+' / '+choices.length+' 적립';history.append(count);}
    for(const e of mine){const line=document.createElement('p');line.textContent='#'+e.id+' '+e.item+(stamp?' 적립':' × '+e.qty);history.append(line);}
  }
  submit.onclick=async()=>{
    submit.disabled=true;
    try{
      const qty=stamp?1:Number(input.value);
      if(!Number.isInteger(qty)||qty<1||qty>20)throw new Error('수량은 1~20으로 입력해주세요.');
      const fingerprint=JSON.stringify([select.value,qty]);
      let pending=JSON.parse(localStorage.getItem(key)||'null');
      if(pending?.fingerprint!==fingerprint){pending={fingerprint,request:crypto.randomUUID()};localStorage.setItem(key,JSON.stringify(pending));}
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        widget:widget.id,item:select.value,qty,request:pending.request,pin:stamp?input.value:undefined})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'접수 실패');
      localStorage.removeItem(key);
      if(stamp)input.value='';
      status.textContent='#'+data.id+(stamp?' 적립 완료':' 주문 접수 완료');
      await refresh();
    }catch(e){status.textContent=e.message;}finally{submit.disabled=false;}
  };
  refresh().catch(e=>{status.textContent=e.message;});
}

