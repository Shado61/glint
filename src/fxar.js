/* Manasenger — 3D masks for calls and stories (three.js).
   Everything is modelled in code: glasses, crowns, ears, hats, horns, halos, headphones, butterflies…
   Real 3D with reflections of a soft studio (PBR), a key light that follows the head, and a hidden head shape
   that covers the parts that go behind the head (arms of glasses, the back of a crown) — like in Snapchat.
   fx.js tracks the face and hands over the head pose (MediaPipe matrix, centimetres, camera space) and
   expression scores every frame; this file draws the accessories into a transparent picture that fx.js lays
   over the camera picture on the graphics chip.
   Build: npm run build:3d → public/fxar.js (loaded only when a 3D mask is chosen). */
import * as T from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

const LITE=document.documentElement.classList.contains('lite');
const G=window.FACEGEO;
const PI=Math.PI;

/* ---------- materials ---------- */
const MAT=new Map();
const mat=(k,f)=>MAT.get(k)||(MAT.set(k,f()),MAT.get(k));
const gold=()=>mat('gold',()=>new T.MeshStandardMaterial({color:'#f4c45a',metalness:1,roughness:.22}));
const silver=()=>mat('silver',()=>new T.MeshStandardMaterial({color:'#d7dbe2',metalness:1,roughness:.25}));
const gloss=(c,k)=>mat('g'+c+(k||''),()=>new T.MeshPhysicalMaterial({color:c,roughness:.18,metalness:0,clearcoat:1,clearcoatRoughness:.08}));
const matte=c=>mat('m'+c,()=>new T.MeshStandardMaterial({color:c,roughness:.85,metalness:0}));
const fur=c=>mat('f'+c,()=>new T.MeshStandardMaterial({color:c,roughness:1,metalness:0}));
const glow=c=>mat('e'+c,()=>new T.MeshBasicMaterial({color:c,toneMapped:false}));
const gem=c=>mat('gem'+c,()=>new T.MeshPhysicalMaterial({color:c,roughness:.02,metalness:0,clearcoat:1,ior:2.2,specularIntensity:1,emissive:c,emissiveIntensity:.18}));
const lens=(c,o)=>mat('l'+c+o,()=>new T.MeshPhysicalMaterial({color:c,roughness:.03,metalness:.2,clearcoat:1,transparent:true,opacity:o,depthWrite:false}));
function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
const glowTex=c=>mat('gt'+c,()=>canvasTex(128,128,(x,w)=>{const g=x.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2);g.addColorStop(0,c);g.addColorStop(.35,c+'88');g.addColorStop(1,c+'00');x.fillStyle=g;x.fillRect(0,0,w,w)}));
function halo(c,s){const m=new T.Mesh(new T.PlaneGeometry(s,s),new T.MeshBasicMaterial({map:glowTex(c),transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));m.renderOrder=5;return m}

/* ---------- shapes ---------- */
const mesh=(g,m,p,r,s)=>{const o=new T.Mesh(g,m);if(p)o.position.set(...p);if(r)o.rotation.set(...r);if(s)Array.isArray(s)?o.scale.set(...s):o.scale.setScalar(s);return o};
const grp=(...k)=>{const g=new T.Group();k.forEach(o=>o&&g.add(o));return g};
const ext=(shape,d,b=.12)=>new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:LITE?2:4,curveSegments:LITE?16:32});
/* a horn: a cone bent along a curve */
function horn(r,h,bend,twist=0){const g=new T.ConeGeometry(r,h,LITE?12:20,16);g.translate(0,h/2,0);const p=g.attributes.position;
  for(let i=0;i<p.count;i++){const y=p.getY(i),k=y/h;p.setX(i,p.getX(i)+bend*k*k*h);p.setZ(i,p.getZ(i)+twist*k*k*h)}g.computeVertexNormals();return g}
