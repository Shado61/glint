/* Manasenger — messenger server: accounts, chats, real-time messages, WebRTC call signaling.
   Storage: Postgres (DATABASE_URL) or data/db.json for local runs. */
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
const GZ=new Map();
/* version of the app files; the browser compares it with its own copy and reloads when they differ */
const APP_VERSION=(()=>{try{return require('crypto').createHash('sha1').update(['app.js','pet.js','pet3d.js','games3d.js','gifmaker.js','fxar.js','offgames.js','offchess.js','fx.js','fxw.js','style.css','index.html','sw.js'].map(f=>fs.readFileSync(path.join(__dirname,'public',f))).join('')).digest('hex').slice(0,10)}catch(e){return 'dev'}})();
const {WebSocketServer}=require('ws');

/* ---------- config (.env for local runs, Environment in Render) ---------- */
(function loadEnv(){
  let t='';try{t=fs.readFileSync(path.join(__dirname,'.env'),'utf8')}catch(e){return}
  for(const line of t.split(/\r?\n/)){
    const m=/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);if(!m)continue;
    let v=m[2];if(/^(["']).*\1$/.test(v))v=v.slice(1,-1);
    if(process.env[m[1]]===undefined)process.env[m[1]]=v;
  }
})();
const PORT=+process.env.PORT||3000;
/* Render gives the public address in RENDER_EXTERNAL_URL, so BASE_URL is optional there */
const BASE=(process.env.BASE_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:'+PORT).replace(/\/+$/,'');
const PUB=path.join(__dirname,'public');
const MAX_TEXT=4000,MAX_IMG=1.2e6,PAGE=60,KEEP_MSGS=3000;

/* ---------- storage ----------
   Everything lives in memory and is written back in the background:
   one row per user (u:), per chat (c:) and per chat history (m:), plus sessions. */
let DB={users:{},chats:{},msgs:{},sessions:{},servers:{},imgs:{},packs:{},stories:{},media:{},keys:{},opts:{}};
/* one letter per table in the key-value store */
const TB={u:'users',c:'chats',m:'msgs',g:'servers',i:'imgs',p:'packs',t:'stories',x:'media',k:'keys',o:'opts'};
let pool=null;const DIRTY=new Set();
const DATA_FILE=path.join(__dirname,'data','db.json');
async function load(){
  if(process.env.DATABASE_URL){
    const {Pool}=require('pg');
    pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL)?false:{rejectUnauthorized:false},max:4});
    await pool.query('CREATE TABLE IF NOT EXISTS glint_kv(k text PRIMARY KEY, v text NOT NULL)');
    /* videos and voice messages: kept as binary in their own table and read in pieces, never all in memory */
    await pool.query('CREATE TABLE IF NOT EXISTS glint_media(k text PRIMARY KEY, b bytea NOT NULL)');
    /* stored without compression: then a piece of a video is read without unpacking the whole file */
    try{await pool.query('ALTER TABLE glint_media ALTER COLUMN b SET STORAGE EXTERNAL')}catch(e){}
    const r=await pool.query('SELECT k,v FROM glint_kv');
    for(const {k,v} of r.rows){
      const o=JSON.parse(v),id=k.slice(2);
      if(k==='s:all')DB.sessions=o;else if(TB[k[0]])DB[TB[k[0]]][id]=o;
    }
    return 'Postgres';
  }
  try{DB=Object.assign(DB,JSON.parse(fs.readFileSync(DATA_FILE,'utf8')))}catch(e){}
  for(const t of Object.values(TB))DB[t]=DB[t]||{};
  return 'файл data/db.json';
}
const mark=k=>{DIRTY.add(k)};
let flushing=Promise.resolve();
async function flushNow(){
  if(!DIRTY.size)return;
  const keys=[...DIRTY];DIRTY.clear();
  if(!pool){fs.mkdirSync(path.dirname(DATA_FILE),{recursive:true});fs.writeFileSync(DATA_FILE+'.tmp',JSON.stringify(DB));fs.renameSync(DATA_FILE+'.tmp',DATA_FILE);return}
  /* sign-ins are saved first; anything that fails to save is tried again on the next round, never dropped */
  keys.sort((a,b)=>(b==='s:all')-(a==='s:all'));
  for(let i=0;i<keys.length;i++){
    const k=keys[i],id=k.slice(2),v=k==='s:all'?DB.sessions:DB[TB[k[0]]][id];
    try{
      if(v===undefined)await pool.query('DELETE FROM glint_kv WHERE k=$1',[k]);
      else await pool.query('INSERT INTO glint_kv(k,v) VALUES($1,$2) ON CONFLICT(k) DO UPDATE SET v=EXCLUDED.v',[k,JSON.stringify(v)]);
    }catch(e){keys.slice(i).forEach(x=>DIRTY.add(x));throw e}
  }
}
function flush(){flushing=flushing.then(flushNow).catch(e=>console.error('[db]',e.message));return flushing}
setInterval(flush,1500).unref();
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>flush().finally(()=>process.exit(0)));
/* one bad request must not take the whole messenger down (and lose what is not saved yet) */
process.on('uncaughtException',e=>{console.error('[crash]',e&&e.stack||e);flush().catch(()=>{})});
process.on('unhandledRejection',e=>{console.error('[promise]',e&&e.stack||e)});

/* ---------- helpers ---------- */
const now=()=>Date.now();
const rid=(n=9)=>crypto.randomBytes(n).toString('base64url');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const E=(code,msg)=>Object.assign(new Error(msg),{code});
const COLORS=['#5b8cff','#a35bff','#ff5b9c','#ff8f3d','#26c6a6','#3dbbff','#f2c94c','#ff6b6b'];
function hashPass(p,salt=crypto.randomBytes(16).toString('hex')){return {salt,hash:crypto.scryptSync(p,salt,64).toString('hex')}}
function checkPass(p,rec){const h=crypto.scryptSync(p,rec.salt,64);return crypto.timingSafeEqual(h,Buffer.from(rec.hash,'hex'))}
const ghost=u=>!!(u&&u.ghost&&isPro(u)); /* Pro «невидимка»: others don't see online, last seen and read marks */
const pubUser=u=>u&&({id:u.id,username:u.username,name:u.name,color:u.color,avatar:u.avatar||'',bio:u.bio||'',online:!ghost(u)&&ONLINE.has(u.id),lastSeen:ghost(u)?0:u.lastSeen||0,bubble:u.bubble||null,pro:isPro(u)||undefined,emo:isPro(u)&&u.emo||undefined,ring:isPro(u)&&u.ring||undefined,avatarVid:isPro(u)&&u.avatarVid||undefined,banner:u.banner||undefined,bannerVid:isPro(u)&&u.bannerVid||undefined,stt:u.stt||undefined,pl:u.pl||undefined,bot:u.bot||undefined});
/* message styles: a colour and a frame for your messages, seen by everyone */
const BUBBLE_STYLES=['','ocean','sunset','grape','mint','candy','lava','neon','galaxy','gold','night','cloud','comic','aurora','holo','rainbow','peach','coral','berry','sky','ice','matcha','forest','coffee','rosegold','sakura','bubblegum','midnight','cyber','terminal','pixel','paper','marble','chrome','denim','glass','outline','love','lemon'];
const BUBBLE_FRAMES=['','hearts','stars','flowers','crown','cat','fire','snow','music','butterfly','lace','rainbow','glow','bow','game','moon','ghost','leaf','coffee','money','rocket','paw','dashed','double'];
function readFor(c,uid){const r=c.read||{},o={};for(const k in r)if(k===uid||!ghost(DB.users[k]))o[k]=r[k];return o}
function chatFor(c,uid){
  const ms=DB.msgs[c.id]||[],last=ms[ms.length-1]||null;
  const unread=ms.reduce((n,m)=>n+(m.from!==uid&&!m.del&&m.ts>((c.read||{})[uid]||0)?1:0),0);
  const o={id:c.id,type:c.type,name:c.name||'',members:c.members,admin:c.admin||'',created:c.created,last:last&&msgOut(last),unread,read:readFor(c,uid),color:c.color||'',titles:c.titles||{},muted:(c.muted||[]).includes(uid)};
  if(c.avatar)o.avatar=c.avatar;
  if(c.server)o.server=c.server;
  const st=streakOut(c);if(st)o.streak=st;
  /* chats that already had a streak before the pet existed get one right away */
  if(c.petOn)o.petOn=true;
  if(!c.pet&&c.type==='dm'&&c.st&&c.st.n>=1){c.pet={name:'Серийчик',best:c.st.n};mark('c:'+c.id)}
  if(c.pet)o.pet=c.pet;
  const gr=GROOMS.get(c.id);if(gr)o.gcall=groomOut(gr);
  return o;
}
/* a view-once message never carries its photo or video to anyone: each person gets it once, through /api/once/open */
const msgOut=m=>m.del?{id:m.id,from:m.from,ts:m.ts,del:true}:m.once?(({img,media,...rest})=>Object.assign(rest,{once:{k:m.once.k,dur:m.once.dur||0,seen:m.once.seen||[],gone:!!m.once.gone}}))(m):m;
const member=(c,uid)=>c&&c.members.includes(uid);

/* ---------- fire streaks: both people write in a private chat every day; from 3 days in a row a fire appears ---------- */
const TZ=+(process.env.STREAK_TZ||5); /* days are counted by this time zone (Almaty by default) */
const dayKey=ts=>Math.floor((ts+TZ*3600e3)/864e5);
/* in a private chat both people have to write that day; in a group or server channel with the pet added — at least two people */
/* Manasenger Pro «Заморозка серии»: if one day was missed and someone in the chat has Pro, the streak survives
   (once every 7 days); the day is counted as frozen ❄️ */
function streakFreeze(c){
  const s=c.st;if(!s||!s.n)return;const d=dayKey(now());
  if(s.last!==d-2||(s.fz&&d-s.fz<7))return;
  if(!c.members.some(id=>isPro(DB.users[id])))return;
  s.last=d-1;s.fz=d;s.fzN=(s.fzN||0)+1;mark('c:'+c.id);
}
function bumpStreak(c,uid,ts){
  if(c.type!=='dm'&&!c.petOn)return 0;
  streakFreeze(c);
  const d=dayKey(ts),s=c.st=c.st||{n:0,last:0,d:0,u:[]};
  if(s.d!==d){s.d=d;s.u=[]}
  if(!s.u.includes(uid))s.u.push(uid);
  const done=c.type==='dm'?c.members.every(m=>s.u.includes(m)):s.u.length>=2;
  if(s.last!==d&&done){s.n=s.last===d-1?s.n+1:1;s.last=d;c.pet=c.pet||{name:'Серийчик'};c.pet.best=Math.max(c.pet.best||0,s.n);return s.n}
  return 0;
}
function streakOut(c){
  streakFreeze(c);
  const s=c.st;if(!s||!s.n)return null;const d=dayKey(now());
  if(s.last<d-1)return null; /* a day was missed: the streak is gone */
  return {n:s.n,today:s.last===d,me:s.d===d?s.u:[],fz:s.fz&&d-s.fz<2?1:undefined};
}

/* ---------- rate limits ---------- */
const HITS=new Map();
function limit(key,n,ms){
  const t=now(),a=(HITS.get(key)||[]).filter(x=>t-x<ms);
  if(a.length>=n)return false;a.push(t);HITS.set(key,a);return true;
}
setInterval(()=>{const t=now();for(const [k,a] of HITS)if(!a.some(x=>t-x<864e5))HITS.delete(k)},600e3).unref(); /* kept a day: daily limits too */

/* ---------- sessions ---------- */
function cookies(req){const o={};(req.headers.cookie||'').split(';').forEach(p=>{const i=p.indexOf('=');if(i>0)o[p.slice(0,i).trim()]=decodeURIComponent(p.slice(i+1).trim())});return o}
function userOf(req){
  const t=cookies(req).glint;if(!t)return null;
  const s=DB.sessions[sha(t)];if(!s||s.exp<now())return null;
  const u=DB.users[s.uid];if(!u||u.banned)return null;
  return u;
}
/* you sign in once: the sign-in lasts a year and renews itself every day you use Manasenger */
const SESSION_DAYS=365;
function setCookie(res,t){res.setHeader('Set-Cookie',`glint=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS*86400}${BASE.startsWith('https')?'; Secure':''}`)}
function newSession(res,uid){
  const t=rid(32);DB.sessions[sha(t)]={uid,exp:now()+SESSION_DAYS*864e5,seen:now()};mark('s:all');setCookie(res,t);return t;
}
function renewSession(req,res){
  const t=cookies(req).glint,s=t&&DB.sessions[sha(t)];
  if(s&&now()-(s.seen||0)>864e5){s.seen=now();s.exp=now()+SESSION_DAYS*864e5;mark('s:all');setCookie(res,t)}
}

/* ---------- validation ---------- */
const USERNAME=/^[a-z0-9_]{3,20}$/;
function cleanName(v){return String(v||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,40)}
const PRO_IMG=3.5e6; /* Pro: photos in high quality */
function cleanImg(v,big){
  if(!v)return '';
  const s=String(v);
  if(s.length>(big?PRO_IMG:MAX_IMG)*1.37)throw E(413,big?'Картинка слишком большая (до 3,5 МБ)':'Картинка слишком большая (до 1 МБ)');
  if(!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s))throw E(400,'Это не картинка');
  return s;
}

/* ---------- pictures: kept once, sent by link ----------
   Photos, stickers, avatars and stories are stored separately and messages carry only a short /img/… link.
   The phone downloads each picture once and keeps it, so chats open fast even on weak phones. */
/* the bytes of a picture live in the glint_media table (key "i"+hash), not in the server's memory:
   only a small recently-used set is kept in memory, limited by size */
const IMGBUF=new Map();let IMGBUF_BYTES=0;const IMGBUF_MAX=48e6;
function imgCache(h,b){if(IMGBUF.has(h))return b;IMGBUF.set(h,b);IMGBUF_BYTES+=b.b.length;
  while(IMGBUF_BYTES>IMGBUF_MAX&&IMGBUF.size>1){const k=IMGBUF.keys().next().value;IMGBUF_BYTES-=IMGBUF.get(k).b.length;IMGBUF.delete(k)}return b}
function imgUncache(h){const b=IMGBUF.get(h);if(b){IMGBUF_BYTES-=b.b.length;IMGBUF.delete(h)}}
const IMG_PENDING=new Map();
async function imgSave(h,buf){
  try{await pool.query('INSERT INTO glint_media(k,b) VALUES($1,$2) ON CONFLICT(k) DO NOTHING',['i'+h,buf]);IMG_PENDING.delete(h);return true}
  catch(e){IMG_PENDING.set(h,buf);console.error('[img]',e.message);return false}
}
setInterval(()=>{for(const [h,b] of IMG_PENDING)if(DB.imgs[h])imgSave(h,b);else IMG_PENDING.delete(h)},30e3).unref();
function putImg(dataUrl){
  const m=/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl||''));if(!m)return '';
  const h=sha(m[2]).slice(0,24);
  if(!DB.imgs[h]){
    if(pool){const buf=Buffer.from(m[2],'base64');DB.imgs[h]={t:m[1],n:buf.length};imgCache(h,{t:m[1],b:buf});imgSave(h,buf)}
    else DB.imgs[h]={t:m[1],d:m[2]};
    mark('i:'+h)}
  return '/img/'+h;
}
function imgForget(h){if(!DB.imgs[h])return;delete DB.imgs[h];imgUncache(h);IMG_PENDING.delete(h);mark('i:'+h);
  if(pool)pool.query('DELETE FROM glint_media WHERE k=$1',['i'+h]).catch(()=>{})}
function dropImg(url){imgForget(String(url||'').slice(5))}
async function imgBuf(h){
  const hit=IMGBUF.get(h);if(hit){IMGBUF.delete(h);IMGBUF.set(h,hit);return hit}
  const r=DB.imgs[h];if(!r)return null;
  if(r.d)return imgCache(h,{t:r.t,b:Buffer.from(r.d,'base64')});
  if(!pool)return null;
  const pend=IMG_PENDING.get(h);if(pend)return imgCache(h,{t:r.t,b:pend});
  try{const q=await pool.query('SELECT b FROM glint_media WHERE k=$1',['i'+h]);return q.rows[0]?imgCache(h,{t:r.t,b:q.rows[0].b}):null}catch(e){return null}
}
/* pictures saved by older versions sit inside glint_kv as text and are all loaded into memory at start;
   they are moved into glint_media once, a few at a time, so memory goes down after the first start */
async function imgMoveOut(){
  if(!pool)return;const left=Object.entries(DB.imgs).filter(([,r])=>r.d);if(!left.length)return;let n=0;
  for(const [h,r] of left){if(DB.imgs[h]!==r)continue;const buf=Buffer.from(r.d,'base64');if(await imgSave(h,buf)&&DB.imgs[h]===r){DB.imgs[h]={t:r.t,n:buf.length};mark('i:'+h);n++}
    if(n%20===0)await new Promise(k=>setTimeout(k,50))}
  console.log('  Картинки перенесены из памяти в базу:',n);
}
/* older data kept pictures inside messages; move them out once */
function migrate(){
  let n=0;
  for(const u of Object.values(DB.users)){
    if(u.avatar&&u.avatar.startsWith('data:')){u.avatar=putImg(u.avatar);mark('u:'+u.id);n++}
    if(u.stickers&&u.stickers.length){ /* personal stickers become the first sticker pack */
      const p={id:'p'+rid(6),name:'Мои стикеры',owner:u.id,created:now(),stickers:u.stickers.map(x=>({id:x.id,img:x.img.startsWith('data:')?putImg(x.img):x.img}))};
      DB.packs[p.id]=p;mark('p:'+p.id);u.packs=[p.id].concat(u.packs||[]);n++;
    }
    if(u.stickers){delete u.stickers;mark('u:'+u.id)}
  }
  for(const [cid,ms] of Object.entries(DB.msgs)){
    let ch=false;
    for(const m of ms){
      if(m.img&&m.img.startsWith('data:')){m.img=putImg(m.img);ch=true}
      if(m.sticker&&m.sticker.startsWith('data:')){m.sticker=putImg(m.sticker);ch=true}
    }
    if(ch){mark('m:'+cid);n++}
  }
  if(n)console.log('  Картинки перенесены в отдельное хранилище:',n);
}

/* ---------- videos, video circles and voice messages ---------- */
const MEDIA_DIR=path.join(__dirname,'data','media');
/* removes a file for good (used when a view-once message has been seen by everyone) */
async function mediaDelete(id){
  mcDrop(id);  const m=DB.media[id];if(!m)return;delete DB.media[id];mark('x:'+id);
  try{if(pool)await pool.query('DELETE FROM glint_media WHERE k=$1',[id]);else fs.unlinkSync(path.join(MEDIA_DIR,id))}catch(e){}
}
const MEDIA_MAX={voice:10e6,round:25e6,video:45e6},MEDIA_TYPES=/^(video\/(mp4|webm|quicktime|x-matroska|3gpp)|audio\/(webm|ogg|mp4|mpeg|aac|x-m4a|wav))(;.*)?$/;
const USER_QUOTA=800e6,PRO_VIDEO=+(process.env.PRO_VIDEO_MB||100)*1e6;
async function mediaSave(id,buf){
  if(pool)await pool.query('INSERT INTO glint_media(k,b) VALUES($1,$2) ON CONFLICT(k) DO UPDATE SET b=EXCLUDED.b',[id,buf]);
  else{fs.mkdirSync(MEDIA_DIR,{recursive:true});fs.writeFileSync(path.join(MEDIA_DIR,id),buf)}
}
/* videos kept in memory (most recently used first): avatars and banners are watched again and again, and
   reading a big file piece by piece from the database is slow. The first viewer loads it once, the rest get it instantly */
