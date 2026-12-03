import {crc32,deflateSync} from 'node:zlib';
import {toQR} from './vendor/toqr.mjs';
// Vendored toqr 0.1.1 (MIT). URLs never go to a third-party QR API.
export function qrMatrix(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>512)throw Object.assign(new Error('QR 주소가 너무 깁니다.'),{status:400});
  const flat=toQR(text,1),size=Math.sqrt(flat.length);
  return Array.from({length:size},(_,y)=>Array.from(flat.slice(y*size,(y+1)*size),Boolean));
}
export function qrSvg(text){const m=qrMatrix(text),size=m.length+8;let path='';m.forEach((r,y)=>r.forEach((v,x)=>{if(v)path+=`M${x+4},${y+4}h1v1h-1z`;}));return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="white" d="M0 0h${size}v${size}H0z"/><path fill="black" d="${path}"/></svg>`;}

function chunk(type,data){
  const name=Buffer.from(type);
  const result=Buffer.alloc(data.length+12);
  result.writeUInt32BE(data.length);name.copy(result,4);data.copy(result,8);
  result.writeUInt32BE(crc32(data,crc32(name)),result.length-4);
  return result;
}
export function qrPng(url){
  const matrix=qrMatrix(url),padding=4,scale=10,size=(matrix.length+2*padding)*scale;
  // An indexed PNG uses opaque black for index 1 and transparent index 0.
  const header=Buffer.alloc(13);header.writeUInt32BE(size);header.writeUInt32BE(size,4);
  header[8]=8;header[9]=3;
  const pixels=Buffer.alloc((size+1)*size);
  matrix.forEach((row,y)=>row.forEach((dark,x)=>{
    if(!dark)return;
    for(let dy=0;dy<scale;dy++){
      const offset=((padding+y)*scale+dy)*(size+1)+1+(padding+x)*scale;
      pixels.fill(1,offset,offset+scale);
    }
  }));
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('PLTE',Buffer.from([255,255,255,0,0,0])),chunk('tRNS',Buffer.from([0,255])),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
