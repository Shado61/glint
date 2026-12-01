/* Manasenger — games with bots without internet.
   The very same rules (games2.js) and bots (bots.js) that the server uses run here, on the phone, so a game
   against bots plays exactly like online. Chess bots think in a separate thread (offchess.js), so the board
   never freezes. A room lives in memory and in localStorage, so it survives closing the app.
   Build: npm run build:3d → public/offgames.js and public/offchess.js. */
const makeGames=require('../games2.js'),makeBots=require('../bots.js');

const ROOMS=new Map(),BOTS=new Map(),BT=new Map();
let ME={id:'me',name:'Вы',avatar:'',color:'#5b8cff'},onPush=()=>{},onEmote=()=>{};
const now=()=>Date.now();
const rnd=n=>Math.floor(Math.random()*n);
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const pick=a=>a[rnd(a.length)];
const E=(code,msg)=>{const e=new Error(msg);e.status=code;return e};
const isBot=u=>typeof u==='string'&&u.startsWith('bot:');
const nm=u=>u===ME.id?ME.name:(BOTS.get(u)||{}).name||'Игрок';
function log(r,t){r.log.push({t,ts:now()});if(r.log.length>40)r.log.splice(0,r.log.length-40)}
const M=makeGames({E,rnd,shuffle,pick,nm,log});
const B=makeBots({AI:M.AI,unoPlayable:()=>false,beats:()=>false,durCanAdd:()=>[],durLimit:()=>6,inGame:g=>g.order.filter(p=>!g.out.includes(p))});
const KINDS=M.KINDS,RULES=M.RULES,VIEW=M.VIEW,TIMER=M.TIMER||{};
/* the games that can be played offline: everything that has bots in games2.js */
const OK=new Set(Object.keys(KINDS).filter(k=>B.KINDS.has(k)));

const CODE='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newId=()=>'L'+Array.from({length:4},()=>CODE[rnd(CODE.length)]).join('');
function seatOut(r,uid){if(isBot(uid)){const b=BOTS.get(uid)||{};return {id:uid,name:b.name||'Бот',avatar:'',color:'#7b8bff',online:true,bot:true,lvl:b.lvl||'normal',elo:b.elo||undefined}}
  return {id:uid,name:ME.name,avatar:ME.avatar||'',color:ME.color||'#5b8cff',online:true}}
function view(r){const o={id:r.id,kind:r.kind,name:KINDS[r.kind].n,host:r.host,st:r.st,players:r.players.map(p=>seatOut(r,p)),min:KINDS[r.kind].min,max:KINDS[r.kind].max,
    log:r.log.slice(-8),me:ME.id,dl:r.dl||null,now:now(),wins:r.wins||{},canBot:true,local:true};
  if(r.st!=='lobby'&&r.g)o.g=VIEW[r.kind](r,ME.id);return o}
function winners(r){const g=r.g||{};return g.win&&g.win!=='draw'&&g.win!=='town'&&g.win!=='maf'?[g.win]:[]}
function deadline(r){r.dl=null;if(r.st!=='play'||!r.g||!TIMER[r.kind])return;try{const T=TIMER[r.kind](r);if(T)r.dl={at:now()+T.ms,who:T.who||[],ms:T.ms}}catch(e){}}
function save(){try{const L=[...ROOMS.values()].map(r=>Object.assign({},r,{bots:Object.fromEntries(r.players.filter(isBot).map(p=>[p,BOTS.get(p)]))}));localStorage.setItem('offgames',JSON.stringify(L))}catch(e){}}
function push(r){if(r.st==='end'&&!r.counted&&r.g){r.counted=1;r.wins=r.wins||{};for(const p of winners(r))r.wins[p]=(r.wins[p]||0)+1}
  deadline(r);r.ts=now();save();try{onPush(view(r))}catch(e){console.error(e)}botKick(r)}
/* turn timers, like on the server: whoever is too slow gets an automatic move */
setInterval(()=>{const t=now();for(const r of ROOMS.values()){if(r.st!=='play'||!r.dl||t<r.dl.at)continue;try{const T=TIMER[r.kind](r);if(T)T.run()}catch(e){}push(r)}},1000);

/* chess bots think in their own thread */
let CW=null,CWn=0;const CWQ=new Map();
function chessThink(g,uid,lvl,info){return new Promise(ok=>{
  const direct=()=>{try{return B.BOT.chess({g},uid,lvl,info)}catch(x){return null}};
  try{if(!CW){CW=new Worker('/offchess.js?v='+(window.OFFGAMES_V||'1'));CW.onmessage=e=>{const f=CWQ.get(e.data.id);if(f){CWQ.delete(e.data.id);f(e.data.a)}};CW.onerror=()=>{CW=null;const L=[...CWQ.values()];CWQ.clear();L.forEach(f=>f(direct()))}}
    const id=++CWn;CWQ.set(id,ok);CW.postMessage({id,g:JSON.parse(JSON.stringify(g)),uid,lvl,info});setTimeout(()=>{if(CWQ.has(id)){CWQ.delete(id);ok(null)}},9000)}
  catch(e){try{ok(B.BOT.chess({g},uid,lvl,info))}catch(x){ok(null)}}})}