const MCACHE=new Map(),MLOAD=new Map();let MCB=0;const MC_MAX=+(process.env.MEDIA_CACHE_MB||90)*1e6,MC_ONE=30e6;
function mcPut(id,b){if(!b||b.length>MC_ONE)return;if(MCACHE.has(id))MCB-=MCACHE.get(id).length;MCACHE.set(id,b);MCB+=b.length;
  while(MCB>MC_MAX&&MCACHE.size){const [k,v]=MCACHE.entries().next().value;MCACHE.delete(k);MCB-=v.length}}
function mcDrop(id){const b=MCACHE.get(id);if(b){MCB-=b.length;MCACHE.delete(id)}}
async function mediaBuf(id){const b=MCACHE.get(id);if(b){MCACHE.delete(id);MCACHE.set(id,b);return b}
  const m=DB.media[id];if(!m||m.size>MC_ONE||m.once)return null;
  if(!MLOAD.has(id))MLOAD.set(id,mediaRange(id,0,m.size).then(x=>{MLOAD.delete(id);if(x&&x.length===m.size)mcPut(id,x);return x&&x.length===m.size?x:null},e=>{MLOAD.delete(id);return null}));
  return MLOAD.get(id)}
async function mediaRange(id,start,len){
  if(pool){const r=await pool.query('SELECT substring(b from $2 for $3) AS b FROM glint_media WHERE k=$1',[id,start+1,len]);return r.rows[0]?r.rows[0].b:null}
  return await new Promise((ok,bad)=>{const fd=fs.openSync(path.join(MEDIA_DIR,id),'r'),b=Buffer.alloc(len);fs.read(fd,b,0,len,start,(e,n)=>{fs.closeSync(fd);e?bad(e):ok(b.subarray(0,n))})});
}
function rawBody(req,max){return new Promise((ok,bad)=>{const ch=[];let n=0;req.on('data',c=>{n+=c.length;if(n>max){bad(E(413,'Файл слишком большой'));req.destroy();return}ch.push(c)});req.on('end',()=>ok(Buffer.concat(ch)));req.on('error',bad)})}
async function upload(req,res,u,url){
  if(!u)return send(res,401,{error:'Войди в аккаунт'});
  if(!sameOrigin(req))return send(res,403,{error:'запрос с чужого сайта'});
  const kind=String(url.searchParams.get('kind')||'');if(!MEDIA_MAX[kind])return send(res,400,{error:'Неизвестный тип'});
  const type=String(req.headers['content-type']||'');if(!MEDIA_TYPES.test(type))return send(res,400,{error:'Этот формат не поддерживается'});
  if(!limit('up:'+u.id,40,3600e3))return send(res,429,{error:'Слишком много файлов за час'});
  const max=kind==='video'&&isPro(u)?PRO_VIDEO:MEDIA_MAX[kind];
  if(+req.headers['content-length']>max)return send(res,413,{error:`Файл слишком большой (до ${Math.round(max/1e6)} МБ)`});
  if((u.mediaBytes||0)>USER_QUOTA)return send(res,413,{error:'Место для твоих видео закончилось'});
  let buf;try{buf=await rawBody(req,max)}catch(e){return send(res,e.code||400,{error:e.message})}
  if(buf.length<200)return send(res,400,{error:'Пустой файл'});
  const id=crypto.randomBytes(12).toString('hex');
  await mediaSave(id,buf);
  DB.media[id]={t:type.split(';')[0],size:buf.length,owner:u.id,kind,ts:now()};mark('x:'+id);
  if(kind!=='voice')mcPut(id,buf);
  u.mediaBytes=(u.mediaBytes||0)+buf.length;mark('u:'+u.id);
  send(res,200,{url:'/media/'+id,id});
}
/* sends a file in pieces: phones ask for parts of a video (Range), that is how they seek and start fast */
async function serveMedia(req,res,id,once){
  const m=DB.media[id];if(!m||(!once&&!userOf(req)))return send(res,404,{error:'нет'});
  /* a view-once file is reachable only through its private link */
  if(!once&&m.once)return send(res,404,{error:'нет'});
  const total=m.size;let start=0,end=total-1,code=200;
  const r=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
  if(r){if(r[1]==='')start=Math.max(0,total-(+r[2]));else{start=+r[1];if(r[2])end=Math.min(total-1,+r[2])}
    if(start>end||start>=total){res.writeHead(416,{'Content-Range':`bytes */${total}`});return res.end()}code=206}
  const h=Object.assign({'Content-Type':m.t,'Accept-Ranges':'bytes','Cache-Control':once?'no-store, private':'private, max-age=31536000, immutable','Content-Length':end-start+1},SEC);
  if(code===206)h['Content-Range']=`bytes ${start}-${end}/${total}`;
  if(req.method==='HEAD'){res.writeHead(code,h);return res.end()}
  res.writeHead(code,h);
  /* avatars, banners and other videos up to 30 MB come from memory */
  if(!once&&(m.keep||m.kind==='video'||m.kind==='round')){const b=await mediaBuf(id).catch(()=>null);if(b){res.end(b.subarray(start,end+1));return}}
  const CH=1<<20;try{for(let p=start;p<=end;p+=CH){const b=await mediaRange(id,p,Math.min(CH,end-p+1));if(!b)break;if(!res.write(b))await new Promise(k=>res.once('drain',k));if(res.destroyed)break}}catch(e){console.error('[media]',e.message)}
  res.end();
}
/* a message with media: only files you uploaded yourself */
function cleanMedia(v,u){
  if(!v||typeof v!=='object')return null;
  const id=String(v.url||'').replace(/^\/media\//,''),m=DB.media[id];if(!m||m.owner!==u.id)throw E(400,'Файл не найден');
  const o={k:m.kind,url:'/media/'+id,dur:Math.max(0,Math.min(3600,+v.dur||0))};
  if(m.kind==='voice'&&Array.isArray(v.wave))o.wave=v.wave.slice(0,48).map(x=>Math.max(0,Math.min(31,x|0)));
  if(m.kind==='video'){o.w=+v.w||0;o.h=+v.h||0}
  if((m.kind==='video'||m.kind==='round')&&v.poster){const pi=cleanImg(v.poster);if(pi&&pi.length<300e3)o.poster=putImg(pi)}
  if(m.kind==='round'&&v.mirror)o.mirror=1;
  return o;
}

/* ---------- blocking people, and the admin ---------- */
const ADMINS=(process.env.ADMIN_USERS||'m1lix').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
/* the owner (ADMIN_USERS) can do everything and appoints other admins, choosing what each of them may do */
const ADM_PERMS={ban:'Блокировать и разблокировать',sessions:'Завершать сеансы и сбрасывать пароли',pro:'Выдавать и снимать Pro, промокоды',
  pay:'Проверять оплаты Kaspi',ann:'Объявления для всех',reg:'Открывать и закрывать регистрацию',games:'Завершать чужие игры'};
const isOwner=u=>!!u&&ADMINS.includes(u.username);
const admPerms=u=>!u?[]:isOwner(u)?Object.keys(ADM_PERMS):(Array.isArray(u.adm)?u.adm.filter(p=>ADM_PERMS[p]):[]);
const isAdmin=u=>!!u&&(isOwner(u)||admPerms(u).length>0);
const canAdm=(u,p)=>admPerms(u).includes(p);
/* Manasenger Pro: an active subscription (the owner always has it) */
const isPro=u=>!!u&&(isOwner(u)||!!(u.pro&&u.pro.until>Date.now()));
/* the assistant as a member-less "user": it writes in chats when someone calls @ии */
const AI_ID='uai';
function aiBot(){let b=DB.users[AI_ID];if(!b){b=DB.users[AI_ID]={id:AI_ID,username:'ai',name:'ИИ ✦',color:'#7b5cff',bot:true,created:Date.now(),lastSeen:Date.now()};mark('u:'+AI_ID)}return b}
/* in a private chat: nobody writes or calls when either of the two has blocked the other */
function dmBlocked(c,uid){
  if(!c||c.type!=='dm')return false;const o=c.members.find(x=>x!==uid),me=DB.users[uid],other=DB.users[o];
  return !!((me&&(me.blocked||[]).includes(o))||(other&&(other.blocked||[]).includes(uid)));
}
function kick(uid,reason,t){
  for(const k of Object.keys(DB.sessions))if(DB.sessions[k].uid===uid)delete DB.sessions[k];mark('s:all');
  const s=SOCKS.get(uid);if(s)s.forEach(w=>{try{w.send(JSON.stringify({t:t||'banned',reason}));w.close()}catch(e){}});
}
/* app-wide settings the admin changes (closed registration, announcement) */
const OPT=()=>DB.opts.main||(DB.opts.main={});
const START=Date.now();

/* ---------- REST API ---------- */
const API={};
API['POST /api/register']=(req,res,b)=>{
  if(OPT().regClosed)throw E(403,'Регистрация новых аккаунтов сейчас закрыта администратором');
  if(!limit('reg:'+ip(req),5,3600e3))throw E(429,'Слишком много регистраций. Попробуй позже.');
  const username=String(b.username||'').toLowerCase().trim(),name=cleanName(b.name)||username,pass=String(b.password||'');
  if(!USERNAME.test(username))throw E(400,'Логин: 3–20 символов, латиница, цифры и _');
  if(pass.length<6||pass.length>200)throw E(400,'Пароль — минимум 6 символов');
  if(Object.values(DB.users).some(u=>u.username===username))throw E(409,'Этот логин уже занят');
  const u={id:'u'+rid(6),username,name,pass:hashPass(pass),color:COLORS[crypto.randomInt(COLORS.length)],created:now(),lastSeen:now()};
  DB.users[u.id]=u;mark('u:'+u.id);const token=newSession(res,u.id);
  return {me:pubUser(u),token};
};
API['POST /api/login']=(req,res,b)=>{
  const username=String(b.username||'').toLowerCase().trim();
  if(!limit('login:'+ip(req),10,600e3)||!limit('login:'+username,10,600e3))throw E(429,'Слишком много попыток. Подожди 10 минут.');
  const u=Object.values(DB.users).find(x=>x.username===username);
  if(!u||u.bot||!u.pass||!checkPass(String(b.password||''),u.pass))throw E(401,'Неверный логин или пароль');
  if(u.banned)throw E(403,'Этот аккаунт заблокирован администратором');
  const token=newSession(res,u.id);return {me:pubUser(u),token};
};
API['POST /api/session/keep']=(req,res,b,u)=>{need(u);return {token:cookies(req).glint||''}};
/* the app also keeps the sign-in on the device: if the browser loses its cookie, it signs back in by itself */
API['POST /api/session/restore']=(req,res,b)=>{
  const t=String(b.token||'');if(!/^[\w-]{20,80}$/.test(t)||!limit('restore:'+ip(req),20,600e3))return {ok:false};
  const s=DB.sessions[sha(t)];if(!s||s.exp<now()||!DB.users[s.uid])return {ok:false};
  s.seen=now();s.exp=now()+SESSION_DAYS*864e5;mark('s:all');setCookie(res,t);return {ok:true};
};
API['POST /api/logout']=(req,res,b)=>{
  const t=cookies(req).glint||String(b&&b.token||'');if(t){delete DB.sessions[sha(t)];mark('s:all')}
  res.setHeader('Set-Cookie','glint=; Path=/; Max-Age=0');return {ok:true};
};
API['GET /api/version']=()=>({v:APP_VERSION});
API['POST /api/block']=(req,res,b,u)=>{
  need(u);const id=String(b.userId||'');if(!DB.users[id]||id===u.id)throw E(404,'Нет такого человека');
  u.blocked=(u.blocked||[]).filter(x=>x!==id);if(b.on)u.blocked.push(id);mark('u:'+u.id);
  /* if a call between them is going on, it ends */
  for(const c of CALLS.values())if((c.a===u.id&&c.b===id)||(c.b===u.id&&c.a===id))endCall(c,'rejected',u.id);
  return {blocked:u.blocked};
};
const needAdmin=(u,p)=>{need(u);if(!isAdmin(u))throw E(403,'Только для администратора');if(p&&!canAdm(u,p))throw E(403,'У вас нет этого права администратора')};
/* an admin can't touch the owner or another admin; the owner can touch anyone but another owner */
const admTouch=(u,x)=>{if(isOwner(x)&&x.id!==u.id)throw E(400,'Это владелец Manasenger');if(isAdmin(x)&&!isOwner(u)&&x.id!==u.id)throw E(400,'Это другой администратор')};
API['GET /api/admin/users']=(req,res,b,u)=>{
  needAdmin(u);
  const msgs={},day=864e5,t0=new Date();t0.setHours(0,0,0,0);let total=0,today=0,week=0;const perDay=Array(7).fill(0);
  for(const [cid,l] of Object.entries(DB.msgs))for(const m of l){if(!m.from||m.sys)continue;msgs[m.from]=(msgs[m.from]||0)+1;total++;
    if(m.ts>=t0.getTime())today++;if(m.ts>=now()-7*day){week++;const d=Math.floor((t0.getTime()+day-m.ts)/day);if(d>=0&&d<7)perDay[6-d]++}}
  const list=Object.values(DB.users).map(x=>({id:x.id,username:x.username,name:x.name,avatar:x.avatar||'',color:x.color,created:x.created||0,lastSeen:x.lastSeen||0,
    online:ONLINE.has(x.id),banned:!!x.banned,admin:isAdmin(x),owner:isOwner(x)||undefined,perms:isAdmin(x)?admPerms(x):undefined,msgs:msgs[x.id]||0,pro:isPro(x),proUntil:x.pro&&x.pro.until||0,
    chats:Object.values(DB.chats).filter(c=>c.members.includes(x.id)&&c.type!=='self').length})).sort((a,b)=>(b.online-a.online)||(b.lastSeen-a.lastSeen));
  const chats=Object.values(DB.chats),o=OPT();
  return {users:list,total:list.length,online:list.filter(x=>x.online).length,banned:list.filter(x=>x.banned).length,
    stats:{msgs:total,today,week,perDay,newWeek:list.filter(x=>x.created>=now()-7*day).length,active:list.filter(x=>x.lastSeen>=now()-day||x.online).length,
      dms:chats.filter(c=>c.type==='dm').length,groups:chats.filter(c=>c.type==='group').length,servers:Object.keys(DB.servers).length,
      sessions:Object.keys(DB.sessions).length,calls:CALLS.size,uptime:now()-START,mem:Math.round(process.memoryUsage().rss/1048576)},
    regClosed:!!o.regClosed,ann:o.ann||null,proWait:proReqs().filter(r=>r.st==='wait').length,my:admPerms(u),owner:isOwner(u),PERMS:ADM_PERMS};
};
/* a notice for everybody: shown at the top of the app until each person closes it */
API['POST /api/admin/announce']=(req,res,b,u)=>{
  needAdmin(u,'ann');const text=String(b.text||'').trim().slice(0,300),o=OPT();
  o.ann=text?{id:rid(6),text,ts:now(),by:u.name}:null;mark('o:main');
  for(const id of SOCKS.keys())sendTo(id,{t:'announce',ann:o.ann});
  return {ann:o.ann};
};
API['POST /api/admin/reg']=(req,res,b,u)=>{needAdmin(u,'reg');OPT().regClosed=!b.open;mark('o:main');return {regClosed:OPT().regClosed}};
/* sign a person out on all their devices (e.g. a lost phone) */
API['POST /api/admin/logout']=(req,res,b,u)=>{
  needAdmin(u,'sessions');const x=DB.users[String(b.userId||'')];if(!x)throw E(404,'Нет такого пользователя');admTouch(u,x);
  kick(x.id,'Администратор завершил все ваши сеансы. Войдите снова','signedout');return {ok:true};
};
/* a forgotten password: the admin gets a temporary one to pass on */
API['POST /api/admin/resetpass']=(req,res,b,u)=>{
  needAdmin(u,'sessions');const x=DB.users[String(b.userId||'')];if(!x)throw E(404,'Нет такого пользователя');admTouch(u,x);
  const pass=Array.from(crypto.randomBytes(8),v=>'abcdefghjkmnpqrstuvwxyz23456789'[v%31]).join('');
  x.pass=hashPass(pass);mark('u:'+x.id);if(x.id!==u.id)kick(x.id,'Пароль сменил администратор. Войдите с новым паролем','signedout');
  return {password:pass};
};
/* the owner appoints an admin and chooses their rights (an empty list takes the admin rights away) */
API['POST /api/admin/role']=(req,res,b,u)=>{need(u);if(!isOwner(u))throw E(403,'Назначать администраторов может только владелец');
  const x=DB.users[String(b.userId||'')];if(!x)throw E(404,'Нет такого пользователя');if(isOwner(x))throw E(400,'У владельца и так все права');
  const perms=[...new Set((Array.isArray(b.perms)?b.perms:[]).map(String).filter(p=>ADM_PERMS[p]))];
  if(perms.length)x.adm=perms;else delete x.adm;mark('u:'+x.id);broadcastUser(x);
  sendTo(x.id,{t:'adm',admin:isAdmin(x),perms:admPerms(x)});
  return {ok:true,perms};
};
API['POST /api/admin/ban']=(req,res,b,u)=>{
  needAdmin(u,'ban');
  const x=DB.users[String(b.userId||'')];if(!x)throw E(404,'Нет такого пользователя');if(x.id===u.id)throw E(400,'Себя заблокировать нельзя');admTouch(u,x);
  x.banned=!!b.on;mark('u:'+x.id);if(x.banned)kick(x.id,'Ваш аккаунт заблокирован администратором');
  return {ok:true,banned:x.banned};
};
const ONCE=new Map(); /* token -> {uid,img|media,exp} : a short-lived private link for one viewing */
API['POST /api/once/open']=(req,res,b,u)=>{
  need(u);const c=DB.chats[String(b.chat||'')];if(!member(c,u.id))throw E(404,'Чат не найден');
  const m=(DB.msgs[c.id]||[]).find(x=>x.id===String(b.id||''));if(!m||!m.once||m.del)throw E(404,'Сообщение не найдено');
  if(m.from===u.id)throw E(403,'Своё одноразовое сообщение посмотреть нельзя');
  if(m.once.gone||(m.once.seen||[]).includes(u.id))throw E(410,'Уже просмотрено');
  m.once.seen=(m.once.seen||[]).concat(u.id);mark('m:'+c.id);
  const t=rid(24);ONCE.set(t,{uid:u.id,img:m.img||null,media:m.media?m.media.url.slice(7):null,exp:now()+15*60e3,native:!!b.native});
  for(const [k,v] of ONCE)if(v.exp<now())ONCE.delete(k);
  /* everyone has seen it: the file is deleted a little later */
  if(c.members.every(x=>x===m.from||m.once.seen.includes(x)))setTimeout(()=>onceGone(c,m),16*60e3);
  toChat(c,{t:'upd',chat:c.id,msg:msgOut(m)});
  return {url:'/once/'+t+(b.native?'?n=1':''),k:m.once.k,dur:m.once.dur||0,w:m.media&&m.media.w,h:m.media&&m.media.h};
};
function onceGone(c,m){
  if(!m.once||m.once.gone)return;m.once.gone=true;
  if(m.img&&!Object.values(DB.msgs).some(l=>l.some(x=>x!==m&&x.img===m.img)))imgForget(m.img.replace(/^\/img\//,''));
  if(m.media){const id=m.media.url.slice(7);mediaDelete(id)}
  delete m.img;delete m.media;mark('m:'+c.id);toChat(c,{t:'upd',chat:c.id,msg:msgOut(m)});
}
async function serveOnce(req,res,t){
  const o=ONCE.get(t),u=userOf(req);
  /* the phone app's protected screen has no sign-in of its own: its private link is enough there */
  if(!o||o.exp<now()||(u?u.id!==o.uid:!o.native))return send(res,404,{error:'Ссылка устарела'});
  if(o.img){const im=await imgBuf(o.img.replace(/^\/img\//,''));if(!im)return send(res,404,{error:'нет'});
    res.writeHead(200,Object.assign({'Content-Type':im.t,'Content-Length':im.b.length,'Cache-Control':'no-store, private','Content-Disposition':'inline'},SEC));return res.end(im.b)}
  if(o.media)return serveMedia(req,res,o.media,true);
  send(res,404,{error:'нет'});
}
API['POST /api/me/bubble']=(req,res,b,u)=>{
  need(u);const st=String(b.s||''),fr=String(b.f||'');
  if(!BUBBLE_STYLES.includes(st)||!BUBBLE_FRAMES.includes(fr))throw E(400,'Нет такого стиля');
  u.bubble=st||fr?{s:st,f:fr}:null;mark('u:'+u.id);broadcastUser(u);return {me:pubUser(u)};
};
API['GET /api/push/key']=()=>({key:PUSH_KEY});
API['POST /api/push/sub']=(req,res,b,u)=>{need(u);
  const s=b&&b.sub;if(!s||typeof s.endpoint!=='string'||!/^https:\/\//.test(s.endpoint)||s.endpoint.length>800||!s.keys||typeof s.keys.p256dh!=='string'||typeof s.keys.auth!=='string')throw E(400,'Плохая подписка');
  const sub={endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh.slice(0,200),auth:s.keys.auth.slice(0,100)}};
  /* one device belongs to one account: remove it from anyone else signed in on it before */
  Object.values(DB.users).forEach(x=>{if(x.id!==u.id&&x.push&&x.push.some(y=>y.endpoint===sub.endpoint)){x.push=x.push.filter(y=>y.endpoint!==sub.endpoint);mark('u:'+x.id)}});
  u.push=(u.push||[]).filter(x=>x.endpoint!==sub.endpoint);u.push.push(sub);u.push=u.push.slice(-8);mark('u:'+u.id);return {ok:true};
};
API['POST /api/push/unsub']=(req,res,b,u)=>{need(u);const e=String(b&&b.endpoint||'');u.push=(u.push||[]).filter(x=>x.endpoint!==e);mark('u:'+u.id);return {ok:true}};
/* "Decline" pressed right on the call notification */
API['POST /api/call/reject']=(req,res,b,u)=>{need(u);const call=CALLS.get(String(b&&b.callId||''));if(call&&call.b===u.id&&call.state==='ringing')endCall(call,'rejected',u.id);return {ok:true}};
API['POST /api/chats/mute']=(req,res,b,u)=>{need(u);const c=DB.chats[String(b&&b.chat||'')];if(!member(c,u.id))throw E(404,'Чат не найден');c.muted=(c.muted||[]).filter(x=>x!==u.id);if(b.on)c.muted.push(u.id);mark('c:'+c.id);return {chat:chatFor(c,u.id)}};
API['GET /api/me']=(req,res,b,u)=>{
  if(!u)return {me:null};
  renewSession(req,res);
  selfChat(u);
  const chats=Object.values(DB.chats).filter(c=>member(c,u.id)).map(c=>chatFor(c,u.id));
  const ids=new Set();chats.forEach(c=>c.members.forEach(m=>ids.add(m)));
  const servers=Object.values(DB.servers).filter(g=>g.members.includes(u.id));
  servers.forEach(g=>g.members.forEach(m=>ids.add(m)));
  Object.keys(u.contacts||{}).forEach(i=>ids.add(i));ids.add(AI_ID);
  return {me:Object.assign(pubUser(u),{online:true,admin:isAdmin(u)||undefined,perms:isAdmin(u)?admPerms(u):undefined,owner:isOwner(u)||undefined,blocked:u.blocked||[],ghost:!!u.ghost,proUntil:u.pro&&u.pro.until||0}),chats,servers:servers.map(g=>serverOut(g,u.id)),packs:userPacks(u),contacts:u.contacts||{},stars:u.stars||[],tz:TZ,ann:OPT().ann||null,
    users:[...ids].map(i=>pubUser(DB.users[i])).filter(Boolean)};
};
API['POST /api/profile']=(req,res,b,u)=>{
  need(u);
  if(b.name!==undefined)u.name=cleanName(b.name)||u.username;
  if(b.bio!==undefined)u.bio=String(b.bio||'').slice(0,140);
  /* Pro: an emoji status next to the avatar */
  /* status: any emoji or any sticker picture next to the avatar (Pro), and a short text under the name (everyone) */
  if(b.emo!==undefined){const e=String(b.emo||'').trim();if(e&&!isPro(u))throw E(402,'Эмодзи и стикер в статусе — в Manasenger Pro');
    if(e&&!(/^\/img\/[A-Za-z0-9._-]{4,80}$/.test(e)||(e.length<=16&&!/[\p{L}\p{N}<>&"']/u.test(e)&&/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(e))))throw E(400,'Нужен один эмодзи или стикер');u.emo=e}
  if(b.stt!==undefined){const t=String(b.stt||'').replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,70);if(t)u.stt=t;else delete u.stt}
  /* profile look: colour and layout, everyone sees it */
  if(b.color!==undefined){const c=String(b.color||'');if(!/^#[0-9a-f]{6}$/i.test(c))throw E(400,'Нужен цвет');u.color=c.toLowerCase()}
  if(b.pl!==undefined){const x=b.pl&&typeof b.pl==='object'?b.pl:{},o={};
    const pick=(k,vals)=>{if(vals.includes(x[k])&&x[k]!==vals[0])o[k]=x[k]};
    pick('ava',['circle','squircle','square']);pick('pos',['left','center']);pick('bn',['norm','tall','short']);pick('nfx',['none','grad','glow','rainbow']);pick('font',['sys','round','serif','mono','hand']);
    if(o.nfx&&!isPro(u))throw E(402,'Эффекты имени — в Manasenger Pro');
    if(Object.keys(o).length)u.pl=o;else delete u.pl}
  if(b.avatar!==undefined){const gif=String(b.avatar||'').startsWith('data:image/gif');if(gif&&!isPro(u))throw E(402,'Анимированная аватарка — в Manasenger Pro');
    const a=cleanImg(b.avatar,gif);if(a.length>(gif?2.1e6:300e3))throw E(413,'Аватар слишком большой');u.avatar=a?putImg(a):'';
    if(u.avatarVid){const old=u.avatarVid.slice(7);delete u.avatarVid;mediaDelete(old)}}
  /* Pro: a video avatar of any length (an uploaded video + its first frame as the picture for lists) */
  if(b.avatarVid!==undefined){const old=u.avatarVid?u.avatarVid.slice(7):null;
    if(!b.avatarVid){delete u.avatarVid}
    else{if(!isPro(u))throw E(402,'Видео-аватарка — в Manasenger Pro');const id=String(b.avatarVid.url||'').replace(/^\/media\//,''),m=DB.media[id];
      if(!m||m.owner!==u.id||m.kind!=='video')throw E(400,'Видео не найдено');const pi=cleanImg(b.avatarVid.poster);if(!pi||pi.length>400e3)throw E(400,'Нужна картинка из видео');
      u.avatar=putImg(pi);u.avatarVid='/media/'+id;m.keep=1;mark('x:'+id)}
    if(old&&('/media/'+old)!==u.avatarVid)mediaDelete(old)}
  /* a banner at the top of the profile: a picture for everybody, an animated GIF with Pro */
  const dropBV=()=>{if(u.bannerVid){const old=u.bannerVid.slice(7);delete u.bannerVid;mediaDelete(old)}};
  /* Pro: a video banner of any length (the video plays in a loop, its first frame is the picture until it loads) */
  if(b.bannerVid){if(!isPro(u))throw E(402,'Видео-баннер — в Manasenger Pro');const id=String(b.bannerVid.url||'').replace(/^\/media\//,''),m=DB.media[id];
    if(!m||m.owner!==u.id||m.kind!=='video')throw E(400,'Видео не найдено');const pi=cleanImg(b.bannerVid.poster);if(!pi||pi.length>600e3)throw E(400,'Нужна картинка из видео');
    if(u.bannerVid!=='/media/'+id)dropBV();u.banner=putImg(pi);u.bannerVid='/media/'+id;m.keep=1;mark('x:'+id)}
  else if(b.banner!==undefined)dropBV();
  if(b.banner!==undefined){if(!b.banner)delete u.banner;
    else{const gif=String(b.banner).startsWith('data:image/gif');if(gif&&!isPro(u))throw E(402,'Анимированный баннер — в Manasenger Pro');
      const bn=cleanImg(b.banner,true);if(!bn||bn.length>(gif?2.2e6:1.1e6))throw E(413,'Баннер слишком большой');u.banner=putImg(bn)}}
  /* Pro: the colour of the ring around the avatar — a ready style or your own colour */
  if(b.ring!==undefined){const r2=String(b.ring||'');if(r2&&!isPro(u))throw E(402,'Цвет обводки — в Manasenger Pro');
    if(r2&&!/^(rainbow|gold|fire|ice|neon|emerald|violet|sunset|mono|#[0-9a-fA-F]{6})$/.test(r2))throw E(400,'Нет такого цвета');u.ring=r2||undefined}
  if(b.newPassword){
    if(!checkPass(String(b.password||''),u.pass))throw E(401,'Текущий пароль неверный');
    if(String(b.newPassword).length<6)throw E(400,'Новый пароль — минимум 6 символов');
    u.pass=hashPass(String(b.newPassword));
  }
  mark('u:'+u.id);broadcastUser(u);return {me:pubUser(u)};
};
API['GET /api/users/search']=(req,res,b,u,q)=>{
  need(u);const s=String(q.get('q')||'').toLowerCase().replace(/^@/,'').trim();if(s.length<2)return {users:[]};
  return {users:Object.values(DB.users).filter(x=>x.id!==u.id&&(x.username.includes(s)||x.name.toLowerCase().includes(s))).slice(0,20).map(pubUser)};
};
API['POST /api/chats/dm']=(req,res,b,u)=>{
  need(u);const o=DB.users[String(b.userId||'')];if(!o||o.id===u.id)throw E(404,'Пользователь не найден');
  let c=Object.values(DB.chats).find(x=>x.type==='dm'&&member(x,u.id)&&member(x,o.id));
  if(!c){c={id:'c'+rid(6),type:'dm',members:[u.id,o.id],created:now(),read:{}};DB.chats[c.id]=c;DB.msgs[c.id]=[];mark('c:'+c.id);mark('m:'+c.id);pushChat(c)}
  return {chat:chatFor(c,u.id),users:[pubUser(o)]};
};
API['POST /api/chats/group']=(req,res,b,u)=>{
  need(u);const name=cleanName(b.name);if(!name)throw E(400,'Назови группу');
  const ids=[...new Set([u.id].concat((b.members||[]).map(String)))].filter(i=>DB.users[i]).slice(0,50);
  if(ids.length<2)throw E(400,'Добавь хотя бы одного участника');
  const c={id:'c'+rid(6),type:'group',name,members:ids,admin:u.id,created:now(),read:{},color:COLORS[crypto.randomInt(COLORS.length)]};
  DB.chats[c.id]=c;DB.msgs[c.id]=[];mark('c:'+c.id);mark('m:'+c.id);
  addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} создал(а) группу «${name}»`});
  pushChat(c);return {chat:chatFor(c,u.id),users:ids.map(i=>pubUser(DB.users[i]))};
};
API['POST /api/chats/leave']=(req,res,b,u)=>{
  need(u);const c=DB.chats[String(b.chat||'')];if(!member(c,u.id)||c.type!=='group')throw E(404,'Группа не найдена');
  c.members=c.members.filter(i=>i!==u.id);mark('c:'+c.id);
  addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} вышел(а) из группы`});pushChat(c);return {ok:true};
};
/* groups: anyone in the group can add people; the creator can sign members (a title next to the name), rename and remove */
function groupOf(id,u,admin){
  const c=DB.chats[String(id||'')];if(!member(c,u.id)||c.type!=='group')throw E(404,'Группа не найдена');
  if(admin&&c.admin!==u.id)throw E(403,'Это может только создатель группы');return c;
}
API['POST /api/chats/add']=(req,res,b,u)=>{
  need(u);const c=groupOf(b.chat,u);if(!limit('gadd:'+u.id,30,600e3))throw E(429,'Слишком часто');
  const ids=[...new Set((b.members||[]).map(String))].filter(i=>DB.users[i]&&!c.members.includes(i));
  if(!ids.length)throw E(400,'Выбери, кого добавить');
  if(c.members.length+ids.length>200)throw E(400,'В группе максимум 200 человек');
  c.members.push(...ids);mark('c:'+c.id);
  addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} добавил(а) ${ids.map(i=>DB.users[i].name).join(', ')}`});
  pushChat(c);return {chat:chatFor(c,u.id),users:c.members.map(i=>pubUser(DB.users[i])).filter(Boolean)};
};
API['POST /api/chats/remove']=(req,res,b,u)=>{
  need(u);const c=groupOf(b.chat,u,true);const id=String(b.userId||'');
  if(id===u.id||!c.members.includes(id))throw E(400,'Нельзя');
  const gone=DB.users[id];addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} удалил(а) ${gone?gone.name:'участника'}`});
  c.members=c.members.filter(i=>i!==id);if(c.titles)delete c.titles[id];mark('c:'+c.id);
  sendTo(id,{t:'chat',chat:Object.assign(chatFor(c,id),{members:c.members}),users:[]});pushChat(c);return {ok:true};
};
API['POST /api/chats/title']=(req,res,b,u)=>{
  need(u);const c=groupOf(b.chat,u,true);const id=String(b.userId||'');if(!c.members.includes(id))throw E(404,'Нет такого участника');
  const t=cleanName(b.title).slice(0,24);c.titles=c.titles||{};if(t)c.titles[id]=t;else delete c.titles[id];
  mark('c:'+c.id);pushChat(c);return {chat:chatFor(c,u.id)};
};
API['POST /api/chats/avatar']=(req,res,b,u)=>{
  need(u);const c=groupOf(b.chat,u,true);const im=b.img?cleanImg(b.img):'';if(b.img&&!im)throw E(400,'Не получилось загрузить картинку');
  c.avatar=im?putImg(im):'';mark('c:'+c.id);addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} ${c.avatar?'сменил(а) фото':'убрал(а) фото'} группы`});pushChat(c);return {chat:chatFor(c,u.id)};
};
API['POST /api/chats/rename']=(req,res,b,u)=>{
  need(u);const c=groupOf(b.chat,u,true);const n=cleanName(b.name);if(!n)throw E(400,'Пустое название');
  c.name=n;mark('c:'+c.id);addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} переименовал(а) группу в «${n}»`});pushChat(c);return {chat:chatFor(c,u.id)};
};
API['GET /api/messages']=(req,res,b,u,q)=>{
  need(u);const c=DB.chats[String(q.get('chat')||'')];if(!member(c,u.id))throw E(404,'Чат не найден');
  const before=+q.get('before')||Infinity,ms=DB.msgs[c.id]||[];
  const list=ms.filter(m=>m.ts<before);
  return {messages:list.slice(-PAGE).map(msgOut),more:list.length>PAGE};
};
API['GET /api/calls']=(req,res,b,u)=>{
  need(u);const out=[];
  for(const c of Object.values(DB.chats)){
    if(!member(c,u.id)||c.type!=='dm')continue;
    const other=c.members.find(x=>x!==u.id);
    for(const m of DB.msgs[c.id]||[])if(m.call)out.push({chat:c.id,user:other,ts:m.ts,out:m.from===u.id,kind:m.call.kind,dur:m.call.dur,missed:m.call.missed});
  }
  out.sort((a,b)=>b.ts-a.ts);
  const list=out.slice(0,60);
  return {calls:list,users:[...new Set(list.map(x=>x.user))].map(i=>pubUser(DB.users[i])).filter(Boolean)};
};

/* ---------- sticker packs: anyone can make packs from photos and share them; friends add a pack with one tap ---------- */
const MAX_STICKER=260e3,PACK_MAX=120,OWN_PACKS=30,HAVE_PACKS=60;
function cleanSticker(v,pro){
  const s=String(v||'');const gif=s.startsWith('data:image/gif');
  /* Pro: animated stickers (GIF made from your video or GIF), up to 1,5 MB */
  if(gif&&!pro)throw E(402,'Анимированные стикеры — в Manasenger Pro');
  if(s.length>(gif?1.5e6:MAX_STICKER)*1.37)throw E(413,'Стикер слишком большой');
  if(!/^data:image\/(png|webp|jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(s))throw E(400,'Это не картинка');
  return s;
}
const packOut=(p,uid)=>({id:p.id,name:p.name,owner:p.owner,ownerName:(DB.users[p.owner]||{}).name||'',stickers:p.stickers,mine:p.owner===uid});
function userPacks(u){
  const l=(u.packs||[]).filter(id=>DB.packs[id]);
  if(u.packs&&l.length!==u.packs.length){u.packs=l;mark('u:'+u.id)}
  return l.map(id=>packOut(DB.packs[id],u.id));
}
function packOf(id,u,own){
  const p=DB.packs[String(id||'')];if(!p)throw E(404,'Набор не найден');
  if(own&&p.owner!==u.id)throw E(403,'Менять набор может только его автор');
  return p;
}
function pushPack(p){for(const x of Object.values(DB.users))if((x.packs||[]).includes(p.id))sendTo(x.id,{t:'pack',pack:packOut(p,x.id)})}
API['POST /api/packs']=(req,res,b,u)=>{
  need(u);if(!limit('pk:'+u.id,20,3600e3))throw E(429,'Слишком много наборов за час');
  const name=cleanName(b.name);if(!name)throw E(400,'Назови набор');
  if(Object.values(DB.packs).filter(p=>p.owner===u.id).length>=OWN_PACKS)throw E(400,`Не больше ${OWN_PACKS} своих наборов`);
  const p={id:'p'+rid(6),name,owner:u.id,stickers:[],created:now()};DB.packs[p.id]=p;mark('p:'+p.id);
  u.packs=[p.id].concat(u.packs||[]);mark('u:'+u.id);
  return {pack:packOut(p,u.id),packs:userPacks(u)};
};
API['GET /api/packs/get']=(req,res,b,u,q)=>{need(u);const p=packOf(q.get('id'),u);return {pack:packOut(p,u.id),have:(u.packs||[]).includes(p.id)}};
API['POST /api/packs/install']=(req,res,b,u)=>{
  need(u);const p=packOf(b.pack,u);u.packs=u.packs||[];
  if(!u.packs.includes(p.id)){if(u.packs.length>=HAVE_PACKS)throw E(400,`Не больше ${HAVE_PACKS} наборов`);u.packs.push(p.id);mark('u:'+u.id)}
  return {packs:userPacks(u)};
};
API['POST /api/packs/remove']=(req,res,b,u)=>{
  need(u);const p=packOf(b.pack,u);
  if(p.owner===u.id&&b.everywhere){delete DB.packs[p.id];mark('p:'+p.id)} /* the author deletes it for everyone */
  u.packs=(u.packs||[]).filter(i=>i!==p.id);mark('u:'+u.id);return {packs:userPacks(u)};
};
API['POST /api/packs/rename']=(req,res,b,u)=>{
  need(u);const p=packOf(b.pack,u,true);const n=cleanName(b.name);if(!n)throw E(400,'Пустое название');
  p.name=n;mark('p:'+p.id);pushPack(p);return {packs:userPacks(u)};
};
API['POST /api/packs/add']=(req,res,b,u)=>{
  need(u);if(!limit('stk:'+u.id,60,600e3))throw E(429,'Слишком много стикеров подряд');
  const p=packOf(b.pack,u,true);
  if(p.stickers.length>=PACK_MAX)throw E(400,`В наборе максимум ${PACK_MAX} стикеров`);
  let img;
  if(b.fromMsg){ /* save a sticker someone sent into your own pack */
    const c=DB.chats[String(b.chat||'')];if(!member(c,u.id))throw E(404,'Чат не найден');
    const m=(DB.msgs[c.id]||[]).find(x=>x.id===String(b.fromMsg));if(!m||!(m.sticker||m.img))throw E(404,'Стикер не найден');
    img=m.sticker||m.img;
  }else img=putImg(cleanSticker(b.img,isPro(u)));
  if(p.stickers.some(x=>x.img===img))throw E(409,'Этот стикер уже есть в наборе');
  p.stickers.push({id:'s'+rid(6),img});mark('p:'+p.id);pushPack(p);
  return {packs:userPacks(u)};
};
API['POST /api/packs/del']=(req,res,b,u)=>{
  need(u);const p=packOf(b.pack,u,true);p.stickers=p.stickers.filter(x=>x.id!==String(b.id||''));mark('p:'+p.id);pushPack(p);return {packs:userPacks(u)};
};

/* ---------- contacts: save people under your own names ---------- */
API['POST /api/contacts']=(req,res,b,u)=>{
  need(u);const o=DB.users[String(b.userId||'')];if(!o||o.id===u.id)throw E(404,'Пользователь не найден');
  u.contacts=u.contacts||{};
  if(!u.contacts[o.id]&&Object.keys(u.contacts).length>=1000)throw E(400,'Слишком много контактов');
  u.contacts[o.id]=cleanName(b.name)||o.name;mark('u:'+u.id);
  return {contacts:u.contacts,user:pubUser(o)};
};
API['POST /api/contacts/delete']=(req,res,b,u)=>{need(u);if(u.contacts){delete u.contacts[String(b.userId||'')];mark('u:'+u.id)}return {contacts:u.contacts||{}}};
API['GET /api/users/find']=(req,res,b,u,q)=>{ /* exact login, for "add contact" */
  need(u);const s=String(q.get('u')||'').toLowerCase().replace(/^@/,'').trim();
  const o=Object.values(DB.users).find(x=>x.username===s);if(!o)throw E(404,'Нет пользователя с логином @'+s);return {user:pubUser(o)};
};

/* the friends map was removed: positions people shared earlier are wiped once at start (see dropGeo) */
function dropGeo(){for(const u of Object.values(DB.users)){if(u.geo||u.mapf||u.geoTok){delete u.geo;delete u.mapf;delete u.geoTok;mark('u:'+u.id)}}}

/* ---------- Saved Messages: a chat with yourself; stars mark important messages in any chat ---------- */
function selfChat(u){
  let c=Object.values(DB.chats).find(x=>x.type==='self'&&x.members[0]===u.id);
  if(!c){c={id:'c'+rid(6),type:'self',members:[u.id],created:now(),read:{}};DB.chats[c.id]=c;DB.msgs[c.id]=[];mark('c:'+c.id);mark('m:'+c.id)}
  return c;
}
API['GET /api/starred']=(req,res,b,u)=>{
  need(u);const out=[],ids=new Set();
  for(const k of (u.stars||[]).slice().reverse()){
    const [cid,mid]=k.split(':'),c=DB.chats[cid];if(!member(c,u.id))continue;
    const m=(DB.msgs[cid]||[]).find(x=>x.id===mid);if(!m||m.del)continue;
    out.push({chat:cid,msg:m});ids.add(m.from);
  }
  return {items:out,users:[...ids].map(i=>pubUser(DB.users[i])).filter(Boolean)};
};

/* ---------- stories: a photo for 24 hours, seen by the people you chat with and your contacts ---------- */
const STORY_TTL=24*3600e3;
function partners(uid){ /* people in private chats and groups with this user, and anyone who saved them as a contact */
  const s=new Set();
  for(const c of Object.values(DB.chats))if((c.type==='dm'||c.type==='group')&&member(c,uid))c.members.forEach(m=>s.add(m));
  const u=DB.users[uid];if(u&&u.contacts)Object.keys(u.contacts).forEach(i=>s.add(i));
  s.delete(uid);return s;
}
const canSeeStory=(s,uid)=>s.user===uid||(partners(s.user).has(uid)&&!((DB.users[s.user]||{}).blocked||[]).includes(uid));
const storyOut=(s,uid)=>({id:s.id,user:s.user,img:s.img,ts:s.ts,exp:s.exp,seen:!!(s.views||{})[uid],views:s.user===uid?Object.keys(s.views||{}).length:undefined});
API['GET /api/stories']=(req,res,b,u)=>{
  need(u);const t=now(),list=[],ids=new Set();
  const P=new Map(); /* author -> can this person see their stories */
  for(const s of Object.values(DB.stories)){
    if(s.exp<t)continue;
    if(s.user!==u.id){if(!P.has(s.user))P.set(s.user,partners(s.user).has(u.id));if(!P.get(s.user))continue}
    list.push(storyOut(s,u.id));ids.add(s.user);
  }
  list.sort((a,b)=>a.ts-b.ts);
  return {stories:list,users:[...ids].map(i=>pubUser(DB.users[i])).filter(Boolean)};
};
API['POST /api/stories']=(req,res,b,u)=>{
  need(u);if(!limit('story:'+u.id,30,864e5))throw E(429,'Слишком много историй за день');
  const d=cleanImg(b.img);if(!d)throw E(400,'Нет картинки');
  const s={id:'t'+rid(7),user:u.id,img:putImg(d),ts:now(),exp:now()+STORY_TTL,views:{}};
  DB.stories[s.id]=s;mark('t:'+s.id);
  const out=storyOut(s,null);
  partners(u.id).forEach(i=>sendTo(i,{t:'story',story:out,user:pubUser(u)}));
  sendTo(u.id,{t:'story',story:storyOut(s,u.id),user:pubUser(u)});
  return {story:storyOut(s,u.id)};
};
API['POST /api/stories/view']=(req,res,b,u)=>{
  need(u);const s=DB.stories[String(b.id||'')];if(!s||!canSeeStory(s,u.id))throw E(404,'История недоступна');
  if(s.user!==u.id&&!(s.views||{})[u.id]){s.views=s.views||{};s.views[u.id]=now();mark('t:'+s.id);sendTo(s.user,{t:'story-views',id:s.id,views:Object.keys(s.views).length})}
  return {ok:true};
};
API['GET /api/stories/viewers']=(req,res,b,u,q)=>{
  need(u);const s=DB.stories[String(q.get('id')||'')];if(!s||s.user!==u.id)throw E(404,'История недоступна');
  const l=Object.entries(s.views||{}).sort((a,b)=>b[1]-a[1]);
  return {viewers:l.map(([id,ts])=>({id,ts})),users:l.map(([id])=>pubUser(DB.users[id])).filter(Boolean)};
};
API['POST /api/stories/delete']=(req,res,b,u)=>{
  need(u);const s=DB.stories[String(b.id||'')];if(!s||s.user!==u.id)throw E(404,'История не найдена');
  dropStory(s);return {ok:true};
};
API['POST /api/stories/reply']=(req,res,b,u)=>{ /* answer a story: the message goes to the author's private chat with a small picture of the story */
  need(u);if(!limit('msg:'+u.id,30,10e3))throw E(429,'Слишком быстро');
  const s=DB.stories[String(b.id||'')];if(!s||s.exp<now()||!canSeeStory(s,u.id)||s.user===u.id)throw E(404,'История недоступна');
  const text=String(b.text||'').slice(0,MAX_TEXT).trim();if(!text)throw E(400,'Пустое сообщение');
  const o=DB.users[s.user];let c=Object.values(DB.chats).find(x=>x.type==='dm'&&member(x,u.id)&&member(x,o.id));
  if(!c){c={id:'c'+rid(6),type:'dm',members:[u.id,o.id],created:now(),read:{}};DB.chats[c.id]=c;DB.msgs[c.id]=[];mark('c:'+c.id);mark('m:'+c.id);pushChat(c)}
  if(dmBlocked(c,u.id))throw E(403,'Этот человек ограничил вам сообщения');
  const msg={id:'m'+rid(8),from:u.id,ts:now(),text,story:{id:s.id,img:s.img}};
  if(!s.replied){s.replied=true;mark('t:'+s.id)}
  sendMsgTo(c,u,msg);return {chat:c.id};
};
function dropStory(s){delete DB.stories[s.id];mark('t:'+s.id);
  if(!s.replied)dropImg(s.img); /* keep the picture if a reply in a chat still shows it */
  sendTo(s.user,{t:'story-gone',id:s.id});partners(s.user).forEach(i=>sendTo(i,{t:'story-gone',id:s.id}))}
setInterval(()=>{const t=now();for(const s of Object.values(DB.stories))if(s.exp<t)dropStory(s)},60e3).unref();

/* STUN finds the public address; TURN relays the call when two networks cannot connect directly
   (mobile internet, many home routers). Without TURN, calls between some people never connect.
   Relay passwords are fetched by the server from one of these (keys go into Render → Environment):
   - Cloudflare:  CF_TURN_KEY_ID + CF_TURN_TOKEN          (1000 GB a month free)
   - Open Relay:  METERED_APP + METERED_API_KEY           (20 GB a month free)
   - your own:    TURN_URL + TURN_USERNAME + TURN_CREDENTIAL */
let ICE_CACHE={at:0,list:null,src:''};
async function relayServers(){
  if(ICE_CACHE.list&&Date.now()-ICE_CACHE.at<6*3600e3)return ICE_CACHE.list;
  const out=[];let src='';
  try{
    if(process.env.CF_TURN_KEY_ID&&process.env.CF_TURN_TOKEN){
      const r=await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${process.env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`,{method:'POST',headers:{Authorization:'Bearer '+process.env.CF_TURN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({ttl:86400}),signal:AbortSignal.timeout(6000)});
      const j=await r.json();const l=j.iceServers?[].concat(j.iceServers):[];if(l.length){out.push(...l);src='Cloudflare'}
    }
  }catch(e){console.error('[turn] cloudflare',e.message)}
  try{
    if(!out.length&&process.env.METERED_API_KEY){
      const app=String(process.env.METERED_APP||'').replace(/\.metered\.live.*$/,'').replace(/^https?:\/\//,'');
      const r=await fetch(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(process.env.METERED_API_KEY)}`,{signal:AbortSignal.timeout(6000)});
      const l=await r.json();if(Array.isArray(l)&&l.length){out.push(...l);src='Open Relay'}
    }
  }catch(e){console.error('[turn] metered',e.message)}
  if(process.env.TURN_URL){out.push({urls:process.env.TURN_URL.split(','),username:process.env.TURN_USERNAME||'',credential:process.env.TURN_CREDENTIAL||''});src=src||'свой TURN'}
  if(out.length)ICE_CACHE={at:Date.now(),list:out,src};
  else ICE_CACHE={at:Date.now()-5.5*3600e3,list:[],src:''}; /* try again in half an hour */
  return out;
}
API['GET /api/ice']=async(req,res,b,u)=>{
  need(u);
  const s=[{urls:['stun:stun.l.google.com:19302','stun:stun.cloudflare.com:3478']}].concat(await relayServers());
  return {iceServers:s,relay:s.length>1};
};
function need(u){if(!u)throw E(401,'Войди в аккаунт')}
const ip=req=>String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();


/* ---------- servers: text channels (stored as chats) and voice channels ---------- */
const VOICE=new Map(); /* voice channel id -> Map(userId -> {mute,deaf,ws}) */
function serverOut(g,uid){
  return {id:g.id,name:g.name,color:g.color,avatar:g.avatar||'',owner:g.owner,members:g.members,invite:g.owner===uid?g.invite:'',
    channels:g.channels.map(ch=>ch.type==='voice'?{id:ch.id,type:'voice',name:ch.name,users:voiceUsers(ch.id)}:{id:ch.id,type:'text',name:ch.name})};
}
const voiceUsers=cid=>[...(VOICE.get(cid)||new Map()).entries()].map(([id,v])=>({id,mute:!!v.mute,deaf:!!v.deaf,screen:!!v.screen}));
function pushServer(g,extra){
  g.members.forEach(m=>sendTo(m,Object.assign({t:'server',server:serverOut(g,m),users:g.members.map(i=>pubUser(DB.users[i])).filter(Boolean)},extra||{})));
}
const cleanChan=v=>String(v||'').toLowerCase().replace(/[\u0000-\u001f\u007f]/g,'').trim().replace(/\s+/g,'-').slice(0,32);
function serverOf(id,u,owner){
  const g=DB.servers[String(id||'')];
  if(!g||!g.members.includes(u.id))throw E(404,'Сервер не найден');
  if(owner&&g.owner!==u.id)throw E(403,'Это может только создатель сервера');
  return g;
}
function addTextChannel(g,name){
  const c={id:'c'+rid(6),type:'channel',server:g.id,name,members:g.members.slice(),created:now(),read:{}};
  DB.chats[c.id]=c;DB.msgs[c.id]=[];mark('c:'+c.id);mark('m:'+c.id);
  g.channels.push({id:c.id,type:'text',name});return c;
}
function syncMembers(g){
  g.channels.forEach(ch=>{if(ch.type==='text'&&DB.chats[ch.id]){DB.chats[ch.id].members=g.members.slice();mark('c:'+ch.id)}});
  mark('g:'+g.id);
}
API['POST /api/servers']=(req,res,b,u)=>{
  need(u);if(!limit('srv:'+u.id,10,3600e3))throw E(429,'Слишком много серверов за час');
  const name=cleanName(b.name);if(!name)throw E(400,'Назови сервер');
  if(Object.values(DB.servers).filter(g=>g.owner===u.id).length>=20)throw E(400,'Не больше 20 своих серверов');
  const g={id:'g'+rid(6),name,owner:u.id,members:[u.id],color:COLORS[crypto.randomInt(COLORS.length)],invite:rid(6),channels:[],created:now()};
  DB.servers[g.id]=g;
  const c=addTextChannel(g,'общий');
  g.channels.push({id:'v'+rid(6),type:'voice',name:'Голосовой'});
  mark('g:'+g.id);
  addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} создал(а) сервер «${name}»`});
  pushServer(g);pushChat(c);return {server:serverOut(g,u.id)};
};
API['GET /api/servers/preview']=(req,res,b,u,q)=>{
  need(u);const code=String(q.get('code')||'');
  const g=Object.values(DB.servers).find(x=>x.invite&&x.invite===code);if(!g)throw E(404,'Приглашение недействительно');
  return {id:g.id,name:g.name,color:g.color,members:g.members.length,joined:g.members.includes(u.id)};
};
API['POST /api/servers/join']=(req,res,b,u)=>{
  need(u);if(!limit('join:'+u.id,20,3600e3))throw E(429,'Слишком много попыток');
  const code=String(b.code||'');const g=Object.values(DB.servers).find(x=>x.invite&&x.invite===code);
  if(!g)throw E(404,'Приглашение недействительно');
  if(!g.members.includes(u.id)){
    if(g.members.length>=200)throw E(400,'Сервер заполнен');
    g.members.push(u.id);syncMembers(g);
    const first=g.channels.find(ch=>ch.type==='text');
    if(first&&DB.chats[first.id])addMsg(DB.chats[first.id],{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} присоединился(ась) к серверу`});
    pushServer(g);g.channels.forEach(ch=>{if(ch.type==='text'&&DB.chats[ch.id])pushChat(DB.chats[ch.id])});
  }
  return {server:serverOut(g,u.id)};
};
API['POST /api/servers/leave']=(req,res,b,u)=>{
  need(u);const g=serverOf(b.server,u);
  if(g.owner===u.id)throw E(400,'Создатель не может выйти. Удали сервер в его настройках.');
  leaveVoiceOf(u.id,g);
  const before=g.members.slice();
  g.members=g.members.filter(i=>i!==u.id);syncMembers(g);
  const first=g.channels.find(ch=>ch.type==='text');
  if(first&&DB.chats[first.id])addMsg(DB.chats[first.id],{id:'m'+rid(8),from:u.id,ts:now(),sys:`${u.name} покинул(а) сервер`});
  sendTo(u.id,{t:'server-gone',server:g.id});pushServer(g);return {ok:true};
};
API['POST /api/servers/update']=(req,res,b,u)=>{
  need(u);const g=serverOf(b.server,u,true);
  if(b.name!==undefined){const n=cleanName(b.name);if(!n)throw E(400,'Пустое название');g.name=n}
  if(b.newInvite)g.invite=rid(6);
  if(b.avatar!==undefined){const im=b.avatar?cleanImg(b.avatar):'';if(b.avatar&&!im)throw E(400,'Не получилось загрузить картинку');g.avatar=im?putImg(im):''}
  mark('g:'+g.id);pushServer(g);return {server:serverOut(g,u.id)};
};
API['POST /api/servers/delete']=(req,res,b,u)=>{
  need(u);const g=serverOf(b.server,u,true);
  g.channels.forEach(ch=>{
    if(ch.type==='text'){delete DB.chats[ch.id];delete DB.msgs[ch.id];mark('c:'+ch.id);mark('m:'+ch.id)}
    else closeVoice(ch.id);
  });
  const members=g.members.slice();delete DB.servers[g.id];mark('g:'+g.id);
  members.forEach(m=>sendTo(m,{t:'server-gone',server:g.id}));return {ok:true};
};
API['POST /api/servers/channel']=(req,res,b,u)=>{
  need(u);const g=serverOf(b.server,u,true);
  if(g.channels.length>=50)throw E(400,'Не больше 50 каналов');
  const type=b.type==='voice'?'voice':'text';
  const name=type==='voice'?cleanName(b.name):cleanChan(b.name);if(!name)throw E(400,'Назови канал');
  if(type==='text'){const c=addTextChannel(g,name);pushChat(c)}
  else g.channels.push({id:'v'+rid(6),type:'voice',name});
  mark('g:'+g.id);pushServer(g);return {server:serverOut(g,u.id)};
};
API['POST /api/servers/channel/delete']=(req,res,b,u)=>{
  need(u);const g=serverOf(b.server,u,true);
  const ch=g.channels.find(x=>x.id===String(b.channel||''));if(!ch)throw E(404,'Канал не найден');
  if(ch.type==='text'&&g.channels.filter(x=>x.type==='text').length<=1)throw E(400,'Должен остаться хотя бы один текстовый канал');
  g.channels=g.channels.filter(x=>x!==ch);
  if(ch.type==='text'){delete DB.chats[ch.id];delete DB.msgs[ch.id];mark('c:'+ch.id);mark('m:'+ch.id)}else closeVoice(ch.id);
  mark('g:'+g.id);pushServer(g,{removed:ch.id});return {ok:true};
};

/* voice: everyone in a channel connects to everyone (mesh); the server keeps the list and passes signals */
const VOICE_MAX=8;
function serverOfVoice(cid){return Object.values(DB.servers).find(g=>g.channels.some(ch=>ch.id===cid&&ch.type==='voice'))}
function voiceBroadcast(cid){const g=serverOfVoice(cid);if(g)g.members.forEach(m=>sendTo(m,{t:'voice',server:g.id,channel:cid,users:voiceUsers(cid)}))}
function voiceLeave(uid,cid,quiet){
  const room=VOICE.get(cid);if(!room||!room.has(uid))return;
  room.delete(uid);if(!room.size)VOICE.delete(cid);
  room.forEach((v,other)=>sendTo(other,{t:'vpeer-left',channel:cid,user:uid}));
  if(!quiet)voiceBroadcast(cid);
}
function voiceChannelOf(uid){for(const [cid,room] of VOICE)if(room.has(uid))return cid;return null}
function leaveVoiceOf(uid,g){g.channels.forEach(ch=>{if(ch.type==='voice'&&VOICE.get(ch.id)&&VOICE.get(ch.id).has(uid)){const r=VOICE.get(ch.id).get(uid);voiceLeave(uid,ch.id);if(r.ws&&r.ws.readyState===1)r.ws.send(JSON.stringify({t:'vkicked',channel:ch.id}))}})}
function closeVoice(cid){const room=VOICE.get(cid);if(!room)return;room.forEach(v=>{if(v.ws&&v.ws.readyState===1)v.ws.send(JSON.stringify({t:'vkicked',channel:cid}))});VOICE.delete(cid)}
/* ---------- the streak pet («Серийчик»): one per private chat; both people can name and dress it.
   Some things open only after a long streak (the best one this pair ever had). ---------- */
const PET_ITEMS={color:{ember:0,rose:0,sky:0,mint:0,grape:0,cherry:0,cloud:0,cocoa:0,lava:7,night:14,ice:14,gold:30,galaxy:30},
  style:{gloss:0,clay:0,plush:0,glass:0,toon:0,neon:7,metal:14},
  hat:{none:0,cap:0,beanie:0,bow:0,flower:0,cat:0,party:0,santa:0,headphones:7,witch:7,halo:7,tophat:14,horns:14,crown:30},
  eyes:{none:0,round:0,nerd:0,sun:0,hearts:0,mask:0,star:7,monocle:14,visor:30},
  neck:{none:0,scarf:0,bowtie:0,tie:0,bell:0,beads:0,locket:0,bandana:7,chain:14,medal:30},
  fx:{none:0,sparkles:0,hearts:0,bubbles:0,notes:0,snow:7,aura:14,rainbow:30,fireworks:'pro',galaxy:'pro',orbit:'pro'},
  /* the 3D pet: hair, clothes, shoes, pose, background ('pro' — Manasenger Pro only) */
  hair:{none:0,tuft:0,curls:0,mohawk:0,pigtails:0,bangs:0,bun:7,afro:14},
  top:{none:0,tee:0,hoodie:0,sweater:0,jacket:7,vest:0,cape:14,tux:'pro'},
  bottom:{none:0,shorts:0,skirt:0,jeans:0,tutu:7,kilt:14},
  shoes:{none:0,sneakers:0,boots:0,slippers:0,rollers:14,gold:'pro'},
  pose:{idle:0,wave:0,dance:0,jump:0,cool:0,hug:0,sleep:0},
  bg:{none:0,studio:0,sunset:0,meadow:0,night:0,space:7,party:14,aurora:'pro'}};
Object.assign(PET_ITEMS.color,{aurora:'pro',pearl:'pro',obsidian:'pro'});Object.assign(PET_ITEMS.style,{holo:'pro',velvet:'pro'});
/* saved looks («образы»): up to 12 per person, can be put on any of your pets */
const cleanLook=(b,u,best)=>{const o={};for(const k of Object.keys(PET_ITEMS))if(b&&b[k]!==undefined){const v=String(b[k]),n=PET_ITEMS[k][v];if(n===undefined)continue;if(n==='pro'?!isPro(u):n>best)continue;o[k]=v}return o};
API['GET /api/pet/looks']=(req,res,b,u)=>{need(u);return {looks:u.looks||[]}};
API['POST /api/pet/looks']=(req,res,b,u)=>{need(u);if(!limit('looks:'+u.id,40,60e3))throw E(429,'Слишком часто');
  let l=u.looks||[];if(b.del!=null)l=l.filter(x=>x.id!==String(b.del));
  else{const look=cleanLook(b.look,u,9999),name=cleanName(b.name).slice(0,24)||'Образ '+(l.length+1);if(!Object.keys(look).length)throw E(400,'Пустой образ');
    l=[{id:'k'+rid(5),name,look,ts:now()}].concat(l).slice(0,12)}
  u.looks=l;mark('u:'+u.id);return {looks:l}};
/* add the pet to a group or a server channel */
API['POST /api/pet/enable']=(req,res,b,u)=>{
  need(u);const c=DB.chats[String(b.chat||'')];if(!member(c,u.id)||(c.type!=='group'&&c.type!=='channel'))throw E(404,'Чат не найден');
  if(!c.petOn){c.petOn=true;c.pet=c.pet||{name:'Серийчик',best:0};mark('c:'+c.id);
    addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:`🥚 ${u.name} поселил(а) здесь Серийчика. Пишите сюда каждый день — хотя бы двое, — и он вылупится и будет расти`});pushChat(c)}
  return {chat:chatFor(c,u.id)};
};
API['POST /api/pet']=(req,res,b,u)=>{
  need(u);const c=DB.chats[String(b.chat||'')];if(!member(c,u.id)||(c.type!=='dm'&&!c.petOn))throw E(404,'Чат не найден');
  if(!c.pet)throw E(400,'Серийчик появится, когда вы напишете друг другу в один день');
  if(!limit('pet:'+u.id,60,60e3))throw E(429,'Слишком часто');
  const best=c.pet.best||0;
  for(const k of Object.keys(PET_ITEMS))if(b[k]!==undefined){
    const v=String(b[k]);let need=PET_ITEMS[k][v];if(k==='color'&&/^#[0-9a-f]{6}$/i.test(v))need='pro';if(need===undefined)throw E(400,'Нет такой вещи');
    if(need==='pro'){if(!isPro(u))throw E(402,'Это есть в Manasenger Pro')}else if(need>best)throw E(403,`Откроется на ${need}-й день серии`);c.pet[k]=v;
  }
  if(b.name!==undefined){const n=cleanName(b.name).slice(0,20);c.pet.name=n||'Серийчик'}
  mark('c:'+c.id);pushChat(c);return {chat:chatFor(c,u.id)};
};
/* ---------- messages ---------- */
const FIRE_DAYS=[3,7,10,30,50,100,365];
const petLine=(c,n)=>{const nm=(c.pet&&c.pet.name)||'Серийчик';return n===3?`🐣 ${nm} вылупился! Вы общаетесь 3 дня подряд`:n===7?`✨ ${nm} подрос — 7 дней подряд!`:n===30?`👑 ${nm} стал Легендой — 30 дней подряд!`:`🔥 ${nm}: ${n} дней подряд!`};
function sendMsgTo(c,u,msg){
  c.read=c.read||{};c.read[u.id]=msg.ts;
  addMsg(c,msg);
  const n=bumpStreak(c,u.id,msg.ts);
  if(n){
    if(FIRE_DAYS.includes(n))addMsg(c,{id:'m'+rid(8),from:u.id,ts:now(),sys:petLine(c,n)});
    mark('c:'+c.id);pushChat(c);
  }else if((c.type==='dm'||c.petOn)&&c.st&&c.st.u.length<=2&&c.st.d===dayKey(msg.ts)&&c.st.u[c.st.u.length-1]===u.id)pushChat(c);
  return msg;
}
function addMsg(c,m){
  const ms=DB.msgs[c.id]=DB.msgs[c.id]||[];ms.push(m);
  if(ms.length>KEEP_MSGS)ms.splice(0,ms.length-KEEP_MSGS);
  c.lastAt=m.ts;mark('m:'+c.id);mark('c:'+c.id);
  toChat(c,{t:'msg',chat:c.id,msg:msgOut(m)});
  pushMsg(c,m);
}

/* ---------- live connections ---------- */
const SOCKS=new Map(); /* userId -> Set(ws) */
const ONLINE=new Set();
function sendTo(uid,o){const s=SOCKS.get(uid);if(!s)return 0;const j=JSON.stringify(o);s.forEach(w=>{if(w.readyState===1)w.send(j)});return s.size}
function toChat(c,o,except){c.members.forEach(m=>{if(m!==except)sendTo(m,o)})}
/* someone is "looking" when one of their windows with Manasenger is open on screen */
const looking=uid=>{const s=SOCKS.get(uid);return !!s&&[...s].some(w=>w.vis!==false&&w.readyState===1)};

/* ---------- push notifications (messages and calls even when Manasenger is closed) ---------- */
let webpush=null;
function pushInit(){
  try{webpush=require('web-push')}catch(e){console.log('[push] web-push не установлен');return}
  let k=DB.keys.vapid;
  if(process.env.VAPID_PUBLIC&&process.env.VAPID_PRIVATE)k={publicKey:process.env.VAPID_PUBLIC,privateKey:process.env.VAPID_PRIVATE};
  if(!k){k=webpush.generateVAPIDKeys();DB.keys.vapid=k;mark('k:vapid')}
  webpush.setVapidDetails('mailto:'+(process.env.PUSH_EMAIL||'push@manasenger.app'),k.publicKey,k.privateKey);
  PUSH_KEY=k.publicKey;
}
let PUSH_KEY='';
function pushTo(uid,payload,opts){
  const u=DB.users[uid];if(!webpush||!u||!u.push||!u.push.length)return;
  const body=JSON.stringify(payload);
  u.push.forEach(sub=>{
    webpush.sendNotification(sub,body,Object.assign({TTL:payload.type==='call'?45:86400,urgency:'high',topic:payload.tag&&payload.tag.replace(/[^A-Za-z0-9_-]/g,'').slice(0,32)},opts)).catch(e=>{
      if(e.statusCode===404||e.statusCode===410){u.push=u.push.filter(x=>x.endpoint!==sub.endpoint);mark('u:'+uid)}
    });
  });
}
const pushTitle=(c,uid)=>c.type==='dm'?null:c.type==='group'?(c.name||'Группа'):((DB.servers[c.server]||{}).name||'Сервер')+' · #'+(c.name||'канал');
function pushPreview(m){
  if(m.once)return '🔥 Одноразовое '+({photo:'фото',video:'видео',voice:'голосовое',round:'видеосообщение'}[m.once.k]||'сообщение');
  if(m.text)return m.text.slice(0,160);
  if(m.sticker)return '🎨 Стикер';if(m.img)return '📷 Фото';
  if(m.media)return m.media.k==='voice'?'🎤 Голосовое сообщение':m.media.k==='round'?'⭕ Видеосообщение':'🎬 Видео';
  if(m.call)return m.call.missed?'📞 Пропущенный звонок':'📞 Звонок';
  if(m.story)return '📸 Ответ на историю';
  return 'Новое сообщение';
}
function pushMsg(c,m){
  if(!webpush||m.sys||c.type==='self'||(m.call&&m.call.group))return;
  const from=DB.users[m.from];if(!from)return;
  for(const uid of c.members){
    if(uid===m.from&&!m.call)continue;
    if(m.call&&uid!==(m.call.missed?(c.members.find(x=>x!==m.from)):null))continue; /* missed call: tell the person who was called */
    if(looking(uid))continue;
    if((c.muted||[]).includes(uid))continue;
    const t=pushTitle(c,uid),nick=(DB.users[uid]&&DB.users[uid].contacts&&DB.users[uid].contacts[from.id])||from.name;
    pushTo(uid,{type:'msg',chat:c.id,tag:'c'+c.id,title:t||nick,body:(t?nick+': ':'')+pushPreview(m),icon:'/icon-192.png'});
  }
}
function pushChat(c){c.members.forEach(m=>sendTo(m,{t:'chat',chat:chatFor(c,m),users:c.members.map(i=>pubUser(DB.users[i])).filter(Boolean)}))}
function contactsOf(uid){const s=new Set();Object.values(DB.chats).forEach(c=>{if(member(c,uid))c.members.forEach(m=>s.add(m))});s.delete(uid);return s}
function broadcastUser(u){const p=pubUser(u);contactsOf(u.id).forEach(i=>sendTo(i,{t:'user',user:p}));sendTo(u.id,{t:'user',user:p})}

/* calls: one-to-one; the server only passes offers, answers and network candidates between the two sides */
const CALLS=new Map(); /* callId -> {id,a,b,chat,kind,state,ts} */
const inCall=uid=>[...CALLS.values()].some(c=>(c.a===uid||c.b===uid)&&c.state!=='ended');
const busyAny=uid=>inCall(uid)||!!groomOf(uid);
function endCall(call,reason,by){
  if(!call||call.state==='ended')return;
  const was=call.state;call.state='ended';CALLS.delete(call.id);
  [call.a,call.b].forEach(x=>sendTo(x,{t:'call-end',callId:call.id,reason,by}));
  if(was==='ringing'&&!looking(call.b))pushTo(call.b,{type:'call-end',callId:call.id,tag:callTag(call.id)});
  const c=DB.chats[call.chat];
  if(c){
    const dur=was==='active'?Math.round((now()-call.started)/1000):0;
    addMsg(c,{id:'m'+rid(8),from:call.a,ts:now(),call:{kind:call.kind,dur,missed:was!=='active'}});
  }
}

/* a short code that lets the phone app decline a call right from its own call screen */
const callCode=id=>crypto.createHmac('sha256',(DB.keys.vapid&&DB.keys.vapid.privateKey)||'mn').update(String(id)).digest('base64url').slice(0,16);
const callTag=id=>'mncall.'+id+'.'+callCode(id);
API['POST /api/call/reject-code']=(req,res,b)=>{
  const call=CALLS.get(String(b.callId||''));
  if(call&&call.state==='ringing'&&String(b.code||'')===callCode(call.id))endCall(call,'rejected',call.b);return {ok:true};
};

/* ---------- group calls: in groups and server channels, everyone connects with everyone ---------- */
const GROOMS=new Map(); /* chatId -> {chat,kind,started,by,users:Map(uid->{ws,mic,cam,screen})} */
const GROUP_MAX=8;
const groomOut=r=>({kind:r.kind,started:r.started,by:r.by,users:[...r.users.entries()].map(([id,v])=>({id,mic:v.mic!==false,cam:!!v.cam,screen:!!v.screen}))});
const groomOf=uid=>{for(const [cid,r] of GROOMS)if(r.users.has(uid))return cid;return null};
function groomBroadcast(c){const r=GROOMS.get(c.id);toChat(c,{t:'groom',chat:c.id,room:r?groomOut(r):null})}
function groomLeave(uid,cid,ws){
  const r=GROOMS.get(cid);if(!r||!r.users.has(uid))return;
  if(ws&&r.users.get(uid).ws!==ws)return;
  r.users.delete(uid);r.users.forEach(v=>{if(v.ws.readyState===1)v.ws.send(JSON.stringify({t:'gpeer-left',chat:cid,user:uid}))});
  const c=DB.chats[cid];
  if(!r.users.size){GROOMS.delete(cid);if(c){
    const dur=Math.round((now()-r.started)/1000);
    addMsg(c,{id:'m'+rid(8),from:r.by,ts:now(),call:{kind:r.kind,dur,group:true,missed:!r.joined}});
    c.members.forEach(m=>{if(!looking(m))pushTo(m,{type:'call-end',tag:'mngcall.'+cid})});
  }}
  if(c)groomBroadcast(c);
}
function groomJoin(ws,u,c,kind,m){
  if(!member(c,u.id)||!['group','channel'].includes(c.type))throw E(400,'Групповой звонок — в группе или канале сервера');
  if(inCall(u.id))throw E(409,'Сначала заверши звонок');
  if(voiceChannelOf(u.id))throw E(409,'Сначала выйди из голосового канала');
  const prev=groomOf(u.id);if(prev&&prev!==c.id)groomLeave(u.id,prev);
  let r=GROOMS.get(c.id),fresh=false;
  if(!r){r={chat:c.id,kind:kind==='video'?'video':'audio',started:now(),by:u.id,users:new Map()};GROOMS.set(c.id,r);fresh=true}
  if(r.users.has(u.id)){const old=r.users.get(u.id);if(old.ws!==ws)groomLeave(u.id,c.id)}
  if(r.users.size>=GROUP_MAX)throw E(400,`В звонке максимум ${GROUP_MAX} человек`);
  if(!fresh)r.joined=true;
  const peers=[...r.users.keys()];
  r.users.set(u.id,{ws,mic:m.mic!==false,cam:!!m.cam,screen:false});
  ws.send(JSON.stringify({t:'gjoined',chat:c.id,kind:r.kind,peers}));
  groomBroadcast(c);
  if(fresh){ /* everyone else in the chat: it rings, and a notification if Manasenger is closed */
    const title=c.type==='group'?(c.name||'Группа'):((DB.servers[c.server]||{}).name||'Сервер')+' · #'+(c.name||'канал');
    c.members.forEach(x=>{if(x===u.id)return;
      sendTo(x,{t:'gcall-ring',chat:c.id,from:pubUser(u),kind:r.kind});
      if(!looking(x)&&!(c.muted||[]).includes(x))pushTo(x,{type:'gcall',chat:c.id,tag:'mngcall.'+c.id,kind:r.kind,title,body:`${u.name}: ${r.kind==='video'?'📹 групповой видеозвонок':'📞 групповой звонок'}`,icon:'/icon-192.png'});
    });
  }
}
/* "Проверить" in settings: a test notification to every device of this account, with the answer of each push service */
/* «ИИ» tab: free assistant. With GEMINI_API_KEY (free key from aistudio.google.com) it asks Google Gemini
   (with Google Search for fresh facts), otherwise a free public model. Answers come word by word (streaming). */
function aiSys(u,tz,extra){
  let d;try{d=new Date().toLocaleString('ru-RU',{timeZone:/^[\w/+-]{1,40}$/.test(tz||'')?tz:'Asia/Almaty',dateStyle:'full',timeStyle:'short'})}catch(e){d=new Date().toISOString()}
  return `Ты — умный и дружелюбный ИИ-помощник внутри мессенджера Manasenger. Сейчас ${d}. Собеседника зовут ${(u&&u.name)||'пользователь'}.
Правила:
- Отвечай на языке вопроса (обычно по-русски), живо и по делу. Простой вопрос — короткий ответ, сложный — подробно и по шагам.
- Используй Markdown: **жирный** для главного, списки, заголовки ###, блоки кода \`\`\` для кода. Без таблиц на всю ширину — экран телефона узкий.
- Если не уверен в факте — так и скажи, не выдумывай. Для свежих новостей, цен, погоды, расписаний опирайся на поиск, если он есть.
- Помогай с учёбой (объясняй решение, а не только ответ), текстами, переводом, кодом, идеями, советами.
- Ты помнишь весь этот разговор и можешь продолжать мысль.
- Задача на фото (математика, физика, химия, код, текст): сначала коротко перепиши условие, затем реши пошагово, каждый шаг — с пояснением «почему», в конце **Ответ:** отдельной строкой. Проверь вычисления. Если что-то на фото не разобрать — скажи, что именно.
- Формулы пиши в LaTeX: внутри строки $...$, отдельной строкой $$...$$. Единицы измерения — в формулах тоже.
- Текст на фото на другом языке — переведи; код с фото — перепиши в блок кода и объясни ошибки.${extra?'\n'+extra:''}`}
function aiMsgsOf(b){
  if(b&&b.built)return b.built;
  const all=Array.isArray(b.msgs)?b.msgs:[],last=all[all.length-1]||{};
  const pic=typeof last.img==='string'&&last.img.length<4e6&&/^data:(image\/(?:jpeg|png|webp|gif|heic|heif|avif));base64,([A-Za-z0-9+/=]+)$/.exec(last.img);
  const msgs=all.slice(-24).map(m=>({r:m.r==='a'?'a':'u',t:String(m.t||'').slice(0,6000)})).filter((m,i,a)=>m.t||(pic&&i===a.length-1));
  while(msgs.length&&msgs[0].r==='a')msgs.shift(); /* Gemini wants the talk to start with the person */
  if(pic&&msgs.length&&!msgs[msgs.length-1].t)msgs[msgs.length-1].t='Что на этом фото? Расскажи подробно.';
  if(!msgs.length||msgs[msgs.length-1].r!=='u')throw E(400,'Пустой вопрос');
  return {msgs,pic};
}
/* reads a "data: …" event stream line by line */
async function* sseLines(body){
  const dec=new TextDecoder();let buf='';
  for await(const ch of body){buf+=dec.decode(ch,{stream:true});let i;
    while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);if(l.startsWith('data:'))yield l.slice(5).trim()}}
  if(buf.trim().startsWith('data:'))yield buf.trim().slice(5).trim();
}
/* which services are resting after "too many requests": skipped for a short while, so the next answer starts at once */
const AI_REST=new Map();
const aiResting=k=>(AI_REST.get(k)||0)>Date.now();
const aiRest=(k,ms)=>AI_REST.set(k,Date.now()+ms);
/* fresh facts need Google Search; ordinary questions go without it (much faster) */
const AI_FRESH=/сегодня|сейчас|вчера|завтра|новост|курс|погод|цен[аыу]|стоит|сколько стоит|расписан|счёт матча|счет матча|кто выиграл|последн|актуальн|202[4-9]|news|today|weather|price|latest|current/i;
const AI_HARD=/реши|решени|задач|уравнен|интеграл|производн|докаж|вычисл|найди\s|физик|химия|формул|\bcode\b|код|ошибк|solve|prove|equation/i;
/* one streamed answer from any OpenAI-style service. Gives up quickly if the first words don't come */
async function aiOpenAI(name,url,key,model,msgs,pic,sys,emit,signal){
  if(aiResting(name))return false;
  const ctl=new AbortController(),stop=()=>ctl.abort();if(signal)signal.addEventListener('abort',stop);
  let first=setTimeout(stop,pic?40000:12000),got=false;const all=setTimeout(stop,90000);
  try{
    const h={'Content-Type':'application/json'};if(key)h.Authorization='Bearer '+key;
    const r=await fetch(url,{method:'POST',headers:h,signal:ctl.signal,body:JSON.stringify({model,stream:true,temperature:.7,max_tokens:3000,
      messages:[{role:'system',content:sys}].concat(msgs.map((m,i)=>({role:m.r==='a'?'assistant':'user',content:pic&&i===msgs.length-1?[{type:'text',text:m.t},{type:'image_url',image_url:{url:pic[0]}}]:m.t})))})});
    if(!r.ok){if(r.status===429||r.status===402)aiRest(name,30000);else if(r.status>=500)aiRest(name,10000);console.log('AI',name,r.status);return false}
    const ct=r.headers.get('content-type')||'';
    if(!/event-stream/.test(ct)){const j=await r.json().catch(()=>null);const t=j&&j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content;if(t){clearTimeout(first);emit(String(t));return true}return false}
    for await(const d of sseLines(r.body)){if(d==='[DONE]')break;let j;try{j=JSON.parse(d)}catch(e){continue}
      const c=j.choices&&j.choices[0],t=c&&c.delta&&typeof c.delta.content==='string'?c.delta.content:'';
      if(t){if(!got){got=true;clearTimeout(first)}emit(t)}}
    return got;
  }catch(e){if(!got&&!(signal&&signal.aborted))aiRest(name,5000);return got}
  finally{clearTimeout(first);clearTimeout(all);if(signal)signal.removeEventListener('abort',stop)}
}
/* asks the services one after another until one answers; onText gets every new piece of the answer.
   Order: Gemini (GEMINI_API_KEY) → Groq (GROQ_API_KEY, very fast) → LLM7 (free, no key) → Pollinations (free) */
async function aiAsk(u,b,onText,signal){
  const {msgs,pic}=aiMsgsOf(b),sys=aiSys(u,b.tz,b.extra);let got=false;
  /* some free models think out loud in <think>…</think>: that part is not shown */
  let think=false,buf='';
  const emit=t=>{if(!t)return;buf+=t;let out='';
    for(;;){if(think){const k=buf.indexOf('</think>');if(k<0){buf=buf.slice(-8);break}buf=buf.slice(k+8);think=false;continue}
      const k=buf.indexOf('<think>');if(k<0){const keep=buf.lastIndexOf('<');if(keep>=0&&buf.length-keep<7&&'<think>'.startsWith(buf.slice(keep))){out+=buf.slice(0,keep);buf=buf.slice(keep)}else{out+=buf;buf=''}break}
      out+=buf.slice(0,k);buf=buf.slice(k+7);think=true}
    if(!got)out=out.replace(/^\s+/,'');if(out){got=true;onText(out)}};
  const flush=()=>{if(buf&&!think){const t=buf;buf='';if(t.trim()){got=true;onText(t)}}};
  const done=by=>{flush();return by};
  const stopped=()=>signal&&signal.aborted;
  const q=msgs[msgs.length-1].t;
  const hard=!!pic||AI_HARD.test(q);
  const key=process.env.GEMINI_API_KEY;
  if(key){
    const search=AI_FRESH.test(q);
    for(const model of [...new Set([process.env.GEMINI_MODEL||'gemini-2.5-flash','gemini-2.0-flash','gemini-2.5-flash-lite'])]){
      if(stopped())return 'stop';if(aiResting('g:'+model))continue;
      const body={systemInstruction:{parts:[{text:sys}]},contents:msgs.map((m,i)=>({role:m.r==='a'?'model':'user',parts:(pic&&i===msgs.length-1?[{inlineData:{mimeType:pic[1],data:pic[2]}}]:[]).concat([{text:m.t}])})),
        generationConfig:{temperature:.7,maxOutputTokens:4096}};
      if(search)body.tools=[{google_search:{}}];
      /* ordinary chat: no long "thinking", the answer starts right away; a task (photo, maths) gets time to think — fewer mistakes */
      if(/2\.5/.test(model))body.generationConfig.thinkingConfig={thinkingBudget:hard?(/lite/.test(model)?1024:4096):0};
      const ctl=new AbortController(),stop=()=>ctl.abort();if(signal)signal.addEventListener('abort',stop);
      const first=setTimeout(stop,hard?45000:12000);let any=false;
      try{
        let r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':streamGenerateContent?alt=sse',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},signal:ctl.signal,body:JSON.stringify(body)});
        if(!r.ok&&search&&r.status===400){delete body.tools;r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':streamGenerateContent?alt=sse',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},signal:ctl.signal,body:JSON.stringify(body)})}
        if(!r.ok){if(r.status===429)aiRest('g:'+model,30000);else if(r.status===404)aiRest('g:'+model,36e5);console.log('Gemini',model,r.status)}
        else for await(const d of sseLines(r.body)){let j;try{j=JSON.parse(d)}catch(e){continue}
          const c=j.candidates&&j.candidates[0],t=c&&c.content&&(c.content.parts||[]).filter(x=>!x.thought).map(x=>x.text||'').join('');
          if(t){if(!any){any=true;clearTimeout(first)}emit(t)}}
      }catch(e){}
      finally{clearTimeout(first);if(signal)signal.removeEventListener('abort',stop)}
      if(got)return done('Gemini');
    }
  }
  if(stopped())return 'stop';
  if(process.env.GROQ_API_KEY&&await aiOpenAI('groq','https://api.groq.com/openai/v1/chat/completions',process.env.GROQ_API_KEY,pic?'meta-llama/llama-4-scout-17b-16e-instruct':(process.env.GROQ_MODEL||'llama-3.3-70b-versatile'),msgs,pic,sys,emit,signal))return done('Groq');
  if(stopped())return 'stop';
  const pk=process.env.POLLINATIONS_KEY;
  /* a photo: first the free model that can see pictures */
  if(pic&&await aiOpenAI('poll',pk?'https://gen.pollinations.ai/v1/chat/completions':'https://text.pollinations.ai/openai',pk||'','openai',msgs,pic,sys,emit,signal))return done('Pollinations');
  if(stopped())return 'stop';
  if(await aiOpenAI('llm7','https://api.llm7.io/v1/chat/completions',process.env.LLM7_TOKEN||'unused',pic?(process.env.LLM7_VISION||'gpt-4o-mini'):(process.env.LLM7_MODEL||'default'),msgs,pic,sys,emit,signal))return done('LLM7');
  if(stopped())return 'stop';
  if(await aiOpenAI('poll',pk?'https://gen.pollinations.ai/v1/chat/completions':'https://text.pollinations.ai/openai',pk||'','openai',msgs,pic,sys,emit,signal))return done('Pollinations');
  if(stopped())return 'stop';
  /* everything was busy: one more try at the free ones that were resting the shortest */
  AI_REST.delete('llm7');AI_REST.delete('poll');
  if(await aiOpenAI('llm7','https://api.llm7.io/v1/chat/completions',process.env.LLM7_TOKEN||'unused',process.env.LLM7_MODEL||'default',msgs,pic,sys,emit,signal))return done('LLM7');
  if(stopped())return 'stop';
  if(pic){console.log('AI: no model could read the photo',key?'(Gemini answered nothing)':'(no GEMINI_API_KEY)');
    throw E(503,!key&&isOwner(u)?'Фото не разобрал ни один бесплатный ИИ. Чтобы ИИ надёжно понимал фото, добавьте в Render бесплатный ключ GEMINI_API_KEY (aistudio.google.com)':'Сейчас ИИ не смог посмотреть фото. Попробуйте ещё раз через минуту')}
  throw E(503,'ИИ сейчас перегружен. Попробуйте ещё раз через полминуты');
}
API['POST /api/ai']=async(req,res,b,u)=>{
  need(u);if(!limit('ai:'+u.id,20,60e3))throw E(429,'Слишком много вопросов, подождите минуту');
  let t='';const by=await aiAsk(u,b,x=>{t+=x});return {t,by};
};
/* the same, but the answer is sent piece by piece as it is written: one JSON per line */
async function aiStream(req,res,u){
  if(!u)return send(res,401,{error:'Войди в аккаунт'});
  if(!sameOrigin(req))return send(res,403,{error:'запрос с чужого сайта'});
  if(!limit('ai:'+u.id,30,60e3))return send(res,429,{error:'Слишком много вопросов, подождите минуту'});
  if(!aiDay(u))return send(res,429,{error:AI_DAY_MSG});
  let b;try{b=await body(req);aiMsgsOf(b)}catch(e){return send(res,e.code||400,{error:e.message})}
  const ctl=new AbortController();res.on('close',()=>{if(!res.writableEnded)ctl.abort()});
  res.writeHead(200,Object.assign({'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'},SEC));
  const line=o=>{if(!res.destroyed)res.write(JSON.stringify(o)+'\n')};
  try{const by=await aiAsk(u,b,t=>line({d:t}),ctl.signal);line({end:1,by})}
  catch(e){line({error:e.code?e.message:'ИИ не ответил'});if(!e.code)console.error(e)}
  res.end();
}
/* ---------- @ии in any chat: the assistant reads the last messages and answers in the chat itself ---------- */
const AI_CALL=/(^|[\s,.!?(])@(ии|ai|ИИ|Ии)(?=$|[\s,.!?:;)])/;
const AI_BUSY=new Set();
/* questions per day: free 40, Pro 500 */
const AI_DAY_MSG='Бесплатные вопросы к ИИ на сегодня закончились. С Manasenger Pro — в 12 раз больше';
const aiDay=u=>limit('aiday:'+u.id,isPro(u)?500:+(process.env.AI_FREE_DAY||40),864e5);
function aiWanted(c,msg){if(!msg.text||c.type==='channel'||c.type==='self')return false;if(AI_CALL.test(msg.text))return true;
  if(msg.reply){const r=(DB.msgs[c.id]||[]).find(x=>x.id===msg.reply.id);return !!(r&&r.from===AI_ID)}return false}
