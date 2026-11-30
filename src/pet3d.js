/* Manasenger — «Серийчик» in real 3D (three.js).
   Built from code, no model file: a soft round creature with a living flame on its head.
   PBR materials (gloss, clay, plush fur, glass, toon, neon, metal, Pro: holo and velvet), soft studio light,
   spring physics (squash on tap, jiggle, the flame and clothes lag behind), emotions, poses and backgrounds.
   Build: npm run build:pet  →  public/pet3d.js (one small file, loaded only when the pet is opened).
   window.PET3D.mount(el, look) → {set(look), react(kind), destroy()} ; returns null without WebGL. */
import * as T from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

const PAL=()=>(window.PET&&window.PET.COLORS)||{ember:{body:'#ff9d4d',belly:'#ffd8a8',flame:['#ffe066','#ff6b3d']}};
const C=h=>new T.Color(h);
const mixc=(a,b,t)=>C(a).lerp(C(b),t);
const lt=(h,t)=>mixc(h,'#ffffff',t),dk=(h,t)=>mixc(h,'#000000',t);

/* ---------- the things it can wear (the names are shown in the editor) ---------- */
export const HAIR={none:{n:'Без причёски'},tuft:{n:'Хохолок'},curls:{n:'Кудряшки'},mohawk:{n:'Ирокез'},pigtails:{n:'Хвостики'},bangs:{n:'Чёлка'},bun:{n:'Пучок',need:7},afro:{n:'Афро',need:14}};
export const TOP={none:{n:'Без верха'},tee:{n:'Футболка'},hoodie:{n:'Худи'},sweater:{n:'Свитер'},jacket:{n:'Куртка',need:7},vest:{n:'Жилет'},cape:{n:'Плащ героя',need:14},tux:{n:'Смокинг',pro:1}};
export const BOTTOM={none:{n:'Без низа'},shorts:{n:'Шорты'},skirt:{n:'Юбка'},jeans:{n:'Джинсы'},tutu:{n:'Пачка',need:7},kilt:{n:'Килт',need:14}};
export const SHOES={none:{n:'Босиком'},sneakers:{n:'Кеды'},boots:{n:'Сапожки'},slippers:{n:'Тапочки'},rollers:{n:'Ролики',need:14},gold:{n:'Золотые',pro:1}};
export const POSE={idle:{n:'Спокойно'},wave:{n:'Машет'},dance:{n:'Танцует'},jump:{n:'Прыгает'},cool:{n:'Крутой'},hug:{n:'Обнимашки'},sleep:{n:'Спит'}};
export const BG={none:{n:'Прозрачный'},studio:{n:'Студия'},sunset:{n:'Закат'},meadow:{n:'Поляна'},night:{n:'Ночь'},space:{n:'Космос',need:7},party:{n:'Вечеринка',need:14},aurora:{n:'Сияние',pro:1}};
const CLOTH={tee:'#f4f6fb',hoodie:'#6b7894',sweater:'#d8444f',jacket:'#2f3a55',vest:'#e7b04a',cape:'#d42a3c',tux:'#14161d',
  shorts:'#3d6fd6',skirt:'#ff6fae',jeans:'#3a5c9a',tutu:'#ffb6d9',kilt:'#2f7d4f'};

function webgl(){try{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){return false}}

/* soft noise for fur and clay (made once) */
let NOISE=null;
function noiseTex(){if(NOISE)return NOISE;const s=256,c=document.createElement('canvas');c.width=c.height=s;const g=c.getContext('2d'),d=g.createImageData(s,s);
  for(let i=0;i<s*s;i++){const v=Math.random()*255;d.data[i*4]=d.data[i*4+1]=d.data[i*4+2]=v;d.data[i*4+3]=255}g.putImageData(d,0,0);
  NOISE=new T.CanvasTexture(c);NOISE.wrapS=NOISE.wrapT=T.RepeatWrapping;NOISE.repeat.set(6,6);return NOISE}