function botKick(r){if(r.st!=='play'||!r.g||!r.players.some(isBot)||!B.BOT[r.kind])return;clearTimeout(BT.get(r.id));
  const g=r.g,wait=r.kind==='liar'&&g.reveal?4500:r.kind==='chess'||r.kind==='checkers'?500+Math.random()*700:650+Math.random()*800;
  BT.set(r.id,setTimeout(()=>{BT.delete(r.id);if(ROOMS.get(r.id)!==r||r.st!=='play')return;
    if(r.kind==='liar'&&r.g.reveal){const b=r.players.find(isBot);try{RULES.liar.act(r,b,{a:'next'});push(r)}catch(e){}return}
    if(r.kind==='chess'){const b=r.players.filter(isBot).find(p=>g.p[g.turn]===p||(g.offer&&g.offer!==p));if(!b)return;const info=BOTS.get(b)||{},key=(g.hist||[]).length+':'+g.offer;
      chessThink(g,b,info.lvl||'normal',info).then(a=>{if(!a||ROOMS.get(r.id)!==r||r.st!=='play'||(r.g.hist||[]).length+':'+r.g.offer!==key)return;try{RULES.chess.act(r,b,a);push(r)}catch(e){console.error('[offline] chess',e.message)}});return}
    for(const b of shuffle(r.players.filter(isBot))){const info=BOTS.get(b)||{};let a=null;try{a=B.BOT[r.kind](r,b,info.lvl||'normal',info)}catch(e){}
      if(!a)continue;try{RULES[r.kind].act(r,b,a);push(r);return}catch(e){}}},wait))}
function roomOf(id){const r=ROOMS.get(String(id||''));if(!r)throw E(404,'Игра не найдена');return r}

/* the same requests the app sends to the server, answered here */
const API={
  new(b){const kind=String(b.kind||'');if(!KINDS[kind])throw E(400,'Нет такой игры');if(!OK.has(kind))throw E(400,'Без интернета в эту игру не поиграть — только в игры с ботами');
    for(const [id,x] of ROOMS)if(x.st!=='play'){ROOMS.delete(id)}
    const r={id:newId(),kind,host:ME.id,players:[ME.id],st:'lobby',g:null,log:[],ts:now()};ROOMS.set(r.id,r);log(r,'Игра без интернета: только с ботами');save();return view(r)},
  bot(b){const r=roomOf(b.id);if(r.st==='play')throw E(400,'Игра уже идёт');if(r.players.length>=KINDS[r.kind].max)throw E(400,'Мест больше нет');
    const lvl=['easy','normal','hard'].includes(b.lvl)?b.lvl:'normal',used=new Set(r.players.map(nm));
    const elo=r.kind==='chess'?Math.max(100,Math.min(2300,(b.elo|0)||({easy:500,normal:1100,hard:1700}[lvl]))):0;
    const name=(B.NAMES.filter(n=>!used.has('🤖 '+n)).sort(()=>Math.random()-.5)[0]||'Бот'),lv2=elo?(elo<800?'easy':elo<1400?'normal':'hard'):lvl;
    const id='bot:'+Math.random().toString(16).slice(2,10),info={name:'🤖 '+name,lvl:lv2,elo:elo||undefined};BOTS.set(id,info);r.players.push(id);
    log(r,`${info.name} (${elo?'рейтинг '+elo:{easy:'лёгкий',normal:'средний',hard:'сильный'}[lvl]}) садится за стол`);push(r);return view(r)},
  start(b){const r=roomOf(b.id);const K=KINDS[r.kind];if(r.players.length<K.min)throw E(400,`Нужно минимум ${K.min} игрока`);if(r.st==='play')throw E(400,'Игра уже идёт');
    r.st='play';r.log=[];r.counted=0;RULES[r.kind].start(r);push(r);return view(r)},
  again(b){const r=roomOf(b.id);if(r.st!=='end')throw E(400,'Игра ещё идёт');r.st='lobby';r.g=null;log(r,'Новая партия');push(r);return view(r)},
  act(b){const r=roomOf(b.id);if(r.st!=='play')throw E(400,'Игра не идёт');RULES[r.kind].act(r,ME.id,b||{});push(r);return view(r)},
  get(b){const r=b&&b.id?ROOMS.get(String(b.id)):[...ROOMS.values()].sort((x,y)=>y.ts-x.ts)[0];return r?view(r):{none:true}},
  leave(b){const r=ROOMS.get(String(b.id||''));if(r){clearTimeout(BT.get(r.id));ROOMS.delete(r.id);save()}return {ok:true}},
  end(b){return API.leave(b)},
  kick(b){const r=roomOf(b.id);const t=String(b.uid||'');if(!isBot(t))throw E(400,'Себя убрать нельзя');r.players=r.players.filter(p=>p!==t);BOTS.delete(t);push(r);return view(r)},
  emote(b){setTimeout(()=>onEmote({id:b.id,from:ME.id,name:ME.name,e:b.e}),0);return {ok:true}},
  join(){throw E(400,'Без интернета нельзя зайти в комнату к друзьям — играйте с ботами')},
  invite(){throw E(400,'Без интернета позвать друга не получится')},
  invites(){return {list:[]}},
  stats(){throw E(400,'Статистика появится, когда будет интернет')}
};
function restore(){try{const L=JSON.parse(localStorage.getItem('offgames')||'[]');for(const r of L){if(!r||!r.id||!KINDS[r.kind])continue;for(const [id,info] of Object.entries(r.bots||{}))if(info)BOTS.set(id,info);delete r.bots;ROOMS.set(r.id,r)}}catch(e){}}
restore();
window.OFFGAMES={
  kinds:[...OK],
  setMe(u){if(u)ME={id:u.id,name:u.name||'Вы',avatar:u.avatar||'',color:u.color||'#5b8cff'}},
  on(p,e){onPush=p||onPush;onEmote=e||onEmote},
  call(path,b){const k=String(path).replace(/^\/api\/game\//,'').split('?')[0];const f=API[k];if(!f)throw E(400,'Без интернета это недоступно');return f(b||{})},
  resume(){for(const r of ROOMS.values())if(r.st==='play')botKick(r)}
};