async function aiInChat(c,u,msg){
  if(AI_BUSY.has(c.id))return;if(!limit('aichat:'+c.id,12,60e3)||!limit('ai:'+u.id,30,60e3))return;
  if(!aiDay(u)){addMsg(c,{id:'m'+rid(8),from:AI_ID,ts:now(),text:'⚠️ '+AI_DAY_MSG});return}
  AI_BUSY.add(c.id);const typ=()=>toChat(c,{t:'typing',chat:c.id,user:AI_ID});typ();const ti=setInterval(typ,3500);
  try{
    const list=(DB.msgs[c.id]||[]).filter(m=>!m.del&&!m.sys).slice(-30);
    const name=id=>id===AI_ID?'ИИ':(DB.users[id]&&DB.users[id].name)||'?';
    const lines=list.slice(0,-1).map(m=>`${name(m.from)}: ${m.text||''}${m.img?' [фото]':m.sticker?' [стикер]':m.media?' ['+({voice:'голосовое',round:'кружок',video:'видео'}[m.media.k]||'файл')+']':''}`.slice(0,800)).join('\n');
    /* a photo in this message, or in the message it answers */
    let src=msg.img;if(!src&&msg.reply){const r=(DB.msgs[c.id]||[]).find(x=>x.id===msg.reply.id);if(r&&r.img)src=r.img}
    let pic=null;if(src&&src.startsWith('/img/')){const b=await imgBuf(src.slice(5));if(b&&b.b.length<1.4e6){const d=b.b.toString('base64');pic=[`data:${b.t};base64,${d}`,b.t,d]}}
    const q=(msg.text||'').replace(AI_CALL,'$1').trim()||(pic?'Что на фото? Если это задача — реши её пошагово.':'Привет!');
    const extra=`Ты отвечаешь в ${c.type==='dm'?'личной переписке двух людей':'групповом чате «'+(c.name||'чат')+'»'}. Тебя позвал(а) ${u.name}. Отвечай коротко, если вопрос не требует подробностей. Последние сообщения чата (для контекста, не пересказывай их без просьбы):\n${lines||'(пусто)'}`;
    let t='';await aiAsk(u,{tz:process.env.AI_TZ||'Asia/Almaty',extra,built:{msgs:[{r:'u',t:`${u.name}: ${q}`}],pic}},x=>{t+=x});
    t=t.trim();if(!t)return;
    const m={id:'m'+rid(8),from:AI_ID,ts:now(),text:t.slice(0,MAX_TEXT),reply:{id:msg.id,from:msg.from,text:(msg.text||'📷 Фото').slice(0,120)}};
    addMsg(c,m);
  }catch(e){if(!e.code)console.error('[ai chat]',e.message);else addMsg(c,{id:'m'+rid(8),from:AI_ID,ts:now(),text:'⚠️ '+e.message})}
  finally{clearInterval(ti);AI_BUSY.delete(c.id)}
}
/* ---------- Manasenger Pro ----------
   Payment: PRO_PAY_URL — the payment page of your provider (Kaspi Pay, CloudPayments, Freedom Pay…); the login is added as ?user=…
   After payment the provider calls POST /api/pro/paid with {user, days, sig}, sig = HMAC-SHA256(PRO_SECRET, user+':'+days) in hex.
   Without a provider: promo codes made by the admin (POST /api/admin/procodes) or giving Pro by hand (POST /api/admin/pro). */
