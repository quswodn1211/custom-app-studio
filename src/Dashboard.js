import React from 'react';
import {View,Text,Pressable,StyleSheet} from 'react-native';
const formatBytes=value=>value>=1024**3?(value/1024**3).toFixed(2)+' GB':value>=1024**2?(value/1024**2).toFixed(1)+' MB':value>=1024?(value/1024).toFixed(1)+' KB':value+' B';
const Button=({children,onPress,disabled})=><Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button,disabled&&{opacity:.4}]}><Text style={styles.buttonText}>{children}</Text></Pressable>;
const Metric=({label,value})=><View style={styles.metric}><Text style={styles.value}>{value}</Text><Text style={styles.label}>{label}</Text></View>;
export default function Dashboard({apps,connected,busy,error,updatedAt,onRefresh,onConnect,onToggle,onQr,onOpen,onEvents,onDelete}){
  const views=apps.reduce((n,a)=>n+(a.stats.views||0),0),bytes=apps.reduce((n,a)=>n+(a.stats.bytes||0),0);
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const days=Array.from({length:7},(_,i)=>new Date(Date.parse(today+'T00:00:00Z')-(6-i)*86400000).toISOString().slice(0,10));
  return <View style={{gap:20}}>
    <View style={styles.row}><Text style={styles.heading}>대시보드</Text><Button disabled={busy} onPress={connected?onRefresh:onConnect}>{connected?'새로고침':'연결'}</Button></View>
    <Text style={styles.label}>{busy?'불러오는 중…':error?'갱신 실패 · 마지막 확인 값':updatedAt?'업데이트 '+new Date(updatedAt).toLocaleTimeString():'미연결'}</Text>
    <View style={styles.row}>
      <Metric label="구동 중" value={connected?apps.filter(a=>a.status==='running').length:'—'} />
      <Metric label="누적 접속" value={connected?views.toLocaleString():'—'} />
      <Metric label="앱 전송량" value={connected?formatBytes(bytes):'—'} />
    </View>
    {!apps.length&&<Text style={styles.empty}>{connected?'게시한 앱 없음':'서버 연결 필요'}</Text>}
    {apps.map(app=>{
      const start=app.stats.startedAt?new Date(Date.parse(app.stats.startedAt)+9*3600000).toISOString().slice(0,10):null;
      const series=days.map(date=>({date,known:!!start&&date>=start,...app.stats.days?.find(d=>d.date===date)}));
      const max=Math.max(1,...series.map(d=>d.views||0));
      return <View key={app.id} style={styles.card}>
        <View style={styles.row}><Text style={styles.heading}>{app.name}</Text><Text style={[styles.badge,{color:app.status==='running'?'#15803d':'#697386'}]}>{app.status==='running'?'구동 중':'중지됨'}</Text></View>
        <Text selectable numberOfLines={2} style={styles.url}>{app.url}</Text>
        <View style={styles.row}>
          <Metric label="오늘 방문자" value={app.stats.startedAt?(app.stats.visitorsToday||0).toLocaleString():'—'} />
          <Metric label="30일 방문자" value={app.stats.startedAt?(app.stats.visitors30d||0).toLocaleString():'—'} />
        </View>
        <View style={styles.row}><Metric label="누적 접속" value={(app.stats.views||0).toLocaleString()} /><Metric label="앱 전송량" value={formatBytes(app.stats.bytes||0)} /></View>
        <Text style={styles.label}>최근 7일 접속</Text>
        <View style={styles.chart}>{series.map(d=><View key={d.date} accessibilityLabel={d.date+(d.known?' 접속 '+(d.views||0)+'회':' 집계 전')} style={styles.column}>
          <Text style={styles.label}>{d.known?(d.views||0):'—'}</Text><View style={styles.barTrack}><View style={[styles.bar,{height:(d.views||0)/max*64}]} /></View><Text style={styles.label}>{d.date.slice(5)}</Text>
        </View>)}</View>
        <View style={styles.row}><Button disabled={busy||!connected} onPress={()=>onToggle(app)}>{app.status==='running'?'중지':'구동'}</Button>{app.hasEvents&&<Button onPress={()=>onEvents(app)}>접수 내역</Button>}<Button onPress={()=>onQr(app)}>QR</Button><Button disabled={app.status!=='running'} onPress={()=>onOpen(app)}>웹 열기</Button><Button disabled={busy} onPress={()=>onDelete(app)}>삭제</Button></View>
      </View>;
    })}
    {!!apps.length&&<Text style={styles.footnote}>방문자는 브라우저 기준 · 전송량은 앱 데이터 응답 기준 · 일별 집계는 한국 시간</Text>}
  </View>;
}
const styles=StyleSheet.create({row:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:12},heading:{fontSize:20,fontWeight:'700',color:'#17243b',flex:1},label:{fontSize:11,color:'#788095'},value:{fontSize:22,fontWeight:'700',color:'#17243b'},metric:{flex:1,minWidth:75,gap:6},button:{borderRadius:12,padding:12,backgroundColor:'#ece9ff'},buttonText:{color:'#6554e8',fontWeight:'600'},card:{backgroundColor:'#fff',borderRadius:20,padding:20,gap:18},badge:{fontSize:12},url:{fontSize:11,color:'#788095'},empty:{paddingVertical:48,textAlign:'center',color:'#788095'},chart:{flexDirection:'row',gap:8},column:{flex:1,alignItems:'center',gap:6},barTrack:{height:64,justifyContent:'flex-end',width:'100%'},bar:{backgroundColor:'#8a7bee',borderRadius:4,width:'100%'},footnote:{fontSize:10,color:'#788095',textAlign:'center'}});
