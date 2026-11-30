/* Manasenger — «Игры с друзьями» in 3D (three.js).
   A card table for Уно and Дурак (cards fly from the deck to the hands, a fan in your hand you tap to play)
   and an underground bunker room for «Бункер». All drawn in code: no image or model files to download.
   Build: npm run build:games  →  public/games3d.js (loaded only when a game is opened). */
import * as T from 'three';

const C=c=>new T.Color(c);
const CARD_W=1,CARD_H=1.45;
const UNO_COL={r:'#e8383d',y:'#f5c518',g:'#22b06a',b:'#1f7ae0',w:'#1b1e2b'};

/* ---------- card pictures (canvas) ---------- */
const TEX=new Map();let ANISO=4;
function rr(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function canvas(){const cv=document.createElement('canvas');cv.width=256;cv.height=372;return cv}
function texOf(key,draw){let t=TEX.get(key);if(t)return t;const cv=canvas(),g=cv.getContext('2d');draw(g,256,372);
  t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.anisotropy=ANISO;t.generateMipmaps=true;TEX.set(key,t);return t}
function outlined(g,txt,x,y,size,fill,stroke){g.font=`900 ${size}px "Segoe UI",system-ui,sans-serif`;g.textAlign='center';g.textBaseline='middle';
  if(stroke){g.lineJoin='round';g.lineWidth=size*.12;g.strokeStyle=stroke;g.strokeText(txt,x,y)}g.fillStyle=fill;g.fillText(txt,x,y)}
function quads(g,x,y,r){const cs=[UNO_COL.r,UNO_COL.b,UNO_COL.y,UNO_COL.g];for(let i=0;i<4;i++){g.beginPath();g.moveTo(x,y);g.arc(x,y,r,i*Math.PI/2-Math.PI/2,(i+1)*Math.PI/2-Math.PI/2);g.closePath();g.fillStyle=cs[i];g.fill()}
  g.lineWidth=r*.08;g.strokeStyle='#fff';g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.stroke()}
function skipSign(g,x,y,r,col){g.lineWidth=r*.28;g.strokeStyle=col;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.stroke();g.beginPath();g.moveTo(x-r*.7,y+r*.7);g.lineTo(x+r*.7,y-r*.7);g.stroke()}
function revSign(g,x,y,r,col){g.save();g.translate(x,y);g.rotate(-Math.PI/4);g.fillStyle=col;
  for(const s of [-1,1]){g.save();g.scale(s,s);g.beginPath();g.moveTo(-r*.25,r*.95);g.lineTo(-r*.25,-r*.15);g.lineTo(-r*.6,-r*.15);g.lineTo(0,-r*.95);g.lineTo(r*.6,-r*.15);g.lineTo(r*.25,-r*.15);g.lineTo(r*.25,r*.95);g.closePath();g.translate(r*.42,0);g.fill();g.restore()}
  g.restore()}
function unoSym(g,v,x,y,s,col,stroke){
  if(v==='s')return skipSign(g,x,y,s*.36,col);
  if(v==='r')return revSign(g,x,y,s*.5,col);
  if(v==='d2')return outlined(g,'+2',x,y,s*.78,col,stroke);
  if(v==='w4')return outlined(g,'+4',x,y,s*.78,col,stroke);
  if(v==='w')return quads(g,x,y,s*.3);
  outlined(g,v,x,y,s,col,stroke);if(v==='6'||v==='9'){g.fillStyle=col;g.fillRect(x-s*.22,y+s*.4,s*.44,s*.06)}}
function unoFace(c){const pick=c.pick||'';return texOf('uno:'+c.c+c.v+pick,(g,W,H)=>{
  rr(g,2,2,W-4,H-4,26);g.fillStyle='#fbfbfd';g.fill();
  const col=UNO_COL[c.c],gr=g.createLinearGradient(0,0,W,H);gr.addColorStop(0,C(col).offsetHSL(0,0,.06).getStyle());gr.addColorStop(1,C(col).offsetHSL(0,0,-.08).getStyle());
  rr(g,14,14,W-28,H-28,18);g.fillStyle=gr;g.fill();
  /* a soft diagonal shine — our own design, not the classic oval */
  g.save();rr(g,14,14,W-28,H-28,18);g.clip();g.globalAlpha=.16;g.fillStyle='#fff';g.beginPath();g.moveTo(14,H*.42);g.lineTo(W-14,H*.12);g.lineTo(W-14,H*.3);g.lineTo(14,H*.6);g.fill();g.restore();
  if(pick){g.lineWidth=10;g.strokeStyle=UNO_COL[pick];rr(g,19,19,W-38,H-38,15);g.stroke()}
  const big=c.v==='w'||c.v==='w4';
  if(big){quads(g,W/2,H/2,74);if(c.v==='w4')outlined(g,'+4',W/2,H/2,82,'#fff','#1b1e2b')}
  else{g.beginPath();g.arc(W/2,H/2,78,0,Math.PI*2);g.fillStyle='#fff';g.fill();unoSym(g,c.v,W/2,H/2+4,c.v.length>1?118:132,col,null)}
  const cs=c.c==='w'?'#fff':'#fff';unoSym(g,c.v,46,52,46,cs,'rgba(0,0,0,.35)');
  g.save();g.translate(W-46,H-52);g.rotate(Math.PI);unoSym(g,c.v,0,0,46,cs,'rgba(0,0,0,.35)');g.restore();
})}
const unoBack=()=>texOf('uno:back',(g,W,H)=>{rr(g,2,2,W-4,H-4,26);g.fillStyle='#fbfbfd';g.fill();
  const gr=g.createLinearGradient(0,0,W,H);gr.addColorStop(0,'#263a6b');gr.addColorStop(1,'#0e1630');rr(g,14,14,W-28,H-28,18);g.fillStyle=gr;g.fill();
  g.save();rr(g,14,14,W-28,H-28,18);g.clip();g.globalAlpha=.1;g.strokeStyle='#fff';g.lineWidth=2;for(let i=-H;i<W+H;i+=18){g.beginPath();g.moveTo(i,0);g.lineTo(i-H,H);g.stroke()}g.restore();
  quads(g,W/2,H/2-26,58);outlined(g,'✦',W/2,H/2-26,62,'#fff',null);outlined(g,'УНО',W/2,H/2+70,46,'#fff','rgba(0,0,0,.4)');});

const SUIT={s:'♠',c:'♣',d:'♦',h:'♥'},RED={d:1,h:1},RK={11:'В',12:'Д',13:'К',14:'Т'};
const PIPS={6:[[0,.18],[0,.5],[0,.82],[2,.18],[2,.5],[2,.82]],7:[[0,.18],[0,.5],[0,.82],[2,.18],[2,.5],[2,.82],[1,.34]],8:[[0,.18],[0,.5],[0,.82],[2,.18],[2,.5],[2,.82],[1,.34],[1,.66]],
  9:[[0,.16],[0,.39],[0,.61],[0,.84],[2,.16],[2,.39],[2,.61],[2,.84],[1,.5]],10:[[0,.16],[0,.39],[0,.61],[0,.84],[2,.16],[2,.39],[2,.61],[2,.84],[1,.28],[1,.72]]};
function durFace(c){return texOf('dur:'+c.s+c.r,(g,W,H)=>{
  rr(g,2,2,W-4,H-4,22);g.fillStyle='#fffdf6';g.fill();g.lineWidth=2;g.strokeStyle='#d9d2c0';g.stroke();
  const col=RED[c.s]?'#d42a3a':'#1c1f2a',rank=RK[c.r]||String(c.r),sy=SUIT[c.s];
  const corner=()=>{outlined(g,rank,30,36,rank.length>1?36:42,col);outlined(g,sy,30,76,36,col)};
  corner();g.save();g.translate(W,H);g.rotate(Math.PI);corner();g.restore();
  if(c.r<=10){const xs=[78,W/2,W-78],top=62,h=H-124;for(const [cx,fy] of PIPS[c.r]){g.save();g.translate(xs[cx],top+fy*h);if(fy>.55)g.rotate(Math.PI);outlined(g,sy,0,0,54,col);g.restore()}}
  else if(c.r===14){outlined(g,sy,W/2,H/2,170,col)}
  else{rr(g,52,58,W-104,H-116,12);const gr=g.createLinearGradient(0,58,0,H-58);gr.addColorStop(0,RED[c.s]?'#ffe3e3':'#e4e9ff');gr.addColorStop(1,'#fff6dc');g.fillStyle=gr;g.fill();
    g.lineWidth=3;g.strokeStyle=col;g.stroke();g.lineWidth=1.5;g.strokeStyle='#c9a227';rr(g,60,66,W-120,H-132,8);g.stroke();
    outlined(g,{11:'♞',12:'♛',13:'♚'}[c.r],W/2,H/2-38,92,col);outlined(g,rank,W/2,H/2+52,64,col);outlined(g,sy,W/2,H/2+108,40,col)}
})}
const durBack=()=>texOf('dur:back',(g,W,H)=>{rr(g,2,2,W-4,H-4,22);g.fillStyle='#fffdf6';g.fill();rr(g,14,14,W-28,H-28,14);g.fillStyle='#2a4f9e';g.fill();
  g.save();rr(g,14,14,W-28,H-28,14);g.clip();g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=2;
  for(let i=-H;i<W+H;i+=22){g.beginPath();g.moveTo(i,0);g.lineTo(i+H,H);g.stroke();g.beginPath();g.moveTo(i,0);g.lineTo(i-H,H);g.stroke()}g.restore();
  g.lineWidth=3;g.strokeStyle='#fff';rr(g,24,24,W-48,H-48,10);g.stroke();outlined(g,'✦',W/2,H/2,70,'#fff','rgba(0,0,0,.3)')});

/* ---------- a card: front + back + thin edge ---------- */
let CARD_GEO=null;
function cardGeo(){if(CARD_GEO)return CARD_GEO;const s=new T.Shape(),w=CARD_W/2,h=CARD_H/2,r=.08;
  s.moveTo(-w+r,-h);s.lineTo(w-r,-h);s.quadraticCurveTo(w,-h,w,-h+r);s.lineTo(w,h-r);s.quadraticCurveTo(w,h,w-r,h);s.lineTo(-w+r,h);s.quadraticCurveTo(-w,h,-w,h-r);s.lineTo(-w,-h+r);s.quadraticCurveTo(-w,-h,-w+r,-h);
  const face=new T.ShapeGeometry(s,6),uv=face.attributes.uv,p=face.attributes.position;for(let i=0;i<uv.count;i++)uv.setXY(i,(p.getX(i)+w)/CARD_W,(p.getY(i)+h)/CARD_H);
  const front=face.clone().rotateX(-Math.PI/2).translate(0,.0085,0);
  const back=face.clone();const bu=back.attributes.uv;for(let i=0;i<bu.count;i++)bu.setX(i,1-bu.getX(i));back.rotateX(Math.PI/2).translate(0,-.0085,0);
  const edge=new T.ExtrudeGeometry(s,{depth:.016,bevelEnabled:false,curveSegments:6}).rotateX(-Math.PI/2).translate(0,-.008,0);
  return CARD_GEO={front,back,edge};
}
const EDGE=new T.MeshStandardMaterial({color:'#f2f0ea',roughness:.6});
function makeCard(){const G=cardGeo(),g=new T.Group();
  const fm=new T.MeshStandardMaterial({roughness:.42,metalness:0,transparent:false}),bm=new T.MeshStandardMaterial({roughness:.5});
  const f=new T.Mesh(G.front,fm),b=new T.Mesh(G.back,bm),e=new T.Mesh(G.edge,EDGE);
  for(const m of [f,b,e]){m.castShadow=true;m.receiveShadow=false;m.userData.card=g}g.add(e,f,b);g.userData.fm=fm;g.userData.bm=bm;return g}

/* ---------- felt, wood ---------- */
function feltTex(){const cv=document.createElement('canvas');cv.width=cv.height=512;const g=cv.getContext('2d'),r=g.createRadialGradient(256,256,30,256,256,256);
  r.addColorStop(0,'#2b7a73');r.addColorStop(.7,'#1a5652');r.addColorStop(1,'#0f3433');g.fillStyle=r;g.fillRect(0,0,512,512);
  const d=g.getImageData(0,0,512,512);for(let i=0;i<d.data.length;i+=4){const n=(Math.random()-.5)*14;d.data[i]+=n;d.data[i+1]+=n;d.data[i+2]+=n}g.putImageData(d,0,0);
  g.globalAlpha=.18;g.strokeStyle='#bfe9e0';g.lineWidth=3;g.beginPath();g.arc(256,256,150,0,Math.PI*2);g.stroke();g.font='bold 30px system-ui';g.fillStyle='#bfe9e0';g.textAlign='center';g.fillText('MANASENGER',256,452);
  const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;return t}
function noiseTex(base,amt,size=256,rep=1){const cv=document.createElement('canvas');cv.width=cv.height=size;const g=cv.getContext('2d');g.fillStyle=base;g.fillRect(0,0,size,size);
  const d=g.getImageData(0,0,size,size);for(let i=0;i<d.data.length;i+=4){const n=(Math.random()-.5)*amt;d.data[i]+=n;d.data[i+1]+=n;d.data[i+2]+=n}g.putImageData(d,0,0);
  for(let i=0;i<40;i++){g.globalAlpha=Math.random()*.12;g.fillStyle=Math.random()<.5?'#000':'#fff';g.beginPath();g.arc(Math.random()*size,Math.random()*size,Math.random()*18,0,Math.PI*2);g.fill()}
  const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep,rep);return t}