const PRO_FEATURES=[['🎮','Игры с друзьями','Уно, Дурак, шахматы, покер, мафия и ещё 10 игр — в 3D или 2D; создавайте комнаты, друзья заходят бесплатно'],
  ['🤖','Игры с ботами','боты трёх уровней — лёгкий, средний, сильный — в шахматах, шашках, Уно, Дураке, покере, морском бое и других играх'],
  ['🏆','Игровая статистика','сколько партий сыграно и выиграно в каждой игре, процент побед и лучшая игра'],
  ['♟','Премиум-стили шахмат','доски «Фиолетовая», «Коралл», «Ночь» и неоновые фигуры для шахмат и шашек'],
  ['🎧','HD-голос в звонках','собеседников слышно в повышенном качестве — до 64 кбит/с вместо 48'],
  ['📊','Статистика чата','кто пишет больше, любимые эмодзи и слова, самый активный час, сколько дней вы общаетесь'],
  ['🖥','Управление компьютером друга','как AnyDesk прямо в звонке — с компьютера или с телефона: тачпад, клавиатура на любом языке, Ctrl+C/V'],
  ['🤖','Безлимитнее ИИ','500 вопросов к ИИ в день вместо '+(+(process.env.AI_FREE_DAY||40))+', ИИ видит фото и решает задачи'],
  ['📝','Голосовые в текст','расшифровка голосовых, кружков и видео с кратким пересказом'],
  ['⏪','Что я пропустил(а)','ИИ пересказывает непрочитанное в чате за пару секунд'],
  ['❄️','Заморозка серии','пропустили день — огонёк и Серийчик не пропадут (раз в неделю)'],
  ['👻','Невидимка','никто не видит, что вы в сети, когда были и прочитали ли сообщение'],
  ['🌈','Сияющая аватарка','переливающееся кольцо вокруг аватарки любого цвета — готовые стили или свой цвет'],
  ['🎞','Анимированные стикеры','делайте стикеры из своих видео и GIF — кусочек до 3 секунд, круг, скругление или квадрат'],
  ['🌀','Живая аватарка','анимированная аватарка из GIF или видео-аватарка любой длины'],
  ['🖼','Видео-баннер','видео любой длины или GIF вверху профиля (обычный баннер-картинка — для всех)'],
  ['😎','Эмодзи-статус','свой эмодзи на аватарке рядом с именем'],
  ['🌌','Живые обои','медленно переливающиеся обои для чатов'],
  ['🎆','Эффекты Серийчика','салют, галактика и орбита в 3D, редкие окраски, материалы и наряды'],
  ['🎛','60 своих звуков','в саундпаде вместо 8'],
  ['🖼','Фото и видео в высоком качестве','фото до 2560 пикселей, видео до '+Math.round(PRO_VIDEO/1e6)+' МБ'],
  ['💎','Значок Pro','рядом с именем в профиле и чатах']];
