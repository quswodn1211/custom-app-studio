import {fit,WIDTH,HEIGHT} from '../src/model.mjs';

export function placeWidget(screen,item){
  const w=fit(item);
  const others=screen.widgets.filter(other=>other.id!==w.id);
  const gap=6;
  const xs=[w.x,0,...others.flatMap(a=>[a.x,a.x+a.width+gap,a.x-w.width-gap])];
  const ys=[w.y,0,...others.flatMap(a=>[a.y,a.y+a.height+gap,a.y-w.height-gap])];
  let best, distance=Infinity;
  for(const x of new Set(xs))for(const y of new Set(ys)){
    if(x<0||y<0||x+w.width>WIDTH||y+w.height>HEIGHT)continue;
    const d=Math.abs(x-w.x)+Math.abs(y-w.y);
    if(d>=distance)continue;
    if(others.some(a=>x<a.x+a.width+gap&&x+w.width+gap>a.x&&y<a.y+a.height+gap&&y+w.height+gap>a.y))continue;
    best={x,y};distance=d;
  }
  if(best){Object.assign(item,w,best);return;}
  // Reserve a bottom strip, scaling the previous layout together to preserve its ordering.
  const bottom=Math.max(0,...others.map(a=>a.y+a.height));
  const ratio=(HEIGHT-w.height-gap)/bottom;
  if(!(ratio>0&&ratio<1)||others.some(a=>a.height*ratio<24))
    throw Object.assign(new Error('위젯을 배치할 공간이 부족합니다. 새 화면을 추가해주세요.'),{status:422});
  for(const a of others){a.y*=ratio;a.height*=ratio;}
  Object.assign(item,w,{y:HEIGHT-w.height});
}
