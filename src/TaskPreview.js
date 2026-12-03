import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {Text,TextInput,View,ScrollView,Pressable} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {uid} from './model.mjs';

export const TaskContext=createContext(null);
let pending=Promise.resolve();
export function TaskPreview({storageKey,children,shopping=false}) {
  const [draft,setDraft]=useState('');
  const [category,setCategory]=useState('');
  const [quantity,setQuantity]=useState('');
  const [rows,setRows]=useState([]);
  const [ready,setReady]=useState(!storageKey);
  const [error,setError]=useState('');
  const latest=useRef([]);
  useEffect(()=>{
    let active=true;
    if(storageKey) pending.then(()=>AsyncStorage.getItem(storageKey)).then(raw=>{
      if(active){latest.current=JSON.parse(raw||'[]');setRows(latest.current);setReady(true);}
    }).catch(()=>{if(active)setError('목록을 불러올 수 없습니다.');});
    return ()=>{active=false;};
  },[storageKey]);
  function update(next){
    if(!ready)return;
    latest.current=next;setRows(next);
    if(storageKey)pending=pending.then(()=>AsyncStorage.setItem(storageKey,JSON.stringify(next))).catch(()=>setError('목록을 저장할 수 없습니다.'));
  }
  function add(){
    if(!ready||!draft.trim())return;
    if(quantity && !/^[1-9]\d{0,3}$/.test(quantity)){setError('수량은 1~9999로 입력하세요.');return;}
    update([...latest.current,{id:uid(),text:draft.trim(),done:false,category:category.trim(),quantity:quantity||(shopping?'1':undefined)}]);
    setDraft('');setQuantity('');setError('');
  }
  const toggle=id=>update(latest.current.map(r=>r.id===id?{...r,done:!r.done}:r));
  const remove=id=>update(latest.current.filter(r=>r.id!==id));
  return <TaskContext.Provider value={{draft,setDraft,category,setCategory,quantity,setQuantity,rows,add,toggle,remove,ready}}>{children}{!!error&&<Text accessibilityRole="alert">{error}</Text>}</TaskContext.Provider>;
}
function EventPreview({item,style}){
  const [receipts,setReceipts]=useState([]);
  const [qty,setQty]=useState('1');
  const stamp=item.type==='stamp';
  return <ScrollView keyboardShouldPersistTaps="handled" style={{width:'100%',padding:12}}>
    <Text>미리보기 · 실제 접수 및 문자 발송 없음</Text>
    {!stamp&&<TextInput accessibilityLabel="수량" keyboardType="number-pad" value={qty} onChangeText={setQty}/>}
    {item.text.split('|').map(v=>v.trim()).filter(Boolean).map((v,i)=>{
      const checked=stamp&&receipts.includes(v);
      return <Pressable accessibilityRole="button" key={i} disabled={checked||(!stamp&&!/^(?:[1-9]|1[0-9]|20)$/.test(qty))} onPress={()=>setReceipts(old=>[...old,stamp?v:v+' × '+qty])} style={{padding:10}}>
        <Text style={style}>{checked?'✓ ':''}{v}</Text></Pressable>;
    })}
    {receipts.map((v,i)=><Text key={i}>{v}</Text>)}
  </ScrollView>;
}
export function TaskControl({item,scale}) {
  const state=useContext(TaskContext);
  const style={fontSize:item.fontSize*scale,color:item.color,fontWeight:['taskList','completedList'].includes(item.type)?item.listWeight||'600':'400'};
  if(['stamp','menuOrder'].includes(item.type))return <EventPreview item={item} style={style}/>;
  if(!state)return <Text style={style}>{item.text}</Text>;
  if(item.type==='progress')return <Text style={style}>{state.rows.filter(r=>r.done).length}/{state.rows.length} {item.text||'완료'}</Text>;
  if(item.type==='quantity'||item.type==='category'){
    const number=item.type==='quantity';
    return <TextInput style={[style,{width:'100%',paddingHorizontal:8}]} accessibilityLabel={item.text||item.type} placeholder={number?(item.text||'수량')+' (기본 1)':item.text} keyboardType={number?'number-pad':'default'} maxLength={number?4:32} value={number?state.quantity:state.category} onChangeText={number?state.setQuantity:state.setCategory}/>;
  }
  if(item.type==='input')return <TextInput style={[style,{width:'100%',paddingHorizontal:8}]} accessibilityLabel={item.text||'항목 입력'} placeholder={item.text} value={state.draft} editable={state.ready} maxLength={240} onChangeText={state.setDraft} onSubmitEditing={state.add}/>;
  const rows=state.rows.filter(r=>item.type!=='completedList'||r.done).sort((a,b)=>(a.category||'').localeCompare(b.category||''));
  return <ScrollView keyboardShouldPersistTaps="handled" style={{width:'100%'}}>{!rows.length&&<Text style={style}>{item.text}</Text>}{rows.map((r,i)=><View key={r.id}>{r.category&&r.category!==rows[i-1]?.category?<Text style={style}>{r.category}</Text>:null}<View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:10,paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#d8dce5"}}>
    <Pressable accessibilityRole="checkbox" accessibilityState={{checked:r.done}} style={{flex:1}} onPress={()=>state.toggle(r.id)}><Text style={[style,r.done&&{textDecorationLine:'line-through'}]}>{r.done?'☑':'☐'} {r.text}{r.quantity?' × '+r.quantity:''}</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={r.text+' 삭제'} onPress={()=>state.remove(r.id)}><Text style={style}>삭제</Text></Pressable>
  </View></View>)}</ScrollView>;
}

