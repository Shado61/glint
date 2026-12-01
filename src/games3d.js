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
/* quality: 0 — weak phones (no shadows, simple light, 30 fps), 1 — normal, 2 — strong computers */
let LOW=false;
function canvas(sq){const cv=document.createElement('canvas'),B=LOW?512:1024;cv.width=sq==='die'?(LOW?64:128):sq?B:256;cv.height=sq==='die'?(LOW?64:128):sq?(sq==='c4'?Math.round(B*.857):B):372;return cv}
function texOf(key,draw,sq){let t=TEX.get(key);if(t)return t;const cv=canvas(sq),g=cv.getContext('2d');draw(g,cv.width,cv.height);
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
const PIPS={2:[[1,.18],[1,.82]],3:[[1,.18],[1,.5],[1,.82]],4:[[0,.18],[0,.82],[2,.18],[2,.82]],5:[[0,.18],[0,.82],[2,.18],[2,.82],[1,.5]],6:[[0,.18],[0,.5],[0,.82],[2,.18],[2,.5],[2,.82]],7:[[0,.18],[0,.5],[0,.82],[2,.18],[2,.5],[2,.82],[1,.34]],8:[[0,.18],[0,.5],[0,.82],[2,.18],[2,.5],[2,.82],[1,.34],[1,.66]],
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


/* ======================= board games, dice, chips: shared pieces ======================= */
const MAT={};
const mat=(k,f)=>MAT[k]||(MAT[k]=f(),MAT[k].userData.shared=true,MAT[k]);
const ivory=()=>mat('ivory',()=>new T.MeshPhysicalMaterial({color:'#f3ead8',roughness:.28,clearcoat:.6,clearcoatRoughness:.2}));
const ebony=()=>mat('ebony',()=>new T.MeshPhysicalMaterial({color:'#24201f',roughness:.25,clearcoat:.8,clearcoatRoughness:.15}));
const goldM=()=>mat('gold',()=>new T.MeshStandardMaterial({color:'#e2b33c',metalness:1,roughness:.25}));
function lathe(pts){return new T.LatheGeometry(pts.map(([r,y])=>new T.Vector2(r,y)),LOW?14:36)}
const BASE=[[0,0],[.34,0],[.35,.04],[.33,.08],[.27,.11]];
let CG=null;
function chessGeo(){if(CG)return CG;CG={
  P:[lathe(BASE.concat([[.17,.2],[.11,.36],[.18,.4],[.11,.45],[0,.46]])),new T.SphereGeometry(.15,24,16).translate(0,.57,0)],
  R:[lathe(BASE.concat([[.21,.2],[.19,.5],[.26,.55],[.26,.74],[.18,.74],[.18,.68],[0,.68]]))].concat([0,1,2,3].map(i=>new T.BoxGeometry(.1,.1,.12).translate(Math.cos(i*Math.PI/2)*.21,.79,Math.sin(i*Math.PI/2)*.21).rotateY(Math.PI/4))),
  B:[lathe(BASE.concat([[.14,.24],[.1,.5],[.19,.54],[.1,.58],[0,.58]])),new T.SphereGeometry(.15,24,16).scale(1,1.45,1).translate(0,.74,0),new T.SphereGeometry(.05,12,8).translate(0,.97,0)],
  Q:[lathe(BASE.concat([[.16,.26],[.1,.62],[.22,.67],[.15,.73],[.21,.86],[0,.86]]))].concat([...Array(8)].map((_,i)=>new T.SphereGeometry(.045,10,8).translate(Math.cos(i*Math.PI/4)*.19,.89,Math.sin(i*Math.PI/4)*.19))).concat([new T.SphereGeometry(.07,14,10).translate(0,.95,0)]),
  K:[lathe(BASE.concat([[.17,.26],[.11,.66],[.23,.71],[.16,.77],[.21,.9],[0,.9]])),new T.BoxGeometry(.07,.26,.07).translate(0,1.04,0),new T.BoxGeometry(.2,.07,.07).translate(0,1.07,0)],
  N:(()=>{const s=new T.Shape();[[-.17,0],[.2,0],[.16,.18],[.21,.34],[.29,.42],[.28,.52],[.13,.6],[.05,.68],[-.02,.6],[-.12,.57],[-.2,.42],[-.1,.3],[-.19,.14]].forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));
    const head=new T.ExtrudeGeometry(s,{depth:.16,bevelEnabled:true,bevelSize:.03,bevelThickness:.03,bevelSegments:3,curveSegments:8}).translate(0,.2,-.08);
    return [lathe(BASE.concat([[.25,.2],[0,.2]])),head]})()};for(const k in CG)CG[k].forEach(g=>g.userData.shared=true);return CG}
function chessPiece(t,c){const g=new T.Group(),m=c==='w'?ivory():ebony();for(const geo of chessGeo()[t]){const x=new T.Mesh(geo,m);x.castShadow=true;g.add(x)}
  if(t==='N')g.children[1].rotation.y=c==='w'?-Math.PI/2:Math.PI/2;return g}
function checker(c,k){const g=new T.Group(),m=c==='w'?mat('ckw',()=>new T.MeshPhysicalMaterial({color:'#f1e6cf',roughness:.35,clearcoat:.5})):mat('ckb',()=>new T.MeshPhysicalMaterial({color:'#7a1f22',roughness:.35,clearcoat:.5}));
  const one=y=>{const a=new T.Mesh(new T.CylinderGeometry(.4,.4,.14,40),m);a.position.y=y;a.castShadow=true;const r=new T.Mesh(new T.TorusGeometry(.3,.025,8,40),m);r.rotation.x=Math.PI/2;r.position.y=y+.075;g.add(a,r)};
  one(.07);if(k){one(.22);const cr=new T.Mesh(new T.TorusGeometry(.16,.035,8,24),goldM());cr.rotation.x=Math.PI/2;cr.position.y=.31;g.add(cr)}return g}
function rvDisc(){const g=new T.Group();const a=new T.Mesh(new T.CylinderGeometry(.4,.4,.06,40),mat('rvb',()=>new T.MeshPhysicalMaterial({color:'#15171c',roughness:.3,clearcoat:.6})));a.position.y=.03;
  const b=new T.Mesh(new T.CylinderGeometry(.4,.4,.06,40),mat('rvw',()=>new T.MeshPhysicalMaterial({color:'#f4f4f0',roughness:.3,clearcoat:.6})));b.position.y=-.03;a.castShadow=b.castShadow=true;g.add(a,b);return g}
function stone(c){const m=new T.Mesh(new T.SphereGeometry(.22,28,18).scale(1,.42,1),c===0?mat('gb',()=>new T.MeshPhysicalMaterial({color:'#1a1b1e',roughness:.25,clearcoat:.8})):mat('gw',()=>new T.MeshPhysicalMaterial({color:'#f6f4ee',roughness:.3,clearcoat:.6})));m.castShadow=true;m.position.y=.09;return m}
function tttX(){const g=new T.Group(),m=mat('tx',()=>new T.MeshStandardMaterial({color:'#ff4d6d',emissive:'#ff2850',emissiveIntensity:.9,roughness:.3}));
  for(const r of [Math.PI/4,-Math.PI/4]){const b=new T.Mesh(new T.BoxGeometry(1.1,.16,.18),m);b.rotation.y=r;b.position.y=.1;b.castShadow=true;g.add(b)}return g}
function tttO(){const m=new T.Mesh(new T.TorusGeometry(.4,.09,16,48),mat('to',()=>new T.MeshStandardMaterial({color:'#4dc3ff',emissive:'#2aa8ff',emissiveIntensity:.9,roughness:.3})));m.rotation.x=Math.PI/2;m.position.y=.1;m.castShadow=true;const g=new T.Group();g.add(m);return g}
function c4Disc(c){const g=new T.Group(),m=c===0?mat('c4r',()=>new T.MeshPhysicalMaterial({color:'#e8383d',roughness:.3,clearcoat:.7})):mat('c4y',()=>new T.MeshPhysicalMaterial({color:'#f5c518',roughness:.3,clearcoat:.7}));
  const d=new T.Mesh(new T.CylinderGeometry(.4,.4,.16,40),m);d.rotation.x=Math.PI/2;d.castShadow=true;const r=new T.Mesh(new T.TorusGeometry(.28,.03,8,32),m);r.position.z=.08;g.add(d,r);return g}
function ship(len){const g=new T.Group(),m=mat('hull',()=>new T.MeshStandardMaterial({color:'#7d8794',metalness:.6,roughness:.45}));
  const h=new T.Mesh(new T.CapsuleGeometry(.3,Math.max(.01,len-.75),6,16),m);h.rotation.z=Math.PI/2;h.scale.set(1,1,.7);h.position.y=.16;h.castShadow=true;g.add(h);
  const deck=new T.Mesh(new T.BoxGeometry(Math.max(.2,len*.45),.16,.26),mat('deck',()=>new T.MeshStandardMaterial({color:'#4a5563',metalness:.4,roughness:.5})));deck.position.y=.36;g.add(deck);return g}