/* a rounded rectangle / trapezoid outline (lenses) */
function roundRect(w,h,r,top=1){const s=new T.Shape(),x=-w/2,y=-h/2,wt=w*top,xt=-wt/2;
  s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(xt+wt,y+h-r);s.quadraticCurveTo(xt+wt,y+h,xt+wt-r,y+h);
  s.lineTo(xt+r,y+h);s.quadraticCurveTo(xt,y+h,xt,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s}
function heartShape(s){const h=new T.Shape();h.moveTo(0,-s*.9);h.bezierCurveTo(-s*1.6,-s*.1,-s*1.1,s*1.05,0,s*.42);h.bezierCurveTo(s*1.1,s*1.05,s*1.6,-s*.1,0,-s*.9);return h}
function dropShape(w,h){const s=new T.Shape();s.moveTo(-w/2,h*.35);s.bezierCurveTo(-w/2,h*.62,w/2,h*.62,w/2,h*.3);s.bezierCurveTo(w/2,-h*.2,w*.18,-h*.52,-w*.05,-h*.5);s.bezierCurveTo(-w*.38,-h*.48,-w/2,-h*.1,-w/2,h*.35);return s}
const ring=(shape,inset)=>{const o=new T.Shape(shape.getPoints(48));const hole=new T.Path(shape.getPoints(48).map(p=>p.clone().multiplyScalar(inset)).reverse());o.holes.push(hole);return o};

/* ---------- glasses ---------- */
const EYE_Y=2.65,EYE_X=3.2,LENS_Z=6.35;
function glasses({shape,frame,lensMat,bridge='bar',arms=true,frameD=.32,inset=.84,tilt=0}){
  const g=new T.Group();
  for(const sd of [-1,1]){const sh=shape(sd);
    const fr=mesh(ext(ring(sh,inset),frameD,.07),frame);fr.position.set(sd*EYE_X,EYE_Y,LENS_Z);if(sd<0)fr.scale.x=-1;g.add(fr);
    const ln=mesh(new T.ShapeGeometry(new T.Shape(sh.getPoints(48).map(p=>p.clone().multiplyScalar(inset+.02)))),lensMat);ln.position.set(sd*EYE_X,EYE_Y,LENS_Z+frameD*.55);if(sd<0)ln.scale.x=-1;ln.renderOrder=3;g.add(ln);
    if(arms){const a=mesh(new T.BoxGeometry(.28,.38,9.6),frame,[sd*7.1,EYE_Y+.35,LENS_Z-4.6]);a.rotation.y=sd*.06;g.add(a)}}
  if(bridge==='bar')g.add(mesh(new T.CylinderGeometry(.16,.16,1.5,12),frame,[0,EYE_Y+.55,LENS_Z+.12],[0,0,PI/2]));
  else if(bridge==='double'){g.add(mesh(new T.TorusGeometry(.95,.09,8,24,PI),frame,[0,EYE_Y+.3,LENS_Z+.1]));g.add(mesh(new T.CylinderGeometry(.08,.08,3.4,8),frame,[0,EYE_Y+1.52,LENS_Z+.12],[0,0,PI/2]))}
  g.rotation.x=tilt;return g}
const wayfarer=()=>glasses({shape:()=>roundRect(4.3,3,.9,1.1),frame:gloss('#111114'),lensMat:lens('#1b1f2a',.86),frameD:.42});
const aviator=()=>glasses({shape:()=>dropShape(4.3,3.7),frame:gold(),lensMat:mat('avl',()=>new T.MeshPhysicalMaterial({map:canvasTex(64,128,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#3a2a18');g.addColorStop(1,'#d7a35c');x.fillStyle=g;x.fillRect(0,0,w,h)}),roughness:.03,metalness:.3,clearcoat:1,transparent:true,opacity:.78,depthWrite:false})),bridge:'double',frameD:.12,inset:.93});
const heartGl=()=>glasses({shape:()=>heartShape(1.85),frame:gloss('#ff2d55'),lensMat:lens('#ff7aa2',.55),frameD:.45,inset:.8});
const roundGl=()=>glasses({shape:()=>{const s=new T.Shape();s.absellipse(0,0,1.85,1.85,0,PI*2);return s},frame:gold(),lensMat:lens('#9bc6ff',.22),frameD:.1,inset:.93});
function visor(){const g=new T.Group();
  const band=mesh(new T.CylinderGeometry(9.2,9.2,2.3,64,1,true,-1.05,2.1),mat('visor',()=>new T.MeshPhysicalMaterial({color:'#081018',roughness:.05,metalness:.6,clearcoat:1,transparent:true,opacity:.92,side:T.DoubleSide})),[0,EYE_Y+.2,-2.6]);
  band.rotation.y=PI;g.add(band);
  for(const dy of [-1.2,1.2]){const l=mesh(new T.CylinderGeometry(9.32,9.32,.12,64,1,true,-1.05,2.1),glow('#28f6ff'),[0,EYE_Y+.2+dy,-2.6]);l.rotation.y=PI;g.add(l)}
  const sc=mesh(new T.CylinderGeometry(9.28,9.28,.08,64,1,true,-.7,1.4),glow('#ff3df2'),[0,EYE_Y+.2,-2.6]);sc.rotation.y=PI;sc.userData.scan=1;g.add(sc);
  const h=halo('#28f6ff',16);h.position.set(0,EYE_Y,7.2);h.material.opacity=.35;g.add(h);
  g.userData.tick=(e,t)=>{sc.position.y=EYE_Y+.2+Math.sin(t*3)*1.05};return g}

/* ---------- head wear ---------- */
function crown(){const g=new T.Group(),R=6.4,n=9;
  g.add(mesh(new T.CylinderGeometry(R,R*1.04,1.6,64,1,true),mat('goldS',()=>new T.MeshStandardMaterial({color:'#f4c45a',metalness:1,roughness:.22,side:T.DoubleSide}))));
  g.add(mesh(new T.TorusGeometry(R*1.04,.22,10,64),gold(),[0,-.8,0],[PI/2,0,0]),mesh(new T.TorusGeometry(R,.16,10,64),gold(),[0,.8,0],[PI/2,0,0]));
  const cols=['#ff2848','#2f7bff','#22d38a'];
  for(let i=0;i<n;i++){const a=i/n*PI*2,x=Math.sin(a)*R,z=Math.cos(a)*R;
    g.add(mesh(new T.ConeGeometry(.95,2.6,4),gold(),[x,2.05,z],[0,a+PI/4,0]));g.add(mesh(new T.SphereGeometry(.42,16,12),gold(),[x,3.45,z]));
    g.add(mesh(new T.OctahedronGeometry(.55,1),gem(cols[i%3]),[Math.sin(a)*(R+.15),0,Math.cos(a)*(R+.15)],[0,a,0],[1,1.3,.6]))}
  g.position.set(0,9.6,-2.1);g.scale.set(1,1,1.12);g.rotation.x=-.24;g.userData.tick=(e,t)=>{g.children.forEach(c=>{if(c.material&&c.material.emissiveIntensity!==undefined&&c.geometry.type==='OctahedronGeometry')c.material.emissiveIntensity=.18+Math.max(0,Math.sin(t*2.4))*.25})};return g}
function earPair(make,x,y,z,rz,rx=0){const g=new T.Group();for(const sd of [-1,1]){const e=make(sd);e.position.set(sd*x,y,z);e.rotation.set(rx,0,-sd*rz);g.add(e)}return g}
function catEar(furC,inC){return sd=>{const e=new T.Group();
  e.add(mesh(new T.ConeGeometry(2.3,4.4,24,1),fur(furC),[0,2.2,0],null,[1,1,.42]));
  e.add(mesh(new T.ConeGeometry(1.45,3.2,24,1),fur(inC),[0,1.85,.55],null,[1,1,.3]));return e}}
function bunnyEar(){return sd=>{const e=new T.Group();
  e.add(mesh(new T.CapsuleGeometry(1.25,6.6,8,20),fur('#f6f1ec'),[0,4.4,0],null,[1,1,.45]));
  e.add(mesh(new T.CapsuleGeometry(.72,5.4,8,20),fur('#ffb4c6'),[0,4.3,.42],null,[1,1,.25]));e.userData.flop=sd;return e}}
function dogEar(){return sd=>{const e=new T.Group();e.add(mesh(new T.CapsuleGeometry(1.9,4.6,8,20),fur('#6b4329'),[0,-3.4,0],null,[1,1,.42]));return e}}
function nose(c,s=1){return mesh(new T.SphereGeometry(1,28,20),gloss(c),[0,-.9,7.95],null,[1.25*s,.88*s,.95*s])}
function tongue(){const t=mesh(new T.CapsuleGeometry(1.1,1.9,8,20),mat('tongue',()=>new T.MeshPhysicalMaterial({color:'#ff6f8a',roughness:.35,clearcoat:.6})),[0,-6.2,5.3],[.45,0,0],[1.05,1,.4]);t.userData.jaw=1;return t}
function hatLathe(pts,m,curl=0,folds=0){const g=new T.LatheGeometry(pts.map(([x,y])=>new T.Vector2(x,y)),LITE?40:72);const p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=Math.hypot(x,z),a=Math.atan2(z,x);if(r>5.2){const k=Math.min(1,(r-5.2)/5.2);p.setY(i,y+curl*k*k*(x/r)**2+folds*(Math.cos(3*a+PI/2)*.5+.5)*k)}}
  g.computeVertexNormals();return mesh(g,m)}
function cowboy(){const leather=mat('leather',()=>new T.MeshStandardMaterial({color:'#8a5a31',roughness:.7,side:T.DoubleSide}));
  const h=hatLathe([[0,6.2],[3.6,6],[5.2,5.2],[5.7,1.2],[5.9,.25],[9.8,.05],[10.6,.55],[10.5,.7],[9.6,.35],[6,.6],[5.9,.65]],leather,2.4);
  const band=mesh(new T.CylinderGeometry(5.85,6.0,1.1,64,1,true),matte('#2b1a10'),[0,1.15,0]);
  const g=grp(h,band);g.position.set(0,8.6,-1.4);g.rotation.x=-.18;g.scale.setScalar(1.02);return g}
function pirate(){const black=mat('pblack',()=>new T.MeshStandardMaterial({color:'#17161a',roughness:.6,side:T.DoubleSide}));
  const h=hatLathe([[0,4.6],[3.4,4.4],[5.3,3.6],[5.7,.6],[6,.2],[10.2,.4],[10.4,1.2]],black,0,4.2);
  const trim=mesh(new T.TorusGeometry(10.25,.16,8,90),gold(),[0,0,0],[PI/2,0,0]);trim.scale.z=1;
  const g=grp(h,mesh(new T.CylinderGeometry(5.75,5.95,.9,64,1,true),gold(),[0,.9,0]));
  g.position.set(0,9.2,-1.5);g.rotation.x=-.16;
  const patch=mesh(new T.ShapeGeometry((()=>{const s=new T.Shape();s.absellipse(0,0,1.9,1.55,0,PI*2);return s})()),gloss('#0d0d10'),[EYE_X,EYE_Y,5.25],[0,.25,0]);
  const strap=mesh(new T.TorusGeometry(8.15,.13,6,80,PI*1.2),black,[0,EYE_Y+1.2,-1.6],[0,-PI*.1,-.35]);strap.rotation.x=PI/2-.05;
  return grp(g,patch,strap)}
function partyHat(){const tex=canvasTex(256,256,(x,w,h)=>{x.fillStyle='#ff4f8b';x.fillRect(0,0,w,h);const c=['#ffd23f','#3ec7ff','#7cf29a','#ffffff'];for(let i=0;i<14;i++){x.fillStyle=c[i%4];x.save();x.translate(w/2,h);x.rotate(-1+i*.15);x.fillRect(-6,-h*1.2,12,h*1.2);x.restore()}
  for(let i=0;i<40;i++){x.fillStyle=c[i%4];x.beginPath();x.arc(Math.random()*w,Math.random()*h,4+Math.random()*5,0,7);x.fill()}});
  const cone=mesh(new T.ConeGeometry(3.1,7.2,48,1,true),mat('party',()=>new T.MeshStandardMaterial({map:tex,roughness:.45,side:T.DoubleSide})),[0,3.6,0]);
  const pom=mesh(new T.IcosahedronGeometry(.95,2),fur('#ffe45c'),[0,7.4,0]);
  const g=grp(cone,pom,mesh(new T.TorusGeometry(3.05,.35,10,48),fur('#ffffff'),[0,.1,0],[PI/2,0,0]));g.position.set(2.2,9.8,-.6);g.rotation.set(-.15,0,-.32);
  g.userData.tick=(e,t)=>{pom.position.x=Math.sin(t*5)*.15};return g}
function headphones(){const g=new T.Group(),sh=matte('#1d1f26'),acc=gloss('#ff4f8b');
  g.add(mesh(new T.TorusGeometry(8.6,.6,14,72,PI),sh,[0,1.2,-2.2]));g.add(mesh(new T.TorusGeometry(8.6,.32,10,72,PI*.6),acc,[0,1.2,-2.2],[0,0,PI*.2]));
  for(const sd of [-1,1]){g.add(mesh(new T.CylinderGeometry(2.7,2.7,1.9,40),sh,[sd*8.55,.4,-2.3],[0,0,PI/2]));
    g.add(mesh(new T.TorusGeometry(2.25,.65,14,40),matte('#2c2f38'),[sd*7.6,.4,-2.3],[0,PI/2,0]));g.add(mesh(new T.CircleGeometry(1.7,40),acc,[sd*9.52,.4,-2.3],[0,sd*PI/2,0]))}
  return g}
function viking(){const steel=mat('steel',()=>new T.MeshStandardMaterial({color:'#9aa2ad',metalness:.9,roughness:.35,side:T.DoubleSide})),bone=mat('bone',()=>new T.MeshPhysicalMaterial({color:'#efe4cf',roughness:.4,clearcoat:.4}));
  const dome=mesh(new T.SphereGeometry(8.05,64,24,0,PI*2,0,PI*.5),steel,[0,3.6,-1.9],null,[1,1.05,1.08]);
  const band=mesh(new T.TorusGeometry(8.1,.5,10,72),mat('bronze',()=>new T.MeshStandardMaterial({color:'#b5763a',metalness:1,roughness:.3})),[0,3.7,-1.9],[PI/2,0,0],[1,1.08,1]);
  const ridge=mesh(new T.TorusGeometry(8.4,.35,8,64,PI),band.material,[0,3.7,-1.9],[0,PI/2,0]);
  const g=grp(dome,band,ridge);for(const sd of [-1,1]){const h=mesh(horn(1.15,6,-1.6*sd),bone,[sd*7.2,6.2,-1.6],[0,0,-sd*1.15]);g.add(h)}return g}
function devil(){const g=new T.Group(),red=mat('devil',()=>new T.MeshPhysicalMaterial({color:'#d4142c',roughness:.2,clearcoat:1,emissive:'#3a0006'}));
  for(const sd of [-1,1])g.add(mesh(horn(.95,3.8,.55*sd,-.3),red,[sd*3.6,9.6,1.2],[0,0,-sd*.32]));const h=halo('#ff2a3c',18);h.position.set(0,9,-3);h.material.opacity=.45;g.add(h);return g}
function dragon(){const g=new T.Group(),m=mat('dragon',()=>new T.MeshPhysicalMaterial({color:'#1f6b3a',roughness:.35,clearcoat:.6,metalness:.2}));
  for(const sd of [-1,1]){g.add(mesh(horn(1.05,5.6,-.9*sd,-1.4),m,[sd*3.8,9.2,.2],[-.4,0,-sd*.35]));g.add(mesh(horn(.55,2.4,-.4*sd,-.5),m,[sd*6.4,6.6,-1],[-.2,0,-sd*.9]))}return g}
function angel(){const g=new T.Group(),r=mesh(new T.TorusGeometry(4.4,.42,20,72),mat('halo',()=>new T.MeshStandardMaterial({color:'#ffe9a0',emissive:'#ffd24a',emissiveIntensity:1.4,metalness:.6,roughness:.25})),[0,15.2,-1.5],[PI/2-.3,0,0]);
  const h=halo('#fff1b8',16);h.position.set(0,15.2,-1.6);g.add(r,h);g.userData.tick=(e,t)=>{r.position.y=15.2+Math.sin(t*2)*.35;h.position.y=r.position.y;r.rotation.z=t*.4};return g}
function flowers(){const g=new T.Group(),R=7,n=13,cols=['#ff8fb8','#ffffff','#ffd166','#c79bff','#ff6b6b'];
  const pet=new T.SphereGeometry(.85,16,10),ctr=new T.SphereGeometry(.5,12,10),leaf=new T.ConeGeometry(.6,2.2,8);
  for(let i=0;i<n;i++){const a=i/n*PI*2,x=Math.sin(a)*R,z=Math.cos(a)*R*.95,f=new T.Group();const c=cols[i%cols.length];
    for(let k=0;k<5;k++){const b=k/5*PI*2;f.add(mesh(pet,matte(c),[Math.cos(b)*.85,Math.sin(b)*.85,0],null,[1,.62,.32]))}
    f.add(mesh(ctr,matte('#ffb703'),[0,0,.25]));f.position.set(x,Math.cos(a*2)*.4,z);f.lookAt(x*2,0,z*2);const s=.85+(i%3)*.18;f.scale.setScalar(s);g.add(f);
    const l=mesh(leaf,matte('#3fa34d'),[Math.sin(a+.24)*R,-.4,Math.cos(a+.24)*R*.95],[PI/2,0,-a],[1,1,.35]);g.add(l)}
  g.position.set(0,9.2,-1.6);g.rotation.x=-.28;return g}
function butterflies(){const g=new T.Group(),wings=['#ff7ac8','#7cc8ff','#ffd166','#b18cff'];const B=[];
  for(let i=0;i<5;i++){const tex=canvasTex(128,128,(x,w,h)=>{const c=wings[i%4];const gr=x.createRadialGradient(20,64,4,40,64,110);gr.addColorStop(0,'#ffffff');gr.addColorStop(.35,c);gr.addColorStop(1,'#1b1033');x.fillStyle=gr;
      x.beginPath();x.moveTo(8,64);x.bezierCurveTo(30,-20,140,0,110,58);x.bezierCurveTo(130,110,40,140,8,64);x.fill();x.fillStyle='rgba(255,255,255,.85)';for(const [a,b,r] of [[78,40,9],[92,72,7],[60,92,6]]){x.beginPath();x.arc(a,b,r,0,7);x.fill()}});
    const m=new T.MeshBasicMaterial({map:tex,transparent:true,side:T.DoubleSide,depthWrite:false,alphaTest:.05});
    const b=new T.Group(),L=mesh(new T.PlaneGeometry(2,2),m),Rw=mesh(new T.PlaneGeometry(2,2),m);L.geometry.translate(1,0,0);Rw.geometry=L.geometry;Rw.scale.x=-1;
    b.add(L,Rw,mesh(new T.CapsuleGeometry(.1,1.2,4,8),matte('#1b1033'),null,[0,0,PI/2]));b.userData={L,R:Rw,ph:i*1.3,sp:.5+i*.11,r:8.5+(i%3)*1.1,y:5+i*1.2};B.push(b);g.add(b)}
  g.userData.tick=(e,t)=>{for(const b of B){const u=b.userData,a=t*u.sp+u.ph;b.position.set(Math.sin(a)*u.r,u.y+Math.sin(t*1.7+u.ph)*1.1,Math.cos(a)*u.r-1.5);b.rotation.set(.3,a+PI/2,0);const f=Math.sin(t*14+u.ph)*1.1;u.L.rotation.y=f;u.R.rotation.y=-f}};return g}
function moustache(){const s=new T.Shape();s.moveTo(0,.2);s.bezierCurveTo(-1,.9,-2.6,.5,-3.6,1.3);s.bezierCurveTo(-3.2,.1,-2,-.6,-.6,-.3);s.bezierCurveTo(-.3,-.25,-.1,-.1,0,.05);
  s.bezierCurveTo(.1,-.1,.3,-.25,.6,-.3);s.bezierCurveTo(2,-.6,3.2,.1,3.6,1.3);s.bezierCurveTo(2.6,.5,1,.9,0,.2);
  const m=mesh(ext(s,.35,.15),mat('stache',()=>new T.MeshStandardMaterial({color:'#2a1a12',roughness:.75})),[0,-3.1,6.6]);
  const mono=grp(mesh(new T.TorusGeometry(1.75,.16,10,48),gold()),mesh(new T.CircleGeometry(1.7,40),lens('#cfe8ff',.25)));mono.position.set(-EYE_X,EYE_Y,LENS_Z+.2);
  const chain=mesh(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(-EYE_X-1.5,EYE_Y-.8,LENS_Z),new T.Vector3(-5.5,-2,5),new T.Vector3(-6.6,-6,2.5)]),24,.07,6),gold());
  const tophat=grp(mesh(new T.CylinderGeometry(4.6,4.9,6.4,48),gloss('#121216','h'),[0,3.2,0]),mesh(new T.CylinderGeometry(8.2,8.2,.3,64),gloss('#121216','h'),[0,.15,0]),mesh(new T.CylinderGeometry(4.95,4.95,1,48,1,true),matte('#7a1020'),[0,.8,0]));
  tophat.position.set(0,9.7,-1.6);tophat.rotation.set(-.15,0,.1);return grp(m,mono,chain,tophat)}
function catSet(){return grp(earPair(catEar('#f2a65a','#ffc6d3'),4.4,9.9,-1.2,.34),nose('#ff7f9e',.55))}
function bunnySet(){const e=earPair(bunnyEar(),2.4,11.6,-1.4,.12);const g=grp(e,nose('#ff9eb7',.5));
  g.userData.tick=(x,t)=>{e.children.forEach((c,i)=>{const sd=i?1:-1;c.rotation.z=-sd*(.12+Math.sin(t*2.2+i)*.04)-sd*x.brow*.25;c.rotation.x=-.08-x.brow*.3})};return g}
function dogSet(){const e=earPair(dogEar(),6.9,6.6,-1.5,-.35);const t=tongue();const g=grp(e,nose('#141414',1),t);
  g.userData.tick=(x,tt)=>{t.scale.y=Math.max(.01,Math.min(1,(x.jaw-.12)*2.6));t.visible=x.jaw>.14;e.children.forEach((c,i)=>{c.rotation.z=(i?1:-1)*(.35+Math.sin(tt*3+i)*.05)})};return g}

/* every 3D mask: what it is built from */
const BUILD={shades:wayfarer,aviator:()=>aviator(),hearts:heartGl,round:roundGl,cyber:visor,crown,cat:catSet,bunny:bunnySet,dog:dogSet,devil,dragon,angel,flowers,cowboy,pirate,party:partyHat,headphones,viking,butterflies,gentleman:moustache};

/* ---------- the head that hides what is behind it ---------- */
function occluder(){const pos=[],idx=[];const NV=468;
  for(let i=0;i<NV;i++)pos.push(G.CANONICAL[i*3],G.CANONICAL[i*3+1],G.CANONICAL[i*3+2]-.35);for(const t of G.FACES)idx.push(t);
  const base=pos.length/3,SEG=24,RING=14,c=[0,1.4,-3.3],rad=[7.5,10.6,8.7];
  for(let a=0;a<=RING;a++)for(let b=0;b<=SEG;b++){const th=a/RING*PI,ph=b/SEG*PI*2;pos.push(c[0]+rad[0]*Math.sin(th)*Math.cos(ph),c[1]+rad[1]*Math.cos(th),c[2]+rad[2]*Math.sin(th)*Math.sin(ph))}
  for(let a=0;a<RING;a++)for(let b=0;b<SEG;b++){const i=base+a*(SEG+1)+b;idx.push(i,i+SEG+1,i+1,i+1,i+SEG+1,i+SEG+2)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
  const m=new T.Mesh(g,new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide}));m.renderOrder=-1;return m}
/* the neck: keeps the bottom of long ears and hair from floating in front of the shoulders */
const neck=()=>{const m=new T.Mesh(new T.CylinderGeometry(5,5.6,14,24),new T.MeshBasicMaterial({colorWrite:false}));m.position.set(0,-12,-3.5);m.renderOrder=-1;return m};

class AR{
  constructor(){
    this.canvas=document.createElement('canvas');
    const r=this.r=new T.WebGLRenderer({canvas:this.canvas,alpha:true,antialias:!LITE,premultipliedAlpha:false,powerPreference:'high-performance'});
    r.setClearColor(0,0);r.outputColorSpace=T.SRGBColorSpace;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.05;r.setPixelRatio(1);
    this.scene=new T.Scene();this.cam=new T.PerspectiveCamera(63,1,1,400);
    const pm=new T.PMREMGenerator(r);this.scene.environment=pm.fromScene(new RoomEnvironment(),.04).texture;pm.dispose();
    this.key=new T.DirectionalLight('#ffffff',1.6);this.key.position.set(.4,.9,1);this.scene.add(this.key,new T.HemisphereLight('#ffffff','#5a4a40',.55));
    this.head=new T.Group();this.head.matrixAutoUpdate=false;this.scene.add(this.head);
    this.head.add(occluder(),neck());this.cur=null;this.cache=new Map();this.t=0;this.w=0;this.h=0;
  }
  set(id){if(this.id===id)return;this.id=id;if(this.cur){this.head.remove(this.cur);this.cur=null}
    const b=BUILD[id];if(!b)return;let o=this.cache.get(id);if(!o){o=b();this.cache.set(id,o)}this.cur=o;this.head.add(o);
    o.userData.born=this.t}
  /* mat: the head pose; e: {jaw, smile, blinkL, blinkR, pucker, brow}; light: 0..1 brightness of the camera picture */
  render(W,H,mat,e,dt,light){
    this.t+=dt;if(this.w!==W||this.h!==H){this.w=W;this.h=H;this.r.setSize(W,H,false);this.cam.aspect=W/H;this.cam.updateProjectionMatrix()}
    this.head.matrix.fromArray(mat);this.head.matrixWorldNeedsUpdate=true;
    if(light!=null){const k=.55+light*.9;this.key.intensity=1.6*k;this.r.toneMappingExposure=.85+light*.4}
    const o=this.cur;if(o){if(o.userData.tick)o.userData.tick(e,this.t);
      /* a new mask drops onto the head with a little bounce */
      const age=this.t-(o.userData.born||0);if(age<.6){const k=age/.6,s=1-Math.pow(1-k,3);o.position.y=(o.userData.y0??(o.userData.y0=o.position.y))+(1-s)*4;o.scale.copy(o.userData.s0||(o.userData.s0=o.scale.clone())).multiplyScalar(.6+.4*s+Math.sin(k*PI)*.08)}
      else if(o.userData.y0!=null){o.position.y=o.userData.y0;o.scale.copy(o.userData.s0);o.userData.y0=null}}
    this.r.render(this.scene,this.cam);return this.canvas}
  clear(){this.r.clear()}
  dispose(){this.cache.forEach(o=>o.traverse(x=>{if(x.geometry)x.geometry.dispose()}));MAT.forEach(m=>{if(m.dispose)m.dispose();if(m.map)m.map.dispose()});MAT.clear();this.r.dispose();try{this.r.forceContextLoss()}catch(e){}}
}
window.FXAR={create:()=>new AR(),has:id=>!!BUILD[id],build:id=>BUILD[id]&&BUILD[id]()};
