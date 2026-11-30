/* Manasenger Pro — animated stickers and avatars from your own videos and GIFs.
   Everything happens on the phone: frames are taken from the video, cut to a square (or circle) and packed
   into a small looping GIF, which every phone and computer can show. Build: npm run build:gif → public/gifmaker.js */
import {GIFEncoder,quantize,applyPalette} from 'gifenc';

const wait=(el,ev)=>new Promise((ok,no)=>{const f=()=>{el.removeEventListener(ev,f);el.removeEventListener('error',g);ok()},g=()=>{el.removeEventListener(ev,f);no(new Error('Не получилось прочитать видео'))};el.addEventListener(ev,f);el.addEventListener('error',g)});

/* draws one frame into the square: cover-crop with zoom/offset, then the shape mask */
function paint(ctx,src,sw,sh,o){const S=o.size;ctx.clearRect(0,0,S,S);ctx.save();
  if(o.shape==='circle'){ctx.beginPath();ctx.arc(S/2,S/2,S/2,0,Math.PI*2);ctx.clip()}
  else if(o.shape==='round'){ctx.beginPath();ctx.roundRect?ctx.roundRect(0,0,S,S,S*.18):ctx.rect(0,0,S,S);ctx.clip()}
  const k=Math.max(S/sw,S/sh)*(o.zoom||1),w=sw*k,h=sh*k;ctx.drawImage(src,(S-w)/2+(o.dx||0)*S,(S-h)/2+(o.dy||0)*S,w,h);ctx.restore();
  if(o.text){let fs=S*.14;ctx.font=`900 ${fs}px system-ui,sans-serif`;while(ctx.measureText(o.text).width>S*.9&&fs>S*.07){fs-=1;ctx.font=`900 ${fs}px system-ui,sans-serif`}
    ctx.textAlign='center';ctx.textBaseline='bottom';ctx.lineJoin='round';ctx.lineWidth=fs*.22;ctx.strokeStyle='#0a101a';ctx.strokeText(o.text,S/2,S*.95);ctx.fillStyle='#fff';ctx.fillText(o.text,S/2,S*.95)}}

function encode(frames,o){const gif=GIFEncoder();const S=o.size,alpha=o.shape!=='square';
  for(const {data,delay} of frames){
    const pal=quantize(data,o.colors||128,alpha?{format:'rgba4444',oneBitAlpha:true}:{format:'rgb565'});const idx=applyPalette(data,pal,alpha?'rgba4444':'rgb565');
    let ti=alpha?pal.findIndex(p=>p[3]===0):-1;
    gif.writeFrame(idx,S,S,{palette:pal,delay,transparent:ti>=0,transparentIndex:Math.max(0,ti),dispose:alpha?2:-1})}
  gif.finish();return gif.bytes()}
const toData=bytes=>new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result);r.readAsDataURL(new Blob([bytes],{type:'image/gif'}))});

/* frames from a video: seek, draw, repeat */
async function videoFrames(file,o,onP){const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.src=URL.createObjectURL(file);
  try{await wait(v,'loadeddata');const dur=v.duration||0;const start=Math.max(0,Math.min(o.start||0,Math.max(0,dur-.2))),len=Math.min(o.len||2,Math.max(.2,dur-start)),n=Math.max(2,Math.round(len*o.fps));
    const cv=document.createElement('canvas');cv.width=cv.height=o.size;const ctx=cv.getContext('2d',{willReadFrequently:true});const out=[];
    for(let i=0;i<n;i++){v.currentTime=start+i/o.fps;await wait(v,'seeked');paint(ctx,v,v.videoWidth,v.videoHeight,o);out.push({data:ctx.getImageData(0,0,o.size,o.size).data,delay:Math.round(1000/o.fps)});onP&&onP((i+1)/n*.7)}
    return out}finally{URL.revokeObjectURL(v.src)}}
/* frames from a GIF (where the browser can read them) */
async function gifFrames(file,o,onP){if(!window.ImageDecoder)throw new Error('Этот GIF слишком большой. Попробуйте GIF поменьше или видео');
  const dec=new ImageDecoder({data:await file.arrayBuffer(),type:'image/gif'});await dec.tracks.ready;const n=Math.min(dec.tracks.selectedTrack.frameCount,o.fps*(o.len||3));
  const cv=document.createElement('canvas');cv.width=cv.height=o.size;const ctx=cv.getContext('2d',{willReadFrequently:true});const out=[];
  for(let i=0;i<n;i++){const {image}=await dec.decode({frameIndex:i});paint(ctx,image,image.displayWidth,image.displayHeight,o);out.push({data:ctx.getImageData(0,0,o.size,o.size).data,delay:Math.max(40,Math.round((image.duration||100000)/1000))});image.close();onP&&onP((i+1)/n*.7)}
  return out}

/* the main call: a GIF under the limit (smaller and simpler until it fits) */
async function make(file,opts={},onP){const o=Object.assign({size:256,fps:12,len:3,shape:'round',colors:128,limit:1.4e6},opts);
  const isGif=/gif/.test(file.type);
  for(const [size,fps,colors] of [[o.size,o.fps,o.colors],[Math.round(o.size*.8),Math.max(8,o.fps-2),96],[Math.round(o.size*.62),8,64]]){
    const p=Object.assign({},o,{size,fps,colors});const frames=isGif?await gifFrames(file,p,onP):await videoFrames(file,p,onP);
    onP&&onP(.8);await new Promise(r=>setTimeout(r,20));const bytes=encode(frames,p);onP&&onP(1);
    if(bytes.length<=o.limit)return toData(bytes)}
  throw new Error('Получилось слишком большим — выберите кусок короче')}
window.GIFMAKER={make};
