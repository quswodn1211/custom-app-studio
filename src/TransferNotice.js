import React,{useEffect,useState} from 'react';
import {View,Text,Switch,Pressable,StyleSheet} from 'react-native';

export default function TransferNotice({client}){
  const [notice,setNotice]=useState(null),[accepted,setAccepted]=useState(false);
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{
    let live=true;
    setExpanded(false);setAccepted(false);setNotice(null);
    client?.acceptAI('');
    client?.aiNotice().then(n=>{if(live)setNotice(n);}).catch(()=>{if(live)setNotice({ready:false});});
    return ()=>{live=false;client?.acceptAI('');};
  },[client]);

  return <View>
    <View style={styles.row}>
      <Text style={styles.title}>AI 기능 및 개인정보 국외 이전 (선택)</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={expanded?'AI 국외 이전 안내 접기':'AI 국외 이전 안내 펼치기'}
        accessibilityState={{expanded}} onPress={()=>setExpanded(open=>!open)} style={styles.toggle}>
        <Text style={styles.action}>{expanded?'접기':'펼치기'}</Text>
      </Pressable>
    </View>
    {expanded&&<View style={styles.box}><Text style={styles.body}>{notice?.ai || (notice||!client?'안내문을 불러올 수 없습니다.':'안내문을 불러오는 중입니다.')}</Text></View>}
    <View style={styles.row}>
      <Text style={styles.label}>{notice?.ready?'AI 국외 이전에 동의합니다.':notice||!client?'전송 조건 확인 후 AI를 사용할 수 있습니다.':'전송 조건을 확인하고 있습니다.'}</Text>
      <Switch accessibilityLabel="AI 국외 이전 동의" disabled={!notice?.ready} value={accepted} onValueChange={v=>{client.acceptAI(v?notice.version:'');setAccepted(v);}}/>
    </View>
  </View>;
}

const styles=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10},
  title:{flex:1,fontWeight:'600'},label:{flex:1},
  toggle:{minHeight:44,minWidth:52,justifyContent:'center',alignItems:'center'},
  action:{color:'#5143bd',fontWeight:'600'},
  box:{borderWidth:1,borderColor:'#d6d5e1',backgroundColor:'#fff',borderRadius:8,padding:12,marginBottom:8},
  body:{lineHeight:21,color:'#343341'}
});
