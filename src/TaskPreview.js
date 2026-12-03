import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {Text,TextInput,View,ScrollView,Pressable} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {uid} from './model.mjs';

export const TaskContext=createContext(null);
let pending=Promise.resolve();
export function TaskPreview({storageKey,children}) {
  const [draft,setDraft]=useState('');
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
  function add(){if(ready&&draft.trim()){update([...latest.current,{id:uid(),text:draft.trim(),done:false}]);setDraft('');}}
  const toggle=id=>update(latest.current.map(r=>r.id===id?{...r,done:!r.done}:r));
  const remove=id=>update(latest.current.filter(r=>r.id!==id));
  return <TaskContext.Provider value={{draft,setDraft,rows,add,toggle,remove,ready}}>{children}{!!error&&<Text accessibilityRole="alert">{error}</Text>}</TaskContext.Provider>;
}
export function TaskControl({item,scale}) {
  const state=useContext(TaskContext);
  const style={fontSize:item.fontSize*scale,color:item.color};
  if(!state)return <Text style={style}>{item.text}</Text>;
  if(item.type==='input')return <TextInput style={[style,{width:'100%',paddingHorizontal:8}]} accessibilityLabel={item.text||'항목 입력'} placeholder={item.text} value={state.draft} editable={state.ready} maxLength={240} onChangeText={state.setDraft} onSubmitEditing={state.add}/>;
  const rows=state.rows.filter(r=>item.type!=='completedList'||r.done);
  return <ScrollView keyboardShouldPersistTaps="handled" style={{width:'100%'}}>{!rows.length&&<Text style={style}>{item.text}</Text>}{rows.map(r=><View key={r.id} style={{flexDirection:'row',alignItems:'center',padding:6}}>
    <Pressable accessibilityRole="checkbox" accessibilityState={{checked:r.done}} style={{flex:1}} onPress={()=>state.toggle(r.id)}><Text style={style}>{r.done?'☑':'☐'} {r.text}</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={r.text+' 삭제'} onPress={()=>state.remove(r.id)}><Text style={style}>삭제</Text></Pressable>
  </View>)}</ScrollView>;
}

