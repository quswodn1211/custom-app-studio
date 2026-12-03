import React, {useRef,useState} from 'react';
import {View,Text,Image,Pressable,ScrollView,StyleSheet} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

export const slides = [
  {title:'생성',image:require('../assets/guide/create.png'),text:'기본 템플릿을 사용하거나 AI를 통해 앱을 생성할 수 있어요'},
  {title:'캔버스',image:require('../assets/guide/canvas.png'),text:'앱에서 보여질 화면을 구성할 수 있어요'},
  {title:'위젯 화면',image:require('../assets/guide/widgets.png'),text:'화면에 추가하고 싶은 위젯을 선택하거나 추가 페이지를 늘릴 수 있어요'},
  {title:'위젯 속성',image:require('../assets/guide/inspector.png'),text:'화면의 위젯을 꾹 누르면 위젯의 크기, 색상, 기능, 이미지 등을 변경할 수 있어요'},
  {title:'저장 미리보기',image:require('../assets/guide/menu.png'),text:'상단의 원형 버튼을 클릭하면 저장, 미리보기, AI, 홈 버튼을 이용할 수 있어요'},
  {title:'대시보드',image:require('../assets/guide/dashboard.png'),text:'앱을 구동하거나 종료, 사용 현황을 확인할 수 있어요'},
  {title:'QR',image:require('../assets/guide/qr.png'),text:'QR 코드를 통해 앱을 배포할 수 있어요'},
];

export default function Guide({onClose,busy,error}) {
  const [{width,height},setViewport]=useState({width:0,height:0});
  const pager=useRef(null);
  const [page,setPage]=useState(0);
  function move(index) {
    setPage(index);
    pager.current?.scrollTo({x:index*width,animated:true});
  }
  const control=(label,action,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={s.control}><Text style={{color:disabled?'#aaa':'#5142bf'}}>{label}</Text></Pressable>;
  return <SafeAreaView style={s.root}>
    <View style={s.top}>{control('건너뛰기',onClose,busy)}</View>
    <View style={s.viewport} onLayout={({nativeEvent:{layout}})=>setViewport(prev=>prev.width===layout.width&&prev.height===layout.height?prev:{width:layout.width,height:layout.height})}>
    {width>0&&height>0&&<ScrollView style={StyleSheet.absoluteFill} ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
      onContentSizeChange={()=>pager.current?.scrollTo({x:page*width,animated:false})}
      onMomentumScrollEnd={e=>setPage(Math.min(slides.length-1,Math.max(0,Math.round(e.nativeEvent.contentOffset.x/width))))}>
      {slides.map((slide,i)=><View key={i} style={[s.slide,{width,height}]}>
        <View style={s.image}><Image source={slide.image} accessibilityLabel={slide.title} resizeMode="contain" style={s.screenshot}/></View>
        <Text accessibilityRole="header" style={s.title}>{slide.title}</Text>
        <Text style={s.caption}>{slide.text}</Text>
      </View>)}
    </ScrollView>}
    </View>
    {!!error&&<Text accessibilityRole="alert">{error}</Text>}
    <View style={s.nav}>{control('이전',()=>move(page-1),page===0)}
      <Text>{page+1} / {slides.length}</Text>
      {page===slides.length-1?control('완료',onClose,busy):control('다음',()=>move(page+1))}</View>
  </SafeAreaView>;
}
const s=StyleSheet.create({
  root:{flex:1,backgroundColor:'#fff'},top:{alignItems:'flex-end',paddingHorizontal:16},
  viewport:{flex:1,minHeight:0},
  slide:{flexShrink:0,paddingHorizontal:24,paddingBottom:12},image:{flex:1,minHeight:0},
  screenshot:{width:'100%',height:'100%'},title:{textAlign:'center',marginTop:16,fontSize:22,fontWeight:'700',color:'#17243b'},
  caption:{textAlign:'center',marginTop:8,fontSize:16,lineHeight:23,color:'#384459'},control:{padding:16},
  nav:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:16}
});