function gradTex(stops,h=256){const c=document.createElement('canvas');c.width=2;c.height=h;const g=c.getContext('2d'),gr=g.createLinearGradient(0,0,0,h);
  stops.forEach(([o,col])=>gr.addColorStop(o,col));g.fillStyle=gr;g.fillRect(0,0,2,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t}
let TOON=null;
function toonMap(){if(TOON)return TOON;const d=new Uint8Array([90,170,255]);TOON=new T.DataTexture(d,3,1,T.RedFormat);TOON.minFilter=TOON.magFilter=T.NearestFilter;TOON.needsUpdate=true;return TOON}

/* the body material for a style */
function bodyMat(style,col){
  const b=C(col.body),fl=C(col.flame[1]);
  switch(style){
    case 'clay':return new T.MeshStandardMaterial({color:b,roughness:.92,metalness:0,bumpMap:noiseTex(),bumpScale:.6});
    case 'plush':return new T.MeshPhysicalMaterial({color:b,roughness:1,sheen:1,sheenRoughness:.45,sheenColor:lt(col.body,.55)});
    case 'velvet':return new T.MeshPhysicalMaterial({color:dk(col.body,.08),roughness:.9,sheen:1,sheenRoughness:.25,sheenColor:lt(col.flame[0],.3)});
    case 'glass':return new T.MeshPhysicalMaterial({color:lt(col.body,.25),roughness:.06,transmission:.92,thickness:1.1,ior:1.35,clearcoat:1,attenuationColor:b,attenuationDistance:1.6});
    case 'toon':return new T.MeshToonMaterial({color:b,gradientMap:toonMap()});
    case 'neon':return new T.MeshStandardMaterial({color:dk(col.body,.75),roughness:.35,emissive:fl,emissiveIntensity:.35});
    case 'metal':return new T.MeshPhysicalMaterial({color:lt(col.body,.1),metalness:1,roughness:.22,clearcoat:.6});
    case 'holo':return new T.MeshPhysicalMaterial({color:lt(col.body,.35),roughness:.18,metalness:.2,iridescence:1,iridescenceIOR:1.6,iridescenceThicknessRange:[150,900],clearcoat:1});
    default:return new T.MeshPhysicalMaterial({color:b,roughness:.32,clearcoat:1,clearcoatRoughness:.12,sheen:.3,sheenColor:lt(col.body,.4)});
  }
}
const std=(c,o)=>new T.MeshStandardMaterial(Object.assign({color:C(c),roughness:.55},o||{}));
const glossy=(c,o)=>new T.MeshPhysicalMaterial(Object.assign({color:C(c),roughness:.25,clearcoat:1},o||{}));
const gold=()=>new T.MeshPhysicalMaterial({color:C('#ffcf4a'),metalness:1,roughness:.2});
const glow=c=>new T.MeshBasicMaterial({color:C(c),toneMapped:false});

/* a few shapes made once */
const G={};
function geo(k){if(G[k])return G[k];let g;
  switch(k){
    case 'sph':g=new T.SphereGeometry(1,64,48);break;
    case 'sphL':g=new T.SphereGeometry(1,24,16);break;
    case 'drop':{const p=[];for(let i=0;i<=24;i++){const t=i/24,y=t*2.2-1,r=Math.sin(Math.PI*t)*(1-t*.55)*.95;p.push(new T.Vector2(Math.max(.001,r),y))}g=new T.LatheGeometry(p,32);break}
    case 'egg':{const p=[];for(let i=0;i<=40;i++){const t=i/40,a=Math.PI*t,y=-Math.cos(a)*1.25,r=Math.sin(a)*(1-.18*(y/1.25+1)/2)*.98;p.push(new T.Vector2(Math.max(.001,r),y))}g=new T.LatheGeometry(p,48);break}
    case 'cone':g=new T.ConeGeometry(1,1,32);break;
    case 'cyl':g=new T.CylinderGeometry(1,1,1,40);break;
    case 'tor':g=new T.TorusGeometry(1,.12,16,48);break;
    case 'arc':g=new T.TorusGeometry(1,.16,12,24,Math.PI);break;
    case 'heart':{const s=new T.Shape();s.moveTo(0,-.6);s.bezierCurveTo(-1.1,.1,-.6,.9,0,.45);s.bezierCurveTo(.6,.9,1.1,.1,0,-.6);g=new T.ExtrudeGeometry(s,{depth:.25,bevelEnabled:true,bevelSize:.08,bevelThickness:.08,bevelSegments:3});g.center();break}
    case 'star':{const s=new T.Shape();for(let i=0;i<10;i++){const a=i/10*Math.PI*2-Math.PI/2,r=i%2?.42:1;i?s.lineTo(Math.cos(a)*r,Math.sin(a)*r):s.moveTo(Math.cos(a)*r,Math.sin(a)*r)}g=new T.ExtrudeGeometry(s,{depth:.25,bevelEnabled:true,bevelSize:.06,bevelThickness:.06,bevelSegments:2});g.center();break}
    case 'band':g=new T.SphereGeometry(1,64,20,0,Math.PI*2,Math.PI*.565,Math.PI*.165);break; /* a top: from the collar (below the mouth) to the waist */
    case 'low':g=new T.SphereGeometry(1,64,16,0,Math.PI*2,Math.PI*.69,Math.PI*.29);break;  /* trousers: from just above the waist down, tucked under the top */
    case 'cap':g=new T.SphereGeometry(1,48,16,0,Math.PI*2,0,Math.PI*.5);break;
  }return G[k]=g}
const mesh=(g,m,p,s,r)=>{const o=new T.Mesh(typeof g==='string'?geo(g):g,m);if(p)o.position.set(...p);if(s!=null)Array.isArray(s)?o.scale.set(...s):o.scale.setScalar(s);if(r)o.rotation.set(...r);o.castShadow=true;return o};
const grp=(...k)=>{const g=new T.Group();k.forEach(x=>x&&g.add(x));return g};

/* ---------- accessories ---------- */
function hat(k,col){
  const R=std('#ff4f6b');
  switch(k){
    case 'cap':return grp(mesh('cap',R,[0,.72,0],[.66,.5,.66]),mesh('cyl',std('#e23b55'),[0,.74,.5],[.42,.03,.36]),mesh('sphL',std('#ffd0d8'),[0,1.08,0],.06));
    case 'beanie':return grp(mesh('cap',std('#5b8fd0',{roughness:.95}),[0,.7,0],[.7,.62,.7]),mesh('tor',std('#e9eef7',{roughness:1}),[0,.74,0],[.68,.68,.9],[Math.PI/2,0,0]),mesh('sphL',std('#e9eef7',{roughness:1}),[0,1.36,0],.16));
    case 'bow':return grp(mesh('cone',glossy('#ff5d9e'),[.5,.86,.2],[.16,.34,.16],[0,0,Math.PI/2]),mesh('cone',glossy('#ff5d9e'),[.18,.86,.2],[.16,.34,.16],[0,0,-Math.PI/2]),mesh('sphL',glossy('#e03a80'),[.34,.86,.2],.1));
    case 'flower':{const g=grp(mesh('sphL',std('#ffc94a'),[0,0,0],.09));for(let i=0;i<5;i++){const a=i/5*Math.PI*2;g.add(mesh('sphL',std('#ffffff'),[Math.cos(a)*.14,Math.sin(a)*.14,0],[.11,.08,.05]))}g.position.set(.48,.78,.42);g.rotation.y=.5;return g}
    case 'cat':{const m=bodyMat('gloss',col),p=std('#ff9fb8');return grp(mesh('cone',m,[-.45,.95,0],[.24,.5,.18],[0,0,.35]),mesh('cone',m,[.45,.95,0],[.24,.5,.18],[0,0,-.35]),mesh('cone',p,[-.43,.93,.07],[.13,.32,.08],[0,0,.35]),mesh('cone',p,[.43,.93,.07],[.13,.32,.08],[0,0,-.35]))}
    case 'party':return grp(mesh('cone',glossy('#5bd1ff'),[0,1.2,0],[.34,.75,.34]),mesh('tor',glossy('#ffffff'),[0,.98,0],[.25,.25,.5],[Math.PI/2,0,0]),mesh('sphL',glossy('#ffd04a'),[0,1.6,0],.1));
    case 'santa':return grp(mesh('cone',std('#e2333f',{roughness:.9}),[.12,1.12,0],[.52,.85,.52],[0,0,-.45]),mesh('tor',std('#ffffff',{roughness:1}),[0,.76,0],[.62,.62,1.1],[Math.PI/2,0,0]),mesh('sphL',std('#ffffff',{roughness:1}),[.5,1.38,0],.14));
    case 'headphones':return grp(mesh('arc',std('#2f3646'),[0,.25,0],[.98,.98,.6]),mesh('cyl',glossy('#ff5d6b'),[-.98,.2,0],[.2,.14,.2],[0,0,Math.PI/2]),mesh('cyl',glossy('#ff5d6b'),[.98,.2,0],[.2,.14,.2],[0,0,Math.PI/2]));
    case 'witch':return grp(mesh('cyl',std('#46307c'),[0,.78,0],[.95,.03,.95]),mesh('cone',std('#5a3d9a'),[0,1.32,0],[.5,1.05,.5]),mesh('cyl',gold(),[0,.88,0],[.47,.08,.47]));
    case 'halo':{const h=mesh('tor',glow('#ffe27a'),[0,1.3,0],[.42,.42,.6],[Math.PI/2,0,0]);h.userData.float=1;return grp(h)}
    case 'tophat':return grp(mesh('cyl',std('#1d2230',{roughness:.4}),[0,.78,0],[.72,.03,.72]),mesh('cyl',std('#1d2230',{roughness:.4}),[0,1.08,0],[.42,.6,.42]),mesh('cyl',std('#e23b55'),[0,.86,0],[.43,.1,.43]));
    case 'horns':return grp(mesh('cone',glossy('#e23b55'),[-.42,.95,0],[.13,.42,.13],[0,0,.5]),mesh('cone',glossy('#e23b55'),[.42,.95,0],[.13,.42,.13],[0,0,-.5]));
    case 'crown':{const g=grp(mesh('cyl',gold(),[0,.86,0],[.46,.16,.46]));for(let i=0;i<5;i++){const a=i/5*Math.PI*2;g.add(mesh('cone',gold(),[Math.sin(a)*.42,1.04,Math.cos(a)*.42],[.1,.24,.1]))}
      g.add(mesh('sphL',glossy('#2f8cff'),[0,.88,.46],.07),mesh('sphL',glossy('#e23b5a'),[.32,.88,.33],.05),mesh('sphL',glossy('#e23b5a'),[-.32,.88,.33],.05));return g}
  }return null;
}
function glasses(k){
  const F=std('#2f3646',{roughness:.3}),L=new T.MeshPhysicalMaterial({color:C('#ffffff'),transmission:.85,roughness:.05,thickness:.1,transparent:true,opacity:.6});
  const pair=(m,f)=>grp(f(-.33),f(.33),mesh('cyl',F,[0,.14,.95],[.03,.16,.03],[0,0,Math.PI/2]));
  switch(k){
    case 'round':return pair(F,x=>grp(mesh('tor',F,[x,.13,.94],.2),mesh('cyl',L,[x,.13,.93],[.19,.01,.19],[Math.PI/2,0,0])));
    case 'nerd':return pair(F,x=>grp(mesh(new T.TorusGeometry(1,.12,8,4),F,[x,.13,.94],[.24,.2,.24],[0,0,Math.PI/4])));
    case 'sun':return pair(F,x=>mesh('sphL',std('#0e1016',{roughness:.05,metalness:.6}),[x,.12,.93],[.22,.17,.06]));
    case 'hearts':return grp(mesh('heart',glossy('#ff3b78'),[-.33,.12,.96],.2),mesh('heart',glossy('#ff3b78'),[.33,.12,.96],.2));
    case 'mask':return grp(mesh(new T.CylinderGeometry(1,1,1,48,1,true,-.95,1.9),std('#20242f',{side:T.DoubleSide}),[0,.13,0],[1.005,.24,1.005]));
    case 'star':return grp(mesh('star',gold(),[-.33,.13,.96],.2),mesh('star',gold(),[.33,.13,.96],.2));
    case 'monocle':return grp(mesh('tor',gold(),[.33,.13,.95],.2));
    case 'visor':return grp(mesh(new T.CylinderGeometry(1,1,1,48,1,true,-1.1,2.2),new T.MeshPhysicalMaterial({color:C('#38e1ff'),emissive:C('#16a6c9'),emissiveIntensity:.6,transparent:true,opacity:.8,roughness:.1,side:T.DoubleSide}),[0,.13,0],[1.03,.26,1.03]));
  }return null;
}
/* the surface of the body at a height y, scaled by k (1 — the body, 1.06 — over a top): the front z and the side x */
const zAt=(y,k=1)=>k*.96*Math.sqrt(Math.max(0,1-(y/.94)**2)),xAt=(y,k=1)=>k*Math.sqrt(Math.max(0,1-(y/.94)**2));
const COLLAR=-.24;
function neck(k){
  /* necklaces lie on the collar line — below the mouth, above the top — and hang over the clothes */
  const zf=y=>zAt(y,1.075)+.025;
  const ring=(m,y=COLLAR,tube=1)=>mesh(new T.TorusGeometry(xAt(y,1.075),.06*tube,12,64),m,[0,y,0],[1,1,zAt(y,1.075)/xAt(y,1.075)],[Math.PI/2,0,0]);
  switch(k){
    case 'scarf':return grp(ring(std('#e23b55',{roughness:1}),COLLAR-.02,1.5),mesh(new T.BoxGeometry(.2,.42,.07),std('#c9213d',{roughness:1}),[.34,-.47,zf(-.47)+.04],1,[-.25,0,.18]),
      mesh(new T.BoxGeometry(.21,.05,.075),std('#ffffff',{roughness:1}),[.38,-.66,zf(-.66)+.08],1,[-.25,0,.18]));
    case 'bowtie':return grp(mesh('cone',std('#2f3646'),[-.12,-.3,zf(-.3)],[.11,.2,.07],[0,0,-Math.PI/2]),mesh('cone',std('#2f3646'),[.12,-.3,zf(-.3)],[.11,.2,.07],[0,0,Math.PI/2]),mesh('sphL',std('#1d2230'),[0,-.3,zf(-.3)+.02],.055));
    case 'tie':return grp(mesh('sphL',glossy('#1f6fd8'),[0,-.3,zf(-.3)],[.09,.065,.05]),mesh(new T.BoxGeometry(.14,.36,.035),glossy('#2f8cff'),[0,-.5,zf(-.5)+.02],1,[-.45,0,0]),
      mesh('cone',glossy('#2f8cff'),[0,-.7,zf(-.7)+.1],[.07,.08,.018],[Math.PI-.45,0,0]));
    case 'bell':return grp(ring(std('#e23b55'),COLLAR,1.1),mesh('sphL',gold(),[0,-.36,zf(-.36)+.05],.11),mesh('sphL',std('#1d2230'),[0,-.42,zf(-.42)+.12],.03));
    case 'beads':{const g=grp(),cs=['#ff5d9e','#ffd04a','#5bd1ff'],r=xAt(COLLAR,1.075)+.02,rz=zAt(COLLAR,1.075)+.02;
      for(let i=0;i<17;i++){const a=-Math.PI*.55+i/16*Math.PI*1.1;g.add(mesh('sphL',glossy(cs[i%3]),[Math.sin(a)*r,COLLAR-.04-Math.cos(a)*.08,Math.cos(a)*rz],.06))}return g}
    case 'locket':return grp(ring(std('#c0c6d4',{metalness:1,roughness:.3}),COLLAR,.35),mesh('cyl',std('#c0c6d4',{metalness:1,roughness:.3}),[0,-.33,zf(-.33)+.02],[.012,.12,.012]),mesh('heart',glossy('#ff3b78'),[0,-.42,zf(-.42)+.05],.1));
    case 'bandana':return grp(mesh('cone',std('#2f8cff',{roughness:.9}),[0,-.37,zf(-.37)],[.42,.28,.08],[Math.PI-.3,0,0]),ring(std('#2f8cff',{roughness:.9}),COLLAR,1.2));
    case 'chain':return grp(ring(gold(),COLLAR,.7),mesh('sphL',gold(),[0,-.32,zf(-.32)+.03],.05));
    case 'medal':return grp(mesh('cone',std('#2f8cff'),[-.07,-.33,zf(-.33)],[.07,.18,.02],[Math.PI,0,.35]),mesh('cone',std('#e23b55'),[.07,-.33,zf(-.33)],[.07,.18,.02],[Math.PI,0,-.35]),
      ring(std('#2f8cff'),COLLAR,.6),mesh('cyl',gold(),[0,-.47,zf(-.47)+.03],[.12,.035,.12],[Math.PI/2-.35,0,0]));
  }return null;
}
function hair(k,col){
  const H=std(dk(col.body,.42).getStyle(),{roughness:.7});
  switch(k){
    case 'tuft':return grp(mesh('cone',H,[0,.98,.1],[.1,.32,.1],[.3,0,0]),mesh('cone',H,[-.12,.95,.12],[.08,.26,.08],[.3,0,.4]),mesh('cone',H,[.12,.95,.12],[.08,.26,.08],[.3,0,-.4]));
    case 'curls':{const g=grp();for(let i=0;i<14;i++){const a=i/14*Math.PI*2,r=.42+(i%2)*.14;g.add(mesh('sphL',H,[Math.cos(a)*r,.86+(i%3)*.04,Math.sin(a)*r*.8],.17))}return g}
    case 'mohawk':{const g=grp();for(let i=0;i<6;i++){const a=-.5+i/5*1.4;g.add(mesh('cone',glossy('#ff3b78'),[0,Math.cos(a)*.92,Math.sin(a)*.92],[.09,.32,.06],[a,0,0]))}return g}
    case 'pigtails':return grp(mesh('sphL',H,[-.96,.46,0],.22),mesh('sphL',H,[.96,.46,0],.22),mesh('tor',glossy('#ff5d9e'),[-.78,.5,0],.08,[0,Math.PI/2,0]),mesh('tor',glossy('#ff5d9e'),[.78,.5,0],.08,[0,Math.PI/2,0]),mesh('cap',H,[0,.38,0],[1.0,.64,1.0]));
    case 'bangs':return grp(mesh(new T.SphereGeometry(1,48,16,Math.PI*.08,Math.PI*.84,0,Math.PI*.36),H,[0,.04,0],[1.04,1,1.06]));
    case 'bun':return grp(mesh('cap',H,[0,.38,0],[1.0,.64,1.0]),mesh('sphL',H,[0,1.02,-.1],.26));
    case 'afro':return grp(mesh('sphL',std(dk(col.body,.55).getStyle(),{roughness:1,bumpMap:noiseTex(),bumpScale:1.5}),[0,.62,-.08],[1.15,.85,1.1]));
  }return null;
}
/* clothes keep the shape of the body (the same ×.94 height), a little bigger: the top over the trousers */
const TOP_S=[1.065,.94*1.065,.96*1.065],LOW_S=[1.045,.94*1.045,.96*1.045];
function top(k){if(!CLOTH[k])return null;const shiny=k==='jacket'||k==='tux',m=std(CLOTH[k],{roughness:shiny?.4:.95,sheen:0});
  const g=grp(mesh('band',m,[0,0,0],TOP_S));
  const zt=y=>zAt(y,1.065)+.012;
  /* a soft rim at the collar and at the waist */
  const rim=(y,mat,tube=.035)=>mesh(new T.TorusGeometry(xAt(y,1.065),tube,10,64),mat||m,[0,y,0],[1,1,zAt(y,1.065)/xAt(y,1.065)],[Math.PI/2,0,0]);
  if(k!=='cape'&&k!=='vest')g.add(rim(-.2,null,.04),rim(-.645,null,.03));
  if(k==='tee')g.add(mesh(new T.CircleGeometry(.09,24),std('#ffffff',{roughness:1}),[.32,-.42,zt(-.42)],1,[-.42,.32,0]));
  if(k==='hoodie')g.add(mesh('tor',m,[0,-.12,-.62],[.62,.42,.55],[1.25,0,0]),
    mesh('cyl',std('#e9eef7'),[-.11,-.34,zt(-.34)+.01],[.016,.22,.016]),mesh('cyl',std('#e9eef7'),[.11,-.34,zt(-.34)+.01],[.016,.22,.016]),
    mesh(new T.BoxGeometry(.6,.2,.04),std(CLOTH.hoodie,{roughness:1}),[0,-.55,zt(-.55)],1,[-.62,0,0]));
  if(k==='sweater')for(const y of [-.36,-.5])g.add(rim(y,std('#ffffff',{roughness:1}),.028));
  if(k==='jacket'){const lap=std(dk(CLOTH.jacket,.25).getStyle(),{roughness:.4});
    g.add(mesh(new T.BoxGeometry(.1,.3,.02),lap,[-.13,-.33,zt(-.33)+.01],1,[-.35,0,-.35]),mesh(new T.BoxGeometry(.1,.3,.02),lap,[.13,-.33,zt(-.33)+.01],1,[-.35,0,.35]),
      mesh('sphL',gold(),[0,-.47,zt(-.47)+.01],.035),mesh('sphL',gold(),[0,-.58,zt(-.58)+.01],.035),
      mesh(new T.BoxGeometry(.2,.03,.02),lap,[-.4,-.55,zt(-.55)-.03],1,[-.6,-.4,0]),mesh(new T.BoxGeometry(.2,.03,.02),lap,[.4,-.55,zt(-.55)-.03],1,[-.6,.4,0]))}
  if(k==='vest'){g.children[0].material=std(CLOTH.vest,{roughness:.9,side:T.DoubleSide});g.add(rim(-.2,std('#2f3646'),.03),mesh('sphL',std('#2f3646'),[0,-.4,zt(-.4)],.035),mesh('sphL',std('#2f3646'),[0,-.55,zt(-.55)],.035))}
  if(k==='cape'){g.remove(g.children[0]);const cp=mesh(new T.CylinderGeometry(.92,1.3,1.25,40,1,true,Math.PI*.6,Math.PI*.8),std(CLOTH.cape,{side:T.DoubleSide,roughness:.8}),[0,-.48,-.06]);cp.userData.cape=1;
    g.add(cp,mesh(new T.TorusGeometry(xAt(-.2,1.04),.04,10,64),gold(),[0,-.2,0],[1,1,.95],[Math.PI/2,0,0]),mesh('sphL',gold(),[-.42,-.24,zAt(-.24,1.04)],.06),mesh('sphL',gold(),[.42,-.24,zAt(-.24,1.04)],.06))}
  if(k==='tux'){const w=std('#ffffff',{roughness:.6});g.add(mesh('cone',w,[0,-.4,zt(-.4)-.005],[.2,.4,.03],[Math.PI-.38,0,0]),
      mesh(new T.BoxGeometry(.09,.3,.02),std('#11131a',{roughness:.3}),[-.15,-.36,zt(-.36)+.012],1,[-.38,0,-.38]),mesh(new T.BoxGeometry(.09,.3,.02),std('#11131a',{roughness:.3}),[.15,-.36,zt(-.36)+.012],1,[-.38,0,.38]),
      mesh('sphL',std('#11131a'),[0,-.45,zt(-.45)+.02],.025),mesh('sphL',std('#11131a'),[0,-.53,zt(-.53)+.02],.025))}
  return g}
function bottom(k){if(!CLOTH[k])return null;const m=std(CLOTH[k],{roughness:.9});
  if(k==='skirt'||k==='tutu'||k==='kilt'){const y0=-.6,top=xAt(y0,1.03),s=mesh(new T.CylinderGeometry(top,k==='tutu'?1.3:1.06,.26,48,1,true),k==='tutu'?new T.MeshStandardMaterial({color:C(CLOTH.tutu),roughness:1,transparent:true,opacity:.88,side:T.DoubleSide}):std(CLOTH[k],{roughness:.9,side:T.DoubleSide}),[0,y0-.13,0]);
    s.userData.skirt=1;const g=grp(s,mesh(new T.TorusGeometry(top,.035,10,64),std(dk(CLOTH[k],.2).getStyle()),[0,y0,0],[1,1,.96],[Math.PI/2,0,0]));
    if(k==='kilt')for(let i=0;i<10;i++){const a=i/10*Math.PI*2;g.add(mesh('cyl',std('#1d4d31'),[Math.sin(a)*.99,y0-.13,Math.cos(a)*.96],[.012,.26,.012]))}return g}
  const g=grp(mesh('low',m,[0,0,0],LOW_S));
  if(k==='jeans'||k==='shorts'){const y=-.6,belt=mesh(new T.TorusGeometry(xAt(y,1.05),.03,10,64),std(k==='jeans'?'#4a2f1c':'#2f3646',{roughness:.5}),[0,y,0],[1,1,zAt(y,1.05)/xAt(y,1.05)],[Math.PI/2,0,0]);
    g.add(belt);if(k==='jeans')g.add(mesh(new T.BoxGeometry(.1,.07,.03),gold(),[0,y,zAt(y,1.05)+.02]),mesh('cyl',std('#c9a25a'),[0,-.75,zAt(-.75,1.05)+.005],[.008,.2,.008],[-.6,0,0]))}
  return g}

/* ---------- backgrounds ---------- */
function background(k,scene){
  const pts=(n,col,spread,size)=>{const g=new T.BufferGeometry(),a=new Float32Array(n*3);for(let i=0;i<n;i++){a[i*3]=(Math.random()-.5)*spread;a[i*3+1]=(Math.random()-.3)*spread*.6;a[i*3+2]=-3-Math.random()*6}g.setAttribute('position',new T.BufferAttribute(a,3));
    const p=new T.Points(g,new T.PointsMaterial({color:C(col),size,sizeAttenuation:true,transparent:true,opacity:.9,depthWrite:false}));p.userData.tw=1;return p};
  const floor=(c,o=1)=>{const f=new T.Mesh(new T.CircleGeometry(3.2,64),new T.MeshStandardMaterial({color:C(c),roughness:.9,transparent:o<1,opacity:o}));f.rotation.x=-Math.PI/2;f.position.y=-1.06;f.receiveShadow=true;return f};
  const out=[];let bg=null;
  switch(k){
    case 'studio':bg=gradTex([[0,'#e9eef6'],[1,'#9aa6b8']]);out.push(floor('#d9dfe8'));break;
    case 'sunset':bg=gradTex([[0,'#2a2f6e'],[.45,'#ff7b6b'],[1,'#ffd28a']]);out.push(floor('#f1a374',.6));break;
    case 'meadow':bg=gradTex([[0,'#7cc4ff'],[.7,'#d8f1ff'],[1,'#c6efc2']]);out.push(floor('#6cc46a'));break;
    case 'night':bg=gradTex([[0,'#05081a'],[1,'#1f2a55']]);out.push(pts(160,'#ffffff',16,.04),mesh('sphL',glow('#fff6d8'),[2.1,1.6,-4],.35),floor('#1a2348',.7));break;
    case 'space':bg=gradTex([[0,'#04020e'],[.6,'#1d0f3d'],[1,'#3a1466']]);out.push(pts(420,'#ffffff',18,.035),pts(60,'#b39dff',18,.07));break;
    case 'party':bg=gradTex([[0,'#3b0d5c'],[1,'#ff3d8b']]);{const g=new T.Group();const cs=['#ffd04a','#5bd1ff','#ff5d9e','#5fd6a5'];for(let i=0;i<70;i++){const c=mesh(new T.PlaneGeometry(.06,.1),new T.MeshBasicMaterial({color:C(cs[i%4]),side:T.DoubleSide}),[(Math.random()-.5)*5,Math.random()*4-1,-1-Math.random()*2]);c.userData.conf=Math.random()*6;g.add(c)}out.push(g,floor('#2a0d40',.6))}break;
    case 'aurora':bg=gradTex([[0,'#020a1a'],[.4,'#0c3d4a'],[.65,'#22d3a6'],[.8,'#7b5cff'],[1,'#071426']]);out.push(pts(200,'#d6fff4',16,.04));break;
  }
  scene.background=bg;out.forEach(o=>scene.add(o));return out;
}

/* how high a hat or hair reaches: the flame stands on top of it */
const HAT_TOP={cap:1.14,beanie:1.5,party:1.62,witch:1.78,tophat:1.4,crown:1.02,santa:1.4};
const HAIR_TOP={afro:1.42};

/* ---------- effects around the pet (3D versions of the «Эффект» tab) ---------- */
function charTex(ch,col,sz=96){const cv=document.createElement('canvas');cv.width=cv.height=sz;const g=cv.getContext('2d');g.font=`bold ${sz*.78}px system-ui,sans-serif`;g.textAlign='center';g.textBaseline='middle';
  g.shadowColor=col;g.shadowBlur=sz*.12;g.fillStyle=col;g.fillText(ch,sz/2,sz/2+sz*.04);const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;return t}
function starTex(col){const cv=document.createElement('canvas');cv.width=cv.height=64;const g=cv.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);
  r.addColorStop(0,'#ffffff');r.addColorStop(.25,col);r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.beginPath();
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2,rr=i%2?7:32;g.lineTo(32+Math.cos(a)*rr,32+Math.sin(a)*rr)}g.closePath();g.fill();const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;return t}
const rnd=(a,b)=>a+Math.random()*(b-a);
function fx3d(k,col){
  const g=new T.Group();g.userData.fx=k;const parts=[];g.userData.parts=parts;
  const spr=(tex,sc,add)=>{const m=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,blending:add?T.AdditiveBlending:T.NormalBlending}));m.scale.setScalar(sc);g.add(m);return m};
  const around=()=>{const a=Math.random()*Math.PI*2,r=rnd(1.25,1.8);return [Math.cos(a)*r,rnd(-.9,1.5),Math.sin(a)*r*.5-.2]};
  switch(k){
    case 'sparkles':{const tx=starTex(col.flame[0]);for(let i=0;i<16;i++){const m=spr(tx,.3,1);m.position.set(...around());parts.push({o:m,ph:Math.random()*6,s:rnd(.18,.36)})}break}
    case 'hearts':{for(let i=0;i<9;i++){const m=mesh('heart',glossy(i%2?'#ff5d9e':'#ff3b78',{transparent:true}),around(),.12);m.castShadow=false;g.add(m);parts.push({o:m,rise:rnd(.25,.5),ph:Math.random()*6})}break}
    case 'bubbles':{const bm=new T.MeshPhysicalMaterial({color:C('#bfe6ff'),roughness:.02,transmission:.95,thickness:.05,iridescence:1,iridescenceIOR:1.3,transparent:true,opacity:.55,depthWrite:false});
      for(let i=0;i<12;i++){const m=mesh('sphL',bm,around(),rnd(.06,.15));m.castShadow=false;g.add(m);parts.push({o:m,rise:rnd(.2,.45),ph:Math.random()*6})}break}
    case 'notes':{const tx=[charTex('♪',lt(col.body,.1).getStyle()),charTex('♫',dk(col.body,.25).getStyle())];for(let i=0;i<8;i++){const m=spr(tx[i%2],.34);m.position.set(...around());parts.push({o:m,rise:rnd(.25,.45),ph:Math.random()*6})}break}
    case 'snow':{const tx=starTex('#ffffff');for(let i=0;i<40;i++){const m=spr(tx,rnd(.06,.14),1);m.position.set(rnd(-2.4,2.4),rnd(-1,2.2),rnd(-1.5,1));parts.push({o:m,fall:rnd(.25,.6),ph:Math.random()*6})}break}
    case 'aura':{const m=spr(auraTex(col.flame[0]),4.2,1);m.position.set(0,.05,-.8);parts.push({o:m,pulse:1})}break;
    case 'rainbow':{['#ff5d6b','#ffb14a','#ffe066','#5fd6a5','#6fb6ff','#a487ff'].forEach((c,i)=>{const m=new T.Mesh(new T.TorusGeometry(2.05-i*.13,.055,8,64,Math.PI),new T.MeshBasicMaterial({color:C(c),transparent:true,opacity:.6,toneMapped:false}));m.position.set(0,-.55,-1.3);g.add(m)})}break;
    /* Manasenger Pro */
    case 'fireworks':{const cs=['#ffd04a','#ff5d9e','#5bd1ff','#5fd6a5','#ffffff'];for(let b=0;b<3;b++){const tx=starTex(cs[b%cs.length]),burst={c:new T.Vector3(),t:b*.9,o:[]};
      for(let i=0;i<22;i++){const m=spr(tx,.16,1);const d=new T.Vector3(rnd(-1,1),rnd(-1,1),rnd(-.4,.4)).normalize();m.userData.d=d;burst.o.push(m)}parts.push({burst})}break}
    case 'galaxy':{const n=140,geo2=new T.BufferGeometry(),a=new Float32Array(n*3),cl=new Float32Array(n*3),c1=C(col.flame[0]),c2=C('#9d8cff');
      for(let i=0;i<n;i++){const arm=i%2,t=i/n,ang=t*Math.PI*5+arm*Math.PI,r=1.3+t*.9+rnd(-.08,.08);a[i*3]=Math.cos(ang)*r;a[i*3+1]=rnd(-.08,.08)-.2;a[i*3+2]=Math.sin(ang)*r*.55;const cc=c1.clone().lerp(c2,t);cl[i*3]=cc.r;cl[i*3+1]=cc.g;cl[i*3+2]=cc.b}
      geo2.setAttribute('position',new T.BufferAttribute(a,3));geo2.setAttribute('color',new T.BufferAttribute(cl,3));
      const pt=new T.Points(geo2,new T.PointsMaterial({size:.07,vertexColors:true,transparent:true,opacity:.95,depthWrite:false,blending:T.AdditiveBlending,map:starTex('#ffffff')}));pt.rotation.x=.25;g.add(pt);parts.push({o:pt,spin:.35})}break;
    case 'orbit':{const cs=[col.flame[0],'#5bd1ff','#ff5d9e'];for(let i=0;i<3;i++){const m=mesh('sphL',glow(cs[i]),[0,0,0],.08);m.castShadow=false;g.add(m);const h=spr(auraTex(cs[i]),.5,1);parts.push({orb:m,halo:h,r:1.35+i*.18,sp:1.4-i*.3,tilt:.4-i*.35,ph:i*2.1})}break}
  }
  g.userData.step=(t,dt)=>{for(const p of parts){
    if(p.burst){const B=p.burst;B.t+=dt;const T0=B.t%2.7;if(T0<dt){B.c.set(rnd(-1.6,1.6),rnd(.6,1.6),rnd(-1.2,-.4))}
      const r=Math.min(1,T0/1.1)*.9,fade=T0<1.1?1:Math.max(0,1-(T0-1.1)/.9);B.o.forEach(m=>{m.position.copy(B.c).addScaledVector(m.userData.d,r);m.position.y-=T0*T0*.08;m.material.opacity=fade;m.visible=fade>0});continue}
    if(p.orb){const a=t*p.sp+p.ph;p.orb.position.set(Math.cos(a)*p.r,Math.sin(a)*p.r*p.tilt+.1,Math.sin(a)*p.r*.6);p.halo.position.copy(p.orb.position);continue}
    const o=p.o;
    if(p.spin){o.rotation.y=t*p.spin;continue}
    if(p.pulse){o.material.opacity=.45+Math.sin(t*2)*.15;o.scale.setScalar(4.2+Math.sin(t*1.5)*.25);continue}
    if(p.s){const k2=.5+.5*Math.sin(t*3+p.ph);o.scale.setScalar(p.s*(.4+k2));o.material.opacity=.3+k2*.7;continue}
    if(p.rise){o.position.y+=p.rise*dt;o.position.x+=Math.sin(t*1.5+p.ph)*dt*.15;if(o.material)o.material.opacity=Math.max(0,Math.min(1,(1.9-o.position.y)*1.2));if(o.position.y>1.9){const q=around();o.position.set(q[0],-1,q[2])}
      if(o.isMesh)o.rotation.y=Math.sin(t+p.ph)*.6;continue}
    if(p.fall){o.position.y-=p.fall*dt;o.position.x+=Math.sin(t+p.ph)*dt*.1;if(o.position.y<-1.1)o.position.y=2.2}
  }};
  return g;
}