function peg(k){const m=k==='m'?mat('pm',()=>new T.MeshStandardMaterial({color:'#e9f3ff',roughness:.5})):mat('ph',()=>new T.MeshStandardMaterial({color:'#ff3b3b',emissive:'#ff2020',emissiveIntensity:k==='k'?.3:.8}));
  const p=new T.Mesh(k==='m'?new T.CylinderGeometry(.09,.09,.2,12):new T.SphereGeometry(.17,16,12),m);p.position.y=.12;p.castShadow=true;const g=new T.Group();g.add(p);return g}
function chip(col){const g=new T.Group(),m=mat('chip'+col,()=>new T.MeshStandardMaterial({color:col,roughness:.4}));const c=new T.Mesh(new T.CylinderGeometry(.17,.17,.05,24),m);c.castShadow=true;
  const s=new T.Mesh(new T.TorusGeometry(.17,.012,6,24),mat('chipw',()=>new T.MeshStandardMaterial({color:'#ffffff',roughness:.5})));s.rotation.x=Math.PI/2;g.add(c,s);return g}
/* a die: faces +x 3, −x 4, +y 1, −y 6, +z 2, −z 5 (opposite sides add up to 7) */
function pipTex(n,red){return texOf('pip'+n+(red?'r':''),(g,W,H)=>{g.fillStyle=red?'#c8202a':'#fbfaf6';g.fillRect(0,0,W,H);const P={1:[[.5,.5]],2:[[.27,.27],[.73,.73]],3:[[.25,.25],[.5,.5],[.75,.75]],4:[[.27,.27],[.73,.27],[.27,.73],[.73,.73]],5:[[.25,.25],[.75,.25],[.5,.5],[.25,.75],[.75,.75]],6:[[.27,.22],[.73,.22],[.27,.5],[.73,.5],[.27,.78],[.73,.78]]}[n];
  for(const [x,y] of P){g.beginPath();g.arc(x*W,y*H,W*.09,0,Math.PI*2);g.fillStyle=red?'#fff':(n===1?'#c8202a':'#1b1e2b');g.fill()}},'die')}
let DGEO=null;
function die(red){if(!DGEO){DGEO=new T.BoxGeometry(.62,.62,.62);DGEO.userData.shared=true}const faces=[3,4,1,6,2,5].map(n=>new T.MeshPhysicalMaterial({map:pipTex(n,red),roughness:.3,clearcoat:.5}));
  const m=new T.Mesh(DGEO,faces);m.castShadow=true;return m}
const DIE_Q={1:new T.Euler(0,0,0),6:new T.Euler(Math.PI,0,0),2:new T.Euler(-Math.PI/2,0,0),5:new T.Euler(Math.PI/2,0,0),3:new T.Euler(0,0,Math.PI/2),4:new T.Euler(0,0,-Math.PI/2)};
/* board colours: light square, dark square, frame, letters — the same themes as the flat 2D board */
const THEMES={wood:['#ecd9b4','#8a5a35','#4a2c17','#e8d3a6'],green:['#eeeed2','#769656','#2f3e24','#eeeed2'],blue:['#dee3e6','#8ca2ad','#33454f','#dee3e6'],
  brown:['#f0d9b5','#b58863','#5a3a22','#f0d9b5'],purple:['#efeaf7','#8877b7','#3b3258','#efeaf7'],grey:['#e6e6e6','#9a9a9a','#3a3a3a','#e6e6e6'],coral:['#fbe3d6','#d77a61','#5e2f24','#fbe3d6'],night:['#4b5468','#262c3a','#12151d','#9aa4ba']};
let THEME='wood';
function boardTex(style,n){const TH=THEMES[THEME]||THEMES.wood;return texOf('board:'+style+n+((style==='chess'||style==='chk')?THEME:''),(g,W)=>{
  if(style==='chess'||style==='chk'){const f=W*.06,c=(W-2*f)/8;g.fillStyle=TH[2];g.fillRect(0,0,W,W);for(let y=0;y<8;y++)for(let x=0;x<8;x++){g.fillStyle=(x+y)%2?TH[0]:TH[1];g.fillRect(f+x*c,f+(7-y)*c,c,c)}
    g.fillStyle=TH[3];g.font=`700 ${f*.55}px system-ui`;g.textAlign='center';g.textBaseline='middle';for(let i=0;i<8;i++){g.fillText('abcdefgh'[i],f+i*c+c/2,W-f/2);g.fillText(String(i+1),f/2,f+(7-i)*c+c/2)}}
  else if(style==='go'){g.fillStyle='#d9a75f';g.fillRect(0,0,W,W);const m=W*.06,c=(W-2*m)/(n-1);g.strokeStyle='#3a2a14';g.lineWidth=2;for(let i=0;i<n;i++){g.beginPath();g.moveTo(m+i*c,m);g.lineTo(m+i*c,W-m);g.stroke();g.beginPath();g.moveTo(m,m+i*c);g.lineTo(W-m,m+i*c);g.stroke()}
    for(const [x,y] of [[3,3],[11,3],[7,7],[3,11],[11,11]]){g.beginPath();g.arc(m+x*c,m+y*c,5,0,Math.PI*2);g.fillStyle='#3a2a14';g.fill()}}
  else if(style==='ttt'){g.fillStyle='#141a2b';g.fillRect(0,0,W,W);g.strokeStyle='#8fa6ff';g.shadowColor='#5b7bff';g.shadowBlur=18;g.lineWidth=10;g.lineCap='round';for(const i of [1,2]){g.beginPath();g.moveTo(W*i/3,W*.06);g.lineTo(W*i/3,W*.94);g.stroke();g.beginPath();g.moveTo(W*.06,W*i/3);g.lineTo(W*.94,W*i/3);g.stroke()}}
  else if(style==='rev'){g.fillStyle='#1d6b3f';g.fillRect(0,0,W,W);g.strokeStyle='#0d3a20';g.lineWidth=4;const c=W/8;for(let i=0;i<=8;i++){g.beginPath();g.moveTo(i*c,0);g.lineTo(i*c,W);g.stroke();g.beginPath();g.moveTo(0,i*c);g.lineTo(W,i*c);g.stroke()}
    for(const [x,y] of [[2,2],[6,2],[2,6],[6,6]]){g.beginPath();g.arc(x*c,y*c,6,0,Math.PI*2);g.fillStyle='#0d3a20';g.fill()}}
  else if(style==='sea'){const gr=g.createLinearGradient(0,0,W,W);gr.addColorStop(0,'#1b6ea8');gr.addColorStop(1,'#0c3d66');g.fillStyle=gr;g.fillRect(0,0,W,W);const f=W*.08,c=(W-f)/10;
    g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=2;for(let i=0;i<=10;i++){g.beginPath();g.moveTo(f+i*c,f);g.lineTo(f+i*c,W);g.stroke();g.beginPath();g.moveTo(f,f+i*c);g.lineTo(W,f+i*c);g.stroke()}
    g.fillStyle='#d6ecff';g.font=`700 ${f*.5}px system-ui`;g.textAlign='center';g.textBaseline='middle';for(let i=0;i<10;i++){g.fillText('АБВГДЕЖЗИК'[i],f+i*c+c/2,f/2);g.fillText(String(i+1),f/2,f+(9-i)*c+c/2)}}
},1)}
function c4FrameTex(){return texOf('c4frame',(g,W,H)=>{g.fillStyle='#1f5fd1';g.fillRect(0,0,W,H);g.globalCompositeOperation='destination-out';const cw=W/7,ch=H/6;
  for(let y=0;y<6;y++)for(let x=0;x<7;x++){g.beginPath();g.arc(cw*(x+.5),ch*(y+.5),Math.min(cw,ch)*.4,0,Math.PI*2);g.fill()}g.globalCompositeOperation='source-over'},'c4')}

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
/* the simplest light model on weak phones: much cheaper than the glossy one, looks almost the same on a small screen */
const LITE=new WeakMap();
function toLite(m){if(!m||m.isMeshBasicMaterial||m.isMeshLambertMaterial||m.isPointsMaterial||m.isSpriteMaterial)return m;let l=LITE.get(m);if(l)return l;
  l=new T.MeshLambertMaterial({color:m.color,map:m.map||null,emissive:m.emissive||new T.Color(0),emissiveIntensity:m.emissiveIntensity||1,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,side:m.side,visible:m.visible});
  l.userData.shared=!!m.userData.shared;LITE.set(m,l);return l}
export function quality(q){if(q==='low')return 0;if(q==='mid')return 1;if(q==='high')return 2;const ua=navigator.userAgent||'',cores=navigator.hardwareConcurrency||4,mem=navigator.deviceMemory||4,mob=/Android|iPhone|iPad|Mobi/i.test(ua);
  if(cores<=4||mem<=3)return 0;if(mob)return 1;return cores>=8?2:1}