/* buying Pro by a Kaspi transfer: the person picks a plan, sends money to the number and attaches a screenshot of the receipt;
   the admin sees it in the admin panel and turns Pro on with one tap */
const PRO_KASPI=process.env.PRO_KASPI||'+7 705 219 44 35';
const PRO_KASPI_NAME=process.env.PRO_KASPI_NAME||'';
const PRO_PLANS=(()=>{try{const j=JSON.parse(process.env.PRO_PLANS||'');if(Array.isArray(j)&&j.length)return j.map(x=>({d:x.d|0,p:x.p|0,n:String(x.n||'')})).filter(x=>x.d>0&&x.p>0)}catch(e){}
  return [{d:30,p:1490,n:'Месяц'},{d:90,p:3990,n:'3 месяца'},{d:365,p:12990,n:'Год'}]})();
const fmtT=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' ₸';
const proReqs=()=>OPT().proreq=OPT().proreq||[];
const proReqOut=(r,full)=>{const x=DB.users[r.uid]||{};const o={id:r.id,days:r.days,price:r.price,ts:r.ts,st:r.st,why:r.why||'',img:r.img};
  if(full)Object.assign(o,{uid:r.uid,name:x.name||'?',username:x.username||'',avatar:x.avatar||'',color:x.color,note:r.note||'',pro:isPro(x),until:x.pro&&x.pro.until||0});return o};