/* ---------- the pet ---------- */
function build(look){
  const col=(window.PET&&window.PET.colOf)?window.PET.colOf(look.color):(PAL()[look.color]||PAL().ember),days=look.days||0,stage=days>=30?3:days>=7?2:days>=3?1:0;
  const root=new T.Group(),body=new T.Group(),head=new T.Group(),flame=new T.Group();root.add(body);
  const parts={root,body,head,flame,arms:[],feet:[],eyes:[],cape:null,skirt:null,halo:null,stage};
  const style=look.style||'gloss';
  if(stage===0){ /* an egg with a flame peeking out */
    const egg=mesh('egg',new T.MeshPhysicalMaterial({color:C('#fff3e2'),roughness:.35,clearcoat:.8}),[0,0,0],[.82,.82,.82]);body.add(egg);
    for(const [x,y,z,r] of [[-.35,.25,.68,.14],[.4,-.2,.65,.18],[-.1,-.55,.72,.11]])body.add(mesh('sphL',std(col.body,{roughness:.4}),[x,y,z],[r,r,.04]));
    flame.position.set(0,1.02,0);flame.scale.setScalar(.55);body.add(flame);makeFlame(flame,col);return parts}
  const bm=bodyMat(style,col);
  const B=mesh('sph',bm,[0,0,0],[1,.94,.96]);body.add(B);
  if(style==='plush'||style==='velvet'){ /* fur: thin see-through shells, each one sparser */
    for(let i=1;i<=9;i++){const m=new T.MeshStandardMaterial({color:lt(col.body,i*.025),roughness:1,alphaMap:noiseTex(),alphaTest:.12+i*.085,transparent:false});
      const sh=mesh('sph',m,[0,0,0],[1+i*.011,.94+i*.011,.96+i*.011]);sh.castShadow=false;body.add(sh)}}
  if(style==='toon'||style==='neon'){const o=mesh('sph',new T.MeshBasicMaterial({color:style==='neon'?C(col.flame[1]):C('#2a2230'),side:T.BackSide,toneMapped:false}),[0,0,0],[1.04,.98,1]);o.castShadow=false;body.add(o)}
  if(!look.top||look.top==='none')body.add(mesh('sph',new T.MeshPhysicalMaterial({color:C(col.belly),roughness:style==='clay'?.9:.4,sheen:.5,sheenColor:C('#ffffff')}),[0,-.44,.56],[.6,.42,.42]));
  body.add(head); /* everything on the face turns a little to look at you */
  const eyeM=new T.MeshPhysicalMaterial({color:C(style==='neon'?col.flame[1]:'#241a2c'),roughness:.08,clearcoat:1,emissive:style==='neon'?C(col.flame[1]):C('#000000'),emissiveIntensity:style==='neon'?.8:0});
  const wM=glow('#ffffff');
  for(const x of [-.32,.32]){const e=new T.Group();e.position.set(x,.14,.86);
    const ball=mesh('sphL',eyeM,[0,0,0],[.13,.17,.08]),g1=mesh('sphL',wM,[.04,.06,.07],.035),g2=mesh('sphL',wM,[-.035,-.05,.07],.016);
    const happy=mesh('arc',eyeM,[0,-.02,.02],[.11,.11,.3]),sleep=mesh('arc',eyeM,[0,.03,.02],[.11,.11,.3],[0,0,Math.PI]);
    e.add(ball,g1,g2,happy,sleep);e.userData={ball,g1,g2,happy,sleep};head.add(e);parts.eyes.push(e)}
  const ck=new T.MeshBasicMaterial({color:C('#ff6f92'),transparent:true,opacity:.45,depthWrite:false});
  head.add(mesh(new T.CircleGeometry(.13,24),ck,[-.55,-.08,.8],[1,.65,1],[0,-.6,0]),mesh(new T.CircleGeometry(.13,24),ck,[.55,-.08,.8],[1,.65,1],[0,.6,0]));
  const mouthM=std('#7a3a4a',{roughness:.6});
  parts.mouth={smile:mesh('arc',mouthM,[0,-.08,.93],[.09,.09,.25],[0,0,Math.PI]),open:mesh(new T.SphereGeometry(1,24,12,0,Math.PI*2,Math.PI/2,Math.PI/2),mouthM,[0,-.05,.92],[.1,.09,.05]),o:mesh('sphL',mouthM,[0,-.1,.93],[.05,.045,.03])};
  Object.values(parts.mouth).forEach(m=>head.add(m));
  /* arms and feet (shoes change the feet) */
  const sleeve=CLOTH[look.top]&&!/^(vest|cape)$/.test(look.top)?std(CLOTH[look.top],{roughness:look.top==='jacket'||look.top==='tux'?.4:.95}):bm;
  for(const s of [-1,1]){const a=new T.Group();a.position.set(s*.96,-.3,.1);a.add(mesh('sph',sleeve,[s*.04,-.12,0],[.16,.26,.16]));a.userData.s=s;body.add(a);parts.arms.push(a)}
  const shoe=look.shoes&&look.shoes!=='none'?look.shoes:null;
  const shoeM={sneakers:std('#f5f7fb',{roughness:.6}),boots:std('#7a4a2a',{roughness:.5}),slippers:std('#ffb6d9',{roughness:1,sheen:1}),rollers:std('#2f8cff',{roughness:.4}),gold:gold()}[shoe]||bm;
  for(const s of [-1,1]){const f=new T.Group();f.position.set(s*.38,-.9,.26);
    f.add(mesh('sph',shoeM,[0,0,.05],shoe==='boots'?[.22,.22,.28]:[.21,.13,.28]));
    if(shoe==='sneakers')f.add(mesh('sph',std('#ff4f6b'),[0,.02,.07],[.215,.06,.285]));
    if(shoe==='rollers')for(const z of [-.12,.18])f.add(mesh('cyl',std('#1d2230'),[0,-.14,z],[.06,.18,.06],[0,0,Math.PI/2]));
    body.add(f);parts.feet.push(f)}
  /* the flame grows with the streak */
  const lift=Math.max(HAT_TOP[look.hat]||0,HAIR_TOP[look.hair]||0),fs=stage===1?.42:stage===3?.78:.58;
  flame.position.set(0,Math.max(.98,lift),0);flame.scale.setScalar(lift?fs*.8:fs);if(look.hat==='santa')flame.position.set(.5,1.42,0);body.add(flame);makeFlame(flame,col);
  /* clothes and accessories */
  const add=(o,to)=>{if(!o)return;(to||body).add(o);o.traverse(x=>{if(x.userData&&x.userData.cape)parts.cape=x;if(x.userData&&x.userData.skirt)parts.skirt=x;if(x.userData&&x.userData.float)parts.halo=x})};
  add(top(look.top));add(bottom(look.bottom));add(neck(look.neck));add(hair(look.hair,col));add(hat(look.hat,col));add(glasses(look.eyes),head);
  if(stage===3){const a=new T.Sprite(new T.SpriteMaterial({map:auraTex(col.flame[0]),transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.55}));a.scale.setScalar(3.6);a.position.z=-.6;root.add(a);parts.aura=a}
  const s=stage===1?.8:stage===3?1.05:1;root.scale.setScalar(s);root.position.y=(s-1)*1.05;
  return parts;
}
function auraTex(c){const cv=document.createElement('canvas');cv.width=cv.height=128;const g=cv.getContext('2d'),r=g.createRadialGradient(64,64,10,64,64,64);r.addColorStop(0,c);r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,128,128);const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;return t}
function makeFlame(f,col){
  const outer=mesh('drop',new T.MeshBasicMaterial({color:C(col.flame[1]),transparent:true,opacity:.92,toneMapped:false}),[0,.2,0],[.34,.42,.34]);
  const mid=mesh('drop',new T.MeshBasicMaterial({color:C(col.flame[0]),transparent:true,opacity:.95,toneMapped:false}),[0,.12,.04],[.22,.3,.22]);
  const core=mesh('drop',new T.MeshBasicMaterial({color:C('#ffffff'),transparent:true,opacity:.75,toneMapped:false}),[0,.04,.08],[.1,.16,.1]);
  [outer,mid,core].forEach(m=>{m.castShadow=false});
  const halo=new T.Sprite(new T.SpriteMaterial({map:auraTex(col.flame[0]),transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.7}));halo.scale.setScalar(1.3);halo.position.y=.25;
  const light=new T.PointLight(C(col.flame[0]),1.4,3,1.6);light.position.y=.35;
  f.add(halo,outer,mid,core,light);f.userData={outer,mid,core,light};
}