export function mount(wrap,opts={}){
  let LV=quality(opts.quality);
  /* textures are cached per page: after a change of quality draw them again in the right size */
  if(LOW!==(LV===0)){for(const t of TEX.values())t.dispose();TEX.clear()}LOW=LV===0;
  /* the device lowers the quality by itself only in «Авто»: a quality the user chose stays as chosen */
  const AUTO=!opts.quality||opts.quality==='auto';THEME=(opts.theme&&opts.theme())||THEME;
  const renderer=new T.WebGLRenderer({antialias:LV>0,alpha:false,powerPreference:LV===0?'low-power':'high-performance',stencil:false});
  renderer.setPixelRatio(LV===0?1:LV===1?Math.min(1.5,window.devicePixelRatio||1):Math.min(2,window.devicePixelRatio||1));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=LV>0;renderer.shadowMap.type=LV===2?T.PCFSoftShadowMap:T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;ANISO=Math.min(8,renderer.capabilities.getMaxAnisotropy());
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
    const sun=new T.DirectionalLight('#fff1dd',2.1);sun.position.set(2.5,9,4.5);sun.castShadow=true;sun.shadow.mapSize.set(LV===2?2048:1024,LV===2?2048:1024);Object.assign(sun.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:1,far:20});sun.shadow.bias=-.0004;sun.shadow.radius=4;w.add(sun);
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
    const n=[50,160,400][LV],pos=new Float32Array(n*3);for(let i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*12;pos[i*3+1]=Math.random()*6;pos[i*3+2]=-2+(Math.random()-.5)*12}
    const dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(pos,3));
    const dust=new T.Points(dg,new T.PointsMaterial({size:.035,color:'#ffe9c4',transparent:true,opacity:.6,depthWrite:false,map:glowTex('rgba(255,255,255,1)'),blending:T.AdditiveBlending}));w.add(dust);
    w.userData={light,bulb,halo,red,siren,dust,wheel};return w;
  }

  function setWorld(k){
    const want=worldOf(k);if(world&&world.userData.kind===want&&world.userData.game===k)return;
    if(world){scene.remove(world);disposeTree(world)}for(const c of cards.values())scene.remove(c);cards.clear();clearObjs();
    world=want==='bunker'?bunkerWorld():want==='board'?boardWorld():want==='parlor'?parlorWorld():tableWorld();world.userData.kind=want;world.userData.game=k;lite(world);scene.add(world);size();kick(40);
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
    if(v.kind==='poker'){(g.hole||[]).forEach((c,i)=>T0.push(target(c.id,face(c),true,(i-.5)*.78,1.0,3.3+i*.004,.95,(i-.5)*-.12,0,1)));
      g.board.forEach((c,i)=>T0.push(target(c.id,face(c),true,(i-2)*1.12,.01,-.35,0,0,0,1)));
      for(const [p,n] of Object.entries(g.counts||{})){if(p===v.me)continue;const s=S[p];if(!s)continue;const sh=g.show&&g.show.hands[p];
        for(let i=0;i<n;i++){const k=i-.5;if(sh)T0.push(target(sh.cards[i].id,face(sh.cards[i]),true,s.x*.86+Math.cos(s.a)*k*.6,.03+i*.004,s.z*.86-Math.sin(s.a)*k*.6,0,s.a,0,.8));
          else T0.push(target('o:'+p+':'+i,back(),false,s.x*.86+Math.cos(s.a)*k*.3,.03+i*.006,s.z*.86-Math.sin(s.a)*k*.3,0,s.a+k*.2,0,.7))}}
      const d=Math.min(g.street<4?20:0,20);for(let i=0;i<d;i++)T0.push(target('deck:'+i,back(),false,-3.2,.01+i*.0165,-.35,0,.1,0,1));
      return T0}
    if(v.kind==='bj'){const D=g.dealer||[];D.forEach((c,i)=>T0.push(target(c.id,face(c),true,(i-(D.length+(g.dealerHidden?1:0)-1)/2)*.7,.01+i*.004,-1.7,0,0,0,1)));
      if(g.dealerHidden)T0.push(target('hole',back(),false,(D.length-(D.length)/2)*.7,.02,-1.7,0,0,0,1));
      for(const [p,hs] of Object.entries(g.hands||{})){const mine=p===v.me,s=S[p];if(!mine&&!s)continue;
        hs.forEach((h,hi)=>h.cards.forEach((c,i)=>{const bx=mine?(hi-(hs.length-1)/2)*2.2+i*.32:s.x*.78+(hi*1.1)+i*.28,bz=mine?2.1-i*.05:s.z*.78+i*.05;
          T0.push(target(c.id,face(c),true,bx,.01+i*.006,bz,0,mine?0:s.a,0,mine?1:.75))}))}
      for(let i=0;i<20;i++)T0.push(target('deck:'+i,back(),false,3.0,.01+i*.0165,-1.7,0,-.3,0,1));
      return T0}
    if(v.kind==='yacht'||v.kind==='liar')return T0;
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
  function sync(){sync0();kick(8)}
  function sync0(){
    if(!V||!world)return;const wk=world.userData.kind;
    if(wk==='board'){if(V.g)boardSync();else{labels.innerHTML='';LAB.length=0}return}
    if(wk==='parlor'){parlorSync();}
    if(wk==='table'&&V.g){if(V.kind==='yacht'||V.kind==='liar')diceSync();if(V.kind==='poker'||V.kind==='bj')chipsSync();sweep()}
    if(wk!=='table'&&wk!=='parlor')return;
    const L=wk==='table'?layout(V):[],S=seats(V),seen=new Set();
    const deckPos=new T.Vector3(V.kind==='uno'?-2.35:V.kind==='poker'?-3.2:V.kind==='bj'?3.0:-2.75,.4,V.kind==='bj'?-1.7:-.25);
    for(const t of L){seen.add(t.id);let c=cards.get(t.id);
      if(!c){c=makeCard();if(LV===0){c.children.forEach(m=>{m.castShadow=false})}cards.set(t.id,c);scene.add(c);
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
      const g=V.g||{},cnt=V.kind==='uno'||V.kind==='durak'?(g.counts?g.counts[p.id]:null):null;
      const tag=opts.seatTag?opts.seatTag(V,p.id):'';
      el.innerHTML=`<span class="ava s" style="--c:${p.color}">${p.avatar?`<img src="${p.avatar}" alt="">`:esc1(p.name).slice(0,1).toUpperCase()}</span><b>${esc1(p.name)}</b>${cnt!=null?`<i>${cnt}</i>`:''}${tag}`;
      if(opts.seatActive&&opts.seatActive(V,p.id))el.classList.add('on');labels.appendChild(el);LAB.push({el,p:wk==='parlor'?new T.Vector3(s.x*1.2,1.35,s.z*1.2):new T.Vector3(s.x*1.13,.4,s.z*1.13-.15)})}
    if(wk==='parlor')return;
    /* the colour ring and the direction of play */
    const W=world.userData;if(!W.ring)return;if(V.kind==='uno'&&V.g){const col=V.g.color?UNO_COL[V.g.color]:'#ffffff';W.ring.material.color.set(col);W.ring.material.opacity=.85;W.arrows.children.forEach(h=>{h.children[0].material.color.set(col);h.children[0].material.opacity=.8});W.dir=V.g.dir}
    else if(V.g){const tr={s:'#9fb3ff',c:'#9fb3ff',d:'#ff7b86',h:'#ff7b86'}[V.g.trump]||'#fff';W.ring.material.color.set(tr);W.ring.material.opacity=0;W.arrows.children.forEach(h=>h.children[0].material.opacity=0)}
    else{W.ring.material.opacity=0;W.arrows.children.forEach(h=>h.children[0].material.opacity=0)}
  }
  const LAB=[];
  /* ======== board games, dice, chips, the parlor ======== */
  const BOARD_K=new Set(['ttt','gomoku','c4','reversi','checkers','chess','sea']),PARLOR_K=new Set(['mafia','spy']);
  const worldOf=k=>k==='bunker'?'bunker':PARLOR_K.has(k)?'parlor':BOARD_K.has(k)?'board':'table';
  const objs=new Map();let drag=null,planes=[],marks=null,pidMap={},pidLast='',pidN=0;
  function put(id,make,p,q,s=1,pick=null,spawn=null){let o=objs.get(id);if(!o){o=lite(make());o.userData.make=1;objs.set(id,o);scene.add(o);o.position.copy(spawn||p);o.quaternion.copy(q);o.scale.setScalar(s)}
    {const ot=o.userData.t;if(ot&&ot.p.distanceToSquared(p)>.01){o.userData.a0=o.userData.g?o.userData.g.distanceTo(p):o.position.distanceTo(p)}}
    o.userData.t={p,q,s};o.userData.pick=pick;o.traverse(x=>{if(x.isMesh)x.userData.obj=o});o.userData.seen=1;return o}
  const QI=new T.Quaternion();
  const qE=(x,y,z)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'XYZ'));
  /* a removed piece gives its GPU memory back: its own shapes and colours are freed, shared ones stay */
  function freeObj(o){o.traverse(x=>{if(!x.isMesh)return;if(x.geometry&&!x.geometry.userData.shared)x.geometry.dispose();
    (Array.isArray(x.material)?x.material:[x.material]).forEach(m=>{if(m&&!m.userData.shared&&m!==EDGE)m.dispose()})})}
  const dying=new Set();
  function melt(o){if(LV===0||o.userData.make!==1){scene.remove(o);freeObj(o);return}
    o.traverse(x=>{if(x.isMesh){const m=x.material;x.material=(Array.isArray(m)?m.map(z=>z.clone()):m.clone());(Array.isArray(x.material)?x.material:[x.material]).forEach(z=>{z.transparent=true;z.depthWrite=false;z.userData.melt=1;z.userData.shared=false});x.castShadow=false}});
    o.userData.die=1;o.userData.pick=null;dying.add(o);kick(40)}
  function meltStep(dt){for(const o of dying){o.userData.die-=dt*2.6;const k=Math.max(0,o.userData.die);
      o.traverse(x=>{if(x.isMesh)(Array.isArray(x.material)?x.material:[x.material]).forEach(z=>z.opacity=k)});o.scale.multiplyScalar(1-dt*1.4);o.position.y-=dt*.35;
      if(k<=0){scene.remove(o);freeObj(o);dying.delete(o)}}
    return dying.size>0}
  function sweep(){for(const [id,o] of objs){if(!o.userData.seen){objs.delete(id);if(drag&&drag.o===o)drag=null;melt(o)}else o.userData.seen=0}}
  function clearObjs(){for(const o of objs.values()){scene.remove(o);freeObj(o)}objs.clear();for(const o of dying){scene.remove(o);freeObj(o)}dying.clear();drag=null;if(marks){scene.remove(marks);marks=null}planes.forEach(p=>scene.remove(p));planes=[];pidMap={};pidLast=''}
  function boardWorld(){const w=new T.Group();scene.background=C('#0d1222');scene.fog=new T.Fog('#0d1222',18,40);
    const floor=new T.Mesh(new T.CircleGeometry(40,48),new T.MeshStandardMaterial({color:'#121a2e',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.6;floor.receiveShadow=true;w.add(floor);
    const top=new T.Mesh(new T.CylinderGeometry(9,9,.5,64),new T.MeshPhysicalMaterial({color:'#3b2414',roughness:.45,clearcoat:.5}));top.position.y=-.36;top.receiveShadow=true;w.add(top);
    w.add(new T.HemisphereLight('#dfe8ff','#20242c',.6));const sun=new T.DirectionalLight('#fff3e0',2.2);sun.position.set(3,10,5);sun.castShadow=true;sun.shadow.mapSize.set(LV===2?2048:1024,LV===2?2048:1024);
    Object.assign(sun.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:1,far:25});sun.shadow.bias=-.0004;sun.shadow.radius=3;w.add(sun);
    const glow=new T.Sprite(new T.SpriteMaterial({map:glowTex('rgba(255,220,170,.35)'),transparent:true,depthWrite:false,blending:T.AdditiveBlending}));glow.scale.setScalar(16);glow.position.y=-.1;w.add(glow);
    w.userData={boards:new Map()};return w}
  function parlorWorld(){const w=new T.Group();scene.background=C('#0a0b12');scene.fog=new T.FogExp2('#0a0b12',.05);
    const floor=new T.Mesh(new T.CircleGeometry(30,48),new T.MeshStandardMaterial({map:noiseTex('#3a2a20',30,256,6),roughness:.9}));floor.rotation.x=-Math.PI/2;floor.position.y=-1.2;floor.receiveShadow=true;w.add(floor);
    const table=new T.Mesh(new T.CylinderGeometry(3.6,3.6,.25,72),new T.MeshPhysicalMaterial({color:'#4a2a18',roughness:.35,clearcoat:.6}));table.position.y=-.13;table.receiveShadow=true;w.add(table);
    const cloth=new T.Mesh(new T.CylinderGeometry(2.6,2.6,.02,64),new T.MeshStandardMaterial({color:'#6b1420',roughness:.9}));cloth.position.y=.01;cloth.receiveShadow=true;w.add(cloth);
    const leg=new T.Mesh(new T.CylinderGeometry(.5,.9,1.1,24),new T.MeshStandardMaterial({color:'#2c180d',roughness:.6}));leg.position.y=-.75;w.add(leg);
    const candles=[];for(let i=0;i<3;i++){const a=i/3*Math.PI*2+.4,x=Math.cos(a)*.7,z=Math.sin(a)*.7-.2,h=.5+i*.15;
      const c=new T.Mesh(new T.CylinderGeometry(.09,.1,h,16),new T.MeshStandardMaterial({color:'#f3e6c8',roughness:.6}));c.position.set(x,h/2,z);c.castShadow=true;w.add(c);
      const f=new T.Sprite(new T.SpriteMaterial({map:glowTex('rgba(255,190,90,1)'),transparent:true,depthWrite:false,blending:T.AdditiveBlending}));f.scale.set(.3,.5,1);f.position.set(x,h+.18,z);w.add(f);candles.push(f)}
    const light=new T.PointLight('#ffb35a',26,14,1.6);light.position.set(0,1.3,-.2);light.castShadow=true;w.add(light);
    const hemi=new T.HemisphereLight('#c9b39a','#140d0a',.35);w.add(hemi);
    const moon=new T.DirectionalLight('#7aa2ff',0);moon.position.set(-6,8,-4);w.add(moon);
    const win=document.createElement('canvas');win.width=256;win.height=384;const wg=win.getContext('2d');
    const sky=wg.createLinearGradient(0,0,0,384);sky.addColorStop(0,'#0a1640');sky.addColorStop(1,'#203a7a');wg.fillStyle=sky;wg.fillRect(0,0,256,384);
    wg.fillStyle='#fff';for(let i=0;i<60;i++){wg.globalAlpha=Math.random();wg.fillRect(Math.random()*256,Math.random()*300,2,2)}wg.globalAlpha=1;
    wg.beginPath();wg.arc(170,90,38,0,Math.PI*2);wg.fillStyle='#fff8dc';wg.shadowColor='#fff';wg.shadowBlur=40;wg.fill();wg.shadowBlur=0;wg.fillStyle='#3b2414';wg.fillRect(124,0,8,384);wg.fillRect(0,188,256,8);
    wg.lineWidth=14;wg.strokeStyle='#3b2414';wg.strokeRect(0,0,256,384);
    const wt=new T.CanvasTexture(win);wt.colorSpace=T.SRGBColorSpace;const wm=new T.Mesh(new T.PlaneGeometry(2.6,3.9),new T.MeshBasicMaterial({map:wt,toneMapped:false}));wm.position.set(0,2.4,-8);w.add(wm);
    const wall=new T.Mesh(new T.PlaneGeometry(30,12),new T.MeshStandardMaterial({map:noiseTex('#2b1f1e',22,256,4),roughness:.95}));wall.position.set(0,3,-8.05);w.add(wall);
    w.userData={candles,light,hemi,moon,chairs:[]};return w}
  /* seats around the parlor table: everyone but me on the far side */
  function parlorSync(){const S=seats(V),W=world.userData;
    for(const c of W.chairs)world.remove(c);W.chairs=[];
    for(const p of V.players){if(p.id===V.me)continue;const s=S[p.id];if(!s)continue;const ch=new T.Group();
      const seat=new T.Mesh(new T.BoxGeometry(.9,.12,.9),new T.MeshStandardMaterial({color:'#3a2216',roughness:.6}));seat.position.y=-.35;
      const back=new T.Mesh(new T.BoxGeometry(.9,1.4,.12),new T.MeshStandardMaterial({color:'#3a2216',roughness:.6}));back.position.set(0,.3,-.45);ch.add(seat,back);
      const out=opts.seatOut&&opts.seatOut(V,p.id);
      const tot=new T.Mesh(new T.CapsuleGeometry(.28,.5,6,16),new T.MeshStandardMaterial({color:out?'#3b3b44':(p.color||'#7b5cff'),roughness:.4,emissive:out?'#000':(p.color||'#7b5cff'),emissiveIntensity:out?0:.25}));tot.position.y=.25;tot.castShadow=true;ch.add(tot);
      const k=1.2;ch.position.set(s.x*k,0,s.z*k);ch.lookAt(0,0,0);lite(ch);world.add(ch);W.chairs.push(ch)}}
  /* ---- the boards ---- */
  function cellXZ(B,x,y){if(B.flip){x=B.w-1-x;y=B.h-1-y}return [B.ox+(x-(B.w-1)/2)*B.cell,B.oz-(y-(B.h-1)/2)*B.cell]}
  function boardBase(B){const W=world.userData,sk=B.style+THEME;let o=W.boards.get(B.id);if(o&&o.userData.style===sk)return o;if(o){world.remove(o);W.boards.delete(B.id)}
    o=new T.Group();o.userData.style=sk;
    if(B.style==='c4'){const fw=7*B.cell,fh=6*B.cell,tex=c4FrameTex();const fm=new T.MeshStandardMaterial({map:tex,alphaTest:.5,side:T.DoubleSide,roughness:.4,metalness:.1});
      for(const z of [-.17,.17]){const pl=new T.Mesh(new T.PlaneGeometry(fw,fh),fm);pl.position.set(0,fh/2+.15,z);pl.castShadow=true;o.add(pl)}
      for(const sx of [-1,1]){const leg=new T.Mesh(new T.BoxGeometry(.3,fh+1,1.4),new T.MeshStandardMaterial({color:'#1a4fb3',roughness:.4}));leg.position.set(sx*(fw/2+.15),(fh+1)/2-.5,0);o.add(leg)}
      const tray=new T.Mesh(new T.BoxGeometry(fw+.6,.12,.6),new T.MeshStandardMaterial({color:'#1a4fb3'}));tray.position.y=.06;o.add(tray)}
    else{const size=B.style==='go'?(B.w-1)*B.cell/0.88:B.style==='chess'||B.style==='chk'?B.w*B.cell/0.88:B.style==='sea'?B.w*B.cell/0.92:B.w*B.cell;
      const mats=[0,1,2,3,4,5].map(i=>i===2?new T.MeshStandardMaterial({map:boardTex(B.style,B.w),roughness:B.style==='ttt'?.6:.45}):new T.MeshStandardMaterial({color:B.style==='sea'?'#0c3d66':B.style==='ttt'?'#0d1220':B.style==='rev'?'#0d3a20':(THEMES[THEME]||THEMES.wood)[2],roughness:.5}));
      const bx=new T.Mesh(new T.BoxGeometry(size,.2,size),mats);bx.position.y=-.1;bx.receiveShadow=true;o.add(bx);
      o.userData.size=size}
    o.position.set(B.style==='c4'?B.ox:0,0,B.style==='c4'?B.oz:0);if(B.style!=='c4'){o.position.set(B.ox,0,B.oz);if(B.flip)o.rotation.y=Math.PI}
    world.add(o);W.boards.set(B.id,o);return o}
  function seaOffset(B){/* the sea texture has a margin for letters on the top-left */const size=B.w*B.cell/0.92,f=size*.08;return [f/2,f/2]}
  function boardSync(){
    const v=V,g=v.g,specs=boardSpecs(v);const W=world.userData;
    for(const [id,o] of W.boards)if(!specs.some(B=>B.id===id)){world.remove(o);W.boards.delete(id)}
    planes.forEach(p=>scene.remove(p));planes=[];if(marks){scene.remove(marks);marks=null}marks=new T.Group();scene.add(marks);
    let ext=0;
    for(const B of specs){lite(boardBase(B));const off=B.style==='sea'?seaOffset(B):[0,0];
      const at=(x,y)=>{const [a,b]=cellXZ(B,x,y);return [a+off[0]*(B.flip?-1:1),b+off[1]*(B.flip?-1:1)]};
      ext=Math.max(ext,Math.abs(B.ox)+B.w*B.cell/2+.8,Math.abs(B.oz)+B.h*B.cell/2+.8);
      for(const P of B.pieces){let p,q=QI,spawn=null,s=B.cell/1.0;
        if(B.style==='c4'){p=new T.Vector3(B.ox+(P.x-3)*B.cell,.15+B.cell*(P.y+.5),B.oz);spawn=new T.Vector3(p.x,.15+B.cell*7.2,B.oz);s=B.cell}
        else{const [x,z]=at(P.x,P.y);p=new T.Vector3(x,0,z);if(P.t==='disc')q=P.c===1?qE(Math.PI,0,0):QI;if(P.t==='ship'){p=new T.Vector3(...(()=>{const [x2,z2]=at(P.x2,P.y2);return [(x+x2)/2,0,(z+z2)/2]})());q=P.h?QI:qE(0,Math.PI/2,0)}
          if(P.spawn)spawn=p.clone().add(new T.Vector3(0,2.5,0));if(B.style==='go')s=B.cell*1.9;if(B.style==='ttt')s=B.cell*.9;if(P.t==='peg'||P.t==='ship')s=B.cell*1.1;if(B.style==='chess'||B.style==='chk')s=B.cell*1.05}
        const make=()=>P.t==='x'?tttX():P.t==='o'?tttO():P.t==='stone'?stone(P.c):P.t==='c4'?c4Disc(P.c):P.t==='disc'?rvDisc():P.t==='ck'?checker(P.c,P.k):P.t==='ship'?ship(P.len):P.t==='peg'?peg(P.k):chessPiece(P.t,P.c);
        let o=objs.get(P.id);if(o&&o.userData.kk!==P.kk){objs.delete(P.id);melt(o);o=null}
        if((B.style==='chess'||B.style==='chk')&&B.sel&&B.sel[0]===P.x&&B.sel[1]===P.y)p=p.clone().setY(p.y+B.cell*.32);
        o=put(P.id,make,p,q,s,null,spawn);o.userData.kk=P.kk;o.userData.cell={b:B.id,x:P.x,y:P.y,B};o.userData.arc=(B.style==='chess'||B.style==='chk');
        if(P.glow!==undefined)o.traverse(x=>{if(x.isMesh&&x.material.emissive&&!x.material.userData.base){}});}
      for(const M of B.marks||[]){const [x,z]=B.style==='c4'?[B.ox+(M.x-3)*B.cell,B.oz]:at(M.x,M.y);const col={sel:'#ffd04a',move:'#4dff9a',cap:'#ff4d6d',last:'#6fb6ff',line:'#ffd04a',check:'#ff2a2a',hint:'#ffffff'}[M.k]||'#fff';
        let m;if(M.k==='move'||M.k==='hint'){m=new T.Mesh(new T.CircleGeometry(B.cell*.14,24),new T.MeshBasicMaterial({color:col,transparent:true,opacity:M.k==='hint'?.35:.8,toneMapped:false}));m.rotation.x=-Math.PI/2}
        else if(M.k==='col'){m=new T.Mesh(new T.PlaneGeometry(B.cell*.9,B.cell*6.2),new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.08,toneMapped:false,depthWrite:false}));m.position.y=B.cell*3.2;m.position.z=.25}
        else{m=new T.Mesh(new T.RingGeometry(B.cell*.36,B.cell*.46,32),new T.MeshBasicMaterial({color:col,transparent:true,opacity:.85,toneMapped:false,side:T.DoubleSide}));if(B.style!=='c4')m.rotation.x=-Math.PI/2}
        if(B.style==='c4'){m.position.x=x;m.position.z=(m.position.z||0)+z+.26;if(M.y!=null&&M.k!=='col')m.position.y=.15+B.cell*(M.y+.5)}else{m.position.set(x,.012,z)}m.userData.pulse=M.k==='sel'||M.k==='check'||M.k==='line';marks.add(m)}
      if(B.pick){const pl=new T.Mesh(B.style==='c4'?new T.PlaneGeometry(7*B.cell,6.6*B.cell):new T.PlaneGeometry(B.w*B.cell,B.h*B.cell),new T.MeshBasicMaterial({visible:false}));
        if(B.style==='c4'){pl.position.set(B.ox,3.3*B.cell+.15,B.oz+.3)}else{pl.rotation.x=-Math.PI/2;const [cx,cz]=at((B.w-1)/2,(B.h-1)/2);pl.position.set(cx,.05,cz)}
        pl.userData.board=B;pl.userData.at=at;scene.add(pl);planes.push(pl)}}
    sweep();W.ext=ext;W.c4=specs.some(B=>B.style==='c4');size();
    /* names */
    labels.innerHTML='';LAB.length=0;
    for(const B of specs)if(B.label){const el=document.createElement('div');el.className='g3d-seat board-lbl'+(B.active?' on':'');el.innerHTML=B.label;labels.appendChild(el);
      LAB.push({el,p:B.style==='c4'?new T.Vector3(B.ox,6.6*B.cell+.6,B.oz):new T.Vector3(B.ox,.2,B.oz-(B.h*B.cell/2+.55)*(B.flip?-1:1)*(B.labelBottom?-1:1))})}
  }
  /* what is on the board, game by game */
  function boardSpecs(v){const g=v.g,me=g.me,my=v.st==='play'&&g.p&&g.p[g.turn]===v.me,K2=(x,y)=>x+','+y,sel=opts.sel?opts.sel():null;
    const nameOf=id=>{const p=v.players.find(x=>x.id===id);return p?esc1(p.name):'Игрок'};
    if(v.kind==='ttt'||v.kind==='gomoku'){const n=g.n,go=v.kind==='gomoku',B={id:'b',style:go?'go':'ttt',w:n,h:n,cell:go?.52:1.55,ox:0,oz:0,pick:my,pieces:[],marks:[]};
      g.b.forEach((c,i)=>{if(c==null)return;const x=i%n,y=Math.floor(i/n);B.pieces.push({id:'c'+i,t:go?'stone':(c===0?'x':'o'),c,x,y,kk:c,spawn:1})});
      if(g.last)B.marks.push({x:g.last[0],y:g.last[1],k:'last'});(g.line||[]).forEach(([x,y])=>B.marks.push({x,y,k:'line'}));return [B]}
    if(v.kind==='c4'){const B={id:'b',style:'c4',w:7,h:6,cell:.95,ox:0,oz:0,pick:my,pieces:[],marks:[]};g.b.forEach((c,i)=>{if(c==null)return;B.pieces.push({id:'c'+i,t:'c4',c,x:i%7,y:Math.floor(i/7),kk:c})});
      (g.line||[]).forEach(([x,y])=>B.marks.push({x,y,k:'line'}));if(my&&opts.hoverCol!=null)B.marks.push({x:opts.hoverCol(),k:'col'});return [B]}
    if(v.kind==='reversi'){const B={id:'b',style:'rev',w:8,h:8,cell:.78,ox:0,oz:0,pick:my,pieces:[],marks:[]};
      g.b.forEach((c,i)=>{if(c==null)return;B.pieces.push({id:'c'+i,t:'disc',c,x:i%8,y:Math.floor(i/8),kk:'d',spawn:1})});
      if(my)(g.moves||[]).forEach(([x,y])=>B.marks.push({x,y,k:'hint'}));if(g.last)B.marks.push({x:g.last[0],y:g.last[1],k:'last'});return [B]}
    if(v.kind==='checkers'||v.kind==='chess'){const chess=v.kind==='chess',B={id:'b',style:chess?'chess':'chk',w:8,h:8,cell:.8,ox:0,oz:0,flip:me===1,pick:my,pieces:[],marks:[],sel:my?sel:null,moves:my?(g.moves||[]):[]};
      /* follow every piece, so a move glides instead of popping */
      const key=v.id+':'+(g.p||[]).join();if(pidLast.split('|')[0]!==key){pidMap={};pidN=0}
      const lk=g.last?JSON.stringify(g.last)+':'+(chess?(g.hist||[]).length:''):'';
      if(g.last&&pidLast!==key+'|'+lk&&pidLast.split('|')[0]===key){const f=K2(...g.last.from),t=K2(...g.last.to);if(pidMap[f]){pidMap[t]=pidMap[f];delete pidMap[f]}
        if(chess){const pc=g.b[g.last.to[1]][g.last.to[0]];if(pc&&pc[1]==='K'&&Math.abs(g.last.to[0]-g.last.from[0])===2){const row=g.last.to[1],rf=g.last.to[0]===6?7:0,rt=g.last.to[0]===6?5:3;if(pidMap[K2(rf,row)]){pidMap[K2(rt,row)]=pidMap[K2(rf,row)];delete pidMap[K2(rf,row)]}}}}
      pidLast=key+'|'+lk;
      for(let y=0;y<8;y++)for(let x=0;x<8;x++){const c=g.b[y][x],k2=K2(x,y);if(!c){delete pidMap[k2];continue}if(!pidMap[k2])pidMap[k2]='p'+(pidN++);
        B.pieces.push(chess?{id:pidMap[k2],t:c[1],c:c[0],x,y,kk:c}:{id:pidMap[k2],t:'ck',c:c.c,k:c.k,x,y,kk:c.c+(c.k?'K':'')})}
      if(g.last){B.marks.push({x:g.last.from[0],y:g.last.from[1],k:'last'},{x:g.last.to[0],y:g.last.to[1],k:'last'})}
      if(chess&&g.check){const col=g.turn===0?'w':'b';for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(g.b[y][x]===col+'K')B.marks.push({x,y,k:'check'})}
      if(my){const M=g.moves||[];if(sel){B.marks.push({x:sel[0],y:sel[1],k:'sel'});for(const m of M)if(m.from[0]===sel[0]&&m.from[1]===sel[1]){const cap=chess?!!g.b[m.to[1]][m.to[0]]||m.ep:!!m.cap;B.marks.push({x:m.to[0],y:m.to[1],k:cap?'cap':'move'})}}
        else{const seen=new Set();for(const m of M){const k3=K2(...m.from);if(!seen.has(k3)){seen.add(k3);B.marks.push({x:m.from[0],y:m.from[1],k:'hint'})}}}}
      return [B]}
    if(v.kind==='sea'){const wide=cam.aspect>1.15,cell=.5,gap=cell*10/0.92+.7,foe=g.p[1-Math.max(0,me)];
      const A={id:'mine',style:'sea',w:10,h:10,cell,ox:wide?-gap/2:0,oz:wide?0:gap/2,pick:false,pieces:[],marks:[],label:'🛡 Мой флот',labelBottom:!wide};
      const Bf={id:'foe',style:'sea',w:10,h:10,cell,ox:wide?gap/2:0,oz:wide?0:-gap/2,pick:my&&g.phase==='play',pieces:[],marks:[],label:'🎯 Флот соперника · '+nameOf(foe),active:my&&g.phase==='play'};
      const shipP=(s,i,pre)=>{const c=s.cells,x1=Math.min(...c.map(a=>a[0])),y1=Math.min(...c.map(a=>a[1])),x2=Math.max(...c.map(a=>a[0])),y2=Math.max(...c.map(a=>a[1]));return {id:pre+'s'+i+':'+x1+','+y1+(x2>x1?'h':'v'),t:'ship',len:c.length,x:x1,y:y1,x2,y2,h:x2>x1||c.length===1,kk:'s'+c.length}};
      (g.mine||[]).forEach((s,i)=>A.pieces.push(shipP(s,i,'m')));
      for(const [k,r] of Object.entries(g.foeShots||{})){const [x,y]=k.split(',').map(Number);A.pieces.push({id:'fs'+k,t:'peg',k:r==='m'?'m':'h',x,y,kk:r,spawn:1})}
      (g.foeSunk||[]).forEach((s,i)=>Bf.pieces.push(shipP(s,i,'f')));
      for(const [k,r] of Object.entries(g.myShots||{})){const [x,y]=k.split(',').map(Number);Bf.pieces.push({id:'ms'+k,t:'peg',k:r==='m'?'m':'h',x,y,kk:r,spawn:1})}
      if(g.last){const L=g.last.by===v.me?Bf:A;L.marks.push({x:g.last.x,y:g.last.y,k:'last'})}
      return [A,Bf]}
    return []}
  /* ---- dice (Покер на костях, Лжец) and chips (Покер, Блэкджек) on the card table ---- */
  const DIE_UP=new Map();
  function diceSync(){const v=V,g=v.g;if(!g)return;const S=seats(v);
    const dieAt=(id,val,p,red,pick,rid,held)=>{const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),hash(id)*1.2-.6).multiply(new T.Quaternion().setFromEuler(DIE_Q[val]));const o=put(id,()=>die(red),p,q,1,pick,p.clone().add(new T.Vector3(0,2,0)));
      const last=DIE_UP.get(id);if(rid!=null&&last!==undefined&&last!==rid&&!held){o.userData.spin=.75;o.userData.spinAx=new T.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize()}DIE_UP.set(id,rid);return o};
    if(v.kind==='yacht'){const my=g.cur===v.me&&g.rolls>0&&g.rolls<3;g.dice.forEach((d,i)=>dieAt('yd'+i,d,new T.Vector3((i-2)*.95,.31+(g.held[i]?.12:0),g.held[i]?1.6:.2),false,my?{kind:'die',i}:null,g.rollId,g.held[i]))}
    if(v.kind==='liar'){const R=g.reveal;
      (g.mine||[]).forEach((d,i)=>dieAt('ld'+i,d,new T.Vector3((i-(g.mine.length-1)/2)*.8,.31,2.2),false,null,g.rollId,false));
      for(const p of g.order){if(p===v.me||!g.n[p]&&!(R&&R.dice[p]&&R.dice[p].length))continue;const s=S[p];if(!s)continue;
        if(R&&R.dice[p]){R.dice[p].forEach((d,i)=>{const k=i-(R.dice[p].length-1)/2;dieAt('od'+p+i,d,new T.Vector3(s.x*.82+Math.cos(s.a)*k*.62,.31,s.z*.82-Math.sin(s.a)*k*.62),true,null,null,true)})}
        else put('cup'+p,()=>{const c=new T.Mesh(new T.CylinderGeometry(.55,.7,1.1,32,1,true),mat('cup',()=>new T.MeshPhysicalMaterial({color:'#5a2d14',roughness:.35,clearcoat:.6,side:T.DoubleSide})));c.castShadow=true;const top=new T.Mesh(new T.CircleGeometry(.55,32),c.material);top.rotation.x=-Math.PI/2;top.position.y=.55;const g2=new T.Group();c.position.y=.55;top.position.y=1.1;g2.add(c,top);return g2},new T.Vector3(s.x*.82,0,s.z*.82),QI,1,null,new T.Vector3(s.x,1.5,s.z))}}}
  function chipsSync(){const v=V,g=v.g;if(!g)return;const S=seats(v),cols=['#e8383d','#1f7ae0','#22b06a','#1b1e2b','#f5c518'];
    const stack=(pre,x,z,n,c0)=>{for(let i=0;i<n;i++)put(pre+i,()=>chip(cols[(c0+Math.floor(i/5))%cols.length]),new T.Vector3(x,.03+i*.052,z),QI,1,null,new T.Vector3(x,1.4,z))};
    const posOf=(p,k)=>p===v.me?[1.9+k*.5,2.3]:S[p]?[S[p].x*.8+k*.45,S[p].z*.8]:null;
    if(v.kind==='poker'){for(const p of g.order){const a=posOf(p,0);if(!a)continue;stack('st'+p+':',a[0],a[1],Math.min(14,Math.ceil((g.chips[p]||0)/150)),0);
        const b=g.bet[p]||0;if(b){const q=p===v.me?[.6,1.3]:[S[p].x*.55,S[p].z*.55];stack('bt'+p+':',q[0],q[1],Math.min(10,Math.ceil(b/25)),1)}}
      const n=Math.min(30,Math.ceil((g.pot-Object.values(g.bet||{}).reduce((a,b)=>a+b,0))/50));for(let k=0;k<3;k++)stack('pot'+k+':',-.4+k*.42,1.0,Math.max(0,Math.ceil((n-k)/3)),k+2)}
    if(v.kind==='bj'){for(const p of g.order){const b=(g.bets&&g.bets[p])||0;if(!b)continue;const q=p===v.me?[0,1.15]:[S[p].x*.6,S[p].z*.6];stack('bj'+p+':',q[0],q[1],Math.min(12,Math.ceil(b/20)),1)}
      for(const p of g.order){const a=posOf(p,0);if(a)stack('bs'+p+':',a[0],a[1],Math.min(14,Math.ceil((g.chips[p]||0)/150)),0)}}}

  const esc1=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

  /* ---- pointer ---- */
  function pickAt(e){const r=renderer.domElement.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ptr,cam);
    const L=[];for(const c of cards.values())if(c.userData.pick)c.children.forEach(m=>L.push(m));for(const o of objs.values())if(o.userData.pick)o.traverse(m=>{if(m.isMesh)L.push(m)});
    const h=ray.intersectObjects(L,false)[0];if(h)return h.object.userData.card||h.object.userData.obj;
    const hp=ray.intersectObjects(planes,false)[0];if(hp){const B=hp.object.userData.board,pt=hp.point;
      if(B.style==='c4'){const x=Math.round((pt.x-B.ox)/B.cell+3);if(x>=0&&x<7)return {userData:{pick:{kind:'cell',b:B.id,x,y:0}}}}
      else{let best=null,bd=1e9;for(let y=0;y<B.h;y++)for(let x=0;x<B.w;x++){const [a,b]=hp.object.userData.at(x,y),d=(a-pt.x)**2+(b-pt.z)**2;if(d<bd){bd=d;best=[x,y]}}
        if(best&&bd<(B.cell*.75)**2)return {userData:{pick:{kind:'cell',b:B.id,x:best[0],y:best[1]}}}}}
    return null}
  /* drag a chess or checkers piece: it lifts and follows the finger (a bit above it on a phone), then lands on the square or glides back */
  const GROUND=new T.Plane(new T.Vector3(0,1,0),0),hitP=new T.Vector3();
  const lift=e=>e.pointerType==='touch'?Math.min(70,(renderer.domElement.clientHeight||400)*.09):0;
  const groundAt=(x,y)=>{const r=renderer.domElement.getBoundingClientRect();ptr.set((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1);ray.setFromCamera(ptr,cam);return ray.ray.intersectPlane(GROUND,hitP)?hitP.clone():null};
  function dragStart(e,c){const pk=c&&c.userData.pick;if(!pk||pk.kind!=='cell')return false;
    for(const o of objs.values()){const cl=o.userData.cell;if(!cl||cl.b!==pk.b||cl.x!==pk.x||cl.y!==pk.y||!cl.B.pick)continue;
      if(!(cl.B.moves||[]).some(m=>m.from&&m.from[0]===pk.x&&m.from[1]===pk.y))return false;
      drag={o,pk,id:e.pointerId,x0:e.clientX,y0:e.clientY,on:false,pt:null};try{renderer.domElement.setPointerCapture(e.pointerId)}catch(err){}return true}
    return false}
  function dragMove(e){if(!drag||e.pointerId!==drag.id)return false;
    if(!drag.on){if((e.clientX-drag.x0)**2+(e.clientY-drag.y0)**2<81)return true;drag.on=true;if(!(opts.sel&&opts.sel()&&opts.sel()[0]===drag.pk.x&&opts.sel()[1]===drag.pk.y))opts.onPick&&opts.onPick(drag.pk)}
    const pt=groundAt(e.clientX,e.clientY-lift(e));if(pt)drag.pt=pt;kick(4);e.preventDefault&&e.preventDefault();return true}
  function dragEnd(e){if(!drag||e.pointerId!==drag.id)return false;const d=drag;drag=null;const o=d.o;
    o.userData.g=o.position.clone();o.userData.v&&o.userData.v.set(0,0,0);o.userData.a0=0;kick(40);
    if(!d.on)return false;
    const c=pickAt({clientX:e.clientX,clientY:e.clientY-lift(e)}),pk=c&&c.userData.pick;
    if(pk&&pk.kind==='cell'&&(pk.x!==d.pk.x||pk.y!==d.pk.y))opts.onPick&&opts.onPick(pk);
    return true}
  renderer.domElement.style.touchAction='none';
  let mvT=0;const onMove=e=>{if(dragMove(e))return;if(e.pointerType==='touch')return;const tn=performance.now();if(tn-mvT<66)return;mvT=tn;const c=pickAt(e);const id=c&&c.userData.pick&&c.userData.pick.kind==='hand'?c.userData.pick.id:null;if(id!==hover){hover=id;sync()}renderer.domElement.style.cursor=c?'pointer':''};
  const onDown=e=>{const c=pickAt(e);if(dragStart(e,c)){onDown.c=c;onDown.t=performance.now();return}press=c&&c.userData.pick&&c.userData.pick.kind==='hand'?c.userData.pick.id:null;if(press)sync();onDown.c=c;onDown.t=performance.now()};
  const same=(a,b)=>a===b||(a&&b&&a.userData.pick&&b.userData.pick&&JSON.stringify(a.userData.pick)===JSON.stringify(b.userData.pick));
  const onUp=e=>{if(dragEnd(e))return;const c=pickAt(e);const was=press;press=null;if(c&&same(c,onDown.c)&&c.userData.pick&&opts.onPick)opts.onPick(c.userData.pick);if(was)sync()};
  renderer.domElement.addEventListener('pointermove',onMove);renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('pointerup',onUp);renderer.domElement.addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.id){const o=drag.o;drag=null;o.userData.g=o.position.clone();kick(30)}});
  renderer.domElement.addEventListener('pointerleave',()=>{if(hover){hover=null;sync()}});

  /* ---- size and camera ---- */
  let camBase={p:new T.Vector3(0,8.4,7.6),l:new T.Vector3(0,0,.55)};
  function size(){const w=wrap.clientWidth||300,h=wrap.clientHeight||300;renderer.setSize(w,h,false);cam.aspect=w/h;
    if(world&&world.userData.kind==='bunker'){cam.fov=55;camBase={p:new T.Vector3(0,2.6,5.4),l:new T.Vector3(0,2.4,-8)}}
    else if(world&&world.userData.kind==='parlor'){const a=cam.aspect,k=a<1?Math.min(1.8,1/Math.pow(a,.75)):1;cam.fov=48;camBase={p:new T.Vector3(0,4.2*k,7.6*k),l:new T.Vector3(0,.6,-.6)}}
    else if(world&&world.userData.kind==='board'){const W=world.userData,a=cam.aspect,e=W.ext||4;cam.fov=40;const tn=Math.tan(T.MathUtils.degToRad(20));
      if(W.c4){const d=Math.max(7,(6.2/tn)*.62,(4.3/(tn*a)));camBase={p:new T.Vector3(0,3.6,d),l:new T.Vector3(0,2.9,0)}}
      else{const d=Math.max(e/tn,e/(tn*a))*1.0+1;camBase={p:new T.Vector3(0,d*.9,d*.5+.2),l:new T.Vector3(0,0,.25)}}}
    else{const a=cam.aspect,k=a<1?Math.min(1.9,1.06/Math.pow(a,.8)):1;cam.fov=a<1?50:42;camBase={p:new T.Vector3(0,8.2*k,6.9*k+.4),l:new T.Vector3(0,0,a<1?.35:.55)}}
    cam.updateProjectionMatrix();if(typeof kick==='function')kick(30)}
  const ro=window.ResizeObserver?new ResizeObserver(size):null;if(ro)ro.observe(wrap);else window.addEventListener('resize',size);

  /* ---- animation: a frame is drawn only when something moves, so a waiting table costs nothing ---- */
  let raf=0,last=performance.now(),alive=true,t=0,wake=40,lastR=0,slow=0,slowN=0;const tmpP=new T.Vector3(),tmpQ=new T.Quaternion(),FLIP=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI);
  function kick(n=24){wake=Math.max(wake,n)}
  function lite(o){if(LV>0||!o)return o;o.traverse(m=>{if(m.isMesh){m.castShadow=false;m.receiveShadow=false;m.material=Array.isArray(m.material)?m.material.map(toLite):toLite(m.material)}if(m.isLight&&m.castShadow)m.castShadow=false});return o}
  const settle=(o,tg,q,dt,k,arc)=>{const d=o.position.distanceTo(tg.p),qa=o.quaternion.angleTo(q),ds=Math.abs(o.scale.x-tg.s);
    if(d<.002&&qa<.003&&ds<.002){if(d||qa||ds){o.position.copy(tg.p);o.quaternion.copy(q);o.scale.setScalar(tg.s);return true}return false}
    o.position.lerp(tg.p,Math.min(1,dt*(d>1.5?k*.65:k)));if(arc&&d>.25)o.position.y+=Math.sin(Math.min(1,d/4)*Math.PI)*dt*3;
    o.quaternion.slerp(q,Math.min(1,dt*9));o.scale.setScalar(o.scale.x+(tg.s-o.scale.x)*Math.min(1,dt*8));return true};
  /* a gentle spring: the piece speeds up, flies over the board in a low arc and lands softly with a tiny settle */
  const springV=new T.Vector3();
  const settleArc=(o,tg,dt)=>{let g=o.userData.g;if(!g)g=o.userData.g=o.position.clone();const v=o.userData.v||(o.userData.v=new T.Vector3());
    const d=g.distanceTo(tg.p),qa=o.quaternion.angleTo(tg.q),ds=Math.abs(o.scale.x-tg.s);
    if(d<.002&&v.lengthSq()<1e-5&&qa<.003&&ds<.002){if(o.position.distanceToSquared(tg.p)>0||qa||ds){g.copy(tg.p);o.position.copy(tg.p);o.quaternion.copy(tg.q);o.scale.setScalar(tg.s);v.set(0,0,0);o.userData.a0=0;return true}return false}
    const K=150,Cd=2*Math.sqrt(K)*.92,h=Math.min(dt,1/60),n=Math.ceil(dt/h-1e-6);
    for(let i=0;i<n;i++){springV.subVectors(tg.p,g).multiplyScalar(K*h);v.add(springV).multiplyScalar(Math.max(0,1-Cd*h));g.addScaledVector(v,h)}
    o.position.copy(g);const a0=o.userData.a0||0;if(a0>.3){const pr=1-Math.min(1,g.distanceTo(tg.p)/a0);o.position.y+=Math.sin(pr*Math.PI)*Math.min(.75,a0*.26)}
    o.quaternion.slerp(tg.q,Math.min(1,dt*9));o.scale.setScalar(o.scale.x+(tg.s-o.scale.x)*Math.min(1,dt*8));return true};
  /* the app in the background: the loop stops completely, no frames are even scheduled */
  const onVis=()=>{if(!alive)return;if(document.hidden){cancelAnimationFrame(raf);raf=0}else if(!raf&&wrap.offsetWidth){last=performance.now();raf=requestAnimationFrame(frame);kick(30)}};
  document.addEventListener('visibilitychange',onVis);
  function frame(now){if(!alive)return;if(document.hidden){raf=0;return}raf=requestAnimationFrame(frame);if(!wrap.offsetWidth){last=now;return}
    if(LV===0&&now-lastR<31)return;  /* weak phones: at most 30 frames a second */
    const dt=Math.min(.05,(now-last)/1000);last=now;t+=dt;
    const W=world&&world.userData;let moving=false,ambient=false;
    if(W&&W.kind!=='bunker'){
      for(const o of objs.values()){const tg=o.userData.t;if(!tg)continue;
        if(o.userData.spin>0){o.userData.spin-=dt;o.position.lerp(tg.p,Math.min(1,dt*10));o.position.y=tg.p.y+Math.sin(Math.max(0,o.userData.spin)/.75*Math.PI)*.9;o.rotateOnWorldAxis(o.userData.spinAx,dt*18);moving=true}
        else if(drag&&drag.o===o&&drag.on){if(drag.pt){tmpP.copy(drag.pt);tmpP.y+=.55;o.position.lerp(tmpP,Math.min(1,dt*22))}o.scale.setScalar(o.scale.x+(tg.s*1.12-o.scale.x)*Math.min(1,dt*10));moving=true}
        else if(o.userData.arc?settleArc(o,tg,dt):settle(o,tg,tg.q,dt,10,false))moving=true}
      if(dying.size&&meltStep(dt))moving=true;
      for(const c of cards.values()){const tg=c.userData.t;if(!tg)continue;tmpQ.copy(tg.q);if(!tg.face)tmpQ.multiply(FLIP);if(settle(c,tg,tmpQ,dt,10,true))moving=true}
      if(LV>0&&marks)for(const m of marks.children)if(m.userData.pulse){m.material.opacity=.55+Math.sin(t*5)*.35;ambient=true}
      if(W.kind==='parlor'){const night=opts.night&&opts.night(),li=(night?10:26),mo=night?1.4:0,he=night?.12:.45;
        if(Math.abs(W.light.intensity-li)>.3||Math.abs(W.moon.intensity-mo)>.02){W.light.intensity+=(li-W.light.intensity)*Math.min(1,dt*3);W.moon.intensity+=(mo-W.moon.intensity)*Math.min(1,dt*2);W.hemi.intensity+=(he-W.hemi.intensity)*Math.min(1,dt*2);moving=true}
        if(LV>0){W.candles.forEach((c,i)=>{c.scale.y=.5+Math.sin(t*9+i*2)*.05;c.material.opacity=.9+Math.sin(t*13+i)*.1});ambient=true}}
      if(W.arrows&&W.ring.material.opacity&&LV>0){W.arrows.rotation.y-=dt*.7*(W.dir||1);W.ring.material.opacity=.65+Math.sin(t*3)*.2;ambient=true}
      if(cam.position.distanceTo(camBase.p)>.003){cam.position.lerp(camBase.p,Math.min(1,dt*4));moving=true}cam.lookAt(camBase.l);
    }else if(W){
      if(LV>0){const f=.82+Math.sin(t*13)*.03+(Math.random()<.015?-.45:0);W.light.intensity=60*f;W.halo.material.opacity=.75*f;
        const p=W.dust.geometry.attributes.position;for(let i=0;i<p.count;i++){let y=p.getY(i)+dt*.05;if(y>6)y=0;p.setY(i,y)}p.needsUpdate=true;W.wheel.rotation.z=Math.sin(t*.3)*.05;
        cam.position.set(camBase.p.x+Math.sin(t*.12)*.6,camBase.p.y+Math.sin(t*.2)*.08,camBase.p.z);ambient=true}
      else cam.position.copy(camBase.p);
      const sOn=opts.alarm&&opts.alarm();if(sOn||W.red.intensity){W.red.intensity=sOn?(Math.sin(t*6)>0?18:0):0;W.siren.material.color.set(sOn&&Math.sin(t*6)>0?'#ff3030':'#5a1010');ambient=true}
      cam.lookAt(camBase.l);
    }
    /* ambient effects: full speed on strong devices, 20 fps on normal ones, none on weak ones */
    const draw=moving||wake>0||(ambient&&(LV===2||now-lastR>50));if(!draw)return;
    if(wake>0)wake--;
    if(moving||wake>0){renderer.shadowMap.needsUpdate=true;for(const L of LAB){tmpP.copy(L.p).project(cam);L.el.style.left=(tmpP.x+1)/2*100+'%';L.el.style.top=(1-tmpP.y)/2*100+'%'}}
    renderer.render(scene,cam);
    /* a phone that can't keep up switches itself to the light mode */
    if(AUTO&&moving&&LV>0&&lastR&&now-lastR<250){slow+=now-lastR;slowN++;if(slowN>=50){if(slow/slowN>45){LV=0;renderer.setPixelRatio(1);renderer.shadowMap.enabled=false;scene.traverse(o=>{if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(toLite):toLite(o.material)});size();if(opts.onSlow)opts.onSlow()}slow=0;slowN=0}}
    lastR=now;
  }
  raf=requestAnimationFrame(frame);

  return {
    set(v){V=v;const th=(opts.theme&&opts.theme())||'wood';if(th!==THEME){THEME=th}setWorld(v.kind);if(world.userData.kind!=='bunker')sync();else{labels.innerHTML='';LAB.length=0}kick()},
    level(){return LV},
    refresh(){sync();kick()},
    /* a hidden game draws nothing and wakes up instantly when opened again */
    sleep(){cancelAnimationFrame(raf);raf=0},
    wake(){if(!alive)return;if(!raf){last=performance.now();raf=requestAnimationFrame(frame)}kick(40)},
    destroy(){alive=false;cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',onVis);clearObjs();if(ro)ro.disconnect();if(world)disposeTree(world);for(const c of cards.values())c.traverse(x=>{if(x.material&&x.material!==EDGE)x.material.dispose()});cards.clear();
      renderer.dispose();renderer.domElement.remove();labels.remove()},
  };
}
window.GAMES3D={mount};