function proAdmins(o){for(const x of Object.values(DB.users))if(canAdm(x,'pay'))sendTo(x.id,o)}
function proGive(u,days,src){const base=Math.max(now(),u.pro&&u.pro.until||0);u.pro={until:base+days*864e5,since:(u.pro&&u.pro.since)||now(),src};mark('u:'+u.id);broadcastUser(u);sendTo(u.id,{t:'pro',pro:proOut(u)})}
const proOut=u=>({on:isPro(u),until:u.pro&&u.pro.until||0,admin:isOwner(u)||undefined,ghost:!!u.ghost,price:process.env.PRO_PRICE||fmtT(PRO_PLANS[0].p)+' / месяц',kaspi:PRO_KASPI,kaspiName:PRO_KASPI_NAME,plans:PRO_PLANS.map(x=>({d:x.d,p:x.p,n:x.n,t:fmtT(x.p)})),req:(proReqs().filter(r=>r.uid===u.id).slice(-1).map(r=>proReqOut(r))[0])||null,pay:process.env.PRO_PAY_URL?process.env.PRO_PAY_URL+(process.env.PRO_PAY_URL.includes('?')?'&':'?')+'user='+encodeURIComponent(u.username):'',features:PRO_FEATURES});
API['GET /api/pro']=(req,res,b,u)=>{need(u);return proOut(u)};
API['POST /api/pro/receipt']=(req,res,b,u)=>{need(u);if(!limit('proreq:'+u.id,6,3600e3))throw E(429,'Слишком много заявок, попробуйте через час');
  const plan=PRO_PLANS.find(x=>x.d===(b&&b.days|0));if(!plan)throw E(400,'Выберите тариф');
  const img=cleanImg(b.img,true);if(!img)throw E(400,'Прикрепите скриншот чека об оплате');
  const L=proReqs();if(L.filter(r=>r.uid===u.id&&r.st==='wait').length>=3)throw E(429,'У вас уже есть заявки на проверке — подождите немного');
  const r={id:'r'+rid(6),uid:u.id,days:plan.d,price:plan.p,img:putImg(img),note:String(b.note||'').slice(0,200),ts:now(),st:'wait'};
  L.push(r);while(L.length>400){const o=L.shift();if(o.img&&!L.some(x=>x.img===o.img))dropImg(o.img)}mark('o:main');
  const n=L.filter(x=>x.st==='wait').length;proAdmins({t:'proreq',n,from:u.name});
  for(const x of Object.values(DB.users))if(canAdm(x,'pay'))pushTo(x.id,{type:'msg',tag:'proreq',title:'✦ Новая оплата Pro',body:`${u.name} (@${u.username}) — ${plan.n||plan.d+' дн.'}, ${fmtT(plan.p)}. Проверьте чек в админ-панели`,icon:'/icon-192.png'});
  return proOut(u)};