function glowTex(col){const cv=document.createElement('canvas');cv.width=cv.height=128;const g=cv.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64);
  r.addColorStop(0,col);r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,128,128);const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;return t}

const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0)/4294967295};

/* ---------- the engine ---------- */
export function mount(wrap,opts={}){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;ANISO=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  renderer.domElement.className='g3d-cv';wrap.appendChild(renderer.domElement);
  const labels=document.createElement('div');labels.className='g3d-labels';wrap.appendChild(labels);
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(42,1,.1,100);
  let kind=null,world=null,anim=[];const cards=new Map();let V=null,hover=null,press=null;
  const ray=new T.Raycaster(),ptr=new T.Vector2();

  /* ---- table scene (Уно, Дурак) ---- */
  function tableWorld(){
    const w=new T.Group();scene.background=C('#0b1020');scene.fog=new T.Fog('#0b1020',14,30);
    const table=new T.Mesh(new T.CylinderGeometry(4.6,4.4,.3,96),new T.MeshStandardMaterial({map:feltTex(),roughness:.95}));table.position.y=-.15;table.receiveShadow=true;w.add(table);
    const rim=new T.Mesh(new T.TorusGeometry(4.6,.2,24,128),new T.MeshPhysicalMaterial({color:'#5a3418',roughness:.32,clearcoat:.8,clearcoatRoughness:.2}));rim.rotation.x=Math.PI/2;rim.position.y=.0;rim.castShadow=true;rim.receiveShadow=true;w.add(rim);
    const base=new T.Mesh(new T.CylinderGeometry(4.45,3.6,1.2,64),new T.MeshStandardMaterial({color:'#2a1a10',roughness:.6}));base.position.y=-.9;w.add(base);
    const floor=new T.Mesh(new T.CircleGeometry(30,48),new T.MeshStandardMaterial({color:'#101626',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-1.6;floor.receiveShadow=true;w.add(floor);
    w.add(new T.HemisphereLight('#cfe0ff','#1a1d28',.55));
    const sun=new T.DirectionalLight('#fff1dd',2.1);sun.position.set(2.5,9,4.5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:1,far:20});sun.shadow.bias=-.0004;sun.shadow.radius=4;w.add(sun);
    const lamp=new T.SpotLight('#ffd9a8',30,20,.75,.6,1.4);lamp.position.set(0,7.5,0);lamp.target.position.set(0,0,0);w.add(lamp,lamp.target);
    const glow=new T.Sprite(new T.SpriteMaterial({map:glowTex('rgba(255,210,150,.55)'),transparent:true,depthWrite:false,blending:T.AdditiveBlending}));glow.scale.setScalar(12);glow.position.set(0,-.12,0);glow.material.rotation=0;w.add(glow);
    /* the colour ring of Уно / the trump mark of Дурак */
    const ring=new T.Mesh(new T.TorusGeometry(1.25,.05,12,96),new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.0,toneMapped:false}));ring.rotation.x=Math.PI/2;ring.position.set(0,.01,-.15);w.add(ring);
    const arrows=new T.Group();for(let i=0;i<3;i++){const a=new T.Mesh(new T.ConeGeometry(.1,.26,12),new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.0,toneMapped:false}));a.rotation.z=-Math.PI/2;
      const h=new T.Group();h.rotation.y=i*Math.PI*2/3;a.position.set(0,.02,-1.45);h.add(a);arrows.add(h)}arrows.position.set(0,0,-.15);w.add(arrows);
    w.userData={ring,arrows,lamp};return w;
  }
  /* ---- bunker scene ---- */
  function bunkerWorld(){
    const w=new T.Group();scene.background=C('#07090d');scene.fog=new T.FogExp2('#0a0c10',.06);
    const conc=noiseTex('#5b5e63',38,256,3),floorT=noiseTex('#3b3d40',30,256,4);
    const room=new T.Mesh(new T.BoxGeometry(16,7,18),[0,1,2,3,4,5].map(i=>new T.MeshStandardMaterial({map:i===3?floorT:conc,roughness:.95,side:T.BackSide,color:i===2?'#9a9a9a':'#ffffff'})));room.position.set(0,3.5-0.01,-2);room.receiveShadow=true;w.add(room);
    /* the round hatch with a wheel on the far wall */
    const steel=new T.MeshStandardMaterial({color:'#7d838c',metalness:.85,roughness:.35}),rust=new T.MeshStandardMaterial({color:'#6b4a33',metalness:.5,roughness:.7});
    const hatch=new T.Group();hatch.position.set(0,2.6,-10.9);
    const door=new T.Mesh(new T.CylinderGeometry(1.9,1.9,.35,64),steel);door.rotation.x=Math.PI/2;hatch.add(door);
    const frame=new T.Mesh(new T.TorusGeometry(2.05,.22,16,64),rust);hatch.add(frame);
    const wheel=new T.Group();wheel.position.z=.4;wheel.add(new T.Mesh(new T.TorusGeometry(.75,.07,12,48),steel));
    for(let i=0;i<4;i++){const sp=new T.Mesh(new T.CylinderGeometry(.045,.045,1.5,8),steel);sp.rotation.z=i*Math.PI/4;wheel.add(sp)}
    wheel.add(new T.Mesh(new T.CylinderGeometry(.16,.16,.2,16),steel).rotateX(Math.PI/2));hatch.add(wheel);
    for(let i=0;i<12;i++){const b=new T.Mesh(new T.SphereGeometry(.08,10,8),steel);const a=i/12*Math.PI*2;b.position.set(Math.cos(a)*1.72,Math.sin(a)*1.72,.2);hatch.add(b)}
    w.add(hatch);
    /* pipes, crates, a shelf, a sign */
    for(let i=0;i<3;i++){const p=new T.Mesh(new T.CylinderGeometry(.12+i*.03,.12+i*.03,18,16),i===1?rust:steel);p.rotation.x=Math.PI/2;p.position.set(-6.5+i*.45,6.3-i*.25,-2);p.castShadow=true;w.add(p)}
    const pv=new T.Mesh(new T.CylinderGeometry(.14,.14,7,16),steel);pv.position.set(7.5,3.5,-9);w.add(pv);
    const wood=noiseTex('#7a5634',40,128,1);
    const crate=(x,z,s,ry)=>{const m=new T.Mesh(new T.BoxGeometry(s,s,s),new T.MeshStandardMaterial({map:wood,roughness:.8}));m.position.set(x,s/2,z);m.rotation.y=ry;m.castShadow=true;m.receiveShadow=true;w.add(m)};
    crate(-5.6,-7.5,1.3,.2);crate(-4.4,-8,1,-.3);crate(-5.2,-7.6,.8,.5);crate(5.4,-6,1.1,.1);
    const shelf=new T.Group();for(let i=0;i<4;i++){const b=new T.Mesh(new T.BoxGeometry(2.6,.06,.7),steel);b.position.y=.4+i*.75;shelf.add(b)}
    for(const x of [-1.25,1.25])for(const z of [-.32,.32]){const l=new T.Mesh(new T.BoxGeometry(.05,3,.05),steel);l.position.set(x,1.5,z);shelf.add(l)}
    for(let i=0;i<14;i++){const can=new T.Mesh(new T.CylinderGeometry(.11,.11,.26,14),new T.MeshStandardMaterial({color:['#b33','#3a6','#cc4','#36a'][i%4],metalness:.6,roughness:.4}));can.position.set(-1.1+(i%7)*.36,.56+Math.floor(i/7)*.75*2,0);shelf.add(can)}
    shelf.position.set(6.8,0,-3);shelf.rotation.y=-Math.PI/2;w.add(shelf);
    const sign=document.createElement('canvas');sign.width=512;sign.height=192;const sg=sign.getContext('2d');sg.fillStyle='#d8b21f';sg.fillRect(0,0,512,192);
    for(let i=-192;i<512;i+=48){sg.fillStyle='#111';sg.beginPath();sg.moveTo(i,0);sg.lineTo(i+24,0);sg.lineTo(i+24+192,192);sg.lineTo(i+192,192);sg.fill()}
    sg.fillStyle='#d8b21f';sg.fillRect(20,36,472,120);outlined(sg,'УБЕЖИЩЕ №7',256,98,64,'#111');
    const st=new T.CanvasTexture(sign);st.colorSpace=T.SRGBColorSpace;const sm=new T.Mesh(new T.PlaneGeometry(3.4,1.27),new T.MeshStandardMaterial({map:st,roughness:.7}));sm.position.set(0,5.55,-10.95);w.add(sm);
    /* the lamp: a bare bulb on a wire that flickers */
    const wire=new T.Mesh(new T.CylinderGeometry(.015,.015,1.6,6),new T.MeshBasicMaterial({color:'#111'}));wire.position.set(0,6.2,-3);w.add(wire);
    const bulb=new T.Mesh(new T.SphereGeometry(.16,20,16),new T.MeshBasicMaterial({color:'#ffd9a0',toneMapped:false}));bulb.position.set(0,5.35,-3);w.add(bulb);
    const shade=new T.Mesh(new T.ConeGeometry(.5,.35,32,1,true),new T.MeshStandardMaterial({color:'#2d3a2f',metalness:.6,roughness:.4,side:T.DoubleSide}));shade.position.set(0,5.55,-3);w.add(shade);
    const light=new T.PointLight('#ffc98a',60,22,1.6);light.position.copy(bulb.position);light.castShadow=true;light.shadow.mapSize.set(1024,1024);w.add(light);
    const red=new T.PointLight('#ff2a2a',0,12,2);red.position.set(-6.5,5.6,-9);w.add(red);
    const siren=new T.Mesh(new T.SphereGeometry(.18,16,12,0,Math.PI*2,0,Math.PI/2),new T.MeshBasicMaterial({color:'#ff3030',toneMapped:false}));siren.position.set(-6.5,5.6,-9.4);w.add(siren);
    w.add(new T.HemisphereLight('#8aa0c0','#1a1410',.25));
    const halo=new T.Sprite(new T.SpriteMaterial({map:glowTex('rgba(255,200,130,.7)'),transparent:true,depthWrite:false,blending:T.AdditiveBlending}));halo.scale.setScalar(3.2);halo.position.copy(bulb.position);w.add(halo);
    /* dust in the light */
    const n=400,pos=new Float32Array(n*3);for(let i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*12;pos[i*3+1]=Math.random()*6;pos[i*3+2]=-2+(Math.random()-.5)*12}
    const dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(pos,3));
    const dust=new T.Points(dg,new T.PointsMaterial({size:.035,color:'#ffe9c4',transparent:true,opacity:.6,depthWrite:false,map:glowTex('rgba(255,255,255,1)'),blending:T.AdditiveBlending}));w.add(dust);
    w.userData={light,bulb,halo,red,siren,dust,wheel};return w;
  }

  function setWorld(k){
    const want=k==='bunker'?'bunker':'table';if(world&&world.userData.kind===want)return;
    if(world){scene.remove(world);disposeTree(world)}for(const c of cards.values())scene.remove(c);cards.clear();
    world=want==='bunker'?bunkerWorld():tableWorld();world.userData.kind=want;scene.add(world);size();
  }
  function disposeTree(o){o.traverse(x=>{if(x.geometry&&x.geometry!==CARD_GEO?.front&&x.geometry!==CARD_GEO?.back&&x.geometry!==CARD_GEO?.edge)x.geometry.dispose();
    const m=x.material;if(m)(Array.isArray(m)?m:[m]).forEach(mm=>{if(mm.map&&![...TEX.values()].includes(mm.map))mm.map.dispose();if(mm!==EDGE)mm.dispose()})})}

  /* ---- where every card should be ---- */
  const Q=new T.Quaternion(),E3=new T.Euler();
  function target(id,tex,face,x,y,z,rx,ry,rz,s=1,extra={}){E3.set(rx,ry,rz,'XYZ');return Object.assign({id,tex,face,p:new T.Vector3(x,y,z),q:new T.Quaternion().setFromEuler(E3),s},extra)}
  function seats(v){
    const order=(v.g&&v.g.order)||v.players.map(p=>p.id),me=v.me,i0=Math.max(0,order.indexOf(me)),rot=order.slice(i0).concat(order.slice(0,i0)),others=rot.filter(p=>p!==me),m=others.length,R=3.35,S={};
    others.forEach((p,i)=>{const t=(i+1)/(m+1),a=Math.PI*(1-t);const x=-Math.cos(a)*R*1.05,z=-Math.sin(a)*R*.86-.1;S[p]={x,z,a:-(Math.atan2(z,x)+Math.PI/2)}});
    S[me]={x:0,z:3.6,a:0};return S;
  }
  function layout(v){
    const g=v.g,T0=[];if(!g)return T0;const S=seats(v),isUno=v.kind==='uno';
    const face=isUno?unoFace:durFace,back=isUno?unoBack:durBack;
    /* my hand: a fan facing the camera */
    const hand=g.hand||[],n=hand.length,sp=Math.min(.66,(isUno?6.4:5.6)/Math.max(1,n)),fan=Math.min(.07,.9/Math.max(1,n));
    const play=new Set(opts.playable?opts.playable(v)||[]:[]);
    hand.forEach((c,i)=>{const k=i-(n-1)/2;const lift=(hover===c.id||press===c.id)?.22:0,sel=opts.selected&&opts.selected===c.id?.32:0;
      T0.push(target(c.id,face(c),true,k*sp,1.05+Math.abs(k)*.012+lift*.5+sel*.5,3.55+i*.004-(lift+sel)*.35,.95,-k*fan,0,1,{pick:{kind:'hand',id:c.id},dim:play.size&&!play.has(c.id),glow:play.has(c.id)}))});
    /* the others: small fans of backs in front of them */
    for(const [p,cnt] of Object.entries(g.counts||{})){if(p===v.me)continue;const s=S[p];if(!s)continue;const k2=Math.min(cnt,14);
      for(let i=0;i<k2;i++){const k=i-(k2-1)/2;T0.push(target('o:'+p+':'+i,back(),false,s.x+Math.cos(s.a)*k*.14,.05+i*.006,s.z+Math.sin(s.a)*k*.14*-1,0,s.a,0,.62))}}
    if(isUno){
      const pile=g.pile||[];pile.forEach((c,i)=>{const h=hash(c.id);T0.push(target(c.id,face(c),true,(h-.5)*.25,.01+i*.004,-.15+(hash(c.id+'z')-.5)*.25,0,(h-.5)*1.1,0,1,{from:g.last&&g.last.card===c.id?g.last.by:null}))});
      const d=Math.min(g.deck,28);for(let i=0;i<d;i++)T0.push(target('deck:'+i,back(),false,-2.35,.01+i*.0165,-.25,0,.12,0,1,{pick:{kind:'deck'}}));
      if(g.reveal)for(const [p,cs] of Object.entries(g.reveal)){if(p===v.me)continue;const s=S[p];if(!s)continue;cs.slice(0,12).forEach((c,i)=>{const k=i-(Math.min(12,cs.length)-1)/2;
        T0.push(target('rv:'+c.id,face(c),true,s.x+Math.cos(s.a)*k*.3,.08+i*.004,s.z-Math.sin(s.a)*k*.3,0,s.a,0,.58))})}
    }else{
      const d=g.deck;const top=Math.min(Math.max(0,d-1),24);
      if(g.trumpCard)T0.push(target(g.trumpCard.id,face(g.trumpCard),true,-2.55,.005,-.3,0,Math.PI/2,0,1));
      for(let i=0;i<top;i++)T0.push(target('deck:'+i,back(),false,-2.75,.03+i*.0165,-.3,0,.08,0,1));
      const b=Math.min(g.bito,30);for(let i=0;i<b;i++){const h=hash('b'+i);T0.push(target('bito:'+i,back(),false,2.85+(h-.5)*.3,.01+i*.012,-.6+(hash('c'+i)-.5)*.3,0,(h-.5)*1.4,0,1))}
      const tb=g.table||[],cols=Math.min(3,Math.max(1,tb.length));
      tb.forEach((x,i)=>{const cx=((i%3)-(Math.min(3,tb.length)-1)/2)*1.4,cz=-.95+Math.floor(i/3)*1.7;
        T0.push(target(x.a.id,face(x.a),true,cx,.012,cz,0,(hash(x.a.id)-.5)*.15,0,1,{pick:{kind:'slot',i},from:x.by}));
        if(x.d)T0.push(target(x.d.id,face(x.d),true,cx+.24,.032,cz+.3,0,-.28,0,1,{from:g.def}))});
      void cols;
      if(g.reveal)for(const [p,cs] of Object.entries(g.reveal)){if(p===v.me)continue;const s=S[p];if(!s)continue;cs.forEach((c,i)=>{const k=i-(cs.length-1)/2;
        T0.push(target('rv:'+c.id,face(c),true,s.x+Math.cos(s.a)*k*.3,.08+i*.004,s.z-Math.sin(s.a)*k*.3,0,s.a,0,.58))})}
    }
    return T0;
  }
  function sync(){
    if(!V||!world||world.userData.kind!=='table')return;const L=layout(V),S=seats(V),seen=new Set();
    const deckPos=new T.Vector3(V.kind==='uno'?-2.35:-2.75,.4,-.25);
    for(const t of L){seen.add(t.id);let c=cards.get(t.id);
      if(!c){c=makeCard();cards.set(t.id,c);scene.add(c);
        const from=t.from&&S[t.from]?new T.Vector3(S[t.from].x,.6,S[t.from].z):t.id.startsWith('deck:')||t.id.startsWith('bito:')?t.p.clone().add(new T.Vector3(0,.5,0)):deckPos;
        c.position.copy(from);c.quaternion.copy(t.q);if(!t.face)c.quaternion.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI));}
      c.userData.t=t;c.userData.pick=t.pick||null;
      const fm=c.userData.fm,bm=c.userData.bm;
      if(t.face){if(fm.map!==t.tex){fm.map=t.tex;fm.needsUpdate=true}if(bm.map!==(V.kind==='uno'?unoBack():durBack())){bm.map=V.kind==='uno'?unoBack():durBack();bm.needsUpdate=true}}
      else{if(bm.map!==t.tex){bm.map=t.tex;bm.needsUpdate=true}if(fm.map!==t.tex){fm.map=t.tex;fm.needsUpdate=true}}
      fm.color.setScalar(t.dim?.55:1);fm.emissive.set(t.glow?'#3a3320':'#000000');
    }
    for(const [id,c] of cards)if(!seen.has(id)){scene.remove(c);c.traverse(x=>{if(x.material&&x.material!==EDGE)x.material.dispose()});cards.delete(id)}
    /* labels */
    labels.innerHTML='';LAB.length=0;
    for(const p of V.players){if(p.id===V.me)continue;const s=S[p.id];if(!s)continue;const el=document.createElement('div');el.className='g3d-seat';el.dataset.id=p.id;
      const g=V.g||{},cnt=g.counts?g.counts[p.id]:null;
      const tag=opts.seatTag?opts.seatTag(V,p.id):'';
      el.innerHTML=`<span class="ava s" style="--c:${p.color}">${p.avatar?`<img src="${p.avatar}" alt="">`:esc1(p.name).slice(0,1).toUpperCase()}</span><b>${esc1(p.name)}</b>${cnt!=null?`<i>${cnt}</i>`:''}${tag}`;
      if(opts.seatActive&&opts.seatActive(V,p.id))el.classList.add('on');labels.appendChild(el);LAB.push({el,p:new T.Vector3(s.x*1.13,.4,s.z*1.13-.15)})}
    /* the colour ring and the direction of play */
    const W=world.userData;if(V.kind==='uno'&&V.g){const col=V.g.color?UNO_COL[V.g.color]:'#ffffff';W.ring.material.color.set(col);W.ring.material.opacity=.85;W.arrows.children.forEach(h=>{h.children[0].material.color.set(col);h.children[0].material.opacity=.8});W.dir=V.g.dir}
    else if(V.g){const tr={s:'#9fb3ff',c:'#9fb3ff',d:'#ff7b86',h:'#ff7b86'}[V.g.trump]||'#fff';W.ring.material.color.set(tr);W.ring.material.opacity=0;W.arrows.children.forEach(h=>h.children[0].material.opacity=0)}
    else{W.ring.material.opacity=0;W.arrows.children.forEach(h=>h.children[0].material.opacity=0)}
  }
  const LAB=[];
  const esc1=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

  /* ---- pointer ---- */
  function pickAt(e){const r=renderer.domElement.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ptr,cam);
    const objs=[];for(const c of cards.values())if(c.userData.pick)c.children.forEach(m=>objs.push(m));const h=ray.intersectObjects(objs,false)[0];return h?h.object.userData.card:null}
  const onMove=e=>{if(e.pointerType==='touch')return;const c=pickAt(e);const id=c&&c.userData.pick&&c.userData.pick.kind==='hand'?c.userData.pick.id:null;if(id!==hover){hover=id;sync()}renderer.domElement.style.cursor=c?'pointer':''};
  const onDown=e=>{const c=pickAt(e);press=c&&c.userData.pick&&c.userData.pick.kind==='hand'?c.userData.pick.id:null;if(press)sync();onDown.c=c;onDown.t=performance.now()};
  const onUp=e=>{const c=pickAt(e);const was=press;press=null;if(c&&c===onDown.c&&c.userData.pick&&opts.onPick)opts.onPick(c.userData.pick);if(was)sync()};
  renderer.domElement.addEventListener('pointermove',onMove);renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('pointerup',onUp);
  renderer.domElement.addEventListener('pointerleave',()=>{if(hover){hover=null;sync()}});

  /* ---- size and camera ---- */
  let camBase={p:new T.Vector3(0,8.4,7.6),l:new T.Vector3(0,0,.55)};
  function size(){const w=wrap.clientWidth||300,h=wrap.clientHeight||300;renderer.setSize(w,h,false);cam.aspect=w/h;
    if(world&&world.userData.kind==='bunker'){cam.fov=55;camBase={p:new T.Vector3(0,2.6,5.4),l:new T.Vector3(0,2.4,-8)}}
    else{const a=cam.aspect,k=a<1?Math.min(1.9,1.06/Math.pow(a,.8)):1;cam.fov=a<1?50:42;camBase={p:new T.Vector3(0,8.2*k,6.9*k+.4),l:new T.Vector3(0,0,a<1?.35:.55)}}
    cam.updateProjectionMatrix()}
  const ro=window.ResizeObserver?new ResizeObserver(size):null;if(ro)ro.observe(wrap);else window.addEventListener('resize',size);

  /* ---- animation ---- */
  let raf=0,last=performance.now(),alive=true,t=0;const tmpP=new T.Vector3(),tmpQ=new T.Quaternion(),FLIP=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI);
  function frame(now){if(!alive)return;raf=requestAnimationFrame(frame);if(document.hidden||!wrap.offsetWidth){last=now;return}const dt=Math.min(.05,(now-last)/1000);last=now;t+=dt;
    const W=world&&world.userData;
    if(W&&world.userData.kind==='table'){
      for(const c of cards.values()){const tg=c.userData.t;if(!tg)continue;tmpQ.copy(tg.q);if(!tg.face)tmpQ.multiply(FLIP);
        const d=c.position.distanceTo(tg.p),k=Math.min(1,dt*(d>2?7:10));c.position.lerp(tg.p,k);
        if(d>.25)c.position.y+=Math.sin(Math.min(1,d/4)*Math.PI)*dt*3; /* an arc through the air */
        c.quaternion.slerp(tmpQ,Math.min(1,dt*9));const s=c.scale.x+(tg.s-c.scale.x)*Math.min(1,dt*8);c.scale.setScalar(s)}
      W.arrows.rotation.y-=dt*.7*(W.dir||1);W.ring.material.opacity=W.ring.material.opacity&&.65+Math.sin(t*3)*.2;
      cam.position.lerp(camBase.p,Math.min(1,dt*4));cam.lookAt(camBase.l);
      for(const L of LAB){tmpP.copy(L.p).project(cam);const x=(tmpP.x+1)/2*100,y=(1-tmpP.y)/2*100;L.el.style.transform=`translate(-50%,-50%)`;L.el.style.left=x+'%';L.el.style.top=y+'%'}
    }else if(W){
      const f=.82+Math.sin(t*13)*.03+(Math.random()<.015?-.45:0);W.light.intensity=60*f;W.halo.material.opacity=.75*f;
      const sOn=opts.alarm&&opts.alarm();W.red.intensity=sOn?(Math.sin(t*6)>0?18:0):0;W.siren.material.color.set(sOn&&Math.sin(t*6)>0?'#ff3030':'#5a1010');
      const p=W.dust.geometry.attributes.position;for(let i=0;i<p.count;i++){let y=p.getY(i)+dt*.05;if(y>6)y=0;p.setY(i,y);p.setX(i,p.getX(i)+Math.sin(t+i)*dt*.02)}p.needsUpdate=true;
      W.wheel.rotation.z=Math.sin(t*.3)*.05;
      cam.position.set(camBase.p.x+Math.sin(t*.12)*.6,camBase.p.y+Math.sin(t*.2)*.08,camBase.p.z);cam.lookAt(camBase.l);
    }
    renderer.render(scene,cam);
  }
  raf=requestAnimationFrame(frame);

  return {
    set(v){V=v;setWorld(v.kind);if(world.userData.kind==='table')sync();else{labels.innerHTML='';LAB.length=0}},
    refresh(){sync()},
    destroy(){alive=false;cancelAnimationFrame(raf);if(ro)ro.disconnect();if(world)disposeTree(world);for(const c of cards.values())c.traverse(x=>{if(x.material&&x.material!==EDGE)x.material.dispose()});cards.clear();
      renderer.dispose();renderer.domElement.remove();labels.remove()},
  };
}
window.GAMES3D={mount};