/* a spring: value follows target with a bit of bounce */
const spring=(k=120,d=12)=>({x:0,v:0,t:0,k,d,step(dt){const a=this.k*(this.t-this.x)-this.d*this.v;this.v+=a*dt;this.x+=this.v*dt;return this.x}});

export function mount(el,look){
  if(!webgl())return null;
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const cv=renderer.domElement;cv.className='pet3d-cv';cv.style.touchAction='none';
  const wrap=document.createElement('div');wrap.className='pet3d';wrap.appendChild(cv);el.appendChild(wrap);
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.1,50);cam.position.set(0,.35,5.2);cam.lookAt(0,.05,0);
  const pm=new T.PMREMGenerator(renderer),env=pm.fromScene(new RoomEnvironment(),.04).texture;scene.environment=env;pm.dispose();
  /* soft studio light: key from the top left, a cool fill, a warm rim from behind */
  const key=new T.DirectionalLight(0xffffff,2.2);key.position.set(-2.5,4,3.5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.radius=6;
  Object.assign(key.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:1,far:12});scene.add(key);
  const fill=new T.DirectionalLight(0xbfd6ff,.7);fill.position.set(3,1,2);scene.add(fill);
  const rim=new T.DirectionalLight(0xffe0c0,1.4);rim.position.set(1.5,2,-3.5);scene.add(rim);
  scene.add(new T.HemisphereLight(0xffffff,0x6a5a70,.45));
  const shadow=new T.Mesh(new T.CircleGeometry(1.2,48),new T.ShadowMaterial({opacity:.28}));shadow.rotation.x=-Math.PI/2;shadow.position.y=-1.07;shadow.receiveShadow=true;scene.add(shadow);
  let L=Object.assign({},look),P=build(L),bgObjs=background(L.bg,scene);scene.add(P.root);
  let FXG=null;const setFx=k=>{if(FXG){scene.remove(FXG);dispose(FXG);FXG=null}if(k&&k!=='none'){FXG=fx3d(k,(window.PET&&window.PET.colOf)?window.PET.colOf(L.color):(PAL()[L.color]||PAL().ember));scene.add(FXG)}};setFx(L.fx);
  /* the camera: everything the pet wears is in the frame, whatever the size of the window */
  const camT={y:.05,d:5.2},bx=new T.Box3(),tb=new T.Box3();
  function fit(){bx.makeEmpty();P.root.updateMatrixWorld(true);
    P.root.traverse(x=>{if(x.isMesh&&x.geometry){if(!x.geometry.boundingBox)x.geometry.computeBoundingBox();tb.copy(x.geometry.boundingBox).applyMatrix4(x.matrixWorld);bx.union(tb)}});
    if(bx.isEmpty())return;const top=bx.max.y+.5,bot=Math.min(bx.min.y,-1.08)-.12,hw=Math.max(-bx.min.x,bx.max.x,1.05)+.25;
    const tn=Math.tan(T.MathUtils.degToRad(cam.fov/2));camT.y=(top+bot)/2;camT.d=Math.max(4.6,((top-bot)/2)/tn,hw/(tn*Math.max(.3,cam.aspect)))+.4}
  const sq=spring(160,9),hop=spring(90,10),tilt=spring(60,8),lookX=spring(40,9),lookY=spring(40,9),spin=spring(30,7);
  let t0=performance.now(),raf=0,alive=true,detachedAt=0,blinkAt=1.5,react='',reactT=0,moodNow=L.mood||'happy';
  function size(){const w=wrap.clientWidth||200,h=wrap.clientHeight||200;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();fit()}
  const ro=window.ResizeObserver?new ResizeObserver(size):null;if(ro)ro.observe(wrap);size();fit();cam.position.set(0,camT.y+.3,camT.d);
  /* it looks at your finger; tap — squash and giggle; drag — it turns */
  let drag=null,turn=0,turnV=0;
  const ptr=e=>{const r=cv.getBoundingClientRect();return [((e.clientX-r.left)/r.width)*2-1,((e.clientY-r.top)/r.height)*2-1]};
  const onMove=e=>{const [x,y]=ptr(e);lookX.t=Math.max(-1,Math.min(1,x));lookY.t=Math.max(-1,Math.min(1,y));if(drag){turnV=(e.clientX-drag.x)*.012;turn+=turnV;drag.x=e.clientX;if(Math.abs(e.clientX-drag.sx)>6)drag.moved=1}};
  cv.addEventListener('pointermove',onMove);
  cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,sx:e.clientX};try{cv.setPointerCapture(e.pointerId)}catch(x){}});
  cv.addEventListener('pointerup',()=>{if(drag&&!drag.moved)api.react('tap');drag=null});
  cv.addEventListener('pointerleave',()=>{lookX.t=0;lookY.t=0});
  function setMood(m){moodNow=m;P.eyes.forEach(e=>{const u=e.userData,open=m!=='happy'&&m!=='sleep';u.ball.visible=u.g1.visible=u.g2.visible=open;u.happy.visible=m==='happy';u.sleep.visible=m==='sleep'});
    if(P.mouth){P.mouth.open.visible=m==='happy';P.mouth.smile.visible=m==='wait';P.mouth.o.visible=m==='sleep'}}
  setMood(L.pose==='sleep'?'sleep':moodNow);
  function frame(now){
    raf=requestAnimationFrame(frame);
    if(!wrap.isConnected){if(!detachedAt)detachedAt=now;if(now-detachedAt>60e3)api.destroy();return}detachedAt=0;
    if(document.hidden)return;
    const dt=Math.min(.05,(now-t0)/1000),t=now/1000;t0=now;
    const pose=L.pose||'idle';let bob=Math.sin(t*2.2)*.025,sway=0,armL=0,armR=0,yOff=0;
    if(pose==='dance'){sway=Math.sin(t*4)*.18;bob=Math.abs(Math.sin(t*4))*.12;armL=Math.sin(t*4)*.9;armR=-Math.sin(t*4)*.9}
    else if(pose==='wave'){armR=-2.2+Math.sin(t*9)*.35}
    else if(pose==='jump'){const ph=(t*1.1)%1;yOff=ph<.45?Math.sin(ph/.45*Math.PI)*.45:0;if(ph>.44&&ph<.47&&sq.t===0)sq.v-=3}
    else if(pose==='cool'){sway=-.12;armL=-.5;armR=.9}
    else if(pose==='hug'){armL=1.1;armR=-1.1;bob=Math.sin(t*1.6)*.02}
    else if(pose==='sleep'){bob=Math.sin(t*1.1)*.035}
    if(react){reactT+=dt;if(reactT>1.2)react=''}
    if(react==='msg'&&reactT<.6)yOff+=Math.sin(reactT/.6*Math.PI)*.35;
    if(react==='streak')spin.t=Math.PI*2;
    hop.t=yOff;const hy=hop.step(dt),s=sq.step(dt),tl=tilt.step(dt),sp=spin.step(dt);
    if(react!=='streak'&&Math.abs(spin.t-sp)<.02&&spin.t){spin.t=0;spin.x=0}
    const lx=lookX.step(dt),ly=lookY.step(dt);
    turn*=.94;if(!drag)turn+=(0-turn)*.02;
    const b=P.body;b.position.y=bob+hy;b.scale.set(1-s*.6,1+s,1-s*.6);b.rotation.z=sway+tl*.4;b.rotation.y=turn+sp+lx*.25;
    P.head.rotation.set(ly*.18,lx*.2,0);
    /* the flame and clothes lag behind the body (secondary motion) */
    const fu=P.flame.userData;P.flame.rotation.z=-(sway+tl*.4)*.8-(b.position.y-(P._py||0))*2;P._py=b.position.y;
    if(fu.outer){const f=1+Math.sin(t*13)*.06+Math.sin(t*7.3)*.05;fu.outer.scale.set(.34*(2-f)*.5+.17,.42*f,.34*(2-f)*.5+.17);fu.mid.scale.y=.3*(1+Math.sin(t*11+1)*.08);fu.core.scale.y=.16*(1+Math.sin(t*15)*.1);fu.light.intensity=1.2+Math.sin(t*9)*.25}
    P.arms.forEach(a=>{const base=a.userData.s<0?armL:armR;a.rotation.z=base+a.userData.s*(.25+Math.sin(t*2.2+a.userData.s)*.05)+(react==='tap'?a.userData.s*Math.sin(reactT*20)*.3:0)});
    P.feet.forEach((f,i)=>{f.rotation.x=pose==='dance'?Math.sin(t*4+i*Math.PI)*.25:0;f.position.y=-.9-Math.max(0,s)*.1});
    if(P.cape)P.cape.rotation.x=-.08-Math.min(.5,Math.abs(hop.v)*.08)+Math.sin(t*2)*.03;
    if(P.skirt)P.skirt.rotation.y=Math.sin(t*3)*.05,P.skirt.scale.set(1+Math.abs(s)*.4,1-s*.3,1+Math.abs(s)*.4);
    if(P.halo)P.halo.position.y=1.3+Math.sin(t*2)*.04,P.halo.rotation.z=t*.5;
    if(P.aura)P.aura.material.opacity=.45+Math.sin(t*2)*.1;
    /* blinking */
    if(moodNow==='wait'&&pose!=='sleep'){blinkAt-=dt;const bl=blinkAt<0&&blinkAt>-.14;P.eyes.forEach(e=>e.scale.y=bl?.12:1);if(blinkAt<-.14)blinkAt=2+Math.random()*3}
    bgObjs.forEach(o=>{if(o.userData.tw)o.material.opacity=.7+Math.sin(t*1.3)*.2;if(o.children)o.children.forEach(c=>{if(c.userData.conf!=null){c.position.y-=dt*.4;c.rotation.x+=dt*3;c.rotation.y+=dt*2;if(c.position.y<-1.2)c.position.y=3}})});
    cam.position.y+=(camT.y+.3-cam.position.y)*Math.min(1,dt*6);cam.position.z+=(camT.d-cam.position.z)*Math.min(1,dt*6);cam.lookAt(0,camT.y,0);
    if(FXG)FXG.userData.step(t,dt);
    shadow.scale.setScalar(1-Math.min(.5,hy*.8));shadow.material.opacity=.28-Math.min(.18,hy*.3);
    renderer.render(scene,cam);
  }
  raf=requestAnimationFrame(frame);
  function dispose(o){o.traverse(x=>{if(x.geometry&&!Object.values(G).includes(x.geometry))x.geometry.dispose();if(x.material){(Array.isArray(x.material)?x.material:[x.material]).forEach(m=>{if(m.map&&m.map!==NOISE)m.map.dispose();m.dispose()})}})}
  const api={el:wrap,get alive(){return alive},
    set(nl){const was=L;L=Object.assign({},L,nl);
      const rebuild=['color','style','hat','eyes','neck','hair','top','bottom','shoes','days'].some(k=>was[k]!==L[k]);
      if(rebuild){scene.remove(P.root);dispose(P.root);P=build(L);scene.add(P.root);sq.v-=2.5;fit()}
      if(rebuild&&was.color!==L.color||was.fx!==L.fx)setFx(L.fx);
      if(was.bg!==L.bg){bgObjs.forEach(o=>{scene.remove(o);dispose(o)});if(scene.background)scene.background.dispose();bgObjs=background(L.bg,scene)}
      setMood(L.pose==='sleep'?'sleep':(L.mood||moodNow))},
    react(k){react=k;reactT=0;if(k==='tap'){sq.v-=5;tilt.v+=(Math.random()-.5)*6;navigator.vibrate&&navigator.vibrate(8)}if(k==='msg')sq.v+=2;if(k==='streak'){spin.x=0;spin.t=Math.PI*2}},
    destroy(){if(!alive)return;alive=false;cancelAnimationFrame(raf);if(ro)ro.disconnect();scene.remove(P.root);dispose(P.root);if(FXG)dispose(FXG);bgObjs.forEach(dispose);env.dispose();renderer.dispose();try{renderer.forceContextLoss()}catch(e){}wrap.remove()}};
  return api;
}
window.PET3D={mount,HAIR,TOP,BOTTOM,SHOES,POSE,BG};