API['GET /api/admin/proreq']=(req,res,b,u)=>{needAdmin(u,'pay');const L=proReqs();return {list:L.slice().reverse().slice(0,120).map(r=>proReqOut(r,true)),wait:L.filter(r=>r.st==='wait').length}};
API['POST /api/admin/proreq']=(req,res,b,u)=>{needAdmin(u,'pay');const r=proReqs().find(x=>x.id===String(b&&b.id||''));if(!r)throw E(404,'Заявка не найдена');
  if(r.st!=='wait')throw E(409,'Заявка уже обработана');const x=DB.users[r.uid];if(!x)throw E(404,'Нет пользователя');
  if(b.ok){const days=Math.min(3650,Math.max(1,b.days|0||r.days));r.st='ok';r.days=days;r.by=u.id;r.at=now();proGive(x,days,'kaspi');
    pushTo(x.id,{type:'msg',tag:'pro',title:'✦ Manasenger Pro включён',body:'Оплата подтверждена. Спасибо! Pro действует до '+new Date(x.pro.until).toLocaleDateString('ru-RU'),icon:'/icon-192.png'})}
  else{r.st='no';r.why=String(b.why||'').slice(0,200)||'Оплата не найдена';r.by=u.id;r.at=now();sendTo(x.id,{t:'pro',pro:proOut(x)});
    pushTo(x.id,{type:'msg',tag:'pro',title:'Manasenger Pro',body:'Заявка на Pro отклонена: '+r.why,icon:'/icon-192.png'})}
  mark('o:main');proAdmins({t:'proreq',n:proReqs().filter(y=>y.st==='wait').length});return {ok:true,req:proReqOut(r,true)}};
API['POST /api/pro/redeem']=(req,res,b,u)=>{need(u);if(!limit('proc:'+u.id,10,3600e3))throw E(429,'Слишком много попыток');
  const code=String(b&&b.code||'').trim().toUpperCase(),C=OPT().procodes||{},c=C[code];
  if(!c||c.used)throw E(404,'Код не найден или уже использован');c.used=u.id;c.at=now();mark('o:main');proGive(u,c.days,'code');return proOut(u)};
API['POST /api/pro/paid']=(req,res,b)=>{const sec=process.env.PRO_SECRET;if(!sec)throw E(404,'нет');
  const user=String(b&&b.user||'').toLowerCase(),days=Math.min(400,Math.max(1,b&&b.days|0)),sig=String(b&&b.sig||'');
  const want=crypto.createHmac('sha256',sec).update(user+':'+days).digest('hex');
  if(sig.length!==want.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(want)))throw E(403,'Неверная подпись');
  const u=Object.values(DB.users).find(x=>x.username===user);if(!u)throw E(404,'Нет пользователя');proGive(u,days,'pay');return {ok:true,until:u.pro.until}};
API['POST /api/admin/pro']=(req,res,b,u)=>{needAdmin(u,'pro');const x=DB.users[String(b&&b.userId||'')];if(!x)throw E(404,'Нет пользователя');
  const days=b.days|0;if(days<=0){delete x.pro;mark('u:'+x.id);broadcastUser(x);sendTo(x.id,{t:'pro',pro:proOut(x)});return {ok:true}}proGive(x,Math.min(3650,days),'admin');return {ok:true,until:x.pro.until}};
API['POST /api/admin/procodes']=(req,res,b,u)=>{needAdmin(u,'pro');const n=Math.min(50,Math.max(1,b&&b.n|0||1)),days=Math.min(400,Math.max(1,b&&b.days|0||30));
  const C=OPT().procodes=OPT().procodes||{},out=[];for(let i=0;i<n;i++){const k='PRO-'+crypto.randomBytes(4).toString('hex').toUpperCase();C[k]={days,made:now()};out.push(k)}mark('o:main');return {codes:out,days}};
/* Pro «Статистика чата»: who writes more, favourite emoji and words, the busiest hour */
const STOP=new Set('это что как так все для его она они его мне меня тебя тебе тоже было быть если когда только уже еще ещё там тут вот она они мы вы ты он она оно нет да ну просто очень может можно надо будет есть был была были чтобы потому сейчас сегодня завтра вчера которые который короче вообще кстати типа блин'.split(' '));
API['POST /api/chat/stats']=(req,res,b,u)=>{need(u);const c=DB.chats[String(b&&b.chat||'')];if(!c||!c.members.includes(u.id))throw E(404,'Чат не найден');
  if(!isPro(u))throw E(402,'Статистика чата — в Manasenger Pro');
  let tz=0;if(typeof b.tzo==='number'&&Math.abs(b.tzo)<=900)tz=-b.tzo*60e3;
  const L=(DB.msgs[c.id]||[]).filter(m=>m.from&&!m.sys&&!m.del),by={},hours=Array(24).fill(0),emo={},words={},days=new Set();let photos=0,voices=0,videos=0,stickers=0,chars=0;
  for(const m of L){by[m.from]=(by[m.from]||0)+1;const d=new Date(m.ts+tz);hours[d.getUTCHours()]++;days.add(Math.floor((m.ts+tz)/864e5));
    if(m.img)photos++;if(m.sticker)stickers++;if(m.media){if(m.media.k==='voice')voices++;else videos++}
    const t=String(m.text||'');chars+=t.length;for(const e of t.match(/\p{Extended_Pictographic}/gu)||[])emo[e]=(emo[e]||0)+1;
    for(const w of t.toLowerCase().match(/[a-zа-яё]{4,}/g)||[])if(!STOP.has(w))words[w]=(words[w]||0)+1}
  const top=(o,n)=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n);
  let best=0,run=0,prev=null;for(const d of [...days].sort((a,b)=>a-b)){run=prev!=null&&d===prev+1?run+1:1;best=Math.max(best,run);prev=d}
  return {total:L.length,first:L.length?L[0].ts:0,days:days.size,streak:best,photos,voices,videos,stickers,chars,
    by:top(by,20).map(([id,n])=>({id,name:(DB.users[id]||{}).name||'Удалённый',n})),hours,emoji:top(emo,8),words:top(words,10)}};
/* Render's free plan puts the server to sleep after 15 minutes without visitors; a visit to itself every 10 minutes keeps it awake
   (KEEP_AWAKE=0 turns this off). Note: a free Render account has 750 hours a month for all its free services together. */
/* after a restart the newest video avatars and banners are loaded into memory in the background,
   so even the first person who opens a profile sees the video start at once */
async function mediaWarm(){const ids=Object.entries(DB.media).filter(([k,m])=>m.keep&&m.size<=MC_ONE).sort((a,b)=>(b[1].ts||0)-(a[1].ts||0)).map(([k])=>k);
  for(const id of ids){if(MCB>MC_MAX*.7)break;try{await mediaBuf(id)}catch(e){}await new Promise(r=>setTimeout(r,150))}}
function keepAwake(){if(process.env.KEEP_AWAKE==='0'||!process.env.RENDER_EXTERNAL_URL)return;
  setInterval(()=>{fetch(process.env.RENDER_EXTERNAL_URL.replace(/\/+$/,'')+'/healthz').catch(()=>{})},10*60e3).unref()}
/* Игры с друзьями (Pro): Уно, Дурак, Бункер — rules and rooms live in games.js */
const GAMES=require('./games.js')({API,E,need,sendTo,pushTo,DB,isPro,canAdm,now,limit,ONLINE,mark});
API['POST /api/pro/ghost']=(req,res,b,u)=>{need(u);if(!isPro(u)&&b.on)throw E(402,'Невидимка есть в Manasenger Pro');u.ghost=!!b.on;mark('u:'+u.id);broadcastUser(u);return proOut(u)};
/* «Что я пропустила»: a short retelling of what is unread in a chat */
API['POST /api/catchup']=async(req,res,b,u)=>{need(u);if(!isPro(u))throw E(402,'Пересказ непрочитанного есть в Manasenger Pro');
  const c=DB.chats[String(b&&b.chat||'')];if(!member(c,u.id))throw E(404,'Чат не найден');if(!limit('ai:'+u.id,30,60e3)||!aiDay(u))throw E(429,AI_DAY_MSG);
  const since=+b.since||((c.read||{})[u.id]||0);let list=(DB.msgs[c.id]||[]).filter(m=>!m.del&&!m.sys&&m.ts>since);if(list.length<3)list=(DB.msgs[c.id]||[]).filter(m=>!m.del&&!m.sys).slice(-40);list=list.slice(-250);
  if(!list.length)return {t:'В этом чате пока нечего пересказывать.'};
  const name=id=>id===AI_ID?'ИИ':(DB.users[id]&&DB.users[id].name)||'?';
  const txt=list.map(m=>`${name(m.from)}: ${m.text||''}${m.img?' [фото]':m.media?' ['+(m.tr&&m.tr.text?'голосовое: '+m.tr.text.slice(0,300):m.media.k)+']':''}`.slice(0,600)).join('\n');
  let t='';await aiAsk(u,{tz:process.env.AI_TZ||'Asia/Almaty',extra:'Сделай короткий пересказ переписки для человека, который её пропустил: 3–7 пунктов, главное и решения, кто что спросил у него лично (он — '+u.name+'). Без вступлений.',built:{msgs:[{r:'u',t:'Перескажи, что я пропустил(а):\n'+txt}],pic:null}},x=>{t+=x});
  return {t:t.trim()||'Не получилось пересказать',n:list.length}};
/* voice, circle or video → text (+ a short summary). Gemini understands audio; Groq Whisper is the second option */
API['POST /api/transcribe']=async(req,res,b,u)=>{need(u);if(!isPro(u))throw E(402,'Расшифровка голосовых есть в Manasenger Pro');
  const c=DB.chats[String(b&&b.chat||'')];if(!member(c,u.id))throw E(404,'Чат не найден');
  const m=(DB.msgs[c.id]||[]).find(x=>x.id===String(b.id||''));if(!m||m.del||!m.media||m.once)throw E(404,'Сообщение не найдено');
  if(m.tr&&m.tr.text)return {tr:m.tr};if(!limit('tr:'+u.id,40,3600e3))throw E(429,'Слишком часто');
  const id=String(m.media.url||'').replace(/^\/media\//,''),md=DB.media[id];if(!md)throw E(404,'Файл не найден');
  if(md.size>19e6)throw E(413,'Слишком длинная запись для расшифровки');
  const buf=await mediaRange(id,0,md.size);if(!buf)throw E(404,'Файл не найден');
  let tr=null;
  if(process.env.GEMINI_API_KEY)for(const model of ['gemini-2.5-flash','gemini-2.0-flash']){try{
    const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
      body:JSON.stringify({contents:[{role:'user',parts:[{inlineData:{mimeType:md.t,data:buf.toString('base64')}},{text:'Расшифруй речь дословно на языке оригинала, с пунктуацией. Ответ строго JSON: {"text":"расшифровка","sum":"пересказ в 1–2 предложениях, пустая строка если запись короче 20 секунд"}. Если речи нет — text пустой.'}]}],
        generationConfig:{temperature:0,responseMimeType:'application/json',thinkingConfig:/2\.5/.test(model)?{thinkingBudget:0}:undefined}})});
    if(!r.ok){console.log('transcribe',model,r.status);continue}
    const j=await r.json(),t=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts||[]).map(x=>x.text||'').join('');
    const o=JSON.parse(t);tr={text:String(o.text||'').slice(0,8000),sum:String(o.sum||'').slice(0,600)};break}catch(e){console.log('transcribe',e.message)}}
  if(!tr&&process.env.GROQ_API_KEY){try{const fd=new FormData();fd.append('model','whisper-large-v3-turbo');fd.append('file',new Blob([buf],{type:md.t}),'a.'+(md.t.split('/')[1]||'webm'));
    const r=await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+process.env.GROQ_API_KEY},body:fd});
    if(r.ok){const j=await r.json();tr={text:String(j.text||'').trim().slice(0,8000),sum:''}}else console.log('whisper',r.status)}catch(e){console.log('whisper',e.message)}}
  if(!tr)throw E(503,'Расшифровка сейчас недоступна. Нужен GEMINI_API_KEY или GROQ_API_KEY на сервере');
  if(!tr.text)tr.text='(речи не слышно)';
  m.tr=tr;mark('m:'+c.id);toChat(c,{t:'upd',chat:c.id,msg:msgOut(m)});return {tr}};
/* errors from people's phones and computers land in the server log, so they can be fixed */
API['POST /api/clog']=(req,res,b,u)=>{if(!limit('clog:'+(u?u.id:'anon'),30,3600e3))return {ok:true};
  const t=v=>String(v||'').slice(0,600).replace(/[\r\n]+/g,' | ');console.log('[client]',u?u.username:'-',t(b&&b.v),t(b&&b.msg),t(b&&b.at));return {ok:true}};
API['POST /api/push/test']=async(req,res,b,u)=>{
  need(u);if(!webpush)return {sent:0,error:'на сервере нет модуля уведомлений'};
  const subs=u.push||[];
  const out=await Promise.all(subs.map(sub=>webpush.sendNotification(sub,JSON.stringify({type:'msg',tag:'test',title:'Manasenger',body:'🔔 Уведомления работают!',icon:'/icon-192.png'}),{TTL:600,urgency:'high'})
    .then(r=>r.statusCode).catch(e=>{if(e.statusCode===404||e.statusCode===410){u.push=u.push.filter(x=>x.endpoint!==sub.endpoint);mark('u:'+u.id)}return e.statusCode||String(e.message).slice(0,80)})));
  return {sent:subs.length,results:out};
};

