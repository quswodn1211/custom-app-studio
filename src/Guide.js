import React, {useRef,useState} from 'react';
import {View,Text,Image,Pressable,ScrollView,useWindowDimensions,StyleSheet} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

// Fill image with a require(...) or {uri: ...} source and text with the caption.
export const slides = [
  {image:null,text:''},
  {image:null,text:''},
  {image:null,text:''},
  {image:null,text:''},
];

export default function Guide({onClose,busy,error}) {
  const {width}=useWindowDimensions();
  const pager=useRef(null);
  const [page,setPage]=useState(0);
  function move(index) {
    setPage(index);
    pager.current?.scrollTo({x:index*width,animated:true});
  }
  const control=(label,action,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={s.control}><Text style={{color:disabled?'#aaa':'#5142bf'}}>{label}</Text></Pressable>;
  return <SafeAreaView style={s.root}>
    <View style={s.top}>{control('건너뛰기',onClose,busy)}</View>
    <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
      onContentSizeChange={()=>pager.current?.scrollTo({x:page*width,animated:false})}
      onMomentumScrollEnd={e=>setPage(Math.min(slides.length-1,Math.max(0,Math.round(e.nativeEvent.contentOffset.x/width))))}>
      {slides.map((slide,i)=><View key={i} style={[s.slide,{width}]}>
        <View style={s.image}>{slide.image&&<Image source={slide.image} resizeMode="contain" style={StyleSheet.absoluteFillObject}/>}</View>
        <Text style={s.caption}>{slide.text}</Text>
      </View>)}
    </ScrollView>
    {!!error&&<Text accessibilityRole="alert">{error}</Text>}
    <View style={s.nav}>{control('이전',()=>move(page-1),page===0)}
      <Text>{page+1} / {slides.length}</Text>
      {page===slides.length-1?control('완료',onClose,busy):control('다음',()=>move(page+1))}</View>
  </SafeAreaView>;
}
const s=StyleSheet.create({
  root:{flex:1,backgroundColor:'#fff'},top:{alignItems:'flex-end',paddingHorizontal:16},
  slide:{padding:24},image:{flex:3,backgroundColor:'#f4f5f9',borderRadius:20},
  caption:{flex:1,textAlign:'center',paddingTop:24,fontSize:18},control:{padding:16},
  nav:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:16}
});