const SENT=new Map(); /* user|client id -> message id, for 15 minutes: repeated sends are not doubled */
setInterval(()=>{const t=now()-15*60e3;for(const [k,v] of SENT)if(v.ts<t)SENT.delete(k)},60e3).unref();
function onSocket(ws,u){
  if(!SOCKS.has(u.id))SOCKS.set(u.id,new Set());
  SOCKS.get(u.id).add(ws);
  if(!ONLINE.has(u.id)){ONLINE.add(u.id);broadcastUser(u)}
  for(const call of CALLS.values())if(call.b===u.id&&call.state==='ringing'){
    const a=DB.users[call.a];ws.send(JSON.stringify({t:'call-incoming',callId:call.id,chat:call.chat,from:pubUser(a),kind:call.kind}));
    sendTo(call.a,{t:'call-reached',callId:call.id});
  }
  ws.isAlive=true;ws.on('pong',()=>{ws.isAlive=true});
  ws.on('message',raw=>{
    if(raw.length>(isPro(u)?PRO_IMG:MAX_IMG)*1.5)return;
    let m;try{m=JSON.parse(raw)}catch(e){return}
    try{handle(ws,u,m)}catch(e){ws.send(JSON.stringify({t:'error',error:e.code?e.message:'ошибка сервера',cid:m&&m.cid}));if(!e.code)console.error(e)}
  });
  ws.on('close',()=>{
    const s=SOCKS.get(u.id);if(s){s.delete(ws);if(!s.size){SOCKS.delete(u.id);ONLINE.delete(u.id);u.lastSeen=now();mark('u:'+u.id);broadcastUser(u)}}
    if(!SOCKS.has(u.id))for(const c of CALLS.values())if(c.a===u.id||(c.b===u.id&&c.state==='active'))endCall(c,'offline',u.id);
    const vc=voiceChannelOf(u.id);if(vc&&VOICE.get(vc).get(u.id).ws===ws)voiceLeave(u.id,vc);
    const gc=groomOf(u.id);if(gc)groomLeave(u.id,gc,ws);
  });
}
function handle(ws,u,m){
  const c=m.chat?DB.chats[String(m.chat)]:null;
  switch(m.t){
    case 'vis':ws.vis=!!m.v;return;
    case 'ping':ws.send('{"t":"pong"}');return;
    case 'send':{
      if(!member(c,u.id))throw E(404,'Чат не найден');
      /* the phone may send the same message again after a bad connection (it never heard back): the copy is ignored */
      const dk=m.cid?u.id+'|'+String(m.cid).slice(0,40):null,dup=dk&&SENT.get(dk);
      if(dup){ws.send(JSON.stringify({t:'ack',cid:m.cid,id:dup.id,chat:c.id}));return}
      if(!limit('msg:'+u.id,30,10e3))throw E(429,'Слишком быстро');
      const text=String(m.text||'').slice(0,MAX_TEXT).trim(),img=cleanImg(m.img,isPro(u));
      let stk=null,pk=null;
      if(m.sticker&&typeof m.sticker==='object'){
        pk=DB.packs[String(m.sticker.pack||'')];
        if(pk&&(u.packs||[]).includes(pk.id))stk=pk.stickers.find(x=>x.id===String(m.sticker.id||''));
        if(!stk)throw E(404,'Стикер не найден');
      }
      const media=cleanMedia(m.media,u);
      if(!text&&!img&&!stk&&!media)return;
      if(dmBlocked(c,u.id))throw E(403,(u.blocked||[]).includes(c.members.find(x=>x!==u.id))?'Вы заблокировали этого человека. Разблокируйте, чтобы написать':'Этот человек ограничил вам сообщения');
      const msg={id:'m'+rid(8),from:u.id,ts:now(),text:stk?'':text};
      if(stk){msg.sticker=stk.img;msg.pack=pk.id}else if(img)msg.img=putImg(img);
      if(media&&!stk){msg.media=media;if(media.k!=='video')msg.text=''}
      /* view once: photo, video, voice or circle — each person can open it one time */
      if(m.once&&!stk&&(msg.img||msg.media)&&c.type!=='self')msg.once={k:msg.img?'photo':msg.media.k,dur:msg.media?msg.media.dur:0,seen:[]};
      if(msg.once&&msg.media){const md=DB.media[msg.media.url.slice(7)];if(md){md.once=true;mark('x:'+msg.media.url.slice(7))}}
      if(m.reply){const r=(DB.msgs[c.id]||[]).find(x=>x.id===String(m.reply));if(r&&!r.del)msg.reply={id:r.id,from:r.from,text:(r.text||(r.img?'📷 Фото':r.sticker?'Стикер':r.media?{voice:'🎤 Голосовое',round:'⭕ Видеосообщение',video:'🎬 Видео'}[r.media.k]:'')).slice(0,120)}}
      if(dk)SENT.set(dk,{id:msg.id,ts:now()});
      ws.send(JSON.stringify({t:'ack',cid:m.cid,id:msg.id,chat:c.id}));sendMsgTo(c,u,msg);
      if(aiWanted(c,msg))aiInChat(c,u,msg);
      return;
    }
    case 'fwd':{ /* forward a message to another chat (or to Saved Messages) */
      if(!member(c,u.id))throw E(404,'Чат не найден');
      if(!limit('msg:'+u.id,30,10e3))throw E(429,'Слишком быстро');
      const to=DB.chats[String(m.to||'')];if(!member(to,u.id))throw E(404,'Чат не найден');
      if(dmBlocked(to,u.id))throw E(403,'Нельзя отправить: один из вас заблокировал другого');
      const src=(DB.msgs[c.id]||[]).find(x=>x.id===String(m.id));if(!src||src.del||src.sys||src.call)throw E(404,'Сообщение не найдено');
      if(src.once)throw E(403,'Одноразовое сообщение нельзя переслать');
      const msg={id:'m'+rid(8),from:u.id,ts:now(),text:src.text||''};
      if(src.img)msg.img=src.img;if(src.sticker){msg.sticker=src.sticker;if(src.pack)msg.pack=src.pack}if(src.media)msg.media=src.media;
      if(src.from!==u.id||src.fwd)msg.fwd=src.fwd||{from:src.from,name:(DB.users[src.from]||{}).name||''};
      sendMsgTo(to,u,msg);ws.send(JSON.stringify({t:'fwd-ok',to:to.id}));return;
    }
    case 'star':{
      if(!member(c,u.id))return;const k=c.id+':'+String(m.id||'');
      if(!(DB.msgs[c.id]||[]).some(x=>x.id===String(m.id)&&!x.once))return;
      u.stars=u.stars||[];const i=u.stars.indexOf(k);
      if(i>=0)u.stars.splice(i,1);else{u.stars.push(k);if(u.stars.length>1000)u.stars.shift()}
      mark('u:'+u.id);sendTo(u.id,{t:'stars',stars:u.stars});return;
    }
    case 'edit':case 'del':{
      if(!member(c,u.id))return;
      const msg=(DB.msgs[c.id]||[]).find(x=>x.id===String(m.id));
      if(!msg||msg.from!==u.id||msg.sys||msg.call)throw E(403,'Можно менять только свои сообщения');
      if(m.t==='edit'){const t=String(m.text||'').slice(0,MAX_TEXT).trim();if(!t)return;msg.text=t;msg.edited=now()}
      else{msg.del=true;delete msg.text;delete msg.img;delete msg.reply;delete msg.sticker;delete msg.media}
      mark('m:'+c.id);toChat(c,{t:'upd',chat:c.id,msg:msgOut(msg)});return;
    }
    case 'react':{
      if(!member(c,u.id))return;
      const msg=(DB.msgs[c.id]||[]).find(x=>x.id===String(m.id));if(!msg||msg.del)return;
      /* any emoji, or a sticker from your packs ("img:" + its picture) */
      let e=String(m.emoji||'');
      if(e.startsWith('img:')){const img=e.slice(4);if(!(msg.react&&msg.react[e])&&!(u.packs||[]).some(pid=>DB.packs[pid]&&DB.packs[pid].stickers.some(x=>x.img===img)))return}
      else if(e.startsWith('s:')){const [,pid,sid]=e.split(':'),pk=DB.packs[pid];const st=pk&&(u.packs||[]).includes(pid)&&pk.stickers.find(x=>x.id===sid);if(!st)return;e='img:'+st.img}
      else if(!(e.length<=16&&/^(\p{Extended_Pictographic}|\p{Regional_Indicator})/u.test(e)&&!/[<>"'&\s]/.test(e)))return;
      msg.react=msg.react||{};
      if(!msg.react[e]&&Object.keys(msg.react).length>=24)return;
      const list=msg.react[e]=msg.react[e]||[];
      const i=list.indexOf(u.id);if(i>=0)list.splice(i,1);else list.push(u.id);
      if(!list.length)delete msg.react[e];
      mark('m:'+c.id);toChat(c,{t:'upd',chat:c.id,msg:msgOut(msg)});return;
    }
    case 'pat':if(member(c,u.id)&&c.pet&&limit('pat:'+u.id,20,10e3))toChat(c,{t:'pat',chat:c.id,user:u.id},u.id);return;
    case 'typing':if(member(c,u.id)&&limit('typ:'+u.id,8,3e3))toChat(c,{t:'typing',chat:c.id,user:u.id},u.id);return;
    case 'read':{
      if(!member(c,u.id))return;const ts=Math.min(+m.ts||0,now());
      c.read=c.read||{};if(ts>(c.read[u.id]||0)){c.read[u.id]=ts;mark('c:'+c.id);const o={t:'read',chat:c.id,user:u.id,ts};if(ghost(u))sendTo(u.id,o);else toChat(c,o)}return;
    }
    /* ----- voice channels ----- */
    case 'vjoin':{
      const cid=String(m.channel||''),g=serverOfVoice(cid);
      if(!g||!g.members.includes(u.id))throw E(404,'Канал не найден');
      if(busyAny(u.id))throw E(409,'Сначала заверши звонок');
      const prev=voiceChannelOf(u.id);if(prev===cid){const r=VOICE.get(cid).get(u.id);if(r.ws!==ws){voiceLeave(u.id,cid,true)}else return}else if(prev)voiceLeave(u.id,prev);
      const room=VOICE.get(cid)||new Map();
      if(room.size>=VOICE_MAX)throw E(400,`В голосовом канале максимум ${VOICE_MAX} человек`);
      const peers=[...room.keys()];
      room.set(u.id,{mute:!!m.mute,deaf:!!m.deaf,ws});VOICE.set(cid,room);
      ws.send(JSON.stringify({t:'vjoined',channel:cid,server:g.id,peers}));
      voiceBroadcast(cid);return;
    }
    case 'vleave':{const cid=voiceChannelOf(u.id);if(cid&&VOICE.get(cid).get(u.id).ws===ws)voiceLeave(u.id,cid);return}
    case 'vstate':{const cid=voiceChannelOf(u.id);if(!cid)return;const r=VOICE.get(cid).get(u.id);r.mute=!!m.mute;r.deaf=!!m.deaf;r.screen=!!m.screen;voiceBroadcast(cid);return}
    case 'vrtc':{
      const cid=voiceChannelOf(u.id),to=String(m.to||'');if(!cid)return;
      const room=VOICE.get(cid),peer=room&&room.get(to);if(!peer||!peer.ws||peer.ws.readyState!==1)return;
      const d=m.data;if(!d||typeof d!=='object'||JSON.stringify(d).length>60e3)return;
      peer.ws.send(JSON.stringify({t:'vrtc',channel:cid,from:u.id,data:d}));return;
    }
    /* ----- group calls ----- */
    case 'gcall':if(!limit('gcall:'+u.id,10,60e3))throw E(429,'Слишком часто');groomJoin(ws,u,c,m.kind,m);return;
    case 'gleave':{const cid=groomOf(u.id);if(cid)groomLeave(u.id,cid,ws);return}
    case 'gstate':{const cid=groomOf(u.id);if(!cid)return;const r=GROOMS.get(cid),v=r.users.get(u.id);if(v.ws!==ws)return;v.mic=m.mic!==false;v.cam=!!m.cam;v.screen=!!m.screen;const ch=DB.chats[cid];if(ch)groomBroadcast(ch);return}
    case 'grtc':{
      const cid=groomOf(u.id),to=String(m.to||'');if(!cid)return;
      const peer=GROOMS.get(cid).users.get(to);if(!peer||peer.ws.readyState!==1)return;
      const d=m.data;if(!d||typeof d!=='object'||JSON.stringify(d).length>60e3)return;
      peer.ws.send(JSON.stringify({t:'grtc',chat:cid,from:u.id,data:d}));return;
    }
    /* ----- calls ----- */
    case 'call':{
      if(!member(c,u.id)||c.type!=='dm')throw E(400,'Звонить можно в личном чате');
      if(!limit('call:'+u.id,6,60e3))throw E(429,'Слишком много звонков подряд');
      if(dmBlocked(c,u.id))throw E(403,'Позвонить нельзя: один из вас заблокировал другого');
      const other=c.members.find(x=>x!==u.id);
      if(inCall(u.id))throw E(409,'Ты уже в звонке');
      if(voiceChannelOf(u.id))throw E(409,'Сначала выйди из голосового канала');
      if(groomOf(u.id))throw E(409,'Сначала выйди из группового звонка');
      const busy=inCall(other)||!!voiceChannelOf(other)||!!groomOf(other);
      const call={id:'k'+rid(8),a:u.id,b:other,chat:c.id,kind:m.kind==='video'?'video':'audio',state:'ringing',ts:now()};
      CALLS.set(call.id,call);
      ws.send(JSON.stringify({t:'call-started',callId:call.id,chat:c.id,to:other,kind:call.kind}));
      if(busy){endCall(call,'busy',other);return}
      /* the other person may be offline or have Manasenger closed: it keeps ringing for 45 seconds and
         their phone or computer gets a call notification; when they open Manasenger the call comes in */
      const reached=sendTo(other,{t:'call-incoming',callId:call.id,chat:c.id,from:pubUser(u),kind:call.kind});
      if(!looking(other))pushTo(other,{type:'call',callId:call.id,chat:c.id,tag:callTag(call.id),code:callCode(call.id),kind:call.kind,title:u.name,body:call.kind==='video'?'📹 Входящий видеозвонок':'📞 Входящий звонок',icon:'/icon-192.png'});
      if(!reached)ws.send(JSON.stringify({t:'call-waiting',callId:call.id}));
      setTimeout(()=>{if(call.state==='ringing')endCall(call,'timeout')},45e3);
      return;
    }
    case 'call-accept':case 'call-reject':case 'call-end':case 'rtc':{
      const call=CALLS.get(String(m.callId||''));if(!call||(call.a!==u.id&&call.b!==u.id))return;
      const peer=call.a===u.id?call.b:call.a;
      if(m.t==='call-accept'){if(call.b!==u.id||call.state!=='ringing')return;call.state='active';call.started=now();
        sendTo(call.a,{t:'call-accepted',callId:call.id});
        SOCKS.get(u.id).forEach(w=>{if(w!==ws&&w.readyState===1)w.send(JSON.stringify({t:'call-end',callId:call.id,reason:'elsewhere'}))});return}
      if(m.t==='call-reject'){endCall(call,u.id===call.b?'rejected':'cancelled',u.id);return}
      if(m.t==='call-end'){endCall(call,'hangup',u.id);return}
      /* rtc: offer / answer / ice candidate / media state, relayed as is to the other side only */
      const d=m.data;if(!d||typeof d!=='object'||JSON.stringify(d).length>60e3)return;
      sendTo(peer,{t:'rtc',callId:call.id,data:d});return;
    }
  }
}

/* ---------- HTTP ---------- */
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.mp3':'audio/mpeg','.bin':'application/octet-stream','.wasm':'application/wasm','.mjs':'text/javascript; charset=utf-8','.task':'application/octet-stream','.mdl':'application/octet-stream','.tflite':'application/octet-stream','.txt':'text/plain; charset=utf-8','.woff2':'font/woff2','.jpg':'image/jpeg','.jpeg':'image/jpeg'};
const SEC={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss:; worker-src 'self' blob:; child-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; font-src 'self' data:; frame-ancestors 'none'"};
/* answers bigger than a couple of kilobytes (the chat list, message history) go out compressed: several times less to download */
function send(res,code,o){
  const h=Object.assign({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Accept-Encoding'},SEC);let b=Buffer.from(JSON.stringify(o));
  if(b.length>2048&&res.req&&/\bgzip\b/.test(res.req.headers['accept-encoding']||'')){b=zlib.gzipSync(b,{level:5});h['Content-Encoding']='gzip'}
  h['Content-Length']=b.length;res.writeHead(code,h);res.end(b)}
function body(req){return new Promise((ok,bad)=>{const ch=[];let n=0;req.on('data',c=>{n+=c.length;if(n>2e6){bad(E(413,'Слишком много данных'));req.destroy();return}ch.push(c)});req.on('end',()=>{try{ok(ch.length?JSON.parse(Buffer.concat(ch).toString('utf8')):{})}catch(e){bad(E(400,'Неверный запрос'))}});req.on('error',bad)})}
const sameOrigin=req=>{const o=req.headers.origin;if(!o)return true;try{return new URL(o).host===req.headers.host}catch(e){return false}};

const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://x'),p=decodeURIComponent(url.pathname);
    if(p==='/api/upload'&&req.method==='POST')return upload(req,res,userOf(req),url);
    if(p==='/api/ai/stream'&&req.method==='POST')return aiStream(req,res,userOf(req));
    if(p.startsWith('/api/')){
      const fn=API[req.method+' '+p];if(!fn)return send(res,404,{error:'нет такого запроса'});
      if(req.method!=='GET'&&!sameOrigin(req)&&url.pathname!=='/api/pro/paid')return send(res,403,{error:'запрос с чужого сайта'});
      const b=req.method==='POST'?await body(req):{};
      return send(res,200,await fn(req,res,b,userOf(req),url.searchParams));
    }
    if(p==='/healthz')return send(res,200,{ok:true});
    if(p.startsWith('/media/')&&/^[0-9a-f]{24}$/.test(p.slice(7)))return serveMedia(req,res,p.slice(7));
    if(p.startsWith('/once/')&&/^[\w-]{20,40}$/.test(p.slice(6)))return serveOnce(req,res,p.slice(6));
    if(p.startsWith('/img/')){ /* pictures: only for signed-in people; a link never changes, so the phone keeps it */
      const h=p.slice(5);if(!/^[0-9a-f]{24}$/.test(h)||!userOf(req))return send(res,404,{error:'нет'});
      const etag0='"'+h+'"';if(DB.imgs[h]&&req.headers['if-none-match']===etag0){res.writeHead(304,{ETag:etag0});return res.end()}
      const im=await imgBuf(h);if(!im)return send(res,404,{error:'картинка удалена'});
      const etag='"'+h+'"';
      if(req.headers['if-none-match']===etag){res.writeHead(304,{ETag:etag});return res.end()}
      res.writeHead(200,Object.assign({'Content-Type':im.t,'Content-Length':im.b.length,'Cache-Control':'private, max-age=31536000, immutable',ETag:etag},SEC));return res.end(im.b);
    }
    let f=path.normalize(path.join(PUB,p==='/'?'index.html':p));
    if(!f.startsWith(PUB))return send(res,403,{error:'нет'});
    fs.stat(f,(e,st)=>{
      if(e||!st.isFile()){f=path.join(PUB,'index.html');try{st=fs.statSync(f)}catch(x){st=null}}
      const ext=path.extname(f),etag='"'+APP_VERSION+'-'+Math.round(st?st.mtimeMs:0).toString(36)+'-'+(st?st.size:0)+'"';
      if(st&&req.headers['if-none-match']===etag){res.writeHead(304,{ETag:etag,'Cache-Control':'no-cache'});return res.end()}
      const h=Object.assign({ETag:etag,'Content-Type':MIME[ext]||'application/octet-stream','Cache-Control':(url.searchParams.get('v')===APP_VERSION&&!f.endsWith('index.html'))||f.includes(path.sep+'chunks'+path.sep)?'public, max-age=31536000, immutable':f.includes(path.sep+'vendor'+path.sep)?'public, max-age=2592000':/\.(html|js|css|webmanifest)$/.test(ext)?'no-cache':'public, max-age=86400','Vary':'Accept-Encoding'},SEC);
      /* text files are sent compressed (about 4x smaller), compressed once and kept in memory */
      const isIndex=f.endsWith('index.html');
      const body=()=>{const b=fs.readFileSync(f);return isIndex?Buffer.from(b.toString('utf8').replace(/\?v=[\w-]+/g,'?v='+APP_VERSION)):b};
      if(isIndex&&!/\bgzip\b/.test(req.headers['accept-encoding']||'')){res.writeHead(200,h);return res.end(body())}
      /* the big mask engine files are compressed once in the background; until then they go out as they are */
      if(/\.(wasm|task|tflite|mdl)$/.test(f)&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){
        const key=f+':'+(st&&st.mtimeMs),gz=GZ.get(key);
        if(gz&&gz!=='busy'){h['Content-Encoding']='gzip';h['Content-Length']=gz.length;res.writeHead(200,h);return res.end(gz)}
        if(!gz){GZ.set(key,'busy');zlib.gzip(fs.readFileSync(f),{level:6},(e,b)=>{if(e)GZ.delete(key);else GZ.set(key,b)})}
      }
      /* brotli: about 20% smaller than gzip — compressed once per file and kept in memory */
      if(/\.(js|mjs|css|html|svg|webmanifest|json)$/.test(f)&&/\bbr\b/.test(req.headers['accept-encoding']||'')){
        const key='br:'+f+':'+(st&&st.mtimeMs);let br=GZ.get(key);
        if(!br){br=zlib.brotliCompressSync(body(),{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:9,[zlib.constants.BROTLI_PARAM_SIZE_HINT]:st?st.size:0}});GZ.set(key,br)}
        h['Content-Encoding']='br';h['Vary']='Accept-Encoding';h['Content-Length']=br.length;res.writeHead(200,h);return res.end(br);
      }
      if(/\.(js|mjs|css|html|svg|webmanifest|json)$/.test(f)&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){
        const key=f+':'+(st&&st.mtimeMs);let gz=GZ.get(key);
        if(!gz){gz=zlib.gzipSync(body(),{level:9});GZ.set(key,gz)}
        h['Content-Encoding']='gzip';h['Content-Length']=gz.length;res.writeHead(200,h);return res.end(gz);
      }
      res.writeHead(200,h);fs.createReadStream(f).pipe(res);
    });
  }catch(e){if(!e.code)console.error(e);send(res,e.code||500,{error:e.code?e.message:'ошибка сервера'})}
});

const wss=new WebSocketServer({noServer:true,maxPayload:2e6});
server.on('upgrade',(req,sock,head)=>{
  if(new URL(req.url,'http://x').pathname!=='/ws'||!sameOrigin(req)){sock.destroy();return}
  const u=userOf(req);if(!u){sock.write('HTTP/1.1 401 Unauthorized\r\n\r\n');sock.destroy();return}
  wss.handleUpgrade(req,sock,head,ws=>onSocket(ws,u));
});
setInterval(()=>{wss.clients.forEach(ws=>{if(!ws.isAlive)return ws.terminate();ws.isAlive=false;ws.ping()})},25e3).unref();

load().then(where=>{migrate();dropGeo();GAMES.restore();keepAwake();setTimeout(()=>mediaWarm().catch(()=>{}),8000);aiBot();pushInit();setTimeout(()=>imgMoveOut().catch(e=>console.error('[img]',e.message)),5000);return where}).then(where=>server.listen(PORT,()=>{
  console.log(`\n  Manasenger работает: ${BASE}  (порт ${PORT})`);
  console.log(`  Данные: ${where} · пользователей ${Object.keys(DB.users).length}`);
  relayServers().then(l=>console.log(`  Звонки: ${l.length?'STUN + TURN ('+ICE_CACHE.src+')':'только STUN — TURN не задан, у части людей звонки не соединятся'}\n`));
})).catch(e=>{console.error('Не удалось запустить:',e);process.exit(1)});
